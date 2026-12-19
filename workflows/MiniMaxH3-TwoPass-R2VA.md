# MiniMax H3 Two-Pass R2VA

Documentação interativa do workflow **MiniMax H3 Two-Pass R2VA** (`id: mmh3-twopass-r2va`), voltado para geração de vídeo com áudio sincronizado em dois passes (draft + latent upscale 2D + refino).

> **Precisa de First + Last Frame (FL2VA)?** Este workflow ancora apenas o **Start Frame** (`frame_idx: 0`). Para ancorar também o **End Frame** (`frame_idx: -1`), utilize o workflow **MiniMax H3 Two-Pass V2 (R2VA / FL2VA)**.

---

## 1. Visão Geral e Arquitetura

1. **Condicionamento Base (`MiniMaxH3ReferenceToVideo`, nó `30`)**: executa o text encoder `qwen3vl_32b_heretic_minimax_h3_nvfp4` **uma única vez**, processando o prompt e as referências R2VA preenchidas (até 3 imagens, 1 vídeo e 1 áudio).
2. **Pass 1 — Draft (~0.4 MP)**: gera o latent áudio-visual inicial (`832×480` por padrão em 16:9) em 8 steps (`er_sde` + `sgm_uniform`). Quando `enable_i2v_guide` está ativo, ancora `start_image` no `frame_idx: 0` (nó `32`).
3. **Latent Upscaler 2D (`MinimaxH3LatentUpscalerNode2D`, nó `38`)**: separa vídeo e áudio, faz upscale 2D do latent de vídeo para `final_resolution` (ex.: `1344×768` ou até 2K `1920×1088`) com `minimax_h3_latent_upscaler_2d_conv_v1_fp16.safetensors` e reconecta o áudio.
4. **Pass 2 — Refino (Resolução Final)**: refina o vídeo em 4 steps (`denoise: 0.4`, `er_sde` + `beta`), reaplicando o guide de `start_image` na resolução final (nó `42`).
5. **Pós-processamento e Saída**: decodificação de vídeo e áudio, interpolação opcional **RIFE TensorRT 48fps** (quando desativado, ajusta automaticamente o output para `24fps`), **Film Grain** opcional e exportação em `VHS_VideoCombine`.

---

## 2. Modos de Operação

| Modo | Referências R2VA (`images`, `video`, `audio`) | `enable_i2v_guide` + `start_image` | Comportamento |
| :--- | :---: | :---: | :--- |
| **T2VA** | Vazios | Desligado | Geração puramente a partir do prompt. |
| **R2VA** | Preenchidos | Desligado | Usa `<Picture 1..3>`, `<Video 1>` e `<Audio 1>` como referências globais de identidade, estilo, movimento ou áudio. |
| **I2VA (Start Frame)** | Vazios | Ligado + imagem | Ancora o **primeiro frame** (`frame_idx: 0`) e gera o movimento e áudio a partir dele. |
| **Híbrido (R2VA + Start Frame)** | Preenchidos | Ligado + imagem | Combina referências globais R2VA com ancoragem exata do frame inicial. |

---

## 3. Referência de Parâmetros

### Prompt e Mídias
- **Prompt (`prompt`)**: descrição da cena, ação, câmera e áudio. Suporta wildcards `mmh3/`.
- **Reference images (`images`)**: até 3 imagens de referência R2VA, citadas no prompt como `<Picture 1>`, `<Picture 2>`, `<Picture 3>`.
- **Reference video (`video`)**: vídeo de referência opcional (`<Video 1>`).
- **Reference audio (`audio`)**: áudio de referência opcional (`<Audio 1>`).
- **Use Start Frame (`enable_i2v_guide`)**: ativa/desativa a ancoragem do frame inicial (`frame_idx: 0`).
- **Start Frame Image (`start_image`)**: imagem do frame inicial (visível quando `enable_i2v_guide` está ativo).

### Modelo, Duração e Resolução
- **Diffusion model (`unet_model`)**: `Sulphur3_10ErosMax_SingularityV2_TriPRISM_dmad_pdmd_realism_int8_convrot.safetensors` (padrão) ou `PRISM_DMAD_PDMD_int8.safetensors`.
- **Duration (`seconds`)**: `1–15s` (padrão `5s`).
- **Seed (`seed`)**: `-1` gera seed aleatória automaticamente.
- **Pass 1 Resolution (`pass1_resolution`)**: draft ~0.4 MP (`832x480 (16:9)`, `480x832 (9:16)`, `544x736 (3:4)`, `736x544 (4:3)`, `640x640 (1:1)`).
- **Pass 2 Final Resolution (`final_resolution`)**: resolução final (16:9, 9:16, 3:4, 4:3, 1:1 e variantes 2K como `1920x1088` e `1088x1920`).
- **Latent Upscaler Sharpness (`upscaler_sharpness`)**: `1` (mais fiel ao Pass 1) a `6` (mais nítido).

> **Importante sobre Aspect Ratio:** Mantenha a **mesma proporção** entre `pass1_resolution`, `final_resolution` e a imagem enviada em `start_image`.

### LoRA, Pós-Processamento e Avançados
- **Style LoRA (`enable_lora`)**: ativa `lora_name` (`mmh3-cinematic-lora-v2.safetensors` ou `h3_character_swap_v1.5.safetensors`) com força `lora_strength` (`0–2`, padrão `0.8`).
- **RIFE 48fps (`enable_rife`)**: padrão `true`. Quando desativado, o vídeo final sai em `24fps`.
- **Film Grain (`enable_film_grain`)**: padrão `true`, com intensidade `grain_intensity` (`0.01`).
- **Sigma Shift (`enable_sigma_shift`)**: padrão **`false`** — mantenha desligado para checkpoints `TriPRISM` e `PRISM`.
- **Pass 1 / Pass 2 (Advanced)**: `pass1_steps` (`8`), `pass1_sampler` (`er_sde`), `pass1_scheduler` (`sgm_uniform`); `pass2_steps` (`4`), `pass2_denoise` (`0.4`), `pass2_sampler` (`er_sde`), `pass2_scheduler` (`beta`).
- **Output**: `video_format` (`video/h264-mp4`, `h265-mp4`, `av1-webm`, `webm`) e `video_crf` (`19`, menor = melhor qualidade).

---

## 4. Boas Práticas de Prompting

### Em modo R2VA (Referências)
- Cite explicitamente `<Picture 1>`, `<Picture 2>`, `<Picture 3>` para vincular personagens, roupas ou cenários às imagens enviadas.
- Se enviar áudio ou vídeo, referencie `<Audio 1>` ou `<Video 1>` e descreva como eles devem se integrar à cena.

```prompt
<Picture 1> walks slowly down a rain-slicked neon street at night, looking over her shoulder toward the camera. Warm cinematic lighting, steady tracking shot, footsteps splashing softly in puddles, distant city hum.
```

### Em modo I2VA (Start Frame)
- Como o modelo já enxerga o frame inicial em `start_image`, **foque no que muda a partir dele**: ação, movimento de câmera, expressão e áudio ambiente.

```prompt
The camera slowly pushes in as she turns her head toward the window and smiles, wind gently rustling her hair. Soft ambient room tone, faint distant traffic, and quiet breathing.
```

---

## 5. Receitas Rápidas

Clique em **Aplicar Receita** para preencher os parâmetros automaticamente no formulário:

```forgehub-preset
{
  "label": "R2VA Cinemático (16:9)",
  "description": "Referências R2VA com LoRA cinematográfico v2 em 16:9.",
  "params": {
    "enable_i2v_guide": false,
    "enable_lora": true,
    "lora_name": "mmh3-cinematic-lora-v2.safetensors",
    "lora_strength": 0.8,
    "enable_sigma_shift": false,
    "pass1_resolution": "832x480 (16:9)",
    "final_resolution": "1344x768 (16:9)"
  }
}
```

```forgehub-preset
{
  "label": "I2VA — Start Frame (16:9)",
  "description": "Animação a partir de uma imagem inicial em start_image (16:9).",
  "params": {
    "enable_i2v_guide": true,
    "enable_sigma_shift": false,
    "pass1_resolution": "832x480 (16:9)",
    "final_resolution": "1344x768 (16:9)"
  }
}
```

```forgehub-preset
{
  "label": "R2VA Character Swap (9:16 Vertical)",
  "description": "Troca/consistência de personagem vertical com h3_character_swap_v1.5.",
  "params": {
    "enable_i2v_guide": false,
    "enable_lora": true,
    "lora_name": "h3_character_swap_v1.5.safetensors",
    "lora_strength": 0.8,
    "enable_sigma_shift": false,
    "pass1_resolution": "480x832 (9:16)",
    "final_resolution": "768x1344 (9:16)"
  }
}
```

```forgehub-preset
{
  "label": "T2VA Rápido (24fps sem RIFE)",
  "description": "Teste rápido apenas com texto, sem interpolação RIFE.",
  "params": {
    "enable_i2v_guide": false,
    "enable_rife": false,
    "enable_sigma_shift": false,
    "pass1_resolution": "832x480 (16:9)",
    "final_resolution": "1344x768 (16:9)"
  }
}
```
