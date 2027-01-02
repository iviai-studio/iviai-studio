"""Compile Director workflow parameters into node-level timeline_data JSON on ForgeHub."""

from __future__ import annotations

import json
import re
import uuid
from typing import Any

from forgehub_backend.executor import _as_b64
from forgehub_backend.models import WorkflowMeta

DIRECTOR_JOB_KEYS: frozenset[str] = frozenset({
    "prompt",
    "segments",
    "segment_seconds",
    "seconds",
    "fps",
    "global_prompt",
    "style",
    "subject_description",
    "reference_mode",
    "enhance",
    "vl_preset",
    "image_size",
    "images",
})


def _strip_tag(val: Any) -> str:
    s = str(val or "").strip()
    if not s or s.lower() == "none":
        return ""
    return re.sub(r"^\[[^\]]*\]\s*-\s*", "", s).strip()


def _parse_size(raw: Any) -> tuple[int, int] | None:
    s = str(raw or "").strip()
    if not s or s.lower().startswith("auto"):
        return None
    m = re.match(r"(\d+)\s*[xX*]\s*(\d+)", s)
    if not m:
        return None
    return int(m.group(1)), int(m.group(2))


def _is_truthy(val: Any, default: bool = True) -> bool:
    if val is None:
        return default
    if isinstance(val, bool):
        return val
    return str(val).strip().lower() not in ("false", "off", "0", "")


async def compile_director_params(
    workflow: dict[str, Any],
    meta: WorkflowMeta,
    job_params: dict[str, Any],
    node_params: dict[str, Any],
    request_images: list[str],
    pre_texts: dict[str, str],
) -> list[str]:
    """Compile Director timeline_data & companion widgets into node_params.

    Returns the image list to forward to the RunPod worker (empty for MMH3
    because the charsheet is embedded as base64 inside timeline_data; preserved
    for LTX25 where keyframes use {{media:images[i]}} placeholders).
    """
    cfg = meta.director_config or {}
    kind = str(cfg.get("kind") or "")
    nid = str(cfg.get("node_id") or "")
    if not kind or not nid:
        return list(request_images)

    if kind == "minimax_h3":
        fps = int(cfg.get("fps") or 24)
        raw_prompt = node_params.get(f"{nid}:local_prompts")
        if raw_prompt is None:
            raw_prompt = job_params.pop("prompt", "")
        else:
            job_params.pop("prompt", None)
        ideas = [line.strip() for line in str(raw_prompt or "").splitlines() if line.strip()]

        style_text = _strip_tag(job_params.pop("style", ""))
        global_raw = str(job_params.pop("global_prompt", "") or "").strip()
        global_prompt = "\n".join(x for x in (style_text, global_raw) if x)
        subject_desc = str(job_params.pop("subject_description", "") or "").strip()
        ref_raw = str(job_params.pop("reference_mode", "REF2VA") or "REF2VA")
        ref_mode = "OFF" if ref_raw.strip().lower().startswith("off") else "REF2VA"
        seconds = max(1, int(float(job_params.pop("seconds", 10) or 10)))
        enhance_on = _is_truthy(job_params.pop("enhance", True), default=True)
        vl_preset = str(job_params.pop("vl_preset", "") or "")
        size_raw = job_params.pop("image_size", "")

        if enhance_on and ideas:
            from forgehub_backend.main import _chat_unavailable
            from forgehub_backend.prompt_enhancer import enhance_prompt

            if not _chat_unavailable():
                try:
                    res = await enhance_prompt(
                        "\n".join(ideas),
                        meta,
                        vl_preset=vl_preset,
                        seconds=seconds,
                        style=style_text,
                    )
                    enhanced_lines = [l.strip() for l in res.prompt.splitlines() if l.strip()]
                    if len(enhanced_lines) == len(ideas):
                        ideas = enhanced_lines
                    pre_texts["Director Prompt Assist"] = res.prompt
                except Exception as exc:
                    pre_texts["Director (note)"] = f"Prompt Assist failed ({exc}); using raw scene prompts."
            else:
                pre_texts["Director (note)"] = "Prompt Assist LLM not configured; using raw scene prompts."

        char_b64 = _as_b64(request_images[0]) if request_images else ""
        if not ideas:
            ideas = [global_prompt or "Cinematic scene."]

        per_sec = max(1, round(seconds / len(ideas)))
        segments = []
        cursor = 0
        for idea in ideas:
            segments.append({
                "id": uuid.uuid4().hex,
                "start": cursor * fps,
                "length": per_sec * fps,
                "prompt": idea,
                "type": "text",
                "isEndFrame": False,
            })
            cursor += per_sec

        total_frames = cursor * fps
        tdata = {
            "mainTrackEnabled": True,
            "audioTrackEnabled": True,
            "motionTrackEnabled": True,
            "propHeight": 90,
            "globalPropHeight": 126,
            "showFilenames": False,
            "showPromptZones": True,
            "overrideAudio": False,
            "inpaint_audio": True,
            "global_prompt": global_prompt,
            "retake_global_prompt": "",
            "overall_soundscape": "",
            "non_diegetic_music": "",
            "prompt_override": "",
            "prompt_override_on": False,
            "retakeMode": False,
            "retakeStart": 0,
            "retakeLength": 0,
            "retakePrompt": "",
            "retakeStrength": 1,
            "retakeVideo": None,
            "normalStartFrame": 0,
            "normalDurationFrames": total_frames,
            "reference_mode": ref_mode,
            "prompt_format": "minimax",
            "analyzeProvider": "qwenvl",
            "analyzeBaseUrl": "",
            "analyzeModel": "",
            "summary": "",
            "task_type_override": "",
            "subjectSlotCount": 1,
            "subjects": [{
                "description": subject_desc,
                "retentionNote": "",
                "images": ([{"b64": char_b64}] if char_b64 else []),
            }],
            "segments": segments,
            "motionSegments": [],
            "audioSegments": [],
        }

        node_params[f"{nid}:timeline_data"] = json.dumps(tdata)
        node_params[f"{nid}:local_prompts"] = " | ".join(s["prompt"] for s in segments)
        node_params[f"{nid}:segment_lengths"] = ",".join(str(s["length"]) for s in segments)
        node_params[f"{nid}:start_frame"] = 0
        node_params[f"{nid}:end_frame"] = total_frames
        node_params[f"{nid}:duration_frames"] = total_frames
        node_params[f"{nid}:start_second"] = 0
        node_params[f"{nid}:end_second"] = cursor
        node_params[f"{nid}:duration_seconds"] = cursor

        parsed_size = _parse_size(size_raw)
        if parsed_size is None:
            node_params[f"{nid}:custom_width"] = 0
            node_params[f"{nid}:custom_height"] = 0
        else:
            node_params[f"{nid}:custom_width"], node_params[f"{nid}:custom_height"] = parsed_size
        return []

    if kind == "ltx25":
        fps = int(float(job_params.pop("fps", cfg.get("fps") or 25) or 25))
        global_prompt = node_params.get(f"{nid}:local_prompts")
        if global_prompt is None:
            global_prompt = str(job_params.pop("prompt", "") or "").strip()
        else:
            job_params.pop("prompt", None)
            global_prompt = str(global_prompt or "").strip()

        raw_segments = str(job_params.pop("segments", "") or "").strip()
        seg_prompts = [s.strip() for s in raw_segments.split("|") if s.strip()] if raw_segments else []
        if not seg_prompts:
            seg_prompts = [global_prompt or "Cinematic scene."]

        total_seconds = max(1.0, float(job_params.pop("seconds", 10) or 10))
        raw_seg_secs = str(job_params.pop("segment_seconds", "") or "").strip()
        custom_secs: list[float] = []
        if raw_seg_secs:
            for part in raw_seg_secs.split(","):
                try:
                    val = float(part.strip())
                    if val > 0:
                        custom_secs.append(val)
                except ValueError:
                    pass

        even_sec = total_seconds / len(seg_prompts)
        durations = [
            custom_secs[i] if i < len(custom_secs) else even_sec
            for i in range(len(seg_prompts))
        ]

        enhance_on = _is_truthy(job_params.pop("enhance", True), default=True)
        vl_preset = str(job_params.pop("vl_preset", "") or "")
        size_raw = job_params.pop("image_size", "")

        segments_list = []
        cursor = 0
        for i, (sp, sec) in enumerate(zip(seg_prompts, durations)):
            length_frames = max(1, int(round(sec * fps)))
            seg_obj: dict[str, Any] = {
                "id": uuid.uuid4().hex,
                "start": cursor,
                "length": length_frames,
                "prompt": sp,
                "isEndFrame": False,
            }
            if i < len(request_images):
                seg_obj["type"] = "image"
                seg_obj["imageFile"] = f"{{{{media:images[{i}]}}}}"
                seg_obj["imageB64"] = ""
            else:
                seg_obj["type"] = "text"
            segments_list.append(seg_obj)
            cursor += length_frames

        total_frames = cursor
        total_sec_actual = round(total_frames / fps, 3)
        tdata = {
            "mainTrackEnabled": True,
            "audioTrackEnabled": True,
            "motionTrackEnabled": True,
            "propHeight": 90,
            "globalPropHeight": 299,
            "showFilenames": False,
            "overrideAudio": False,
            "inpaint_audio": True,
            "global_prompt": global_prompt,
            "retake_global_prompt": "",
            "retakeMode": False,
            "retakeStart": 0,
            "retakeLength": 0,
            "retakePrompt": "",
            "retakeStrength": 1,
            "retakeVideo": None,
            "normalStartFrame": 0,
            "normalDurationFrames": total_frames,
            "segments": segments_list,
            "motionSegments": [],
            "audioSegments": [],
        }

        node_params[f"{nid}:timeline_data"] = json.dumps(tdata)
        node_params[f"{nid}:local_prompts"] = " | ".join(seg_prompts)
        node_params[f"{nid}:segment_lengths"] = ",".join(str(s["length"]) for s in segments_list)
        node_params[f"{nid}:guide_strength"] = ",".join("1.00" for _ in segments_list)
        node_params[f"{nid}:frame_rate"] = fps
        node_params[f"{nid}:start_frame"] = 0
        node_params[f"{nid}:end_frame"] = total_frames
        node_params[f"{nid}:duration_frames"] = total_frames
        node_params[f"{nid}:start_second"] = 0
        node_params[f"{nid}:end_second"] = total_sec_actual
        node_params[f"{nid}:duration_seconds"] = total_sec_actual
        node_params[f"{nid}:enhance"] = enhance_on
        if vl_preset:
            node_params[f"{nid}:enhancer_preset"] = vl_preset

        # Keep PixaromaSaveVideo fps in sync with RIFE 2x multiplier when ForgeEnhance uses RIFE
        fe_nid = next(
            (k for k, v in workflow.items() if isinstance(v, dict) and v.get("class_type") == "ForgeEnhance"),
            None,
        )
        save_nid = next(
            (k for k, v in workflow.items() if isinstance(v, dict) and v.get("class_type") == "PixaromaSaveVideo"),
            None,
        )
        if fe_nid and save_nid:
            fe_mode = str(node_params.get(f"{fe_nid}:mode") or "")
            if "rife" in fe_mode.lower():
                node_params[f"{save_nid}:fps"] = fps * 2

        parsed_size = _parse_size(size_raw)
        if parsed_size is None:
            node_params[f"{nid}:custom_width"] = 0
            node_params[f"{nid}:custom_height"] = 0
        else:
            node_params[f"{nid}:custom_width"], node_params[f"{nid}:custom_height"] = parsed_size
        return list(request_images)

    return list(request_images)
