# Security policy

Only the latest published version is maintained. No version is certified 100%
safe. The plugin runs with Obsidian's privileges; there is no enforced host
permission sandbox. The plugin code is MIT-licensed; the Obsidian host is not FOSS.

Use GitHub's private vulnerability reporting on this repository's Security page
if it is enabled. Otherwise contact the maintainer through their GitHub profile
to arrange a private report before disclosing sensitive exploit details. Ordinary
non-sensitive bugs and improvement requests can use GitHub issues. Never attach
private notes, credentials or a real vault to a public issue.

The concrete design, limits and expected attacker capabilities are documented in
[docs/THREAT-MODEL.md](docs/THREAT-MODEL.md). Updates are executable code. A SHA-256
from the same GitHub release is an integrity comparison, not a publisher signature.
The release workflow also produces GitHub build provenance; verifying that is an
additional manual trust check and does not establish that source code is benign.

Automated checks cover forbidden network/dynamic execution APIs, text-only display,
data schema restrictions, build imports and dependency licenses. Tests use synthetic
notes and a simulated host. Real Obsidian desktop/mobile integration, external
penetration testing and independent security review remain necessary before making
stronger assurance claims.
