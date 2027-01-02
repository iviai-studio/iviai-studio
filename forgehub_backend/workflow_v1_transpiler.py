"""Transpile legacy V1 RunPod workflows (.json + .meta.json) into V2-pure metas."""

from __future__ import annotations

import copy
import re
from typing import Any

from forgehub_backend.models import WorkflowMeta
from forgehub_backend.param_roles import (
    ROLE_BYPASS_TOGGLE,
    ROLE_ENHANCER_TOGGLE,
    ROLE_MEDIA_AUDIO,
    ROLE_MEDIA_IMAGE,
    ROLE_MEDIA_VIDEO,
    ROLE_PRIMARY_PROMPT,
    ROLE_PROMPT_MODIFIER,
    ROLE_RANDOM_SEED,
    ROLE_RESOLUTION_SPLIT,
    SCHEMA_VERSION,
    effective_role,
    migrate_meta_dict_to_v2,
    node_addresses,
    runpod_media_only_plan,
)

_DIRECTOR_CLASSES = {"MiniMaxH3DirectorCS", "LTXDirector"}

_MINIMAX_CONFIGS: dict[str, dict[str, Any]] = {
    "prism_dmad_fl2va_r2va": {
        "unet": "PRISM_DMAD_PDMD_int8",
        "default_unet": "PRISM_DMAD_PDMD_int8.safetensors",
        "steps": 8,
        "sampler": "euler",
        "scheduler": "beta",
        "shift_video": 12.0,
        "shift_audio": 3.0,
        "sigma_off": True,
    },
    "triprism_dmad_fl2va_r2va": {
        "unet": "TriPRISM_dmad",
        "default_unet": "Sulphur3_10ErosMax_SingularityV2_TriPRISM_dmad_pdmd_realism_int8_convrot.safetensors",
        "steps": 8,
        "sampler": "euler",
        "scheduler": "beta",
        "shift_video": 12.0,
        "shift_audio": 3.0,
        "sigma_off": True,
    },
    "10eros_fl2va_turbo": {
        "unet": "beta7_fix1",
        "default_unet": "10Eros_Max_h3_8stepTURBO_beta7_fix1-native_int8_protected_edges_HQ.safetensors",
        "steps": 8,
        "sampler": "euler",
        "scheduler": "simple",
        "shift_video": 12.0,
        "shift_audio": 3.0,
        "sigma_off": False,
    },
    "triprism_fl2va": {
        "unet": "TriPRISM_dmad",
        "default_unet": "Sulphur3_10ErosMax_SingularityV2_TriPRISM_dmad_pdmd_realism_int8_convrot.safetensors",
        "steps": 8,
        "sampler": "euler",
        "scheduler": "simple",
        "shift_video": 12.0,
        "shift_audio": 3.0,
        "sigma_off": False,
    },
}

_CONFIG_ALIASES = {
    "turbofusion_r2va": "prism_dmad_fl2va_r2va",
    "prism_r2va_turbo": "prism_dmad_fl2va_r2va",
    "hybrid_fl2va_r2va_turbo": "triprism_fl2va",
}


def _iter_nodes(graph: dict[str, Any]):
    for nid, node in graph.items():
        if isinstance(node, dict) and "class_type" in node:
            yield str(nid), node


def _is_literal(inputs: dict[str, Any], key: str) -> bool:
    return key in inputs and not isinstance(inputs[key], list)


def _find_prompt_targets(graph: dict[str, Any]) -> list[str]:
    for nid, node in _iter_nodes(graph):
        if node.get("class_type") == "WildcardProcessor":
            inp = node.get("inputs") or {}
            targets = [f"node:{nid}:{w}" for w in ("text", "populated_text") if _is_literal(inp, w)]
            if targets:
                return targets
    for nid, node in _iter_nodes(graph):
        ct = str(node.get("class_type") or "")
        inp = node.get("inputs") or {}
        if "QwenVL" in ct and _is_literal(inp, "prompt"):
            return [f"node:{nid}:prompt"]
    for nid, node in _iter_nodes(graph):
        if node.get("class_type") == "PrimitiveStringMultiline":
            inp = node.get("inputs") or {}
            if _is_literal(inp, "value"):
                return [f"node:{nid}:value"]
    for nid, node in _iter_nodes(graph):
        if node.get("class_type") == "CLIPTextEncode":
            title = str((node.get("_meta") or {}).get("title") or "").lower()
            inp = node.get("inputs") or {}
            if "negative" not in title and _is_literal(inp, "text"):
                return [f"node:{nid}:text"]
    return []


def _find_media_targets(graph: dict[str, Any], kind: str) -> list[str]:
    out: list[str] = []
    for nid, node in _iter_nodes(graph):
        ct = str(node.get("class_type") or "")
        inp = node.get("inputs") or {}
        if kind == "images" and "LoadImage" in ct and "image" in inp:
            out.append(f"node:{nid}:image")
        elif kind == "video" and "LoadVideo" in ct:
            w = "file" if ct == "LoadVideo" else "video"
            if w in inp:
                out.append(f"node:{nid}:{w}")
        elif kind == "audio" and "LoadAudio" in ct and "audio" in inp:
            out.append(f"node:{nid}:audio")
    return out


def _find_seed_targets(graph: dict[str, Any]) -> list[str]:
    primary: list[str] = []
    fallback: list[str] = []
    for nid, node in _iter_nodes(graph):
        ct = str(node.get("class_type") or "")
        inp = node.get("inputs") or {}
        if ct == "RandomNoise" and _is_literal(inp, "noise_seed"):
            primary.append(f"node:{nid}:noise_seed")
        elif ct == "PixaromaSeed" and _is_literal(inp, "seed"):
            primary.append(f"node:{nid}:seed")
        elif ("KSampler" in ct or "Sampler" in ct or "Detailer" in ct) and _is_literal(inp, "seed"):
            primary.append(f"node:{nid}:seed")
        elif "QwenVL" not in ct and ct != "WildcardProcessor":
            for skey in ("seed", "noise_seed"):
                if _is_literal(inp, skey) and isinstance(inp[skey], int):
                    fallback.append(f"node:{nid}:{skey}")
    return primary or fallback


def _resolve_model_name(
    needle: str,
    node_class: str,
    widget: str,
    object_info: dict[str, Any] | None,
    default_filename: str,
) -> str:
    if isinstance(object_info, dict):
        node_def = object_info.get(node_class) or {}
        input_def = node_def.get("input") or {}
        for sec in ("required", "optional"):
            spec = (input_def.get(sec) or {}).get(widget)
            if isinstance(spec, list) and spec:
                opts = spec[0] if isinstance(spec[0], list) else (
                    (spec[1] or {}).get("options") if len(spec) > 1 and isinstance(spec[1], dict) else None
                )
                if isinstance(opts, list):
                    for opt in opts:
                        if needle.lower() in str(opt).lower():
                            return str(opt)
    return default_filename


def _strip_tag(val: Any) -> str:
    return re.sub(r"^\[[^\]]*\]\s*-\s*", "", str(val or "")).strip()


def transpile_v1_to_v2(
    workflow_graph: dict[str, Any],
    raw_meta: dict[str, Any],
    object_info: dict[str, Any] | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Transpile a V1 RunPod workflow (.json + .meta.json) into a V2-pure meta + report."""
    if raw_meta.get("public_endpoint") or not workflow_graph:
        v2 = migrate_meta_dict_to_v2(raw_meta)
        return v2, {
            "requires_phase_b": False,
            "ready_for_v2_worker": True,
            "public_endpoint": bool(raw_meta.get("public_endpoint")),
            "graphless": True,
            "migrated": [],
            "unmapped": [],
        }

    director_nid, director_kind = next(
        (
            (nid, "minimax_h3" if node.get("class_type") == "MiniMaxH3DirectorCS" else "ltx25")
            for nid, node in _iter_nodes(workflow_graph)
            if node.get("class_type") in _DIRECTOR_CLASSES
        ),
        (None, None),
    )

    out = copy.deepcopy(raw_meta)
    if director_nid and director_kind:
        dir_inputs = (workflow_graph[director_nid].get("inputs") or {})
        out["director_config"] = {
            "kind": director_kind,
            "node_id": director_nid,
            "fps": int(dir_inputs.get("frame_rate") or (25 if director_kind == "ltx25" else 24)),
        }
    bypass_groups: dict[str, list[str]] = {
        str(k): [str(n) for n in v]
        for k, v in (out.get("bypass_groups") or {}).items()
        if isinstance(v, list)
    }
    bypass_group_overrides: dict[str, dict[str, Any]] = dict(out.get("bypass_group_overrides") or {})
    params: list[dict[str, Any]] = []
    migrated: list[str] = []

    for raw_p in out.get("parameters") or []:
        if not isinstance(raw_p, dict):
            continue
        p = dict(raw_p)
        key = str(p.get("key") or "")
        target = str(p.get("target") or "job")
        ptype = str(p.get("type") or "text")

        if target == "node" and ":" in key:
            nid, widget = key.rsplit(":", 1)
            node_inputs = (workflow_graph.get(nid) or {}).get("inputs") or {}
            if "." in widget and isinstance(node_inputs, dict) and widget not in node_inputs:
                base_widget, sub_field = widget.split(".", 1)
                if base_widget in node_inputs:
                    p["target"] = f"node:{nid}:{base_widget}"
                    p["json_field"] = sub_field
                    p["role"] = effective_role(p, bypass_groups.keys())
                    params.append(p)
                    migrated.append(key)
                    continue
            p["target"] = f"node:{key}"
            p["role"] = effective_role(p, bypass_groups.keys())
            params.append(p)
            continue

        if target != "job":
            p["role"] = effective_role(p, bypass_groups.keys())
            params.append(p)
            continue

        # target == "job" transpilation rules
        if director_nid and key == "prompt":
            p["target"] = f"node:{director_nid}:local_prompts"
            p["role"] = ROLE_PRIMARY_PROMPT
            p.setdefault("widget", "wildcard_textarea")
            p.setdefault("section", "Prompt")
            migrated.append(key)

        elif director_nid and key == "image_size":
            p.setdefault("widget", "aspect_ratio")
            p.setdefault("section", "Generation")
            migrated.append(key)

        elif director_nid and key in (
            "segments", "segment_seconds", "seconds", "fps",
            "global_prompt", "style", "subject_description",
            "reference_mode", "enhance", "vl_preset", "images",
        ):
            # Handled declaratively by director_compiler.py at submit time
            migrated.append(key)

        elif key == "prompt":
            addrs = _find_prompt_targets(workflow_graph)
            if addrs:
                p["target"] = addrs[0]
                if len(addrs) > 1:
                    p["targets"] = addrs
                p["role"] = ROLE_PRIMARY_PROMPT
                p.setdefault("widget", "wildcard_textarea")
                p.setdefault("section", "Prompt")
                migrated.append(key)

        elif key == "style":
            p["target"] = "prompt"
            p["role"] = ROLE_PROMPT_MODIFIER
            p["prepend"] = True
            migrated.append(key)

        elif key == "vl_preset":
            for nid, node in _iter_nodes(workflow_graph):
                inp = node.get("inputs") or {}
                for w in ("preset_prompt", "enhancement_style"):
                    if _is_literal(inp, w):
                        p["target"] = f"node:{nid}:{w}"
                        migrated.append(key)
                        break
                if p.get("target") != "job":
                    break

        elif key == "enhance":
            for nid, node in _iter_nodes(workflow_graph):
                inp = node.get("inputs") or {}
                if _is_literal(inp, "passthrough"):
                    p["target"] = f"node:{nid}:passthrough"
                    p["role"] = ROLE_ENHANCER_TOGGLE
                    p["invert"] = True
                    migrated.append(key)
                    break

        elif key == "seconds":
            qwen_dur = next(
                (nid for nid, n in _iter_nodes(workflow_graph)
                 if "QwenVL" in str(n.get("class_type") or "") and _is_literal(n.get("inputs") or {}, "duration")),
                None,
            )
            dur_prim_nid: str | None = None
            for _, lnode in _iter_nodes(workflow_graph):
                if lnode.get("class_type") in ("EmptyLTXVLatentVideo", "LTXVEmptyLatentAudio"):
                    linp = lnode.get("inputs") or {}
                    ref = linp.get("length") if "length" in linp else linp.get("frames_number")
                    if isinstance(ref, list) and len(ref) >= 1:
                        expr_nid = str(ref[0])
                        expr_node = workflow_graph.get(expr_nid) or {}
                        if expr_node.get("class_type") == "ComfyMathExpression":
                            a_ref = (expr_node.get("inputs") or {}).get("values.a")
                            if isinstance(a_ref, list) and len(a_ref) >= 1:
                                cand_nid = str(a_ref[0])
                                cand_node = workflow_graph.get(cand_nid) or {}
                                if cand_node.get("class_type") in ("PrimitiveInt", "PrimitiveFloat") and _is_literal(cand_node.get("inputs") or {}, "value"):
                                    dur_prim_nid = cand_nid
                                    break
            if dur_prim_nid is None:
                prim_floats = [
                    nid for nid, n in _iter_nodes(workflow_graph)
                    if n.get("class_type") == "PrimitiveFloat" and _is_literal(n.get("inputs") or {}, "value")
                ]
                if len(prim_floats) == 1:
                    dur_prim_nid = prim_floats[0]
            length_nid = next(
                (nid for nid, n in _iter_nodes(workflow_graph)
                 if _is_literal(n.get("inputs") or {}, "length")),
                None,
            )
            opts = p.get("options") or []
            if opts and qwen_dur and dur_prim_nid:
                patches: dict[str, dict[str, Any]] = {}
                for opt in opts:
                    try:
                        sec = int(float(str(opt)))
                    except ValueError:
                        continue
                    patches[str(opt)] = {
                        "nodes": {
                            f"node:{dur_prim_nid}:value": sec,
                            f"node:{qwen_dur}:duration": f"{sec}s",
                        }
                    }
                if patches:
                    p["option_patches"] = patches
                    migrated.append(key)
            elif dur_prim_nid:
                p["target"] = f"node:{dur_prim_nid}:value"
                p["cast"] = "int"
                migrated.append(key)
            elif qwen_dur:
                p["target"] = f"node:{qwen_dur}:duration"
                p["format"] = "{v}s"
                migrated.append(key)
            elif length_nid:
                p["target"] = f"node:{length_nid}:length"
                p["scale"] = 24
                p["cast"] = "int"
                migrated.append(key)

        elif key == "upscale":
            up_nodes = [
                nid for nid, n in _iter_nodes(workflow_graph)
                if "upscaler_trt_model" in (n.get("inputs") or {}) or n.get("class_type") == "UpscalerTensorrt"
            ]
            if up_nodes:
                bypass_groups.setdefault("upscale", up_nodes)
                p["target"] = "bypass_group:upscale"
                p["role"] = ROLE_BYPASS_TOGGLE
                migrated.append(key)

        elif key == "rife":
            rife_nodes = [
                nid for nid, n in _iter_nodes(workflow_graph)
                if "rife_trt_model" in (n.get("inputs") or {}) or "RifeTensorrt" in str(n.get("class_type") or "")
            ]
            if rife_nodes:
                bypass_groups.setdefault("rife", rife_nodes)
                p["target"] = "bypass_group:rife"
                p["role"] = ROLE_BYPASS_TOGGLE
                for vn, vnode in _iter_nodes(workflow_graph):
                    vinp = vnode.get("inputs") or {}
                    if vnode.get("class_type") == "VHS_VideoCombine" and _is_literal(vinp, "frame_rate") and isinstance(vinp["frame_rate"], (int, float)):
                        bypass_group_overrides.setdefault("rife", {})[f"node:{vn}:frame_rate"] = {"divide": 2}
                        break
                migrated.append(key)

        elif key == "upscale_model":
            for nid, node in _iter_nodes(workflow_graph):
                if str(node.get("class_type") or "").endswith("LoadUpscalerTensorrtModel") and "model" in (node.get("inputs") or {}):
                    p["target"] = f"node:{nid}:model"
                    migrated.append(key)
                    break

        elif key == "upscale_target":
            for nid, node in _iter_nodes(workflow_graph):
                if _is_literal(node.get("inputs") or {}, "resize_to"):
                    p["target"] = f"node:{nid}:resize_to"
                    migrated.append(key)
                    break

        elif key.startswith("enable_") and key[7:] in bypass_groups:
            p["target"] = f"bypass_group:{key[7:]}"
            p["role"] = ROLE_BYPASS_TOGGLE
            migrated.append(key)

        elif ptype in ("images", "video", "audio") or key in ("images", "video", "audio"):
            kind = ptype if ptype in ("images", "video", "audio") else key
            addrs = _find_media_targets(workflow_graph, kind)
            if addrs:
                p["target"] = addrs[0]
                if len(addrs) > 1:
                    p["targets"] = addrs
                p["role"] = {
                    "images": ROLE_MEDIA_IMAGE,
                    "video": ROLE_MEDIA_VIDEO,
                    "audio": ROLE_MEDIA_AUDIO,
                }[kind]
                migrated.append(key)

        elif key in ("image_size", "video_size"):
            raw_opts = p.get("options") or []
            norm_opts = [
                "auto" if re.match(r"^auto\b", str(o).strip(), re.I) else o
                for o in raw_opts
            ]
            if norm_opts != raw_opts:
                p["options"] = norm_opts
            if isinstance(p.get("default"), str) and re.match(r"^auto\b", p["default"].strip(), re.I):
                p["default"] = "auto"
            p.setdefault("widget", "aspect_ratio")
            p.setdefault("section", "Generation")

            pvr_nid = next(
                (nid for nid, n in _iter_nodes(workflow_graph) if n.get("class_type") == "ComfyUI-PerfectVideoResolution"),
                None,
            )
            psizes = next(
                ((nid, "SizesState" if n.get("class_type") == "PixaromaSizes" else "ResolutionState")
                 for nid, n in _iter_nodes(workflow_graph)
                 if n.get("class_type") in ("PixaromaSizes", "PixaromaResolution")),
                None,
            )
            easy_nid = next(
                (nid for nid, n in _iter_nodes(workflow_graph) if n.get("class_type") == "easy fullLoader"),
                None,
            )
            if pvr_nid:
                patches = {}
                for opt in p.get("options") or []:
                    opt_s = str(opt)
                    if opt_s.strip().lower().startswith("auto"):
                        patches[opt_s] = {"nodes": {f"node:{pvr_nid}:use_image_aspect": True}}
                    else:
                        m = re.match(r"(\d+)\s*[xX*]\s*(\d+)", opt_s)
                        if m:
                            patches[opt_s] = {
                                "nodes": {
                                    f"node:{pvr_nid}:resolution": f"{m.group(1)}x{m.group(2)}",
                                    f"node:{pvr_nid}:use_image_aspect": False,
                                }
                            }
                if patches:
                    p["option_patches"] = patches
                    migrated.append(key)
            elif psizes:
                nid, state_w = psizes
                jsplits = [f"node:{nid}:{state_w}#w", f"node:{nid}:{state_w}#h"]
                for enc_nid, enc_node in _iter_nodes(workflow_graph):
                    if str(enc_node.get("class_type") or "").startswith("TextEncodeQwenImage21"):
                        res_inp = (enc_node.get("inputs") or {}).get("resolution")
                        if isinstance(res_inp, list) and res_inp:
                            dd_id = str(res_inp[0])
                            if dd_id in workflow_graph and workflow_graph[dd_id].get("class_type") == "PixaromaDropdown":
                                jsplits.append(f"node:{dd_id}:DropdownState#value:max")
                        elif _is_literal(enc_node.get("inputs") or {}, "resolution"):
                            jsplits.append(f"node:{enc_nid}:resolution:max")
                p["json_splits"] = jsplits
                p["role"] = ROLE_RESOLUTION_SPLIT
                migrated.append(key)
            elif easy_nid:
                p["splits"] = [f"node:{easy_nid}:empty_latent_width", f"node:{easy_nid}:empty_latent_height"]
                p["role"] = ROLE_RESOLUTION_SPLIT
                migrated.append(key)

        elif key == "resolution":
            dd_nid = next(
                (nid for nid, n in _iter_nodes(workflow_graph) if n.get("class_type") == "PixaromaDropdown"),
                None,
            )
            if dd_nid:
                p["target"] = f"node:{dd_nid}:DropdownState"
                p["json_field"] = "value"
                migrated.append(key)
            else:
                for nid, n in _iter_nodes(workflow_graph):
                    if str(n.get("class_type") or "").startswith("TextEncodeQwenImage21") and _is_literal(n.get("inputs") or {}, "resolution"):
                        p["target"] = f"node:{nid}:resolution"
                        p["cast"] = "int"
                        migrated.append(key)
                        break

        elif key == "config":
            unet_nid = next(
                (nid for nid, n in _iter_nodes(workflow_graph) if "unet_name" in (n.get("inputs") or {})),
                None,
            )
            ksampler_nid = next(
                (nid for nid, n in _iter_nodes(workflow_graph) if n.get("class_type") == "KSamplerSelect"),
                None,
            )
            sched_nid = next(
                (nid for nid, n in _iter_nodes(workflow_graph) if n.get("class_type") == "BasicScheduler"),
                None,
            )
            sigma_nid = next(
                (nid for nid, n in _iter_nodes(workflow_graph) if n.get("class_type") == "MiniMaxH3SigmaShift"),
                None,
            )
            if sigma_nid:
                bypass_groups.setdefault("sigma_shift", [sigma_nid])
            patches = {}
            for opt in p.get("options") or []:
                opt_s = str(opt)
                req = _strip_tag(opt_s)
                cfg_key = _CONFIG_ALIASES.get(req, req)
                cfg = _MINIMAX_CONFIGS.get(cfg_key)
                if not cfg:
                    continue
                nodes_patch: dict[str, Any] = {}
                if unet_nid and not director_nid:
                    nodes_patch[f"node:{unet_nid}:unet_name"] = _resolve_model_name(
                        cfg["unet"], "UNETLoader", "unet_name", object_info, cfg["default_unet"],
                    )
                if ksampler_nid:
                    nodes_patch[f"node:{ksampler_nid}:sampler_name"] = cfg["sampler"]
                if sched_nid:
                    nodes_patch[f"node:{sched_nid}:steps"] = cfg["steps"]
                    nodes_patch[f"node:{sched_nid}:scheduler"] = cfg["scheduler"]
                entry: dict[str, Any] = {"nodes": nodes_patch}
                if sigma_nid:
                    entry["bypass_groups"] = {"sigma_shift": not bool(cfg.get("sigma_off"))}
                    if not cfg.get("sigma_off"):
                        nodes_patch[f"node:{sigma_nid}:shift_video"] = cfg["shift_video"]
                        nodes_patch[f"node:{sigma_nid}:shift_audio"] = cfg["shift_audio"]
                patches[opt_s] = entry
                if req != opt_s:
                    patches[req] = entry
            if patches:
                p["option_patches"] = patches
                migrated.append(key)

        elif key == "lora":
            lora_nid = next(
                (nid for nid, n in _iter_nodes(workflow_graph) if "lora_name" in (n.get("inputs") or {})),
                None,
            )
            if lora_nid:
                bypass_groups.setdefault("style_lora", [lora_nid])
                patches = {}
                for opt in p.get("options") or ["none", "char_swap", "cinematic"]:
                    opt_s = str(opt)
                    if opt_s in ("none", "realism"):
                        patches[opt_s] = {"bypass_groups": {"style_lora": False}}
                    elif opt_s == "char_swap":
                        patches[opt_s] = {
                            "nodes": {
                                f"node:{lora_nid}:lora_name": _resolve_model_name(
                                    "character_swap", "LoraLoaderModelOnly", "lora_name",
                                    object_info, "h3_character_swap_v1.5.safetensors",
                                )
                            },
                            "bypass_groups": {"style_lora": True},
                        }
                    elif opt_s == "cinematic":
                        patches[opt_s] = {
                            "nodes": {
                                f"node:{lora_nid}:lora_name": _resolve_model_name(
                                    "cinematic", "LoraLoaderModelOnly", "lora_name",
                                    object_info, "mmh3-cinematic-lora-v2.safetensors",
                                )
                            },
                            "bypass_groups": {"style_lora": True},
                        }
                p["option_patches"] = patches
                migrated.append(key)

        elif key == "lora_strength":
            lora_nid = next(
                (nid for nid, n in _iter_nodes(workflow_graph) if "lora_name" in (n.get("inputs") or {})),
                None,
            )
            if lora_nid:
                p["target"] = f"node:{lora_nid}:strength_model"
                migrated.append(key)

        elif key == "model":
            unet_nid = next(
                (nid for nid, n in _iter_nodes(workflow_graph) if "unet_name" in (n.get("inputs") or {})),
                None,
            )
            if unet_nid:
                cur_unet = str((workflow_graph[unet_nid].get("inputs") or {}).get("unet_name") or "")
                patches = {}
                for opt in p.get("options") or []:
                    opt_s = str(opt)
                    if opt_s == "standard":
                        patches[opt_s] = {"nodes": {f"node:{unet_nid}:unet_name": cur_unet or "qwen_image_21_int8.safetensors"}}
                    elif opt_s == "uncensored":
                        patches[opt_s] = {
                            "nodes": {
                                f"node:{unet_nid}:unet_name": _resolve_model_name(
                                    "uncensored", "UNETLoader", "unet_name",
                                    object_info, cur_unet.replace("standard", "uncensored") if "standard" in cur_unet else "qwen_image_21_uncensored_int8.safetensors",
                                )
                            }
                        }
                if patches:
                    p["option_patches"] = patches
                    migrated.append(key)

        elif key == "latent_upscaler":
            p.setdefault("widget", "segmented")
            p.setdefault("section", "Generation")
            prim_bool = next(
                (nid for nid, n in _iter_nodes(workflow_graph)
                 if n.get("class_type") == "PrimitiveBoolean" and _is_literal(n.get("inputs") or {}, "value")),
                None,
            )
            if prim_bool:
                opts_lu = [str(o) for o in (p.get("options") or [])]
                spatial_opt = next((o for o in opts_lu if o.lower() == "spatial"), None)
                temporal_opt = next((o for o in opts_lu if o.lower() == "temporal"), None)
                if spatial_opt and temporal_opt:
                    p["option_patches"] = {
                        spatial_opt: {"nodes": {f"node:{prim_bool}:value": False}},
                        temporal_opt: {"nodes": {f"node:{prim_bool}:value": True}},
                    }
                else:
                    p["option_patches"] = {
                        "on": {"nodes": {f"node:{prim_bool}:value": True}},
                        "off": {"nodes": {f"node:{prim_bool}:value": False}},
                    }
                migrated.append(key)

        elif key == "post_processing":
            p.setdefault("widget", "segmented")
            p.setdefault("section", "Post-processing")
            fe_nid = next(
                (nid for nid, n in _iter_nodes(workflow_graph) if n.get("class_type") == "ForgeEnhance"),
                None,
            )
            save_nids = [
                nid for nid, n in _iter_nodes(workflow_graph) if n.get("class_type") == "PixaromaSaveVideo"
            ]
            save_nid = save_nids[0] if len(save_nids) == 1 else None
            vhs_nid = next(
                (nid for nid, n in _iter_nodes(workflow_graph) if n.get("class_type") == "VHS_VideoCombine"),
                None,
            )
            if fe_nid:
                patches = {}
                for opt in p.get("options") or []:
                    opt_s = str(opt)
                    low = opt_s.lower()
                    if "upscale_rife" in low or ("upscale" in low and "rife" in low):
                        mode_val = "Upscale + RIFE"
                    elif "upscale" in low:
                        mode_val = "Upscale"
                    elif "rife" in low:
                        mode_val = "RIFE"
                    elif "passthrough" in low:
                        mode_val = "Passthrough"
                    else:
                        continue
                    node_patch: dict[str, Any] = {f"node:{fe_nid}:mode": mode_val}
                    base_fps = 24 if "48fps" in low else 25
                    if save_nid and "RIFE" in mode_val:
                        node_patch[f"node:{save_nid}:fps"] = base_fps * 2
                    if vhs_nid:
                        node_patch[f"node:{vhs_nid}:frame_rate"] = base_fps * 2 if "RIFE" in mode_val else base_fps
                    patches[opt_s] = {"nodes": node_patch}
                if patches:
                    p["option_patches"] = patches
                    migrated.append(key)

        elif key in ("edit_lora", "edit_lora_strength"):
            lora_addrs = [
                f"node:{nid}:LoraLoaderState"
                for nid, n in _iter_nodes(workflow_graph)
                if n.get("class_type") == "PixaromaLoraLoader"
                and _is_literal(n.get("inputs") or {}, "LoraLoaderState")
            ]
            if lora_addrs:
                p["target"] = lora_addrs[0]
                if len(lora_addrs) > 1:
                    p["targets"] = lora_addrs
                p["json_field"] = "loras.*.on" if key == "edit_lora" else "loras.*.sm"
                migrated.append(key)

        elif key == "grounding_px":
            g_addrs = [
                f"node:{nid}:grounding_px"
                for nid, n in _iter_nodes(workflow_graph)
                if n.get("class_type") == "Krea2EditGroundedEncode"
                and _is_literal(n.get("inputs") or {}, "grounding_px")
            ]
            if g_addrs:
                p["target"] = g_addrs[0]
                if len(g_addrs) > 1:
                    p["targets"] = g_addrs
                p["mp_to_px"] = True
                migrated.append(key)

        elif key == "seed":
            seed_addrs = _find_seed_targets(workflow_graph)
            if seed_addrs:
                p["target"] = seed_addrs[0]
                if len(seed_addrs) > 1:
                    p["targets"] = seed_addrs
                p["role"] = ROLE_RANDOM_SEED
                p.setdefault("section", "Generation")
                migrated.append(key)

        p["role"] = effective_role(p, bypass_groups.keys())
        params.append(p)

    # Auto-ensure random_seed parameter if none exists
    if not any(effective_role(p, bypass_groups.keys()) == ROLE_RANDOM_SEED for p in params):
        seed_addrs = _find_seed_targets(workflow_graph)
        if seed_addrs and not any(str(p.get("key") or "") == "seed" for p in params):
            seed_param: dict[str, Any] = {
                "key": "seed",
                "label": "Seed (-1 = random)",
                "type": "int",
                "role": ROLE_RANDOM_SEED,
                "target": seed_addrs[0],
                "default": -1,
                "section": "Generation",
            }
            if len(seed_addrs) > 1:
                seed_param["targets"] = seed_addrs
            params.append(seed_param)
            migrated.append("seed")

    out["schema_version"] = SCHEMA_VERSION
    out["parameters"] = params
    if bypass_groups:
        out["bypass_groups"] = bypass_groups
    if bypass_group_overrides:
        out["bypass_group_overrides"] = bypass_group_overrides

    meta_for_check = WorkflowMeta(**{**out, "is_custom": True})
    ready, _ = runpod_media_only_plan(meta_for_check)

    unmapped = [
        str(p.get("key"))
        for p in params
        if str(p.get("target") or "job") == "job"
        and not node_addresses(p)
        and not p.get("splits")
        and not p.get("json_splits")
        and not p.get("option_patches")
        and not (director_nid and str(p.get("key") or "") in (
            "segments", "segment_seconds", "seconds", "fps",
            "global_prompt", "style", "subject_description",
            "reference_mode", "enhance", "vl_preset", "image_size", "images",
        ))
        and effective_role(p, bypass_groups.keys()) not in (
            ROLE_BYPASS_TOGGLE,
            ROLE_PROMPT_MODIFIER,
            ROLE_MEDIA_IMAGE,
            ROLE_MEDIA_VIDEO,
            ROLE_MEDIA_AUDIO,
        )
    ]

    return out, {
        "requires_phase_b": False,
        "ready_for_v2_worker": ready,
        "migrated": migrated,
        "unmapped": unmapped,
    }
