# Hexis 0.8.0

- Use `hexis` for all CLI commands. Installers and archives now ship one CLI. Update scripts to use the new command before upgrading. Existing user files and settings are left in place.
- The loadable SQLite extension remains `fs_meta`. The default metadata namespace remains `space.eidos.meta`.
- Windows now stores properties in native NTFS extended attributes (EA). Legacy alternate data streams (ADS) remain readable. Writes to a legacy namespace require migration first.

## Upgrading on Windows

Back up the target with an ADS-aware tool, then run `hexis migrate PATH --dry-run`. Review the results before running `hexis migrate PATH`. Migration processes directories recursively, verifies the new bytes before removing a stream and preserves conflicting copies. NTFS shares about 64 KiB of EA space per file.

[Install Hexis](https://eidos.space/hexis#install) · [CLI reference](https://eidos.space/hexis/docs/cli.md)
