# Plano de Implementação — Fase 3: Power Features e RunPod Control Center

- **Status:** Planejado (Depende das Fases 1 e 2 concluídas)
- **Data:** 2026-12-19
- **Escopo:** Multi-repositório (`runpod-forgehub` + `ForgeHub`)
- **Objetivo:** Entregar gestão ponta a ponta de infraestrutura, diagnóstico e manutenção dentro do ForgeHub por meio de uma nova aba **RunPod Control Center**, cobrindo:
  - **(3A)** Manutenção de GPU/VRAM (`POST /free`), console de logs ao vivo (`/tmp/comfy.log` + `PREP_STATUS`) e preflight proativo na UI;
  - **(3B)** Provisionamento e manutenção de Pods, Endpoints Serverless, Network/Global Volumes e fluxo guiado de *CPU Maintenance Pod* para `update-models.sh`;
  - **(3C)** Integração *provider-agnostic* do Comfy Cloud SSE (`/api/v2/jobs/{id}/events`) no mesmo HUD da Fase 2.

> **Alinhamento com o Backlog e Planos Anteriores:** Este documento consolida os itens de criação/manutenção de infraestrutura de [BACKLOG.pt-br.md](file:///c:/Users/marco/source/ForgeHub-Companion/ForgeHub/docs/BACKLOG.pt-br.md), o item `[P2] Real-Time Progress via Comfy Cloud SSE` de [BACKLOG.md](file:///c:/Users/marco/source/ForgeHub-Companion/ForgeHub/docs/BACKLOG.md), e o fluxo operacional read-only de [RUNPOD_SERVERLESS_GLOBAL_VOLUME_PLAN.md](file:///c:/Users/marco/source/ForgeHub-Companion/ForgeHub/docs/RUNPOD_SERVERLESS_GLOBAL_VOLUME_PLAN.md).

---

## Decisões Arquiteturais Travadas

1. **Segurança de logs e credenciais:**
   - As rotas de logs (`/logs` e `/logs/stream`) no `pod_server.py` aplicam sanitização (*redaction*) automática de possíveis tokens/segredos (`HF_TOKEN`, `RUNPOD_API_KEY`, `POD_API_KEY`, `S3_SECRET_ACCESS_KEY`) e exigem autenticação `Bearer <POD_API_KEY>`.
2. **Respeito estrito ao `VOLUME_READ_ONLY=true`:**
   - A execução remota de `update-models.sh` só é permitida em Pods onde `VOLUME_READ_ONLY=false` (retornando HTTP `409` caso contrário).
   - Para volumes usados por workers *read-only* (Serverless ou Global Volumes), o Control Center oferece o fluxo guiado **"Criar CPU Maintenance Pod"** efêmero com `VOLUME_READ_ONLY=false`, mantendo os workers de inferência estritamente *read-only*.
3. **Confirmação dupla em ações destrutivas:**
   - `terminate` de Pod e exclusão de endpoint/volume exigem digitação do nome do recurso (ou confirmação explícita em modal dedicado) antes de disparar a requisição.
4. **Preflight proativo não-bloqueante:**
   - O preflight na UI cruza o grafo do workflow com `/object_info` em cache local e `profiles` do endpoint (sem acordar workers frios no Serverless), exibindo aviso visual antes do *Generate* e permitindo *override* caso o usuário deseje prosseguir.
5. **Novo modo na Activity Bar (`ModeSwitcher.tsx`):**
   - Adicionar `AppMode = ... | "runpod"` (atalho `Alt+R`) com acesso rápido pelo `EndpointSwitcher`.

---

## Parte I — Fase 3A: Diagnóstico, Manutenção de GPU e Preflight Proativo

### 1. `runpod-forgehub` (`handler.py` e `pod_server.py`)
- **`handler.py`:**
  - `free_comfy_vram(unload_models: bool = True, free_memory: bool = True) -> dict[str, Any]`: envia `POST {COMFY_URL}/free` com `{"unload_models": ..., "free_memory": ...}` e retorna `system_telemetry()` atualizado.
  - `read_log_tail(lines: int = 200) -> list[str]`: lê as últimas `N` linhas de `COMFY_LOG_PATH` (`/tmp/comfy.log`) aplicando *redaction* de tokens/chaves.
- **`pod_server.py`:**
  - `POST /free`: chama `worker.free_comfy_vram(...)` e retorna telemetria atualizada de VRAM.
  - `GET /logs?tail=200`: retorna `{lines: [...], prep: worker._read_prep_status()}`.
  - `GET /logs/stream` (`text/event-stream` SSE): transmite novas linhas de `COMFY_LOG_PATH` em tempo real com *heartbeat* `: ping\n\n` a cada `15s`.
  - `POST /maintenance/update-models`: bloqueado com HTTP `409` se `VOLUME_READ_ONLY=true`; caso contrário, executa `/opt/serverless/update-models.sh` com opções seguras (`--profiles`, `--missing-only`, `--dry-run`, `--prune-models`, `--clean-cache`), gravando saída em `/tmp/update-models.log` e expondo progresso via `GET /maintenance/status` e SSE.
- **Testes (`runpod-forgehub/tests/test_pod_maintenance.py`):**
  - Cobrir `POST /free`, *redaction* em `GET /logs`, bloqueio `409` em `POST /maintenance/update-models` quando `VOLUME_READ_ONLY=true`, e execução simulada quando `VOLUME_READ_ONLY=false`.

### 2. `ForgeHub` Backend (`forgehub_backend/`)
- **`runpod_client.py`:**
  - `free_pod_vram(endpoint_id, unload_models=True, free_memory=True)`
  - `get_pod_logs(endpoint_id, tail=200)` e `stream_pod_logs(endpoint_id)`
  - `trigger_pod_model_update(endpoint_id, options)` e `get_pod_maintenance_status(endpoint_id)`
- **`main.py`:**
  - `POST /runpod/pod/free` (`400` se Serverless).
  - `GET /runpod/pod/logs?endpoint_id=&tail=200` e `GET /runpod/pod/logs/stream?endpoint_id=` (proxy SSE).
  - `POST /runpod/pod/update-models` e `GET /runpod/pod/update-models/status`.
  - `POST /workflows/{workflow_id}/preflight?endpoint_id=`: cruza `class_type` e modelos `COMBO` do workflow com `/object_info` em cache local (sem acordar Serverless frio) e retorna `{ready, missing_nodes, missing_models, active_profiles, cache_age_s}`.

### 3. `ForgeHub` Frontend (`forgehub-app/src/`)
- **`src/components/RecipeForm.tsx`:** banner/badge de **Preflight Proativo** exibindo nós/modelos ausentes no endpoint selecionado com botão *"Recarregar `/object_info`"*.
- **Ações rápidas no `EndpointSwitcher` e no Control Center:** *Limpar VRAM (`/free`)*, *Interromper GPU (`/interrupt`)* e *Ver Logs*.

---

## Parte II — Fase 3B: RunPod Control Center & Provisionamento (`api.runpod.io/v2`)

### 1. `ForgeHub` Backend (`runpod_client.py`, `models.py`, `main.py`)
- **`runpod_client.py`:**
  - `list_network_volumes(api_key)`: expandir `_fetch_network_volumes` para retornar `size` (GB), `storageTier`, `dataCenterId` e `createdAt`.
  - `create_network_volume(name, size_gb, datacenter_id, storage_tier="STANDARD", api_key)` → `POST https://api.runpod.io/v2/network-volumes`.
  - `create_pod(spec, api_key)` → `POST https://api.runpod.io/v2/pods` (suportando GPU ou CPU Pod, imagem `runpod-forgehub`, portas `8000,8188`, `networkVolumeId`, `env` com `MODEL_PROFILES`, `VOLUME_READ_ONLY`, `POD_API_KEY`).
  - `terminate_pod(pod_id, api_key)` → `POST https://api.runpod.io/v2/pods/{pod_id}/action` com `{"action": "terminate"}`.
  - `create_serverless_endpoint(spec, api_key)` → `POST https://api.runpod.io/v2/serverless` (GPU pools, `workers: {min, max, idleTimeout}`, `scaling`, `timeout`, `flashboot`, volume/Global Volume, `env` com `MODEL_PROFILES` e R2/S3).
- **`main.py`:**
  - `GET /runpod/volumes` e `POST /runpod/volumes`
  - `POST /runpod/pods` e `DELETE /runpod/pods/{pod_id}` (mapeia para `terminate` exigindo confirmação explícita `confirm_name`)
  - `POST /runpod/serverless`
  - `GET /runpod/manifests`: retorna perfis disponíveis e estimativas de tamanho em GB para o assistente de criação.

### 2. `ForgeHub` Frontend (`forgehub-app/src/`)
- **`ModeSwitcher.tsx` & `App.tsx`:** adicionar modo `"runpod"` (`Alt+R`) — **RunPod Control Center**.
- **`src/components/runpod/RunpodControlCenterView.tsx`** (3 sub-abas):
  1. **Compute (Pods & Serverless):** cards ricos com status em tempo real, VRAM/GPU, `$/h`, ações (`Start`, `Stop`, `Restart`, `Auto-Stop`, `Limpar VRAM`, `Purge Queue`, presets de escala, `Terminate` com confirmação dupla), botões **+ Novo Pod** e **+ Novo Serverless**.
  2. **Logs & Manutenção:** console ao vivo de `/tmp/comfy.log` (SSE + filtro/busca + copiar/baixar), card de `PREP_STATUS` e painel para disparar `update-models.sh` (checkboxes `--missing-only`, `--dry-run`, `--prune-models`, `--clean-cache`, seletor de `MODEL_PROFILES` e fluxo guiado **"Criar CPU Maintenance Pod"** quando o volume estiver *read-only*).
  3. **Volumes & Storage:** listagem de Network Volumes / Global Volumes com tamanho, datacenter, vínculos ativos e botão **+ Criar Network Volume**.
- **Modais assistentes:** `CreatePodModal.tsx`, `CreateServerlessModal.tsx`, `CreateVolumeModal.tsx`.
- **`src/i18n.ts`:** adicionar todas as novas chaves nos 4 locales (`en`, `it`, `es`, `pt`).

---

## Parte III — Fase 3C: Reuso Provider-Agnostic com Comfy Cloud SSE

- **`forgehub_backend/comfy_cloud_client.py` & `executor.py`:**
  - Consumir `GET /api/v2/jobs/{id}/events` (SSE) durante `IN_PROGRESS` no provedor `comfy_cloud`.
  - Mapear eventos de nó/step e previews para os mesmos modelos `JobProgress` e `JobLivePreview` da Fase 2.
  - Reaproveitar integralmente `ActiveJobsBar.tsx`, `JobInspectorPanel.tsx` e `LivePreviewModal.tsx` sem código específico de provedor no frontend.

---

## Testes, Verificação e Critérios de Aceite (3A + 3B + 3C)

### Comandos de Verificação (Windows PowerShell 5.1)
- **`runpod-forgehub`:**
  ```powershell
  Set-Location "c:\Users\marco\source\ForgeHub-Companion\runpod-forgehub"
  pytest tests\test_pod_maintenance.py tests\test_progress_telemetry.py tests\test_live_preview.py tests\test_pod_server_cancel.py
  ```
- **`ForgeHub` Backend:**
  ```powershell
  Set-Location "c:\Users\marco\source\ForgeHub-Companion\ForgeHub"
  .\.venv\Scripts\python.exe -m pytest tests\test_runpod_control_phase3.py tests\test_comfy_cloud_sse.py tests\test_runpod_control_phase2.py tests\test_runpod_control_phase1.py
  ```
- **`ForgeHub` Frontend (`tsc --noEmit` + `vite` + `electron`):**
  ```powershell
  Set-Location "c:\Users\marco\source\ForgeHub-Companion\ForgeHub\forgehub-app"
  npm.cmd run build
  ```

### Critérios de Aceite
- **3A:** `POST /runpod/pod/free` libera VRAM e atualiza telemetria; `GET /runpod/pod/logs/stream` transmite logs sanitizados; `POST /workflows/{id}/preflight` alerta modelos ausentes sem acordar Serverless frio.
- **3B:** Criação de Network Volume, Pod (GPU/CPU) e Endpoint Serverless funciona via UI; `update-models.sh` é bloqueado em `VOLUME_READ_ONLY=true` e guiado via CPU Maintenance Pod; `terminate` exige confirmação dupla.
- **3C:** Jobs do Comfy Cloud exibem progresso por nó/step e previews no mesmo `ActiveJobsBar` / `LivePreviewModal`.
- **Build:** `npm.cmd run build` passa sem erros de TypeScript e todas as chaves de `i18n.ts` existem em `en`, `it`, `es` e `pt`.

---

## Guia de Execução em Prompt Limpo (Ordem Recomendada)

Para iniciar o projeto em um novo prompt limpo, execute os planos na seguinte ordem de dependência:

| Ordem | Documento | Escopo Principal |
| :--- | :--- | :--- |
| **1** | [RUNPOD_CONTROL_PHASE1_PLAN.md](file:///c:/Users/marco/source/ForgeHub-Companion/ForgeHub/docs/RUNPOD_CONTROL_PHASE1_PLAN.md) | Saúde gratuita (`/health`), ciclo de vida de Pods (`start/stop/restart`, `stopAt`), config Serverless + `purge-queue`, `/interrupt` real na GPU. |
| **2** | [RUNPOD_CONTROL_PHASE2_PLAN.md](file:///c:/Users/marco/source/ForgeHub-Companion/ForgeHub/docs/RUNPOD_CONTROL_PHASE2_PLAN.md) | **2A:** WebSocket `/ws` do ComfyUI, `JobProgress`, SSE no Pod, `/system_stats` (VRAM). **2B:** Live Preview genérico (imagens/vídeos), Workflow Studio e `LivePreviewModal` com aborto antecipado. |
| **3** | [RUNPOD_CONTROL_PHASE3_PLAN.md](file:///c:/Users/marco/source/ForgeHub-Companion/ForgeHub/docs/RUNPOD_CONTROL_PHASE3_PLAN.md) | **3A:** `/free`, logs ao vivo e preflight proativo. **3B:** RunPod Control Center (`Alt+R`) + provisionamento. **3C:** Comfy Cloud SSE. |
| **Paralelo** | [RUNPOD_SERVERLESS_GLOBAL_VOLUME_PLAN.md](file:///c:/Users/marco/source/ForgeHub-Companion/ForgeHub/docs/RUNPOD_SERVERLESS_GLOBAL_VOLUME_PLAN.md) | Global Volumes (`VOLUME_READ_ONLY=true`), Cloudflare R2 offload e Option-A Sleep/Auto-Wake. |
