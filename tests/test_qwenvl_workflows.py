"""Regression tests for QwenVL GGUF model references and VRAM safety in official workflows."""

import json
from pathlib import Path

WORKFLOWS_DIR = Path(__file__).resolve().parents[1] / "workflows"
EXPECTED_QWENVL_MODEL = "GGUF: qwen35-9b-heretic-forge-Q6_K.gguf"
EXPECTED_LTX_DIRECTOR_MODEL = (
    "Qwen3.5-9B-Heretic-Forge-GGUF :: qwen35-9b-heretic-forge-Q6_K.gguf"
)


def test_official_workflows_use_qwen35_heretic_forge_and_unload_vram():
    qwenvl_nodes = 0
    director_nodes = 0

    for path in sorted(WORKFLOWS_DIR.glob("*.json")):
        if path.name.endswith(".meta.json"):
            continue
        raw = path.read_text(encoding="utf-8")
        assert "Qwen3.5-9B-The-Defiant-Fable" not in raw, (
            f"Legacy Qwen3.5-9B reference still present in {path.name}"
        )
        assert "Qwen3.8-27B-Heretic-RVN-Q4_K_M" not in raw, (
            f"Legacy Qwen3.8-27B reference still present in {path.name}"
        )
        data = json.loads(raw)
        if not isinstance(data, dict):
            continue
        for nid, node in data.items():
            if not isinstance(node, dict):
                continue
            ct = str(node.get("class_type") or "")
            inp = node.get("inputs") or {}
            if "QwenVL_Unified" in ct:
                qwenvl_nodes += 1
                assert inp.get("model_name") == EXPECTED_QWENVL_MODEL, (
                    f"{path.name} node {nid} ({ct}) has model_name={inp.get('model_name')!r}"
                )
                assert inp.get("keep_model_loaded") is False, (
                    f"{path.name} node {nid} ({ct}) must set keep_model_loaded=False to release VRAM before diffusion"
                )
                if ct == "QwenVL_Unified":
                    assert "style_tag" in inp, (
                        f"{path.name} node {nid} ({ct}) is missing required input 'style_tag'"
                    )
            elif ct == "LTXDirector":
                director_nodes += 1
                assert inp.get("enhancer_model") == EXPECTED_LTX_DIRECTOR_MODEL, (
                    f"{path.name} node {nid} ({ct}) has enhancer_model={inp.get('enhancer_model')!r}"
                )

    assert qwenvl_nodes == 13
    assert director_nodes == 1
