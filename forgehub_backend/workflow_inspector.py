"""Inspect ComfyUI workflows (API or UI format) and generate/merge ForgeHub .meta.json drafts."""

import re
from typing import Any, Literal

from forgehub_backend.models import WorkflowMeta
from forgehub_backend.param_roles import (
    BYPASS_TARGET_PREFIX,
    ROLE_BYPASS_TOGGLE,
    ROLE_ENHANCER_TOGGLE,
    ROLE_PRIMARY_PROMPT,
    SCHEMA_VERSION,
    VALID_ROLES,
    bypass_group_of,
    effective_role,
    has_role,
    migrate_parameters_to_v2,
)
from forgehub_backend.workflow_catalog import (
    _extract_outputs,
    _guess_category,
    _is_api_format,
    _slugify,
)

_SKIP_UI_NODE_TYPES = {
    "Note",
    "Reroute",
    "MarkdownNote",
    "Fast Groups Muter (rgthree)",
    "Fast Groups Bypasser (rgthree)",
    "Fast Muter (rgthree)",
    "Fast Bypasser (rgthree)",
    "Label (rgthree)",
    "YAWSettingsImporter",
}


def _primitive_class_and_default(declared_type: str, val: Any) -> tuple[str, Any] | None:
    """Map a UI primitive/unlinked-subgraph type and value to a ComfyUI core Primitive node."""
    t = declared_type.strip().upper()
    if isinstance(val, bool) or t == "BOOLEAN":
        return "PrimitiveBoolean", (bool(val) if val is not None else False)
    if (isinstance(val, int) and not isinstance(val, bool)) or t == "INT":
        try:
            return "PrimitiveInt", (int(val) if val is not None else 0)
        except (TypeError, ValueError):
            return "PrimitiveInt", 0
    if isinstance(val, float) or t == "FLOAT":
        try:
            return "PrimitiveFloat", (float(val) if val is not None else 0.0)
        except (TypeError, ValueError):
            return "PrimitiveFloat", 0.0
    if isinstance(val, str) or t == "STRING":
        return "PrimitiveStringMultiline", (str(val) if val is not None else "")
    return None
_CONTROL_AFTER_GEN_VALUES = {"fixed", "increment", "decrement", "randomize"}
_SEED_WIDGET_NAMES = {"seed", "noise_seed"}
_RECOMMENDED_WIDGET_NAMES = {
    "text",
    "prompt",
    "positive",
    "negative",
    "width",
    "height",
    "aspect_ratio",
    "megapixels",
    "steps",
    "cfg",
    "seed",
    "noise_seed",
    "denoise",
    "fps",
    "length",
    "frame_rate",
    "ckpt_name",
    "unet_name",
    "lora_name",
    "sampler_name",
    "scheduler",
    "image",
    "video",
    "file",
    "audio",
    "filename_prefix",
}


def _ordered_widget_specs_from_input_def(
    input_def: dict[str, Any],
    input_order: dict[str, Any] | None = None,
) -> list[tuple[str, Any]]:
    """Return ordered [(widget_name, input_spec)] for widget inputs from an input schema dict."""
    order_map = input_order if isinstance(input_order, dict) else {}
    specs: list[tuple[str, Any]] = []
    for section in ("required", "optional"):
        sec_map = input_def.get(section)
        if not isinstance(sec_map, dict):
            continue
        ordered_names = order_map.get(section)
        names = [n for n in ordered_names if n in sec_map] if isinstance(ordered_names, list) else list(sec_map.keys())
        for name in names:
            spec = sec_map.get(name)
            if not isinstance(spec, list) or not spec:
                continue
            cfg = spec[1] if len(spec) > 1 and isinstance(spec[1], dict) else {}
            if cfg.get("forceInput"):
                continue
            first = spec[0]
            # Primitive / COMBO / V3 DynamicCombo widget types in ComfyUI object_info
            if isinstance(first, list) or first in (
                "INT",
                "FLOAT",
                "STRING",
                "BOOLEAN",
                "COMBO",
                "COMFY_DYNAMICCOMBO_V3",
            ):
                specs.append((name, spec))
    return specs


def _ordered_widget_specs(
    node_type: str,
    object_info: dict[str, Any] | None,
) -> list[tuple[str, Any]] | None:
    """Return ordered [(widget_name, input_spec)] for all widget inputs from object_info."""
    if not object_info or node_type not in object_info:
        return None
    node_def = object_info.get(node_type)
    if not isinstance(node_def, dict):
        return None
    input_def = node_def.get("input")
    if not isinstance(input_def, dict):
        return None
    input_order = node_def.get("input_order") if isinstance(node_def.get("input_order"), dict) else {}
    return _ordered_widget_specs_from_input_def(input_def, input_order)


_UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)


def _parse_links(raw_links: Any) -> dict[int, tuple[str, int, str, int]]:
    """Normalize both root array links and subgraph object links into {link_id: (orig_id, orig_slot, target_id, target_slot)}."""
    parsed: dict[int, tuple[str, int, str, int]] = {}
    for link in raw_links or []:
        if isinstance(link, list) and len(link) >= 5:
            try:
                parsed[int(link[0])] = (str(link[1]), int(link[2]), str(link[3]), int(link[4]))
            except (TypeError, ValueError):
                continue
        elif isinstance(link, dict) and "id" in link:
            try:
                parsed[int(link["id"])] = (
                    str(link["origin_id"]),
                    int(link["origin_slot"]),
                    str(link["target_id"]),
                    int(link["target_slot"]),
                )
            except (TypeError, ValueError, KeyError):
                continue
    return parsed


def _flatten_graph(
    nodes: list[Any],
    raw_links: Any,
    *,
    prefix: str,
    subgraphs_by_id: dict[str, dict[str, Any]],
    object_info: dict[str, Any] | None,
    input_slot_sources: dict[int, list[Any]],
    input_node_id: str,
    output_node_id: str,
    api_graph: dict[str, Any],
    warnings: list[str],
    depth: int = 0,
    promoted_out: dict[tuple[str, str], str] | None = None,
) -> dict[int, list[Any]]:
    """Recursively flatten a ComfyUI UI graph (and any nested subgraphs) into api_graph.

    Returns {output_slot_index: [resolved_api_node_id, resolved_slot]} for connections
    targeting `output_node_id`.
    """
    if depth > 16:
        warnings.append(f"Subgraph nesting exceeded max depth (16) at prefix '{prefix}'.")
        return {}

    links = _parse_links(raw_links)
    nodes_by_id: dict[str, dict[str, Any]] = {}
    for node in nodes:
        if isinstance(node, dict) and node.get("id") is not None:
            nodes_by_id[str(node["id"])] = node

    # Map (node_id, target_slot) -> link_id for Reroute pass-through
    reroute_in_link: dict[str, int] = {}
    for nid, node in nodes_by_id.items():
        if str(node.get("type") or "") == "Reroute":
            for inp in node.get("inputs") or []:
                if isinstance(inp, dict) and inp.get("link") is not None:
                    try:
                        reroute_in_link[nid] = int(inp["link"])
                    except (TypeError, ValueError):
                        pass
                    break

    expanded_sg_outputs: dict[str, dict[int, list[Any]]] = {}

    def resolve_source(orig_id: str, orig_slot: int, visiting: set[tuple[str, int]]) -> list[Any] | None:
        key = (orig_id, orig_slot)
        if key in visiting:
            return None
        visiting = visiting | {key}

        if orig_id == input_node_id:
            return input_slot_sources.get(orig_slot)

        if orig_id in reroute_in_link:
            lid = reroute_in_link[orig_id]
            if lid in links:
                r_orig_id, r_orig_slot, _, _ = links[lid]
                return resolve_source(r_orig_id, r_orig_slot, visiting)
            return None

        src_node = nodes_by_id.get(orig_id)
        if src_node is not None:
            src_mode = src_node.get("mode")
            if src_mode == 2:
                return None
            if src_mode == 4:
                # ComfyUI bypass pass-through: match the first linked input with compatible slot type
                outs = src_node.get("outputs") or []
                out_type = (
                    str((outs[orig_slot] or {}).get("type") or "")
                    if 0 <= orig_slot < len(outs) and isinstance(outs[orig_slot], dict)
                    else ""
                )
                matched_lid: int | None = None
                fallback_lid: int | None = None
                for inp in src_node.get("inputs") or []:
                    if not isinstance(inp, dict) or inp.get("link") is None:
                        continue
                    try:
                        lid_cand = int(inp["link"])
                    except (TypeError, ValueError):
                        continue
                    if fallback_lid is None:
                        fallback_lid = lid_cand
                    inp_type = str(inp.get("type") or "")
                    if not out_type or inp_type == out_type or inp_type == "*" or out_type == "*":
                        matched_lid = lid_cand
                        break
                pass_lid = matched_lid if matched_lid is not None else fallback_lid
                if pass_lid is not None and pass_lid in links:
                    b_orig_id, b_orig_slot, _, _ = links[pass_lid]
                    return resolve_source(b_orig_id, b_orig_slot, visiting)
                return None
            src_type = str(src_node.get("type") or "")
            if src_type in subgraphs_by_id:
                sg_outs = expand_subgraph(src_node)
                return sg_outs.get(orig_slot)

        return [f"{prefix}{orig_id}", orig_slot]

    def expand_subgraph(sg_instance: dict[str, Any]) -> dict[int, list[Any]]:
        inst_id = str(sg_instance["id"])
        if inst_id in expanded_sg_outputs:
            return expanded_sg_outputs[inst_id]
        # Reserve entry to break accidental cycles
        expanded_sg_outputs[inst_id] = {}

        sg_type = str(sg_instance.get("type") or "")
        sg_def = subgraphs_by_id[sg_type]
        sg_in_id = str((sg_def.get("inputNode") or {}).get("id", -10))
        sg_out_id = str((sg_def.get("outputNode") or {}).get("id", -20))
        child_prefix = f"{prefix}{inst_id}:"

        sg_links = _parse_links(sg_def.get("links") or [])
        in_slot_consumers: dict[int, list[tuple[str, int]]] = {}
        for orig_id, orig_slot, tgt_id, tgt_slot in sg_links.values():
            if orig_id == sg_in_id:
                in_slot_consumers.setdefault(orig_slot, []).append((tgt_id, tgt_slot))

        sg_nodes_by_id: dict[str, dict[str, Any]] = {
            str(n["id"]): n
            for n in (sg_def.get("nodes") or [])
            if isinstance(n, dict) and n.get("id") is not None
        }

        def _consumer_input_name(target_id: str, target_slot: int) -> str | None:
            t_node = sg_nodes_by_id.get(target_id)
            if not isinstance(t_node, dict):
                return None
            t_inputs = t_node.get("inputs") or []
            if 0 <= target_slot < len(t_inputs) and isinstance(t_inputs[target_slot], dict):
                name = str(t_inputs[target_slot].get("name") or "")
                return name or None
            return None

        def _consumer_needs_primitive(target_id: str, target_slot: int) -> bool:
            t_node = sg_nodes_by_id.get(target_id)
            if not isinstance(t_node, dict):
                return True
            t_type = str(t_node.get("type") or "")
            if t_type in subgraphs_by_id:
                return True
            w_name = _consumer_input_name(target_id, target_slot)
            if not w_name:
                return True
            spec = _spec_for_widget(t_type, w_name, object_info)
            if not spec:
                return True
            cfg = spec[1] if len(spec) > 1 and isinstance(spec[1], dict) else {}
            if cfg.get("forceInput") or spec[0] == "*":
                return True
            return False

        proxy_widgets = (sg_instance.get("properties") or {}).get("proxyWidgets")
        outer_vals = sg_instance.get("widgets_values")
        in_proxy_vals: dict[str, Any] = {}
        if isinstance(proxy_widgets, list) and isinstance(outer_vals, list):
            for idx, entry in enumerate(proxy_widgets):
                if idx >= len(outer_vals):
                    break
                if not isinstance(entry, (list, tuple)) or len(entry) < 2:
                    continue
                if str(entry[0]) == sg_in_id:
                    in_proxy_vals[str(entry[1])] = outer_vals[idx]

        sg_def_inputs = sg_def.get("inputs") or []
        sg_inst_inputs = sg_instance.get("inputs") or []
        widget_pos = 0
        deferred_literal_inputs: list[tuple[list[tuple[str, int]], Any, str]] = []

        child_input_sources: dict[int, list[Any]] = {}
        total_slots = max(len(sg_inst_inputs), len(sg_def_inputs))
        for slot_idx in range(total_slots):
            inp = sg_inst_inputs[slot_idx] if slot_idx < len(sg_inst_inputs) else {}
            def_inp = sg_def_inputs[slot_idx] if slot_idx < len(sg_def_inputs) else {}
            if not isinstance(inp, dict):
                inp = {}
            if not isinstance(def_inp, dict):
                def_inp = {}

            inp_name = str(inp.get("name") or def_inp.get("name") or f"input_{slot_idx}")
            inp_label = (
                str(
                    inp.get("localized_name")
                    or inp.get("label")
                    or def_inp.get("localized_name")
                    or def_inp.get("label")
                    or inp_name
                ).strip()
                or inp_name
            )
            inp_type = str(inp.get("type") or "")
            if not inp_type or inp_type == "*":
                inp_type = str(def_inp.get("type") or "")
            has_widget = bool(inp.get("widget") or def_inp.get("widget")) or (
                inp_type.upper() in ("STRING", "INT", "FLOAT", "BOOLEAN", "COMBO")
            )

            slot_val: Any = None
            if (
                has_widget
                and isinstance(outer_vals, list)
                and not proxy_widgets
                and widget_pos < len(outer_vals)
            ):
                slot_val = outer_vals[widget_pos]
                widget_pos += 1
                if (
                    (inp_name.lower() in _SEED_WIDGET_NAMES or "seed" in inp_name.lower())
                    and widget_pos < len(outer_vals)
                    and isinstance(outer_vals[widget_pos], str)
                    and outer_vals[widget_pos] in _CONTROL_AFTER_GEN_VALUES
                ):
                    widget_pos += 1

            lid = inp.get("link")
            if lid is not None:
                try:
                    lid_int = int(lid)
                except (TypeError, ValueError):
                    lid_int = -1
                if lid_int in links:
                    orig_id, orig_slot, _, _ = links[lid_int]
                    resolved = resolve_source(orig_id, orig_slot, set())
                    if resolved is not None:
                        child_input_sources[slot_idx] = resolved
                continue

            consumers = in_slot_consumers.get(slot_idx)
            if not consumers:
                continue

            init_val: Any = None
            if inp_name in in_proxy_vals:
                init_val = in_proxy_vals[inp_name]
            elif isinstance(outer_vals, dict) and inp_name in outer_vals:
                init_val = outer_vals[inp_name]
            else:
                init_val = slot_val

            needs_primitive = len(consumers) > 1 or any(
                _consumer_needs_primitive(tid, tslot) for tid, tslot in consumers
            )
            if needs_primitive and inp_type.upper() != "COMBO":
                prim = _primitive_class_and_default(inp_type, init_val)
                if prim is not None:
                    prim_cls, prim_val = prim
                    prim_id = f"{child_prefix}in_{slot_idx}"
                    api_graph[prim_id] = {
                        "class_type": prim_cls,
                        "inputs": {"value": prim_val},
                        "_meta": {"title": inp_label},
                    }
                    child_input_sources[slot_idx] = [prim_id, 0]
                    if promoted_out is not None:
                        promoted_out[(prim_id, "value")] = inp_label
            else:
                deferred_literal_inputs.append((consumers, init_val, inp_label))

        child_outputs = _flatten_graph(
            sg_def.get("nodes") or [],
            sg_def.get("links") or [],
            prefix=child_prefix,
            subgraphs_by_id=subgraphs_by_id,
            object_info=object_info,
            input_slot_sources=child_input_sources,
            input_node_id=sg_in_id,
            output_node_id=sg_out_id,
            api_graph=api_graph,
            warnings=warnings,
            depth=depth + 1,
            promoted_out=promoted_out,
        )

        # Inject literal values for single-consumer / COMBO unlinked subgraph inputs
        for consumers, val, inp_label in deferred_literal_inputs:
            for tid, tslot in consumers:
                w_name = _consumer_input_name(tid, tslot)
                if not w_name:
                    continue
                full_tid = f"{child_prefix}{tid}"
                target_api = api_graph.get(full_tid)
                if isinstance(target_api, dict):
                    t_inputs = target_api.setdefault("inputs", {})
                    if val is not None and not isinstance(t_inputs.get(w_name), list):
                        t_inputs[w_name] = val
                    if w_name in t_inputs and not isinstance(t_inputs.get(w_name), list):
                        if promoted_out is not None:
                            promoted_out[(full_tid, w_name)] = inp_label
                        if inp_label and target_api.get("class_type") == "ComfySwitchNode":
                            target_api.setdefault("_meta", {}).setdefault("title", inp_label)

        # Apply promoted proxyWidgets from the outer subgraph instance if present
        proxy_widgets = (sg_instance.get("properties") or {}).get("proxyWidgets")
        outer_vals = sg_instance.get("widgets_values")
        if isinstance(proxy_widgets, list):
            for idx, entry in enumerate(proxy_widgets):
                if not isinstance(entry, (list, tuple)) or len(entry) < 2:
                    continue
                inner_id = str(entry[0])
                if inner_id == sg_in_id:
                    continue
                widget_name = str(entry[1])
                full_tid = f"{child_prefix}{inner_id}"
                target_api = api_graph.get(full_tid)
                if not isinstance(target_api, dict):
                    continue
                t_inputs = target_api.setdefault("inputs", {})
                if isinstance(outer_vals, list) and idx < len(outer_vals):
                    val = outer_vals[idx]
                    if val is not None and widget_name in t_inputs and not isinstance(t_inputs[widget_name], list):
                        if not (
                            isinstance(val, str)
                            and val in _CONTROL_AFTER_GEN_VALUES
                            and isinstance(t_inputs[widget_name], (int, float))
                        ):
                            t_inputs[widget_name] = val
                if (
                    promoted_out is not None
                    and widget_name in t_inputs
                    and not isinstance(t_inputs[widget_name], list)
                    and (full_tid, widget_name) not in promoted_out
                ):
                    node_title = str((target_api.get("_meta") or {}).get("title") or "").strip()
                    node_ct = str(target_api.get("class_type") or "")
                    if len(entry) >= 3 and isinstance(entry[2], str) and entry[2].strip():
                        label_hint = entry[2].strip()
                    elif widget_name == "switch" and node_title and node_title.lower() != node_ct.lower():
                        label_hint = node_title
                    else:
                        label_hint = widget_name
                    promoted_out[(full_tid, widget_name)] = label_hint

        expanded_sg_outputs[inst_id] = child_outputs
        return child_outputs

    # First expand all active subgraph instances (even sink subgraphs with no outgoing links)
    for node in nodes:
        if not isinstance(node, dict):
            continue
        node_type = str(node.get("type") or "")
        if node.get("mode") in (2, 4):
            continue
        if node_type in subgraphs_by_id:
            expand_subgraph(node)

    # Emit regular nodes
    for node in nodes:
        if not isinstance(node, dict):
            continue
        node_type = str(node.get("type") or "")
        if not node_type or node_type in _SKIP_UI_NODE_TYPES or node_type in subgraphs_by_id:
            continue
        if node.get("mode") in (2, 4):
            continue
        if _UUID_RE.match(node_type):
            warnings.append(
                f"Node {prefix}{node.get('id')} references unknown subgraph UUID '{node_type}'."
            )
            continue

        node_id = str(node.get("id"))
        full_id = f"{prefix}{node_id}"

        if node_type == "PrimitiveNode":
            wv = node.get("widgets_values")
            if isinstance(wv, list) and wv:
                prim_raw = wv[0]
            elif isinstance(wv, dict):
                prim_raw = wv.get("value")
            else:
                prim_raw = None
            outs = node.get("outputs") or []
            out_type = str((outs[0] or {}).get("type") or "") if outs and isinstance(outs[0], dict) else ""
            prim = _primitive_class_and_default(out_type, prim_raw)
            if prim is not None:
                prim_cls, prim_val = prim
                api_graph[full_id] = {
                    "class_type": prim_cls,
                    "inputs": {"value": prim_val},
                    "_meta": {"title": str(node.get("title") or "Primitive")},
                }
            continue

        inputs: dict[str, Any] = {}
        linked_names: set[str] = set()

        for inp in node.get("inputs") or []:
            if not isinstance(inp, dict):
                continue
            inp_name = str(inp.get("name") or "")
            link_id = inp.get("link")
            if not inp_name or link_id is None:
                continue
            try:
                lid_int = int(link_id)
            except (TypeError, ValueError):
                continue
            if lid_int in links:
                orig_id, orig_slot, _, _ = links[lid_int]
                resolved = resolve_source(orig_id, orig_slot, set())
                if resolved is not None:
                    inputs[inp_name] = resolved
                linked_names.add(inp_name)

        widgets_values = node.get("widgets_values")
        if isinstance(widgets_values, dict):
            for w_name, w_val in widgets_values.items():
                w_key = str(w_name)
                if w_key not in inputs and w_key != "control_after_generate":
                    inputs[w_key] = w_val
        elif isinstance(widgets_values, list) and widgets_values:
            specs = _ordered_widget_specs(node_type, object_info)
            if specs is None:
                warnings.append(
                    f"Node {full_id} ({node_type}): missing from object_info; positional widgets could not be mapped."
                )
            else:
                val_idx = 0

                def _consume_widget_specs(spec_list: list[tuple[str, Any]], key_prefix: str = "") -> None:
                    nonlocal val_idx
                    for w_name, spec in spec_list:
                        if val_idx >= len(widgets_values):
                            break
                        full_w_name = f"{key_prefix}{w_name}"
                        val = widgets_values[val_idx]
                        if full_w_name not in inputs:
                            inputs[full_w_name] = val
                        val_idx += 1
                        first = spec[0]
                        cfg = spec[1] if len(spec) > 1 and isinstance(spec[1], dict) else {}
                        if first == "COMFY_DYNAMICCOMBO_V3":
                            options = cfg.get("options") or []
                            selected = next(
                                (o for o in options if isinstance(o, dict) and o.get("key") == val),
                                None,
                            )
                            if isinstance(selected, dict) and isinstance(selected.get("inputs"), dict):
                                sub_specs = _ordered_widget_specs_from_input_def(selected["inputs"])
                                _consume_widget_specs(sub_specs, key_prefix=f"{full_w_name}.")
                        else:
                            has_cag = w_name in _SEED_WIDGET_NAMES or bool(cfg.get("control_after_generate"))
                            # ComfyUI appends an extra UI-only control_after_generate string after seed widgets
                            if (
                                has_cag
                                and val_idx < len(widgets_values)
                                and isinstance(widgets_values[val_idx], str)
                                and widgets_values[val_idx] in _CONTROL_AFTER_GEN_VALUES
                            ):
                                val_idx += 1

                _consume_widget_specs(specs)

        meta_block: dict[str, Any] = {}
        if node.get("title"):
            meta_block["title"] = str(node["title"])
        api_node: dict[str, Any] = {
            "class_type": node_type,
            "inputs": inputs,
        }
        if meta_block:
            api_node["_meta"] = meta_block
        api_graph[full_id] = api_node

    # Resolve all connections targeting output_node_id
    out_map: dict[int, list[Any]] = {}
    for orig_id, orig_slot, target_id, target_slot in links.values():
        if target_id == output_node_id:
            resolved = resolve_source(orig_id, orig_slot, set())
            if resolved is not None:
                out_map[target_slot] = resolved
    return out_map


def _ui_to_api_with_promoted(
    ui_graph: dict[str, Any],
    object_info: dict[str, Any] | None = None,
) -> tuple[dict[str, Any], list[str], dict[tuple[str, str], str]]:
    """Convert a ComfyUI UI-format workflow into API format and return promoted subgraph widgets."""
    if _is_api_format(ui_graph):
        return ui_graph, [], {}

    warnings: list[str] = []
    nodes = ui_graph.get("nodes")
    if not isinstance(nodes, list):
        return {}, ["Invalid workflow JSON: neither API format nor UI 'nodes' list found."], {}

    subgraphs_by_id: dict[str, dict[str, Any]] = {}
    definitions = ui_graph.get("definitions")
    if isinstance(definitions, dict):
        for sg in definitions.get("subgraphs") or []:
            if isinstance(sg, dict) and sg.get("id"):
                subgraphs_by_id[str(sg["id"])] = sg

    api_graph: dict[str, Any] = {}
    promoted_map: dict[tuple[str, str], str] = {}
    _flatten_graph(
        nodes,
        ui_graph.get("links") or [],
        prefix="",
        subgraphs_by_id=subgraphs_by_id,
        object_info=object_info,
        input_slot_sources={},
        input_node_id="-10",
        output_node_id="-20",
        api_graph=api_graph,
        warnings=warnings,
        promoted_out=promoted_map,
    )
    return api_graph, warnings, promoted_map


def ui_to_api(
    ui_graph: dict[str, Any],
    object_info: dict[str, Any] | None = None,
) -> tuple[dict[str, Any], list[str]]:
    """Convert a ComfyUI UI-format (canvas) workflow into API format using object_info."""
    api_graph, warnings, _ = _ui_to_api_with_promoted(ui_graph, object_info=object_info)
    return api_graph, warnings


def _lookup_spec_in_input_def(
    input_def: dict[str, Any],
    widget: str,
) -> list[Any] | None:
    for section in ("required", "optional"):
        sec_map = input_def.get(section)
        if isinstance(sec_map, dict) and widget in sec_map:
            spec = sec_map[widget]
            if isinstance(spec, list):
                return spec
    if "." in widget:
        head, tail = widget.split(".", 1)
        head_spec = _lookup_spec_in_input_def(input_def, head)
        if (
            head_spec
            and head_spec[0] == "COMFY_DYNAMICCOMBO_V3"
            and len(head_spec) > 1
            and isinstance(head_spec[1], dict)
        ):
            for opt in head_spec[1].get("options") or []:
                if isinstance(opt, dict) and isinstance(opt.get("inputs"), dict):
                    found = _lookup_spec_in_input_def(opt["inputs"], tail)
                    if found is not None:
                        return found
    return None


def _spec_for_widget(
    class_type: str,
    widget: str,
    object_info: dict[str, Any] | None,
) -> list[Any] | None:
    if not object_info or class_type not in object_info:
        return None
    input_def = (object_info.get(class_type) or {}).get("input") or {}
    if not isinstance(input_def, dict):
        return None
    return _lookup_spec_in_input_def(input_def, widget)


_RATIO_RE = re.compile(r"\b\d+\s*:\s*\d+\b")
_BINARY_TOGGLE_SETS = ({"on", "off"}, {"enable", "disable"}, {"true", "false"})
_PROMPT_SECTION_WIDGETS = {"prompt", "negative", "style", "global_prompt", "subject_description"}
_GENERATION_SECTION_WIDGETS = {
    "aspect_ratio",
    "megapixels",
    "width",
    "height",
    "steps",
    "cfg",
    "seed",
    "noise_seed",
    "sampler_name",
    "scheduler",
    "denoise",
    "fps",
    "length",
    "frame_rate",
    "batch_size",
    "unet_name",
    "ckpt_name",
    "lora_name",
}


def _infer_widget_and_section(
    class_type: str,
    title: str,
    widget: str,
    param_type: str,
    options: list[str],
) -> tuple[str | None, str | None]:
    display_widget: str | None = None
    if param_type == "select" and options:
        non_auto = [o for o in options if not o.strip().lower().startswith("auto")]
        ratio_hits = sum(1 for o in non_auto if _RATIO_RE.search(o))
        if len(non_auto) >= 2 and ratio_hits >= max(2, len(non_auto) // 2 + len(non_auto) % 2):
            display_widget = "aspect_ratio"
        elif len(options) == 2 and {o.strip().lower() for o in options} in _BINARY_TOGGLE_SETS:
            display_widget = "toggle"
        elif len(options) > 50:
            display_widget = "searchable_select"
    elif param_type == "text" and (
        class_type == "CLIPTextEncode"
        or "prompt" in title.lower()
        or widget in ("text", "prompt", "negative")
    ):
        display_widget = "textarea"

    section: str | None = None
    if (
        param_type in ("images", "video", "audio")
        or (class_type == "CLIPTextEncode" and widget == "text")
        or widget in _PROMPT_SECTION_WIDGETS
    ):
        section = "Prompt"
    elif widget in _GENERATION_SECTION_WIDGETS:
        section = "Generation"

    return display_widget, section


def _infer_widget_meta(
    node_id: str,
    class_type: str,
    title: str,
    widget: str,
    value: Any,
    object_info: dict[str, Any] | None,
    promoted_label: str | None = None,
) -> dict[str, Any]:
    spec = _spec_for_widget(class_type, widget, object_info)
    options: list[str] = []
    param_type: str | None = None
    is_media = False

    if "LoadImage" in class_type and widget == "image":
        param_type = "images"
        is_media = True
    elif "LoadVideo" in class_type and widget in ("file", "video"):
        param_type = "video"
        is_media = True
    elif "LoadAudio" in class_type and widget == "audio":
        param_type = "audio"
        is_media = True
    elif spec:
        first = spec[0]
        if isinstance(first, list):
            param_type = "select"
            options = [str(o) for o in first]
        elif first == "COMBO":
            param_type = "select"
            cfg_dict = spec[1] if len(spec) > 1 and isinstance(spec[1], dict) else {}
            raw_opts = cfg_dict.get("options") or []
            options = [str(o) for o in raw_opts]
        elif first == "COMFY_DYNAMICCOMBO_V3":
            param_type = "select"
            cfg_dict = spec[1] if len(spec) > 1 and isinstance(spec[1], dict) else {}
            options = [
                str(o["key"])
                for o in (cfg_dict.get("options") or [])
                if isinstance(o, dict) and "key" in o
            ]
        elif first == "INT":
            param_type = "int"
        elif first == "FLOAT":
            param_type = "float"
        elif first == "BOOLEAN":
            param_type = "bool"
        elif first == "STRING":
            param_type = "text"

    if param_type is None:
        if isinstance(value, bool):
            param_type = "bool"
        elif isinstance(value, int):
            param_type = "int"
        elif isinstance(value, float):
            param_type = "float"
        else:
            param_type = "text"

    is_seed = widget in _SEED_WIDGET_NAMES or widget.endswith(".seed")
    pretty_widget = widget.replace("_", " ").title()
    if is_seed:
        pretty_widget = f"{pretty_widget} (-1 = random)"
    if promoted_label and promoted_label.strip():
        clean_promoted = promoted_label.replace("_", " ").strip().title()
        label = f"{clean_promoted} (-1 = random)" if is_seed else clean_promoted
    elif class_type == "ComfySwitchNode" and widget == "switch" and title and title.lower() != class_type.lower():
        label = title.replace("_", " ").strip().title()
    else:
        label = f"{title}: {pretty_widget}" if title and title.lower() != class_type.lower() else pretty_widget
    default_val = -1 if is_seed else value
    key = f"{node_id}:{widget}"
    recommended = (
        is_media
        or widget in _RECOMMENDED_WIDGET_NAMES
        or (class_type.startswith("Primitive") and widget == "value")
        or (class_type == "ComfySwitchNode" and widget == "switch")
        or (promoted_label is not None)
    )

    display_widget, section = _infer_widget_and_section(class_type, title, widget, param_type, options)

    info: dict[str, Any] = {
        "node_id": node_id,
        "widget": widget,
        "key": key,
        "target": f"node:{node_id}:{widget}",
        "label": label,
        "type": param_type,
        "default": default_val,
        "recommended": recommended,
        "is_media": is_media,
    }
    if promoted_label is not None:
        info["promoted"] = True
    if display_widget:
        info["display_widget"] = display_widget
    if section:
        info["section"] = section
    if options:
        info["options"] = options
    if param_type == "images":
        info["max"] = 1
    return info


def _image_loader_sort_key(consumer_hint: str, node_id: str) -> tuple[Any, ...]:
    """Natural sort key for LoadImage nodes based on consumer input name, then node_id."""
    if consumer_hint:
        m = re.search(r"(\d+)\s*$", consumer_hint)
        if m:
            return (0, int(m.group(1)), consumer_hint, node_id)
    try:
        return (1, int(node_id), "", node_id)
    except ValueError:
        return (2, 0, node_id, node_id)


def _analyze_image_loaders(api_graph: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Inspect LoadImage nodes in ``api_graph`` for downstream consumers and sort order."""
    loader_ids = {
        str(nid)
        for nid, node in api_graph.items()
        if isinstance(node, dict) and "LoadImage" in str(node.get("class_type") or "")
    }
    if not loader_ids:
        return {}

    consumers_by_loader: dict[str, list[tuple[str, str]]] = {nid: [] for nid in loader_ids}
    for cid, cnode in api_graph.items():
        if not isinstance(cnode, dict):
            continue
        inputs = cnode.get("inputs")
        if not isinstance(inputs, dict):
            continue
        for input_name, val in inputs.items():
            if isinstance(val, list) and val:
                src_id = str(val[0])
                if src_id in consumers_by_loader:
                    consumers_by_loader[src_id].append((str(cid), str(input_name)))

    out: dict[str, dict[str, Any]] = {}
    for nid, consumers in consumers_by_loader.items():
        connected = bool(consumers)
        hint = ""
        if consumers:
            # Prefer input names with trailing digits (e.g. images.image_1, image_2)
            numbered = [inp for _, inp in consumers if re.search(r"\d+\s*$", inp)]
            hint = numbered[0] if numbered else consumers[0][1]
        out[nid] = {
            "connected": connected,
            "consumer_hint": hint,
            "consumer_ids": {cid for cid, _ in consumers},
            "sort_key": _image_loader_sort_key(hint, nid),
        }
    return out


def _detect_partner_nodes(
    api_graph: dict[str, Any],
    object_info: dict[str, Any] | None,
) -> list[str]:
    """Return unique class_type names in ``api_graph`` marked ``api_node: True`` in ``object_info``."""
    if not isinstance(object_info, dict) or not isinstance(api_graph, dict):
        return []
    found: list[str] = []
    seen: set[str] = set()
    for node in api_graph.values():
        if not isinstance(node, dict):
            continue
        ct = str(node.get("class_type") or "")
        if not ct or ct in seen:
            continue
        info = object_info.get(ct)
        if isinstance(info, dict) and info.get("api_node") is True:
            seen.add(ct)
            found.append(ct)
    return found


def detect_live_preview_candidates(
    prompt: dict[str, Any],
    object_info: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Identify samplers and intermediate preview nodes in an API-format ComfyUI graph."""
    samplers: list[dict[str, Any]] = []
    intermediate_nodes: list[dict[str, Any]] = []
    for nid, node in prompt.items():
        if not isinstance(node, dict):
            continue
        ct = str(node.get("class_type") or "")
        inputs = node.get("inputs") if isinstance(node.get("inputs"), dict) else {}
        if "Sampler" in ct or ct.startswith("KSampler"):
            model_input = "model" if isinstance(inputs.get("model"), list) else None
            if model_input is None:
                for k, v in inputs.items():
                    if "model" in k.lower() and isinstance(v, list):
                        model_input = k
                        break
            ct_lower = ct.lower()
            suggested_taehv = "taeltx2_3.safetensors" if "ltx" in ct_lower else "taeh3.safetensors"
            samplers.append({
                "node_id": str(nid),
                "class_type": ct,
                "model_input": model_input or "model",
                "suggested_taehv": suggested_taehv,
            })
        elif ct in ("PreviewImage", "SaveImage", "VHS_VideoCombine"):
            intermediate_nodes.append({
                "node_id": str(nid),
                "class_type": ct,
            })
    return {
        "samplers": samplers,
        "intermediate_nodes": intermediate_nodes,
    }


def inspect_workflow(
    graph: dict[str, Any],
    object_info: dict[str, Any] | None = None,
    *,
    provider: Literal["runpod", "comfy_cloud"] = "comfy_cloud",
    name: str = "",
    remote_source_path: str = "",
) -> dict[str, Any]:
    """Inspect a workflow graph and return its nodes, widgets, warnings, and a draft WorkflowMeta."""
    is_api = _is_api_format(graph)
    warnings: list[str] = []
    promoted_map: dict[tuple[str, str], str] = {}
    if is_api:
        api_graph = graph
        was_converted = False
    else:
        api_graph, warnings, promoted_map = _ui_to_api_with_promoted(graph, object_info=object_info)
        was_converted = True

    nodes_out: list[dict[str, Any]] = []
    recommended_params: list[dict[str, Any]] = []
    used_media_keys: set[str] = set()
    prompt_assigned = False
    image_loader_info = _analyze_image_loaders(api_graph)
    has_any_connected_loader = any(v["connected"] for v in image_loader_info.values())
    deferred_image_loaders: list[tuple[str, str, dict[str, Any]]] = []

    for node_id, node in api_graph.items():
        if not isinstance(node, dict):
            continue
        class_type = str(node.get("class_type") or "")
        title = str((node.get("_meta") or {}).get("title") or class_type or node_id)
        inputs = node.get("inputs") or {}
        if not isinstance(inputs, dict):
            continue

        widgets: list[dict[str, Any]] = []
        for widget, value in inputs.items():
            if isinstance(value, list):
                continue  # connected link input
            if not isinstance(value, (str, int, float, bool)):
                continue
            w_info = _infer_widget_meta(
                node_id,
                class_type,
                title,
                str(widget),
                value,
                object_info,
                promoted_label=promoted_map.get((node_id, str(widget))),
            )
            if "LoadImage" in class_type and str(widget) == "image" and node_id in image_loader_info:
                linfo = image_loader_info[node_id]
                w_info["connected"] = linfo["connected"]
                if linfo["consumer_hint"]:
                    w_info["consumer_hint"] = linfo["consumer_hint"]
            widgets.append(w_info)

            if w_info["recommended"]:
                if w_info["type"] == "images":
                    linfo = image_loader_info.get(node_id)
                    if has_any_connected_loader and linfo is not None and not linfo["connected"]:
                        # Skip orphaned/disconnected LoadImage nodes from recommended_params
                        continue
                    deferred_image_loaders.append((node_id, str(widget), w_info))
                    continue
                param: dict[str, Any] = {
                    "key": w_info["key"],
                    "label": w_info["label"],
                    "type": w_info["type"],
                    "target": w_info["target"],
                    "default": w_info["default"],
                }
                if w_info.get("options"):
                    param["options"] = w_info["options"]
                if w_info.get("display_widget"):
                    param["widget"] = w_info["display_widget"]
                if w_info.get("section"):
                    param["section"] = w_info["section"]
                if w_info["type"] in ("images", "video", "audio"):
                    base_media_key = w_info["type"]
                    media_key = base_media_key
                    suffix = 2
                    while media_key in used_media_keys:
                        media_key = f"{base_media_key}_{suffix}"
                        suffix += 1
                    used_media_keys.add(media_key)
                    param["key"] = media_key
                    param["target"] = "job" if provider == "runpod" else f"node:{node_id}:{widget}"
                    if w_info["type"] == "images":
                        param["max"] = 1
                    param["section"] = "Prompt"
                elif not prompt_assigned and (
                    (
                        class_type == "CLIPTextEncode"
                        and widget == "text"
                        and "negative" not in title.lower()
                    )
                    or (
                        class_type == "WildcardProcessor"
                        and widget == "text"
                    )
                    or (
                        w_info["type"] == "text"
                        and str(widget) in ("prompt", "positive_prompt")
                        and "negative" not in title.lower()
                        and "system" not in title.lower()
                    )
                    or (
                        class_type in ("PrimitiveString", "PrimitiveStringMultiline")
                        and widget == "value"
                        and "prompt" in title.lower()
                        and "negative" not in title.lower()
                        and "system" not in title.lower()
                    )
                ):
                    param["key"] = "prompt"
                    param["label"] = "Prompt"
                    param["role"] = ROLE_PRIMARY_PROMPT
                    if class_type == "WildcardProcessor" and "populated_text" in inputs and not isinstance(inputs.get("populated_text"), list):
                        param["targets"] = [f"node:{node_id}:text", f"node:{node_id}:populated_text"]
                    param["target"] = f"node:{node_id}:{widget}"
                    param["widget"] = "wildcard_textarea"
                    param["section"] = "Prompt"
                    prompt_assigned = True
                recommended_params.append(param)

        if widgets:
            nodes_out.append({
                "node_id": node_id,
                "class_type": class_type,
                "title": title,
                "widgets": widgets,
            })

    # Group connected LoadImage nodes that share a common consumer into a single dynamic multi-image param.
    if deferred_image_loaders:
        grouped_indices: set[int] = set()
        groups: list[list[tuple[str, str, dict[str, Any]]]] = []
        for i, (nid_i, wid_i, w_i) in enumerate(deferred_image_loaders):
            if i in grouped_indices:
                continue
            cids_i = image_loader_info.get(nid_i, {}).get("consumer_ids") or set()
            group = [(nid_i, wid_i, w_i)]
            grouped_indices.add(i)
            if cids_i:
                for j in range(i + 1, len(deferred_image_loaders)):
                    if j in grouped_indices:
                        continue
                    nid_j = deferred_image_loaders[j][0]
                    cids_j = image_loader_info.get(nid_j, {}).get("consumer_ids") or set()
                    if cids_i & cids_j:
                        group.append(deferred_image_loaders[j])
                        grouped_indices.add(j)
            groups.append(group)

        for group in groups:
            group.sort(key=lambda item: image_loader_info.get(item[0], {}).get("sort_key", (2, 0, item[0], item[0])))
            media_key = "images"
            suffix = 2
            while media_key in used_media_keys:
                media_key = f"images_{suffix}"
                suffix += 1
            used_media_keys.add(media_key)
            first_nid, first_wid, first_w = group[0]
            if len(group) >= 2 and provider != "runpod":
                targets = [f"node:{nid}:{wid}" for nid, wid, _ in group]
                recommended_params.append({
                    "key": media_key,
                    "label": f"Images (max. {len(group)})",
                    "type": "images",
                    "target": targets[0],
                    "targets": targets,
                    "default": first_w["default"],
                    "max": len(group),
                    "section": "Prompt",
                })
            else:
                for idx_g, (nid, wid, w_info) in enumerate(group):
                    if idx_g > 0:
                        media_key = "images"
                        suffix = 2
                        while media_key in used_media_keys:
                            media_key = f"images_{suffix}"
                            suffix += 1
                        used_media_keys.add(media_key)
                    recommended_params.append({
                        "key": media_key,
                        "label": w_info["label"],
                        "type": "images",
                        "target": "job" if provider == "runpod" else f"node:{nid}:{wid}",
                        "default": w_info["default"],
                        "max": 1,
                        "section": "Prompt",
                    })

    wf_name = name.strip() or "Custom Workflow"
    wf_id = _slugify(wf_name) or "custom-workflow"
    category = _guess_category(api_graph) if api_graph else "other"
    outputs = _extract_outputs(api_graph) if api_graph else ["image"]

    if provider == "comfy_cloud":
        partner_nodes = _detect_partner_nodes(api_graph, object_info)
        if partner_nodes:
            warnings.append(
                f"Detected Comfy Cloud Partner Node(s): {', '.join(partner_nodes[:3])}. "
                "Enable 'Send Comfy.org API key' (send_comfy_org_key) if execution requires api_key_comfy_org."
            )

    draft_meta = WorkflowMeta(
        id=wf_id,
        name=wf_name,
        category=category,
        description="",
        schema_version=SCHEMA_VERSION,
        parameters=migrate_parameters_to_v2(recommended_params),
        outputs=outputs,
        format="api" if _is_api_format(api_graph) else "ui",
        provider=provider,
        remote_source_path=remote_source_path,
        is_custom=True,
    )

    return {
        "format": "api" if is_api else "ui",
        "was_converted": was_converted,
        "warnings": warnings,
        "api_graph": api_graph,
        "nodes": nodes_out,
        "live_preview_candidates": detect_live_preview_candidates(api_graph, object_info),
        "draft_meta": draft_meta.model_dump(),
    }


def _param_node_widget(param: dict[str, Any]) -> tuple[str, str] | None:
    target = str(param.get("target") or "")
    key = str(param.get("key") or "")
    if target.startswith("node:"):
        raw = target[5:]
        if ":" in raw:
            nid, widget = raw.rsplit(":", 1)
            return nid, widget
    if ":" in key:
        nid, widget = key.rsplit(":", 1)
        return nid, widget
    return None


def merge_meta_on_update(
    old_meta: WorkflowMeta,
    new_graph: dict[str, Any],
    object_info: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Merge an existing WorkflowMeta against an updated workflow graph, flagging orphaned params."""
    if old_meta.schema_version < SCHEMA_VERSION:
        from forgehub_backend.workflow_v1_transpiler import transpile_v1_to_v2

        transpiled, _ = transpile_v1_to_v2(
            new_graph,
            old_meta.model_dump(exclude_none=True),
            object_info=object_info,
        )
        old_meta = WorkflowMeta(**transpiled)
    inspected = inspect_workflow(
        new_graph,
        object_info=object_info,
        provider=old_meta.provider,
        name=old_meta.name,
        remote_source_path=old_meta.remote_source_path,
    )
    api_graph: dict[str, Any] = inspected["api_graph"]

    valid_widgets: dict[tuple[str, str], dict[str, Any]] = {}
    for node in inspected["nodes"]:
        for w in node["widgets"]:
            valid_widgets[(w["node_id"], w["widget"])] = w

    merged_params: list[dict[str, Any]] = []
    orphaned_params: list[dict[str, Any]] = []
    covered_pairs: set[tuple[str, str]] = set()

    for param in old_meta.parameters:
        if not isinstance(param, dict):
            continue
        raw_targets = param.get("targets")
        if isinstance(raw_targets, list) and raw_targets:
            surviving: list[str] = []
            for t in raw_targets:
                s = str(t or "").strip()
                raw = s[5:] if s.startswith("node:") else s
                if ":" in raw:
                    nid, wid = raw.rsplit(":", 1)
                    if (nid, wid) in valid_widgets:
                        surviving.append(f"node:{nid}:{wid}")
                        covered_pairs.add((nid, wid))
            if surviving:
                updated_p = dict(param)
                updated_p["targets"] = surviving
                updated_p["target"] = surviving[0]
                if isinstance(updated_p.get("max"), int) and updated_p["max"] > len(surviving):
                    updated_p["max"] = len(surviving)
                merged_params.append(updated_p)
            else:
                orphaned_params.append(dict(param))
            continue

        pair = _param_node_widget(param)
        if pair is None:
            merged_params.append(dict(param))
            continue
        if pair in valid_widgets:
            updated_p = dict(param)
            if updated_p.get("target") == "node":
                updated_p["target"] = f"node:{pair[0]}:{pair[1]}"
            w_info = valid_widgets[pair]
            if w_info.get("options") and updated_p.get("type") == "select":
                updated_p["options"] = w_info["options"]
            merged_params.append(updated_p)
            covered_pairs.add(pair)
        else:
            orphaned_params.append(dict(param))

    new_recommended: list[dict[str, Any]] = []
    for rec_p in inspected["draft_meta"].get("parameters", []):
        pair = _param_node_widget(rec_p)
        if pair is None or pair not in covered_pairs:
            new_recommended.append(rec_p)

    merged_meta = old_meta.model_copy(update={
        "schema_version": SCHEMA_VERSION,
        "parameters": migrate_parameters_to_v2(merged_params, old_meta.bypass_groups.keys()),
        "outputs": inspected["draft_meta"].get("outputs") or old_meta.outputs,
        "format": "api" if _is_api_format(api_graph) else "ui",
    })

    return {
        "merged_meta": merged_meta.model_dump(),
        "api_graph": api_graph,
        "nodes": inspected["nodes"],
        "orphaned_parameters": orphaned_params,
        "new_recommended_parameters": new_recommended,
        "warnings": inspected["warnings"],
    }


def _check_graph_binding(
    api_graph: dict[str, Any],
    nid: str,
    widget: str,
    p_type: str,
    has_cast: bool,
    idx: int,
    p_key: str,
    *,
    code_prefix: str = "",
) -> dict[str, Any] | None:
    node = api_graph.get(nid)
    if not isinstance(node, dict):
        return {
            "severity": "error",
            "code": f"{code_prefix}missing_node",
            "message": f"Parameter '{p_key}' references node '{nid}', which does not exist in the workflow graph.",
            "param_index": idx,
            "param_key": p_key,
            "fixable": False,
            "fix": None,
        }
    inputs = node.get("inputs") or {}
    if not isinstance(inputs, dict) or widget not in inputs:
        return {
            "severity": "error",
            "code": f"{code_prefix}missing_widget",
            "message": f"Parameter '{p_key}' references widget '{widget}' on node '{nid}', which was not found.",
            "param_index": idx,
            "param_key": p_key,
            "fixable": False,
            "fix": None,
        }
    raw_val = inputs[widget]
    if isinstance(raw_val, list):
        return {
            "severity": "error",
            "code": f"{code_prefix}connected_input_link",
            "message": f"Parameter '{p_key}' targets '{nid}:{widget}', which is connected to another node link in the graph.",
            "param_index": idx,
            "param_key": p_key,
            "fixable": False,
            "fix": None,
        }
    if (
        not code_prefix
        and p_type == "text"
        and not has_cast
        and isinstance(raw_val, (int, float))
        and not isinstance(raw_val, bool)
    ):
        return {
            "severity": "warning",
            "code": "type_mismatch",
            "message": f"Parameter '{p_key}' has type 'text' without cast, but node '{nid}:{widget}' expects a number.",
            "param_index": idx,
            "param_key": p_key,
            "fixable": False,
            "fix": None,
        }
    return None


def validate_workflow_meta(
    graph: dict[str, Any],
    meta: WorkflowMeta | dict[str, Any],
    object_info: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Validate a WorkflowMeta against its workflow graph and return structured issues."""
    api_graph = graph if _is_api_format(graph) else ui_to_api(graph)[0]
    meta_dict = meta.model_dump() if isinstance(meta, WorkflowMeta) else dict(meta)

    provider = str(meta_dict.get("provider") or "runpod")
    params = meta_dict.get("parameters") or []
    bypass_groups = meta_dict.get("bypass_groups") or {}
    outputs = meta_dict.get("outputs") or []

    issues: list[dict[str, Any]] = []
    seen_keys: set[str] = set()
    group_names = list(bypass_groups.keys()) if isinstance(bypass_groups, dict) else []
    has_primary_prompt = has_role(params, ROLE_PRIMARY_PROMPT, group_names)
    has_enhance = has_role(params, ROLE_ENHANCER_TOGGLE, group_names)
    schema_version = int(meta_dict.get("schema_version") or 1)
    role_owners: dict[str, list[int]] = {}

    lp_cfg = meta_dict.get("live_preview")
    if isinstance(lp_cfg, dict) and lp_cfg.get("enabled"):
        target_nid = str(lp_cfg.get("target_node_id") or "").strip()
        if target_nid and target_nid not in api_graph:
            issues.append({
                "severity": "warning",
                "code": "live_preview_orphan_target",
                "message": f"Live preview target_node_id '{target_nid}' is not present in the workflow graph.",
                "param_index": None,
                "param_key": None,
                "fixable": False,
            })

    if schema_version < SCHEMA_VERSION:
        issues.append({
            "severity": "info",
            "code": "legacy_schema",
            "message": "This meta uses schema v1. The Workflow Studio only edits v2 (explicit roles); it is migrated automatically on save.",
            "param_index": None,
            "param_key": None,
            "fixable": True,
            "fix": {"action": "migrate_to_v2"},
        })

    if provider == "comfy_cloud" and meta_dict.get("send_comfy_org_key") is not True:
        partner_nodes = _detect_partner_nodes(api_graph, object_info)
        if partner_nodes:
            issues.append({
                "severity": "info",
                "code": "partner_node_detected",
                "message": (
                    f"Workflow uses Comfy Cloud Partner Node(s) ({', '.join(partner_nodes[:3])}). "
                    "Enable 'Send Comfy.org API key' if execution requires api_key_comfy_org."
                ),
                "param_index": None,
                "param_key": None,
                "fixable": True,
                "fix": {"action": "enable_partner_key"},
            })

    for idx, p in enumerate(params):
        if not isinstance(p, dict):
            continue
        key = str(p.get("key") or "")
        target = str(p.get("target") or "job")
        p_type = str(p.get("type") or "text")
        options = p.get("options") or []
        splits = p.get("splits") or []
        has_cast = bool(p.get("cast"))

        raw_role = str(p.get("role") or "").strip()
        if raw_role and raw_role not in VALID_ROLES:
            issues.append({
                "severity": "error",
                "code": "invalid_role",
                "message": f"Parameter '{key}' has unknown role '{raw_role}'.",
                "param_index": idx,
                "param_key": key,
                "fixable": False,
                "fix": None,
            })
        role_owners.setdefault(effective_role(p, group_names), []).append(idx)

        if not key.strip() or any(ch.isspace() for ch in key):
            issues.append({
                "severity": "error",
                "code": "empty_key",
                "message": f"Parameter #{idx + 1} has an empty or whitespace-containing key.",
                "param_index": idx,
                "param_key": key,
                "fixable": False,
                "fix": None,
            })
        elif key in seen_keys:
            issues.append({
                "severity": "error",
                "code": "duplicate_key",
                "message": f"Duplicate parameter key '{key}' will overwrite another field on form submission.",
                "param_index": idx,
                "param_key": key,
                "fixable": False,
                "fix": None,
            })
        else:
            seen_keys.add(key)

        raw_targets = p.get("targets")
        if isinstance(raw_targets, list) and raw_targets:
            seen_t: set[str] = set()
            has_dup_t = False
            loader_info = _analyze_image_loaders(api_graph) if p_type == "images" else {}
            for t_item in raw_targets:
                t_str = str(t_item or "").strip()
                if not t_str.startswith("node:") or ":" not in t_str[5:]:
                    issues.append({
                        "severity": "error",
                        "code": "invalid_node_target",
                        "message": f"Parameter '{key}' has malformed target '{t_str}' in targets (expected 'node:<id>:<widget>').",
                        "param_index": idx,
                        "param_key": key,
                        "fixable": False,
                        "fix": None,
                    })
                    continue
                if t_str in seen_t:
                    has_dup_t = True
                seen_t.add(t_str)
                tnid, twidget = t_str[5:].rsplit(":", 1)
                binding_issue = _check_graph_binding(
                    api_graph, tnid, twidget, p_type, has_cast, idx, key
                )
                if binding_issue:
                    issues.append(binding_issue)
                elif tnid in loader_info and not loader_info[tnid]["connected"]:
                    issues.append({
                        "severity": "warning",
                        "code": "disconnected_media_loader",
                        "message": f"Target '{t_str}' in '{key}' points to a LoadImage node with no downstream consumer.",
                        "param_index": idx,
                        "param_key": key,
                        "fixable": False,
                        "fix": None,
                    })
            if has_dup_t:
                issues.append({
                    "severity": "warning",
                    "code": "duplicate_media_target",
                    "message": f"Parameter '{key}' lists duplicate entries in targets.",
                    "param_index": idx,
                    "param_key": key,
                    "fixable": False,
                    "fix": None,
                })
            if p_type == "images" and int(p.get("max") or 1) > len(raw_targets):
                issues.append({
                    "severity": "warning",
                    "code": "max_exceeds_targets",
                    "message": f"Parameter '{key}' has max={p.get('max')} but only {len(raw_targets)} target(s) configured.",
                    "param_index": idx,
                    "param_key": key,
                    "fixable": True,
                    "fix": {
                        "action": "clamp_max_to_targets",
                        "param_index": idx,
                        "max": len(raw_targets),
                    },
                })
            continue

        if target.startswith("node:"):
            raw = target[5:]
            if ":" not in raw:
                issues.append({
                    "severity": "error",
                    "code": "invalid_node_target",
                    "message": f"Parameter '{key}' has malformed node target '{target}' (expected 'node:<id>:<widget>').",
                    "param_index": idx,
                    "param_key": key,
                    "fixable": False,
                    "fix": None,
                })
            else:
                nid, widget = raw.rsplit(":", 1)
                binding_issue = _check_graph_binding(
                    api_graph, nid, widget, p_type, has_cast, idx, key
                )
                if binding_issue:
                    issues.append(binding_issue)
        elif target == "node":
            if ":" in key:
                nid, widget = key.rsplit(":", 1)
                binding_issue = _check_graph_binding(
                    api_graph, nid, widget, p_type, has_cast, idx, key
                )
                if binding_issue:
                    issues.append(binding_issue)
                else:
                    issues.append({
                        "severity": "info",
                        "code": "legacy_node_target",
                        "message": f"Parameter '{key}' uses generic target 'node'. Promote to 'node:{key}' so renaming Key is safe.",
                        "param_index": idx,
                        "param_key": key,
                        "fixable": True,
                        "fix": {
                            "action": "promote_node_target",
                            "param_index": idx,
                            "target": f"node:{key}",
                        },
                    })
            else:
                issues.append({
                    "severity": "warning",
                    "code": "broken_node_target",
                    "message": f"Parameter '{key}' has target 'node' without ':id:widget' and will be ignored during execution.",
                    "param_index": idx,
                    "param_key": key,
                    "fixable": False,
                    "fix": None,
                })
        elif target == "job":
            director_cfg = meta_dict.get("director_config")
            is_director_job = isinstance(director_cfg, dict) and bool(director_cfg.get("node_id")) and key in (
                "prompt", "segments", "segment_seconds", "seconds", "fps",
                "global_prompt", "style", "subject_description",
                "reference_mode", "enhance", "vl_preset", "image_size", "images",
            )
            is_special_job = (
                is_director_job
                or bool(splits)
                or bool(p.get("json_splits"))
                or bool(p.get("option_patches"))
                or p_type in ("images", "video", "audio")
                or key in ("images", "video", "audio", "enhance")
                or (key.startswith("enable_") and key[7:] in bypass_groups)
            )
            if (
                effective_role(p, group_names) == ROLE_PRIMARY_PROMPT
                and key != "prompt"
                and not p.get("option_patches")
            ):
                issues.append({
                    "severity": "warning",
                    "code": "renamed_job_prompt",
                    "message": f"Primary prompt '{key}' uses target 'job'; renaming key from 'prompt' breaks legacy workers. Bind it to a node.",
                    "param_index": idx,
                    "param_key": key,
                    "fixable": False,
                    "fix": None,
                })
            if provider == "comfy_cloud" and not is_special_job:
                issues.append({
                    "severity": "warning",
                    "code": "ignored_job_param",
                    "message": f"Parameter '{key}' has target 'job' on Comfy.org and will be ignored (use 'node:<id>:<widget>' or 'splits').",
                    "param_index": idx,
                    "param_key": key,
                    "fixable": False,
                    "fix": None,
                })
            if (
                provider == "comfy_cloud"
                and p_type in ("images", "video", "audio")
            ):
                loader_substr = {
                    "images": "LoadImage",
                    "video": "LoadVideo",
                    "audio": "LoadAudio",
                }[p_type]
                loader_count = sum(
                    1
                    for n in api_graph.values()
                    if isinstance(n, dict) and loader_substr in str(n.get("class_type") or "")
                )
                if loader_count == 0:
                    issues.append({
                        "severity": "warning",
                        "code": "missing_media_loader",
                        "message": f"Media parameter '{key}' ({p_type}) has no '{loader_substr}' node in the graph.",
                        "param_index": idx,
                        "param_key": key,
                        "fixable": False,
                        "fix": None,
                    })
                elif loader_count >= 2:
                    loader_info = _analyze_image_loaders(api_graph) if p_type == "images" else {}
                    ordered_targets = [
                        f"node:{nid}:image"
                        for nid, _ in sorted(
                            ((nid, info) for nid, info in loader_info.items() if info["connected"]),
                            key=lambda kv: kv[1]["sort_key"],
                        )
                    ]
                    issues.append({
                        "severity": "warning",
                        "code": "ambiguous_media_target",
                        "message": (
                            f"Media parameter '{key}' ({p_type}) uses target 'job' on Comfy.org, "
                            f"but the graph has {loader_count} '{loader_substr}' nodes. "
                            "Bind it to 'node:<id>:<widget>' or 'targets' to avoid patching the wrong node."
                        ),
                        "param_index": idx,
                        "param_key": key,
                        "fixable": bool(ordered_targets),
                        "fix": (
                            {
                                "action": "bind_all_image_loaders",
                                "param_index": idx,
                                "targets": ordered_targets,
                            }
                            if ordered_targets
                            else None
                        ),
                    })
        elif target == "prompt":
            if not has_primary_prompt:
                issues.append({
                    "severity": "warning",
                    "code": "missing_primary_prompt",
                    "message": f"Parameter '{key}' targets 'prompt', but no parameter has key 'prompt' to receive it.",
                    "param_index": idx,
                    "param_key": key,
                    "fixable": False,
                    "fix": None,
                })
        elif target.startswith(BYPASS_TARGET_PREFIX):
            if not target[len(BYPASS_TARGET_PREFIX):].strip():
                issues.append({
                    "severity": "error",
                    "code": "invalid_bypass_target",
                    "message": f"Parameter '{key}' has empty bypass group target '{target}'.",
                    "param_index": idx,
                    "param_key": key,
                    "fixable": False,
                    "fix": None,
                })
        elif target == "ui":
            pass
        else:
            issues.append({
                "severity": "warning",
                "code": "unknown_target",
                "message": f"Parameter '{key}' has unrecognized target '{target}'.",
                "param_index": idx,
                "param_key": key,
                "fixable": False,
                "fix": None,
            })

        if splits:
            for dest in splits:
                dest_str = str(dest).strip()
                raw_dest = dest_str[5:] if dest_str.startswith("node:") else dest_str
                if ":" in raw_dest:
                    snid, swidget = raw_dest.rsplit(":", 1)
                    split_issue = _check_graph_binding(
                        api_graph, snid, swidget, p_type, True, idx, key, code_prefix="invalid_split_"
                    )
                    if split_issue:
                        split_issue["code"] = "invalid_split_target"
                        issues.append(split_issue)
            if p_type == "select" and options:
                bad_opts = [str(o) for o in options if not re.match(r"^\d+[xX*]\d+", str(o))]
                if bad_opts:
                    issues.append({
                        "severity": "warning",
                        "code": "invalid_split_option",
                        "message": f"Parameter '{key}' uses splits, but option '{bad_opts[0]}' does not match 'WxH'.",
                        "param_index": idx,
                        "param_key": key,
                        "fixable": False,
                        "fix": None,
                    })

        if p_type == "select":
            if not options:
                issues.append({
                    "severity": "warning",
                    "code": "empty_select_options",
                    "message": f"Select parameter '{key}' has no options defined.",
                    "param_index": idx,
                    "param_key": key,
                    "fixable": False,
                    "fix": None,
                })
            elif p.get("default") not in (None, "") and str(p.get("default")) not in [str(o) for o in options]:
                issues.append({
                    "severity": "warning",
                    "code": "default_not_in_options",
                    "message": f"Parameter '{key}' default '{p.get('default')}' is not in its options list.",
                    "param_index": idx,
                    "param_key": key,
                    "fixable": False,
                    "fix": None,
                })

        is_toggle = effective_role(p, group_names) == ROLE_BYPASS_TOGGLE or (
            key.startswith("enable_") and target == "job"
        )
        toggle_group = bypass_group_of(p) if is_toggle else None
        if toggle_group is not None and toggle_group not in bypass_groups:
            issues.append({
                "severity": "warning",
                "code": "orphan_bypass_toggle",
                "message": f"Toggle '{key}' has no matching bypass group '{toggle_group}'.",
                "param_index": idx,
                "param_key": key,
                "fixable": False,
                "fix": None,
            })

    for unique_role in (ROLE_PRIMARY_PROMPT, ROLE_ENHANCER_TOGGLE):
        owners = role_owners.get(unique_role, [])
        for dup_idx in owners[1:]:
            dup_key = str((params[dup_idx] or {}).get("key") or "")
            issues.append({
                "severity": "error",
                "code": "duplicate_role",
                "message": f"Role '{unique_role}' can only be used once; '{dup_key}' is a duplicate.",
                "param_index": dup_idx,
                "param_key": dup_key,
                "fixable": False,
                "fix": None,
            })

    if isinstance(bypass_groups, dict):
        for g_name, g_nodes in bypass_groups.items():
            if not g_nodes:
                issues.append({
                    "severity": "warning",
                    "code": "empty_bypass_group",
                    "message": f"Bypass group '{g_name}' has no nodes assigned.",
                    "param_index": None,
                    "param_key": f"enable_{g_name}",
                    "fixable": False,
                    "fix": None,
                })
            else:
                missing_nids = [str(nid) for nid in g_nodes if str(nid) not in api_graph]
                if missing_nids:
                    valid_nodes = [str(nid) for nid in g_nodes if str(nid) in api_graph]
                    issues.append({
                        "severity": "warning",
                        "code": "missing_bypass_node",
                        "message": f"Bypass group '{g_name}' references missing node(s): {', '.join(missing_nids)}.",
                        "param_index": None,
                        "param_key": f"enable_{g_name}",
                        "fixable": True,
                        "fix": {
                            "action": "prune_bypass_nodes",
                            "group": g_name,
                            "valid_nodes": valid_nodes,
                        },
                    })

    if provider == "comfy_cloud" and has_enhance and not has_primary_prompt:
        issues.append({
            "severity": "warning",
            "code": "enhance_without_prompt",
            "message": "Parameter 'enhance' is present, but no parameter has key 'prompt' for Prompt Assist.",
            "param_index": None,
            "param_key": "enhance",
            "fixable": False,
            "fix": None,
        })

    if not outputs:
        issues.append({
            "severity": "warning",
            "code": "empty_outputs",
            "message": "No output types (image/video/audio) are configured for this workflow.",
            "param_index": None,
            "param_key": None,
            "fixable": False,
            "fix": None,
        })

    errors = sum(1 for i in issues if i["severity"] == "error")
    warnings = sum(1 for i in issues if i["severity"] == "warning")
    infos = sum(1 for i in issues if i["severity"] == "info")
    return {
        "valid": errors == 0 and warnings == 0,
        "has_errors": errors > 0,
        "has_warnings": warnings > 0,
        "summary": {"errors": errors, "warnings": warnings, "infos": infos},
        "issues": issues,
    }
