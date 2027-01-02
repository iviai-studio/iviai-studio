# LTX 2.5 FL2VA

Documentação completa de uso do workflow **LTX 2.5 FL2VA** (`id: ltx-fl2va`).

---

## 1. Visão Geral e Arquitetura

O **LTX 2.5 FL2VA** (*First/Last Frame to Video + Audio*) gera um vídeo com **áudio nativo sincronizado** interpolando de forma coerente entre um **frame inicial** (`#1`) e um **frame final** (`#2`):

1. **Âncora Dupla (First / Last Frame)**: conecta os dois slots de imagem (`images`, máx. 2) aos nós `LoadImage` de início e fim. Colocar a **mesma imagem nos dois slots** fecha um **loop perfeito A→A**.
2. **Difusão LTX 2.5 22B Distilled**: gera o movimento e o áudio contínuo entre os dois frames-chave.
3. **Pós-processamento Unificado (`ForgeEnhance`, nó `219`)**:
   - **RelayVSR x2** (`relayvsr_x2_lightx2v_int8_convrot` + `relayvsr_flash_vae_x2_fp32`) para upscale 2x temporal de vídeo.
   - **RIFE v4.26** (`rife_v4.26.safetensors` em PyTorch puro) para interpolação 2× de FPS (`25 → 50 fps` ou `24 → 48 fps`).
4. **Saída**: exportação 10-bit via `PixaromaSaveVideo` (nó `198`) com áudio sincronizado.

---

## 2. Modos de Operação

| Modo | Slots de Imagem (`#1` e `#2`) | Preset QwenVL recomendado | Comportamento |
| :--- | :--- | :--- | :--- |
| **Transição A → B** | 2 imagens distintas | `LTX › NSFW FL2VA` | Conecta o estado inicial (`#1`) ao estado final (`#2`) com movimento natural. |
| **Loop Perfeito A → A** | Mesma imagem em `#1` e `#2` | `LTX › NSFW Loop` | Gera ação contínua que retorna exatamente ao frame inicial, ideal para loops sem corte. |

---

## 3. Referência de Parâmetros

### Prompt e Frames-Chave
- **Prompt (`prompt`)**: descreve a transição, ação intermediária, câmera e áudio. Suporta wildcards `ltx/`, **Traduzir (`Alt+T`)** e **Aprimorar (LLM)** com bandeja **Antes / Depois**.
- **Estilo de vídeo (`style`)**: modificador opcional pré-anexado ao prompt (`None`, `[MATCH IMG]`, `[CINEMATIC]`, etc.).
- **First / Last frame (`images`)**: até 2 imagens (`#1` = início, `#2` = fim). Você pode **arrastar e soltar** os cards para inverter a ordem `#1 ↔ #2` rapidamente.

### Aprimorador (QwenVL)
- **Aprimorador QwenVL (`enhance`)**: interruptor único (`true` / `false`).
- **Preset do aprimorador (`vl_preset`)**: `LTX › NSFW FL2VA` (padrão), `LTX › NSFW Loop` ou `LTX › NSFW I2V`.

### Geração
- **Duração (`seconds`)**: `5`, `10` ou `20` segundos.
- **Seed (`seed`)**: controle explícito com **🎲** + **`Auto`** / **`🔒 Fixo`** e resgate do seed original ao importar do histórico.
- **Resolução (`image_size`)**: seletor visual:
  - **`Auto`** *(padrão)*: acompanha automaticamente a proporção do frame `#1`.
  - Proporções explícitas: `16:9` (`1312×736`), `9:16` (`736×1312`), `1:1` (`960×960`), `3:2` (`1152×768`), `2:3` (`768×1152`).

### Pós-processamento (`ForgeEnhance`)
Barra segmentada com 4 modos: **Desligado** | **Upscale x2** | **RIFE 50fps** | **Upscale + RIFE** (padrão).

### Avançado *(recolhido por padrão)*
- **FPS (`fps`)**: `24` ou `25` (padrão). Com RIFE ativo, a saída é salva em `48` ou `50 fps`.
- **Formato de vídeo (`198:format`)**: `mp4` (padrão), `webm` ou `gif`.
- **Qualidade do vídeo (`198:quality`)**: presets `60 | 75 | 90` ou digitação manual de `0` a `100` (padrão `75`; quanto maior, maior a qualidade).

---

## 4. Boas Práticas de Prompting

- Para **A → B**, descreva o **verbo da transição** (ex.: *"the camera pushes in as she turns from profile to face the lens"*), evitando mudanças bruscas impossíveis em `5s`.
- Para **Loop A → A**, use `LTX › NSFW Loop` e descreva movimentos cíclicos (respiração, cabelo ao vento, balanço suave, câmera orbital curta).

Exemplo de prompt para **Loop A → A**:

```prompt
Gentle continuous breathing, hair and fabric swaying softly in a steady warm breeze, subtle natural eye blink, seamless looping motion with soft ambient wind.
```

---

## 5. Receitas Rápidas

Clique em **Aplicar Receita** para preencher os parâmetros automaticamente no formulário:

```forgehub-preset
{
  "label": "Transição A → B (Auto · 5s · Final)",
  "description": "Transição suave entre primeiro e último frame com RelayVSR x2 + RIFE 50fps.",
  "params": {
    "seconds": "5",
    "enhance": true,
    "vl_preset": "LTX › NSFW FL2VA",
    "image_size": "auto",
    "post_processing": "Upscale + RIFE - upscale_rife",
    "fps": "25"
  }
}
```

```forgehub-preset
{
  "label": "Loop Perfeito A → A (Auto · 5s)",
  "description": "Use a mesma imagem nos slots #1 e #2 para fechar um loop contínuo sem cortes.",
  "params": {
    "seconds": "5",
    "enhance": true,
    "vl_preset": "LTX › NSFW Loop",
    "image_size": "auto",
    "post_processing": "Upscale + RIFE - upscale_rife",
    "fps": "25"
  }
}
```

```forgehub-preset
{
  "label": "Draft Rápido (Auto · 5s)",
  "description": "Prévia rápida sem pós-processamento para validar o movimento entre os frames.",
  "params": {
    "seconds": "5",
    "enhance": true,
    "vl_preset": "LTX › NSFW FL2VA",
    "image_size": "auto",
    "post_processing": "Passthrough - passthrough",
    "fps": "25"
  }
}
```
