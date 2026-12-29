# Hexis distribution endpoints

The [Eidos site](https://github.com/mayneyao/eidos.space) owns the
[English](https://eidos.space/hexis) and [Chinese](https://eidos.space/zh/hexis)
product pages, shared navigation, interactive demo and installation UI.
This directory builds the `xmeta.eidos.space` Worker. It serves installers,
the CLI version channel and agent documentation. The [redirect rules](cutover-redirects.md)
send visitors to the main site.

## Build and deploy

Run `pnpm install`, `pnpm test` and `pnpm build` in this directory.
Check both main site pages before publishing the redirects with
`pnpm run deploy`. Keep the version channel aligned with available release assets.

## Agent documentation

`/llms.txt` is the concise documentation index. `/llms-full.txt` contains the
agent guide plus the complete CLI and extension references. The Markdown
endpoints under `/docs/` are statically generated at build time; the two
references import the repository's `docs/cli.md` and `docs/extension.md` as raw
text, so documentation fixes have one source of truth.

## CLI installers

macOS and Linux users can install with:

```bash
curl -fsSL https://xmeta.eidos.space/install.sh | sh
```

Windows users can run this in PowerShell:

```powershell
irm https://xmeta.eidos.space/install.ps1 | iex
```

Both scripts resolve `public/cli/latest.txt`, download the native binary and
`SHA256SUMS` from the corresponding GitHub release, verify its checksum and
reported version, install `hexis`, and create an `xmeta` compatibility
symlink/shim. No archive extraction, Rust, SQLite, or administrator privileges
are required. Re-run to update.

The destination defaults to `~/.local/bin`. Unix users whose PATH does not
include that directory receive a PATH reminder. The Windows installer adds it
to the user and current-session PATH; set `HEXIS_NO_MODIFY_PATH=1` (or
`XMETA_NO_MODIFY_PATH=1`) to disable that behavior.

For a pinned version or custom directory:

```bash
curl -fsSL https://xmeta.eidos.space/install.sh | sh -s -- \
  --version 0.7.0 --install-dir "$HOME/.local/bin"
```

The scripts accept `HEXIS_VERSION`, `HEXIS_INSTALL_DIR`, `HEXIS_LATEST_URL`,
and `HEXIS_DOWNLOAD_BASE`, with `XMETA_*` fallbacks. The last two allow private
mirrors and isolated tests. Update `public/cli/latest.txt` and
`src/data/project.ts` with each stable release; the tests check them against the
Cargo package version.

Installer tests use a local HTTP fixture and temporary install directories,
including checksum failures and preservation of an existing installation. Unix
tests cover all four supported macOS/Linux targets; Windows tests run the
PowerShell installer on the Windows CI runner.
