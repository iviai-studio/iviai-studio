# Épico: Infra Recipes & Recipe Manager (RunPod Control Center)

- **Status:** Proposta — Adiada para retomada futura *(arquivada para priorização de itens críticos do projeto)*
- **Data:** 2026-12-27
- **Referências:**
  - [`ADR-054`](../DECISIONS.md#adr-054-declarative-infra-recipes-one-click-compute-provisioning--deferred-recipe-manager) — Decisão arquitetural consolidada
  - [`ADR-052`](../DECISIONS.md#adr-052-zero-trust-per-pod-pod_api_key-isolation-strict-runpod-host-boundary--guided-onboarding-rejecting-rp-login) — Isolamento de tokens `iviai_pod_*`
  - [`ADR-053`](../DECISIONS.md#adr-053-global-volume-local-nvme-staging-on-gpu-pod-boot) — Staging NVMe local para Global Volumes
  - [`docs/BACKLOG.md`](../BACKLOG.md) — Item `[P2] Infra Recipes (One-Click Compute Provisioning) & Deferred Recipe Manager`

---

## 1. Visão Geral e Nomenclatura

O objetivo deste épico é evoluir o **RunPod Control Center** do IVIai Studio para oferecer provisionamento de infraestrutura **em um clique (*one-click*)**, reduzindo drasticamente a barreira de entrada para usuários leigos sem sacrificar o controle fino exigido por usuários avançados.

### Desambiguação de Nomenclatura
No codebase atual já existem `RecipeForm.tsx` (formulário de parâmetros de workflows) e `forgehub-preset` (presets de prompts em documentação). Para evitar ambiguidade:
- **No domínio/UI:** usar **Infra Recipes** (ou **Compute Recipes**) — dentro da aba **Recipes** do RunPod Control Center.
- **No sistema de arquivos:** usar a pasta `infra-recipes/` (oficiais) e `custom_infra_recipes/` (usuário), com extensão `.recipe.json`.

---

## 2. Parte 1 — Infra Recipes (Especificação Consolidada)

Uma **Infra Recipe** é um arquivo declarativo com todas as instruções necessárias para resolver, provisionar, popular, monitorar e proteger o ciclo de vida de um Pod ou endpoint Serverless até que esteja pronto para receber jobs.

### 2.1. Tipo de Compute (`compute_type`)
- Suporte a `"pod"` e `"serverless"`, cada um com sub-bloco opcional específico (`pod_config` / `serverless_config`: ex. `workersMin`, `workersMax`, `idleTimeout`, `executionTimeout`, `flashboot`, `containerDiskGb`).
- Previsão de etapa automática opcional de **pré-população de storage** quando um volume novo precisa ser criado e populado antes do uso.

### 2.2. Modelos e Ponte com Workflows (`server.model_profiles` & `ui`)
- Declaração dos perfis de modelos do IVIai (`core`, `mmh3`, `qwen`, `krea2`, etc.) em `server.model_profiles`.
- Metadados voltados ao usuário leigo: `ui.badge`, `ui.tags`, `capabilities` (ex.: `["t2i", "i2v", "edit"]`) e `ui.recommended_workflows`.
- **Integração bidirecional:**
  - Na aba **Recipes**, o usuário filtra por objetivo criativo (*Gerar Vídeo*, *Editar Imagens*, *Áudio/TTS*).
  - Na tela de **Workflows**, caso não exista nenhum endpoint compatível ativo, o Studio exibe um banner contextual: *"Nenhum servidor compatível ativo — Iniciar receita 'MiniMax H3 Video' em 1 clique"*.

### 2.3. Motor de Resolução Dinâmica — *Recipe Resolver* (`hardware`)
Na RunPod, a disponibilidade de GPUs oscila continuamente. A receita não deve falhar por rigidez; ela declara restrições e uma **estratégia de resolução**:
- **Localidades aceitas (`datacenters`):** lista explícita, lista de preferência ou `"*"` (todas).
  - *Regra de acoplamento:* ao reutilizar um Network Volume regional existente, o datacenter desse volume **restringe automaticamente** as localidades candidatas.
- **Classes de GPU e recursos:** `min_vram_gb`, `min_ram_gb`, `min_cuda` (compatível com CUDA 13.0 / PyTorch 2.10 do `iviai-server-base`), `gpu_allowlist` explícita ou por família/classe.
- **Estratégia de fallback (`strategy`):** `"lowest_cost"`, `"best_availability"`, `"most_vram"` ou `"priority_order"`.
- **Teto de preço por hora (`max_hourly_usd`):** obrigatório para proteger o usuário contra saltos inesperados de custo caso a GPU mais barata esteja sem estoque.

### 2.4. Estratégia de Storage (`storage`)
- **Modos suportados:**
  - `reuse_or_create_network_volume` (matching declarativo por `volume_name_prefix` ou perfis compatíveis já populados — **nunca** `volume_id` privado hardcoded na receita oficial/compartilhada);
  - `global_volume` (compatível com staging NVMe local do `ADR-053`);
  - `ephemeral` (volume efêmero no Pod).
- **Dimensionamento automático:** `size_gb: "auto"` reutiliza `recommendedVolumeGb()` já existente em `CreateComputeModal.tsx`.
- **Transparência financeira:** exibir explicitamente no Tile o custo mensal estimado de armazenamento contínuo para evitar "custos fantasmas" após o encerramento do Pod.

### 2.5. Ciclo de Vida e Rollback Transacional (`lifecycle`)
Separação explícita entre falha na criação, término da sessão de compute e persistência do volume:
- `on_create_failure`: `"cleanup_created"` (remove tudo que foi alocado na tentativa) ou `"keep_for_inspection"` (preserva recursos e logs para diagnóstico).
- `on_session_end.compute`: `"stop"` | `"terminate"`.
- `on_session_end.volume`: `"keep"` | `"delete_if_created_by_recipe"`.
- Toda execução de receita é persistida no SQLite (`provisioning_runs`) gravando os IDs criados em cada etapa (`volume_id`, `pod_id`, `endpoint_id`), permitindo recuperação limpa após refresh/restart e ações de **"Tentar outra GPU/Região"**, **"Ver Logs"** ou **"Limpar tudo"**.

### 2.6. Guardrails Financeiros — *Budget Cap* (`budget`)
Como o IVIai Studio roda localmente (Desktop/Web local), fechar o app ou desligar o PC interromperia um watchdog puramente local. Por isso, o controle de custo máximo (`max_total_usd`) adota **defesa em profundidade**:
1. **Watchdog no Backend Local:** acompanha o gasto estimado (`uptime × $/h` + métricas RunPod) com alertas em **75%**, **90%** e ação automática em **100%** (`warn`, `stop`, `terminate`).
2. **Aviso ao Fechar / System Tray:** se houver Pods ativos sob budget cap local, alertar o usuário antes de encerrar o IVIai Studio.
3. **Guardrail Server-Side (opcional no `iviai-server`):** injeção de variáveis de ambiente (`IVIAI_IDLE_TIMEOUT_MIN`, `IVIAI_MAX_UPTIME_MIN`) para que o próprio container encerre por inatividade mesmo com o PC local desligado.

### 2.7. Monitoramento Ponta-a-Ponta (7 Etapas)
`RUNNING` na API da RunPod não significa pronto para uso. O monitor acompanha e exibe progresso em 7 estados até a prontidão real:
1. `preflight` (API key, saldo RunPod, detecção de instância duplicada já ativa, resolução GPU × região × teto $/h)
2. `volume_prepare` (reuso ou criação de Network/Global Volume)
3. `compute_allocate` (provisionamento na RunPod com fallback automático em caso de *Out of Stock*)
4. `image_pull` (pull da imagem `iviai-server`)
5. `models_sync` (download/staging dos `MODEL_PROFILES`, reutilizando o *Storage Populate Monitor*)
6. `health_check` (boot do ComfyUI, validação do token `iviai_pod_*` conforme `ADR-052` e resposta `/health`)
7. `ready` (auto-seleciona o endpoint no `EndpointSwitcher` quando `auto_select_endpoint: true` e notifica o usuário)

### 2.8. Interface Visual em Tiles ("Livro de Receitas")
- Nova aba **Recipes** no **RunPod Control Center** com cards visuais (imagem/ícone, badge de categoria, resumo de custo `~/h`, estimativa de autonomia do saldo atual, custo mensal de storage e indicador de disponibilidade ao vivo).
- **Proteção contra duplicidade:** se já houver um Pod/Endpoint compatível ativo da mesma receita, perguntar *"Usar instância ativa"* vs. *"Criar outra"*.
- **Ação primária (`Launch`):** experiência *one-click* com resumo transparente de custo/hardware antes de confirmar.
- **Ação secundária (`Customize`):** abre o `CreateComputeModal.tsx` já pré-preenchido com os parâmetros da receita para ajustes pontuais do usuário avançado.

### 2.9. Persistência, Formato e Segurança
- **Formato canônico: JSON (`.recipe.json`) com `schema_version: 1` e JSON Schema (`$schema`)**, em vez de YAML:
  - Alinha-se ao restante do IVIai Studio (`workflows/*.json`, `.meta.json`, `.iviaiproj.json`, `settings.json`), evitando parser adicional e armadilhas de YAML (`on`/`off` → booleano, `2.10` → float `2.1`).
  - Importação de YAML pode ser oferecida futuramente como conversor de entrada.
- **Estrutura de pastas (padrão `ADR-001`):**
  - Oficiais (read-only, versionadas no repositório): `infra-recipes/<id>.recipe.json` e `infra-recipes/assets/`.
  - Customizadas do usuário: `<data_dir>/storage/custom_infra_recipes/<id>.recipe.json`.
- **Segurança no compartilhamento:**
  - Exportação garante remoção de segredos e IDs privados (`RUNPOD_API_KEY`, `pod_token`, `volume_id`, credenciais de registry).
  - Importação de receita de terceiros com `server.image` não oficial (`!= ghcr.io/iviai-studio/iviai-server`) exibe alerta de segurança explícito.

### 2.10. Preparação Multi-Provedor
- Separar no schema o núcleo agnóstico (`server`, `hardware`, `storage`, `budget`, `lifecycle`, `ui`) do bloco `provider_overrides` (ex.: `provider_overrides.runpod`).
- No backend, abstrair o provisionamento atrás de uma interface `InfraProvider` (`check_availability`, `provision`, `get_status`, `cleanup`), iniciando com `RunPodInfraProvider` e permitindo plugar `vast.ai` ou servidores auto-hospedados no futuro.

---

## 3. Parte 2 — Recipe Manager (Adiado para Fase 3)

O **Recipe Manager** é o editor visual/JSON dedicado à criação e customização de `.recipe.json` por usuários avançados, análogo ao `WorkflowStudioView.tsx`.

- **Por que adiar:** construir o editor antes de consolidar o schema e o *Recipe Resolver* em produção geraria alto retrabalho.
- **Ponte intermediária (Fase 2):** adicionar um botão **"Save as Recipe"** dentro do `CreateComputeModal` e nos cards de Pods/Serverless ativos, permitindo que usuários avançados gerem receitas `.recipe.json` válidas em 1 clique sem esperar o editor completo.
- **Escopo da Fase 3:** reutilizar os padrões de segurança do `WorkflowStudioView` (clone de receita oficial read-only, `isDirty` por snapshot, Undo/Redo, validação com auto-fix e preview ao vivo do Tile).

---

## 4. Exemplo Canônico de Schema (`schema_version: 1`)

```json
{
  "schema_version": 1,
  "id": "minimax-h3-pod-balanced",
  "name": "MiniMax H3 Video (Balanced)",
  "description": "Pod GPU pronto para geração de vídeo com MiniMax H3 e modelos core.",
  "provider": "runpod",
  "compute_type": "pod",
  "ui": {
    "image": "assets/minimax-h3.webp",
    "accent": "#9d63f5",
    "badge": "Video",
    "tags": ["video", "i2v", "mmh3"],
    "recommended_workflows": ["MiniMaxH3-TwoPass-V2", "MiniMaxH3-Director-Legacy"]
  },
  "server": {
    "image": "ghcr.io/iviai-studio/iviai-server",
    "tag_policy": "latest_stable",
    "model_profiles": ["core", "mmh3"],
    "env": {}
  },
  "hardware": {
    "strategy": "lowest_cost",
    "min_vram_gb": 24,
    "min_ram_gb": 32,
    "min_cuda": "12.8",
    "max_hourly_usd": 0.95,
    "gpu_allowlist": ["NVIDIA RTX A6000", "NVIDIA L40S", "NVIDIA RTX 4090"],
    "datacenters": ["EU-RO-1", "US-TX-3", "CA-MTL-1"]
  },
  "storage": {
    "mode": "reuse_or_create_network_volume",
    "volume_name_prefix": "iviai-mmh3",
    "size_gb": "auto",
    "container_disk_gb": 30
  },
  "budget": {
    "max_total_usd": 5.0,
    "on_limit_reached": "stop",
    "idle_shutdown_minutes": 30
  },
  "lifecycle": {
    "on_create_failure": "cleanup_created",
    "on_session_end": {
      "compute": "stop",
      "volume": "keep"
    },
    "auto_select_endpoint": true
  },
  "provider_overrides": {
    "runpod": {
      "cloud_type": "SECURE"
    }
  }
}
```

---

## 5. Matriz de Usabilidade (Leigo vs. Avançado)

| Momento | Usuário Leigo | Usuário Avançado |
| :--- | :--- | :--- |
| **Descoberta** | Aba **Recipes** com 3–4 receitas curadas por objetivo (*Imagens*, *Vídeo*, *Serverless Econômico*). | Acesso direto às abas **Compute / Logs / Volumes** e filtro técnico nos Tiles. |
| **Lançamento** | **Launch (1 clique)** com resumo claro (`~US$ 0,44/h`, autonomia do saldo, custo de storage). | **Customize** abre o `CreateComputeModal` pré-preenchido + plano de execução (*dry-run*). |
| **Durante a Sessão** | Barra de progresso em 7 etapas + seleção automática no `EndpointSwitcher`. | Acesso direto a logs ao vivo, métricas e IDs alocados. |
| **Criação de Receitas** | Usa receitas oficiais ou importa `.recipe.json` (com alerta de imagem não oficial). | **Save as Recipe** (Fase 2) e **Recipe Manager** visual/JSON (Fase 3). |

---

## 6. Roadmap Incremental

1. **Fase 1 — Fundações + Catálogo *One-Click*:** Schema Pydantic/TS (`schema_version: 1`), loader `infra-recipes/` + `custom_infra_recipes/`, *Recipe Resolver*, máquina de estados `provisioning_runs` (7 etapas) e aba **Recipes** (Tiles com **Launch** + **Customize**).
2. **Fase 2 — Guardrails Financeiros + Pontes:** *Budget Cap* (watchdog local + aviso ao fechar + env vars `iviai-server`), botão **"Save as Recipe"** no `CreateComputeModal` / cards ativos, e sugestão contextual de receitas nos Workflows e no `OnboardingWizard`.
3. **Fase 3 — Recipe Manager Visual + Multi-Provedor:** Editor visual/JSON nos moldes do `WorkflowStudioView` e extração da interface `InfraProvider` para `vast.ai` e self-hosted.

---

## 7. Decisões em Aberto para Retomada

1. **Comportamento padrão para leigos:** alinhar com o item `[P1] Lay-User "Easy Mode" Cloud Experience` (Pod-First com Auto-Sleep vs. Serverless).
2. **Suporte server-side de idle-shutdown no `iviai-server`:** definir se `IVIAI_IDLE_TIMEOUT_MIN` / `IVIAI_MAX_UPTIME_MIN` serão implementados no container antes da Fase 2.
