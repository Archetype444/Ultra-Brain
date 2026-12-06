# Ultra-Brain

Offline flashcards for Obsidian, built around a small, auditable codebase and
minimal saved data. **MIT-licensed, with no bundled third-party runtime
packages, telemetry, accounts, remote rendering or automatic network requests.**

Inspired by **[Joey Clancy's Simple Flashcards](https://github.com/clancyj11/simple-flashcards)**.
This is a fresh implementation maintained by **Archetype444**, with the original
author's credit and MIT notice preserved in [NOTICE.md](NOTICE.md).

The plugin code is free and open source. The Obsidian application it runs inside
is proprietary. No software is guaranteed 100% secure; see [SECURITY.md](SECURITY.md)
and the [threat model](docs/THREAT-MODEL.md) for concrete protections and limits.

## Install the first release

1. Download `ultra-brain-0.1.0.zip` and `SHA256SUMS` from
   [this repository's releases](https://github.com/Archetype444/Ultra-Brain/releases).
   Use the named plugin release ZIP, **not** GitHub's “Source code” ZIP.
2. Verify the ZIP SHA-256 against its entry in `SHA256SUMS` using your system's
   checksum tool (`sha256sum`, `shasum -a 256`, or `Get-FileHash`).
3. Extract the ZIP's files into `<vault>/.obsidian/plugins/ultra-brain/`.
   Use your configured Obsidian configuration-folder name if it differs.
4. Enable **Ultra-Brain** in Settings → Community plugins. Start in a copy of
   your vault and keep a separate backup. Disable the original plugin if you
   do not want two flashcard plugins operating at once.

Obsidian 1.8.10 or newer is required. This initial release has automated host
stub tests, not a completed interactive desktop/mobile compatibility review.

## Write cards

Only direct child bullets of a bullet ending in `:::` become cards.
Ordinary prose, deeper children and code/math regions are not card syntax.
Notes are never rewritten to add IDs or scheduling fields.

```markdown
- Geography ::: #deck/Geography
    - Capital of France :: Paris
    - el perro >> the dog
    - the dog << el perro
    - uno <> one
    - The sky is {blue}
    - {1|Paris} is in {1|France}; {2|Berlin} is in Germany
    - Inner planets ;;
        - Mercury
        - Venus
        - Earth
        - Mars
```

| Syntax | Meaning |
| --- | --- |
| `Question :: Answer` | Basic card |
| `Question >> Answer` | Forward card |
| `Answer << Question` | Prompts from the right |
| `Term <> Translation` | Two cards, one per direction |
| `{answer}` / `{1|answer}` | Cloze; equal group numbers hide together |
| `Prompt ;;` | The indented children form a multiline answer |

A card-level `#deck/Name` overrides its block tag. A block tag overrides the first
deck tag elsewhere in the note. Nested decks such as `#deck/Spanish/Verbs` are
supported. Change the `deck` prefix in settings.

## Review

The ribbon reviews the **current note**. Commands also let you review due cards
in included folders, choose a deck, browse cards, and toggle inline review.
The card browser searches prompts/answers/decks, opens source notes, and supports
review, suspension and confirmed schedule resets.

In the modal, Space reveals and 1–4 rate Again / Hard / Good / Easy. Rating is
serialized; double clicks cannot skip a card while a save is pending. Turning
spaced repetition off makes review a flip-through without writing ratings.
Scheduling follows an SM-2-inspired interval system; it is not a verbatim
implementation of a specific published SM-2 specification.

Inline review is available in the Markdown editor and uses the same real-note
identity as modal review. CSS blur is only a study aid, not secrecy or encryption.
For bidirectional or grouped cards on one line, an inline rating applies to that
line's card group; use modal review for separate ratings.

Use **Included folders** to limit reading to specific vault folders. An empty
setting means all Markdown notes for an explicitly requested vault/deck/browser
scan. There is no background vault scan on startup. Current-note and inline
review respect the same folder scope.

## What is saved

`data.json` stores settings, a random local HMAC key, opaque hashed note identities,
and scheduling numbers (dates, intervals, reviews, lapses, suspension). It does
**not** store prompts, answers, note filenames, or raw file paths. Folder names
you explicitly enter in Included folders are saved as that setting.

HMAC is not encryption. Someone holding the data file and its local key can test
guesses about content/paths. Timestamps and review activity remain metadata.
See [PRIVACY.md](PRIVACY.md).

Renames while the plugin is enabled retain identity. Disabling card syntax does
not prune history. Editing card text creates a new identity and starts fresh;
old opaque schedules are retained until you explicitly clear history. This avoids
storing text for fuzzy matching. Renames performed while the plugin is disabled
cannot be mapped automatically. Duplicate cards are distinguished by occurrence
within a note; reordering identical duplicates cannot establish semantic identity.

There is no automatic import of the old plugin's plaintext data file. The two
plugins use different IDs and folders; this release is a fresh starting point.

## Update from inside the plugin

1. Manually download a **newer** Ultra-Brain release ZIP and `SHA256SUMS` from
   the trusted GitHub release.
2. Open Ultra-Brain settings → **Import ZIP…**, select the ZIP, and paste its
   64-character ZIP SHA-256.
3. Verify the package, inspect the version, and confirm installation.
4. Restart Obsidian to load the new code. The updater does not hot-load JavaScript.

No request is made to GitHub by the plugin. The releases link opens only when
you click it. The updater checks the outer checksum, exact file allowlist,
plugin/repository identity, version/minimum host version, internal hashes, ZIP
CRC, bounds, duplicate names and file types. Compressed, encrypted, symlinked,
unexpected, oversized and path-bearing entries are rejected. Only this project's
uncompressed release ZIP format is supported.

Before replacement it verifies a local recovery copy, journals the operation,
replaces the manifest last, and verifies written files. Failures attempt a full
rollback; interrupted updates are recovered at the next plugin load. This is a
recoverable multi-file operation, not a guarantee of filesystem atomicity.
Recovery folders contain plugin code/licenses, not notes or `data.json`; keep
them until the update is known to work, then remove old copies manually.

**A checksum is not an author signature.** It detects corruption or a mismatch
with the release you selected. A compromised publisher can replace both the ZIP
and checksum. Only install code from a release you trust; optionally verify its
GitHub build attestation separately. No code scanner can certify an arbitrary
future update as safe.

This GitHub distribution intentionally does not target the Obsidian community
directory: that directory's policies prohibit plugins updating themselves.

## Build and iterate

Node 24+ and npm are required. All build dependencies are FOSS and exactly pinned.

```sh
npm ci --ignore-scripts
npm run check
npm audit --audit-level=low
npm run package
```

The tests exercise parsing, privacy/schema invariants, identities, review shortcuts,
concurrent saves, ZIP attacks and update recovery using synthetic data and host
stubs. `scripts/audit.mjs` checks runtime capabilities, external imports, dependency
licenses and integrity pins. These checks are defense in depth, not a formal proof.

`npm run package` creates a deterministic ZIP, hashes, source build information,
SBOM and individual installation files under `dist/release/`. No signing secret
or cloud service is required for building.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the release process. Open an issue with
the behavior you want to change, iterate on a branch, run the checks and publish
a new version. The GitHub **Release** workflow can be run manually from main or
by pushing a matching `vMAJOR.MINOR.PATCH` tag. It tests, packages, attests and
publishes release assets using GitHub's scoped workflow token.
