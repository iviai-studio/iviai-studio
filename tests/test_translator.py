"""Unit tests for prompt translation, token protection, providers, and job history persistence."""

from __future__ import annotations

import asyncio
import time
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from forgehub_backend.config import SETTINGS
from forgehub_backend.job_store import JobStore
from forgehub_backend.models import JobRecord, PromptTranslation
from forgehub_backend.translator import (
    _cache,
    protect_prompt_tokens,
    restore_prompt_tokens,
    translate_text,
)


def test_protect_and_restore_prompt_tokens():
    src = "A __char/hair__ woman with <lora:detail:0.8> and (cinematic lighting:1.3) in Paris"
    protected, tokens = protect_prompt_tokens(src)
    assert "__char/hair__" not in protected
    assert "<lora:detail:0.8>" not in protected
    assert ":1.3)" not in protected
    assert "[[FH0]]" in protected
    assert "[[FH1]]" in protected
    assert "[[FH2]]" in protected

    # Simulate Google Translate adding spaces inside brackets
    simulated_translated = protected.replace("[[FH0]]", "[[ FH0 ]]").replace("[[fh1]]", "[[fh1]]")
    restored = restore_prompt_tokens(simulated_translated, tokens)
    assert restored == src


def _mock_aiohttp_session(json_payload: dict | list, status: int = 200):
    resp = AsyncMock()
    resp.status = status
    resp.json = AsyncMock(return_value=json_payload)
    resp.text = AsyncMock(return_value=str(json_payload))
    resp.__aenter__ = AsyncMock(return_value=resp)
    resp.__aexit__ = AsyncMock(return_value=False)

    session = MagicMock()
    session.get = MagicMock(return_value=resp)
    session.post = MagicMock(return_value=resp)
    session.__aenter__ = AsyncMock(return_value=session)
    session.__aexit__ = AsyncMock(return_value=False)
    return session


def test_translate_google_free_and_cache():
    _cache.clear()
    session = _mock_aiohttp_session([[["A cinematic portrait", "Um retrato cinematográfico", None, None]], None, "pt"])
    with patch("forgehub_backend.translator.aiohttp.ClientSession", return_value=session):
        res1 = asyncio.run(
            translate_text(
                text="Um retrato cinematográfico",
                source_lang="pt-BR",
                target_lang="en",
                provider="google_free",
            )
        )
        assert res1["translated_text"] == "A cinematic portrait"
        assert res1["cached"] is False
        assert res1["provider"] == "google_free"

        res2 = asyncio.run(
            translate_text(
                text="Um retrato cinematográfico",
                source_lang="pt-BR",
                target_lang="en",
                provider="google_free",
            )
        )
        assert res2["translated_text"] == "A cinematic portrait"
        assert res2["cached"] is True
        assert session.get.call_count == 1


def test_translate_google_cloud_records_monthly_chars(tmp_path: Path):
    _cache.clear()
    store = JobStore(tmp_path / "jobs.db")
    old_key = SETTINGS.translator_google_cloud_key
    SETTINGS.translator_google_cloud_key = "test-gcloud-key"
    try:
        session = _mock_aiohttp_session(
            {"data": {"translations": [{"translatedText": "Golden hour &amp; sunset", "detectedSourceLanguage": "pt"}]}}
        )
        with patch("forgehub_backend.translator.aiohttp.ClientSession", return_value=session):
            res = asyncio.run(
                translate_text(
                    text="Hora dourada e pôr do sol",
                    source_lang="pt-BR",
                    target_lang="en",
                    provider="google_cloud",
                    store=store,
                )
            )
        assert res["translated_text"] == "Golden hour & sunset"
        assert res["monthly_chars_used"] == len("Hora dourada e pôr do sol")
    finally:
        SETTINGS.translator_google_cloud_key = old_key


def test_translate_gemini_and_llm():
    _cache.clear()
    old_gem = SETTINGS.translator_gemini_api_key
    old_llm = SETTINGS.chat_llm_url
    SETTINGS.translator_gemini_api_key = "test-gem-key"
    SETTINGS.chat_llm_url = "http://127.0.0.1:11434/v1"
    try:
        gem_session = _mock_aiohttp_session(
            {"candidates": [{"content": {"parts": [{"text": "Wide shot of a neon alley"}]}}]}
        )
        with patch("forgehub_backend.translator.aiohttp.ClientSession", return_value=gem_session):
            res_gem = asyncio.run(
                translate_text(
                    text="Plano aberto de um beco neon",
                    source_lang="pt-BR",
                    target_lang="en",
                    provider="gemini",
                )
            )
        assert res_gem["translated_text"] == "Wide shot of a neon alley"

        llm_session = _mock_aiohttp_session(
            {"choices": [{"message": {"content": "Medium shot, soft backlighting"}}]}
        )
        with patch("forgehub_backend.translator.aiohttp.ClientSession", return_value=llm_session):
            res_llm = asyncio.run(
                translate_text(
                    text="Plano médio, contraluz suave",
                    source_lang="pt-BR",
                    target_lang="en",
                    provider="llm",
                )
            )
        assert res_llm["translated_text"] == "Medium shot, soft backlighting"
    finally:
        SETTINGS.translator_gemini_api_key = old_gem
        SETTINGS.chat_llm_url = old_llm


def test_translate_missing_keys_raise_value_error():
    _cache.clear()
    old_gem = SETTINGS.translator_gemini_api_key
    SETTINGS.translator_gemini_api_key = ""
    try:
        with pytest.raises(ValueError):
            asyncio.run(
                translate_text(
                    text="Olá",
                    source_lang="pt-BR",
                    target_lang="en",
                    provider="gemini",
                )
            )
    finally:
        SETTINGS.translator_gemini_api_key = old_gem


def test_job_store_prompt_translation_roundtrip_and_bilingual_search(tmp_path: Path):
    store = JobStore(tmp_path / "jobs.db")
    pt = PromptTranslation(
        native_lang="pt-BR",
        native_prompt="pôr do sol na praia",
        english_prompt="sunset on the beach",
        provider="google_free",
    )
    rec = JobRecord(
        job_id="job-tr-1",
        workflow_id="wf-1",
        workflow_name="Test WF",
        status="success",
        created_at=time.time(),
        parameters={"prompt": "sunset on the beach"},
        prompt_translation=pt,
    )
    store.create_job(rec)

    fetched = store.get_job("job-tr-1", check_files=False)
    assert fetched is not None
    assert fetched.prompt_translation is not None
    assert fetched.prompt_translation.native_prompt == "pôr do sol na praia"
    assert fetched.prompt_translation.english_prompt == "sunset on the beach"

    # Bilingual search: query in Portuguese finds the job
    jobs, total = store.list_jobs(q="pôr do sol", check_files=False)
    assert total == 1
    assert jobs[0].job_id == "job-tr-1"


def test_translate_with_unsaved_api_key_and_model_override():
    _cache.clear()
    old_gem = SETTINGS.translator_gemini_api_key
    SETTINGS.translator_gemini_api_key = ""
    try:
        gem_session = _mock_aiohttp_session(
            {"candidates": [{"content": {"parts": [{"text": "Cinematic lighting"}]}}]}
        )
        with patch("forgehub_backend.translator.aiohttp.ClientSession", return_value=gem_session):
            res = asyncio.run(
                translate_text(
                    text="Iluminação cinematográfica",
                    source_lang="pt-BR",
                    target_lang="en",
                    provider="gemini",
                    api_key="unsaved-gem-key",
                    model="gemini-3.5-flash-lite",
                )
            )
        assert res["translated_text"] == "Cinematic lighting"
        assert res["cached"] is False
        call_args = gem_session.post.call_args
        assert "gemini-3.5-flash-lite:generateContent" in call_args.args[0]
        assert call_args.kwargs["params"]["key"] == "unsaved-gem-key"
    finally:
        SETTINGS.translator_gemini_api_key = old_gem


def test_list_gemini_models_filters_and_endpoint():
    from fastapi.testclient import TestClient
    from forgehub_backend import main as backend_main
    from forgehub_backend.translator import list_gemini_models

    payload = {
        "models": [
            {"name": "models/gemini-2.5-flash", "displayName": "Gemini 2.5 Flash", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-3.5-flash-lite", "displayName": "Gemini 3.5 Flash Lite", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-embedding-001", "displayName": "Embedding", "supportedGenerationMethods": ["embedContent"]},
            {"name": "models/imagen-3.0-generate-002", "displayName": "Imagen 3", "supportedGenerationMethods": ["predict"]},
            {"name": "models/gemini-2.5-flash-tts", "displayName": "TTS", "supportedGenerationMethods": ["generateContent"]},
        ]
    }
    session = _mock_aiohttp_session(payload)
    with patch("forgehub_backend.translator.aiohttp.ClientSession", return_value=session):
        models = asyncio.run(list_gemini_models(api_key="test-key"))
    assert [m["id"] for m in models] == ["gemini-2.5-flash", "gemini-3.5-flash-lite"]

    with patch("forgehub_backend.translator.list_gemini_models", return_value=models):
        with TestClient(backend_main.app) as client:
            resp = client.post("/translator/gemini-models", json={"api_key": "test-key"})
            assert resp.status_code == 200
            assert resp.json()["models"] == models


def test_describe_image_with_qwenvl_success():
    from forgehub_backend.translator import QWENVL_HERETIC_MODEL, describe_image_with_qwenvl

    fake_client = MagicMock()
    fake_client.get_object_info = AsyncMock(
        return_value={
            "QwenVL_Unified": {
                "input": {
                    "required": {
                        "model_name": [[QWENVL_HERETIC_MODEL]],
                        "preset_prompt": [["MiniMax › H3-Image Edit", "IMG › Detailed", "IMG › Simple"]],
                    }
                }
            }
        }
    )
    fake_client.run = AsyncMock(return_value="job-qwenvl-1")
    fake_client.wait_for_completion = AsyncMock(
        return_value={
            "status": "COMPLETED",
            "output": {
                "texts": {
                    "Final prompt": '<think>internal</think> "A cinematic portrait in warm neon rain."',
                }
            },
        }
    )

    with patch("forgehub_backend.translator._load_resized_image_b64", return_value=("image/jpeg", "ZmFrZQ==")):
        res = asyncio.run(
            describe_image_with_qwenvl(
                client=fake_client,
                endpoint_id="ep-123",
                image_filename="sample.png",
            )
        )

    assert res["description"] == "A cinematic portrait in warm neon rain."
    assert res["model"] == QWENVL_HERETIC_MODEL
    assert res["endpoint_id"] == "ep-123"
    sent_input = fake_client.run.call_args.args[0]
    assert sent_input["images"] == ["ZmFrZQ=="]
    qwenvl_node = sent_input["prompt_graph"]["2"]["inputs"]
    assert qwenvl_node["model_name"] == QWENVL_HERETIC_MODEL
    assert qwenvl_node["preset_prompt"] == "IMG › Detailed"
    assert qwenvl_node["prompt"] == ""
    assert qwenvl_node["keep_model_loaded"] is False


def test_describe_image_with_qwenvl_errors():
    from forgehub_backend.translator import describe_image_with_qwenvl

    fake_client = MagicMock()
    with patch("forgehub_backend.translator._load_resized_image_b64", return_value=None):
        with pytest.raises(ValueError, match="not found"):
            asyncio.run(
                describe_image_with_qwenvl(
                    client=fake_client,
                    endpoint_id="ep-123",
                    image_filename="missing.png",
                )
            )

    fake_client.get_object_info = AsyncMock(side_effect=RuntimeError("offline"))
    fake_client.run = AsyncMock(return_value="job-err")
    fake_client.wait_for_completion = AsyncMock(return_value={"status": "FAILED", "error": "OOM"})
    with patch("forgehub_backend.translator._load_resized_image_b64", return_value=("image/jpeg", "ZmFrZQ==")):
        with pytest.raises(RuntimeError, match="FAILED"):
            asyncio.run(
                describe_image_with_qwenvl(
                    client=fake_client,
                    endpoint_id="ep-123",
                    image_filename="sample.png",
                )
            )


def test_describe_translator_image_endpoint():
    from fastapi.testclient import TestClient
    from forgehub_backend import main as backend_main

    old_ep = SETTINGS.runpod_endpoint_id
    old_key = SETTINGS.runpod_api_key
    try:
        SETTINGS.runpod_endpoint_id = ""
        SETTINGS.runpod_api_key = ""
        with TestClient(backend_main.app) as client:
            resp = client.post("/translator/describe-image", json={"image": "sample.png"})
            assert resp.status_code == 400

        SETTINGS.runpod_endpoint_id = "https://example-pod.proxy.runpod.net"
        expected = {
            "description": "Sunlit mountain cabin in winter",
            "model": "GGUF: Qwen3.8-27B-Heretic-RVN-Q4_K_M.gguf",
            "endpoint_id": "https://example-pod.proxy.runpod.net",
        }
        with patch("forgehub_backend.translator.describe_image_with_qwenvl", return_value=expected):
            with TestClient(backend_main.app) as client:
                resp = client.post(
                    "/translator/describe-image",
                    json={"image": "sample.png", "workflow_id": "nonexistent-wf"},
                )
                assert resp.status_code == 200
                assert resp.json() == expected
    finally:
        SETTINGS.runpod_endpoint_id = old_ep
        SETTINGS.runpod_api_key = old_key


@pytest.mark.asyncio
async def test_translate_llm_image_fallback_to_text_only():
    from unittest.mock import AsyncMock
    from forgehub_backend import translator

    old_url = SETTINGS.chat_llm_url
    old_model = SETTINGS.chat_llm_model
    try:
        SETTINGS.chat_llm_url = "https://example-llm.test/v1"
        SETTINGS.chat_llm_model = "text-only-model"

        class _FakeResp:
            def __init__(self, status: int, payload: dict):
                self.status = status
                self._payload = payload

            async def json(self, content_type=None):
                return self._payload

            async def __aenter__(self):
                return self

            async def __aexit__(self, exc_type, exc, tb):
                return False

        calls: list[dict] = []

        class _FakeSession:
            def __init__(self, *args, **kwargs):
                pass

            def post(self, url, headers=None, json=None):
                calls.append(json)
                if len(calls) == 1:
                    return _FakeResp(400, {"error": {"message": "image_url not supported"}})
                return _FakeResp(200, {"choices": [{"message": {"content": "A sunlit mountain cabin"}}]})

            async def __aenter__(self):
                return self

            async def __aexit__(self, exc_type, exc, tb):
                return False

        with (
            patch("forgehub_backend.translator._load_resized_image_b64", return_value=("image/jpeg", "ZmFrZQ==")),
            patch("forgehub_backend.translator.aiohttp.ClientSession", _FakeSession),
        ):
            res = await translator.translate_text(
                text="Uma cabana na montanha ao sol",
                source_lang="pt",
                target_lang="en",
                provider="llm",
                images=["test.png"],
            )

        assert len(calls) == 2
        assert isinstance(calls[0]["messages"][1]["content"], list)
        assert isinstance(calls[1]["messages"][1]["content"], str)
        assert res["translated_text"] == "A sunlit mountain cabin"
        assert res["warning"] is not None
        assert "text only" in res["warning"].lower()
    finally:
        SETTINGS.chat_llm_url = old_url
        SETTINGS.chat_llm_model = old_model
