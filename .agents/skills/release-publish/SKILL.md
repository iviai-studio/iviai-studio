---
name: release-publish
description: >-
  Executes an approved IVIai Studio release: runs tests and frontend build,
  synchronizes version SSoT, promotes CHANGELOG.md [Unreleased], commits,
  creates an annotated git tag, and pushes to origin to trigger GitHub Actions.
  Trigger on "publicar release", "release publish", "publish release", or "cut release".
---

# Release Publish

Execute the release after human approval from `release-prep`.

## Workflow

1. **Resolve & validate target version**:
   - Accept an explicit SemVer (`0.3.0`, `1.0.0`, etc.) or a relative bump (`patch`, `minor`, `major`) computed from `python packaging/version_sync.py --print`.
   - Validate SemVer format (`X.Y.Z`) and enforce `>= 0.3.0` to avoid colliding with legacy ForgeHub tags (`v0.1.4`–`v0.2.14`) on `origin`.
   - Confirm the target version with the user if it was not explicitly stated.

2. **Pre-flight checks (stop immediately on any failure)**:
   - Working tree must be clean (`git status --short` is empty).
   - Current branch must be `main` (`git branch --show-current`).
   - Tag `v<X.Y.Z>` must **not** exist locally (`git tag -l v<X.Y.Z>`) or on `origin` (`git ls-remote --tags origin refs/tags/v<X.Y.Z>`).
   - Run backend tests: `.venv/Scripts/python.exe -m pytest` (or `pytest`).

3. **Bump version SSoT & build frontend**:
   - Run `python packaging/version_sync.py --set <X.Y.Z>`.
   - Run `python packaging/version_sync.py --check` to confirm all files match.
   - Run frontend build: `npm --prefix forgehub-app run build` (must run *after* `version_sync.py --set` so `forgehub-app/dist/` is compiled with the new version).

4. **Promote `CHANGELOG.md`**:
   - Replace `## [Unreleased]` with:
     ```markdown
     ## [Unreleased]

     ## [<X.Y.Z>] — <YYYY-MM-DD>
     ```
   - Incorporate any release-note adjustments approved during `release-prep`.

5. **Commit, tag, and push**:
   - `git add -A`
   - `git commit -m "chore(release): v<X.Y.Z>"`
   - `git tag -a v<X.Y.Z> -m "Release v<X.Y.Z>"`
   - `git push origin main`
   - `git push origin v<X.Y.Z>`

6. **Report**:
   - Summarize the commit hash, tag `v<X.Y.Z>`, and provide links to:
     - GitHub Actions: `https://github.com/iviai-studio/iviai-studio/actions`
     - GitHub Releases: `https://github.com/iviai-studio/iviai-studio/releases`
