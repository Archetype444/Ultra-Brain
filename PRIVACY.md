# Privacy

Ultra-Brain does not initiate network requests, require accounts, use telemetry,
render remote content, embed web images, or perform automatic update checks.
Links to the public GitHub release page open in a browser only after a click.
GitHub and that browser then see normal connection information such as your IP;
the plugin does not attach card or vault data.

The plugin reads the current note for current-note/inline review. Whole-scope,
deck and browser commands read Markdown notes in the Included folders setting
(all Markdown notes if empty). Editor parsing takes place in memory. No full-vault
scan happens on startup and the plugin never edits note contents.

Persisted fields are strictly validated: settings, schema version, a local random
HMAC key, HMAC(path) → random note-token mappings, and HMAC(card identity) →
scheduling numbers/suspension flags. Prompt/answer strings and note filenames
are not serialized. Explicit folder scope names are settings and are serialized.
Review dates and activity remain metadata. This file is not encrypted by the
plugin; use device/vault encryption and appropriate backups where necessary.
HMAC with a key stored alongside the data is data minimization, not protection
against an attacker who already has the complete data file and can guess content.

Old opaque records remain after edits/deletions, to avoid silent history loss.
Clear all history is explicit and confirmed; it removes schedules but retains
settings and opaque note identities. Removing the plugin's data file resets all
identities, key, settings and history. Backups and sync history can retain previous
copies. Filesystem deletion is not guaranteed secure erasure.

No original Simple Flashcards data is read, migrated or changed automatically.
Update recovery folders contain only plugin installation files and license notices.
Obsidian, other plugins, operating-system services and your sync provider are
outside this plugin's control and may have their own storage/network behavior.
