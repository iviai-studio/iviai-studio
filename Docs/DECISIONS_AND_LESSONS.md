# Decisões Arquiteturais (ADRs) e Lições Aprendidas

Este documento registra as decisões de design tomadas na construção do **Workflow Studio** e os problemas reais encontrados durante testes contra o `cloud.comfy.org`, evitando regressões futuras.

---

## Decisões Arquiteturais (ADRs)

### ADR-01 — Workflows oficiais RunPod são imutáveis
- **Decisão:** Não usar pasta `workflow_overrides/` nem permitir editar/excluir arquivos de `ForgeHub/workflows/`.
- **Motivo:** Manter atualizações upstream (`workflow_sync.py`) limpas e sem conflitos. Customizações de RunPod são feitas por **Clonagem** para `storage/custom_workflows/runpod/`.

### ADR-02 — Separação definitiva entre `Key` (UI/lógica) e `Target` (grafo)
- **Decisão:** Todo widget inspecionado nasce com `target: "node:<node_id>:<widget>"`, nunca `"node"`.
- **Motivo:** Permite renomear livremente a `Key` (ex.: `58:15:noise_seed` → `seed` ou `459:in_0:value` → `prompt`) para ativar comportamentos de UI sem quebrar o patch no grafo.
- **Cuidado:** `node_id` de subgraphs contém `:` (ex.: `459:458`). Sempre fazer split com `rsplit(":", 1)`.

### ADR-03 — Renderização explícita via `widget` + fallback inteligente
- **Decisão:** Introduzir `widget` explícito no `.meta.json` (`aspect_ratio`, `searchable_select`, `toggle`, `chips`, `textarea`, `wildcard_textarea`) em vez de depender exclusivamente do nome da `Key` (`image_size`, `prompt`).
- **Motivo:** Workflows do Comfy.org usam nomes arbitrários de widget (ex.: `79:aspect_ratio`). Listas com mais de 50 itens (ex.: `unet_name`, `lora_name`) recebem `searchable_select` automaticamente.

### ADR-04 — Síntese seletiva de nós `Primitive*` em Subgraphs
- **Decisão:** Na conversão UI → API, criar nós `Primitive*` apenas quando uma entrada sem link do Subgraph (ou `PrimitiveNode`) alimenta **2+ consumidores** ou alimenta um input **`forceInput`/`*`**, e **nunca** para `COMBO`.
- **Motivo:** Criar `Primitive*` para todo input quebrava validações estritas de `COMBO` no ComfyUI (`unet_name`, `scheduler`) e poluía o formulário. Já o fan-out seletivo resolve casos como `Qwen 2.1 T2I`, onde um único campo `prompt` precisa alimentar simultaneamente `TextGenerateV2.prompt` e `ComfySwitchNode.on_false`.

### ADR-05 — Convenção `Seed (-1 = random)` resolvida no backend
- **Decisão:** Seeds são importadas com `default: -1`. Em `_submit_single_job`, valores `< 0` em parâmetros de seed são convertidos em `secrets.randbelow(2**53)` antes do envio e registrados em `parameters_expanded`.
- **Motivo:** O `control_after_generate: "randomize"` do ComfyUI só roda no frontend web; a API v2 do Comfy.org exige inteiros `>= 0`.

### ADR-06 — Identidade estável de cards no React (`paramUids`)
- **Decisão:** Nunca usar `key={p.key}` nos cards do painel **Form & Parameters (.meta)**. Usar `paramUids` + `expandedAdvancedUids` controlado + drag-and-drop restrito à alça `GripVertical`.
- **Motivo:** Usar `p.key` desmontava o card e fechava a gaveta *Advanced* a cada tecla digitada no campo `Key`.

### ADR-07 — Schema `v2` (`key` / `role` / `target` / `widget`) e `patch_mode: "media_only"` no RunPod
- **Decisão:** Manter `key` como ID único técnico (sem criar campo `id` separado), introduzir `role` explícito (`param_roles.py` / `paramRoles.ts`), tornar `target` somente leitura no Studio (alterável apenas pelo seletor de vínculo) e restringir o Workflow Studio a `schema_version: 2` com migração automática e idempotente ao carregar/salvar workflows custom. Para workflows custom RunPod `v2` totalmente resolvidos no grafo, enviar `patch_mode: "media_only"` (e `media_targets` opcionais) ao worker `runpod-minimax-h3` (branch `workflow-v2`), pulando as heurísticas legadas de `_patch()`.
- **Motivo:** Elimina colisões ao ter múltiplos `random_seed` ou prompts renomeados, impede que erros de digitação em `target` quebrem a execução, e preserva Retrocompatibilidade 100% com workflows oficiais `v1` e clones que ainda dependem das heurísticas do worker RunPod.

### ADR-08 — Poda por job de nós de mídia vazios no Comfy Cloud (`_prune_nodes`)
- **Decisão:** Quando um parâmetro de mídia exposto (`node:<id>:<widget>`) é submetido vazio em `provider == "comfy_cloud"`, registrar seu `node_id` em `unfed_media_nodes` e podar o nó (e nós downstream cujos `inputs` fiquem vazios) apenas na cópia em memória do job antes do upload de mídia.
- **Motivo:** Workflows importados do Comfy.org frequentemente trazem `LoadImage` preenchidos com arquivos de exemplo do servidor; podar apenas na cópia do job evita que a imagem padrão seja usada quando o slot é omitido, preservando o `.json` original e o workflow no Comfy.org intactos para execuções futuras com todas as imagens.

### ADR-09 — Preservação de widgets promovidos de Subgraphs e `ComfySwitchNode`
- **Decisão:** Na conversão UI → API (`_ui_to_api_with_promoted`), rastrear widgets promovidos por entradas de Subgraph e `proxyWidgets`, gravar o título legível em `_meta.title` de `ComfySwitchNode` e marcá-los como `recommended = True` e `promoted = True` em `inspect_workflow()`.
- **Motivo:** Toggles e controles expostos na UI de Subgraphs (ex.: `custom_size` em `ComfySwitchNode.switch`, `refine_prompt`, `resolution`, `thinking`) antes perdiam o rótulo amigável e ficavam fora da seleção automática do Workflow Studio.

### ADR-10 — Limpeza remota de mídia no Comfy Cloud após download confirmado
- **Decisão:** Expor política `off` / `outputs` / `all` globalmente (`Settings.comfy_cloud_remote_cleanup`) e por workflow (`WorkflowMeta.remote_media_cleanup`), persistindo `_remote_cleanup` e `_remote_input_asset_ids` no `JobStore` (SQLite). Executar `DELETE /api/v2/assets/{id}` em modo *best-effort* somente após confirmação de gravação local (`size > 0`), limpando `remote_url` e marcando `remote_deleted = True`.
- **Motivo:** Permite economizar armazenamento e aumentar privacidade no `cloud.comfy.org` sem risco de perda de dados caso o download falhe ou o ForgeHub seja reiniciado durante a execução.

### ADR-11 — Multi-target ordenado (`targets`) para imagens dinâmicas e poda de `LoadImage` órfãos
- **Decisão:** Estender `WorkflowParameter` no schema `v2` com `targets: list[str]` (lista ordenada de `"node:<id>:<widget>"`), agrupando automaticamente `LoadImage` conectados que compartilham consumidor em `inspect_workflow` (ordenados por sufixo numérico da entrada consumida) e podando tanto slots não preenchidos (`targets[len(vals):]`) quanto nós `LoadImage` órfãos (`_connected_node_ids`) no `executor.py`.
- **Motivo:** Permite enviar de `1` a `N` imagens a partir de um único campo dinâmico no formulário sem poluir a UI, evita que nós `LoadImage` desconectados (ex.: nó `502`) roubem uploads ou quebrem validação de assets no Comfy Cloud, e mantém compatibilidade com `media_targets` do RunPod `media_only`.

### ADR-12 — UX e segurança de edição no Workflow Studio
- **Decisão:** Implementar seleção sincronizada + auto-scroll isolado nos 3 painéis, ancoragem de viewport via `useLayoutEffect` nas setas ↑/↓, linha de inserção antes/depois no Drag & Drop, detecção de alterações por snapshot (`savedSnapshot`), botão `Reverter` com confirmação, guarda unificada de saída (`guardUnsavedChanges` + `studioModeGuardRef` em `App.tsx` + `beforeunload`), pilha Undo/Redo em memória (30 estados, `draftMetaRef`) e rascunho de recuperação local em `localStorage`.
- **Motivo:** Elimina perda acidental de edições ao trocar de aba/workflow ou usar atalhos globais, permite experimentar mudanças sem risco e torna a navegação entre grafo, parâmetros e preview imediata.

---

## Lições Aprendidas em Testes Reais (`cloud.comfy.org`)

| Caso testado | Sintoma observado | Causa real descoberta | Correção aplicada |
|---|---|---|---|
| **Minimax H3 T2I** | Subgraphs geravam grafo vazio / incompleto; `aspect_ratio` não mostrava retângulos | `ui_to_api` não achatava `definitions.subgraphs`; `aspect_ratio` dependia de `key === "image_size"` | Flattening recursivo de Subgraphs + detecção automática/explícita de `widget: "aspect_ratio"` e `searchable_select` |
| **Qwen 2.1 T2I (Auth)** | Importação funcionava, mas `/execute` retornava `401 Unauthorized` | v1 aceita `X-API-Key`, mas v2 `/api/v2/jobs` exige `Authorization: Bearer <key>` | `auth_headers()` envia `X-API-Key` e `Authorization: Bearer` |
| **Qwen 2.1 T2I (Payload)** | `422 invalid_workflow: 'prompt' field must be an object` | `openapi-v2.yaml` exige `{"workflow": ...}` em `POST /api/v2/jobs` (não `{"prompt": ...}`) | `submit_job` atualizado para `json={"workflow": prompt_graph}` |
| **Qwen 2.1 T2I (`TextGenerateV2`)** | `422 mtp: 20 is not a valid value` | `sampling_mode` é `COMFY_DYNAMICCOMBO_V3` com 7 sub-widgets em `widgets_values` | Consumo recursivo de `COMFY_DYNAMICCOMBO_V3` com prefixo `.` |
| **Qwen 2.1 T2I (Prompt ignorado)** | Imagem gerada não seguia o prompt digitado | `459:474 (ComfySwitchNode)` com `switch=false` lia `on_false`, perdido na conversão do Subgraph | Síntese de `PrimitiveStringMultiline` conectado a `459:471.prompt` e `459:474.on_false` |
| **SeedVR2 7B Upscale** | `422 invalid_body: content_type is required and must be sent before the file field` | `POST /api/v2/assets` faz streaming e exige `content_type` e `file_path` **antes** de `file`, além de referência `core/ASSET` no grafo | `upload_asset` reordenado + `_build_comfy_asset_ref` gerando `core/ASSET` |
| **Qwen 2.1 Edit (`images_2` vazio)** | Enviar apenas 1 imagem fazia o modelo usar a camisa padrão da 2ª imagem do Comfy.org | `LoadImage` (`475`) não preenchido mantinha o valor padrão do template no grafo submetido | `unfed_media_nodes` + `_prune_nodes` removem o loader vazio e desconectam suas entradas no job |
| **Qwen 2.1 Edit (`custom_size`)** | Toggle `custom_size` do Subgraph não era importado pelo Workflow Studio | `custom_size` vira `ComfySwitchNode.switch`, fora de `_RECOMMENDED_WIDGET_NAMES` e sem rótulo do Subgraph | `_ui_to_api_with_promoted` propaga rótulos e marca widgets promovidos / `ComfySwitchNode` como `recommended` |
| **Qwen 2.1 Edit 2 (10 imagens + nó órfão `502`)** | Campo único `images` (`max: 10`) só vinculava `470:image`, enviava templates nos demais e falhava com nó `502` desconectado | Schema `v2` só aceitava 1 `target` e `executor.py` não podava `targets` excedentes nem `LoadImage` órfãos | `targets` ordenado no schema `v2`, auto-agrupamento semântico em `workflow_inspector.py`, e poda de `targets[len(vals):]` + `LoadImage` órfãos em `executor.py` |
