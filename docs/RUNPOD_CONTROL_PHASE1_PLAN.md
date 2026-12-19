# Plano de Implementação — Fase 1: Controle Operacional e Saúde em Tempo Real do RunPod (Serverless e Pods)

- **Status:** Planejado (Pronto para execução)
- **Data:** 2026-12-18
- **Escopo:** Multi-repositório (`runpod-forgehub` + `ForgeHub`)
- **Objetivo:** Dotar o **ForgeHub** de controle operacional completo e monitoramento gratuito em tempo real sobre endpoints **RunPod Serverless** e **GPU Pods**, reduzindo custos ociosos, evitando *cold starts* indesejados e garantindo cancelamento real de execução na GPU.

> **Alinhamento arquitetural:** Este plano complementa [RUNPOD_SERVERLESS_GLOBAL_VOLUME_PLAN.md](file:///c:/Users/marco/source/ForgeHub-Companion/ForgeHub/docs/RUNPOD_SERVERLESS_GLOBAL_VOLUME_PLAN.md). A consulta gratuita `GET https://api.runpod.ai/v2/{endpoint_id}/health` e o `PATCH https://api.runpod.io/v2/serverless/{endpoint_id}` são compartilhados e compatíveis com o fluxo de *Option-A Worker Shutdown & Auto-Wake* (`serverless_sleep_state`).

---

## Decisões Arquiteturais Travadas

1. **Separação entre Platform Health e Worker Capabilities:**
   - **Platform Health (`GET https://api.runpod.ai/v2/{endpoint_id}/health`):** endpoint nativo da plataforma RunPod, **gratuito e instantâneo**, que **não acorda workers frios** e retorna contadores de workers (`idle`, `initializing`, `ready`, `running`, `throttled`) e fila (`inQueue`, `inProgress`, `completed`, `failed`, `retried`).
   - **Worker Capabilities / Deep Health (`POST /runsync action=health` no Serverless ou `GET /health` no Pod):** mantido exclusivamente para descoberta de capacidades (`v2_only`, `profiles`, `prep`) sob demanda em `GET /runpod/endpoint-capabilities`.
2. **Retrocompatibilidade em `GET /runpod/endpoints`:**
   - O parâmetro `include_stopped: bool = False` permanece `False` por padrão para preservar o comportamento esperado por fluxos legados (como resolução automática de `endpoint_name`).
   - A interface de gerenciamento (`EndpointSwitcher.tsx`) passa `include_stopped=true` para exibir Pods parados e permitir iniciá-los diretamente.
3. **Segurança em ações destrutivas:**
   - A Fase 1 expõe apenas `start`, `stop` e `restart` para Pods. A ação `terminate` fica intencionalmente fora da Fase 1 para evitar perda acidental de containers/dados locais.
   - `purge-queue` em Serverless exige confirmação inline explícita na UI exibindo a quantidade de jobs em fila (`jobs.inQueue`).
4. **Interrupção real na GPU em modo Pod:**
   - Ao cancelar um job em `IN_PROGRESS` no `pod_server.py`, o worker deve chamar `POST http://127.0.0.1:{COMFY_PORT}/interrupt` no ComfyUI para interromper a inferência na GPU imediatamente.
   - Jobs ainda em `IN_QUEUE` são apenas marcados como `CANCELLED` sem chamar `/interrupt` (evitando interromper outro job que esteja rodando na GPU).

---

## 1. `runpod-forgehub` — Cancelamento Real na GPU (Modo Pod)

Repositório: `c:\Users\marco\source\ForgeHub-Companion\runpod-forgehub`

### 1.1 `handler.py`
- Adicionar helper síncrono `interrupt_comfy(timeout: int = 5) -> bool`:
  - Envia `POST {COMFY_URL}/interrupt` com corpo vazio/JSON `{}` usando `urllib.request.urlopen`.
  - Opera em modo *best-effort*: retorna `True` se o ComfyUI responder HTTP 2xx, ou registra log e retorna `False` em caso de erro de rede/timeout sem derrubar o servidor.

### 1.2 `pod_server.py`
- Atualizar `handle_cancel(request)`:
  - Capturar `prev_status = rec["status"]` antes de alterar para `"CANCELLED"`.
  - Se `prev_status == "IN_PROGRESS"`:
    - Executar `gpu_interrupted = await asyncio.to_thread(worker.interrupt_comfy)` antes/em conjunto com `runner.cancel()`.
  - Se `prev_status == "IN_QUEUE"`:
    - Apenas marcar `"CANCELLED"` e cancelar a task, mantendo `gpu_interrupted = False`.
  - Incluir `"gpu_interrupted": gpu_interrupted` no JSON retornado por `handle_cancel` (ou no log estruturado do `pod_server`).

### 1.3 Testes (`tests/test_pod_server_cancel.py`)
- Cobrir três cenários com `aiohttp.test_utils` / mocks de `worker.interrupt_comfy`:
  1. Cancelar job `IN_PROGRESS` → chama `interrupt_comfy()` e retorna `status: "CANCELLED"`, `gpu_interrupted: True`.
  2. Cancelar job `IN_QUEUE` → **não** chama `interrupt_comfy()` e retorna `status: "CANCELLED"`, `gpu_interrupted: False`.
  3. Falha/timeout em `interrupt_comfy()` → job ainda é marcado como `CANCELLED` sem retornar HTTP 500.

---

## 2. `ForgeHub` Backend (`forgehub_backend/`)

Repositório: `c:\Users\marco\source\ForgeHub-Companion\ForgeHub`

### 2.1 `forgehub_backend/runpod_client.py`
- **`_fetch_pods(session, include_stopped: bool = False)`:**
  - Quando `include_stopped=True`, incluir Pods em qualquer status (`RUNNING`, `EXITED`, `STOPPED`, etc.), preservando o filtro atual quando `include_stopped=False`.
  - Enriquecer cada item retornado com: `podId` (ID puro do Pod), `status`, `port8000`, `gpuCount`, `costPerHr`, `stopAt`, `lastStartedAt` / `uptimeSeconds`.
- **`_fetch_serverless(session)`:**
  - Extrair e expor campos adicionais de configuração: `idleTimeout`, `executionTimeout` (mapeado de `timeout`), `scalerType`, `scalerValue`, `flashboot`, além de `workers` (`max`) e `workersMin` (`min`).
- **`list_endpoints_with_warnings(api_key=None, *, include_stopped: bool = False)` e `list_endpoints(...)`:**
  - Propagar `include_stopped` para `_fetch_pods`.
- **`get_serverless_platform_health(endpoint_id: str, api_key: str | None = None) -> dict[str, Any]`:**
  - Rejeitar Pod URLs (`is_direct_url`).
  - Chamar `GET https://api.runpod.ai/v2/{endpoint_id}/health` com timeout de 10s.
  - Normalizar retorno:
    ```json
    {
      "kind": "serverless",
      "endpointId": "<id>",
      "reachable": true,
      "workers": { "idle": 0, "initializing": 0, "ready": 1, "running": 0, "throttled": 0 },
      "jobs": { "inQueue": 0, "inProgress": 0, "completed": 12, "failed": 0, "retried": 0 }
    }
    ```
- **`update_serverless_config(...) -> dict[str, Any]`:**
  - Parâmetros opcionais: `workers_min: int | None`, `workers_max: int | None`, `idle_timeout: int | None`, `execution_timeout: int | None`, `scaler_type: str | None`, `scaler_value: int | None`, `api_key: str | None`.
  - Validações estritas antes da chamada:
    - `0 <= workers_min <= 50`, `0 <= workers_max <= 50`, e `workers_min <= workers_max` quando ambos informados.
    - `1 <= idle_timeout <= 3600` (segundos).
    - `10000 <= execution_timeout <= 86400000` (milissegundos).
    - `scaler_type in {"QUEUE_DELAY", "REQUEST_COUNT"}`.
  - Montar payload parcial para `PATCH https://api.runpod.io/v2/serverless/{endpoint_id}` (`workers`, `scaling`, `timeout`) e retornar a configuração normalizada.
  - Manter `update_serverless_workers()` como wrapper retrocompatível chamando `update_serverless_config(workers_max=...)`.
- **`purge_serverless_queue(endpoint_id: str, api_key: str | None = None) -> dict[str, Any]`:**
  - Validar que não é Pod URL e enviar `POST https://api.runpod.ai/v2/{endpoint_id}/purge-queue`.
- **`pod_lifecycle_action(pod_id_or_url: str, action: str, api_key: str | None = None) -> dict[str, Any]`:**
  - Validar `action in {"start", "stop", "restart"}`.
  - Resolver `pod_id` via `_extract_pod_id()` (ou ID direto) e enviar `POST https://api.runpod.io/v2/pods/{pod_id}/action` com `{"action": action}`.
- **`update_pod_config(pod_id_or_url: str, *, name: str | None = None, stop_at: str | None | _UNSET = _UNSET, api_key: str | None = None) -> dict[str, Any]`:**
  - Validar formato RFC 3339 quando `stop_at` for string (ou aceitar `None` para remover agendamento).
  - Enviar `PATCH https://api.runpod.io/v2/pods/{pod_id}`.

### 2.2 `forgehub_backend/models.py` e `forgehub_backend/main.py`
- **Novos schemas Pydantic (`models.py`):**
  - `UpdateServerlessConfigRequest` (`endpoint_id`, `workers_min`, `workers_max`, `idle_timeout`, `execution_timeout`, `scaler_type`, `scaler_value`, `api_key`)
  - `ServerlessPurgeQueueRequest` (`endpoint_id`, `api_key`)
  - `PodActionRequest` (`action`: `"start" | "stop" | "restart"`, `api_key`)
  - `UpdatePodRequest` (`name`, `stop_at`, `api_key`)
- **Rotas HTTP (`main.py`):**
  - `GET /runpod/endpoints?api_key=&include_stopped=false`: repassa `include_stopped` para `list_endpoints_with_warnings`.
  - `GET /runpod/endpoint-health?endpoint_id=&force=false`:
    - Para **Serverless**: chama `get_serverless_platform_health()` com cache TTL curto (5s).
    - Para **Pod**: chama `RunPodClient(endpoint_id=...).health()` diretamente (`GET /health`, sem acordar nada).
    - Em caso de falha de rede/timeout, retorna payload estruturado com `reachable: false` e `error` (sem quebrar o polling da UI).
  - `PATCH /runpod/serverless/config`: chama `update_serverless_config()` (`400` para Pod URL ou validação; `502` para erro da API RunPod).
  - `POST /runpod/serverless/purge-queue`: chama `purge_serverless_queue()` (`400` para Pod URL).
  - `POST /runpod/pods/{pod_id}/action`: chama `pod_lifecycle_action()`.
  - `PATCH /runpod/pods/{pod_id}`: chama `update_pod_config()`.
  - Manter `PATCH /runpod/endpoint-workers` intacto para retrocompatibilidade.

---

## 3. `ForgeHub` Frontend (`forgehub-app/src/`)

### 3.1 `src/api.ts`
- Expandir `RunpodEndpoint`:
  - `podId?: string`, `idleTimeout?: number`, `executionTimeout?: number`, `scalerType?: string`, `scalerValue?: number`, `costPerHr?: number`, `stopAt?: string | null`, `flashboot?: boolean`.
- Novas interfaces:
  - `RunpodPlatformHealth`, `UpdateServerlessConfigRequest`, `UpdateServerlessConfigResponse`, `PodActionType` (`"start" | "stop" | "restart"`), `UpdatePodRequest`.
- Novos métodos em `ForgeHubClient`:
  - `getRunpodEndpoints(opts?: { apiKey?: string; includeStopped?: boolean })`
  - `getRunpodEndpointHealth(endpointId?: string, force?: boolean)`
  - `updateServerlessConfig(body: UpdateServerlessConfigRequest)`
  - `purgeServerlessQueue(endpointId?: string)`
  - `podAction(podId: string, action: PodActionType)`
  - `updatePod(podId: string, body: UpdatePodRequest)`

### 3.2 `src/components/EndpointSwitcher.tsx`
- **Indicador de Saúde ao Vivo (Status Bar):**
  - Polling a cada `15s` chamando `client.getRunpodEndpointHealth()`, pausado automaticamente quando `document.visibilityState !== "visible"`.
  - **Serverless:** semáforo compacto `● Ready / Run / Q` com destaque âmbar quando `initializing > 0` (*cold start* em andamento) e vermelho quando `throttled > 0`.
  - **Pod:** indicador `● Online` + badge discreto de `stopAt` quando houver auto-stop agendado.
- **Popover enriquecido:**
  - Buscar endpoints com `includeStopped: true`.
  - **Pods:** listar Pods ativos (`RUNNING`) e parados (`STOPPED`/`EXITED`), exibir `$/h`, ações inline **Start** (em parados), **Stop** e **Restart** (em ativos), seletor rápido de **Auto-Stop** (`+1h`, `+2h`, `Remover`), e link rápido para abrir a UI do ComfyUI (`https://{podId}-8188.proxy.runpod.net`). Impedir seleção de Pod parado como endpoint ativo até que seja iniciado.
  - **Serverless:** exibir resumo `min/max`, `idleTimeout` e contagem de fila no item.

### 3.3 `src/components/settings/RunpodConcurrencyCard.tsx` e `src/components/SettingsDialog.tsx`
- **Modo Serverless:**
  - **Presets de 1 clique:**
    - *Econômico*: `min=0`, `max=1`, `idleTimeout=5s`
    - *Sessão Interativa*: `min=1`, `max=2`, `idleTimeout=120s`
    - *Batch Turbo*: `min=0`, `max=5`, `scalerType=REQUEST_COUNT`
  - Controles para `workers.min`, `workers.max`, `idleTimeout` (s), `executionTimeout` (s/min), `scalerType` (`QUEUE_DELAY` / `REQUEST_COUNT`) e `scalerValue`, mantendo o checkbox `syncLocalOnRemoteApply`.
  - Botão **Purge Queue** com confirmação inline exibindo `jobs.inQueue` atual.
- **Modo Pod:**
  - Quando o endpoint ativo for Pod, exibir bloco de **Controle do Pod** com status atual, `$/h`, botões **Start / Stop / Restart** e controle de **Auto-Stop (`stopAt`)**.

### 3.4 `src/i18n.ts`
- Adicionar todas as novas chaves na interface `Translations` e nos 4 locales obrigatórios (`en`, `it`, `es`, `pt`), cobrindo:
  - Semáforo de saúde (`initializing`, `throttled`, `ready`, `running`, `inQueue`),
  - Ações de Pod (`start`, `stop`, `restart`, `autoStop`, `openComfyUi`, `podStoppedHint`),
  - Parâmetros Serverless (`workersMin`, `idleTimeout`, `executionTimeout`, `scalerType`, `purgeQueue`, `purgeQueueConfirm`, presets).

---

## 4. Testes, Verificação e Critérios de Aceite

### 4.1 Comandos de Verificação (Windows PowerShell 5.1)
- **`runpod-forgehub`:**
  ```powershell
  Set-Location "c:\Users\marco\source\ForgeHub-Companion\runpod-forgehub"
  pytest tests\test_pod_server_cancel.py tests\test_handler_v2.py
  ```
- **`ForgeHub` Backend:**
  ```powershell
  Set-Location "c:\Users\marco\source\ForgeHub-Companion\ForgeHub"
  .\.venv\Scripts\python.exe -m pytest tests\test_runpod_control_phase1.py tests\test_serverless.py
  ```
- **`ForgeHub` Frontend (`tsc --noEmit` + `vite` + `electron`):**
  ```powershell
  Set-Location "c:\Users\marco\source\ForgeHub-Companion\ForgeHub\forgehub-app"
  npm.cmd run build
  ```

### 4.2 Critérios de Aceite
1. `GET /runpod/endpoint-health` em Serverless retorna saúde da plataforma sem disparar `/runsync` nem acordar workers frios.
2. `PATCH /runpod/serverless/config` e `POST /runpod/serverless/purge-queue` validam entradas, rejeitam Pod URLs com HTTP `400` e atualizam o endpoint no RunPod.
3. `GET /runpod/endpoints?include_stopped=true` lista Pods parados; `POST /runpod/pods/{id}/action` (`start`/`stop`/`restart`) e `PATCH /runpod/pods/{id}` (`stopAt`) funcionam via UI.
4. Cancelar um job `IN_PROGRESS` em modo Pod interrompe imediatamente a execução na GPU via ComfyUI `/interrupt`.
5. `npm.cmd run build` conclui sem erros de TypeScript (`tsc --noEmit`) e todas as chaves de `i18n.ts` existem em `en`, `it`, `es` e `pt`.

---

## Próximo Passo (Transição para Fase 2)
Com a Fase 1 concluída, a **Fase 2** adicionará telemetria em tempo real por nó e *step* conectando `handler.py` ao WebSocket `/ws` do ComfyUI (`progress_update` no Serverless e SSE/status no Pod), além de expor `/system_stats` (VRAM/GPU) e uso de disco no `/health`.
