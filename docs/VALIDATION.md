# Initial release validation

Version: 0.1.0. This records executed checks, not a security certification.

| Check | Result |
| --- | --- |
| Strict TypeScript check | Passed |
| Automated tests | 61 passed, zero failed or skipped |
| Runtime source/capability audit | Passed: 10 source modules; only Obsidian/CodeMirror host imports; no bundled third-party npm packages |
| Dependency license and integrity audit | Passed; development package license metadata is FOSS and registry sources have integrity pins |
| Current npm advisory scan | Zero known advisories at the initial build; this can change |
| Standard Python ZIP reader/CRC test | Passed; exact seven root entries, uncompressed, matching individual release files |
| UI test method | Simulated Obsidian host, synthetic cards, current-card shortcuts, double rating, literal HTML/image strings, unrevealed cloze DOM |
| Update test method | Synthetic releases and in-memory filesystem, malicious ZIP variants, checksum/identity/version failures, rollback and interrupted recovery |

The critical regression cases include no stored prompt/answer/filename strings,
distinct card identities for duplicate text in different notes and repeated cards,
the original Aa/B@ 32-bit collision example, real-file inline/modal identity,
rename preservation, retained history after syntax changes/edits, serialized
concurrent saves and failed-save rollback. None of these tests opens a private vault.

CI and Release run the checks afresh from the committed lockfile. The release's
BUILD-INFO.json records the source commit and input hashes, SBOM.json lists build
dependencies, SHA256SUMS covers artifacts, and the release workflow produces
GitHub build provenance. Runtime package checksums are not author signatures.

Interactive real-Obsidian desktop/mobile integration, cross-device sync conflict
handling, power-loss filesystem tests, external penetration testing and independent
security review have not been completed. The initial release should first be tried
in a disposable vault. See SECURITY.md and docs/THREAT-MODEL.md.
