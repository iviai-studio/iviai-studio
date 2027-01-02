"""Tests for optional Prompt Assist LLM prompt enhancement."""

import pytest

from forgehub_backend.chat_proxy import CHAT_PROXY, ChatProxy
from forgehub_backend.config import SETTINGS
from forgehub_backend.main import _submit_single_job
from forgehub_backend.models import ExecuteRequest, WorkflowMeta
from forgehub_backend.prompt_enhancer import (
    EnhanceResult,
    build_enhancer_system_prompt,
    clean_enhanced_prompt,
    enhance_prompt,
)


class _DummyStore:
    def create_job(self, rec):
        self.last_rec = rec


class _DummyBackend:
    def __init__(self):
        self.store = _DummyStore()
        self.queued = []

    async def queue(self, workflow, parameters, job_input, *, client_id=None, job_meta=None, public_endpoint=False, provider="runpod", send_partner_key=False, **_kwargs):
        self.queued.append(
            {
                "workflow": workflow,
                "parameters": parameters,
                "job_input": job_input,
                "job_meta": job_meta,
                "public_endpoint": public_endpoint,
            }
        )
        return "job-123"


def _mmh3_meta() -> WorkflowMeta:
    return WorkflowMeta(
        id="mmh3-i2va",
        name="MiniMax H3 I2VA",
        outputs=["video", "audio"],
        parameters=[
            {"key": "prompt", "type": "text", "target": "job"},
            {"key": "images", "type": "images", "target": "job", "max": 1},
            {"key": "seconds", "type": "select", "target": "job", "default": "5"},
            {"key": "enhance", "type": "bool", "target": "job", "default": True},
            {"key": "vl_preset", "type": "select", "target": "job", "default": "MiniMax › SFW I2VA"},
        ],
    )


def test_clean_enhanced_prompt_strips_think_fences_and_quotes():
    raw = '<think>planning...</think>\n```text\n**Prompt:** "A woman smiles softly in golden hour light."\n```'
    assert clean_enhanced_prompt(raw) == "A woman smiles softly in golden hour light."


def test_build_system_prompt_covers_workflow_families():
    mmh3 = build_enhancer_system_prompt(_mmh3_meta(), vl_preset="MiniMax › SFW I2VA", seconds="10", has_images=True)
    assert "subject_definitions:" in mmh3
    assert "10s" in mmh3

    ltx = build_enhancer_system_prompt(
        WorkflowMeta(id="ltx-i2va-t2va", name="LTX", outputs=["video", "audio"]),
        vl_preset="LTX › SFW T2V",
        seconds="5",
    )
    assert "LTX 2.5" in ltx
    assert "5s" in ltx

    director = build_enhancer_system_prompt(
        WorkflowMeta(id="mmh3-director-native", name="Director", outputs=["video", "audio"]),
    )
    assert "exact same number of lines" in director


def test_attach_images_openai_formats_data_urls():
    msgs = [
        {"role": "system", "content": "sys"},
        {"role": "user", "content": "hello"},
    ]
    out = ChatProxy._attach_images_openai(msgs, ["iVBORw0KGgoAAAANS"])
    assert isinstance(out[1]["content"], list)
    assert out[1]["content"][0] == {"type": "text", "text": "hello"}
    assert out[1]["content"][1]["type"] == "image_url"
    assert out[1]["content"][1]["image_url"]["url"].startswith("data:image/png;base64,")


@pytest.mark.asyncio
async def test_submit_single_job_strips_legacy_enhance_engine_without_runtime_llm(monkeypatch):
    called = False

    async def fake_enhance(*args, **kwargs):
        nonlocal called
        called = True
        return EnhanceResult(prompt="SHOULD NOT RUN")

    monkeypatch.setattr("forgehub_backend.main.enhance_prompt", fake_enhance)

    backend = _DummyBackend()
    req = ExecuteRequest(
        workflow_id="mmh3-i2va",
        parameters={
            "prompt": "a surfer riding a wave",
            "enhance": True,
            "enhance_engine": "prompt_assist",
            "vl_preset": "MiniMax › SFW I2VA",
            "seconds": "5",
        },
    )
    job_id = await _submit_single_job(backend, {}, _mmh3_meta(), req, "ep-1")
    assert job_id == "job-123"
    assert called is False
    assert len(backend.queued) == 1
    queued = backend.queued[0]
    assert queued["job_input"]["prompt"] == "a surfer riding a wave"
    assert queued["job_input"]["enhance"] is True
    assert "enhance_engine" not in queued["job_input"]


def test_settings_ignores_and_prunes_legacy_enhancer_default_engine(tmp_path, monkeypatch):
    from forgehub_backend import config as cfg

    settings_path = tmp_path / "settings.json"
    settings_path.write_text('{"enhancer_default_engine": "prompt_assist", "lang": "pt"}', encoding="utf-8")
    monkeypatch.setattr(cfg, "SETTINGS_FILE", settings_path)

    cfg.load_overrides()
    assert not hasattr(cfg.SETTINGS, "enhancer_default_engine")
    assert cfg.SETTINGS.lang == "pt"

    cfg.save_overrides({"outputs_hidden": False})
    saved = cfg._read_json_file(settings_path)
    assert "enhancer_default_engine" not in saved


@pytest.mark.asyncio
async def test_submit_single_job_qwenvl_leaves_worker_enhancer_untouched(monkeypatch):
    called = False

    async def fake_enhance(*args, **kwargs):
        nonlocal called
        called = True
        return EnhanceResult(prompt="SHOULD NOT RUN")

    monkeypatch.setattr("forgehub_backend.main.enhance_prompt", fake_enhance)

    backend = _DummyBackend()
    req = ExecuteRequest(
        workflow_id="mmh3-i2va",
        parameters={
            "prompt": "a cat on a rooftop",
            "enhance": True,
            "enhance_engine": "qwenvl",
            "vl_preset": "MiniMax › SFW I2VA",
        },
    )
    await _submit_single_job(backend, {}, _mmh3_meta(), req, "ep-1")
    assert called is False
    assert backend.queued[0]["job_input"]["prompt"] == "a cat on a rooftop"
    assert backend.queued[0]["job_input"]["enhance"] is True
    assert "enhance_engine" not in backend.queued[0]["job_input"]


@pytest.mark.asyncio
async def test_submit_single_job_enhance_false_skips_prompt_assist(monkeypatch):
    called = False

    async def fake_enhance(*args, **kwargs):
        nonlocal called
        called = True
        return EnhanceResult(prompt="SHOULD NOT RUN")

    monkeypatch.setattr("forgehub_backend.main.enhance_prompt", fake_enhance)

    backend = _DummyBackend()
    req = ExecuteRequest(
        workflow_id="mmh3-i2va",
        parameters={
            "prompt": "raw prompt",
            "enhance": False,
            "enhance_engine": "prompt_assist",
        },
    )
    await _submit_single_job(backend, {}, _mmh3_meta(), req, "ep-1")
    assert called is False
    assert backend.queued[0]["job_input"]["prompt"] == "raw prompt"
    assert backend.queued[0]["job_input"]["enhance"] is False


@pytest.mark.asyncio
async def test_enhance_prompt_respects_use_vision_flag(monkeypatch):
    seen = {}

    async def fake_complete(messages, *, images=None, model="", temperature=0.7, max_tokens=None):
        seen["images"] = images
        return "Polished prompt", bool(images), None

    monkeypatch.setattr(CHAT_PROXY, "complete_llm", fake_complete)

    res = await enhance_prompt(
        "sunset beach",
        _mmh3_meta(),
        images=["abc123"],
        use_vision=False,
    )
    assert res.prompt == "Polished prompt"
    assert seen["images"] == []
    assert res.used_vision is False


def test_settings_json_persists_favorites_including_empty_and_false(tmp_path, monkeypatch):
    from forgehub_backend import config as cfg

    settings_path = tmp_path / "settings.json"
    monkeypatch.setattr(cfg, "SETTINGS_FILE", settings_path)
    monkeypatch.setattr(cfg.SETTINGS, "favorite_workflows", [])
    monkeypatch.setattr(cfg.SETTINGS, "favorites_only_default", False)

    cfg.save_overrides({"favorite_workflows": ["mmh3-i2va", "ltx-i2va-t2va", "mmh3-i2va"], "favorites_only_default": True})
    assert cfg.SETTINGS.favorite_workflows == ["mmh3-i2va", "ltx-i2va-t2va"]
    assert cfg.SETTINGS.favorites_only_default is True

    # Emptying the list and disabling the boolean must persist cleanly (not be ignored as falsy).
    cfg.save_overrides({"favorite_workflows": [], "favorites_only_default": False})
    assert cfg.SETTINGS.favorite_workflows == []
    assert cfg.SETTINGS.favorites_only_default is False

    # Reload from disk to confirm persistence.
    cfg.SETTINGS.favorite_workflows = ["stale"]
    cfg.SETTINGS.favorites_only_default = True
    cfg.load_overrides()
    assert cfg.SETTINGS.favorite_workflows == []
    assert cfg.SETTINGS.favorites_only_default is False


def test_settings_json_persists_ui_preferences_including_zero_and_empty(tmp_path, monkeypatch):
    from forgehub_backend import config as cfg

    settings_path = tmp_path / "settings.json"
    monkeypatch.setattr(cfg, "SETTINGS_FILE", settings_path)
    monkeypatch.setattr(cfg.SETTINGS, "lang", "en")
    monkeypatch.setattr(cfg.SETTINGS, "outputs_pagination_mode", "continuous")
    monkeypatch.setattr(cfg.SETTINGS, "outputs_page_size", 100)
    monkeypatch.setattr(cfg.SETTINGS, "batch_confirm_threshold", 20)
    monkeypatch.setattr(cfg.SETTINGS, "outputs_hidden", False)
    monkeypatch.setattr(cfg.SETTINGS, "collapsed_groups", [])

    cfg.save_overrides(
        {
            "lang": "es",
            "outputs_pagination_mode": "paged",
            "outputs_page_size": 200,
            "batch_confirm_threshold": 0,
            "outputs_hidden": True,
            "collapsed_groups": ["LTX 2.5", "RunPod Cloud"],
        }
    )
    assert cfg.SETTINGS.lang == "es"
    assert cfg.SETTINGS.outputs_pagination_mode == "paged"
    assert cfg.SETTINGS.outputs_page_size == 200
    assert cfg.SETTINGS.batch_confirm_threshold == 0
    assert cfg.SETTINGS.outputs_hidden is True
    assert cfg.SETTINGS.collapsed_groups == ["LTX 2.5", "RunPod Cloud"]

    # Reset back to falsy values (0, False, []) and reload from disk.
    cfg.save_overrides({"outputs_hidden": False, "collapsed_groups": []})
    cfg.SETTINGS.outputs_hidden = True
    cfg.SETTINGS.collapsed_groups = ["stale"]
    cfg.SETTINGS.batch_confirm_threshold = 99
    cfg.load_overrides()
    assert cfg.SETTINGS.batch_confirm_threshold == 0
    assert cfg.SETTINGS.outputs_hidden is False
    assert cfg.SETTINGS.collapsed_groups == []


def test_settings_json_persists_last_workflow_id(tmp_path, monkeypatch):
    from forgehub_backend import config as cfg

    settings_path = tmp_path / "settings.json"
    monkeypatch.setattr(cfg, "SETTINGS_FILE", settings_path)
    monkeypatch.setattr(cfg.SETTINGS, "last_workflow_id", "")

    cfg.save_overrides({"last_workflow_id": "  mmh3-i2va  "})
    assert cfg.SETTINGS.last_workflow_id == "mmh3-i2va"

    # Saving another setting preserves last_workflow_id on disk.
    cfg.save_overrides({"outputs_hidden": True})
    cfg.SETTINGS.last_workflow_id = ""
    cfg.load_overrides()
    assert cfg.SETTINGS.last_workflow_id == "mmh3-i2va"

    # Clearing with empty string removes it from settings.json and resets SETTINGS.
    cfg.save_overrides({"last_workflow_id": ""})
    assert cfg.SETTINGS.last_workflow_id == ""
    assert "last_workflow_id" not in cfg._read_json_file(settings_path)
    cfg.SETTINGS.last_workflow_id = "stale"
    cfg.SETTINGS.reset_runtime_overrides()
    cfg.load_overrides()
    assert cfg.SETTINGS.last_workflow_id == ""


def test_prompt_enhance_preserves_wildcard_and_lora_tokens(monkeypatch):
    from pathlib import Path
    from fastapi.testclient import TestClient

    from forgehub_backend import main as main_mod
    from forgehub_backend.workflow_catalog import WorkflowCatalog

    main_mod.app.state.catalog = WorkflowCatalog(Path(__file__).resolve().parent.parent / "workflows")
    monkeypatch.setattr(main_mod, "_chat_unavailable", lambda: False)
    seen: dict = {}

    async def fake_complete(messages, *, images=None, model="", temperature=0.7, max_tokens=None):
        seen["messages"] = messages
        return "Enhanced [[FH0]] walking in rain with [[FH1]]", False, None

    monkeypatch.setattr(CHAT_PROXY, "complete_llm", fake_complete)

    client = TestClient(main_mod.app)
    res = client.post(
        "/prompt/enhance",
        json={
            "workflow_id": "ltx25-director",
            "prompt": "A scene in __ltx/style/cinematic__ using <lora:film:0.7>",
        },
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert "[[FH0]]" in seen["messages"][1]["content"]
    assert "[[FH1]]" in seen["messages"][1]["content"]
    assert "__ltx/style/cinematic__" not in seen["messages"][1]["content"]
    assert body["enhanced_prompt"] == "Enhanced __ltx/style/cinematic__ walking in rain with <lora:film:0.7>"


def test_prompt_enhance_resizes_uploaded_images_to_1024px(tmp_path, monkeypatch):
    import base64
    import io
    from pathlib import Path

    from fastapi.testclient import TestClient
    from PIL import Image

    from forgehub_backend import main as main_mod
    from forgehub_backend.workflow_catalog import WorkflowCatalog

    uploads_dir = tmp_path / "uploads"
    uploads_dir.mkdir(parents=True, exist_ok=True)
    img_path = uploads_dir / "big.png"
    Image.new("RGB", (2048, 1024), (10, 20, 30)).save(img_path, format="PNG")

    main_mod.app.state.catalog = WorkflowCatalog(Path(__file__).resolve().parent.parent / "workflows")
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "enhancer_send_images", True)
    monkeypatch.setattr(main_mod, "_chat_unavailable", lambda: False)

    received_images: list[str] = []

    async def fake_complete(messages, *, images=None, model="", temperature=0.7, max_tokens=None):
        received_images.extend(images or [])
        return "Detailed resized scene", True, None

    monkeypatch.setattr(CHAT_PROXY, "complete_llm", fake_complete)

    client = TestClient(main_mod.app)
    res = client.post(
        "/prompt/enhance",
        json={
            "workflow_id": "ltx25-director",
            "prompt": "describe",
            "images": ["big.png"],
        },
    )
    assert res.status_code == 200, res.text
    assert len(received_images) == 1
    decoded = base64.b64decode(received_images[0])
    with Image.open(io.BytesIO(decoded)) as out_img:
        assert max(out_img.size) <= 1024
        assert out_img.size == (1024, 512)


def test_enhance_storyboard_single_scene_uses_context_and_preserves_tokens(monkeypatch):
    from pathlib import Path
    from fastapi.testclient import TestClient

    from forgehub_backend import main as main_mod
    from forgehub_backend.workflow_catalog import WorkflowCatalog

    main_mod.app.state.catalog = WorkflowCatalog(Path(__file__).resolve().parent.parent / "workflows")
    monkeypatch.setattr(main_mod, "_chat_unavailable", lambda: False)
    seen: dict = {}

    async def fake_complete(messages, *, images=None, model="", temperature=0.7, max_tokens=None):
        seen["messages"] = messages
        return "She smiles slowly as [[FH1]] drifts past the window", False, None

    monkeypatch.setattr(CHAT_PROXY, "complete_llm", fake_complete)

    client = TestClient(main_mod.app)
    res = client.post(
        "/prompt/enhance-storyboard",
        json={
            "workflow_id": "ltx25-director",
            "mode": "scene",
            "target_scene_index": 1,
            "global_prompt": "Warm 35mm __ltx/style/cinematic__ film",
            "scenes": [
                {"prompt": "She enters the room", "seconds": 4},
                {"prompt": "She turns with __ltx/fx/fog__", "seconds": 6},
                {"prompt": "She steps outside", "seconds": 5},
            ],
            "vl_preset": "LTX › Director",
        },
    )
    assert res.status_code == 200, res.text
    body = res.json()
    user_msg = seen["messages"][1]["content"]
    assert "Global prompt" in user_msg
    assert "Previous scene" in user_msg
    assert "Next scene" in user_msg
    assert "[[FH1]]" in user_msg
    assert body["mode"] == "scene"
    assert body["target_scene_index"] == 1
    assert body["scenes"] == ["She smiles slowly as __ltx/fx/fog__ drifts past the window"]


def test_enhance_storyboard_all_returns_structured_json_and_preserves_tokens(monkeypatch):
    from pathlib import Path
    from fastapi.testclient import TestClient

    from forgehub_backend import main as main_mod
    from forgehub_backend.workflow_catalog import WorkflowCatalog

    main_mod.app.state.catalog = WorkflowCatalog(Path(__file__).resolve().parent.parent / "workflows")
    monkeypatch.setattr(main_mod, "_chat_unavailable", lambda: False)

    async def fake_complete(messages, *, images=None, model="", temperature=0.7, max_tokens=None):
        return (
            '<think>planning</think>\n```json\n'
            '{"global_prompt": "Golden hour [[FH0]] look", "scenes": ["First shot opening", "Second shot with [[FH1]]"]}\n'
            '```'
        ), False, None

    monkeypatch.setattr(CHAT_PROXY, "complete_llm", fake_complete)

    client = TestClient(main_mod.app)
    res = client.post(
        "/prompt/enhance-storyboard",
        json={
            "workflow_id": "ltx25-director",
            "mode": "all",
            "global_prompt": "Style __ltx/style/cinematic__",
            "scenes": [
                {"prompt": "shot 1", "seconds": 5},
                {"prompt": "shot 2 <lora:rain:0.6>", "seconds": 5},
            ],
            "total_seconds": 10,
            "vl_preset": "LTX › Director",
        },
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["mode"] == "all"
    assert body["global_prompt"] == "Golden hour __ltx/style/cinematic__ look"
    assert body["scenes"] == ["First shot opening", "Second shot with <lora:rain:0.6>"]
