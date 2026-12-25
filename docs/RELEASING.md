# Releasing & Packaging IVIai Studio

This document describes the versioning policy, executable metadata, local build workflow, Antigravity release skills, and GitHub Actions release pipeline for **IVIai Studio**.

---

## 1. Versioning Policy

- **Semantic Versioning (`MAJOR.MINOR.PATCH`):**
  - `PATCH` (`0.3.0 → 0.3.1`): bug fixes and minor adjustments.
  - `MINOR` (`0.3.0 → 0.4.0`): backward-compatible features.
  - `MAJOR` (`0.3.0 → 1.0.0`, or `1.x.y → 2.0.0`): substantial architectural milestones or breaking changes.
- **Release Line Baseline (`v0.3.0`):**
  - The `origin` repository retains legacy ForgeHub tags (`v0.1.4`–`v0.2.14`). To avoid tag collisions without rewriting git history, the IVIai Studio release line starts at **`v0.3.0`**.

---

## 2. Version Single Source of Truth (SSoT)

All version references are synchronized by [`packaging/version_sync.py`](../packaging/version_sync.py):

- `pyproject.toml` (`[project].version`)
- `forgehub_backend/_version.py` (`APP_VERSION`, consumed by `main.py` and `desktop_native.py`)
- `forgehub-app/package.json` (`"version"`, consumed by the React UI)
- `forgehub-app/package-lock.json` (kept in sync when present)

Commands:

```powershell
# Verify all files match
.venv\Scripts\python.exe packaging\version_sync.py --check

# Print current version
.venv\Scripts\python.exe packaging\version_sync.py --print

# Set a new SemVer across all files
.venv\Scripts\python.exe packaging\version_sync.py --set 0.3.0
```

---

## 3. Fixed Executable Name & Metadata

- **Fixed filename:** `IVIai-Studio.exe` on Windows (`IVIai-Studio` on macOS/Linux). Keeping the version out of the filename ensures desktop shortcuts, taskbar pins, and scripts never break across updates.
- **Windows PE Metadata (`VSVersionInfo`):** During Windows builds, [`packaging/build_standalone.py`](../packaging/build_standalone.py) generates `backend-build/version_info.txt` and passes it to PyInstaller (`--version-file`), embedding `ProductName`, `ProductVersion`, `FileVersion` (`X.Y.Z.0`), `OriginalFilename`, `FileDescription`, `LegalCopyright`, and `Comments` (short git commit).
- **CLI Flag:** `IVIai-Studio.exe --version` prints `IVIai Studio <APP_VERSION>` and exits `0`.

---

## 4. Local Station Build vs. Unified Build Core

- **Unified Core:** [`packaging/build_standalone.py`](../packaging/build_standalone.py) is the single cross-platform build script used by both local developers and GitHub Actions.
- **Local Windows Wrapper:** [`iviai-studio-build.ps1`](../iviai-studio-build.ps1) stops any running `IVIai-Studio` instances and delegates to `packaging/build_standalone.py`:

```powershell
# Fast local executable (forgehub-app\release\IVIai-Studio.exe)
.\iviai-studio-build.ps1

# Skip frontend rebuild when only Python changed
.\iviai-studio-build.ps1 -SkipFrontend

# Full release-style package (executable + versioned .zip + SHA256SUMS.txt)
.\iviai-studio-build.ps1 -Package

# Local test build with a temporary version override (repo SSoT is restored automatically)
.\iviai-studio-build.ps1 -Version 0.2.0
```

---

## 5. Antigravity Release Skills

Two workspace skills in `.agents/skills/` automate the human-in-the-loop release flow, building on `doc-sync` (`doc` / `docsync`) which accumulates daily changes under `## [Unreleased]` in [`CHANGELOG.md`](../CHANGELOG.md):

1. **[`release-prep`](../.agents/skills/release-prep/SKILL.md)** *(read-only)* — Triggered by `"preparar release"` / `"release prep"`. Cross-checks `git log` since the last IVIai Studio tag against `CHANGELOG.md [Unreleased]`, suggests a SemVer bump, and drafts Release Notes for human Go/No-Go review.
2. **[`release-publish`](../.agents/skills/release-publish/SKILL.md)** — Triggered by `"publicar release <X.Y.Z>"` (or `patch`/`minor`/`major`). Runs `pytest` and `npm run build`, updates the version SSoT, promotes `## [Unreleased]` in `CHANGELOG.md`, commits `chore(release): vX.Y.Z`, creates annotated tag `vX.Y.Z`, and pushes to `origin`.

---

## 6. GitHub Actions Pipeline

[`.github/workflows/release.yml`](../.github/workflows/release.yml) runs on `push` of tags `v*.*.*` (and `workflow_dispatch` for dry-run builds):

1. **`verify`:** Checks `version_sync.py --check`, tag-to-`pyproject.toml` parity, `pytest`, and `npm run build`.
2. **`build`:** Runs `packaging/build_standalone.py --target portable --clean --package`, verifies Windows PE `VersionInfo`, and uploads artifacts. Currently active for `windows-latest` (`macos-15` and `ubuntu-latest` matrix entries are ready to uncomment when needed).
3. **`publish`:** Consolidates `SHA256SUMS.txt`, extracts the version section from `CHANGELOG.md`, and publishes the GitHub Release (`draft: false`) with:
   - `IVIai-Studio.exe` (direct download / in-place replacement)
   - `IVIai-Studio-v<version>-win-x64.zip` (containing `IVIai-Studio.exe`)
   - `SHA256SUMS.txt`

---

## 7. Built-In Update Check & Windows Self-Updater

- **Resilient Check (`forgehub_backend/updater.py`):** Uses `ETag` (`304 Not Modified`), a 6-hour local cache for automatic startup checks, optional `github_token`, and a zero-rate-limit web redirect fallback on `HTTP 403`. Automatic startup checks are skipped in dev mode (`not sys.frozen`).
- **Windows Self-Update:** Frozen Windows builds in writable directories verify `IVIai-Studio.exe` against `SHA256SUMS.txt`, perform an atomic PowerShell swap with `.bak` rollback, relaunch cleanly, and auto-reload the browser tab. Non-Windows, dev, and read-only installations display Release Notes with a manual download link.
