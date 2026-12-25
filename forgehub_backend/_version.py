"""Single source of truth for the IVIai Studio backend version."""

from __future__ import annotations

APP_VERSION = "0.3.0"
GIT_COMMIT = ""


def format_version_string() -> str:
    """Return a human-readable version string for CLI `--version` output."""
    if GIT_COMMIT:
        return f"IVIai Studio {APP_VERSION} ({GIT_COMMIT})"
    return f"IVIai Studio {APP_VERSION}"
