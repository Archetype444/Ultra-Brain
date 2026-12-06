# Third-party software

No third-party npm package is bundled into Ultra-Brain's runtime JavaScript.
The runtime imports `obsidian`, `@codemirror/state`, and `@codemirror/view` from
the host application. CodeMirror is MIT-licensed. The Obsidian API declarations
are MIT-licensed; the Obsidian application itself is proprietary and is not
distributed by this project.

The build uses esbuild (MIT) and TypeScript (Apache-2.0). All development
dependencies are exactly pinned in package-lock.json with integrity hashes.
Their license metadata is checked by scripts/audit.mjs. Each release includes
SBOM.json listing these packages, versions, roles, licenses and integrity hashes.
Package license texts remain with the packages when development dependencies
are installed. No proprietary SDK implementation is copied into the plugin.

See NOTICE.md for full credit to Joey Clancy's original Simple Flashcards idea
and workflow, together with the original MIT notice.
