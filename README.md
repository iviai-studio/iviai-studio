# IVIAU AI Studio

<p align="center">
  <img src="img/banner.png" alt="IVIAU AI Studio" width="760" />
</p>

[![Website](https://img.shields.io/badge/website-iviau.org-2ce5df)](https://iviau.org)
[![Release](https://img.shields.io/github/v/release/iviau-ai-studio/iviau-ai-studio)](https://github.com/iviau-ai-studio/iviau-ai-studio/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue)](#-download-desktop-app)
[![Stack](https://img.shields.io/badge/stack-FastAPI%20%2B%20React%20%2B%20Electron-9d63f5)](#-quick-start-from-source)
[![License](https://img.shields.io/badge/license-BSL%201.1%20%E2%86%92%20Apache%202.0-orange)](LICENSE)

**IVIAU AI Studio** (*Image, Video and Audio AI Studio*) is a desktop and web application for orchestrating **ComfyUI** workflows across **RunPod Serverless**, **RunPod Pods**, **RunPod Public Endpoints**, and **Comfy Cloud** — with autonomous job/batch queues, live SSE previews, a built-in RunPod Control Center, FTS5 media library, local timeline video editor, wildcard prompt expansion, QwenVL prompt enhancer, and bidirectional prompt translator.

Companion server repositories:
- **[iviau-server](https://github.com/iviau-ai-studio/iviau-server)** — V2-only multi-model ComfyUI server (`ghcr.io/iviau-ai-studio/iviau-server` · `marcoscmonteiro/iviau-server`)
- **[iviau-server-base](https://github.com/iviau-ai-studio/iviau-server-base)** — Clean CUDA 13.0 + PyTorch 2.10 + ComfyUI base image

---

## Screenshots

<!-- SCREENSHOT: Main Workspace & Live Preview -->
> *[Placeholder — Add screenshot of the Main Workspace & Live Preview]*

<!-- SCREENSHOT: RunPod Control Center -->
> *[Placeholder — Add screenshot of the RunPod Control Center]*

<!-- SCREENSHOT: Media Library & Local Video Editor -->
> *[Placeholder — Add screenshot of the Media Library & Video Editor]*

---

## Key Features

- **Multi-Backend Execution:** Run V2 API workflows on **RunPod Serverless**, **RunPod Pods**, **RunPod Public Endpoints**, and **Comfy Cloud** (`cloud.comfy.org`).
- **RunPod Control Center:** Provision and manage GPU Pods, CPU maintenance Pods, Serverless endpoints, live logs, S3/R2 offload, and Global/Network Volume model lifecycle.
- **Autonomous Job & Batch Runner:** SQLite-persisted (`WAL` mode) background polling, streaming downloads (HTTP + SigV4 S3 + Cloudflare R2), repeatable batches (`1–500` runs) with configurable concurrency and circuit breaker, and unified submission history.
- **Live Preview & Workflow Studio:** Real-time SSE preview frames with ETA/cost metrics, proactive preflight checks, V1→V2 workflow importer/transpiler, and interactive workflow guides.
- **Media Library & Local Video Editor:** Paginated gallery, FTS5 search, tags, collections, A/B compare, privacy toggle, and a timeline video editor (`.iviauproj.json`, backward-compatible with `.fhproj.json`) with trim, speed/reverse/boomerang, xfade transitions, and lossless frame capture.
- **Prompt Tooling:** Server-side wildcard expansion, QwenVL image descriptor & enhancer, OpenAI-compatible LLM prompt assist, and bidirectional prompt translator.

---

## Download (Desktop App)

Get the latest build from [Releases](https://github.com/iviau-ai-studio/iviau-ai-studio/releases/latest) — the Python backend is bundled, nothing else to install:

| Platform | File |
| --- | --- |
| Windows | `IVIAU-AI-Studio-Setup-*-x64.exe` · `IVIAU-AI-Studio-*-x64-portable.exe` |
| macOS (Apple Silicon) | `IVIAU-AI-Studio-*-arm64.dmg` |
| Linux | `IVIAU-AI-Studio-*-x64.AppImage` · `IVIAU-AI-Studio-*-x64.deb` |

---

## Quick Start (From Source)

**macOS / Linux**

```bash
git clone https://github.com/iviau-ai-studio/iviau-ai-studio.git && cd iviau-ai-studio
./start.sh
```

**Windows**

```bat
git clone https://github.com/iviau-ai-studio/iviau-ai-studio.git && cd iviau-ai-studio
start.bat
```

Background service management on Windows:

```bat
iviau-ai-studio.bat restart --build --open   :: stop, rebuild frontend, start in background and open browser
iviau-ai-studio.bat status                   :: check running PID and URL
iviau-ai-studio.bat logs                     :: tail backend logs
iviau-ai-studio.bat stop                     :: stop the background server
```

Local standalone desktop packaging (single-file portable executable with System Tray, no Electron):

```powershell
.\iviau-ai-studio-build.ps1 -Target portable
```

---

## Environment Variables

Both `IVIAU_*` (preferred) and legacy `FORGEHUB_*` variables are supported seamlessly:

- `IVIAU_HOST` / `IVIAU_PORT` (fallback: `FORGEHUB_HOST` / `FORGEHUB_PORT`) — backend bind (default `0.0.0.0:8484`, `127.0.0.1:8484` in frozen executable)
- `IVIAU_DATA_DIR` (fallback: `FORGEHUB_DATA_DIR`) — custom data directory for settings, SQLite DB, and outputs
- `IVIAU_WILDCARD_DIRS` (fallback: `FORGEHUB_WILDCARD_DIRS`) — override bundled wildcard directories
- `IVIAU_FFMPEG_BIN` (fallback: `FORGEHUB_FFMPEG_BIN`) — explicit path to a local `ffmpeg` binary
- `IVIAU_FFMPEG_AUTO_DOWNLOAD` (fallback: `FORGEHUB_FFMPEG_AUTO_DOWNLOAD`, default `1`) — set to `0` to disable on-demand static FFmpeg download into `<default_data_dir>/bin`
- `IVIAU_BROWSER_MODE` (`default` | `app` | `custom` | `none`), `IVIAU_BROWSER_EXECUTABLE`, `IVIAU_BROWSER_ARGS` — control how the standalone executable opens the UI in a browser
- `RUNPOD_API_KEY`, `RUNPOD_ENDPOINT_ID`, `COMFY_CLOUD_API_KEY` — cloud provider credentials

---

## License & Attribution

**IVIAU AI Studio** is distributed under the **[Business Source License 1.1 (BSL 1.1)](LICENSE)** (automatically transitioning to **Apache License 2.0** 24 months after the first public release of each version).

IVIAU AI Studio is an independent project derived from **[ForgeHub](https://github.com/huchukato/ForgeHub)** (`© 2025 huchukato`). Full attribution and trademark details are documented in [NOTICE](NOTICE).
