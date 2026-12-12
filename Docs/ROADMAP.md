# Roadmap e Próximas Evoluções — Workflow Studio & Comfy Cloud

## 1. Estado Entregue (`v1` + `v2`)
- [x] Cliente Comfy Cloud v1 (`user`, `userdata`, `object_info` com cache) e v2 (`assets`, `jobs`).
- [x] Conversor `ui_to_api` com suporte a Subgraphs aninhados, `Reroute`, `COMFY_DYNAMICCOMBO_V3` e síntese seletiva de `Primitive*`.
- [x] Workflow Studio completo (fontes `Custom`, `Clone RunPod`, `Comfy.org`, `Import JSON`; editor Visual/JSON; preview ao vivo; drag-and-drop; modificadores `wildcard_prefix`, `splits`, `parent`, `cast`, `prepend`, `bypass_groups`).
- [x] Motor de validação (`POST /workflows/validate`) + auto-fix no Studio + confirmação pré-salvamento.
- [x] Suporte automático a `Seed (-1 = random)` e `Prompt Assist` para prompts com `target: "node:..."`.
- [x] Execução, upload de mídia (`core/ASSET`), polling e download autenticado de saídas no Comfy.org.
- [x] **Schema `v2` (`key` / `role` / `target` / `widget`) & Desacoplamento (`P1 v2`):** separação entre ID único (`key`), papel semântico (`role` em `param_roles.py` / `paramRoles.ts`), controle visual (`widget`) e endereço de grafo (`target` somente leitura no Studio com seletor de vínculo); migração automática v1→v2 para workflows custom; suporte a `patch_mode: "media_only"` no ForgeHub e em `runpod-minimax-h3` (branch `workflow-v2`).
- [x] **Suporte a `extra_data` / Partner Nodes (`P1`):** envio opcional de `api_key_comfy_org` em `ComfyCloudClient.submit_job` com opt-in global em Settings (`comfy_cloud_send_partner_key`), override tri-state por workflow (`send_comfy_org_key`), injeção exclusiva em memória e detecção de `api_node` no inspector/validador.
- [x] **Patch de mídia direcionado por `target` (`P1`):** envio estruturado por `media_slots`/`audio`, `media_bindings` em `_upload_and_patch_comfy_cloud_media` respeitando `node:<id>:<widget>` (incluindo subgraphs com `rsplit(":", 1)`), chaves únicas para múltiplos loaders e fallback sequencial apenas para `target == "job"`.

---

## 2. Limitações Conhecidas da `v1`
1. **Nós pagos / Partner Nodes no Comfy Cloud (`api_key_comfy_org`):**
   - `ComfyCloudClient.submit_job` ainda não envia `extra_data.api_key_comfy_org` no corpo de `POST /api/v2/jobs`. Workflows que utilizam nós de parceiros (ex.: Gemini, OpenAI, Seedream dentro do Comfy Cloud) podem exigir esse campo segundo a `openapi-v2.yaml`.
2. **Múltiplos loaders de mídia (`LoadImage` / `LoadVideo` / `LoadAudio`):**
   - `_upload_and_patch_comfy_cloud_media` faz match sequencial nos nós `LoadImage` encontrados no grafo; se o workflow tiver 2 nós `LoadImage` e apenas o segundo for exposto no `.meta.json`, o match posicional pode preencher o nó errado.
3. **Nó `COMFY_DYNAMICSLOT_V3` / `COMFY_AUTOGROW_V3` com inputs variáveis:**
   - Inputs dinâmicos de lista (como entradas múltiplas em nós V3 autogrow) ainda não possuem controle visual dedicado no `.meta.json`.
4. **Progresso em tempo real (SSE):**
   - O monitoramento no Comfy Cloud usa polling (`GET /api/v2/jobs/{id}`), sem consumir ainda o stream SSE `GET /api/v2/jobs/{id}/events` para barra de progresso por nó/step.

---

## 3. Backlog Sugerido para Próximos Prompts

| Prioridade | Evolução | Escopo técnico resumido |
|---|---|---|
| ~~**P1 (v2)**~~ *(Entregue)* | ~~**Refatoração `key` / `target` / `role` & Desacoplamento**~~ | Entregue em `feat/workflow-studio` (ForgeHub) e `workflow-v2` (`runpod-minimax-h3`). Ver [Seção 4](#4-refatoração-estrutural-v2-entregue-separação-de-key-target-role-e-desacoplamento-de-workflows-customizados). |
| ~~**P1**~~ *(Entregue)* | ~~**Suporte a `extra_data` / Partner Nodes**~~ | Permitir envio opcional de `api_key_comfy_org` em `ComfyCloudClient.submit_job` (e toggle/configuração em Settings e no Studio). Ver [Seção 6](#6-suporte-a-extra_data--partner-nodes-no-comfy-cloud-api_key_comfy_org-entregue). |
| ~~**P1**~~ *(Entregue)* | ~~**Patch de mídia direcionado por `target`**~~ | Em `_upload_and_patch_comfy_cloud_media`, respeitar `target: "node:<id>:<widget>"` quando definido no `.meta.json`, mantendo fallback sequencial apenas quando `target == "job"`. Ver [Seção 7](#7-patch-de-mídia-direcionado-por-target-no-comfy-cloud-loadimage--loadvideo--loadaudio-entregue). |
| **P1 (RunPod)** | **Live Preview & Download em Execução Remota (`MiniMaxH3 I2VA` / `T2I`)** | Streaming de previews intermediários no mesmo job (sem jobs simultâneos) via `ModelPreviewOverrideKJ` + `taeh3.safetensors` + WS ComfyUI → `progress_update` (Serverless) / `_pod_progress_fn` (Pod), cache efêmero `storage/previews/{job_id}/`, rota `GET /jobs/{id}/preview?download=1` e `LivePreviewModal` agnóstico a provider. Ver [Seção 5](#5-live-preview--download-em-execução-remota-runpod--base-agnóstica-a-provider). |
| **P2** | **Diff visual no `Sync` com Comfy.org** | Mostrar lado a lado parâmetros preservados, opções atualizadas, novos parâmetros recomendados (com checkbox para adicionar em 1 clique) e órfãos removidos. |
| **P2** | **Progresso ao vivo via SSE (`events`)** | Consumir `GET /api/v2/jobs/{id}/events` no monitor para exibir % de progresso e nó atual no Comfy Cloud, reutilizando o contrato `JobLivePreview` e a UI definidos na [Seção 5](#5-live-preview--download-em-execução-remota-runpod--base-agnóstica-a-provider). |
| **P3** | **Exportar / Importar pacote (`.zip`)** | Exportar `<workflow>.json` + `<workflow>.meta.json` + wildcards referenciados em um único pacote compartilhável. |
| **P3** | **Templates iniciais no Studio** | Botão *"Novo a partir de modelo"* para começar workflows do zero (T2I, I2I, T2V) já com seções e chaves padrão configuradas. |
| **P3** | **Notas de workflows (`Note` / `MarkdownNote`)** | Extrair `widgets_values[0]` de nós `Note` e `MarkdownNote` do JSON UI durante a importação/inspeção (hoje ignorados em `_SKIP_UI_NODE_TYPES`), salvar em `.meta.json` (ex.: `notes`) e exibir na UI de submissão de trabalhos. |

---

## 4. Refatoração Estrutural (v2 — Entregue): Separação de `key`, `target`, `role` e Desacoplamento de Workflows Customizados

### 4.1 Diagnóstico do Problema Atual (`v1`)
Na arquitetura herdada dos workflows RunPod legados, o campo `key` acabou acumulando **quatro responsabilidades conflitantes**:
1. **ID de estado do formulário/histórico:** `App.tsx`, `RecipeForm.tsx` e `_split_parameters` (`main.py`) indexam valores em um dicionário plano `values[key]` e `targets[key]`. Por isso `key` **não pode se repetir** no mesmo `.meta.json` — mesmo quando dois nós diferentes têm o mesmo papel (ex.: dois samplers ou um `KSampler` + `TextGenerateV2` ambos precisando de `seed = -1` aleatório).
2. **Fallback legado de endereço no grafo:** quando `target == "node"`, `_split_parameters` e `_apply_parameters` dependem de `key` conter `:` (ex.: `"58:15:noise_seed"`). Ao renomear `key` sem promover `target`, o parâmetro quebra silenciosamente.
3. **Gatilho de renderização visual:** `RecipeForm.tsx` ainda possui atalhos acoplados a nomes específicos de `key` (ex.: `key === "prompt"`, `key === "enhance"`, `key === "image_size"`, `key === "seed"` para agrupamento).
4. **Gatilho de comportamento em runtime:** `_submit_single_job` (`main.py`) usa `key` para decidir randomização de seed, `Prompt Assist`, `bypass_groups` (`enable_<grupo>`) e upload de mídia.

Além disso, no **Workflow Studio**, o campo `target` hoje é uma caixa de texto livre na gaveta *Avançado*. Uma edição acidental em `target` (ex.: apagar `node:` ou errar o `node_id`) quebra a execução sem necessidade, pois o usuário não deveria precisar digitar endereços de nós manualmente.

---

### 4.2 Modelo Proposto para a `v2` do `.meta.json`

Como os workflows gerados pelo Workflow Studio (`comfy-cloud/` e `custom_workflows/runpod/`) operam de forma apartada dos workflows oficiais legados (`ForgeHub/workflows/`), é possível evoluir o contrato de forma limpa mantendo retrocompatibilidade total com os legados (`schema_version: 2` opcional ou presença de `role`/`id`):

| Campo | Papel único | Editável no Studio? | Pode repetir entre cards? |
|---|---|---|---|
| **`id`** *(ou `key` mantida apenas como ID técnico)* | Identificador único do campo no estado da UI (`values[id]`), rascunhos e histórico de jobs. Não carrega regra visual nem de grafo. | Opcional (gerado automaticamente, ex.: `459_458_seed`, ou slug amigável). | **Não** (identidade única do campo). |
| **`role`** *(novo campo semântico)* | Define o **comportamento negocial/runtime**: `none`, `primary_prompt`, `prompt_modifier`, `random_seed`, `enhancer_toggle`, `bypass_toggle`, `media_image`, `media_video`, `media_audio`, `resolution_split`. | Sim (dropdown explícito no Studio). | **Sim** (ex.: múltiplos nós com `role: "random_seed"` ou `prompt_modifier` sem colidir `id`). |
| **`target`** *(endereço físico no grafo)* | Aponta exclusivamente para o grafo (`node:<id>:<widget>`, `splits`, `bypass_group:<nome>`). | **Somente leitura** para widgets vinculados a nós (alterável apenas escolhendo outro nó/widget na árvore ou via preset). | Sim (se necessário). |
| **`widget`** *(apresentação visual)* | Define apenas o controle de UI (`textarea`, `wildcard_textarea`, `aspect_ratio`, `searchable_select`, `toggle`, `chips`). | Sim (dropdown `Controle Visual`). | Sim. |

**Benefícios diretos:**
- Ter dois nós com `role: "random_seed"` (ex.: `id: "ksampler_seed"` e `id: "enhancer_seed"`) sem colisão e sem depender do nome da chave.
- Eliminar a ambiguidade de `key` como "endereço vs modificador".
- Impedir que o usuário quebre `target` por erro de digitação (`target` somente leitura).

---

### 4.3 Impacto e Adaptação no Projeto Irmão (`runpod-minimax-h3`)

Na análise de `c:\Users\marco\source\ForgeHub-Companion\runpod-minimax-h3\handler.py` (linhas 949–956):
- Mesmo quando o ForgeHub envia o grafo completo via `payload["prompt_graph"]` (`executor.py`), o `handler.py` sempre executa `_patch(inputs["prompt_graph"], inputs)` antes de `_apply_node_params(prompt, inputs.get("params"))`.
- O `_patch()` do `runpod-minimax-h3` contém heurísticas legadas baseadas em nomes fixos de `job_input` (presets `config`, needles de `unet`/`lora`, `prompt`, `vl_preset`, etc.) pensadas para os workflows oficiais.
- **Adaptação recomendada para a v2:**
  1. Para **workflows oficiais legados** (`ForgeHub/workflows/`): manter o fluxo atual inalterado (`_patch` + `_apply_node_params`), garantindo zero regressão no RunPod Serverless/Pod.
  2. Para **workflows customizados v2** (`is_custom: true` e/ou `schema_version >= 2` no RunPod): introduzir no payload uma flag explícita (ex.: `patch_mode: "media_only"` ou `raw_graph: true`), fazendo o `handler.py` realizar apenas o upload/injeção de mídia (respeitando `target` quando informado) e aplicar `node_params`, sem rodar heurísticas legadas em cima do grafo já montado pelo ForgeHub.
  3. Isso unifica o modelo mental de execução entre **Comfy Cloud (`comfy.org`)** e **RunPod Custom**.

---

### 4.4 Arquivos Impactados na Futura Refatoração

- **ForgeHub Backend:** `forgehub_backend/models.py` (`WorkflowParam` / `schema_version`), `forgehub_backend/workflow_inspector.py` (geração/validação de `role` e `target`), `forgehub_backend/main.py` (`_split_parameters`, `_submit_single_job` guiado por `role`), `forgehub_backend/executor.py` (envio de `patch_mode` para RunPod custom).
- **ForgeHub Frontend:** `forgehub-app/src/api.ts`, `forgehub-app/src/components/RecipeForm.tsx` (renderização guiada por `widget` + `role` com fallback legado), `forgehub-app/src/components/studio/WorkflowStudioView.tsx` (`target` somente leitura, seletor de `role`, remoção da sobrecarga de `KeyCombobox`), `forgehub-app/src/App.tsx`.
- **RunPod Worker (`runpod-minimax-h3`):** `handler.py` (suporte a `patch_mode: "media_only"` no bloco `prompt_graph`).

---

## 5. Live Preview & Download em Execução Remota (RunPod + Base Agnóstica a Provider)

### 5.1 Viabilidade Técnica & Decisão Arquitetural
- **Objetivo:** permitir que o usuário visualize e baixe um preview do vídeo ou imagem sendo gerados nos workflows `MiniMaxH3-Turbo-I2VA.json` e `MiniMaxH3-Image-Txt2Img.json` **enquanto o job ainda está em execução remota** no RunPod (Serverless ou Pod), inclusive para poder cancelar antecipadamente gerações indesejadas.
- **Não há necessidade de jobs simultâneos (e tentar usar um 2º job seria inviável):**
  - No RunPod Serverless, `/run` não roteia um 2º job ao worker que executa o 1º, trava em `IN_QUEUE` com `Max workers = 1` e causaria disputa/OOM de GPU.
  - Em vez disso, o **próprio job em execução** captura os previews intermediários e os publica pelo canal nativo de progresso (`runpod.serverless.progress_update` no Serverless e `_pod_progress_fn` no `pod_server.py`), lidos pelo polling já existente de `GET /status/{job_id}` enquanto `status == "IN_PROGRESS"`.
- **Motor de preview no ComfyUI (`ModelPreviewOverrideKJ` + `taeh3.safetensors`):**
  - O preview nativo de `TAEHV` do ComfyUI decodifica apenas o frame 0 (que no `I2VA` é condicionado na imagem de entrada, parecendo estático).
  - O custom node **`ModelPreviewOverrideKJ`** (`ComfyUI-KJNodes`, já presente no `Dockerfile` do `runpod-minimax-h3`) tem suporte nativo a `MiniMaxH3`, desempacota latentes 5D de vídeo+áudio, usa `taeh3.safetensors` (`models/vae_approx/`) e codifica MP4/WebP (vídeo) ou JPEG (imagem) em thread CPU assíncrona (`libx264 ultrafast`, ~0,1s/step), publicando no WebSocket local do ComfyUI (`kj_preview_override`).
- **Infraestrutura agnóstica a provider:**
  - O contrato `JobLivePreview`, o cache efêmero `storage/previews/{job_id}/`, a rota `GET /jobs/{job_id}/preview` e a UI (`ActiveJobsBar.tsx` + `LivePreviewModal.tsx`) nascem desacoplados de RunPod para serem reutilizados pelo item **P2 (Comfy Cloud SSE `/api/v2/jobs/{id}/events`)**.

---

### 5.2 Escopo Técnico por Camada / Repositório

1. **`runpod-minimax-h3` (Worker Serverless & Pod):**
   - `models-manifest.txt`: adicionar `vae_approx/taeh3.safetensors` (`madebyollin/taehv`, ~22,7 MB).
   - `handler.py`:
     - Em `_boot_comfy()`, adicionar `--preview-method taesd` como fallback para grafos sem `ModelPreviewOverrideKJ`.
     - Extrair `_configure_live_preview(prompt, inputs)` para rodar **tanto** no caminho legado (`_patch`) **quanto** no caminho `v2` (`_patch_media_only`): remover `ModelPreviewOverrideKJ` e religar `model` se `live_preview is False` ou se ausente em `/object_info`; rebaixar `tiny_vae` para `"none"` (`Latent2RGB`) se `taeh3.safetensors` não existir no volume; aplicar overrides opcionais (`preview_max_res`, `preview_frames`, `preview_audio`).
     - Em `_queue_and_wait()`, substituir o polling puro em `/history` por WebSocket `aiohttp` (`ws://127.0.0.1:8188/ws?clientId=...`) filtrado por `prompt_id` (`executing`, `progress`, `executed` para textos QwenVL antecipados, `kj_preview_override`, e eventos binários `1`/`4` como fallback), mantendo `/history/{prompt_id}` como rede de segurança.
     - Implementar `_ProgressReporter` serializado no loop `asyncio` (fila *keep-latest* de tamanho 1, `seq` monotônico, throttle ~1s e **drain obrigatório antes do `return` final** para evitar race condition com `COMPLETED`).
     - Transporte híbrido: `<= 512 KB` inline em `preview.b64`; `> 512 KB` offload via S3 presigned (`_s3_client`) ou Pod (`/files/{job_id}/...`), com downgrade para thumbnail JPEG inline caso não haja S3/Pod URL.
   - `pod_server.py`: injetar `_pod_progress_fn` em `_build_job_payload`, armazenar `rec["progress"]` e retorná-lo em `_format_status` durante `IN_PROGRESS` (com limpeza em `POD_FILES_DIR`).
   - Build Docker: gerar nova imagem para embarcar revisão atual de `ComfyUI-KJNodes` + alterações do worker.

2. **`ForgeHub/workflows/` (Workflows Oficiais & Metadados):**
   - `MiniMaxH3-Turbo-I2VA.json`: inserir `ModelPreviewOverrideKJ` (ex.: `"105:262"`) entre `105:193` (`MiniMaxH3SigmaShift`) e `105:16` (`BasicGuider`), mantendo `105:9` (`BasicScheduler`) conectado direto a `105:193` para preservar o rewiring de `sigma_off` no `handler.py` (`max_resolution: 512`, `preview_frames: 16`, `preview_fps: 12`, `tiny_vae: "taeh3.safetensors"`).
   - `MiniMaxH3-Image-Txt2Img.json`: inserir `ModelPreviewOverrideKJ` (ex.: `"23:32"`) entre `23:30` (`BlockSparseAttention`) e `23:7` (`KSampler`) (`max_resolution: 512`, `preview_frames: 1`, `tiny_vae: "taeh3.safetensors"`).
   - `.meta.json` de ambos: adicionar `supports_live_preview: true`, parâmetro `live_preview` (`bool`, `default: true`, `target: "job"`, `widget: "toggle"`) e, no `I2VA`, `preview_audio` (`bool`, `default: false`, `parent: "live_preview"`). Compatível com `validate_workflow_meta` e com migração automática para `schema_version: 2` (`role: "none"`) ao clonar no Studio.

3. **`ForgeHub` Backend (`forgehub_backend/`):**
   - `models.py`: adicionar `JobLivePreview` (`seq`, `stage`, `node_title`, `step`, `total_steps`, `eta_s`, `mime`, `filename`, `w`, `h`, `fps`, `has_audio`, `preview_url`, `download_url`, `updated_at`), `live_preview: JobLivePreview | None = None` em `JobRecord` e `ExecutionStatus`, e `supports_live_preview: bool = False` em `WorkflowMeta`.
   - `executor.py`: ingerir `output._type == "live_preview"` em `_poll_once` (`IN_PROGRESS` com `seq > last_seq`), gravar atomicamente em `SETTINGS.storage_dir / "previews" / job_id / latest.{ext}`, atualizar `texts` parciais no `JobStore`, limpar a pasta no `_cleanup_job_runtime` e adotar polling adaptativo (~`2s` com preview ativo, voltando a `SETTINGS.runpod_poll_interval`).
   - `main.py` & `files.py`: anexar `live_preview` em `/jobs`, `/jobs/{job_id}` e `/execute/{prompt_id}/status`; expor `GET /jobs/{job_id}/preview` (com `?download=1` e `Cache-Control: no-store`) e opcionalmente `POST /jobs/{job_id}/preview/save`; incluir `storage/previews` em `cleanup_stale_temps()`, `get_storage_cleanup_summary()` e `cleanup_storage_files()` (mantendo previews fora de `outputs/` para não poluir a Media Library).

4. **`ForgeHub` Frontend (`forgehub-app/`):**
   - `api.ts`: tipar `JobLivePreview`, `supports_live_preview` em `Workflow`, `live_preview` em `JobRecord` e helpers de URL/download.
   - `ActiveJobsBar.tsx`: exibir estágio legível, progresso real (`step / total_steps` + ETA), miniatura ao vivo clicável e botões **Visualizar** / **Baixar preview** na linha do job ativo.
   - `LivePreviewModal.tsx` + `App.tsx`: renderização contínua de `<video autoPlay loop muted controls playsInline>` (MP4/WebP) ou `<img>` com double-buffer sem flicker, exibição antecipada de `job.texts`, ações de **Baixar preview**, **Cancelar job** e transição para o `OutputLightbox` ao concluir.
   - `i18n.ts`: traduzir estágios e ações nos 4 idiomas (`en`, `it`, `es`, `pt`).

---

### 5.3 Plano de Execução Sugerido

| Fase | Escopo | Critério de conclusão / verificação |
|---|---|---|
| **Fase A** | Worker `runpod-minimax-h3` (`models-manifest.txt`, `handler.py`, `pod_server.py`, build Docker) | Testes unitários de WS (`kj_preview_override`, `executing`, `executed`, binários), fallback sem `taeh3`, bypass com `live_preview=false`, `_patch_media_only` + preview e `pod_server.py` `/status/{id}`. |
| **Fase B** | Workflows oficiais `MiniMaxH3-Turbo-I2VA` e `MiniMaxH3-Image-Txt2Img` + `.meta.json` | `validate_workflow_meta` sem erros/avisos e execução validada no Pod/Serverless (incluindo clones v2 no Studio). |
| **Fase C** | Backend `forgehub_backend` (`models.py`, `executor.py`, `main.py`, `files.py`) | `pytest` cobrindo ingestão de `live_preview`, `GET /jobs/{id}/preview?download=1`, limpeza no término/cancelamento e storage cleanup. |
| **Fase D** | Frontend `forgehub-app` (`api.ts`, `ActiveJobsBar.tsx`, `LivePreviewModal.tsx`, `App.tsx`, `i18n.ts`) | `npm.cmd run build` (`tsc --noEmit`) limpo + teste E2E real no RunPod (T2I + I2VA) com preview ao vivo, download mid-flight e cancelamento antecipado. |
| **Fase E** *(Opcional)* | Extensão pós-entrega | Reutilizar `JobLivePreview` no **P2 (Comfy Cloud SSE)** e avaliar preview pós-`VAEDecode` (pré-Upscale/RIFE) no `MiniMaxH3-Turbo-I2VA`. |

---

## 6. Suporte a `extra_data` / Partner Nodes no Comfy Cloud (`api_key_comfy_org`) *(Entregue)*

### 6.1 Diagnóstico & Decisão Arquitetural
- **Estado atual:** `ComfyCloudClient.submit_job()` (`forgehub_backend/comfy_cloud_client.py`) envia apenas `{"workflow": prompt_graph}` no corpo de `POST /api/v2/jobs`, sem incluir `extra_data.api_key_comfy_org`.
- **Necessidade:** workflows que utilizam Partner Nodes pagos no Comfy Cloud (ex.: Gemini, OpenAI, Seedream, Kling) exigem `extra_data.api_key_comfy_org` autenticado com a chave da conta `platform.comfy.org`.
- **Decisão de segurança / opt-in em dois níveis:**
  1. **Global em Settings:** `comfy_cloud_send_partner_key: bool = False` por padrão, evitando consumo acidental de créditos pagos ou envio indevido da chave para deployments customizados/self-hosted.
  2. **Override opcional por workflow (`.meta.json`):** `send_comfy_org_key: bool | None = None` (`None` = herda Settings; `True` = sempre enviar neste workflow; `False` = nunca enviar neste workflow).
- **Regra de segurança obrigatória:** `api_key_comfy_org` deve ser injetada **somente em memória** dentro de `executor.py` no momento da chamada `cc_client.submit_job(...)` — **nunca** persistir o segredo em `JobRecord`, `BatchRecord.request`, `job_meta` ou logs.
- **Proteção contra host customizado:** exibir aviso visual na UI quando `comfy_cloud_url` (no workflow) ou `comfy_cloud_base_url` (em Settings) apontar para um host diferente de `https://cloud.comfy.org`.

---

### 6.2 Escopo Técnico por Camada / Arquivo

1. **Backend (`forgehub_backend/`):**
   - `config.py`: adicionar `"comfy_cloud_send_partner_key"` em `_SETTINGS_KEYS`; ler `COMFY_CLOUD_SEND_PARTNER_KEY` (default `False`) em `Settings.__init__`; tratar o booleano em `apply_overrides` e `save_overrides`.
   - `models.py`: adicionar `send_comfy_org_key: bool | None = None` em `WorkflowMeta`.
   - `comfy_cloud_client.py`: estender `submit_job(self, prompt_graph, idempotency_key=None, extra_data=None)` para incluir `"extra_data": extra_data` no payload JSON apenas quando `extra_data` for um `dict` não vazio.
   - `main.py`: expor `comfy_cloud_send_partner_key` em `GET /settings` e `PUT /settings`; em `_submit_single_job`, calcular `send_partner_key = meta.send_comfy_org_key if meta.send_comfy_org_key is not None else SETTINGS.comfy_cloud_send_partner_key` e repassar a flag booleana dedicada (`send_partner_key=send_partner_key`) para `backend.queue(...)`.
   - `executor.py`: aceitar `send_partner_key: bool = False` em `queue(...)`; quando `provider == "comfy_cloud"` e `send_partner_key` for `True`, montar `extra_data = {"api_key_comfy_org": cc_client.api_key}` e passar para `cc_client.submit_job(patched, idempotency_key=..., extra_data=extra_data)`, sem gravar qualquer segredo em `_job_meta` ou `JobRecord`.
   - `workflow_inspector.py`: durante `inspect_workflow` / `validate_workflow_meta` com `object_info` disponível, detectar nós com `"api_node": True` (padrão ComfyUI V3/Cloud para Partner Nodes) e emitir aviso `info` (`partner_node_detected`) sugerindo habilitar `send_comfy_org_key` (com auto-fix opcional no Studio).

2. **Frontend (`forgehub-app/src/`):**
   - `api.ts`: adicionar `send_comfy_org_key?: boolean | null` em `Workflow` e `comfy_cloud_send_partner_key?: boolean` em `ForgeHubSettings` e `updateSettings`.
   - `components/SettingsDialog.tsx`: na seção `comfy_cloud`, adicionar toggle *"Enviar chave para Partner Nodes (`api_key_comfy_org`)"* com nota sobre consumo de créditos e aviso caso `comfy_cloud_base_url` não seja o domínio oficial.
   - `components/studio/WorkflowStudioView.tsx`: no bloco `draftMeta.provider === "comfy_cloud"`, adicionar controle tri-state (*Herdar de Settings* / *Ativado* / *Desativado*) para `send_comfy_org_key`.
   - `i18n.ts`: adicionar as chaves de tradução nos 4 idiomas (`en`, `it`, `es`, `pt`).

---

### 6.3 Plano de Execução & Verificação

| Fase | Escopo | Critério de conclusão / verificação |
|---|---|---|
| **Fase A** | Backend (`config.py`, `models.py`, `comfy_cloud_client.py`, `main.py`, `executor.py`) | `pytest` validando envio/omissão de `extra_data.api_key_comfy_org`, precedência `meta.send_comfy_org_key > SETTINGS.comfy_cloud_send_partner_key` e ausência da chave em `JobRecord`, `BatchRecord` e logs. |
| **Fase B** | Inspector & Validador (`workflow_inspector.py`) | Testes unitários detectando nós com `"api_node": True` em `object_info` e emitindo `partner_node_detected` com auto-fix opcional. |
| **Fase C** | Frontend (`api.ts`, `SettingsDialog.tsx`, `WorkflowStudioView.tsx`, `i18n.ts`) | `npm.cmd run build` (`tsc --noEmit`) limpo + validação visual dos toggles em Settings e no Studio (incluindo aviso de host customizado). |

---

## 7. Patch de Mídia Direcionado por `target` no Comfy Cloud (`LoadImage` / `LoadVideo` / `LoadAudio`) *(Entregue)*

### 7.1 Diagnóstico & Armadilhas Encontradas no Fluxo Atual
- **Estado atual:** `_upload_and_patch_comfy_cloud_media()` (`forgehub_backend/executor.py`, linhas 151–203) ignora `target: "node:<id>:<widget>"`:
  - `images`: faz match sequencial em todos os nós com `"LoadImage" in class_type`, corrompendo o preenchimento quando há 2+ loaders e apenas o 2º está exposto ou quando o 1º slot está vazio.
  - `video` e `audio`: sobrescrevem **todos** os nós `LoadVideo` / `LoadAudio` encontrados no grafo com o mesmo asset.
- **Armadilhas adicionais identificadas na auditoria do código:**
  1. **Colisão de `key` para múltiplos loaders:** `workflow_inspector.py` (linhas 851–859) e `WorkflowStudioView.tsx` (linhas 693–697) forçam `key = "images"` / `"video"` para *todos* os nós de mídia, causando `duplicate_key` quando há 2+ loaders no mesmo workflow.
  2. **Slots vazios deslocando índices:** `App.tsx` (linhas 1992–1994) achata todos os `imageSlots[p.key]` em uma única lista plana `images[]`. Se houver 2 parâmetros `media_image` (`node:10:image` e `node:25:image`) e apenas o 2º for preenchido, um `zip(targets, images)` enviaria a imagem para o nó `10` (errado).
  3. **Gap de `audio` com `target: "node:..."`:** `RecipeForm.tsx` grava `audio` em `values[p.key]` (`request.parameters[p.key]`), e `ExecuteRequest` (`models.py`) não possui campo `audio` nem tratamento em `_submit_single_job`. Quando `target` é `node:<id>:audio`, o valor cru cai em `node_params` e não passa por `/api/v2/assets` (que exige `{"__type": "core/ASSET", "info": ...}`).
  4. **IDs de Subgraph com `:`:** em subgraphs (`"129:97:image"`), o parse de `<node_id>:<widget>` **deve** usar `rsplit(":", 1)` (nunca `split(":", 1)`).

---

### 7.2 Contrato Proposto & Compatibilidade
- **Alinhamento com `param_roles.py` e `runpod-minimax-h3`:** extrair helper compartilhado em `param_roles.py` para coletar metadados de mídia por `role` (`ROLE_MEDIA_IMAGE`, `ROLE_MEDIA_VIDEO`, `ROLE_MEDIA_AUDIO`).
- **Mapeamento explícito por alvo (`media_bindings`):**
  - No `ExecuteRequest` (`models.py`) e `App.tsx`, manter os campos legados `images: list[str]` e `video: str | None` (100% retrocompatíveis com RunPod legado/Public Endpoints) e adicionar `audio: str | None = None` e `media_slots: dict[str, list[str]] = Field(default_factory=dict)` mapeando `param.key -> [valor(es)]`.
  - Em `_submit_single_job` (`main.py`), quando `provider == "comfy_cloud"`, construir `payload["media_bindings"]` como lista ordenada de `{"kind": "images" | "video" | "audio", "target": "<node_id>:<widget>" | None, "value": <item>}`, respeitando o `target` de cada parâmetro (mesmo com slots anteriores vazios) e **removendo** o valor cru de `node_params` antes de `_apply_parameters` para não sobrescrever o grafo com caminho local ou data-URI.
- **Lógica em `_upload_and_patch_comfy_cloud_media` (`executor.py`):**
  1. Processar primeiro todos os itens com `target` explícito (`<node_id>:<widget>`): fazer `upload_asset`, gerar `core/ASSET`, separar `nid, widget = target.rsplit(":", 1)`, aplicar em `patched[nid]["inputs"][widget] = ref` e registrar `nid` em `patched_node_ids`.
  2. Para itens sem `target` (ou com `target == "job"` / payload legado sem `media_bindings`): manter fallback sequencial (`LoadImage` / `LoadVideo` / `LoadAudio`), **pulando** nós já presentes em `patched_node_ids` para não sobrescrever alvos explícitos.
  3. Deduplicação no mesmo job: reutilizar o `core/ASSET` já enviado caso o mesmo arquivo/valor seja referenciado mais de uma vez na mesma submissão.

---

### 7.3 Escopo Técnico por Camada / Arquivo

1. **Backend (`forgehub_backend/`):**
   - `param_roles.py`: extrair helper compartilhado (`collect_media_params` / `extract_media_targets`) reutilizado por `runpod_media_only_plan` e pelo fluxo Comfy Cloud.
   - `models.py`: adicionar `audio: str | None = None` e `media_slots: dict[str, list[str]] = Field(default_factory=dict)` em `ExecuteRequest`.
   - `main.py`: em `_split_parameters`, `_submit_single_job`, `_make_batch_submitter` e `/execute`, suportar `audio` e `media_slots`, montar `media_bindings` guiado por `role` + `target`, impedir que valores crus de `ROLE_MEDIA_*` entrem em `node_params` no Comfy Cloud e persistir corretamente em `inputs_record` e `BatchRecord.request`.
   - `executor.py`: refatorar `_upload_and_patch_comfy_cloud_media` para honrar `media_bindings` (`rsplit(":", 1)`), preservar fallback sequencial apenas quando `target == "job"`, evitar sobrescrita de nós já preenchidos e cachear uploads idênticos no mesmo job.
   - `workflow_inspector.py`:
     - Em `inspect_workflow` (linhas 851–859): atribuir `key = "images"` / `"video"` / `"audio"` apenas ao 1º loader de cada tipo; para os seguintes, gerar chaves únicas (`images_2`, `video_2`, `audio_2` ou slug do `node_id`) mantendo `target: "node:<id>:<widget>"` e o `role` correspondente.
     - Em `validate_workflow_meta`: quando `provider == "comfy_cloud"` e um parâmetro de mídia tiver `target == "job"` em um grafo com 2+ loaders do mesmo tipo, emitir `warning` (`ambiguous_media_target`) sugerindo vincular a `node:<id>:<widget>`.

2. **Frontend (`forgehub-app/src/`):**
   - `components/studio/WorkflowStudioView.tsx`: ao adicionar um widget de mídia (`images` / `video` / `audio`) pela árvore de nós (linhas 693–697), não sobrescrever `key` com `"images"` se já existir outra `key` igual na lista de parâmetros (gerar chave única automaticamente).
   - `api.ts` & `App.tsx`: enviar `media_slots` (mapeando `p.key -> imageSlots[p.key]`) e `audio` em `executeWorkflow(...)`, mantendo `images` e `video` para retrocompatibilidade.

---

### 7.4 Plano de Execução & Verificação

| Fase | Escopo | Critério de conclusão / verificação |
|---|---|---|
| **Fase A** | Core de roteamento & upload (`param_roles.py`, `models.py`, `main.py`, `executor.py`) | `pytest` cobrindo: 2 `LoadImage` com apenas o 2º exposto, 2 `LoadImage` com o 1º slot vazio e o 2º preenchido, subgraph `129:97:image`, `LoadVideo` (`file`) vs `VHS_LoadVideo` (`video`), `LoadAudio` com `target: "node:..."` e fallback `target == "job"`. |
| **Fase B** | Múltiplos loaders no Studio & Inspector (`workflow_inspector.py`, `WorkflowStudioView.tsx`) | `pytest` validando ausência de `duplicate_key` com 2+ loaders e emissão de `ambiguous_media_target` no validador. |
| **Fase C** | Integração Frontend (`api.ts`, `App.tsx`) | `npm.cmd run build` (`tsc --noEmit`) limpo e envio correto de `media_slots` + `audio` preservando compatibilidade com RunPod legado. |
