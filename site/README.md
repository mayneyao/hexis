# Hexis distribution files

The [Eidos site](https://github.com/mayneyao/eidos.space) serves [Hexis](https://eidos.space/hexis), the installers, version channel and agent documentation.

Run `pnpm install --frozen-lockfile`, `pnpm test` and `pnpm build` here.
For each release, update the version in `src/data/project.ts` and `public/cli/latest.txt`.
Copy `dist/install.sh`, `dist/install.ps1`, `dist/cli/latest.txt`, `dist/docs/*.md` and `dist/llms*.txt` into the corresponding paths under `public/hexis/` in eidos.space. Publish through the main site after checking the release assets and checksums.
