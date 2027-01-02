# LTX 2.5 Director

Documentação completa de uso do workflow **LTX 2.5 Director** (`id: ltx25-director`).

---

## 1. Visão Geral e Arquitetura

O **LTX 2.5 Director** permite gerar vídeos longos e multi-cena com **áudio nativo sincronizado** em um único passe, combinando múltiplos keyframes e prompts por segmento em uma linha do tempo unificada:

1. **Timeline & Enhancer (`LTXDirector`, nó `724`)**: monta a linha do tempo com até **12 keyframes** (`images`), distribui a duração total (`seconds`) ou customizada (`segment_seconds`) entre as cenas e, quando **Aprimorador QwenVL** está ligado, expande o prompt global + prompts por cena usando o modelo nativo `Qwen3.5-9B-Heretic-Forge` (`LTX › Director`).
2. **Condicionamento e Difusão LTX 2.5 22B Distilled**: usa `gemma4-12b-uncensored-heretic-ltx2.5` + `ltx-2.5-22b-distilled-transformer-comfy-int8-convrot` com `LTXVLatentUpsampler` 2x e `AudioVAE` nativo.
3. **Pós-processamento Unificado (`ForgeEnhance`, nó `728`)**:
   - **RelayVSR x2** (`relayvsr_x2_lightx2v_int8_convrot` + `relayvsr_flash_vae_x2_fp32`) para upscale 2x temporal de vídeo.
   - **RIFE v4.26** (`rife_v4.26.safetensors` em PyTorch puro, sem rebuild de engine TensorRT por GPU) para interpolação 2× de FPS (`25 → 50 fps` ou `24 → 48 fps`).
4. **Live Preview e Saída**: o Live Preview é controlado nativamente pelo botão **Live Preview** na barra superior do IVIai Studio (via `ModelPreviewOverrideKJ` + `taeltx2_3`), e a exportação com áudio é feita via `PixaromaSaveVideo` (nó `726`).

---

## 2. Modos de Operação

O comportamento do **LTX 2.5 Director** se adapta automaticamente ao número de imagens (`images`) e segmentos informados no Storyboard:

| Modo | Keyframes (`images`) | Cenas / Segmentos | Comportamento |
| :--- | :---: | :---: | :--- |
| **Storyboard Multi-Cena** | 2 a 12 imagens | `Scene #1..N` | Cada imagem ancora um segmento na timeline; `LTXDirector` gera a transição e o áudio contínuo entre todas as cenas. |
| **Pose Loop (A→B→C→B→A)** | Poses fechando em `A` | Opcional | Substituto do antigo `LTX25-Loop-ABCBA`: envie as poses na ordem desejando o retorno à pose inicial no último slot (ex.: `A, B, C, B, A`). |
| **I2VA Longo (1 keyframe)** | 1 imagem | Prompt único | Ancora o frame inicial e gera um vídeo longo (`10–20s+`) a partir do prompt global. |
| **T2VA Multi-Cena / Longo** | Vazio (0 imagens) | Prompt global e/ou cenas | Geração puramente a partir de texto, com evolução temporal guiada pelos segmentos. |

---

## 3. Referência de Parâmetros

### Prompt, Tradutor, Aprimorador LLM e Storyboard
1. **Prompt Global (`prompt`)**: descreve o estilo visual, iluminação, câmera e trilha sonora/áudio global da sequência. Suporta wildcards `ltx/`.
   - **Traduzir (`Alt+T`)**: abre o tradutor com suporte a conferência no idioma nativo e aprimoramento integrado.
   - **Aprimorar (LLM)**: disponível no cabeçalho do **Prompt Global** (e também **por cena** ou para **todo o Storyboard**). Abre uma bandeja de revisão **Antes / Depois** antes de aplicar; ao aplicar, desativa automaticamente o *Aprimorador QwenVL* no worker para evitar reescrita dupla.
2. **LTX Storyboard (`Scene #1..N`, até 12 cenas)**:
   - Cada cena permite anexar um **keyframe** (upload local ou seleção da biblioteca **Outputs**), escrever a descrição da cena, aprimorá-la individualmente via **✨** e definir a duração em segundos (`auto (s)` divide a duração total igualmente).
   - Use `↑`/`↓` para reordenar cenas e `+ Add scene` para adicionar novas.
   - **Raw Text**: alterna para edição em texto puro (`segments` separados por `|` e `segment_seconds` por vírgula).

### Aprimorador (QwenVL)
- **Aprimorador QwenVL (`enhance`)**: interruptor único (`on` / `off`).
- **Preset do aprimorador (`vl_preset`)**: exibido ao lado do interruptor (esmaecido quando desligado):
  - `LTX › Director` (padrão — otimizado para continuidade multi-cena e áudio).
  - `LTX › SFW T2V` / `LTX › NSFW T2V`.

### Geração
- **Duração total (`seconds`)**: duração total do vídeo em segundos (padrão `10s`).
- **Seed (`seed`)**: controle explícito com botão **🎲** (sorteio imediato) e alternância **`Auto`** (sorteia novo seed após cada envio e em cada item de lote) vs **`🔒 Fixo`** (mantém o número fixo). Ao importar um trabalho do histórico, um atalho permite resgatar o seed original resolvido.
- **Resolução (`image_size`)**: seletor visual por proporção:
  - **`Auto`**: acompanha automaticamente a proporção do 1º keyframe quando houver imagem anexada.
  - Proporções explícitas: `16:9` (`1376×768`), `9:16` (`768×1376`), `1:1` (`960×960`) e `3:2` (`1152×768`).

### Pós-processamento (`ForgeEnhance`)
Barra segmentada com 4 modos:
- **Desligado** (`Passthrough - passthrough`): saída direta da difusão (ideal para rascunhos rápidos).
- **Upscale x2** (`Upscale x2 - upscale`): aplica apenas **RelayVSR x2**.
- **RIFE 50fps** (`RIFE 50fps - rife`): aplica apenas interpolação **RIFE v4.26** (`25→50 fps` ou `24→48 fps`).
- **Upscale + RIFE** (`Upscale + RIFE - upscale_rife`, padrão): aplica **RelayVSR x2 + RIFE 2×**.

### Avançado *(recolhido por padrão)*
- **FPS (`fps`)**: `24` ou `25` (padrão, nativo LTX 2.5). Quando RIFE está ativo, a saída é sincronizada automaticamente para `48` ou `50 fps`.
- **Formato de vídeo (`726:format`)**: `mp4` (padrão), `webm` ou `gif`.
- **Qualidade do vídeo (`726:quality`)**: presets `60 | 75 | 90` ou digitação manual de `0` a `100` (padrão `75`).

---

## 4. Boas Práticas de Prompting

- Use o **Prompt Global** para travar **estilo, câmera, iluminação e áudio ambiente**, e cada **Scene** para descrever **apenas o que muda/acontece** naquele trecho.
- Se usar o **Aprimorar (LLM)** no Storyboard antes de enviar, revise o resultado na bandeja Antes/Depois e deixe o *Aprimorador QwenVL* desligado; caso prefira delegar ao worker, mantenha *Aprimorador QwenVL* ligado com `LTX › Director`.

Exemplo de **Prompt Global** para Storyboard Multi-Cena:

```prompt
Cinematic handheld 35mm film look, warm golden hour sunlight, natural skin texture, shallow depth of field. Gentle ocean breeze, distant waves crashing, soft footsteps on wet sand.
```

Exemplo de **cenas** (para 3 keyframes `A, B, C`):

```prompt
A young woman stands on the shoreline looking out at the ocean | She turns slowly toward the camera and smiles as wind blows through her hair | She walks closer along the water's edge laughing softly
```

---

## 5. Receitas Rápidas

Clique em **Aplicar Receita** para preencher os parâmetros automaticamente no formulário:

```forgehub-preset
{
  "label": "Storyboard Multi-Cena (Auto · Final)",
  "description": "Qualidade máxima com QwenVL Director + RelayVSR x2 + RIFE 50fps seguindo a proporção do 1º keyframe.",
  "params": {
    "seconds": 15,
    "enhance": "on",
    "vl_preset": "LTX › Director",
    "post_processing": "Upscale + RIFE - upscale_rife",
    "image_size": "auto",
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
