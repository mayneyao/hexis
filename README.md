<img src="site/public/logo.svg" alt="Hexis logo" width="64" height="64">

# Hexis

**Custom properties for every file. Query your filesystem with SQL.**

`hexis` is a standalone CLI for reading, writing,
and querying file metadata. SQLite and the `fs_meta` extension are bundled, so
SQL queries require no separate installation or database file. The `fs_meta`
extension can also be embedded in existing SQLite applications. Files and
directories become rows; properties such as tags, ratings, and status become
typed columns. Metadata is stored natively in extended attributes (xattr) on
macOS/Linux or NTFS extended attributes on Windows.

SQL queries can use a rebuildable local attribute index. File properties and
folder schemas stay in native metadata (`space.eidos.meta` and
`space.eidos.meta.schema` by default).

- **SQL over your files**: filter, sort, aggregate, and update files without
  writing traversal scripts.
- **Native OS metadata**: xattr / EA, with no external `attr` tool.
- **Dynamic schema**: declare `tags`, `rating`, `status`, or any other property as
  a column without migrations.
- **Fast point lookups**: `WHERE id = '...'` resolves a file directly instead of
  walking the tree.
- **One CLI**: `hexis` handles direct metadata edits, folder schemas, and SQL
  queries.
- **Folder-local schema**: field declarations live in the root folder's extended
  attributes and are shared by CLI queries and SQLite integrations.

## Quick start

Install on macOS or Linux:

```bash
curl -fsSL https://eidos.space/hexis/install.sh | sh
```

On Windows, in PowerShell:

```powershell
powershell -nop -c "irm https://eidos.space/hexis/install.ps1 | iex"
```

For an existing film and TV folder (run these commands inside it):

```bash
ls
# Arrival.mkv  Dune.mkv  Her.mkv  Severance.S01E01.mkv

hexis schema set . "genre TEXT, status TEXT, rating REAL" --json
hexis set Her.mkv genre=Sci-Fi status=Watched rating:=8.5 --print
hexis query . "SELECT id, status, rating FROM files WHERE is_dir = 0 AND genre = 'Sci-Fi' AND rating >= 8 ORDER BY rating DESC"
# id       status   rating
# Her.mkv  Watched  8.5

# Machine-readable, parameterized, paged output for agents and scripts.
hexis query . "SELECT id FROM files WHERE is_dir = 0 AND status = ? ORDER BY id" \
  --params '["Watched"]' --limit 50 --offset 0 --json
```

The rating is a personal example value. Use your own existing files and values;
`hexis` does not create media files. See the [interactive Reef demo](https://eidos.space/hexis#demo).

Schema declarations live in `<metadata-namespace>.schema` on the root folder
(`space.eidos.meta.schema` by default). Updating declarations never rewrites
file properties. Queries use that root's schema across its descendants, without
merging parent or nested schemas. `hexis query` is read-only; property commands
remain the direct editing interface. See the [CLI reference](docs/cli.md).

### Build from source

```bash
cargo build --release
```

This builds the loadable extension and the `hexis` CLI:

- macOS: `target/release/libfs_meta.dylib`, `target/release/hexis`
- Linux: `target/release/libfs_meta.so`, `target/release/hexis`
- Windows: `target/release/fs_meta.dll`, `target/release/hexis.exe`

### Open a folder as a table

```bash
sqlite3 :memory:
```

```sql
.load ./target/release/libfs_meta

CREATE VIRTUAL TABLE files USING fs_meta(
    root = '/path/to/space',
    fields = 'tags TEXT, rating INTEGER, status TEXT'
);

SELECT id, name, size, tags, rating
FROM files
WHERE is_dir = 0 AND extension = 'pdf';
```

### Query and update

```sql
UPDATE files
SET tags = '["design", "urgent"]', rating = 5
WHERE id = 'contracts/2026.pdf';

-- Remove this namespace's metadata; the file itself stays.
DELETE FROM files WHERE id = 'contracts/2026.pdf';
```

Files and directories below `root` are rows. The root itself has no row; use
`fs_meta_read` / `fs_meta_patch` for root properties. See the
[extension reference](docs/extension.md) for the full schema and parameters.

To reuse a folder schema defined with `hexis schema set`, omit `fields`:

```sql
CREATE VIRTUAL TABLE movies USING fs_meta(root = '/path/to/Movies');
```

Explicit `fields` overrides the stored schema. On Windows, load
`./target/release/fs_meta.dll` instead of `./target/release/libfs_meta`.

### Direct property edits

The installers verify the native binary's checksum and version, install `hexis`
to `~/.local/bin`. Re-run to
update. Manual binaries and `SHA256SUMS` are on
[GitHub Releases](https://github.com/mayneyao/hexis/releases/latest).
For source builds, use `cargo install --path . --locked`.

```bash
# KEY=VALUE stores a string; KEY:=JSON stores parsed JSON.
hexis set note.md status=Active rating:=5 tags:='["review","draft"]'

hexis get note.md
hexis get note.md status --text
hexis patch note.md --set priority=P0 --remove obsolete
hexis unset note.md obsolete
hexis clear note.md

printf '%s' '{"owner":"team"}' | hexis patch ./project --from -
```

`hexis` includes SQLite and needs no external SQLite program or database file.
See the [CLI reference](docs/cli.md) for all commands, options, and exit codes.

Eidos Lite provides a general-purpose GUI; its file metadata management feature
requires a [Spark license](https://eidos.space/spark#file-metadata). Eidos Lite
and Hexis share the default `space.eidos.meta` namespace. `hexis` stays focused
on metadata commands and folder queries; it has no embedded UI or application
server.

### Set a default namespace

```bash
# User-wide default.
hexis config set space.eidos.notes

# Project default: creates or updates the nearest .hexis.json.
hexis config set --project space.eidos.notes

hexis config          # effective namespace, source, and config paths
hexis config get      # just the effective namespace
hexis -n space.eidos.cover get note.md   # one-off override
```

Project config is a small JSON object:

```json
{
  "namespace": "space.eidos.notes"
}
```

Resolution order: `--namespace` → `HEXIS_NAMESPACE` (fallback
`FS_META_NAMESPACE`) → `--config` → nearest `.hexis.json` → user config `$XDG_CONFIG_HOME/hexis/config.json` → `space.eidos.meta`.

## How it works

```text
hexis query ──▶ bundled SQLite + fs_meta ──▶ filesystem stats + xattr / EA
SQLite app  ──▶ loadable fs_meta         ──▶ the same storage and semantics
```

The default index checks the directory tree for changes before serving a scan.
For repeated queries over the same snapshot, use `hexis index sync PATH` and
then `hexis query PATH --index cached`. Use `--index none` for a live scan.
Equality lookups on `id` resolve the file directly in all modes.

Sorts on supported system columns (including creation time, name, size and
path) run on the scanned entry stats before SQLite requests result properties.
This avoids reading custom properties and formatting attachments for rows
discarded by pagination. Custom-property sorts, expressions, non-default NULL
placement and other collations continue through SQLite's sorter.
Non-UTF-8 databases also keep SQLite's sorter so BINARY ordering follows the
database's text encoding exactly.

Through the separate extension, `UPDATE` merges values into the file's JSON
envelope and the default `DELETE` clears the namespace. `hexis query` is
read-only; use the CLI property commands for edits.

## Safety and limits

- Requires writable xattr / EA support on the target filesystem.
- Copies, archives, and sync tools may drop native metadata; check preservation
  when transferring files or folder schemas.
- Property commands require existing targets and never create target files.
- Symbolic links, Windows reparse points, and Unix regular files with multiple
  hard links are rejected for writes.
- Directory properties belong to the directory itself and are not inherited.
- Namespaces are limited to 255 bytes; JSON envelopes are limited to 1 MiB.
- Virtual-table writes participate in SQLite transaction rollback. Direct `hexis`
  writes take effect immediately and require external serialization.

## Use with AI agents

Install the `hexis` [Agent Skill](skills/hexis/SKILL.md) (follows the open Agent Skills specification) so AI coding agents like Claude Code, Codex, Cursor, and Gemini CLI can read, tag, and query files with `hexis`:

```bash
# Install the hexis skill for your AI coding agent (Claude Code, Codex, Cursor, etc.)
npx skills add mayneyao/hexis
# Or install globally across projects
npx skills add mayneyao/hexis -g
```

## Documentation

- [Extension reference](docs/extension.md): schema, configuration, scalar
  functions, transactions, and platform details.
- [CLI reference](docs/cli.md): commands, namespace configuration, options, and
  exit codes.
- [Agent skill](skills/hexis/SKILL.md): installable Agent Skills package for
  operating Hexis via AI agents.
- [Agent guide](https://eidos.space/hexis/docs/agent-guide.md) and
  [llms.txt](https://eidos.space/hexis/llms.txt): workflows and documentation discovery.
- [Release notes](RELEASE_NOTES.md): shipped changes and compatibility details.
- [Hexis](https://eidos.space/hexis) and [distribution files](site/).

## Tests

```bash
cargo test
```

Runs unit tests and end-to-end integration tests against the system `sqlite3` CLI
and the built `hexis` binary. Set `SQLITE3_BIN` to an
extension-enabled SQLite CLI if needed. CI covers macOS, Linux, and Windows.

## Windows metadata migration

Hexis uses NTFS extended attributes (EA). Older alternate data streams (ADS) remain readable. Before editing a legacy namespace, back up the folder with an ADS-aware tool and preview the changes with `hexis migrate PATH --dry-run`. Run `hexis migrate PATH` only after reviewing the plan. Migration verifies the EA bytes before removing each stream. Conflicting copies are preserved. The EA space budget is about 64 KiB per file, shared across attributes.
