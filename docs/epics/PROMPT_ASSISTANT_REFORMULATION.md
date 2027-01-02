# Reformulação do Assistente de Prompt — Consolidação de Estudos

- **Status:** Em elaboração (consolidação de estudos e prompts)
- **Criado em:** 2026-12-26
- **Objetivo:** Centralizar comparativos técnicos, análises de modelos, ideias de UX/arquitetura e resultados de múltiplos estudos para embasar a decisão de como modificar e evoluir o **Assistente de Prompt (Prompt Assist)** no IVIai Studio.

---

## 1. Panorama Atual no IVIai Studio (Estado Base)

Hoje o ecossistema de assistência, tradução e aprimoramento de prompts no IVIai Studio é dividido em **quatro frentes desconectadas**:

1. **Prompt Assistant conversacional (`ChatDrawer`, `Alt+C`):**
   - Interface lateral acessível por `Alt+C` (`ChatDrawer.tsx`).
   - Endpoints de backend: `/chat`, `/chat/actions`, `/chat/models`, `/chat/provider-models` (`chat_proxy.py`).
   - Configuração em `SettingsDialog.tsx` (`chat_llm_url`, `chat_llm_model`, `chat_llm_key`).
2. **Aprimorar inline no Workflow (`RecipeForm.tsx`):**
   - Botão manual **Aprimorar** no cabeçalho do campo de prompt (`POST /prompt/enhance` → `prompt_enhancer.py` → `chat_proxy.py`).
   - Utiliza exclusivamente o **Prompt Assist LLM** (`chat_llm_url` / `chat_base_url`).
3. **Tradutor de Prompts + Descrever (QwenVL) (`PromptTranslatorView.tsx`, `Alt+T`):**
   - Tradução bidirecional (`POST /translate` → `translator.py`) com 4 provedores (`google_free`, `google_cloud`, `gemini`, `llm`).
   - **ADR-026:** Botão **Descrever (QwenVL)** (`POST /translator/describe-image`) dispara um `prompt_graph` mínimo de 3 nós (`LoadImage` → `QwenVL_Unified` → `PixaromaShowText`) no RunPod usando `GGUF: Qwen3.8-27B-Heretic-RVN-Q4_K_M.gguf`.
4. **Reescrita automática na submissão do Job (`Enhancer` card no `RecipeForm.tsx`):**
   - Seletor no formulário de geração: `off` | `qwenvl` | `prompt_assist` (com padrão definido por `enhancer_default_engine`).
   - Em `qwenvl`, a reescrita ocorre no worker RunPod durante o job (`QwenVL_Unified`); em `prompt_assist`, ocorre no backend antes do enfileiramento (`main.py` → `enhance_prompt()`), forçando `enhance=False` no job remoto.
   - **ADR-025:** Todos os 17 workflows oficiais e o `LTX25-Director.json` foram padronizados em `GGUF: Qwen3.8-27B-Heretic-RVN-Q4_K_M.gguf` (pareado com `mmproj-Qwen3.8-27B-BF16.gguf`) e `keep_model_loaded: false` obrigatório para evitar OOM em GPUs de 24 GB.
5. **Histórico de Migração:**
   - O modelo anterior nos workflows era o `Qwen.5-9B-The-Defiant-Fable-Uncnr-Heretic-NEO-MAX-Q6_K.gguf`, substituído pelo `Qwen3.8-27B-Heretic-RVN-Q4_K_M.gguf` em busca de maior fidelidade visual e menor taxa de recusas.

---

## 2. Estudo 01 — Comparativo de Modelos: `huchukato/qwen35-9b-heretic-forge-GGUF` vs. `Qwen3.8-27B-Heretic-RVN-Q4_K_M`

### 2.1 Origem e Linhagem

- **`huchukato/qwen35-9b-heretic-forge-GGUF`**
  - **Base:** Fine-tune **QLoRA** (rank 32 / alpha 64 em todas as projeções lineares) sobre o `Qwen3.5-9B The Defiant Fable Uncensored Heretic NEO-MAX` (DavidAU).
  - **Dados de treino:** ~4.200 exemplos (~3.900 saídas destiladas de um modelo professor de 27B + >400 *gold samples* escritos manualmente).
  - **Foco:** Modelo backend padrão do **ForgeHub** e **ComfyUI-QwenVL-Mod**, especializado em *prompt enhancement*, workflows de **Director AI** (`/ng/analyze` e `/ng/build_plan` para MiniMax H3, Qwen Image 2.1 e LTX 2.5), sintaxe nativa de **wildcards** (`{option|list}`) e respostas em **JSON estrito** (sem cercas markdown nem preâmbulos).
  - **Quantizações disponíveis (+ `mmproj`):** `Q8_0` (~9,5 GB), `Q6_K` (~7,4 GB), `Q5_K_M` (~6,5 GB), `Q4_K_M` (~5,7 GB) e `Q3_K_M` (~4,7 GB).

- **`Qwen3.8-27B-Heretic-RVN-Q4_K_M` (Atual no IVIai)**
  - **Base:** `Qwen3.8-27B` denso multimodal (geração Qwen 3.8), com abliteração **Heretic RVN** (`0bserverx`, dupla passagem de refinação sobre base ARA para reduzir recusas mantendo baixa divergência KL) + `mmproj-Qwen3.8-27B-BF16.gguf`.
  - **Foco:** Modelo generalista de alta capacidade para visão, raciocínio, descrição detalhada de imagens (`IMG › Detailed`) e seguimento de instruções complexas.
  - **Tamanho / VRAM:** ~15,4–16,8 GB no arquivo `Q4_K_M` (+ `mmproj` BF16), consumindo ~17–22 GB de VRAM em execução.

### 2.2 Tabela Comparativa

| Critério | `huchukato/qwen35-9b-heretic-forge-GGUF` | `Qwen3.8-27B-Heretic-RVN-Q4_K_M` (Atual) |
| :--- | :--- | :--- |
| **Base / Geração** | Qwen 3.5 (9B denso, VLM) — QLoRA *Heretic Forge* | Qwen 3.8 (27B denso, VLM) — *Heretic RVN* |
| **Especialização** | **Alta** para ForgeHub, MiniMax H3, LTX 2.5, Qwen Image, wildcards `{a\|b}` e JSON estrito | **Generalista de alta capacidade** (visão, raciocínio e descrição rica) |
| **Tamanho do GGUF** | ~5,7 GB (`Q4_K_M`), ~7,4 GB (`Q6_K`), ~9,5 GB (`Q8_0`) + `mmproj` | ~15,4–16,8 GB (`Q4_K_M`) + `mmproj` BF16 |
| **VRAM necessária** | ~6–11 GB (conforme quantização) | ~17–22 GB (exige `keep_model_loaded: false` em GPUs de 24 GB) |
| **Velocidade / Cold Start** | Muito mais rápido no Serverless e ~2–3× mais ágil na geração | Mais lento no cold start de Serverless e na geração de tokens |
| **Fidelidade visual / raciocínio** | Boa para um 9B (reforçada por destilação de 27B), porém limitada pelo porte de 9B | **Superior** — melhor leitura de detalhes finos, iluminação, composição, OCR e coerência espacial |
| **Controle de recusas** | Baixa taxa de recusa (base *Heretic NEO-MAX*) | Quase zero recusas (dupla passagem *RVN* com baixa divergência KL) |
| **Aderência a JSON / Wildcards** | **Nativa por fine-tune** (JSON puro e `{option\|list}`) | Muito boa pela capacidade do 27B, mas depende de *system prompt* e limpeza de `<think>`/aspas |

### 2.3 Vantagens e Desvantagens no Contexto do IVIai

#### `huchukato/qwen35-9b-heretic-forge-GGUF`
- **Vantagens:**
  - Muito mais leve em disco, VRAM e custo/tempo de *cold start* em RunPod Serverless.
  - Roda com folga em GPUs menores (12–16 GB) ou localmente (Ollama / `llama.cpp`) para o Prompt Assist.
  - Menor risco de OOM quando mantido residente na VRAM durante sessões interativas.
  - Treinado sob medida para os padrões do ForgeHub (MiniMax H3, LTX 2.5, Qwen Image), wildcards `{a|b}` e JSON estrito para fluxos de Director.
  - Permite usar quantizações maiores (`Q6_K` ou `Q8_0`) com perda mínima de qualidade.
- **Desvantagens:**
  - Capacidade visual e semântica bruta inferior ao 27B na descrição de cenas complexas, múltiplos sujeitos e detalhamento fino (`Describe (QwenVL)`).
  - Risco de *overfitting* de domínio fora dos padrões do ForgeHub (ex.: tradução complexa ou instruções muito abertas).
  - Geração anterior (`Qwen 3.5`), sem as melhorias de pós-treino e estabilidade do modo *thinking* do `Qwen 3.8`.

#### `Qwen3.8-27B-Heretic-RVN-Q4_K_M`
- **Vantagens:**
  - Qualidade superior em visão e *Image-to-Prompt* (`Describe (QwenVL)`, I2V, Image Edit, catalogação).
  - Geração mais recente (`Qwen 3.8`), com melhor seguimento de instruções longas, controle de raciocínio e menor tendência a loops repetitivos.
  - Abliterado com dupla refinação (`RVN`), praticamente sem recusas.
  - Versatilidade como modelo único para tarefas gerais e visão pesada.
- **Desvantagens:**
  - Pesado em VRAM (~17–22 GB), exigindo GPUs de 24 GB+ e `keep_model_loaded: false` (recarregamento frequente).
  - Cold start e latência maiores no Serverless (inclusive motivando uso assíncrono em vez de `/runsync` na ADR-026).
  - Não possui as convenções específicas do ForgeHub embutidas nos pesos; depende de *system prompts* e pós-processamento.
  - Limitado a `Q4_K_M` em GPUs de 24 GB (sem margem para `Q6_K`).

### 2.4 Cenários Recomendados (Síntese)

- **Manter `Qwen3.8-27B-Heretic-RVN-Q4_K_M`:** quando a prioridade for qualidade máxima de descrição visual (`Describe (QwenVL)`, I2V, Image Edit) em GPUs de 24 GB+.
- **Adotar `qwen35-9b-heretic-forge-GGUF` (`Q6_K` ou `Q8_0`):** quando a prioridade for velocidade, baixo custo/cold start, execução local ou em GPUs de 16 GB, e uso intensivo de wildcards `{a|b}` e JSON estrito para Director.
- **Arquitetura Híbrida:** usar `qwen35-9b-heretic-forge` (`Q6_K`) como motor rápido/local do **Prompt Assist** (chat, refino de prompt, wildcards e planejamento) e manter `Qwen3.8-27B-Heretic-RVN` no RunPod para **visão pesada** (`Describe (QwenVL)` e workflows de I2V/Edit).

---

## 3. Estudo 02 — Auditoria e Cruzamento dos 4 Recursos Atuais

### 3.1 Tabela Comparativa das 5 Superfícies / Pontos de Entrada

| Superfície | Endpoint / Módulo | Motor(es) Suportados | Contexto do Workflow Usado | Imagens & Resize | Proteção de Wildcards / Tokens | Configurações que Afetam | Ação na UI |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Aprimorar (Workflow — botão inline)** | `POST /prompt/enhance` (`prompt_enhancer.py`) | Apenas Prompt Assist LLM (`chat_llm_url` / `chat_base_url`) | `meta`, `vl_preset`, `seconds`, `camera_tag`, `style`, `:style_tag` | Sim (todas de `imageSlots`, até `max_chat_images`), **sem resize** (`_resolve_chat_images`) | **Não** (expande `_expand_wildcards` antes do LLM, destruindo `__tag__`) | `chat_llm_*`, `enhancer_send_images`, `max_chat_images` (ignora `enhancer_default_engine`) | **Substitui** o campo de prompt |
| **Descrever (QwenVL) (Tradutor)** | `POST /translator/describe-image` (`translator.py`) | Apenas RunPod `QwenVL_Unified` (`Qwen3.8-27B-Heretic`) | Apenas `workflow_id` para resolver `endpoint_id` (ignora `vl_preset`, `seconds`, `camera_tag`, `style`) | Sim (1 imagem selecionada), **com resize** (`1024px` JPEG q85) | N/A (não lê o prompt atual) | `runpod_endpoint_id`, `runpod_api_key` (ignora `enhancer_*`) | **Anexa** ao `englishText` |
| **Traduzir (Tradutor)** | `POST /translate` (`translator.py`) | `google_free`, `google_cloud`, `gemini`, `llm` | Nenhum (apenas texto + idioma) | Opcional em `gemini`/`llm` (até 2 imagens, **com resize** `1024px`) | **Sim** (`protect_prompt_tokens` / `restore_prompt_tokens`) | `translator_provider`, `translator_native_lang`, `translator_gemini_*`, `translator_google_cloud_key`, `chat_llm_*` | Atualiza o lado oposto (Nativo ↔ Inglês) |
| **Reescrita Automática no Job (card Enhancer)** | `POST /execute` (`main.py` / worker RunPod) | `off` \| `qwenvl` (remoto no worker) \| `prompt_assist` (pré-execução) | Completo (`meta`, `vl_preset`, `seconds`, `camera_tag`, `style`, `:style_tag`) | Em `prompt_assist`: sem resize; em `qwenvl`: imagens do job no worker | Expande wildcards antes do `prompt_assist` / job | `enhancer_default_engine`, `enhancer_send_images`, `chat_llm_*`, `runpod_*` | Transparente (aplicado na execução do job) |
| **Prompt Assistant (`ChatDrawer`, `Alt+C`)** | `POST /chat` (`chat_proxy.py`) | Apenas Prompt Assist LLM (`chat_llm_url` / `chat_base_url`) | Apenas `workflow_id` para escolher `_system_prompt` | **Não envia** imagens nem parâmetros do workflow | **Não** | `chat_llm_*` / `chat_base_url` | Botão *"Usar como prompt"* (extração via `extractPrompt`) |

### 3.2 Gaps e Bugs Concretos Encontrados no Código

1. **Motores desconectados entre telas:** Quem não configura LLM externo não vê o botão *Aprimorar* mesmo tendo RunPod + QwenVL ativos; quem só usa LLM ou Gemini (no Tradutor) não consegue usar *Descrever* sem RunPod.
2. **`enhancer_default_engine` subutilizado:** A preferência global hoje define apenas o estado inicial do card *Enhancer* no `RecipeForm`, sendo ignorada por *Aprimorar*, *Descrever* e *Chat (`Alt+C`)*.
3. **Risco de duplo aprimoramento:** Clicar em *Aprimorar* no `RecipeForm` reescreve o prompt no formulário, mas o card *Enhancer* continua em `qwenvl` ou `prompt_assist`, fazendo o job aprimorar o prompt **uma segunda vez** ao gerar.
4. **Bug em `RecipeForm.tsx` (`handlePreviewEnhance`):** Lê o texto usando `primaryPromptKey(parameters)`, mas grava o retorno sempre em `setValue("prompt", res.enhanced_prompt)` — descartando o resultado em workflows cuja chave primária não seja `"prompt"`.
5. **Inconsistência no tratamento de imagens:** `/prompt/enhance` usa `_resolve_chat_images` (envia PNG/JPEG cru em base64, arriscando estouro de payload/tokens), enquanto `translator.py` redimensiona para `1024px` JPEG q85; já o `ChatDrawer` não envia imagens nem parâmetros.
6. **Wildcards destruídos no preview:** `/prompt/enhance` executa `_expand_wildcards` antes de enviar ao LLM, substituindo `__wildcards__` editáveis do usuário por texto fixo, apesar de `translator.py` já implementar `protect_prompt_tokens` / `restore_prompt_tokens`.
7. **Fragmentação de *system prompts* e limpeza de saída:** Existem 2 geradores distintos de *system prompt* (`prompt_enhancer.py` vs. `chat_proxy.py`) e 3 funções separadas de limpeza (`clean_enhanced_prompt`, `_clean_qwenvl_description` e `extractPrompt` em `ChatDrawer.tsx`).

---

## 4. Estudo 03 — Proposta de Unificação (Modelos, Backend e UX)

### 4.1 Padronização de Provedores e Roteamento de Modelos (Cruzamento com Estudo 01)

Separar o **Catálogo de Provedores Configurados** (OpenAI-compatible / Ollama / OpenRouter, Gemini API, RunPod QwenVL, Google Translate) dos **Papéis de Uso (Model Routing)**:

- **Tradução:** `google_free` / `google_cloud` / `gemini` / `llm`.
- **Prompt Assist, Aprimorar & Chat (`Alt+C`):** modelo rápido e aderente a estrutura/wildcards — ex.: `huchukato/qwen35-9b-heretic-forge-GGUF` (`Q6_K`/`Q8_0` local via Ollama/`llama.cpp`), LLM OpenAI-compatible ou Gemini.
- **Visão Pesada, Descrever & Enhancer Remoto no Job:** VLM de alta capacidade — `Qwen3.8-27B-Heretic-RVN-Q4_K_M` no RunPod (tornando o nome do modelo configurável em Settings em vez de hardcoded em `translator.py`) ou VLM multimodal configurado.

### 4.2 Serviço Unificado no Backend (`prompt_enhancer.py`)

Unificar `/prompt/enhance` e `/translator/describe-image` (mantendo o segundo como alias retrocompatível) sob dois eixos ortogonais:

- **Intenção (`mode`):** `describe` (imagem → texto, funciona com prompt vazio) | `enhance` (texto + contexto → prompt aprimorado) | `auto` (`describe` se prompt vazio + imagem; senão `enhance`).
- **Motor (`engine`):** `auto` (segue `enhancer_default_engine` com fallback) | `qwenvl` | `prompt_assist` | `gemini`.
- **Grafo `QwenVL_Unified` generalizado:** mover `build_qwenvl_describe_graph` de `translator.py` para `prompt_enhancer.py` e suportar também `mode="enhance"` injetando os parâmetros reais do workflow (`vl_preset`, `camera_tag`, `duration`, `prompt` e imagens).
- **Higiene compartilhada:** resize padronizado (`max_image_pixels`), proteção/restauração de tokens (`__wildcards__`, `<lora:...>`, pesos) no modo preview, fonte única de *system prompts* compartilhada com `chat_proxy.py` e limpeza única via `clean_enhanced_prompt`.

### 4.3 Coerência de UX nas 4 Superfícies

- **Workflow (`RecipeForm.tsx`):**
  - *Aprimorar* disponível sempre que houver qualquer motor configurado (`Prompt Assist`, `RunPod QwenVL` ou `Gemini`), respeitando o motor selecionado no card *Enhancer* (com badge discreto) e permitindo clique com prompt vazio quando houver imagem (`mode="auto"`).
  - Corrigir escrita para `setValue(primaryPromptKey(parameters), res.enhanced_prompt)` e sinalizar/prevenir duplo aprimoramento após uso manual.
- **Tradutor (`PromptTranslatorView.tsx`):**
  - Renomear *Descrever (QwenVL)* para *Descrever* (usando o motor ativo) e adicionar botão *Aprimorar* no cabeçalho do prompt em inglês consumindo o mesmo contexto do workflow (`workflowId`, `parameters`, `values`, `imageSlots`).
  - Oferecer sincronização opcional `EN → Nativo` após aprimorar/descrever e Undo de 1 nível (além de controle *Substituir* vs. *Anexar*).
- **Prompt Assistant (`ChatDrawer.tsx`, `Alt+C`):**
  - Receber contexto opcional do workflow (prompt atual, parâmetros relevantes e mídias anexadas com toggle de visão), compartilhar os mesmos *system prompts* e oferecer ações diretas (*Substituir*, *Anexar*, *Abrir no Tradutor*).
- **Configurações (`SettingsDialog.tsx`):**
  - Centralizar provedores/chaves de IA em uma seção única e mapear o motor padrão por papel (incluindo modelo QwenVL configurável).

---

## 5. Matriz de Decisão e Questões em Aberto

Antes de implementar a reformulação do Assistente de Prompt, responder:

1. **Arquitetura de Modelos:** Seguiremos com modelo único ou abordagem híbrida (modelo leve/especializado como `qwen35-9b-heretic-forge` para Prompt Assist/Aprimorar/Chat + `Qwen3.8-27B-Heretic-RVN` no RunPod para visão pesada)?
2. **Papel de cada superfície na UI:** Como dividir claramente as responsabilidades entre `ChatDrawer` (`Alt+C`), `PromptTranslatorView` (`Alt+T`) e o Enhancer inline do `RecipeForm`?
3. **Execução (Local vs. RunPod vs. APIs externas):** O novo Assistente de Prompt deve priorizar execução local (`Ollama` / `llama.cpp`), worker dedicado no RunPod, ou manter provedores OpenAI-compatible + Gemini configuráveis?
4. **Capacidades estruturadas:** O Assistente passará a gerar/editar wildcards `{a|b}` e planos JSON de Director diretamente para os workflows do IVIai Studio?
5. **Política anti-duplo-aprimoramento:** Após clicar em *Aprimorar* manualmente no `RecipeForm`, o card *Enhancer* deve alternar automaticamente para `Off` ou apenas exibir um aviso visual?
6. **Unificação de credenciais em Settings:** A chave Gemini já configurada para o Tradutor deve ser reaproveitada automaticamente como motor opcional no *Aprimorar*, *Descrever* e *Chat (`Alt+C`)*?
7. **Wildcards no preview vs. submissão:** O botão *Aprimorar* deve preservar `__wildcards__` editáveis (via `protect_prompt_tokens`) deixando a expansão apenas para a submissão do job?
8. **Contexto padrão no `ChatDrawer` (`Alt+C`):** O chat deve enviar automaticamente o prompt atual, parâmetros do workflow e imagens anexadas (com toggle), ou apenas quando o usuário solicitar?

---

## 6. Decisões Consolidadas & Plano de Execução (Etapas A–D)

Decisões confirmadas para execução na branch `feat/prompt-enhancer-reformulation` (com pausa dos Blocos 2–4 de migração V2 até conclusão):

- **Etapa A — Simplificação do Runtime QwenVL:**
  - O card `APRIMORADOR (QWENVL)` passa a ser um **interruptor simples (`Ligado`/`Desligado`)** exclusivo do worker RunPod (`QwenVL_Unified` / `LTXDirector`), exibindo `ENHANCER PRESET` quando ligado.
  - Removida a opção `Assistente de Prompt (LLM)` do runtime de submissão (`/execute`) e removida a configuração `MOTOR PADRÃO DO APRIMORADOR` (`enhancer_default_engine`) de Settings.
  - Ao aplicar o botão manual `Aprimorar`, o toggle `APRIMORADOR (QWENVL)` é desligado automaticamente (com aviso sutil) para evitar duplo aprimoramento; corrigida também a gravação via `primaryPromptKey(parameters)`.
- **Etapa B — Execução Assíncrona Segura + Bandeja "Antes vs. Depois":**
  - Hook/estado `usePromptEnhancer` indexado por `(workflowId, targetKey)` com `AbortController`, cronômetro em tempo real, detecção de conflito caso o usuário edite o campo durante a espera, Bandeja de Revisão (`Original` vs. `Aprimorado`), pílula `↶ Original / Restaurar` pós-aplicação e guarda no botão `Executar`.
  - Proteção de `__wildcards__` via `protect_prompt_tokens` / `restore_prompt_tokens` e resize `1024px` das imagens enviadas ao `/prompt/enhance`.
- **Etapa C — Aprimoramento Granular e Global no Storyboard:**
  - Aprimoramento por cena (`Scene #N` com contexto somente-leitura do `Global prompt`, cenas vizinhas e keyframe) e aprimoramento global estruturado em JSON (`Global prompt` + todas as cenas) no `DirectorStoryboardEditor`.
- **Etapa D — Unificação com o Estúdio de Prompt / Tradutor (`Alt+T`):**
  - Incorporar a ação `Aprimorar` + tradução reversa de conferência (`EN → idioma nativo`) dentro de `PromptTranslatorView.tsx`, sincronizando o texto pré-aprimoramento com `PromptTranslation` no histórico de jobs.
