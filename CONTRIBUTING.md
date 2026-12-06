# Iterating on Ultra-Brain

Keep this repository as the source of truth. Open an issue describing a concrete
behavior, work on a branch, and keep changes reviewable. Credit retained from the
original project must remain in NOTICE.md and releases.

1. Install Node 24+ and run `npm ci --ignore-scripts`.
2. Make a change and add regression tests for meaningful privacy, security,
   scheduling or updater behavior.
3. Run `npm run check` and `npm audit --audit-level=low`.
4. Test the plugin interactively in a disposable Obsidian vault on each supported
   platform. Never use a real private vault as a test fixture.
5. Run `node scripts/bump.mjs 0.1.1` (substitute the next stable version), update
   CHANGELOG.md, and rerun checks. Do not reuse a release version or overwrite assets.
6. Merge to main, then run the GitHub **Release** workflow manually or push a tag
   matching the version (`v0.1.1`). The workflow builds, tests, scans dependencies,
   packages deterministic uncompressed ZIPs, attests assets, and publishes them.
7. Verify the download/checksum and test import from the previous plugin version.

The release workflow uses GitHub's ephemeral repository-scoped token. No personal
access token, signing secret, paid service, proprietary build tool or telemetry is
required. CI build provenance is useful for tracing an artifact to a workflow, not
a guarantee that its source code is safe.

Architecture: model/crypto/store manage validated minimal persistence; parser is
pure; scheduler computes intervals; UI uses text-only DOM; inline.ts bridges to
the editor with the real file identity; zip/update handle strictly bounded manual
imports. tests/host.ts supplies a small Obsidian fake for modal regression tests.
Runtime imports must remain limited to host-provided Obsidian and CodeMirror.

Do not add automatic networking, raw card caches, unsafe HTML rendering, implicit
history pruning, unbounded archive extraction or lifecycle scripts to the build.
These constraints are checked in scripts/audit.mjs where practical; reviewers must
also check indirect/aliased calls and semantics that static pattern checks miss.
