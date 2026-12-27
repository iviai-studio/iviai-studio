# LTX 2.5 Director

Documentação completa de uso do workflow **LTX 2.5 Director** (`id: ltx25-director`).

---

## 1. Visão Geral e Arquitetura

O **LTX 2.5 Director** permite gerar vídeos longos e multi-cena com **áudio nativo sincronizado** em um único passe, combinando múltiplos keyframes e prompts por segmento em uma linha do tempo unificada:

1. **Timeline & Enhancer (`LTXDirector`, nó `724`)**: monta a linha do tempo com até **12 keyframes** (`images`), distribui a duração total (`seconds`) ou customizada (`segment_seconds`) entre as cenas e, quando `enhance` está ligado, expande o prompt global + prompts por cena usando o modelo nativo `Qwen3.5-9B-Heretic-Forge` (`LTX › Director`).
2. **Condicionamento e Difusão LTX 2.5 22B Distilled**: usa `gemma4-12b-uncensored-heretic-ltx2.5` + `ltx-2.5-22b-distilled-transformer-comfy-int8-convrot` com `LTXVLatentUpsampler` 2x e `AudioVAE` nativo.
3. **Pós-processamento Unificado (`ForgeEnhance`, nó `728`)**:
   - **RelayVSR x2** (`relayvsr_x2_lightx2v_int8_convrot` + `relayvsr_flash_vae_x2_fp32`) para upscale 2x rápido.
   - **RIFE v4.26** (`rife_v4.26.safetensors` em PyTorch puro, sem rebuild de engine TensorRT por GPU) para interpolação a **50 fps**.
4. **Live Preview e Saída**: o Live Preview é controlado nativamente pelo botão **Live Preview** na barra superior do IVIai Studio (via `ModelPreviewOverrideKJ` + `taeltx2_3`), e a exportação MP4 com áudio é feita via `PixaromaSaveVideo`.

---

## 2. Modos de Operação

O comportamento do **LTX 2.5 Director** se adapta automaticamente ao número de imagens (`images`) e segmentos (`segments`) informados:

| Modo | Keyframes (`images`) | Segmentos (`segments`) | Comportamento |
| :--- | :---: | :---: | :--- |
| **Storyboard Multi-Cena** | 2 a 12 imagens | `cena 1 \| cena 2 \| ...` | Cada imagem ancora um segmento na timeline; `LTXDirector` gera a transição e o áudio contínuo entre todas as cenas. |
| **Pose Loop (A→B→C→B→A)** | Poses fechando em `A` | Opcional (`\|` separado) | Substituto do antigo `LTX25-Loop-ABCBA`: envie as poses na ordem desejando o retorno à pose inicial no último slot (ex.: `A, B, C, B, A`). |
| **I2VA Longo (1 keyframe)** | 1 imagem | Prompt único | Ancora o frame inicial e gera um vídeo longo (`10–20s+`) a partir do prompt global. |
| **T2VA Multi-Cena / Longo** | Vazio (0 imagens) | Prompt global e/ou `\|` | Geração puramente a partir de texto, com evolução temporal guiada pelos segmentos. |

---

## 3. Referência de Parâmetros

### Prompt, Segmentos e Keyframes
- **Global prompt (`prompt`)**: descreve o estilo visual, iluminação, clima e trilha sonora/áudio global da sequência. Suporta wildcards `ltx/`.
- **Segment prompts (`segments`)**: prompts individuais para cada cena, separados por `|` (ex.: `she walks onto the beach | she smiles at the camera | waves crash at sunset`).
- **Keyframe stills (`images`)**: até **12 imagens** em ordem cronológica (uma por segmento).
- **Seconds per segment (`segment_seconds`)**: lista separada por vírgulas (ex.: `3,4,3`). Se vazio, divide `Total duration` igualmente entre os segmentos.
- **Total duration (`seconds`)**: duração total do vídeo em segundos (padrão `10s`).

### Enhancer QwenVL
- **QwenVL enhance (`enhance`)**: `on` (recomendado) ou `off`.
- **Enhancer preset (`vl_preset`)**:
  - `LTX › Director` (padrão — otimizado para continuidade multi-cena e áudio).
  - `LTX › SFW T2V` / `LTX › NSFW T2V`.

### Pós-processamento, Resolução e FPS
- **Mode (`post_processing`)**:
  - `Passthrough - passthrough`: saída direta da difusão (ideal para rascunhos rápidos).
  - `Upscale x2 - upscale`: aplica apenas **RelayVSR x2**.
  - `RIFE 50fps - rife`: aplica apenas interpolação **RIFE v4.26** (25 → 50 fps).
  - `Upscale + RIFE - upscale_rife` (padrão): aplica **RelayVSR x2 + RIFE 50fps**.
- **Resolution (`image_size`)**: `1376x768 (16:9)` (padrão), `768x1376 (9:16)`, `960x960 (1:1)` ou `1152x768 (3:2)`.
- **FPS (`fps`)**: `25` (padrão, nativo LTX 2.5) ou `24`.

> **Importante sobre Aspect Ratio:** Escolha uma `Resolution` com a mesma proporção dos keyframes enviados em `images` para evitar cortes indesejados.

---

## 4. Boas Práticas de Prompting

- Use o **Global prompt** para travar **estilo, câmera, iluminação e áudio ambiente**, e o **Segment prompts** para descrever **apenas o que muda/acontece** em cada cena.
- Mantenha `QwenVL enhance = on` com `LTX › Director` para que o `Qwen3.5-9B-Heretic-Forge` costure as transições de câmera e som entre os segmentos.

Exemplo de **Global prompt** para Storyboard Multi-Cena:

```prompt
Cinematic handheld 35mm film look, warm golden hour sunlight, natural skin texture, shallow depth of field. Gentle ocean breeze, distant waves crashing, soft footsteps on wet sand.
```

Exemplo de **Segment prompts** (para 3 keyframes `A, B, C`):

```prompt
A young woman stands on the shoreline looking out at the ocean | She turns slowly toward the camera and smiles as wind blows through her hair | She walks closer along the water's edge laughing softly
```

---

## 5. Receitas Rápidas

Clique em **Aplicar Receita** para preencher os parâmetros automaticamente no formulário:

```forgehub-preset
{
  "label": "Storyboard Multi-Cena (16:9 · Final)",
  "description": "Qualidade máxima com QwenVL Director + RelayVSR x2 + RIFE 50fps em 16:9.",
  "params": {
    "seconds": 15,
    "enhance": "on",
    "vl_preset": "LTX › Director",
    "post_processing": "Upscale + RIFE - upscale_rife",
    "image_size": "1376x768 (16:9)",
    "fps": "25"
  }
}
```

```forgehub-preset
{
  "label": "Draft Rápido / Pose Loop (1:1)",
  "description": "Teste rápido sem pós-processamento. Para loop A→B→C→B→A, envie as 5 poses terminando em A.",
  "params": {
    "seconds": 10,
    "enhance": "on",
    "vl_preset": "LTX › Director",
    "post_processing": "Passthrough - passthrough",
    "image_size": "960x960 (1:1)",
    "fps": "25"
  }
}
```

```forgehub-preset
{
  "label": "Vertical Cinematográfico (9:16 · RIFE 50fps)",
  "description": "Formato vertical para Reels/Shorts com movimento fluido a 50 fps.",
  "params": {
    "seconds": 12,
    "enhance": "on",
    "vl_preset": "LTX › Director",
    "post_processing": "RIFE 50fps - rife",
    "image_size": "768x1376 (9:16)",
    "fps": "25"
  }
}
```
