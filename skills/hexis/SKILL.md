---
name: hexis
description: Read, write, query, and organize native file metadata (macOS/Linux xattr, Windows NTFS EA) using the hexis CLI and its bundled SQLite engine. Use when the user wants to tag, rate, annotate, or inspect custom properties on local files or directories, define folder schemas, run SQL queries over files, manage hexis namespaces or attribute indexes, batch-update file metadata, or integrate the fs_meta SQLite extension.
compatibility: Requires the hexis CLI on a filesystem with writable extended attributes (xattr on macOS/Linux) or NTFS extended attributes (Windows).
---

# Hexis

`hexis` manages custom file and directory metadata stored natively in extended attributes (`xattr` on macOS/Linux) or NTFS extended attributes (EA on Windows). SQLite and the `fs_meta` virtual-table extension are bundled inside `hexis`, so folder queries work without external `sqlite3` or database setup.

Key execution rules:
- Folder schemas live in `<namespace>.schema` on the root directory (`space.eidos.meta.schema` by default); changing schemas never rewrites file properties.
- `hexis query` is strictly read-only. Use `set`, `patch`, `unset`, or `clear` for edits.
- CLI property writes take effect immediately and cannot be rolled back by SQL transactions.
- Derived attribute indexes live in OS cache (or `HEXIS_INDEX_DIR`); native xattr/EA remains the source of truth.
- Never invent `hexis scan`, `hexis serve`, or web UI commands. Eidos Lite is a separate GUI sharing `space.eidos.meta` (its file metadata UI requires a Spark license).

## 1. Pre-flight check

Verify `hexis` is installed before running commands (note: `hexis help` is disabled; use `--help` or `hexis <command> --help`):

```sh
hexis --version
hexis --help
```

If `hexis` is missing, ask the user before installing or provide the official installer:
- **macOS / Linux**: `curl -fsSL https://eidos.space/hexis/install.sh | sh`
- **Windows PowerShell**: `powershell -nop -c "irm https://eidos.space/hexis/install.ps1 | iex"`
- **From source**: `cargo install --path . --locked`

## 2. Quick command selection

Always pass `--json` when scripting or inspecting results so stdout is compact JSON and runtime errors emit structured JSON on stderr.

| Goal | Command |
| :--- | :--- |
| Inspect effective namespace & config paths | `hexis --json config get` (run in target dir) |
| Set/unset default user or project namespace | `hexis config set [--project] <NS>` / `hexis config unset [--project]` |
| Read all properties or selected keys | `hexis --json get "<path>" [KEY...]` |
| Read scalar value(s) without JSON quotes | `hexis get "<path>" <KEY...> --text` |
| Read raw attribute bytes | `hexis get "<path>" --raw` |
| Merge/set typed properties (`=` / `:=`) | `hexis --json set "<path>" <KEY=VAL\|KEY:=JSON>... [--dry-run] [--print]` |
| Merge/set/remove keys or pipe JSON | `hexis --json patch "<path>" [--set ...] [--remove KEY] [--from -] [--dry-run] [--print]` |
| Remove specific keys | `hexis --json unset "<path>" <KEY...> [--strict] [--dry-run] [--print]` |
| Remove entire namespace on target | `hexis --json clear "<path>"` |
| Inspect, replace, or clear folder schema | `hexis --json schema get\|set\|clear "<dir>"` |
| Run read-only SQL over a folder | `hexis --json query "<dir>" "<SELECT ...>" --params '[...]'` |
| Sync, inspect, or clear attribute index cache | `hexis --json index sync\|status\|clear "<dir>"` |

## 3. Standard safe workflow

Follow **Scope -> Namespace -> Read -> Preview -> Write -> Verify**:

1. **Clarify missing scope**: Confirm target file/folder path(s), property keys/types/values, namespace (if non-default), and whether the task is read-only or a mutation. Never guess unrelated files or keys.
2. **Resolve namespace safely**: Precedence order is:
   1. `-n` / `--namespace <NS>`
   2. `HEXIS_NAMESPACE` (fallback `FS_META_NAMESPACE`)
   3. `--config <FILE>`
   4. Nearest `.hexis.json` walking up from the target `<path>` (or CWD for `hexis config`)
   5. User config (`$XDG_CONFIG_HOME/hexis/config.json` / `%APPDATA%\hexis\config.json`)
   6. Default `space.eidos.meta`

   **Pitfall**: `hexis --json config get` has no `<path>` argument and resolves `.hexis.json` from CWD, whereas `get`/`set`/`schema`/`query`/`index` resolve from `<path>`. Run `config get` inside the target directory (or file's parent directory). If the user requested a specific namespace, pass `-n "<NS>"` explicitly. Do not modify `.hexis.json` or user config unless requested.
3. **Read before writing**: Inspect current values (`hexis --json get "<path>"`) and folder schema (`hexis --json schema get "<dir>"`) so you retain before-values and avoid clobbering existing fields.
4. **Preview then write**: Run `--dry-run` on `set`/`patch`/`unset`, then write with `--print`.
5. **Verify & report**: Re-read with `hexis --json get "<path>"` (or a verification `query`) and report exact path(s), resolved namespace, before/after values, `hexis --version`, and any failures. Target file contents must remain untouched.

## 4. Core playbooks

### Typed property writes (`=`, `:=`, `--from -`)

- `KEY=VALUE` always writes a JSON string (`rating=5` writes `"5"`, not `5`).
- `KEY:=JSON` parses `VALUE` as JSON (`rating:=5`, `archived:=false`, `tags:='["review","draft"]'`, `meta:='{"owner":"team"}'`, `note:=null`). Or pass `--json-values` so every `KEY=VALUE` parses as JSON.
- `key:=null` stores JSON `null`; `unset` deletes the key.
- Prefer piping JSON to `patch --from -` whenever keys contain `=` or end with `:`, or when values come from user/untrusted text or contain newlines/quotes:

```sh
hexis --json get "note.md"
hexis --json set "note.md" status=Active rating:=5 --dry-run
hexis --json set "note.md" status=Active rating:=5 --print
printf '%s' '{"tags":["review","draft"],"archived":false}' | hexis --json patch "note.md" --from - --print
```

### Folder schemas

`hexis schema set` **replaces** the entire folder schema (it does not append). Always read the current schema first and include existing columns you want to keep:

```sh
hexis --json schema get "./notes"
hexis --json schema set "./notes" "rating INTEGER, status TEXT, tags TEXT"
```

For column names with spaces/Unicode or decoupled storage keys, pass versioned JSON (`version: 1`):

```sh
printf '%s' '{"version":1,"fields":[{"name":"Review status","type":"TEXT","key":"review-status"},{"name":"rating","type":"INTEGER"}]}' \
  | hexis --json schema set "./notes" --from -
```

Schema rules:
- Supported types: `TEXT`, `INTEGER`, `REAL`, `BLOB`.
- Reserved system column names (cannot be used): `_id`, `id`, `name`, `extension`, `size`, `_created_at`, `_updated_at`, `mtime`, `path`, `is_dir`, `file`, `mimetype`, `mime_type`, `__fs_meta_remove_key`.
- Only the queried root folder's `<namespace>.schema` applies; parent and nested schemas are never merged.
- Keep `key` unchanged if you rename a SQL `name` so existing file properties remain readable.

### Built-in SQL queries

```sh
# Default listing (id, size, and custom columns for files)
hexis --json query "./notes"

# Parameterized, sorted, paginated query (prefer is_dir = 0 for files only)
hexis --json query "./notes" \
  "SELECT id, rating, status FROM files WHERE is_dir = 0 AND rating >= ? ORDER BY rating DESC, id ASC" \
  --params '[4]' --limit 50 --offset 0

# Direct O(1) lookup by relative POSIX path
hexis --json query "./notes" "SELECT id, size, tags FROM files WHERE id = ?" --params '["sub/note.md"]'

# Filter JSON array column (tags) with SQLite json_each
hexis --json query "./notes" \
  "SELECT id FROM files WHERE is_dir = 0 AND json_valid(tags) AND EXISTS (SELECT 1 FROM json_each(files.tags) WHERE value = ?) ORDER BY id" \
  --params '["urgent"]'
```

Query behavior:
- Without `is_dir = 0`, `files` includes both files and directories below the root (never the root itself).
- Hidden dot-entries, symlinks, and default ignore names (`node_modules`, `target`, `.git`, `.graft`) are excluded from scans.
- JSON booleans project to SQLite `1`/`0`; JSON arrays/objects project as JSON text; NULL/missing becomes SQL `NULL`; BLOB columns return `{"$blob":"<hex>"}`.
- Output column names must be unique (use `AS` aliases for expressions/duplicates).
- `--limit` defaults to `100` (max `10000`); use deterministic `ORDER BY ..., id` when paging via `--offset` while `has_more` is `true`.

### Batch updates across matching files

`hexis query` is read-only. To update files matching a condition:
1. Run `hexis --json query "<dir>" "SELECT id FROM files WHERE ... ORDER BY id" --params '[...]' --limit 500 --offset 0` (page until `has_more` is `false`).
2. For large sets or destructive edits (`unset`, `clear`, `--replace`), confirm the matched target list and count with the user before writing.
3. Update each `<dir>/<id>` via `hexis --json set` or `hexis --json patch --from -` (CLI writes automatically write-through to an existing attribute index).
4. Re-run the `hexis --json query` to verify the batch result.

For transactional SQL `UPDATE` / `DELETE` across many rows via an external SQLite host, see [references/sql-and-extension.md](references/sql-and-extension.md).

### Attribute index cache (v0.7.0+)

- Default `--index auto` checks the directory tree for changes before serving indexed scans; `--index-ttl <MS>` reuses a recently synced index within `<MS>` milliseconds.
- For fast repeated read-only queries on stable trees:

```sh
hexis --json index sync "./notes"
hexis --json query "./notes" "SELECT id, rating FROM files WHERE status = ? ORDER BY rating DESC" --params '["Active"]' --index cached
```

- Use `--index none` to bypass the disk cache completely, `hexis --json index status "<dir>"` to inspect cache path/entries, and `hexis --json index clear "<dir>"` to remove it. Use `HEXIS_INDEX_DIR` to relocate cache storage.

## 5. Safety guardrails & exit codes

- **Existing targets only**: Never creates files or modifies file contents.
- **Rejected targets**: Symlinks, Windows reparse points, and Unix regular files with multiple hard links (`nlink > 1`) are rejected on write.
- **No inheritance**: Directory properties apply only to that directory.
- **Corrupt envelopes**: Never silently overwrite corrupt JSON (`exit 4`) with `--replace` or `clear`. Inspect with `hexis get "<path>" --raw` and ask the user how to proceed.
- **Whole-namespace destructive ops**: Only use `clear` or `--replace` when explicitly requested; otherwise prefer `set`, `patch`, or `unset`.

| Exit | JSON `error.code` | Meaning |
| :--- | :--- | :--- |
| `0` | — | Success |
| `1` | `io` | I/O or permission failure |
| `2` | `usage` | Invalid CLI flags or combination |
| `3` | `not_found` | Missing target path, key (in `get` / `unset --strict`), or `--config` file |
| `4` | `invalid` | Invalid data, SQL query, target (symlink/hardlink), namespace, or config |
| `5` | `unsupported` | Filesystem does not support xattr / EA |
| `6` | `conflict` | Same key passed to `--set` and `--remove` in `patch` |

## References

- Load [references/cli-reference.md](references/cli-reference.md) for all subcommand flags, exact JSON stdout/stderr schemas, config paths, and size/character limits.
- Load [references/sql-and-extension.md](references/sql-and-extension.md) for the `files` system column schema, SQL recipes, and loading/using the `fs_meta` SQLite extension (including transactional SQL `UPDATE`/`DELETE` and scalar functions).

## Windows metadata migration

Hexis uses NTFS extended attributes (EA). Older alternate data streams (ADS) remain readable. Before editing a legacy namespace, back up the folder with an ADS-aware tool and preview the changes with `hexis migrate PATH --dry-run`. Run `hexis migrate PATH` only after reviewing the plan. Migration verifies the EA bytes before removing each stream. Conflicting copies are preserved. The EA space budget is about 64 KiB per file, shared across attributes.
