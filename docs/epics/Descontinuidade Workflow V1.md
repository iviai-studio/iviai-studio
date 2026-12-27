# Épico: Descontinuidade do Workflow V1 em Runtime & Curadoria Exclusiva V2

> **Visão original:** Deslocar o IVIai Studio para a curadoria de workflows oficiais **exclusivamente em formato V2 declarativo** (`schema_version: 2`), eliminando a transpilação automática efêmera (`_ephemeral_v2`) na execução. A conversão V1 → V2 permanece como ferramenta de **importação assistida** para incorporar novos workflows externos (ex.: ForgeHub / Huchukato) junto ao Antigravity, validando nós, modelos e manifestos antes da publicação.

---

## 1. Motivação e Lições Aprendidas

A transpilação automática V1 → V2 em tempo de execução (`_ephemeral_v2`) cumpriu seu papel na transição inicial, mas mostrou limites claros em produção:
- **Heurísticas frágeis:** mudanças sutis nos grafos do Huchukato quebram o mapeamento silenciosamente (ex.: `seconds` em `PrimitiveInt` vs `PrimitiveFloat`, `latent_upscaler` com `"on"/"off"` vs `"spatial"/"temporal"`, `live_preview` não mapeado, `LTX25-Loop-ABCBA` sem espelhamento de 3→5 slots).
- **Divergência entre servidor V1 e V2:** grafos V1 do Huchukato assumem pós-processamento no `handler.py` deles (ex.: remover `PixaromaSaveVideo` duplicado de 50fps ou injetar `LTXPreviewOverride` próprio).
- **Previsibilidade (*"What you see is what runs"*):** com workflows V2 homologados, o `.meta.json` declara exatamente quais nós/widgets são alterados, sem adivinhação em runtime.

---

## 2. Princípios Arquiteturais

1. **Catálogo Oficial V2-Only (+ Public Endpoints):** A interface principal deve exibir apenas workflows com `schema_version == 2` **ou** `public_endpoint == true` (APIs cloud sem grafo ComfyUI local).
2. **Zero Transpilação Efêmera na Execução:** Ao fim da migração, remover o caminho `_ephemeral_v2` do `main.py`. Todo workflow executado em pod/serverless já chega com contrato V2 fechado.
3. **Transpiler como Ferramenta de Importação (Design-Time):** Manter `workflow_v1_transpiler.py` exclusivamente no fluxo de importação V1 → V2 (Workflow Studio / CLI), gerando rascunho V2 + relatório de pendências para curadoria humana/assistida.
4. **Portão de Qualidade Automatizado (`pytest`):** Nenhuma curadoria depende apenas de memória — um conjunto de testes unitários valida estruturalmente todo workflow V2 antes do merge.

---

## 3. Inventário Atual dos 32 Workflows Oficiais (`workflows/`)

### Já em V2 (2)
- `MiniMaxH3-TwoPass-V2` (`id: mmh3-twopass-v2`, `md: true`)
- `MiniMaxH3-TwoPass-R2VA` (`id: mmh3-twopass-r2va`, `md: true`)

### RunPod Cloud / Public Endpoints (10 — manter como graphless)
- `ChatterboxTurbo-TTS`, `FluxDev-T2I`, `FluxSchnell-T2I`, `InfiniteTalk-Lipsync`, `Kling26-MotionControl`, `MinimaxSpeech02-TTS`, `NanoBanana2-Edit`, `NanoBananaPro-Edit`, `Seedream4-T2I`, `ZImageTurbo-T2I`

### TTS Dedicados (2 — avaliar/manter contrato)
- `Audiobook-TTS`, `Qwen3-TTS`

### Workflows ComfyUI V1 para Curadoria & Migração (18 arquivos em 4 blocos)
- **Bloco 1 — LTX 2.5 (3):**
  - `LTX25-Director` (`ltx25-director`, `md: true`)
  - `LTX25-I2VA-T2VA` (`ltx-i2va-t2va`)
  - `LTX25-FL2VA` (`ltx-fl2va`)
- **Bloco 2 — Qwen 2.1 / Krea 2 / Pony (5):**
  - `QwenImage21-Turbo-Edit-Wildcards` (`qwen21-turbo`)
  - `QwenImage21-Turbo-T2I-Wildcards` (`qwen21-t2i-turbo`)
  - `QwenImageEdit21-Turbo-Wildcards` *(duplicata com mesmo `id: qwen21-turbo` — limpar/remover na curadoria)*
  - `Krea2-Turbo-Edit` (`krea2-edit`)
  - `Krea2-Turbo-T2I` (`krea2-t2i`)
  - `PimpMyPony-HiResFix-FaceDet` (`pimpmypony-hiresfix-facedet`)
- **Bloco 3 — MiniMax H3 (7):**
  - `MiniMaxH3-Image-Edit`, `MiniMaxH3-Image-Txt2Img`, `MiniMaxH3-Singularity-R2VA`, `MiniMaxH3-Turbo-I2VA`, `MiniMaxH3-Turbo-FL2VA`, `MiniMaxH3-Turbo-T2VA`, `MiniMaxH3-Director-Legacy` *(avaliar descontinuação ou substituição)*
- **Bloco 4 — Utilitários (2):**
  - `RelayVSR-x2-LTX`, `RelayVSR-x2-MiniMaxH3`

---

## 4. Checklist de Curadoria & Portão de Qualidade (`pytest`)

Todo workflow V2 homologado deve passar automaticamente por estas verificações:
- [ ] `schema_version == 2` e **zero** parâmetros `unmapped`.
- [ ] Todos os endereços `node:<id>:<widget>` existem no `.json` e todas as chaves de `option_patches` batem com `options`.
- [ ] Todos os checkpoints/LoRAs/VAEs referenciados no `.json` existem em `iviai-server/manifests/*.txt`.
- [ ] Todos os `class_type` customizados estão cobertos no `iviai-server/Dockerfile`.
- [ ] **Live Preview nativo:** remover nós `LTXPreviewOverride` / `NGH3Preview` redundantes (o `iviai-server` injeta `ModelPreviewOverrideKJ` + `taeltx2_3`/`taeh3`).
- [ ] **Saver único:** garantir apenas 1 nó de saída de vídeo (`PixaromaSaveVideo` ou `VHS_VideoCombine`) com FPS sincronizado ao pós-processamento (`24/25` vs `50`).
- [ ] **QwenVL:** usar `qwen35-9b-heretic-forge-Q6_K.gguf` com `keep_model_loaded: false`.
- [ ] **Auto Aspect:** quando houver `ComfyUI-PerfectVideoResolution` em workflow com imagem, `image1` deve estar conectado ao loader.
- [ ] **Guia `.md` (opcional/recomendado):** todos os blocos `forgehub-preset` válidos contra as opções do `.meta.json`.

---

## 5. Plano de Execução em 4 Fases

### Fase 1 — Contrato & Validador V2
- [ ] Criar suíte `tests/test_v2_workflows_contract.py` validando automaticamente os critérios da Seção 4 para qualquer workflow com `schema_version == 2`.
- [ ] Definir regra explícita de elegibilidade no catálogo (`schema_version == 2` ou `public_endpoint == true`).

### Fase 2 — Migração Assistida por Bloco
- [ ] **Bloco 1 (LTX 2.5):** converter `LTX25-Director`, `LTX25-I2VA-T2VA` e `LTX25-FL2VA` para V2, testar no pod e homologar.
- [ ] **Bloco 2 (Qwen 2.1 / Krea 2 / Pony):** converter, remover duplicata `QwenImageEdit21-Turbo-Wildcards`, testar no pod e homologar.
- [ ] **Bloco 3 (MiniMax H3):** converter os workflows ativos e decidir sobre `MiniMaxH3-Director-Legacy`.
- [ ] **Bloco 4 (Utilitários + TTS):** converter `RelayVSR-x2-*` e validar `Audiobook-TTS` / `Qwen3-TTS`.

### Fase 3 — Descontinuação do Runtime V1
- [ ] Filtrar a UI/catálogo padrão para exibir apenas workflows V2 homologados (+ `public_endpoint`).
- [ ] Remover o caminho `_ephemeral_v2` do `forgehub_backend/main.py` (retornando erro claro caso um V1 não migrado tente rodar).

### Fase 4 — Transpiler Exclusivo para Importação V1 → V2
- [ ] Manter `workflow_v1_transpiler.py` apenas no endpoint/fluxo de importação V1 (Workflow Studio / importação do ForgeHub), gerando `.meta.json` V2 + relatório de curadoria para revisão assistida.
