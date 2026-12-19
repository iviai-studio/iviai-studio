# MiniMax H3 Two-Pass V2 (R2VA / FL2VA)

Documentação completa de uso do workflow unificado **MiniMax H3 Two-Pass V2** (`id: mmh3-twopass-v2`).

---

## 1. Visão Geral e Arquitetura

O **MiniMax H3 Two-Pass V2** unifica em um único workflow todas as modalidades de geração de vídeo + áudio sincronizado do **MiniMax H3** (`T2VA`, `R2VA`, `I2VA`, `FL2VA` e **Híbrido R2VA + FL2VA**), mantendo o pipeline **Two-Pass** com Latent Upscaler 2D:

1. **Condicionamento Base (`MiniMaxH3ReferenceToVideo`, nó `30`)**: executa o text encoder `qwen3vl_32b_heretic_minimax_h3_nvfp4` **uma única vez**, processando o prompt e quaisquer referências R2VA preenchidas (até 3 imagens, 1 vídeo e 1 áudio).
2. **Pass 1 — Draft (~0.4 MP)**: gera o latent áudio-visual inicial (`832×480` por padrão em 16:9) em 8 steps (`er_sde` + `sgm_uniform`). Se **Start Frame** e/ou **End Frame** estiverem habilitados, ancora o frame `0` e/ou o frame `-1`.
3. **Latent Upscaler 2D (`MinimaxH3LatentUpscalerNode2D`, nó `38`)**: faz upscale 2D do latent de vídeo para a resolução final (ex.: `1344×768` ou até 2K `1920×1088`) preservando o áudio.
4. **Pass 2 — Refino (Resolução Final)**: refina o vídeo na resolução final em 4 steps (`denoise: 0.4`, `er_sde` + `beta`), reaplicando os guides de **Start Frame** e/ou **End Frame** na resolução final.
5. **Pós-processamento e Saída**: decodificação de vídeo e áudio, interpolação opcional **RIFE TensorRT 48fps** (quando desativado, ajusta automaticamente para `24fps`) e **Film Grain** opcional.

---

## 2. Modos de Operação

Não há seletor manual de modo nem toggle separado para R2VA: o workflow se adapta **automaticamente** aos parâmetros preenchidos no momento da execução.

| Modo | Referências R2VA (`images`, `video`, `audio`) | `enable_start_frame` + `start_image` | `enable_end_frame` + `end_image` | Comportamento |
| :--- | :---: | :---: | :---: | :--- |
| **T2VA** | Vazios | Desligado | Desligado | Geração puramente a partir do prompt. |
| **R2VA** | Preenchidos | Desligado | Desligado | Usa `<Picture 1..3>`, `<Video 1>`, `<Audio 1>` como referências globais. |
| **I2VA** | Vazios | Ligado + imagem | Desligado | Ancora o **primeiro frame** (`frame_idx: 0`) e gera o restante. |
| **FL2VA** | Vazios | Ligado + imagem | Ligado + imagem | Ancora o **primeiro frame** (`0`) e o **último frame** (`-1`), gerando a transição e o áudio entre eles. |
| **Last Frame Only** | Vazios | Desligado | Ligado + imagem | Ancora apenas o **último frame** (`-1`) como destino final. |
| **Híbrido (R2VA + FL2VA)** | Preenchidos | Ligado + imagem | Ligado + imagem | Combina referências globais R2VA com ancoragem exata de primeiro e último frame. |

> **Nota técnica:** Slots de mídia deixados vazios são removidos automaticamente antes da execução (`patch_mode: "media_only"`), evitando custo extra de processamento.

---

## 3. Referência de Parâmetros

### Prompt e Mídias
- **Prompt (`prompt`)**: descrição da cena, ação, câmera e áudio. Suporta wildcards `mmh3/`.
- **Reference images (`images`)**: até 3 imagens R2VA (`<Picture 1>`, `<Picture 2>`, `<Picture 3>`).
- **Reference video (`video`)** / **Reference audio (`audio`)**: opcionais R2VA (`<Video 1>`, `<Audio 1>`).
- **Use Start Frame (`enable_start_frame`)** + **Start Frame Image (`start_image`)**: ancora o frame inicial (`frame_idx: 0`).
- **Use End Frame (`enable_end_frame`)** + **End Frame Image (`end_image`)**: ancora o frame final (`frame_idx: -1`).

### Modelo, Duração e Resolução
- **Diffusion model (`unet_model`)**: `Sulphur3_10ErosMax_SingularityV2_TriPRISM_dmad_pdmd_realism_int8_convrot.safetensors` ou `PRISM_DMAD_PDMD_int8.safetensors`. Ambos suportam R2VA e FL2VA.
- **Duration (`seconds`)**: `1–15s` (padrão `5s`).
- **Pass 1 Resolution (`pass1_resolution`)**: draft ~0.4 MP (padrão `832x480 (16:9)`).
- **Pass 2 Final Resolution (`final_resolution`)**: resolução final (padrão `1344x768 (16:9)`).
- **Latent Upscaler Sharpness (`upscaler_sharpness`)**: `1` (fiel ao Pass 1) a `6` (mais nítido).
- **Sigma Shift (`enable_sigma_shift`)**: padrão **`false`** — mantenha desligado para checkpoints `TriPRISM` e `PRISM`.

> **Importante sobre Aspect Ratio:** Mantenha a **mesma proporção** entre `pass1_resolution`, `final_resolution` e as imagens enviadas em `start_image` / `end_image` para evitar cortes ou distorções.

---

## 4. Boas Práticas de Prompting

### Em modo FL2VA (First + Last Frame)
- **Não redescreva estaticamente** o que já está visível no First Frame e no Last Frame — o modelo já enxerga ambas as imagens. Redescrever detalhes estáticos costuma causar efeito de *crossfade*.
- **Descreva a transição**: foque em **ação, física, expressão e movimento de câmera** que conectam o estado inicial ao final, além da paisagem sonora desejada.

Exemplo de prompt para **FL2VA**:

```prompt
The camera executes a slow, smooth push-in as she turns her head toward the window and smiles, wind gently rustling her hair. Soft ambient room tone, faint distant traffic, and quiet breathing.
```

### Em modo R2VA
- Use as tags `<Picture 1>`, `<Picture 2>`, `<Picture 3>` para vincular sujeitos, roupas ou cenários às imagens enviadas, e `<Video 1>` / `<Audio 1>` quando enviar vídeo ou áudio.

Exemplo de prompt para **R2VA**:

```prompt
<Picture 1> walks slowly down a rain-slicked neon street at night, looking over her shoulder toward the camera. Steady tracking shot, footsteps splashing softly in puddles, distant city hum.
```

---

## 5. Receitas Rápidas

Clique em **Aplicar Receita** para preencher os parâmetros automaticamente no formulário:

```forgehub-preset
{
  "label": "FL2VA Puro (16:9)",
  "description": "First + Last Frame sem referências R2VA. Envie start_image e end_image em 16:9.",
  "params": {
    "enable_start_frame": true,
    "enable_end_frame": true,
    "enable_sigma_shift": false,
    "pass1_resolution": "832x480 (16:9)",
    "final_resolution": "1344x768 (16:9)"
  }
}
```

```forgehub-preset
{
  "label": "R2VA Puro (16:9)",
  "description": "Comportamento clássico com <Picture 1..3>, <Video 1> e <Audio 1>. Deixe Start/End Frame desligados.",
  "params": {
    "enable_start_frame": false,
    "enable_end_frame": false,
    "enable_sigma_shift": false,
    "pass1_resolution": "832x480 (16:9)",
    "final_resolution": "1344x768 (16:9)"
  }
}
```

```forgehub-preset
{
  "label": "Híbrido R2VA + FL2VA (9:16 Vertical)",
  "description": "FL2VA vertical com consistência extra de personagem via <Picture 1> em images.",
  "params": {
    "enable_start_frame": true,
    "enable_end_frame": true,
    "enable_sigma_shift": false,
    "pass1_resolution": "480x832 (9:16)",
    "final_resolution": "768x1344 (9:16)"
  }
}
```
