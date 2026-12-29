import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const siteRoot = fileURLToPath(new URL("../", import.meta.url));
const outDir = path.join(siteRoot, "dist-landing");

function fail(message) {
  console.error(`build:landing: ${message}`);
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });

const astroBin = path.join(siteRoot, "node_modules", "astro", "bin", "astro.mjs");
if (!existsSync(astroBin)) fail("Astro is not installed; run `pnpm install` first");

const result = spawnSync(process.execPath, [astroBin, "build", "--outDir", outDir], {
  cwd: siteRoot,
  stdio: "inherit",
  env: { ...process.env, SITE_BASE: "/hexis", SITE_URL: "https://eidos.space" },
});
if (result.error) fail(result.error.message);
if (result.status !== 0) process.exit(result.status ?? 1);

for (const entry of ["_redirects", "_headers", "robots.txt", "install.sh", "install.ps1", "cli", "docs", "llms.txt", "llms-full.txt", "ideas"]) {
  rmSync(path.join(outDir, entry), { recursive: true, force: true });
}

function move(from, to) {
  const source = path.join(outDir, from);
  const target = path.join(outDir, to);
  if (!existsSync(source)) fail(`missing build output ${from}`);
  mkdirSync(path.dirname(target), { recursive: true });
  renameSync(source, target);
}

move("index.html", "hexis/index.html");
move(path.join("zh", "index.html"), path.join("zh", "hexis", "index.html"));
rmSync(path.join(outDir, "zh", "index.html"), { force: true });
for (const asset of ["favicon.svg", "logo.svg", "og.png", "og.svg"]) move(asset, path.join("hexis", asset));
move("_astro", path.join("hexis", "_astro"));

for (const page of ["hexis/index.html", "zh/hexis/index.html", "hexis/_astro", "hexis/logo.svg", "hexis/og.png", "hexis/favicon.svg"]) {
  if (!existsSync(path.join(outDir, page))) fail(`missing landing output ${page}`);
}
if (existsSync(path.join(outDir, "_redirects"))) fail("landing output must not contain _redirects");
