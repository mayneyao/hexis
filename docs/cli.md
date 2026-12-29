# CLI Reference

`hexis` is a standalone binary for reading, writing,
and querying file metadata. It bundles SQLite and the `fs_meta` extension, so
folder queries require no external SQLite installation or `.load` step. Native
extended attributes (xattr) / NTFS extended attributes remain the
source of truth, with an optional rebuildable local attribute index for faster
repeated queries.

Eidos Lite provides a general-purpose GUI. File metadata management in Eidos Lite
requires a [Spark license](https://eidos.space/spark#file-metadata); it shares
the default `space.eidos.meta` namespace with Hexis. `hexis` provides direct
property edits and folder queries without an embedded UI or application server.

## Installation

macOS (Apple Silicon and Intel) and Linux (ARM64 and x86-64):

```bash
curl -fsSL https://eidos.space/hexis/install.sh | sh
```

Windows (x86-64), in PowerShell:

```powershell
powershell -nop -c "irm https://eidos.space/hexis/install.ps1 | iex"
```

The installers download the native binary, verify its checksum and version,
install `hexis` to `~/.local/bin`. Re-run to update. On Unix, add that directory to your shell's
`PATH` if it is not already included; the Windows installer adds it to the user
and current-session `PATH`.

Installer environment variables: `HEXIS_VERSION`, `HEXIS_INSTALL_DIR`,
`HEXIS_LATEST_URL`, `HEXIS_DOWNLOAD_BASE`, and `HEXIS_NO_MODIFY_PATH` (Windows).

Manual downloads and `SHA256SUMS` are available on
[GitHub Releases](https://github.com/mayneyao/hexis/releases/latest).
To build from source:

```bash
cargo build --release
# macOS/Linux: target/release/hexis
# Windows:     target/release/hexis.exe

# Or install it:
cargo install --path . --locked
```

## Commands

| Command                                 | Behavior                                                            |
| :-------------------------------------- | :------------------------------------------------------------------ |
| `hexis get <PATH> [KEY]...`             | Read the whole namespace or selected keys.                          |
| `hexis set <PATH> <KEY=VALUE>...`       | Merge one or more values.                                           |
| `hexis unset <PATH> <KEY>...`           | Remove one or more keys.                                            |
| `hexis patch <PATH>`                    | Merge `--from` / `--set` / `--remove`, or replace with `--replace`. |
| `hexis clear <PATH>`                    | Remove the entire namespace.                                        |
| `hexis config`                          | Show or update the default namespace configuration.                 |
| `hexis schema get/set/clear [PATH]`     | Manage the folder's stored field declarations.                      |
| `hexis query [PATH] [SQL]`              | Query the folder through the bundled SQLite engine.                 |
| `hexis index sync/status/clear [PATH]`  | Refresh, inspect, or remove the local attribute cache.              |

## Folder schema

```bash
hexis schema set ./notes "rating INTEGER, status TEXT"
hexis schema get ./notes --json
hexis schema clear ./notes
```

The folder must already exist. The schema lives in a separate native attribute
named `<metadata-namespace>.schema` (`space.eidos.meta.schema` by default), not
in the folder's ordinary property object or a sidecar. Linux prefixes native
attributes with `user.`; Windows uses NTFS extended attributes. Namespace
resolution uses the same target-based rules as other `hexis` commands.

The versioned JSON format is:

```json
{
  "version": 1,
  "fields": [
    { "name": "rating", "type": "INTEGER" },
    { "name": "Review status", "type": "TEXT", "key": "review-status" }
  ]
}
```

Types are `TEXT`, `INTEGER`, `REAL`, and `BLOB`. `key` defaults to `name` and
maps the SQL column to a metadata key. System column names and duplicate names
are rejected. Use `schema set ./notes --from schema.json`, or `--from -` for
stdin, for this JSON format and names containing spaces. `set` replaces only
the schema; `clear` removes only the schema. Neither rewrites file properties
or enforces a type on future property writes. An absent schema has no custom
fields; malformed data or unsupported versions produce an error.

## Query a folder

```bash
hexis query ./notes
hexis query ./notes "SELECT id, rating FROM files WHERE rating >= 4 ORDER BY rating DESC"
hexis query ./notes "SELECT id FROM files WHERE status = ? ORDER BY id" --params '["Active"]' --json
hexis query ./notes "SELECT id FROM files ORDER BY id" --limit 50 --offset 50 --json
```

`PATH` defaults to `.`. Without `SQL`, `hexis` lists file paths, sizes, and the
root folder's custom columns. Each invocation opens a temporary in-memory
SQLite connection, registers the `fs_meta` extension, and creates `files` for
the requested root. The root folder's schema supplies the custom columns.

The default `--index auto` mode walks the tree to check for changes before
serving indexed scans. With `--index-ttl N`, it can reuse a synchronized index
for N milliseconds. To control freshness explicitly, run `hexis index sync PATH`
and query with `--index cached`. The first cached query builds the index if
necessary. Subsequent cached scans can show files or properties that have changed
externally until the next sync. Exact path lookups read the filesystem directly.

Use `--index none` to scan without a disk cache. General scans exclude hidden
entries and configured ignore names. Use `HEXIS_INDEX_DIR` to select a cache directory outside the tree, and
`hexis index status PATH` to find the index file. The default cache directory
is `~/Library/Caches/hexis` (macOS), `$XDG_CACHE_HOME/hexis` or
`~/.cache/hexis` (Linux/Unix), or `%LOCALAPPDATA%\hexis\cache` (Windows).

Queries accept one read-only statement. SQL writes, `ATTACH`, `PRAGMA`,
extension loading, and mutating functions such as `fs_meta_patch` are rejected.
Use `set`, `patch`, `unset`, or `clear` to edit metadata.

`--params` is a JSON array of positional bindings: strings/numbers/null map to
SQLite values, booleans to 0/1, and objects/arrays to JSON text. Integer bindings
must fit signed 64-bit SQLite integers. The default execution timeout is
10,000 milliseconds (`--timeout-ms`); SQLite checks its progress handler between
VM operations, so a native directory scan or filesystem call cannot be interrupted
while it is running.

Results are paginated after applying SQL: `--limit` defaults to 100 (maximum
10,000), and `--offset` defaults to 0. Use `ORDER BY` for stable pages on an
unchanged folder; concurrent filesystem changes can alter subsequent pages.
Human output is tab-separated, with escaped tabs/newlines in string values.
`--json` emits:

```json
{
  "columns": ["id", "rating"],
  "rows": [{ "id": "note.md", "rating": 5 }],
  "limit": 100,
  "offset": 0,
  "has_more": false
}
```

Column names must be unique; use `AS` aliases for repeated names. SQL NULL
becomes JSON null; BLOB results become `{"$blob":"hexadecimal bytes"}`.
An empty page still includes `columns` and `rows: []`. SQL preparation and
execution errors produce no partial result and use exit code 4 with the
existing JSON error format. Target, namespace, and storage errors retain the
normal CLI exit codes below.

## Reading

```bash
hexis get note.md
hexis get note.md status
hexis get note.md status rating --json
hexis get note.md status --text
hexis get note.md --raw
```

- `get <PATH>` prints the full object; an absent namespace prints `{}`.
- `get <PATH> <KEY>` prints the value; multiple keys print an object.
- A missing key exits `3` and produces no partial output.
- `--text` requires at least one key and prints scalar values without JSON
  quoting, one per line.
- `--raw` requires no key and prints the exact stored bytes without a trailing
  newline. An absent namespace exits `3`.
- Output is pretty JSON by default; `--json` selects compact JSON and JSON
  runtime errors.

## Writing

```bash
hexis set note.md status=Active rating:=5
hexis set note.md --json-values archived=false
hexis set note.md --replace status=Active

hexis patch note.md --set priority=P0 --remove obsolete
printf '%s' '{"owner":"team","archived":false}' | hexis patch ./project --from -

hexis unset note.md obsolete
hexis unset note.md obsolete --strict
hexis clear note.md
```

- `set` merges by default.
  - `--replace` overwrites the namespace.
  - `--json-values` parses every `KEY=VALUE` value as JSON.
  - `--dry-run` prints the result without writing.
  - `--print` prints the resulting object after a successful write.
- `patch` merges into the current object, applies `--from`, then `--set`, then
  `--remove`.
  - `--replace` starts from an empty object.
  - A key that is both set and removed exits `6`.
  - `--from -` reads a JSON object from stdin.
- `unset` is idempotent by default; `--strict` exits `3` when a key is absent.
- `clear` is idempotent and removes the namespace without deleting the target.

## Assignment syntax

```text
status=Active          # string
rating:=5              # JSON number
archived:=false        # JSON boolean
tags:='["a","b"]'      # JSON array
owner:='{"id":42}'     # JSON object
```

Assignments split at the first `=`. Use `patch --from` when a key contains `=` or
ends with `:`, since those forms are reserved by the assignment syntax.

## Default namespace

Resolution order:

1. `--namespace`
2. `HEXIS_NAMESPACE` (fallback: `FS_META_NAMESPACE`)
3. `--config <FILE>`
4. the nearest `.hexis.json` from the target path (or
   the current directory for `hexis config`)
5. the user config: `$XDG_CONFIG_HOME/hexis/config.json` (default
   `~/.config/hexis/config.json`) on macOS/Linux, or
   `%APPDATA%\hexis\config.json` on Windows
6. `space.eidos.meta`

```bash
# User-wide default.
hexis config set space.eidos.notes

# Project default: creates or updates the nearest .hexis.json.
hexis config set --project space.eidos.notes

hexis config                 # effective namespace, source, and config paths
hexis config get             # just the effective namespace
hexis --json config get      # namespace, source, and paths as JSON
hexis config path            # user config path
hexis config path --project  # project config path
hexis config unset           # remove the user-level default
hexis config unset --project # remove the project-level default
```

A project config is a JSON object:

```json
{
  "namespace": "space.eidos.notes"
}
```

`hexis config set` preserves other keys in the file. `--config` disables
automatic discovery and is useful for scripts. Project config is discovered from
the target path, so absolute paths work from any working directory; only use
project configs from directories you trust.

Run `hexis config path` to locate the active user configuration.

## Options

| Option                 | Description                                                  |
| :--------------------- | :----------------------------------------------------------- |
| `-n, --namespace <NS>` | Override the resolved namespace for this invocation.         |
| `--config <FILE>`      | Use an explicit config file and disable automatic discovery. |
| `--json`               | Compact JSON output and JSON-formatted runtime errors.       |
| `--raw`                | Read the exact stored bytes (no key).                        |
| `--text`               | Print scalar values without JSON quoting (requires keys).    |
| `--replace`            | Replace the namespace instead of merging.                    |
| `--json-values`        | Parse every assignment value as JSON.                        |
| `--dry-run`            | Print the result without writing.                            |
| `--print`              | Print the resulting object after a write.                    |
| `--strict`             | Fail when an unset key is absent.                            |
| `--project`            | Target the project config for `hexis config`.                |

Run `hexis <command> --help` for command-specific help.

## Exit codes

| Code | Meaning                                      |
| :--- | :------------------------------------------- |
| `0`  | Success                                      |
| `1`  | I/O or permission error                      |
| `2`  | Usage error                                  |
| `3`  | Path, key, or explicit config file not found |
| `4`  | Invalid data, target, namespace, or config   |
| `5`  | Unsupported filesystem                       |
| `6`  | Set/remove conflict                          |

## Safety and limitations

- Direct property writes are single-target. For SQL writes across a folder, use the
  SQLite extension from any SQLite client.
- Writes take effect immediately and are not rolled back by SQL transactions.
- Targets must already exist. The final path component must not be a symbolic link
  or Windows reparse point.
- On Unix, property writes reject regular files with multiple hard links.
- Directory properties belong to the directory itself and are not inherited.
- Namespaces use ASCII letters, digits, `.`, `_`, and `-`, up to 255 bytes.
- JSON envelopes are bounded to 1 MiB.
- Corrupt envelopes are not overwritten by normal patches; use `--replace` or
  `clear` explicitly.

## Migrate legacy Windows ADS metadata

On Windows, `hexis` reads and writes native NTFS extended attributes (EA) by
default instead of alternate data streams (ADS), preserving file `LastWriteTime`.
Older versions stored namespaces in ADS named `:<namespace>`. Migrate an existing
folder or file with:

```powershell
hexis migrate C:\path\to\folder --dry-run
hexis migrate C:\path\to\folder
hexis --json migrate C:\path\to\folder
```

- The target namespace uses the normal resolution rules (`-n/--namespace`,
  `FS_META_NAMESPACE`, `--config`, project/user config, or
  `space.eidos.meta`). For directories, both the namespace envelope and the
  folder schema attribute `<namespace>.schema` are migrated.
- Directories are migrated recursively by default. Symbolic links and Windows
  reparse points (including junctions) are never followed, and a link or reparse
  point passed as the root path is rejected (exit `4`). Other non-file entries
  are skipped.
- Migration never overwrites an existing destination EA. Legacy ADS data is
  removed only after the migrated EA bytes are verified; the operation is
  idempotent and preserves `LastWriteTime`. Items with neither legacy ADS nor
  pending migration work are counted as `skipped`.
- `--dry-run` reports what would migrate without writing EA or deleting ADS.
  Candidate paths and attributes are listed in `candidates` (JSON) or as
  `would migrate: <path> [<namespace>]` lines (text output).
- The report includes `scanned`, `migrated`, `skipped`, `error_count`, and an
  `errors` list (`path`, `namespace`, `message`). Normal output exits `0`; if any
  item fails, the full report is still printed and the command exits `1` (a
  summary error is also written to stderr). Metadata inspection errors are also
  reported in `errors` rather than skipped. Per-item errors never stop the rest
  of the walk, so re-running `hexis migrate` resumes remaining work safely.
- Outside Windows, `hexis migrate` exits `5` (`unsupported`), even for
  `--dry-run` and nonexistent paths.

Until legacy ADS is migrated, normal `hexis` reads can still see legacy ADS data,
but ordinary metadata writes for a namespace refuse to write whenever legacy ADS
for that namespace still exists, so ADS data is not silently shadowed or lost.
Run `hexis migrate <PATH>` first.

Windows stores all EA names, headers, and values for one file or directory
in a shared budget of approximately 64 KiB. A preview checks the individual
value size but cannot guarantee that the volume has space or grants write
