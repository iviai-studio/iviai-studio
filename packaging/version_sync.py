"""Synchronize and validate the IVIai Studio version across all project files."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
PYPROJECT_PATH = REPO_ROOT / "pyproject.toml"
VERSION_PY_PATH = REPO_ROOT / "forgehub_backend" / "_version.py"
PACKAGE_JSON_PATH = REPO_ROOT / "forgehub-app" / "package.json"
PACKAGE_LOCK_PATH = REPO_ROOT / "forgehub-app" / "package-lock.json"

SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$")
PYPROJECT_VER_RE = re.compile(r'(?m)^(version\s*=\s*")([^"]+)(")')
VERSION_PY_RE = re.compile(r'(?m)^(APP_VERSION\s*=\s*")([^"]+)(")')


def read_pyproject_version(path: Path = PYPROJECT_PATH) -> str:
    text = path.read_text(encoding="utf-8")
    m = PYPROJECT_VER_RE.search(text)
    if not m:
        raise ValueError(f"Could not find version in {path}")
    return m.group(2)


def read_version_py(path: Path = VERSION_PY_PATH) -> str:
    text = path.read_text(encoding="utf-8")
    m = VERSION_PY_RE.search(text)
    if not m:
        raise ValueError(f"Could not find APP_VERSION in {path}")
    return m.group(2)


def read_package_json_version(path: Path = PACKAGE_JSON_PATH) -> str:
    data = json.loads(path.read_text(encoding="utf-8"))
    ver = data.get("version")
    if not isinstance(ver, str) or not ver.strip():
        raise ValueError(f"Could not find version in {path}")
    return ver.strip()


def check_versions() -> tuple[bool, dict[str, str]]:
    versions = {
        "pyproject.toml": read_pyproject_version(),
        "forgehub_backend/_version.py": read_version_py(),
        "forgehub-app/package.json": read_package_json_version(),
    }
    return len(set(versions.values())) == 1, versions


def set_versions(new_version: str) -> None:
    if not SEMVER_RE.match(new_version):
        raise ValueError(
            f"Invalid SemVer '{new_version}'. Expected X.Y.Z or X.Y.Z-prerelease."
        )

    py_text = PYPROJECT_PATH.read_text(encoding="utf-8")
    if not PYPROJECT_VER_RE.search(py_text):
        raise ValueError(f"Could not find version in {PYPROJECT_PATH}")
    PYPROJECT_PATH.write_text(
        PYPROJECT_VER_RE.sub(rf"\g<1>{new_version}\g<3>", py_text, count=1),
        encoding="utf-8",
    )

    vp_text = VERSION_PY_PATH.read_text(encoding="utf-8")
    if not VERSION_PY_RE.search(vp_text):
        raise ValueError(f"Could not find APP_VERSION in {VERSION_PY_PATH}")
    VERSION_PY_PATH.write_text(
        VERSION_PY_RE.sub(rf"\g<1>{new_version}\g<3>", vp_text, count=1),
        encoding="utf-8",
    )

    pkg_data = json.loads(PACKAGE_JSON_PATH.read_text(encoding="utf-8"))
    pkg_data["version"] = new_version
    PACKAGE_JSON_PATH.write_text(
        json.dumps(pkg_data, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    if PACKAGE_LOCK_PATH.is_file():
        lock_data = json.loads(PACKAGE_LOCK_PATH.read_text(encoding="utf-8"))
        lock_data["version"] = new_version
        packages = lock_data.get("packages")
        if isinstance(packages, dict) and isinstance(packages.get(""), dict):
            packages[""]["version"] = new_version
        PACKAGE_LOCK_PATH.write_text(
            json.dumps(lock_data, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Check or synchronize IVIai Studio version.")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true", help="Verify all version files match.")
    group.add_argument("--set", metavar="VERSION", help="Set SemVer across all version files.")
    group.add_argument("--print", action="store_true", help="Print the current pyproject.toml version.")
    args = parser.parse_args(argv)

    if args.print:
        print(read_pyproject_version())
        return 0

    if args.check:
        ok, versions = check_versions()
        for name, ver in versions.items():
            print(f"{name}: {ver}")
        if not ok:
            print("ERROR: Version mismatch detected.", file=sys.stderr)
            return 1
        return 0

    set_versions(args.set)
    print(f"Updated version to {args.set}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
