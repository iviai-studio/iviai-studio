# IVIai Studio

<p align="center">
  <img src="img/banner.png" alt="IVIai Studio" width="760" />
</p>

[![Website](https://img.shields.io/badge/website-iviai.org-2ce5df)](https://iviai.org)
[![Release](https://img.shields.io/github/v/release/iviai-studio/iviai-studio)](https://github.com/iviai-studio/iviai-studio/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue)](#-download-desktop-app)
[![Stack](https://img.shields.io/badge/stack-FastAPI%20%2B%20React%20%2B%20Electron-9d63f5)](#-quick-start-from-source)
[![License](https://img.shields.io/badge/license-BSL%201.1%20%E2%86%92%20Apache%202.0-orange)](LICENSE)

**IVIai Studio** (*Image, Video and Audio AI Studio*) is a desktop and web application for orchestrating **ComfyUI** workflows across **RunPod Serverless**, **RunPod Pods**, **RunPod Public Endpoints**, and **Comfy Cloud** — with autonomous job/batch queues, live SSE previews, a built-in RunPod Control Center, FTS5 media library, local timeline video editor, wildcard prompt expansion, QwenVL prompt enhancer, and bidirectional prompt translator.

Companion server repositories:
- **[iviai-server](https://github.com/iviai-studio/iviai-server)** — V2-only multi-model ComfyUI server (`ghcr.io/iviai-studio/iviai-server` · `marcoscmonteiro/iviai-server`)
- **[iviai-server-base](https://github.com/iviai-studio/iviai-server-base)** — Clean CUDA 13.0 + PyTorch 2.10 + ComfyUI base image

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
- **Media Library & Local Video Editor:** Paginated gallery, FTS5 search, tags, collections, A/B compare, privacy toggle, and a timeline video editor (`.iviaiproj.json`, backward-compatible with `.fhproj.json`) with trim, speed/reverse/boomerang, xfade transitions, and lossless frame capture.
- **Prompt Tooling:** Server-side wildcard expansion, QwenVL image descriptor & enhancer, OpenAI-compatible LLM prompt assist, and bidirectional prompt translator.

---

## Download (Desktop App)

Get the latest build from [Releases](https://github.com/iviai-studio/iviai-studio/releases/latest) — the Python backend is bundled, nothing else to install:

| Platform | File |
| --- | --- |
| Windows | `IVIai-Studio.exe` · `IVIai-Studio-v*-win-x64.zip` · `SHA256SUMS.txt` |
| macOS / Linux | *(Planned — see [RELEASING.md](docs/RELEASING.md))* |

---

## Quick Start (From Source)

**macOS / Linux**

```bash
git clone https://github.com/iviai-studio/iviai-studio.git && cd iviai-studio
./start.sh
```

**Windows**

```bat
git clone https://github.com/iviai-studio/iviai-studio.git && cd iviai-studio
start.bat
```

Background service management on Windows:

```bat
iviai-studio.bat restart --build --open   :: stop, rebuild frontend, start in background and open browser
iviai-studio.bat status                   :: check running PID and URL
iviai-studio.bat logs                     :: tail backend logs
iviai-studio.bat stop                     :: stop the background server
```

Local standalone desktop packaging (single-file portable executable with System Tray, no Electron):

```powershell
.\iviai-studio-build.ps1 -Target portable
```

See [docs/RELEASING.md](docs/RELEASING.md) for versioning, executable metadata, Antigravity release skills, and the GitHub Actions release pipeline.

---

## Environment Variables

Both `IVIAI_*` (preferred) and legacy `FORGEHUB_*` variables are supported seamlessly:

- `IVIAI_HOST` / `IVIAI_PORT` (fallback: `FORGEHUB_HOST` / `FORGEHUB_PORT`) — backend bind (default `0.0.0.0:8484`, `127.0.0.1:8484` in frozen executable)
- `IVIAI_DATA_DIR` (fallback: `FORGEHUB_DATA_DIR`) — custom data directory for settings, SQLite DB, and outputs
- `IVIAI_WILDCARD_DIRS` (fallback: `FORGEHUB_WILDCARD_DIRS`) — override bundled wildcard directories
- `IVIAI_FFMPEG_BIN` (fallback: `FORGEHUB_FFMPEG_BIN`) — explicit path to a local `ffmpeg` binary
- `IVIAI_FFMPEG_AUTO_DOWNLOAD` (fallback: `FORGEHUB_FFMPEG_AUTO_DOWNLOAD`, default `1`) — set to `0` to disable on-demand static FFmpeg download into `<default_data_dir>/bin`
- `IVIAI_BROWSER_MODE` (`default` | `app` | `custom` | `none`), `IVIAI_BROWSER_EXECUTABLE`, `IVIAI_BROWSER_ARGS` — control how the standalone executable opens the UI in a browser
- `RUNPOD_API_KEY`, `RUNPOD_ENDPOINT_ID`, `COMFY_CLOUD_API_KEY` — cloud provider credentials

---

## License & Attribution

**IVIai Studio** is distributed under the **[Business Source License 1.1 (BSL 1.1)](LICENSE)** (automatically transitioning to **Apache License 2.0** 24 months after the first public release of each version).

IVIai Studio is an independent project derived from **[ForgeHub](https://github.com/huchukato/ForgeHub)** (`© 2025 huchukato`). Full attribution and trademark details are documented in [NOTICE](NOTICE).
