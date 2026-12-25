---
name: release-prep
description: >-
  Read-only release preparation: analyzes git history since the last IVIai Studio
  tag and CHANGELOG.md [Unreleased], suggests a SemVer bump, and drafts release
  notes for human Go/No-Go review. Trigger on "preparar release", "release prep",
  "release preview", or "prepare release".
---

# Release Preparation (Read-Only)

Analyze pending changes since the last release and present a clear, human-reviewable summary so the user can decide whether to cut a release and which SemVer version to use.

**Strict rule:** This skill is **read-only**. Do **not** edit files, bump versions, create commits, create tags, or push.

## Workflow

1. **Check current version & tags**:
   - Run `python packaging/version_sync.py --check` (or `.venv/Scripts/python.exe packaging/version_sync.py --check`).
   - Run `git tag -l --sort=-v:refname` and `git ls-remote --tags origin`.
   - Note: Legacy ForgeHub tags (`v0.1.4`–`v0.2.14`) exist on `origin`. The IVIai Studio release line starts at `v0.3.0`.
   - Determine the baseline:
     - If any tag `>= v0.3.0` exists, use the latest one as `<baseline>`.
     - If no `>= v0.3.0` tag exists yet, use the branding reset commit `ef4d947` (or `git log --oneline -n 30`) as `<baseline>`.

2. **Cross-check Git history vs. `CHANGELOG.md`**:
   - Run `git log <baseline>..HEAD --oneline --no-merges`.
   - Read the `## [Unreleased]` section of `CHANGELOG.md`.
   - Identify any user-facing commits not yet reflected in `## [Unreleased]`, and filter out pure internal noise (formatting, minor test tweaks, WIP).

3. **Recommend SemVer bump**:
   - If no `>= v0.3.0` tag exists yet, recommend `0.3.0`.
   - Otherwise, recommend `patch`, `minor`, or `major` based on Conventional Commits (`fix:` -> patch, `feat:` -> minor, `feat!:` / `BREAKING CHANGE:` -> major), and remind the user they can always override to `major` (e.g. `1.0.0`) or any explicit SemVer.

4. **Present Release Preview**:
   - Output:
     - Current version & baseline tag/commit
     - Recommended next version
     - Draft Release Notes grouped by `Breaking Changes` (if any), `Added`, `Changed`, `Fixed`
     - Any undocumented commits found in `git log`
   - Ask the user for **Go / No-Go** and the exact target version (e.g., `"publicar release 0.3.0"`).
