# AGENTS.md

Guidance for contributors and coding agents working in this repository.

## Repository layout

- Repository root: Rust crate `xmeta` (`Cargo.toml`), producing the `hexis` (and legacy `xmeta`) CLI binaries and the loadable `fs_meta` SQLite extension.
- `site/`: Isolated Astro landing site (`site/package.json`, `pnpm@11.28.5`). Keep Node/pnpm dependencies isolated inside `site/`; do not add a root `package.json`.
- `site/test/`: Node test suites for the CLI installers and Agent Skill.
- `.githooks/pre-commit`: Opt-in POSIX pre-commit hook scoped to staged Rust and `site/` changes.

## Local CI verification commands

Run the commands matching the areas you changed before opening a pull request. These match `.github/workflows/ci.yml`.

### Rust (run from repository root)

```sh
cargo fmt --all --check
cargo clippy --all-targets --locked -- -D warnings
cargo build --locked
cargo test --locked
```

Set `SQLITE3_BIN` to an extension-enabled `sqlite3` binary if your system default does not support loading extensions.

### Installers and agent skills (run from repository root)

```sh
node --test site/test/installers.test.mjs site/test/skills.test.mjs
```

### Site (run from `site/`)

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run lint
pnpm run format:check
pnpm build
```

Convenience scripts in `site/`:

- `pnpm run check` — runs `typecheck` (`astro check`), `lint` (`oxlint --deny-warnings`), and `format:check` (`oxfmt --check`) together.
- `pnpm run format` — formats site files in place with `oxfmt`.
- `pnpm test` — runs `node --test test/installers.test.mjs test/skills.test.mjs`.

## Git hooks (opt-in)

Enable the repository's pre-commit hook with:

```sh
git config core.hooksPath .githooks
```

When enabled, `.githooks/pre-commit`:

- Runs `cargo fmt --all --check` if any `.rs` files are staged.
- Runs `pnpm run check` in `site/` if any `site/` files are staged.

The hook is intentionally fast and scoped to staged paths; run full `cargo clippy`, `cargo test`, `node --test`, and `pnpm build` checks explicitly before pushing a pull request.

## Guardrails

- Do not relax `site/tsconfig.json` (`astro/tsconfigs/strict`) or suppress type, lint, or formatting checks with ignore directives.
- Keep `site/pnpm-lock.yaml` in sync with `site/package.json` using `pnpm@11.28.5`.
