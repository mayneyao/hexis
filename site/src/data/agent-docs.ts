import cliReference from "../../../docs/cli.md?raw";
import extensionReference from "../../../docs/extension.md?raw";
import { agentPrompts } from "./agent";
import { installCommand, repository, siteOrigin, version, windowsInstallCommand } from "./project";

export const agentGuide = `# Hexis Agent Guide

> Hexis (hexis ${version}, formerly xmeta, by Eidos) reads, writes, and queries properties on existing local files and directories. Its companion SQLite extension uses the fs_meta module. File properties and folder schemas stay in native xattr (macOS/Linux) or NTFS ADS (Windows) as the source of truth; SQL queries can use a rebuildable local attribute index cache.

## Choose the right interface

- Use hexis for metadata reads, edits, folder schema, index management, and read-only SQL queries. SQLite and the fs_meta extension are bundled; no external SQLite installation or .load step is needed. An xmeta compatibility symlink/shim is also installed for legacy scripts.
- Use the separate fs_meta extension when integrating filesystem metadata into an existing SQLite application, including SQL updates. Ordinary CLI users can stay with hexis.
- Use Eidos Lite as the general-purpose GUI. Its file metadata management feature requires a Spark license. There is no hexis scan, serve, or embedded Web UI command.
- Install the portable [Agent Skill](${repository}/tree/main/skills/hexis) via \`npx skills add mayneyao/hexis\` to equip compatible coding agents with workflows and references.
- Read the [CLI reference](${siteOrigin}/docs/cli.md) and [extension reference](${siteOrigin}/docs/extension.md) for the actual flags, SQL behavior, and limits. Do not infer commands from the product name.

## Install and inspect

Check the installed tool before choosing version-specific commands:

\`\`\`sh
hexis --version
hexis --help
\`\`\`

macOS / Linux:

\`\`\`sh
${installCommand}
\`\`\`

Windows PowerShell:

\`\`\`powershell
${windowsInstallCommand}
\`\`\`

The installer checks SHA-256 and the binary's reported version before replacing the installation. It installs hexis (and an xmeta compatibility symlink/shim) to ~/.local/bin. Unix users may need to add that directory to PATH; the PowerShell installer adds it to user and current-session PATH. Re-run to update. Manual binaries, the separate extension, and SHA256SUMS are on [GitHub Releases](${repository}/releases/tag/v${version}).

## Work within the requested scope

Establish the existing target paths, fields, values, and whether the task is read-only or a change. Ask for missing details rather than choosing unrelated files or properties. Only perform the requested operations.

For each target, inspect properties first and retain the before values. The namespace can come from --namespace, HEXIS_NAMESPACE (fallback FS_META_NAMESPACE), an explicit --config file, the nearest trusted .hexis.json (fallback .xmeta.json), the user config (hexis/config.json, fallback xmeta/config.json), or the default space.eidos.meta. Project configuration is resolved from the target path, not just the agent's working directory. To inspect it with hexis --json config get, run that command in the target directory or a file's parent directory. Pass --namespace explicitly when the task specifies a namespace. Do not change project or user configuration incidentally.

The following examples assume note.md already exists and use the default namespace. Replace the example path, fields, and values with the user's targets. Quote paths and shell arguments; for generated or complex values, pass a JSON object to patch --from rather than interpolate untrusted text into shell syntax.

\`\`\`sh
hexis --json get "note.md"
hexis --json set "note.md" status=Active rating:=5 --dry-run
hexis --json set "note.md" status=Active rating:=5 --print
hexis --json get "note.md"
\`\`\`

KEY=VALUE stores a string. KEY:=JSON stores typed JSON, including numbers, booleans, arrays, objects, and null. Merge is the default. For example:

\`\`\`sh
hexis set "note.md" tags:='["review","draft"]' archived:=false
hexis patch "note.md" --set priority=P0 --remove obsolete --dry-run
printf '%s' '{"owner":"team","archived":false}' | hexis patch "note.md" --from -
hexis unset "note.md" obsolete
\`\`\`

Prefer dry-run to preview changes. unset removes only named keys; clear removes the whole namespace and --replace discards its other properties. Use whole-namespace operations only when that is the requested result. Do not overwrite corrupt metadata just to make a command succeed.

## Folder fields and SQL queries

First inspect the selected root with hexis schema get "<folder>" --json. If the task requests new field declarations, use hexis schema set "<folder>" "rating INTEGER, status TEXT". This replaces that root's schema, so retain any existing declarations the user still needs. For names containing spaces or keys distinct from column names, pass a versioned JSON schema with --from FILE or --from -.

The schema is a separate <metadata-namespace>.schema attribute on the root directory (space.eidos.meta.schema by default). It contains {"version":1,"fields":[{"name":"rating","type":"INTEGER"}]}. Field types are TEXT, INTEGER, REAL, and BLOB; an optional key maps a column to a stored property key. Schema writes and schema clear never rewrite file properties. Schemas are declarations, not per-file validation rules. Only the query root's schema defines columns; parent and nested schemas are not merged.

\`\`\`sh
hexis query "./notes" "SELECT id, rating FROM files WHERE rating >= ? ORDER BY rating DESC, id" --params '[4]' --limit 50 --offset 0 --json
\`\`\`

hexis query defaults to the current folder and, without SQL, lists file paths, sizes, and its custom columns. --json returns columns, rows as objects, limit, offset, and has_more. Use --params with a JSON array for bound SQL values, and --limit / --offset to page results. The default limit is 100, maximum 10000. Use stable ORDER BY on an unchanged folder; filesystem changes between invocations can move page boundaries. By default (--index auto), queries incrementally sync a rebuildable local attribute index cache (configured via HEXIS_INDEX_DIR / XMETA_INDEX_DIR); use hexis index sync/status/clear to manage it, --index cached to reuse the last sync, or --index none for a live scan. Equality lookups on id resolve a path directly in all modes.

query accepts one read-only statement. SQL writes, ATTACH, PRAGMA, extension loading, and fs_meta_patch are blocked. Use hexis property commands for changes. Column names must be unique; use AS aliases. BLOB results are objects with a $blob hexadecimal string. SQL execution defaults to a 10000 ms progress-handler timeout; it cannot interrupt a native directory scan or filesystem call while it is running. Read the CLI reference for error codes and output details.

## Handle results correctly

- Use --json for compact JSON and JSON-formatted runtime errors. Never confuse an unsuccessful command with an empty object.
- get without keys returns {} for an absent namespace. A missing requested key or --raw on an absent namespace exits 3; selected-key reads produce no partial result.
- Exit codes: 0 success; 1 I/O/permission; 2 usage; 3 missing path/key/explicit config; 4 invalid data/target/namespace/config; 5 unsupported filesystem; 6 conflicting set/remove.
- Re-read after writing and compare the requested values. Report concrete paths, namespace, before/after values, tool version, and failures. File contents must remain unchanged.

## Storage and SQL boundaries

Targets must already exist. Symbolic links and Windows reparse points are excluded; Unix writes to regular files with multiple hard links are rejected. Directory properties belong to the directory itself and are not inherited. JSON envelopes are limited to 1 MiB and may face smaller filesystem limits. Filesystem copies, archives, and sync tools may not preserve xattr/ADS; do not assume metadata survives a transfer without checking the destination.

CLI and scalar-function writes take effect immediately and cannot be undone with a SQL transaction. Virtual-table metadata updates/clears support in-process SQL transaction/savepoint rollback, but do not provide crash atomicity or isolation from other writers. Serialize competing writers. The default SQL DELETE clears namespace metadata; on_delete='delete_file' opts into physical deletion, which cannot be rolled back. Keep the default unless physical deletion was requested.

A virtual table includes entries below its root, not the root itself. Use hexis on the root directory, or fs_meta_read/fs_meta_patch for its properties. See the extension reference for native loading, typed fields, scan behavior, direct id lookups, and transaction details.

## Starter prompt

${agentPrompts.en}
`;

export const agentDocuments = {
  "agent-guide": agentGuide,
  cli: cliReference,
  extension: extensionReference,
};

export type AgentDocument = keyof typeof agentDocuments;

export const llmsIndex = `# Hexis (formerly xmeta)

> Native file metadata for agents and people. Hexis reads, writes, and queries properties on existing files; its fs_meta extension exposes a folder as a writable SQLite virtual table. Properties and folder schemas live natively in xattr (macOS/Linux) or NTFS ADS (Windows) as the source of truth, with optional rebuildable local attribute indexes for fast SQL queries.

This site documents release ${version}. Use hexis --version and --help to check the installed version (an xmeta compatibility alias is also installed). Hexis bundles SQLite and fs_meta: use hexis query for folder SQL, hexis schema for field declarations stored on the root folder, and hexis index for rebuildable local attribute index cache management. The separate extension is for SQLite application integration; Eidos Lite provides the general-purpose GUI; file metadata management there requires a Spark license. Respect target paths and namespaces, inspect before edits, and re-read after writes. query is read-only; CLI metadata writes are immediate, not SQL-transactional.

## Documentation

- [Agent guide](${siteOrigin}/docs/agent-guide.md): Installation, metadata edits, folder schemas, built-in SQL queries, attribute indexes, namespaces, read/preview/write/verify workflow, and operating limits.
- [CLI reference](${siteOrigin}/docs/cli.md): Exact hexis commands, flags, configuration precedence, assignment syntax, exit codes, and limitations.
- [SQLite extension reference](${siteOrigin}/docs/extension.md): Separate extension installation/loading, virtual-table schema, queries, metadata writes, scalar functions, and transaction semantics.
- [Full documentation](${siteOrigin}/llms-full.txt): The agent guide and both references in one plain-text Markdown document.

## Optional

- [Agent skill](${repository}/tree/main/skills/hexis/SKILL.md): Installable Agent Skills package (\`npx skills add mayneyao/hexis\`).
- [Repository](${repository}): Source code, license, and development information.
- [Release ${version}](${repository}/releases/tag/v${version}): Native CLI, separate SQLite extension, and SHA256SUMS for supported platforms.
`;

export const fullAgentDocumentation = `# Hexis — Full Documentation

Release: ${version}
Index: ${siteOrigin}/llms.txt

${Object.entries(agentDocuments)
  .map(([name, content]) => `Source: ${siteOrigin}/docs/${name}.md\n\n${content.trim()}`)
  .join("\n\n---\n\n")}
`;
