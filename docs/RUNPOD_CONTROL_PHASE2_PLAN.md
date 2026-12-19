# Plano de Implementação — Fase 2: Telemetria Viva, Progresso em Tempo Real (2A) e Live Preview Genérico (2B)

- **Status:** Planejado (Depende da Fase 1 concluída)
- **Data:** 2026-12-19
- **Escopo:** Multi-repositório (`runpod-forgehub` + `ForgeHub`)
- **Objetivo:** Eliminar o ponto cego durante `IN_PROGRESS` conectando o worker ao WebSocket `/ws` do ComfyUI para emitir progresso estruturado por nó e *step* (**Fase 2A**), adicionar telemetria de hardware (`/system_stats` e uso de disco), e generalizar o **Live Preview de vídeos e imagens** durante a execução com adaptação declarativa via Workflow Studio e botão de aborto antecipado (**Fase 2B**).

> **Alinhamento com o Backlog:** A **Fase 2B** substitui e generaliza o item antigo `[P1] RunPod Live Preview & Mid-Flight Download (MiniMaxH3 I2VA / T2I + Provider-Agnostic Base)` de [BACKLOG.md](file:///c:/Users/marco/source/ForgeHub-Companion/ForgeHub/docs/BACKLOG.md), eliminando a necessidade de editar manualmente JSONs específicos em `ForgeHub/workflows/` (que permanecem imutáveis) e tornando o recurso configurável para qualquer workflow V2 no Workflow Studio.

---

## Decisões Arquiteturais Travadas (2A + 2B)

1. **Contrato unificado `ProgressPayload` + `preview` (`provider-agnostic`):**
   - Compartilhado entre **Serverless** (`runpod.serverless.progress_update(job, payload)`) e **Pod** (`pod_server.py` em `GET /status/{job_id}` e SSE `GET /events/{job_id}`), pronto para reuso futuro com Comfy Cloud SSE (`/api/v2/jobs/{id}/events`):
     ```json
     {
       "stage": "sampling",
       "node_id": "14",
       "node_type": "KSampler",
       "step": 14,
       "total_steps": 30,
       "progress_pct": 47,
       "nodes_done": 3,
       "nodes_total": 12,
       "message": "KSampler · 14/30",
       "updated_at": 1766102400.5,
       "preview": {
         "seq": 4,
         "media_type": "video",
         "mime_type": "video/mp4",
         "b64": "...",
         "url": null
       }
     }
     ```
   - Valores válidos para `stage`: `preflight`, `uploading_media`, `loading_models`, `executing`, `sampling`, `saving`, `uploading_outputs`.
2. **Estratégia de 3 Níveis para Live Preview Genérico (Fase 2B):**
   - **Nível 1 (Nativo / Universal — Imagens):** boot do ComfyUI com `--preview-method taesd` (fallback `latent2rgb`) + leitura de frames binários (`PREVIEW_IMAGE`) no `/ws`. Funciona em qualquer workflow de imagem sem alterar o grafo.
   - **Nível 2 (Vídeo Multi-Frame):** injeção **não-destrutiva em memória** de `ModelPreviewOverrideKJ` (`ComfyUI-KJNodes`, já instalado no `Dockerfile`) no link `MODEL` do sampler alvo + modelo TAEH/TAEHV (`taeh3.safetensors`, `taeltx2_3.safetensors`, etc.), guiada por configuração declarativa no `.meta.json`.
   - **Nível 3 (Saídas Intermediárias):** captura de eventos `executed` no `/ws` (`PreviewImage`, `SaveImage`, `VHS_VideoCombine`) em workflows multi-passe antes do Upscaler/Detailer/RIFE.
3. **Throttling, Fila *Keep-Latest* e Transporte Híbrido:**
   - **Progresso textual:** intervalo mínimo de `0.75s` no Serverless (`progress_update`) e `0.25s` no SSE do Pod (imediato na troca de `stage` ou `node_id`).
   - **Preview de mídia:** fila *keep-latest* de tamanho `1` (nunca bloqueia o ComfyUI nem acumula backlog), throttle de `1.0–1.5s`, `seq` monotônico e *drain* obrigatório antes do retorno final do job.
   - **Corte híbrido de tamanho (`512 KB`):** previews `<= 512 KB` vão inline (`preview.b64`); previews `> 512 KB` sofrem offload automático via S3/R2 (Serverless, reusando `_emit_file`) ou `/files/{job_id}/preview_{seq}.{ext}` (Pod), enviando apenas `preview.url`.
4. **Fallback Resiliente:**
   - Queda do WebSocket `/ws` → fallback automático para polling em `/history/{prompt_id}`.
   - Ausência de `taeh*` ou `ModelPreviewOverrideKJ` → fallback gracioso para `--preview-method taesd` / `latent2rgb` sem falhar o job.
5. **Armazenamento Leve no ForgeHub:**
   - `progress` é mantido apenas em memória no `JobExecutor` (`_job_progress: dict[str, JobProgress]`), sem gerar escritas no SQLite (`jobs.db`).
   - Previews recebidos são gravados atomicamente (`.tmp` → rename) em `data/storage/previews/{job_id}/latest.{ext}` apenas quando `seq > last_seq`, com limpeza automática ao finalizar/cancelar o job e integração com `StorageCleanupModal`.
6. **Telemetria de Hardware sem Custo Extra:**
   - `/system_stats` e `disk_usage` entram em `health_payload()` do `runpod-forgehub` — gratuitos no `GET /health` em modo Pod e consultados apenas sob demanda em `/runpod/endpoint-capabilities` no Serverless (nunca acordando workers frios no polling da barra de status).

---

## Parte I — Fase 2A: Telemetria Viva, WebSocket `/ws` e Progresso por Nó/Step

### 1. `runpod-forgehub` (`handler.py` e `pod_server.py`)
- **`handler.py`:**
  - `system_telemetry() -> dict[str, Any]` (cache TTL de 2–3s): consulta `GET {COMFY_URL}/system_stats` (GPU `name`, `vram_total`, `vram_free`, `torch_vram_total`, `torch_vram_free`, `ram_total`, `ram_free`, versões ComfyUI/PyTorch) + `shutil.disk_usage(VOL_ROOT)` e `shutil.disk_usage("/tmp")`. Incluir `"system"` em `health_payload()` com fallback seguro durante `booting`.
  - `_make_progress_emitter(job)`: emite para `job["_pod_progress_fn"]` em modo Pod ou `runpod.serverless.progress_update(job, payload)` (throttled `>= 0.75s` e protegido por `try/except`) em modo Serverless.
  - Evoluir `_queue_and_wait(prompt, *, on_progress=None)`:
    - Conectar em `ws://127.0.0.1:{COMFY_PORT}/ws?clientId={client_id}` via `aiohttp` **antes** do `POST /prompt` para não perder eventos iniciais.
    - Processar `execution_start`, `execution_cached`, `executing` (`node` → `class_type`; `node is None` encerra e lê `/history/{prompt_id}`), `progress` (`value`, `max`, `node` → `step`, `total_steps`, `progress_pct`), `execution_error` (falha imediata).
    - Manter verificação periódica de fallback em `/history/{prompt_id}` caso o WS desconecte.
  - Emitir estágios no `handler()`: `preflight` → `uploading_media` → `executing`/`sampling` → `uploading_outputs`.
- **`pod_server.py`:**
  - Adicionar `"progress": None` e `"subscribers": set()` em `_create_job`.
  - Injetar `_pod_progress_fn` em `_build_job_payload` para atualizar `rec["progress"]` e notificar assinantes SSE (throttled `0.25s`).
  - Expor `"progress"` em `_format_status(rec)` quando não nulo.
  - Nova rota `GET /events/{job_id}` (`text/event-stream` SSE) com eventos `progress`, `status`, `done` e heartbeat `: ping\n\n` a cada `15s`.
  - Incluir `system` no `GET /health` via `worker.health_payload()`.
- **Testes (`runpod-forgehub/tests/test_progress_telemetry.py`):**
  - Simular WS do ComfyUI (`execution_start`, `executing`, `progress`, `executing(null)`), validar throttling, fallback para `/history`, SSE `GET /events/{job_id}` e `system_telemetry()`.

### 2. `ForgeHub` Backend (`forgehub_backend/`)
- **`models.py`:** novo modelo `JobProgress` (`stage`, `node_id`, `node_type`, `step`, `total_steps`, `progress_pct`, `nodes_done`, `nodes_total`, `message`, `updated_at`, `preview`); adicionar `progress: JobProgress | None = None` em `JobRecord` e `ExecutionStatus`.
- **`executor.py`:**
  - Dicionário em memória `self._job_progress: dict[str, JobProgress] = {}` (limpo em `_cleanup_job_runtime`).
  - `_extract_progress(result)`: lê `result.get("progress")` (Pod) ou `result.get("output")` quando `state == "IN_PROGRESS"` (Serverless `progress_update`, suportando `dict` e `str`).
  - Assinatura SSE opcional em background para modo Pod (`GET {pod_url}/events/{job_id}`) com fallback transparente para `/status/{job_id}`.
  - Enriquecer `get_job`, `list_jobs` e `status` com `_job_progress` sem escritas no SQLite; refinar `_job_gpu_rate` com `gpu_name` / `costPerHr`.
- **`main.py`:** propagar `system` em `GET /runpod/endpoint-health` (Pod) e garantir `progress` em `GET /jobs`, `GET /jobs/{job_id}` e `GET /status/{job_id}`.

### 3. `ForgeHub` Frontend (`forgehub-app/src/`)
- **`src/api.ts`:** interfaces `JobProgress` e `SystemTelemetry`; adicionar `progress?` em `JobRecord`/`ExecutionStatus` e `system?` em `RunpodPlatformHealth`.
- **`ActiveJobsBar.tsx` e `JobCard.tsx`:** barra determinada (`width: ${pct}%`) quando `progress_pct != null`, rótulo contextual (`KSampler · 14/30 (47%)`), diferenciação *Cold Start* vs *Na fila* e tooltip com `nodes_done / nodes_total`.
- **`EndpointSwitcher.tsx` e `AccountBalancesBar.tsx`:** pílula de VRAM no modo Pod (`VRAM 18.4/48 GB`, âmbar `>85%`, vermelho `>95%`) + tooltip com GPU/RAM/disco e autonomia estimada em horas.
- **`JobInspectorPanel.tsx`:** *stepper* de estágios ao vivo (`Fila → Mídia → Execução → Download`).
- **`src/i18n.ts`:** novas chaves nos 4 locales (`en`, `it`, `es`, `pt`).

---

## Parte II — Fase 2B: Live Preview Genérico (Vídeos & Imagens), Workflow Studio e Mid-Flight Abort

### 1. `runpod-forgehub` (`manifests/`, `handler.py`, `pod_server.py`)
- **`manifests/`:**
  - Adicionar `vae_approx/taeh3.safetensors` (~22.7 MB) em `manifests/mmh3.txt` e `vae_approx/taesd_decoder.pth` / `taesdxl_decoder.pth` em `manifests/core.txt` (mantendo `taeltx2_3.safetensors` em `manifests/ltx25.txt`).
  - Executar a skill `manifest-storage-sync` após editar os manifests.
- **`handler.py`:**
  - Em `_boot_comfy()`: iniciar ComfyUI com `--preview-method ${COMFYUI_PREVIEW_METHOD:-taesd}`.
  - **`_inject_live_preview(prompt, live_preview_cfg, object_info)`:**
    - Quando `live_preview_cfg.get("enabled")` e `mode == "video_kj"`, injeta em memória um nó `ModelPreviewOverrideKJ` entre o produtor de `MODEL` e o `target_node_id` (sampler), validando antes via `object_info` se o nó e o arquivo TAEH existem; se faltarem, faz fallback gracioso para `--preview-method taesd` / `latent2rgb`.
  - **Captura no loop WS de `_queue_and_wait`:**
    - Frames binários (`PREVIEW_IMAGE`) → JPEG/WebP redimensionado (~512px).
    - Eventos `kj_preview_override` → encoding assíncrono MP4/WebP.
    - Eventos `executed` de nós listados em `intermediate_nodes` → snapshot intermediário.
    - Emissão antecipada de `texts` quando nós de texto (`PixaromaShowText`) concluírem antes do fim do job.
  - **`_PreviewReporter`:** fila *keep-latest* de tamanho `1`, `seq` monotônico, throttle `~1.0–1.5s`, transporte híbrido (`<= 512 KB` inline `preview.b64` / `> 512 KB` S3 ou Pod `/files`), e *drain* obrigatório antes do retorno final.
- **`pod_server.py`:** suporte a entrega e limpeza de previews em `POD_FILES_DIR/{job_id}/preview_*` ao finalizar/cancelar o job.
- **Testes (`runpod-forgehub/tests/test_live_preview.py`):**
  - Cobrir eventos WS (`kj_preview_override`, binário, `executed`), fallback sem TAEH, `live_preview=false` bypass, corte `512 KB` inline vs offload e imutabilidade do grafo original em `_inject_live_preview`.

### 2. `ForgeHub` Backend (`forgehub_backend/`)
- **`models.py`:**
  - `JobLivePreview` (`seq`, `media_type`, `mime_type`, `url`, `step`, `total_steps`, `node_type`, `updated_at`).
  - `WorkflowLivePreviewConfig` (`enabled`, `mode`: `"auto" | "ws_binary" | "video_kj" | "intermediate"`, `target_node_id`, `model_input`, `taehv_model`, `intermediate_nodes`, `default_on`).
  - Adicionar `live_preview: WorkflowLivePreviewConfig | None = None` em `WorkflowMeta` (Schema v2) e `live_preview: bool | None = None` em `ExecuteRequest`.
- **`workflow_inspector.py`:**
  - Adicionar `detect_live_preview_candidates(prompt, object_info)` para identificar automaticamente samplers (`KSampler*`, `SamplerCustom*`), seus links `MODEL`, TAEH sugerido (ex.: `taeh3` para MMH3, `taeltx2_3` para LTX-2.5) e nós intermediários (`PreviewImage`, `VHS_VideoCombine`).
  - Atualizar `validate_workflow_meta()` para validar `live_preview.target_node_id` (warning + auto-fix se órfão).
- **`executor.py`:**
  - Ingerir `preview` (inline `b64` ou download via `url`) quando `seq > last_seq`, gravando atomicamente em `data/storage/previews/{job_id}/latest.{ext}`.
  - Atualizar `self._job_progress[job_id].preview` e `early_texts`; acelerar polling adaptativo (`~2s`) quando preview ativo em Serverless; limpar `storage/previews/{job_id}/` ao completar/cancelar.
- **`main.py` & `files.py`:**
  - Rota `GET /jobs/{job_id}/preview?download=1` com `Cache-Control: no-store` (e `Content-Disposition: attachment` quando `download=1`).
  - Incluir `data/storage/previews/` no cálculo e limpeza do Storage Cleanup.
  - Enviar `input.live_preview` no payload V2 ao RunPod apenas quando habilitado no workflow e no request.
- **Testes (`ForgeHub/tests/test_live_preview_phase2b.py`):**
  - Detecção no `workflow_inspector`, validação no `.meta.json`, ingestão `seq` monotônico, `GET /jobs/{id}/preview?download=1`, limpeza pós-job e Storage Cleanup.

### 3. `ForgeHub` Frontend (`forgehub-app/src/`)
- **`src/api.ts`:** interfaces `JobLivePreview`, `WorkflowLivePreviewConfig`, `LivePreviewCandidate` e helper `previewUrl(jobId, seq, download?)`.
- **`src/components/studio/WorkflowStudioView.tsx`:** seção **"Live Preview"** exibindo candidatos detectados automaticamente, seletor de modo (`auto`, `ws_binary`, `video_kj`, `intermediate`), sampler alvo + TAEH e toggle `default_on` (salvo no `.meta.json` v2 sem mutar o JSON do grafo).
- **`src/components/RecipeForm.tsx`:** toggle opcional **"Live Preview"** por geração (visível quando `meta.live_preview?.enabled`).
- **`src/components/ActiveJobsBar.tsx`:** miniatura viva clicável / botão **"Preview"** quando `job.progress?.preview` disponível.
- **`src/components/LivePreviewModal.tsx` (novo componente `provider-agnostic`):**
  - Renderização *double-buffered* (`<img>` e `<video>` sem *flicker* na troca de `seq`).
  - Barra de progresso/step no topo, exibição antecipada de `job.texts`, botão **Baixar preliminar** (`?download=1`) e botão em destaque **Abortar Geração** (acionando `onCancelJob`, com interrupção imediata via `/interrupt` no Pod).
- **`src/i18n.ts`:** novas chaves obrigatórias nos 4 locales (`en`, `it`, `es`, `pt`).

---

## Testes, Verificação e Critérios de Aceite (2A + 2B)

### Comandos de Verificação (Windows PowerShell 5.1)
- **`runpod-forgehub`:**
  ```powershell
  Set-Location "c:\Users\marco\source\ForgeHub-Companion\runpod-forgehub"
  pytest tests\test_progress_telemetry.py tests\test_live_preview.py tests\test_pod_server_cancel.py tests\test_handler_v2.py
  ```
- **`ForgeHub` Backend:**
  ```powershell
  Set-Location "c:\Users\marco\source\ForgeHub-Companion\ForgeHub"
  .\.venv\Scripts\python.exe -m pytest tests\test_runpod_control_phase2.py tests\test_live_preview_phase2b.py tests\test_runpod_control_phase1.py tests\test_serverless.py
  ```
- **`ForgeHub` Frontend (`tsc --noEmit` + `vite` + `electron`):**
  ```powershell
  Set-Location "c:\Users\marco\source\ForgeHub-Companion\ForgeHub\forgehub-app"
  npm.cmd run build
  ```

### Critérios de Aceite
- **Checklist 2A:**
  1. Em **Pod** e **Serverless**, `ActiveJobsBar` e `JobCard` exibem barra determinada e nó/step atual durante `KSampler`.
  2. Fallback silencioso para `/history/{prompt_id}` se o WS `/ws` falhar.
  3. `GET /runpod/endpoint-health` em modo Pod retorna `system` (VRAM, RAM, disco) sem acordar workers Serverless.
  4. Zero escritas de progresso intermediário no SQLite (`jobs.db`).
- **Checklist 2B:**
  5. Workflow Studio detecta samplers e permite habilitar `live_preview` no `.meta.json` v2 sem mutar o grafo oficial.
  6. Execução em Pod e Serverless exibe preview ao vivo (imagem e vídeo) no `LivePreviewModal`, permite download preliminar e aborto antecipado (com interrupção imediata na GPU via `/interrupt` no Pod).
  7. Previews temporários em `data/storage/previews/{job_id}/` são limpos ao finalizar/cancelar o job e contabilizados no Storage Cleanup.
  8. `npm.cmd run build` passa sem erros de TypeScript e todas as chaves de `i18n.ts` existem em `en`, `it`, `es` e `pt`.

---

## Próximo Passo (Transição para Fase 3)
Com a Fase 2 (2A + 2B) concluída, a **Fase 3** entregará o **RunPod Control Center** completo: visualizador de logs ao vivo (`/tmp/comfy.log` + `PREP_STATUS`), botão `POST /free` para limpar VRAM no Pod, criação/manutenção de Pods, Serverless e Global Volumes, e reuso do `LivePreviewModal` com Comfy Cloud SSE (`/api/v2/jobs/{id}/events`).
