# Hexis CLI Reference

## Global flags

Global flags may appear before or after the subcommand:

| Flag | Description |
| :--- | :--- |
| `-n, --namespace <NAMESPACE>` | Override resolved namespace for this invocation. |
| `--config <FILE>` | Use an explicit JSON config file and disable automatic `.hexis.json` / user config discovery. |
| `--json` | Emit compact single-line JSON on stdout and JSON-formatted runtime errors on stderr. |
| `-h, --help` | Print command help (`hexis help` is disabled; always use `--help` or `hexis <cmd> --help`). |
| `-V, --version` | Print `hexis <version>`. |

## Subcommands & flags

### `get <PATH> [KEY]...`
- Reads the entire namespace object (`{}` if absent) or one/more selected keys.
- `--raw`: Print exact stored bytes without a trailing newline. Conflicts with `KEY` and `--text`. Exits `3` if namespace is absent.
- `--text`: Print scalar value(s) without JSON quoting, one per line. Requires at least one `KEY`. Conflicts with `--json` and `--raw`. Fails with exit `4` if a requested value is an array or object.
- Single `KEY` without `--text` prints just that JSON value; multiple `KEY`s print a JSON object. Any missing key exits `3` with no partial output.

### `set <PATH> <KEY=VALUE|KEY:=JSON>...`
- Merges one or more assignments into the target's namespace. Silent on success unless `--dry-run` or `--print` is given.
- `--replace`: Replace the whole namespace instead of merging.
- `--json-values`: Parse every `KEY=VALUE` value as JSON (equivalent to using `:=` on all assignments).
- `--dry-run`: Print resulting object without writing.
- `--print`: Print resulting object after a successful write.

### `unset <PATH> <KEY>...`
- Removes one or more keys (idempotent by default). Silent on success unless `--dry-run` or `--print` is given.
- `--strict`: Exit `3` if any listed key is absent.
- `--dry-run` / `--print`: Preview without writing / print resulting object after write.

### `patch <PATH>`
- Updates a namespace via `--from <FILE>`, `--set <KEY=VALUE|KEY:=JSON>`, and/or `--remove <KEY>`.
- Application order: starts from existing namespace (or `{}` if `--replace`), merges `--from`, merges `--set`, applies `--remove`.
- `--from <FILE>`: Read a JSON object from `<FILE>`, or `-` for stdin (max 1 MiB).
- `--set <ASSIGNMENT>`: Repeatable assignment flag.
- `--remove <KEY>`: Repeatable key removal flag.
- `--replace`: Replace namespace instead of merging; requires `--set` or `--from`. Setting and removing the same key with `--replace` exits `6`.
- `--json-values`: Parse every `--set` value as JSON.
- `--dry-run` / `--print`: Preview without writing / print resulting object after write.

### `clear <PATH>`
- Idempotently removes the entire property namespace attribute without touching file contents or other namespaces. Silent on success.

### `config [get | set | unset | path]`
- `hexis config` / `hexis config get`: Show resolved namespace, resolution source, and config file paths (without `--json`, `config get` prints only the namespace string).
- `hexis config set [--project] <NAMESPACE>`: Persist `"namespace"` while preserving other JSON keys in the config file.
- `hexis config unset [--project]`: Remove `"namespace"` from the config file (deletes the file if no other keys remain).
- `hexis config path [--project]`: Print target user or `.hexis.json` config path.
- `--project`: Target the nearest `.hexis.json` from CWD (or create `./.hexis.json`). Conflicts with `--config`.

### `schema <get | set | clear> [PATH]`
`PATH` defaults to `.`. Must point to an existing non-symlink directory.
- `schema get [PATH]`: Print versioned folder schema (`{"version":1,"fields":[]}` if absent).
- `schema set [PATH] <FIELDS>` or `schema set [PATH] --from <FILE|->`: Replace the stored `<namespace>.schema` attribute. `FIELDS` and `--from` are mutually exclusive; one is required. Does not rewrite file properties.
- `schema clear [PATH]`: Remove `<namespace>.schema` while keeping file properties intact. Silent on success.

### `query [PATH] [SQL]`
`PATH` defaults to `.`. Executes one read-only SQLite query against virtual table `files`. Without `SQL`, queries `id`, `size`, and custom schema columns (`WHERE is_dir = 0 ORDER BY id`).
- `--params <JSON>`: JSON array of positional `?` bindings (default `"[]"`). Strings/numbers/null map directly, booleans map to `0`/`1`, arrays/objects bind as JSON text; integers must fit signed 64-bit SQLite integers.
- `--limit <N>`: Page size, `1`–`10000` (default `100`).
- `--offset <N>`: Rows to skip after SQL execution (default `0`).
- `--timeout-ms <N>`: Progress-handler timeout in milliseconds, `>= 1` (default `10000`). Cannot interrupt an in-flight native directory scan.
- `--index <MODE>`: Attribute index mode: `auto` (default, checks tree for changes before indexed scans), `cached` (reuse last synced cache), or `none` (live scan).
- `--index-ttl <MS>`: Reuse a synced index within `MS` milliseconds in `auto` mode (default `0`).

### `index <sync | status | clear> [PATH]`
`PATH` defaults to `.`.
- `index sync [PATH]`: Build or incrementally update the local SQLite attribute index cache.
- `index status [PATH]`: Report cache DB path, existence, entry count, size, `last_sync_ms`, and indexed custom columns.
- `index clear [PATH]`: Delete the cached index DB for `PATH` and resolved namespace.

## JSON output shapes (`--json`)

### `config` / `config get`
```json
{"namespace":"space.eidos.meta","source":"default","source_path":null,"user_config":"/home/user/.config/hexis/config.json","project_config":null,"explicit_config":null}
```

### `schema get` / `schema set`
```json
{"version":1,"fields":[{"name":"rating","type":"INTEGER"},{"name":"Review status","type":"TEXT","key":"review-status"}]}
```

### `query`
```json
{"columns":["id","rating","digest"],"rows":[{"id":"note.md","rating":5,"digest":{"$blob":"deadbeef"}}],"limit":100,"offset":0,"has_more":false}
```

### `index sync` / `index status` / `index clear`
```json
{"db_path":"/home/user/.cache/hexis/...sqlite","total":42,"added":2,"updated":1,"removed":0,"skipped_sync":false,"elapsed_ms":3.4}
```
```json
{"db_path":"/home/user/.cache/hexis/...sqlite","exists":true,"entries":42,"indexed_columns":["rating","status"],"last_sync_ms":1700000000000,"size_bytes":16384}
```
```json
{"cleared":true,"db_path":"/home/user/.cache/hexis/...sqlite"}
```

### Error envelope (stderr with `--json`)
```json
{"error":{"code":"not_found","message":"property key 'missing' not found","path":"note.md","namespace":"space.eidos.meta","key":"missing"}}
```
`path`, `namespace`, and `key` are omitted when not applicable.

## Exit codes & recovery

| Exit | `error.code` | Cause & recovery |
| :--- | :--- | :--- |
| `0` | — | Success. |
| `1` | `io` | Permission denied or filesystem I/O failure. Verify permissions and path accessibility. |
| `2` | `usage` | Invalid CLI flags or conflicting arguments (e.g., `--raw` + `KEY`, `--text` + `--json`). Fix invocation. |
| `3` | `not_found` | Target file/dir missing, key absent in `get` / `unset --strict`, `--raw` on absent namespace, or missing `--config` file. |
| `4` | `invalid` | Invalid namespace/key/JSON, corrupt envelope, symlink/reparse point/hard-linked file (`nlink > 1`), malformed `.hexis.json`, or rejected/timed-out SQL (`DELETE`/`UPDATE`/`ATTACH`/`PRAGMA`/multi-statement/duplicate column names). For corrupt envelopes, inspect via `get <PATH> --raw` and ask before `clear` or `--replace`. |
| `5` | `unsupported` | Filesystem lacks writable xattr or NTFS EA support (e.g., FAT32/exFAT/unsupported mount). Stop and report. |
| `6` | `conflict` | Same key given to both `--set` and `--remove` in `patch`. Remove the conflict. |

## Config precedence & limits

Resolution order:
1. `-n, --namespace`
2. `HEXIS_NAMESPACE` (fallback `FS_META_NAMESPACE`)
3. `--config <FILE>`
4. Nearest `.hexis.json` walking ancestors from target path (or CWD for `hexis config`)
5. User config (`$XDG_CONFIG_HOME/hexis/config.json` / `~/.config/hexis/config.json` on Unix; `%APPDATA%\hexis\config.json` on Windows)
6. Default `space.eidos.meta`

Limits:
- **Namespace**: ASCII `[A-Za-z0-9._-]`, 1–255 bytes. For folders with a schema, `<namespace>.schema` must also fit within 255 bytes.
- **Property key**: Non-empty, max 1024 bytes, no NUL bytes. For `KEY=VALUE` / `KEY:=JSON`, keys containing `=` or ending with `:` must be written via `patch --from`.
- **JSON envelope**: Max 1 MiB (`1048576` bytes), subject to stricter OS/filesystem xattr limits (e.g., ~4 KiB per attribute or inode block limit on Linux ext4).
- **Index cache directory**: Override via `HEXIS_INDEX_DIR`. Default is `~/Library/Caches/hexis` (macOS), `$XDG_CACHE_HOME/hexis` or `~/.cache/hexis` (Linux), `%LOCALAPPDATA%\hexis` (Windows).

## Windows metadata migration

Hexis uses NTFS extended attributes (EA). Older alternate data streams (ADS) remain readable. Before editing a legacy namespace, back up the folder with an ADS-aware tool and preview the changes with `hexis migrate PATH --dry-run`. Run `hexis migrate PATH` only after reviewing the plan. Migration verifies the EA bytes before removing each stream. Conflicting copies are preserved. The EA space budget is about 64 KiB per file, shared across attributes.
