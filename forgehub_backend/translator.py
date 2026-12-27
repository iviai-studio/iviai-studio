"""Bidirectional prompt translation with token protection, LRU cache, and 4 providers."""

from __future__ import annotations

import base64
import html
import io
import random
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
) -> tuple[str, str | None, str | None]:
    base_url = SETTINGS.chat_llm_url.strip().rstrip("/")
    if not base_url:
        raise ValueError("ForgeHub LLM URL is not configured (Settings -> LLM).")
    model = SETTINGS.chat_llm_model.strip() or "openrouter/free"
    headers = {"Content-Type": "application/json"}
    if SETTINGS.chat_llm_key.strip():
        headers["Authorization"] = f"Bearer {SETTINGS.chat_llm_key.strip()}"

    image_parts: list[dict[str, Any]] = []
    for fname in images[:2]:
        loaded = _load_resized_image_b64(fname)
        if loaded:
            mime, b64 = loaded
            image_parts.append({"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}})

    async def _post(content: Any) -> tuple[int, dict[str, Any] | None, str]:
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
            if resp.status < 400:
                return resp.status, data, ""
            msg = data.get("error", {}).get("message") if isinstance(data, dict) else str(data)
            return resp.status, None, str(msg)

    warning: str | None = None
    if image_parts:
        status, data, msg = await _post([*image_parts, {"type": "text", "text": text}])
        if data is None and status in (400, 415, 422):
            status2, data2, msg2 = await _post(text)
            if data2 is not None:
                data = data2
                warning = "Selected LLM rejected image input; translated from text only."
            else:
                raise RuntimeError(f"LLM API error ({status2}): {msg2}")
        elif data is None:
            raise RuntimeError(f"LLM API error ({status}): {msg}")
    else:
        status, data, msg = await _post(text)
        if data is None:
            raise RuntimeError(f"LLM API error ({status}): {msg}")

    choices = data.get("choices") or []
    if not choices:
        raise RuntimeError("LLM returned no choices.")
    translated = str(choices[0].get("message", {}).get("content", "")).strip()
    return translated, None, warning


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
            "warning": None,
        }

    chosen = (provider or SETTINGS.translator_provider or "google_free").strip().lower()
    if chosen not in ("google_free", "google_cloud", "gemini", "llm"):
        chosen = "google_free"

    imgs = [x for x in (images or []) if x]
    image_key = ",".join(imgs[:2]) if chosen in ("gemini", "llm") else ""
    effective_gemini_model = (model or SETTINGS.translator_gemini_model or "gemini-2.5-flash").strip()
    model_key = effective_gemini_model if chosen == "gemini" else ""
    cache_key = (chosen, source_lang, target_lang, raw, f"{image_key}|{model_key}")

    bypass_cache = bool((api_key or "").strip())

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
                    "warning": None,
                }

    protected, tokens = protect_prompt_tokens(raw) if preserve_tokens else (raw, [])
    timeout = aiohttp.ClientTimeout(total=30)
    warning: str | None = None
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
                api_key_override=api_key, model_override=effective_gemini_model,
            )
        else:
            translated_raw, detected, warning = await _translate_llm(
                session, protected, source_lang, target_lang, imgs
            )

    final_text = restore_prompt_tokens(translated_raw, tokens) if preserve_tokens else translated_raw
    monthly_chars = _record_gcloud_chars(store, len(raw)) if chosen == "google_cloud" else None

    if not bypass_cache and warning is None:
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
        "warning": warning,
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


QWENVL_HERETIC_MODEL = "GGUF: qwen35-9b-heretic-forge-Q6_K.gguf"
_DEFAULT_DESCRIBE_INSTRUCTION = (
    "Describe this image in rich, accurate visual detail for an AI image/video generation prompt in English. "
    "Cover the main subject, appearance, clothing, pose/expression, setting, lighting, camera framing, and style. "
    "Return ONLY a single-paragraph visual description in English, with no markdown, labels, or commentary."
)
_THINK_TAG_RE = re.compile(r"<think>[\s\S]*?</think>", re.IGNORECASE)


def _extract_combo_options(object_info: dict[str, Any] | None, node_class: str, input_name: str) -> list[str]:
    if not isinstance(object_info, dict):
        return []
    node_def = object_info.get(node_class)
    if not isinstance(node_def, dict):
        return []
    inp = node_def.get("input") or {}
    for section in ("required", "optional"):
        sec_map = inp.get(section)
        if isinstance(sec_map, dict) and input_name in sec_map:
            spec = sec_map[input_name]
            if isinstance(spec, (list, tuple)) and spec and isinstance(spec[0], (list, tuple)):
                return [str(x) for x in spec[0] if x is not None]
    return []


def _resolve_qwenvl_preset(options: list[str], requested: str | None = None) -> tuple[str, bool]:
    """Pick the best QwenVL_Unified preset_prompt and whether default custom prompt text should be sent."""
    if requested and requested.strip():
        req = requested.strip()
        if not options or req in options:
            return req, req.lower() in ("none", "custom", "freeform", "prompt style")

    if not options:
        return "IMG › Detailed", False

    lowered = [(opt, opt.lower()) for opt in options]
    for opt, low in lowered:
        if "img" in low and "detailed" in low:
            return opt, False
    for opt, low in lowered:
        if any(tok in low for tok in ("detailed description", "detailed caption", "detailed", "describe", "caption")):
            return opt, False
    for opt, low in lowered:
        if low in ("none", "custom", "freeform"):
            return opt, True
    for opt, low in lowered:
        if "img" in low and "analysis" in low:
            return opt, False
    for opt, low in lowered:
        if "t2i" in low or "image" in low:
            return opt, True
    return options[0], True


def build_qwenvl_describe_graph(
    *,
    model_name: str = QWENVL_HERETIC_MODEL,
    preset_prompt: str = "IMG › Detailed",
    instruction: str = "",
    seed: int | None = None,
) -> dict[str, Any]:
    """Build a minimal V2 ComfyUI prompt_graph for QwenVL image description."""
    chosen_seed = seed if seed is not None else random.randint(1, 2**31 - 1)
    return {
        "1": {
            "class_type": "LoadImage",
            "inputs": {
                "image": "input.png",
            },
        },
        "2": {
            "class_type": "QwenVL_Unified",
            "inputs": {
                "model_name": model_name,
                "preset_prompt": preset_prompt,
                "camera_tag": "None",
                "prompt": instruction,
                "max_tokens": 1024,
                "keep_model_loaded": False,
                "seed": chosen_seed,
                "keep_last_prompt": False,
                "passthrough": False,
                "frame_count": 16,
                "duration": "5s",
                "image": ["1", 0],
            },
        },
        "3": {
            "class_type": "PixaromaShowText",
            "inputs": {
                "source": ["2", 0],
                "text": "",
            },
        },
    }


def _clean_qwenvl_description(raw: str) -> str:
    text = _THINK_TAG_RE.sub("", raw or "").strip()
    if len(text) >= 2 and text[0] == text[-1] and text[0] in ('"', "'", "“", "”"):
        text = text[1:-1].strip()
    return text


async def describe_image_with_qwenvl(
    *,
    client: Any,
    endpoint_id: str,
    image_filename: str,
    preset_prompt: str | None = None,
    custom_instruction: str | None = None,
) -> dict[str, str]:
    """Extract an English visual description of an uploaded image via QwenVL_Unified on RunPod."""
    fname = (image_filename or "").strip()
    if not fname:
        raise ValueError("No image filename was provided.")

    loaded = _load_resized_image_b64(fname, max_px=1024)
    if not loaded:
        raise ValueError(f"Uploaded image not found or unreadable: {fname}")
    mime, b64 = loaded

    object_info: dict[str, Any] | None = None
    try:
        object_info = await client.get_object_info("QwenVL_Unified")
    except Exception:
        object_info = None

    preset_options = _extract_combo_options(object_info, "QwenVL_Unified", "preset_prompt")
    chosen_preset, use_instruction = _resolve_qwenvl_preset(preset_options, preset_prompt)

    model_options = _extract_combo_options(object_info, "QwenVL_Unified", "model_name")
    chosen_model = QWENVL_HERETIC_MODEL
    if model_options and chosen_model not in model_options:
        heretic_match = next((m for m in model_options if "qwen35-9b-heretic-forge" in m.lower()), None)
        if heretic_match:
            chosen_model = heretic_match

    instruction = (custom_instruction or "").strip() or (_DEFAULT_DESCRIBE_INSTRUCTION if use_instruction else "")
    prompt_graph = build_qwenvl_describe_graph(
        model_name=chosen_model,
        preset_prompt=chosen_preset,
        instruction=instruction,
    )

    job_input = {
        "prompt_graph": prompt_graph,
        "images": [b64],
        "job_name": "translator_qwenvl_describe",
    }
    job_id = await client.run(job_input)
    result = await client.wait_for_completion(job_id)
    status = str(result.get("status") or "").upper()
    if status != "COMPLETED":
        err = result.get("error") or status or "Unknown RunPod error"
        raise RuntimeError(f"QwenVL image description failed ({status}): {err}")

    output = result.get("output") if isinstance(result.get("output"), dict) else {}
    texts = output.get("texts") if isinstance(output.get("texts"), dict) else {}
    raw_desc = texts.get("Final prompt")
    if not raw_desc:
        raw_desc = next((v for v in texts.values() if isinstance(v, str) and v.strip()), "")
    description = _clean_qwenvl_description(str(raw_desc or ""))
    if not description:
        raise RuntimeError("QwenVL returned an empty image description.")

    return {
        "description": description,
        "model": chosen_model,
        "endpoint_id": endpoint_id,
    }
