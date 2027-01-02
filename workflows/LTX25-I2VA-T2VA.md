# LTX 2.5 I2VA / T2VA

Documentação completa de uso do workflow **LTX 2.5 I2VA / T2VA** (`id: ltx-i2va-t2va`).

---

## 1. Visão Geral e Arquitetura

O **LTX 2.5 I2VA / T2VA** é o workflow principal de geração de cena única com **vídeo + áudio nativo sincronizado** (Image-to-Video+Audio ou Text-to-Video+Audio):

1. **Detecção Automática I2V / T2V**: ao anexar 1 imagem em `images`, o workflow ancora o frame inicial (**I2VA**); sem imagem, gera puramente a partir do texto (**T2VA**).
2. **Difusão 2-Stage LTX 2.5 22B Distilled**: gera em meia resolução no Estágio 1, executa o upscaler latente espacial interno (`ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0`) e refina no Estágio 2 antes de decodificar vídeo + áudio.
3. **Pós-processamento Unificado (`ForgeEnhance`, nó `418`)**:
   - **RelayVSR x2** (`relayvsr_x2_lightx2v_int8_convrot` + `relayvsr_flash_vae_x2_fp32`) para upscale 2x temporal de vídeo.
   - **RIFE v4.26** (`rife_v4.26.safetensors` em PyTorch puro) para interpolação 2× de FPS (`25 → 50 fps` ou `24 → 48 fps`).
4. **Saída**: exportação 10-bit via `PixaromaSaveVideo` (nó `407`) com áudio sincronizado e `fps` ajustado automaticamente conforme o modo RIFE e o FPS base.

---

## 2. Modos de Operação

| Modo | Imagem (`images`) | Preset QwenVL recomendado | Uso típico |
| :--- | :---: | :--- | :--- |
| **I2VA (Image-to-Video+Audio)** | 1 imagem | `LTX › SFW I2V` ou `LTX › NSFW I2V` | Animar uma foto/still preservando identidade, iluminação e adicionando áudio ambiente/fala. |
| **T2VA (Text-to-Video+Audio)** | Vazio (0 imagens) | `LTX › SFW T2V` ou `LTX › NSFW T2V` | Criar uma cena completa do zero apenas com prompt + estilo. |

---

## 3. Referência de Parâmetros

### Prompt e Mídia
- **Prompt (`prompt`)**: descreva ação, movimento de câmera, expressão e áudio/diálogo. Suporta wildcards `ltx/`, **Traduzir (`Alt+T`)** e **Aprimorar (LLM)** com bandeja **Antes / Depois**.
- **Estilo de vídeo (`style`)**: modificador opcional pré-anexado ao prompt (`None`, `[MATCH IMG]`, `[CINEMATIC]`, `[LIVEACTION]`, `[ANIME2D]`, `[CG3D]`, `[RANDOM]`, etc.).
- **Imagem (`images`)**: opcional (máx. 1). Anexe para rodar em **I2VA**; deixe vazio para **T2VA**.

### Aprimorador (QwenVL)
- **Aprimorador QwenVL (`enhance`)**: interruptor único (`true` / `false`).
- **Preset do aprimorador (`vl_preset`)**: `LTX › SFW I2V`, `LTX › SFW T2V`, `LTX › NSFW I2V`, `LTX › NSFW T2V`.

### Geração
- **Duração (`seconds`)**: `5`, `10` ou `20` segundos (sincroniza automaticamente a duração dos latentes e o preset de duração do QwenVL).
- **Seed (`seed`)**: controle explícito com **🎲** + **`Auto`** / **`🔒 Fixo`** e resgate do seed original ao importar do histórico.
- **Resolução (`image_size`)**: seletor visual:
  - **`Auto`** *(padrão)*: segue automaticamente a proporção da imagem anexada em `images`.
  - Proporções explícitas: `16:9` (`1312×736`), `9:16` (`736×1312`), `1:1` (`960×960`), `3:2` (`1152×768`), `2:3` (`768×1152`).

### Pós-processamento (`ForgeEnhance`)
Barra segmentada com 4 modos: **Desligado** | **Upscale x2** | **RIFE 50fps** | **Upscale + RIFE** (padrão).

### Avançado *(recolhido por padrão)*
- **FPS (`fps`)**: `24` ou `25` (padrão). Com RIFE ativo, a saída é salva em `48` ou `50 fps`.
- **Formato de vídeo (`407:format`)**: `mp4` (padrão), `webm` ou `gif`.
- **Qualidade do vídeo (`407:quality`)**: presets `60 | 75 | 90` ou digitação manual de `0` a `100` (padrão `75`; quanto maior, maior a qualidade).

---

## 4. Boas Práticas de Prompting

- Em **I2VA**, foque no **movimento e no som** (o visual base já vem da imagem) — evite redescrever detalhes estáticos que contradigam o still.
- Use `[MATCH IMG]` em `style` quando quiser manter fielmente a estética da imagem de entrada.

Exemplo de prompt **I2VA**:

```prompt
The woman slowly turns her head toward the camera, her hair gently lifted by a warm breeze, soft natural smile, subtle shallow depth of field. Quiet ambient wind and soft breathing.
```

---

## 5. Receitas Rápidas

Clique em **Aplicar Receita** para preencher os parâmetros automaticamente no formulário:

```forgehub-preset
{
  "label": "I2VA Qualidade Final (Auto · 10s)",
  "description": "Segue a proporção da imagem com QwenVL I2V + RelayVSR x2 + RIFE 50fps.",
  "params": {
    "seconds": "10",
    "enhance": true,
    "vl_preset": "LTX › SFW I2V",
    "image_size": "auto",
    "post_processing": "Upscale + RIFE - upscale_rife",
    "fps": "25"
  }
}
```

```forgehub-preset
{
  "label": "T2VA Draft Rápido (16:9 · 5s)",
  "description": "Teste rápido de texto para vídeo em 16:9 sem pós-processamento.",
  "params": {
    "seconds": "5",
    "enhance": true,
    "vl_preset": "LTX › SFW T2V",
    "image_size": "1312x736 (16:9)",
    "post_processing": "Passthrough - passthrough",
    "fps": "25"
  }
}
```

```forgehub-preset
{
  "label": "Vertical RIFE 50fps (9:16 · 10s)",
  "description": "Saída vertical fluida em 50 fps sem upscale 2x.",
  "params": {
    "seconds": "10",
    "enhance": true,
    "vl_preset": "LTX › SFW I2V",
    "image_size": "736x1312 (9:16)",
    "post_processing": "RIFE 50fps - rife",
    "fps": "25"
  }
}
```
