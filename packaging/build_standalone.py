"""Unified cross-platform standalone build script for IVIai Studio."""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import os
import platform
import subprocess
import sys
import tarfile
import time
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


def _load_version_sync():
    spec = importlib.util.spec_from_file_location(
        "iviai_version_sync", Path(__file__).with_name("version_sync.py")
    )
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_version_sync = _load_version_sync()
check_versions = _version_sync.check_versions
read_pyproject_version = _version_sync.read_pyproject_version
set_versions = _version_sync.set_versions
SEMVER_RE = _version_sync.SEMVER_RE


def get_platform_key() -> str:
    if sys.platform.startswith("win"):
        return "win"
    if sys.platform == "darwin":
        return "mac"
    if sys.platform.startswith("linux"):
        return "linux"
    raise RuntimeError(f"Unsupported platform: {sys.platform}")


def normalize_arch(raw: str) -> str:
    up = (raw or "").strip().upper()
    if up in {"X64", "AMD64", "X86_64"}:
        return "x64"
    if up in {"ARM64", "AARCH64"}:
        return "arm64"
    if up in {"X86", "IA32", "I386", "I686"}:
        return "ia32"
    raise RuntimeError(f"Unsupported architecture: {raw!r}")


def get_git_short_commit(repo_root: Path = REPO_ROOT) -> str:
    try:
        res = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],
            cwd=repo_root,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if res.returncode == 0:
            return res.stdout.strip()
    except Exception:
        pass
    return ""


def parse_windows_version_tuple(version: str) -> tuple[int, int, int, int]:
    base = version.lstrip("v").split("-", 1)[0]
    parts: list[int] = []
    for piece in base.split(".")[:3]:
        try:
            parts.append(int(piece))
        except ValueError:
            parts.append(0)
    while len(parts) < 3:
        parts.append(0)
    return (parts[0], parts[1], parts[2], 0)


def render_windows_version_info(version: str, git_commit: str = "") -> str:
    ver_tuple = parse_windows_version_tuple(version)
    file_version_str = ".".join(str(x) for x in ver_tuple)
    comments = f"Build commit: {git_commit}" if git_commit else ""
    return f"""VSVersionInfo(
  ffi=FixedFileInfo(
    filevers={ver_tuple},
    prodvers={ver_tuple},
    mask=0x3F,
    flags=0x0,
    OS=0x40004,
    fileType=0x1,
    subtype=0x0,
    date=(0, 0)
  ),
  kids=[
    StringFileInfo(
      [
        StringTable(
          '040904B0',
          [
            StringStruct('CompanyName', 'IVIai Studio'),
            StringStruct('FileDescription', 'IVIai Studio'),
            StringStruct('FileVersion', '{file_version_str}'),
            StringStruct('InternalName', 'IVIai-Studio'),
            StringStruct('LegalCopyright', 'Copyright (c) IVIai Studio Contributors (BSL 1.1)'),
            StringStruct('OriginalFilename', 'IVIai-Studio.exe'),
            StringStruct('ProductName', 'IVIai Studio'),
            StringStruct('ProductVersion', '{version}'),
            StringStruct('Comments', '{comments}')
          ]
        )
      ]
    ),
    VarFileInfo([VarStruct('Translation', [1033, 1200])])
  ]
)
"""


def _run_checked(cmd: list[str], cwd: Path) -> None:
    res = subprocess.run(cmd, cwd=cwd, check=False)
    if res.returncode != 0:
        raise RuntimeError(f"Command failed (exit {res.returncode}): {' '.join(cmd)}")


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _package_release_assets(
    *,
    release_dir: Path,
    exe_path: Path,
    version: str,
    plat: str,
    arch: str,
) -> list[Path]:
    assets: list[Path] = []
    if plat == "win":
        assets.append(exe_path)
        zip_path = release_dir / f"IVIai-Studio-v{version}-win-{arch}.zip"
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.write(exe_path, arcname=exe_path.name)
        assets.append(zip_path)
    elif plat == "mac":
        zip_path = release_dir / f"IVIai-Studio-v{version}-mac-{arch}.zip"
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.write(exe_path, arcname=exe_path.name)
        assets.append(zip_path)
    else:
        tgz_path = release_dir / f"IVIai-Studio-v{version}-linux-{arch}.tar.gz"
        with tarfile.open(tgz_path, "w:gz") as tf:
            tf.add(exe_path, arcname=exe_path.name)
        assets.append(tgz_path)

    lines = [f"{_sha256_file(p)}  {p.name}" for p in assets]
    sums_text = "\n".join(lines) + "\n"
    (release_dir / f"SHA256SUMS-{plat}-{arch}.txt").write_text(sums_text, encoding="utf-8")
    (release_dir / "SHA256SUMS.txt").write_text(sums_text, encoding="utf-8")
    return assets


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build IVIai Studio standalone executable.")
    parser.add_argument("--target", choices=("portable", "dir"), default="portable")
    parser.add_argument("--skip-frontend", action="store_true")
    parser.add_argument("--clean", action="store_true")
    parser.add_argument("--package", action="store_true")
    parser.add_argument("--skip-smoke-test", action="store_true")
    parser.add_argument(
        "--version-override",
        default=None,
        help="Temporarily override the build version (restored automatically after build)",
    )
    args = parser.parse_args(argv)

    ok, versions = check_versions()
    if not ok:
        raise RuntimeError(
            f"Version mismatch across project files: {versions}. "
            "Run `python packaging/version_sync.py --check`."
        )

    original_version = read_pyproject_version()
    override = (args.version_override or "").strip()
    if override:
        if not SEMVER_RE.match(override):
            raise ValueError(
                f"Invalid SemVer '{override}'. Expected X.Y.Z or X.Y.Z-prerelease."
            )
        version = override
        set_versions(override)
    else:
        version = original_version

    try:
        return _run_build(args, version)
    finally:
        if override:
            set_versions(original_version)
            print(f"\nRestored repository version SSoT to {original_version}")


def _run_build(args: argparse.Namespace, version: str) -> int:
    plat = get_platform_key()
    arch = normalize_arch(platform.machine())
    git_commit = get_git_short_commit()
    data_sep = ";" if plat == "win" else ":"

    app_dir = REPO_ROOT / "forgehub-app"
    release_dir = app_dir / "release"
    work_dir = REPO_ROOT / "backend-build"
    release_dir.mkdir(parents=True, exist_ok=True)
    work_dir.mkdir(parents=True, exist_ok=True)

    print("=== IVIai Studio Standalone Build ===")
    print(f"Version     : {version}")
    print(f"Platform    : {plat}")
    print(f"Architecture: {arch}")
    print(f"Target      : {args.target}")
    print(f"Output      : {release_dir}")

    if not args.skip_frontend:
        print("\n[1/2] Building frontend (Vite + TypeScript)...")
        npm_cmd = "npm.cmd" if plat == "win" else "npm"
        _run_checked([npm_cmd, "run", "build"], cwd=app_dir)
    else:
        print("\n[1/2] Skipping frontend build (--skip-frontend).")

    pyinstaller_check = subprocess.run(
        [sys.executable, "-m", "PyInstaller", "--version"],
        cwd=REPO_ROOT,
        capture_output=True,
        check=False,
    )
    if pyinstaller_check.returncode != 0:
        print("\nInstalling PyInstaller...")
        _run_checked([sys.executable, "-m", "pip", "install", "pyinstaller"], cwd=REPO_ROOT)

    print(f"\n[2/2] Packaging standalone executable ({args.target} / {arch})...")

    entry_script = REPO_ROOT / "packaging" / "backend_entry.py"
    dist_assets = app_dir / "dist"
    workflows_dir = REPO_ROOT / "workflows"
    wildcards_dir = REPO_ROOT / "wildcards"
    docs_dir = REPO_ROOT / "docs"
    icon_png = app_dir / "icons" / "icon.png"
    icon_ico = app_dir / "icons" / "icon.ico"

    py_args = [
        sys.executable,
        "-m",
        "PyInstaller",
        str(entry_script),
        "--name",
        "IVIai-Studio",
        "--noconfirm",
        "--distpath",
        str(release_dir),
        "--workpath",
        str(work_dir),
        "--specpath",
        str(work_dir),
        "--paths",
        str(REPO_ROOT),
        "--collect-submodules",
        "uvicorn",
        "--collect-submodules",
        "pystray",
        "--collect-data",
        "certifi",
        "--add-data",
        f"{dist_assets}{data_sep}frontend",
        "--add-data",
        f"{workflows_dir}{data_sep}workflows",
        "--add-data",
        f"{wildcards_dir}{data_sep}wildcards",
        "--add-data",
        f"{docs_dir}{data_sep}docs",
        "--add-data",
        f"{icon_png}{data_sep}icons",
        "--add-data",
        f"{icon_ico}{data_sep}icons",
        "--exclude-module",
        "numpy",
        "--exclude-module",
        "imageio_ffmpeg",
        "--exclude-module",
        "tkinter",
        "--exclude-module",
        "pytest",
    ]

    if args.target == "portable":
        py_args.append("--onefile")
    else:
        py_args.append("--onedir")

    if plat == "win":
        py_args.append("--noconsole")
        if icon_ico.is_file():
            py_args.extend(["--icon", str(icon_ico)])
        version_info_path = work_dir / "version_info.txt"
        version_info_path.write_text(
            render_windows_version_info(version=version, git_commit=git_commit),
            encoding="utf-8",
        )
        py_args.extend(["--version-file", str(version_info_path)])
    elif plat == "mac":
        py_args.append("--windowed")

    if args.clean:
        py_args.append("--clean")

    t0 = time.monotonic()
    _run_checked(py_args, cwd=REPO_ROOT)
    elapsed = time.monotonic() - t0
    print(f"\nBuild completed in {elapsed:.1f}s!")

    if args.target == "portable":
        exe_name = "IVIai-Studio.exe" if plat == "win" else "IVIai-Studio"
        exe_path = release_dir / exe_name
        if not exe_path.is_file():
            raise RuntimeError(f"Expected executable not found: {exe_path}")
        size_mb = exe_path.stat().st_size / (1024 * 1024)
        print(f"  - {exe_path} ({size_mb:.1f} MB)")

        if not args.skip_smoke_test:
            smoke = subprocess.run(
                [str(exe_path), "--version"],
                capture_output=True,
                text=True,
                timeout=30,
                check=False,
            )
            if smoke.returncode != 0 or version not in (smoke.stdout or ""):
                raise RuntimeError(
                    f"Smoke test `{exe_path.name} --version` failed "
                    f"(rc={smoke.returncode}, stdout={smoke.stdout!r}, stderr={smoke.stderr!r})"
                )
            print(f"  - Smoke test OK: {smoke.stdout.strip()}")

        if args.package:
            assets = _package_release_assets(
                release_dir=release_dir,
                exe_path=exe_path,
                version=version,
                plat=plat,
                arch=arch,
            )
            for asset in assets:
                print(f"  - Packaged: {asset.name}")
    else:
        out_dir = release_dir / "IVIai-Studio"
        if out_dir.is_dir():
            total = sum(p.stat().st_size for p in out_dir.rglob("*") if p.is_file())
            print(f"  - {out_dir} ({total / (1024 * 1024):.1f} MB uncompressed)")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
