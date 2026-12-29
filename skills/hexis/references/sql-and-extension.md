# SQL Reference & Loadable `fs_meta` Extension

`hexis query` runs SQL against a temporary in-memory SQLite database with the `fs_meta` virtual table mounted as `files` and `PRAGMA query_only=ON`. Custom columns come from the root folder's `<namespace>.schema` attribute (`space.eidos.meta.schema` by default).

## Built-in `files` system columns

| Column | SQLite type | Description |
| :--- | :--- | :--- |
| `_id` | `TEXT PRIMARY KEY` | POSIX relative path from root (e.g. `docs/spec.pdf`). |
| `id` | `TEXT` | Alias of `_id`; supports fast O(1) equality lookups (`WHERE id = ?`). |
| `path` | `TEXT` | Relative path (same as `id`). |
| `name` | `TEXT` | File or directory basename. |
| `extension` | `TEXT` | Lowercase extension without dot; `NULL` when missing (empty string on directories in scans). |
| `size` | `INTEGER` | `stat.st_size` in bytes (not recursive folder size for directories). |
| `mtime` | `TEXT` | ISO 8601 UTC modification timestamp. |
| `_created_at` | `TEXT` | ISO 8601 UTC birth/creation timestamp (`NULL` when unavailable; never falls back to `mtime`). |
| `_updated_at` | `TEXT` | Same ISO 8601 UTC modification timestamp as `mtime`. |
| `is_dir` | `INTEGER` | `0` for regular file, `1` for directory. |
| `file` | `TEXT` | JSON attachment array (`id`, `name`, `uri`, `size`, `mediaType`); `NULL` for directories. |
| `mimetype` | `TEXT` | Inferred MIME type; `NULL` for directories. |
| `mime_type` | `TEXT` | Alias of `mimetype`. |
| `__fs_meta_remove_key` | `TEXT HIDDEN` | Write-only command column for retiring a storage key in the loadable extension. |

Scan exclusions:
- The queried root directory itself is **not** a row.
- Dot-prefixed hidden files/folders (`.git`, `.DS_Store`, `.hexis.json`, `.xmeta.json`, etc.), symlinks/reparse points, and default ignores (`node_modules`, `target`, `.git`, `.graft`) are excluded from general scans.

## Type mapping & parameter binding

- **Stored JSON -> SQLite column**: `null` / missing -> `NULL`; `true`/`false` -> `1`/`0`; integer -> `INTEGER`; float -> `REAL`; string -> `TEXT`; JSON array/object -> JSON `TEXT`.
- **`--params` JSON array -> SQLite `?`**: strings -> `TEXT`, integers fitting `i64` -> `INTEGER`, floats -> `REAL`, booleans -> `1`/`0`, `null` -> `NULL`, objects/arrays -> JSON `TEXT`.
- **SQLite result -> `--json` row**: `NULL` -> `null`; `INTEGER`/`REAL`/`TEXT` -> JSON number/string; `BLOB` -> `{"$blob":"<lowercase hex>"}`.

## Practical `hexis query` recipes

```sh
# 1. List files only with stable ordering and pagination
hexis --json query "./library" \
  "SELECT id, name, size, rating FROM files WHERE is_dir = 0 ORDER BY rating DESC, id ASC" \
  --limit 50 --offset 0

# 2. Direct point lookup by relative path (does not walk the tree)
hexis --json query "./library" \
  "SELECT id, size, status, tags FROM files WHERE id = ?" \
  --params '["contracts/2026.pdf"]'

# 3. Filter a JSON array column (e.g., tags = ["design", "urgent"])
hexis --json query "./library" \
  "SELECT id, tags FROM files WHERE is_dir = 0 AND json_valid(tags) AND EXISTS (SELECT 1 FROM json_each(files.tags) WHERE value = ?) ORDER BY id" \
  --params '["urgent"]'

# 4. Query inside a JSON object property (e.g., meta = {"owner":"team"})
hexis --json query "./library" \
  "SELECT id, json_extract(meta, '$.owner') AS owner FROM files WHERE is_dir = 0 AND json_extract(meta, '$.owner') = ? ORDER BY id" \
  --params '["team"]'

# 5. Aggregate counts and total bytes by status (always give expressions unique AS aliases)
hexis --json query "./library" \
  "SELECT COALESCE(status, '(unset)') AS status, COUNT(*) AS file_count, SUM(size) AS total_bytes FROM files WHERE is_dir = 0 GROUP BY status ORDER BY file_count DESC"

# 6. Inspect directories only
hexis --json query "./library" \
  "SELECT id, name, mtime FROM files WHERE is_dir = 1 ORDER BY id"
```

### Query performance & indexing notes

- Sorting by supported system columns (`_id`, `id`, `path`, `name`, `extension`, `size`, `_created_at`, `_updated_at`, `mtime`, `is_dir`) with default `BINARY` collation executes on scanned stats before reading xattrs for rows cut off by pagination.
- General scans still enumerate directory entries first unless `--index cached` is used (after `hexis index sync`) or an equality lookup on `_id` / `id` / `path` is used.
- `hexis query` blocks SQL writes, `ATTACH`, `PRAGMA`, `load_extension`, `fs_meta_patch`, and multiple statements.

## Separate loadable SQLite extension (`fs_meta`)

Use the loadable `fs_meta` extension (`libfs_meta.so` on Linux, `libfs_meta.dylib` on macOS, `fs_meta.dll` on Windows) when embedding into a SQLite host application or running transactional SQL `UPDATE` / `DELETE` statements.

### Creating the virtual table

```sql
.load ./target/release/libfs_meta

CREATE VIRTUAL TABLE files USING fs_meta(
    root = '/path/to/space',
    fields = 'tags TEXT, rating INTEGER, status TEXT',
    namespace = 'space.eidos.meta',
    ignore = 'dist,build',
    on_delete = 'clear_meta',
    index = 'auto',
    index_ttl = 0
);
```

Parameters:
- `root` (required): Absolute path, or path relative to the owning SQLite database file (`:memory:` resolves against CWD). `root='.'` keeps file-backed databases portable (`SELECT fs_meta_root_mode()` returns `'database'`).
- `fields`: Comma-separated `col TYPE` pairs or JSON array `[{"name":"Review status","type":"TEXT","key":"review-status"}]`. Omit `fields` to load the root directory's `<namespace>.schema`; explicit `fields=''` forces system columns only.
- `namespace`: Default `"space.eidos.meta"`.
- `ignore`: Extra comma-separated ignore names appended to defaults (`node_modules,target,.git,.graft`).
- `on_delete`: `"clear_meta"` (default, clears only this namespace's metadata) or `"delete_file"` (irreversibly removes physical files or empty directories; non-empty directories fail).
- `index` / `index_ttl`: `auto`, `cached`, `none`, or an explicit index file path outside the tree; TTL in ms.

### Transactional SQL `UPDATE`, `DELETE`, and scalar functions

- **`UPDATE`**: Merges assigned custom columns into the file's JSON envelope. Setting a column to `NULL` removes its key; JSON array/object text (e.g. `'["a","b"]'`) is stored as structured JSON rather than a string.
- **`DELETE`**: Clears namespace metadata under default `on_delete='clear_meta'`.
- **Transactions & savepoints**: Virtual-table `UPDATE`/`DELETE` participate in in-process `BEGIN` / `SAVEPOINT` / `ROLLBACK` (pre-write envelopes are restored in memory; this does not provide crash atomicity or multi-writer locking). `DROP TABLE` with pending writes fails until committed or rolled back.
- **Retiring keys**: After rebuilding the table with a column removed, run `UPDATE files SET __fs_meta_remove_key = 'old_key' WHERE ...` inside a transaction to clean up retired keys while keeping rollback support.
- **Scalar functions** (direct-only; work without a virtual table, including on the root directory itself; writes are immediate and **not** rolled back by SQL transactions):
  - `fs_meta_read(path, namespace)` -> returns full JSON object (`{}` if absent).
  - `fs_meta_patch(path, namespace, set_json, remove_json)` -> merges `set_json`, removes keys in `remove_json` array, returns resulting JSON object.
  - `fs_meta_capabilities()` -> returns JSON array of supported extension capabilities (including `folder-schema`, `metadata-api`, `directory-properties`, `attr-index`).
