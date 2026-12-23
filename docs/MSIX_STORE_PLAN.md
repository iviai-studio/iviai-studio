# MSIX Packaging & Microsoft Store Submission Plan

Self-contained technical and licensing plan for packaging **IVIAI Studio** as a Windows **`.msix`** app and submitting it to the **Microsoft Store**.

---

## 1. Completed Prerequisites (Implemented)

The following items from the desktop hardening and Store-readiness preparation are already implemented in the repository:

1. **TopMost Native Windows Folder Picker (`forgehub_backend/desktop_native.py`):**
   - Replaced the background PowerShell `FolderBrowserDialog` primary path with a native Win32 COM **`IFileOpenDialog`** (`FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_NOCHANGEDIR`) invoked via `ctypes` on a dedicated STA thread (`COINIT_APARTMENTTHREADED`) with an invisible `WS_EX_TOPMOST | WS_EX_TOOLWINDOW` owner window centered on `GetForegroundWindow()`.
   - Ensures **"Select folder"** always opens in front of the browser even when launched from the `--noconsole` System Tray executable, while keeping the PowerShell `Form(TopMost=$true)` path as fallback.
2. **In-App Legal Notices & Attribution (`forgehub-app/src/`):**
   - `forgehub-app/vite.config.mts`: Enabled `server.fs.allow: [".."]` so `LICENSE` and `NOTICE` are imported directly via Vite `?raw` (single source of truth, 100% offline).
   - `forgehub-app/src/components/SettingsDialog.tsx`: Added **`About & License`** (`about`) tab in the local settings group showing app version (`v0.2.11`), **BSL 1.1 → Apache 2.0** badge, copyright (`© 2026 Marcos C. Monteiro / IVIAI Studio Contributors • https://iviai.org`), upstream attribution (`Derived from ForgeHub (c) 2025 huchukato • https://github.com/huchukato/ForgeHub`), and tabbed full-text viewers for `LICENSE` and `NOTICE` with a Copy button.
   - `forgehub-app/src/App.tsx` & `OnboardingWizard.tsx`: Added a subtle `v0.2.11 • BSL 1.1` Status Bar button opening Settings directly on `about`, plus a BSL 1.1 / ForgeHub attribution footer in the onboarding wizard.
   - `forgehub-app/src/i18n.ts`: Added 4-locale translations (`en`, `it`, `es`, `pt`).

---

## 2. Licensing & SmartScreen Findings (Reference)

- **SmartScreen on Standalone `.exe`:** Unsigned PyInstaller `.exe` files downloaded from the internet trigger Microsoft Defender SmartScreen on other Windows PCs.
- **Azure Artifact Signing (formerly Trusted Signing):** Currently **does not support Brazil** for *Public Trust* identity validation (Individual is US/Canada only; Organization excludes Brazil). Viable Public Trust alternatives in Brazil are **Certum (SimplySign)**, **SSL.com (eSigner)**, **Sectigo/DigiCert**, or **Microsoft Store (MSIX)** where Microsoft signs the Store package upon publication.
- **BSL 1.1 & Microsoft Store Compatibility:**
  - BSL 1.1 is **Source-Available** (not OSI-approved Open Source due to OSD #6 *No Discrimination Against Fields of Endeavor*), so OSI-only free signing programs (e.g., SignPath OSS) do not apply.
  - Distributing **IVIAI Studio** **for free** on the Microsoft Store (no paid app price, no in-app purchases/paywalls, no hosted/managed paid service) complies with the `Additional Use Grant` in `LICENSE`, provided `LICENSE` and `NOTICE` are displayed conspicuously, custom license terms (BSL 1.1) are declared in Partner Center, and `IVIAI Studio` trademark independence (`NOTICE`) is preserved.
  - Voluntary donations (GitHub Sponsors, Ko-fi, Pix, etc.) without gating features or builds do not violate BSL 1.1.
  - **24-Month Transition:** Because `LICENSE` specifies `Change Date: 24 months after the first public release of each version` of `ForgeHub` (`huchukato`), once no newer upstream `ForgeHub` code is merged and 24 months elapse from the base `ForgeHub` release, that base converts to **Apache License 2.0** (author-owned additions can be relicensed by the author under Apache 2.0 while preserving upstream `NOTICE` attribution).

---

## 3. Remaining Work Plan (MSIX & Microsoft Store)

### Phase 1: Store Policy Compliance (`IVIAI_STORE_BUILD=1`)
Microsoft Store certification prohibits runtime executable downloads and third-party self-updaters:
- [ ] **Store Build Flag:** Add `IVIAI_STORE_BUILD` env/config flag (and `-StoreBuild` switch in `iviai-studio-build.ps1`), exposed in `GET /settings` (or `/system/capabilities`) so the frontend knows it is running inside a Store package.
- [ ] **FFmpeg Handling (No Runtime Executable Download):**
  - Option A (Recommended): Bundle `ffmpeg.exe` inside the `--onedir` MSIX payload (MSIX compresses it cleanly and avoids Store policy issues around downloading executables at runtime).
  - Option B: Set `IVIAI_FFMPEG_AUTO_DOWNLOAD=0` in Store builds and rely on system `PATH` FFmpeg (with a clear UI notice if missing).
- [ ] **Disable GitHub Self-Updater in Store Builds:** Hide/disable `GET /system/update-check` auto-check and download link in `App.tsx` / `SettingsDialog.tsx` when `IVIAI_STORE_BUILD=1` (updates are managed by Microsoft Store).
- [ ] **Include `LICENSE` & `NOTICE` in MSIX Root:** Copy `LICENSE` and `NOTICE` into the MSIX staging root alongside the `--onedir` binary.

### Phase 2: `AppxManifest.xml` & Required Visual Assets
Create `packaging/msix/`:
- [ ] **`AppxManifest.xml` template:**
  - `Identity`: `Name`, `Publisher` (`CN=...` assigned by Microsoft Partner Center), `Version="X.Y.Z.0"` (4-part version derived from `forgehub-app/package.json`), `ProcessorArchitecture="x64"`.
  - `TargetDeviceFamily`: `Name="Windows.Desktop"`, `MinVersion="10.0.17763.0"`, `MaxVersionTested="10.0.26100.0"`.
  - `Application`: `Executable="IVIAI-Studio.exe"`, `EntryPoint="Windows.FullTrustApplication"`.
  - `Capabilities`: `<Capability Name="internetClient" />` and `<rescap:Capability Name="runFullTrust" />` (required for Win32 local HTTP server + System Tray + external browser launch).
- [ ] **Generate Store PNG Assets (`packaging/msix/Assets/`):**
  - Add a Python helper (using `Pillow`, already in dependencies) to generate required PNG sizes from the app icon:
    - `StoreLogo.png` (`50x50`)
    - `Square44x44Logo.png` (`44x44` + scale/targetsize variants `16`, `24`, `32`, `48`, `256`)
    - `Square150x150Logo.png` (`150x150`)
    - `Wide310x150Logo.png` (`310x150`)
    - `Square310x310Logo.png` (`310x310`)

### Phase 3: Build Script Integration (`iviai-studio-build.ps1`)
- [ ] Add `"msix"` to `[ValidateSet("portable", "dir", "msix")]` in `iviai-studio-build.ps1` (plus `-StoreBuild` and `-SelfSign` switches).
- [ ] When `-Target msix`:
  1. Run `npm run build` in `forgehub-app/`.
  2. Run PyInstaller in **`--onedir`** mode (avoiding `--onefile` temp extraction inside MSIX).
  3. Assemble `msix-stage/` with `--onedir` output, `LICENSE`, `NOTICE`, rendered `AppxManifest.xml`, and `Assets/`.
  4. Package with Windows SDK `makeappx.exe pack /d <msix-stage> /p <release/IVIAI-Studio-X.Y.Z-x64.msix> /o`.
  5. If `-SelfSign` is passed (for local testing), sign with a local self-signed certificate via `signtool.exe`.

### Phase 4: Local Validation (WACK) & Partner Center Submission
- [ ] **Local MSIX Installation Test:** Install the self-signed `.msix` on Windows 11 and verify:
  - Start Menu launch, automatic browser launch, and System Tray menu (*Open*, *Open Data Folder*, *Open Logs*, *Quit*).
  - Virtualized `%APPDATA%\IVIAI Studio` (`LocalCache\Roaming`) settings, SQLite DB, and log persistence.
  - Native `IFileOpenDialog` (`Select folder`), `open_path_native`, and video editor / FFmpeg operation.
- [ ] **Windows App Certification Kit (WACK):** Run `appcert.exe` against the `.msix` and fix any manifest, binary, or policy warnings.
- [ ] **Microsoft Partner Center:**
  - Reserve app name (**IVIAI Studio**) and copy final `Identity.Name` and `Publisher` into `AppxManifest.xml`.
  - Set pricing to **Free** (no in-app purchases, preserving BSL 1.1 compliance).
  - Set **Custom license terms** referencing **BSL 1.1**.
  - Provide certification notes explaining `runFullTrust` (local loopback orchestration server + System Tray + user-chosen browser launcher).
