"""Bidirectional prompt translation with token protection, LRU cache, and 4 providers."""

from __future__ import annotations

import base64
import html
import io
import re
import threading
from collections import OrderedDict
from datetime import datetime, timezone
from typing import Any, Literal

import aiohttp
from PIL import Image

from forgehub_backend.config import SETTINGS
from forgehub_backend.files import read_uploaded_bytes

ProviderName = Literal["google_free", "google_cloud", "gemini", "llm"]

_CACHE_MAX = 200
_cache_lock = threading.Lock()
_cache: OrderedDict[tuple[str, str, str, str, str], tuple[str, str | None]] = OrderedDict()

_TOKEN_PATTERN = re.compile(
    r"(__[\w.\-/\\]+__|<[^>]+>|:\s*-?\d+(?:\.\d+)?\s*\))"
)
_PLACEHOLDER_RE = re.compile(r"\[\[\s*FH(\d+)\s*\]\]", re.IGNORECASE)


def protect_prompt_tokens(text: str) -> tuple[str, list[str]]:
    """Replace wildcards, LoRA/angle tags, and numeric weights with [[FHn]] placeholders."""
    tokens: list[str] = []

    def _repl(match: re.Match[str]) -> str:
        idx = len(tokens)
        tokens.append(match.group(0))
        return f"[[FH{idx}]]"

    return _TOKEN_PATTERN.sub(_repl, text), tokens


def restore_prompt_tokens(text: str, tokens: list[str]) -> str:
    """Restore [[FHn]] placeholders back to their original prompt tokens."""
    if not tokens:
        return text

    def _repl(match: re.Match[str]) -> str:
        idx = int(match.group(1))
        if 0 <= idx < len(tokens):
            return tokens[idx]
        return match.group(0)

    return _PLACEHOLDER_RE.sub(_repl, text)


def _current_month_key() -> str:
    return f"translator_gcloud_chars_{datetime.now(timezone.utc).strftime('%Y-%m')}"


def get_gcloud_monthly_chars(store: Any = None) -> int:
    if store is None:
        return 0
    try:
        return int(store.get_store_meta_int(_current_month_key()))
    except Exception:
        return 0


def _record_gcloud_chars(store: Any, count: int) -> int | None:
    if store is None or count <= 0:
        return None
    try:
        return int(store.increment_store_meta_int(_current_month_key(), count))
    except Exception:
        return None


def _load_resized_image_b64(filename: str, max_px: int = 1024) -> tuple[str, str] | None:
    """Load an uploaded image from storage/uploads and return (mime, base64_str)."""
    try:
        raw, _ = read_uploaded_bytes(filename)
        with Image.open(io.BytesIO(raw)) as img:
            if img.mode not in ("RGB", "RGBA"):
                img = img.convert("RGB")
            elif img.mode == "RGBA":
                bg = Image.new("RGB", img.size, (0, 0, 0))
                bg.paste(img, mask=img.split()[3])
                img = bg
            w, h = img.size
            if max(w, h) > max_px:
                scale = max_px / float(max(w, h))
                img = img.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.LANCZOS)
            buf = io.BytesIO()
            img.save(buf, format="JPEG", quality=85)
            return "image/jpeg", base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception:
        return None


async def _translate_google_free(
    session: aiohttp.ClientSession,
    text: str,
    source_lang: str,
    target_lang: str,
) -> tuple[str, str | None]:
    sl = source_lang or "auto"
    url = "https://translate.googleapis.com/translate_a/single"
    params = {
        "client": "gtx",
        "sl": sl,
        "tl": target_lang,
        "dt": "t",
    }
    if len(text) > 1500:
        async with session.post(url, params=params, data={"q": text}) as resp:
            if resp.status >= 400:
                body = await resp.text()
                raise RuntimeError(f"Google Translate error ({resp.status}): {body[:200]}")
            data = await resp.json(content_type=None)
    else:
        params["q"] = text
        async with session.get(url, params=params) as resp:
            if resp.status >= 400:
                body = await resp.text()
                raise RuntimeError(f"Google Translate error ({resp.status}): {body[:200]}")
            data = await resp.json(content_type=None)

    segments = data[0] if isinstance(data, list) and data else []
    translated = "".join(str(seg[0]) for seg in segments if isinstance(seg, list) and seg and seg[0] is not None)
    detected = str(data[2]) if isinstance(data, list) and len(data) > 2 and isinstance(data[2], str) else None
    return translated.strip(), detected


async def _translate_google_cloud(
    session: aiohttp.ClientSession,
    text: str,
    source_lang: str,
    target_lang: str,
    api_key_override: str | None = None,
) -> tuple[str, str | None]:
    api_key = (api_key_override or SETTINGS.translator_google_cloud_key).strip()
    if not api_key:
        raise ValueError("Google Cloud Translation API key is not configured.")
    url = "https://translation.googleapis.com/language/translate/v2"
    payload: dict[str, Any] = {
        "q": text,
        "target": target_lang,
        "format": "text",
    }
    if source_lang and source_lang != "auto":
        payload["source"] = source_lang
    async with session.post(url, params={"key": api_key}, json=payload) as resp:
        data = await resp.json(content_type=None)
        if resp.status >= 400:
            msg = (
                data.get("error", {}).get("message")
                if isinstance(data, dict)
                else str(data)
            )
            raise RuntimeError(f"Google Cloud Translate error ({resp.status}): {msg}")
    translations = data.get("data", {}).get("translations", [])
    if not translations:
        raise RuntimeError("Google Cloud Translate returned an empty response.")
    first = translations[0]
    translated = html.unescape(str(first.get("translatedText", ""))).strip()
    detected = first.get("detectedSourceLanguage")
    return translated, str(detected) if detected else None


def _prompt_system_instruction(source_lang: str, target_lang: str) -> str:
    return (
        f"You are an expert translator for AI image and video generation prompts. "
        f"Translate the user's prompt from {source_lang} to {target_lang}. "
        "Preserve photography, cinematography, lighting, camera, and artistic terminology accurately. "
        "CRITICAL: Keep all placeholders like [[FH0]], [[FH1]], etc., exact and unmodified in their logical position. "
        "Return ONLY the translated prompt text, with no quotes, no markdown, and no explanations."
    )


async def _translate_gemini(
    session: aiohttp.ClientSession,
    text: str,
    source_lang: str,
    target_lang: str,
    images: list[str],
    api_key_override: str | None = None,
    model_override: str | None = None,
) -> tuple[str, str | None]:
    api_key = (api_key_override or SETTINGS.translator_gemini_api_key).strip()
    if not api_key:
        raise ValueError("Google Gemini API key is not configured.")
    model = (model_override or SETTINGS.translator_gemini_model or "gemini-2.5-flash").strip()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    parts: list[dict[str, Any]] = []
    for fname in images[:2]:
        loaded = _load_resized_image_b64(fname)
        if loaded:
            mime, b64 = loaded
            parts.append({"inline_data": {"mime_type": mime, "data": b64}})
    parts.append({"text": text})

    payload = {
        "system_instruction": {
            "parts": [{"text": _prompt_system_instruction(source_lang, target_lang)}]
        },
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"temperature": 0.2},
    }
    async with session.post(url, params={"key": api_key}, json=payload) as resp:
        data = await resp.json(content_type=None)
        if resp.status >= 400:
            msg = (
                data.get("error", {}).get("message")
                if isinstance(data, dict)
                else str(data)
            )
            raise RuntimeError(f"Gemini API error ({resp.status}): {msg}")
    candidates = data.get("candidates") or []
    if not candidates:
        raise RuntimeError("Gemini returned no translation candidates.")
    out_parts = candidates[0].get("content", {}).get("parts", [])
    translated = "".join(str(p.get("text", "")) for p in out_parts).strip()
    return translated, None


async def _translate_llm(
    session: aiohttp.ClientSession,
    text: str,
    source_lang: str,
    target_lang: str,
    images: list[str],
) -> tuple[str, str | None]:
    base_url = SETTINGS.chat_llm_url.strip().rstrip("/")
    if not base_url:
        raise ValueError("ForgeHub LLM URL is not configured (Settings -> LLM).")
    model = SETTINGS.chat_llm_model.strip() or "openrouter/free"
    headers = {"Content-Type": "application/json"}
    if SETTINGS.chat_llm_key.strip():
        headers["Authorization"] = f"Bearer {SETTINGS.chat_llm_key.strip()}"

    content: Any
    image_parts: list[dict[str, Any]] = []
    for fname in images[:2]:
        loaded = _load_resized_image_b64(fname)
        if loaded:
            mime, b64 = loaded
            image_parts.append({"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}})

    if image_parts:
        content = [*image_parts, {"type": "text", "text": text}]
    else:
        content = text

    payload = {
        "model": model,
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": _prompt_system_instruction(source_lang, target_lang)},
            {"role": "user", "content": content},
        ],
    }
    async with session.post(f"{base_url}/chat/completions", headers=headers, json=payload) as resp:
        data = await resp.json(content_type=None)
        if resp.status >= 400:
            msg = data.get("error", {}).get("message") if isinstance(data, dict) else str(data)
            raise RuntimeError(f"LLM API error ({resp.status}): {msg}")
    choices = data.get("choices") or []
    if not choices:
        raise RuntimeError("LLM returned no choices.")
    translated = str(choices[0].get("message", {}).get("content", "")).strip()
    return translated, None


async def translate_text(
    *,
    text: str,
    source_lang: str,
    target_lang: str,
    provider: str | None = None,
    preserve_tokens: bool = True,
    images: list[str] | None = None,
    store: Any = None,
    api_key: str | None = None,
    model: str | None = None,
) -> dict[str, Any]:
    """Translate prompt text using the selected provider, token protection, and LRU cache."""
    raw = text or ""
    if not raw.strip():
        chosen = (provider or SETTINGS.translator_provider or "google_free").strip().lower()
        return {
            "translated_text": "",
            "provider": chosen,
            "source_lang": source_lang,
            "target_lang": target_lang,
            "cached": False,
            "detected_lang": None,
            "monthly_chars_used": get_gcloud_monthly_chars(store) if chosen == "google_cloud" else None,
        }

    chosen = (provider or SETTINGS.translator_provider or "google_free").strip().lower()
    if chosen not in ("google_free", "google_cloud", "gemini", "llm"):
        chosen = "google_free"

    imgs = [x for x in (images or []) if x]
    image_key = ",".join(imgs[:2]) if chosen in ("gemini", "llm") else ""
    cache_key = (chosen, source_lang, target_lang, raw, image_key)

    bypass_cache = bool((api_key or "").strip() or (model or "").strip())

    if not bypass_cache:
        with _cache_lock:
            if cache_key in _cache:
                _cache.move_to_end(cache_key)
                cached_text, cached_det = _cache[cache_key]
                return {
                    "translated_text": cached_text,
                    "provider": chosen,
                    "source_lang": source_lang,
                    "target_lang": target_lang,
                    "cached": True,
                    "detected_lang": cached_det,
                    "monthly_chars_used": get_gcloud_monthly_chars(store) if chosen == "google_cloud" else None,
                }

    protected, tokens = protect_prompt_tokens(raw) if preserve_tokens else (raw, [])
    timeout = aiohttp.ClientTimeout(total=30)
    async with aiohttp.ClientSession(timeout=timeout) as session:
        if chosen == "google_free":
            translated_raw, detected = await _translate_google_free(session, protected, source_lang, target_lang)
        elif chosen == "google_cloud":
            translated_raw, detected = await _translate_google_cloud(
                session, protected, source_lang, target_lang, api_key_override=api_key
            )
        elif chosen == "gemini":
            translated_raw, detected = await _translate_gemini(
                session, protected, source_lang, target_lang, imgs,
                api_key_override=api_key, model_override=model,
            )
        else:
            translated_raw, detected = await _translate_llm(session, protected, source_lang, target_lang, imgs)

    final_text = restore_prompt_tokens(translated_raw, tokens) if preserve_tokens else translated_raw
    monthly_chars = _record_gcloud_chars(store, len(raw)) if chosen == "google_cloud" else None

    if not bypass_cache:
        with _cache_lock:
            _cache[cache_key] = (final_text, detected)
            _cache.move_to_end(cache_key)
            while len(_cache) > _CACHE_MAX:
                _cache.popitem(last=False)

    return {
        "translated_text": final_text,
        "provider": chosen,
        "source_lang": source_lang,
        "target_lang": target_lang,
        "cached": False,
        "detected_lang": detected,
        "monthly_chars_used": monthly_chars,
    }


_GEMINI_EXCLUDED_SUBSTRINGS = ("embedding", "imagen", "veo", "aqa", "tts", "native-audio")


async def list_gemini_models(api_key: str | None = None) -> list[dict[str, str]]:
    """Fetch available Gemini generateContent text models from Google's ListModels API."""
    key = (api_key or SETTINGS.translator_gemini_api_key or "").strip()
    if not key:
        raise ValueError("Google Gemini API key is not configured.")

    url = "https://generativelanguage.googleapis.com/v1beta/models"
    timeout = aiohttp.ClientTimeout(total=15)
    async with aiohttp.ClientSession(timeout=timeout) as session:
        async with session.get(url, params={"key": key, "pageSize": "100"}) as resp:
            data = await resp.json(content_type=None)
            if resp.status >= 400:
                msg = (
                    data.get("error", {}).get("message")
                    if isinstance(data, dict)
                    else str(data)
                )
                raise RuntimeError(f"Gemini ListModels error ({resp.status}): {msg}")

    raw_models = data.get("models", []) if isinstance(data, dict) else []
    seen: set[str] = set()
    models: list[dict[str, str]] = []
    for entry in raw_models:
        if not isinstance(entry, dict):
            continue
        methods = entry.get("supportedGenerationMethods") or []
        if "generateContent" not in methods:
            continue
        name = str(entry.get("name") or "").strip()
        model_id = name.removeprefix("models/")
        if not model_id.startswith("gemini-"):
            continue
        lower_id = model_id.lower()
        if any(bad in lower_id for bad in _GEMINI_EXCLUDED_SUBSTRINGS):
            continue
        if model_id in seen:
            continue
        seen.add(model_id)
        display_name = str(entry.get("displayName") or model_id).strip()
        models.append({"id": model_id, "display_name": display_name})
    return models
