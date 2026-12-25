# MiniMax H3 Two-Pass V2 (R2VA / FL2VA)

Documentação completa de uso do workflow unificado **MiniMax H3 Two-Pass V2** (`id: mmh3-twopass-v2`), composto pelos arquivos:
- Grafo ComfyUI (API): `workflows/MiniMaxH3-TwoPass-V2.json`
- Metadados ForgeHub (Schema v2): `workflows/MiniMaxH3-TwoPass-V2.meta.json`

---

## 1. Visão Geral e Arquitetura

O **MiniMax H3 Two-Pass V2** unifica em um único workflow todas as modalidades de geração de vídeo + áudio sincronizado do **MiniMax H3** (`T2VA`, `R2VA`, `I2VA`, `FL2VA` e **Híbrido R2VA + FL2VA**), mantendo o pipeline **Two-Pass** com Latent Upscaler 2D:

1. **Condicionamento Base (`MiniMaxH3ReferenceToVideo`, nó `30`)**:
   - Executa o text encoder `qwen3vl_32b_heretic_minimax_h3_nvfp4` **uma única vez**, processando o prompt e quaisquer referências R2VA preenchidas (até 3 imagens, 1 vídeo e 1 áudio).
2. **Pass 1 — Draft (~0.4 MP)**:
   - Gera o latent áudio-visual inicial (`832×480` por padrão em 16:9) em 8 steps (`er_sde` + `sgm_uniform`).
   - Se **Start Frame** e/ou **End Frame** estiverem habilitados, ancora o frame `0` (nó `32`) e/ou o frame `-1` (nó `40`) na resolução do Pass 1.
3. **Latent Upscaler 2D (`MinimaxH3LatentUpscalerNode2D`, nó `38`)**:
   - Separa o áudio do vídeo (`LTXVSeparateAVLatent`), faz upscale 2D do latent de vídeo para a resolução final (ex.: `1344×768` ou até 2K `1920×1088`) com `minimax_h3_latent_upscaler_2d_conv_v1_fp16.safetensors` e reconecta o áudio (`LTXVConcatAVLatent`).
4. **Pass 2 — Refino (Resolução Final)**:
   - Refina o vídeo na resolução final em 4 steps com `denoise: 0.4` (`er_sde` + `beta`).
   - Reaplica os guides de **Start Frame** (nó `42`) e/ou **End Frame** (nó `47`) diretamente na resolução final para preservar nitidez e fidelidade aos keyframes.
5. **Pós-processamento e Saída**:
   - Decodificação de vídeo e áudio (`VAEDecode` + `VAEDecodeAudio`).
   - Interpolação opcional **RIFE TensorRT 48fps** (`multiplier: 2`; quando desativado, o `frame_rate` final é dividido automaticamente por 2 para `24fps`).
   - **Film Grain** opcional (`grain_intensity: 0.01`).
   - Combinação final em `VHS_VideoCombine` (`H3_TwoPassV2_YYYY-MM-DD/HHMMSS`).

---

## 2. Modos de Operação (Como o Workflow Decide o Comportamento)

Não há um seletor manual de modo nem toggle separado para R2VA: o workflow se adapta **automaticamente** aos parâmetros preenchidos no momento da execução.

| Modo | Referências R2VA (`images`, `video`, `audio`) | `enable_start_frame` + `start_image` | `enable_end_frame` + `end_image` | Comportamento |
| :--- | :---: | :---: | :---: | :--- |
| **T2VA** (Texto → Vídeo + Áudio) | Vazios | Desligado | Desligado | Geração puramente a partir do prompt. |
| **R2VA** (Referência → Vídeo + Áudio) | Preenchidos | Desligado | Desligado | Usa `<Picture 1..3>`, `<Video 1>`, `<Audio 1>` como referências globais de identidade/estilo/áudio. |
| **I2VA** (Start Frame) | Vazios | Ligado + imagem | Desligado | Ancora o **primeiro frame** (`frame_idx: 0`) e gera o restante. |
| **FL2VA** (First + Last Frame) | Vazios | Ligado + imagem | Ligado + imagem | Ancora o **primeiro frame** (`frame_idx: 0`) e o **último frame** (`frame_idx: -1`), gerando a transição e o áudio entre eles. |
| **Last Frame Only** | Vazios | Desligado | Ligado + imagem | Ancora apenas o **último frame** (`frame_idx: -1`) como destino final. |
| **Híbrido (R2VA + FL2VA)** | Preenchidos | Ligado + imagem | Ligado + imagem | Combina referências globais R2VA (ex.: rosto/objeto/áudio) com ancoragem exata de primeiro e último frame. |

> **Nota técnica:** Slots de mídia deixados vazios são removidos automaticamente antes da execução pelo `patch_mode: "media_only"` (`_prune_unfed_loaders`), e os nós de guide desativados são removidos com rewire transitivo (`_bypass_nodes`), evitando custo extra de processamento.

---

## 3. Referência de Parâmetros

### 3.1. Prompt e Mídias

| Parâmetro | Chave (`key`) | Descrição |
| :--- | :--- | :--- |
| **Prompt** | `prompt` | Descrição da cena, ação, câmera e áudio. Suporta wildcards `mmh3/`. |
| **Reference images** | `images` | Até 3 imagens de referência R2VA, referenciadas no prompt como `<Picture 1>`, `<Picture 2>`, `<Picture 3>`. |
| **Reference video** | `video` | Vídeo de referência opcional R2VA (`<Video 1>`). |
| **Reference audio** | `audio` | Áudio de referência opcional R2VA (`<Audio 1>`). |
| **Use Start Frame** | `enable_start_frame` | Habilita a ancoragem do primeiro frame (`frame_idx: 0`). |
| **Start Frame Image** | `start_image` | Imagem do frame inicial (visível quando `enable_start_frame` está ativo). |
| **Use End Frame** | `enable_end_frame` | Habilita a ancoragem do último frame (`frame_idx: -1`). |
| **End Frame Image** | `end_image` | Imagem do frame final (visível quando `enable_end_frame` está ativo). |

### 3.2. Modelo, Duração e Resolução

| Parâmetro | Chave (`key`) | Padrão | Observações |
| :--- | :--- | :--- | :--- |
| **Diffusion model** | `unet_model` | `Sulphur3_10ErosMax_SingularityV2_TriPRISM_dmad_pdmd_realism_int8_convrot.safetensors` | Também suporta `PRISM_DMAD_PDMD_int8.safetensors`. Ambos suportam R2VA e FL2VA. |
| **Duration (seconds)** | `seconds` | `5` (1–15s) | Convertido internamente para frame count compatível com H3 (`round(a * 24)` alinhado a `mod 17 == 5`). |
| **Seed** | `seed` | `-1` | `-1` gera seed aleatória automaticamente. |
| **Pass 1 Resolution** | `pass1_resolution` | `832x480 (16:9)` | Draft ~0.4 MP. Opções: `832x480`, `480x832`, `544x736`, `736x544`, `640x640`. |
| **Pass 2 Final Resolution** | `final_resolution` | `1344x768 (16:9)` | Resolução final (16:9, 9:16, 3:4, 4:3, 1:1 e variantes 2K). |
| **Latent Upscaler Sharpness** | `upscaler_sharpness` | `1` (1–6) | `1` = mais fiel ao Pass 1; `6` = mais nítido/detalhado. |

> **Importante sobre Aspect Ratio:** Mantenha a **mesma proporção** entre `pass1_resolution`, `final_resolution` e as imagens enviadas em `start_image` / `end_image` para evitar cortes ou distorções.

### 3.3. LoRA e Pós-Processamento

| Parâmetro | Chave (`key`) | Padrão | Observações |
| :--- | :--- | :--- | :--- |
| **Style LoRA** | `enable_lora` | `false` | Ativa/desativa o nó `LoraLoaderModelOnly` (`5`). |
| **LoRA model** | `lora_name` | `mmh3-cinematic-lora-v2.safetensors` | Também inclui `h3_character_swap_v1.5.safetensors`. |
| **LoRA strength** | `lora_strength` | `0.8` (0–2) | Intensidade do LoRA no modelo. |
| **RIFE 48fps (TensorRT)** | `enable_rife` | `true` | Dobra o framerate de 24fps para 48fps. Se desligado, ajusta o output para 24fps. |
| **Film Grain** | `enable_film_grain` | `true` | Aplica grão sutil pós-RIFE. |
| **Film grain intensity** | `grain_intensity` | `0.01` (0–0.2) | Intensidade do grão. |

### 3.4. Parâmetros Avançados e Saída

- **Pass 1**: `pass1_steps` (`8`), `pass1_sampler` (`er_sde`), `pass1_scheduler` (`sgm_uniform`).
- **Pass 2**: `pass2_steps` (`4`), `pass2_denoise` (`0.4`), `pass2_sampler` (`er_sde`), `pass2_scheduler` (`beta`).
- **Sigma Shift (`enable_sigma_shift`)**: padrão **`false`** — deve permanecer desligado para checkpoints `TriPRISM` e `PRISM`.
- **Saída (`Output`)**: `video_format` (`video/h264-mp4`, `h265-mp4`, `av1-webm`, `webm`) e `video_crf` (`19`, menor = melhor qualidade).

---

## 4. Boas Práticas de Prompting

### Em modo FL2VA (First + Last Frame)
- **Não redescreva estaticamente** o que já está visível no First Frame e no Last Frame — o modelo já enxerga ambas as imagens. Redescrever detalhes estáticos costuma causar efeito de *crossfade* ou movimento artificial.
- **Descreva a transição**: foque em **ação, física, interação, expressão e movimento de câmera** que conectam o estado inicial ao estado final (ex.: *"The camera slowly pushes in as she turns her head toward the window and smiles, wind rustling her hair."*).
- Inclua também a **paisagem sonora** desejada (passos, respiração, ambiente, diálogo) para aproveitar a geração nativa de áudio.

### Em modo R2VA
- Use as tags `<Picture 1>`, `<Picture 2>`, `<Picture 3>` para vincular sujeitos, roupas ou cenários às imagens enviadas.
- Use `<Video 1>` e `<Audio 1>` quando enviar vídeo ou áudio de referência.

### Em modo Híbrido (R2VA + FL2VA)
- Use `images` (`<Picture 1..3>`) para reforçar a identidade de um personagem ou objeto que aparece durante a transição entre `start_image` e `end_image` (especialmente útil quando o personagem muda muito de ângulo entre o primeiro e o último frame).

---

## 5. Receitas Rápidas

### Receita 1: FL2VA Puro (First + Last Frame)
1. Deixe `images`, `video` e `audio` (R2VA) **vazios**.
2. Ative `enable_start_frame` e envie a imagem inicial em `start_image`.
3. Ative `enable_end_frame` e envie a imagem final em `end_image`.
4. Escolha `pass1_resolution` e `final_resolution` com o mesmo aspect ratio das imagens.
5. Escreva o prompt descrevendo o movimento e o áudio entre os dois frames.

### Receita 2: R2VA Puro (Comportamento Clássico)
1. Envie até 3 imagens em `images` (e opcionalmente `video` / `audio`).
2. Mantenha `enable_start_frame` e `enable_end_frame` **desligados**.
3. Referencie `<Picture 1>`, etc. no prompt.

### Receita 3: Híbrido (FL2VA com Consistência de Personagem)
1. Envie a foto de rosto/referência do personagem em `images` (`<Picture 1>`).
2. Ative `enable_start_frame` + `start_image` e `enable_end_frame` + `end_image`.
3. No prompt, cite `<Picture 1>` executando a ação de transição entre o frame inicial e o final.
