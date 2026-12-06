# Threat model and known limits

## Protected behaviors

- The plugin does not send vault data to servers or load remote rendering assets.
- Display uses text APIs. Markdown links, HTML, scripts and image syntax are not
  interpreted as active content in review/browser screens.
- Stored scheduling does not contain prompts, answers or note filenames. The
  schema rejects unexpected fields rather than silently copying unknown objects.
- Full HMAC-SHA-256 identities distinguish files and duplicate occurrences.
  Note/folder renames while enabled remap opaque identities. Disabled syntax,
  edits and deletions never trigger automatic schedule pruning.
- Persistence operations are serialized; failed saves do not commit draft memory.
  Review buttons/hotkeys do not accept overlapping ratings.
- Update entry names are an exact allowlist, never filesystem paths from an archive.
  The parser supports only uncompressed classic ZIPs, validates central/local
  consistency and CRC, and rejects symlinks, duplicate entries, encryption,
  compression, multi-disk records, gaps, overlaps, extras and large payloads.
- The importer checks a user-supplied outer SHA-256 and per-file hashes, pinned
  repository/plugin identity, stable monotonically newer version and minimum host.
- Executable replacements require confirmation, verified backups, a recovery journal,
  write verification and restart. Note files and data.json are not in the updater's
  write allowlist. Recovery validates all backup hashes before writing any file.
- A note is limited to 2 MiB, a ZIP to 4 MiB, an installation entry to 2 MiB,
  and a whole-scope scan to 50,000 cards. No background vault scan runs at startup.

## Outside the protection boundary

The host application, OS, browser, other plugins, malicious local users, filesystem
symlink tricks in an already-compromised installation, the release publisher and
GitHub account security are trusted. Obsidian grants plugins broad privileges;
source-level restrictions do not create an OS sandbox. Device encryption, backup
and account protection remain necessary for sensitive data.

A malicious update can contain arbitrary plugin code. Checksums do not prove author
identity and cannot make that code safe. Obtain the hash from the intended trusted
release, review its changes and optionally verify GitHub's attestation. Signing/key
management within the plugin is not implemented in this initial release.

HMAC keys are stored locally with schedules. An attacker possessing that data can
guess candidate paths/content and compare them; metadata is not encrypted or
anonymous. Folder filters are application behavior, not privilege boundaries.

The updater has recovery, not transactionally atomic multi-file replacement. A
power failure, external file modification, damaged backup, or filesystem error can
still require manual reinstallation. A complete marker and recovery directory are
retained; multiple update recovery directories can accumulate. No user content is
included. An interrupted update can require an extra restart after recovery.

Renames while disabled cannot be reconstructed without stored filenames or note
IDs. Editing card text makes a new identity. Identical duplicate occurrences are
distinguished by position among identical cards, not a durable embedded note ID.
Cross-device simultaneous writes and sync conflicts are not resolved by a CRDT;
use independent backups. Extremely large notes/vaults may still be slow below limits.

The Markdown editor's underlying CodeMirror access uses Obsidian's exposed editor
instance and should be checked when upgrading the host. Tests simulate Obsidian
and do not establish desktop/mobile UI compatibility or cross-platform durability.

## Assurance record

The repository contains executable regression tests and a build capability/license
audit. CI uses lockfile installs with lifecycle scripts disabled, pinned Actions
commits and a dependency advisory check. Release assets include hashes, an SBOM,
source build information and GitHub provenance. Exact results for the first release
are recorded in docs/VALIDATION.md after the release checks complete.
