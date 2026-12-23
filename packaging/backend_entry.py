"""Entry point for the PyInstaller-frozen IVIAU AI Studio executable."""

import sys

from forgehub_backend.launcher import run_standalone

if __name__ == "__main__":
    sys.exit(run_standalone())
