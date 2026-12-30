# Open-source recommendations

Status of repository maturity items, kept current so delivered work is not
listed as pending. Ordered by area.

## Community and repository hygiene

- **Issue templates** — `.github/ISSUE_TEMPLATE/bug_report.md` and
  `feature_request.md`; the bug template asks for the build input (or fixture
  JSON), the expected value and the value UESP shows in the browser.
- **PR template** — `.github/PULL_REQUEST_TEMPLATE.md` mirrors the
  `CONTRIBUTING.md` checklist.
- **`SECURITY.md`** — how to report vulnerabilities, including the trust
  boundary note (the package runs vendored UESP scripts via
  `vm.runInThisContext`).
- **README badges** — CI, Codecov, npm, docs, Bundlephobia, license and
  Node version.
- **CHANGELOG.md** — Keep a Changelog format, fed by Conventional Commits.
- **GitHub repository settings** — homepage, topics, secret scanning + push
  protection, vulnerability alerts/Dependabot security updates, private
  vulnerability reporting, squash-only merges, auto-merge and
  delete-branch-on-merge enabled.

Still open:

- **CODE_OF_CONDUCT.md** — Contributor Covenant (tracked in the backlog).
- **Secret scanning extras (UI-only)** — validity checks and non-provider
  patterns: the REST `PATCH /repos/{owner}/{repo}` endpoint does not accept
  them; enable under Settings → Code security if desired.

## Release flow

- **Automated, manual-dispatch release** — implemented in
  `prepare-release.yml` (bump + CHANGELOG PR) and `publish-release.yml` (tag +
  GitHub Release + npm staged publish via OIDC trusted publishing + docs
  deploy). Design: `docs/CI-PIPELINE.md` §8; operator flow: `docs/releasing.md`.
- **Tarball allowlist dry-run** — part of the `package` job, together with
  `publint`, `attw` and the ESM pack/import smoke test
  (`docs/CI-PIPELINE.md` §5).

## CI / quality

The full CI design lives in **`docs/CI-PIPELINE.md`**. Implemented:

- Parallel jobs with per-concern required checks, all on the supported Node
  LTS (see `docs/CI-PIPELINE.md` §1).
- Coverage: `vitest run --coverage`, workflow artifact, Codecov upload and
  SonarCloud merge gate (§4).
- Branch protection on `main` with the required checks (§3).
- Dependency security: `npm audit` job, grouped Dependabot for npm and GitHub
  Actions, SonarCloud CI scan and CodeQL (`security-extended`) (§6).
- Third-party GitHub Actions pinned to full commit SHAs (SonarCloud S7637).

Still open:

- **Dependency Review Action** on pull requests — complements `npm audit` +
  CodeQL with PR-time manifest/lockfile diff checks.

## Project-specific tooling

- **Calculation-divergence dictionary** — `docs/ENGINE-QUIRKS.md` plus the
  known-limitations and research docs under `docs/reference.md` /
  `docs/research/`.
- **Data acquisition** — intentionally outside this repository; the wrapper
  consumes the committed `vendor/uesp-data/uesp-game-data.json` artifact (D2),
  so the public repo carries no UESP network/scraping code.
- **Post-patch update runbook** — `docs/reference.md` ("Updating formulas after
  an ESO patch"); the post-patch steps are documented and validated through the
  CI gates.
- **Version-update agent** — the `.claude/agents/` subagent for the automated
  patch-update flow is still not implemented; the manual runbook above remains
  the source of truth.
