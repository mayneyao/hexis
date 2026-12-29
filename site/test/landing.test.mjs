import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const site = fileURLToPath(new URL("../", import.meta.url));
const astroBin = path.join(site, "node_modules", "astro", "bin", "astro.mjs");
const landingDir = path.join(site, "dist-landing");
const xmeta = "https://xmeta.eidos.space";

function run(args, env) {
  const result = spawnSync(process.execPath, args, { cwd: site, encoding: "utf8", env });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result;
}

async function buildNormal(t) {
  const outDir = await mkdtemp(path.join(tmpdir(), "hexis-normal-"));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  const env = { ...process.env };
  delete env.SITE_BASE;
  delete env.SITE_URL;
  run([astroBin, "build", "--outDir", outDir], env);
  return outDir;
}

function attrs(html) {
  return [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
}

function meta(html, attr, value) {
  const match = html.match(new RegExp(`<link[^>]*${attr}="[^"]*${value}"[^>]*href="([^"]+)"`));
  return match?.[1];
}

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

async function page(dir, rel) {
  return readFile(path.join(dir, rel), "utf8");
}

test("normal xmeta build keeps machine endpoints and root URLs", async (t) => {
  const outDir = await buildNormal(t);
  const en = await page(outDir, "index.html");
  const zh = await page(outDir, path.join("zh", "index.html"));

  assert.equal(await readFile(path.join(outDir, "_redirects"), "utf8"), "/ https://eidos.space/hexis 301\n/zh https://eidos.space/zh/hexis 301\n/zh/ https://eidos.space/zh/hexis 301\n");
  assert.equal((await readFile(path.join(outDir, "cli", "latest.txt"), "utf8")).trim(), "0.7.0");
  for (const file of ["install.sh", "install.ps1", "llms.txt", "llms-full.txt", "robots.txt", "docs/cli.md", "docs/extension.md", "docs/agent-guide.md"]) {
    assert.equal(await exists(path.join(outDir, file)), true, file);
  }
  assert.equal(meta(en, "rel", "canonical"), `${xmeta}/`);
  assert.equal(meta(zh, "rel", "canonical"), `${xmeta}/zh/`);
  assert.match(en, /property="og:image" content="https:\/\/xmeta\.eidos\.space\/og\.png\?v=hexis"/);
  assert.equal(meta(en, "rel", "describedby"), "/llms.txt");
  assert.ok(attrs(en).includes("/zh/"));
  assert.ok(attrs(zh).includes("/"));
  assert.ok(attrs(en).includes("/logo.svg"));
  assert.ok(attrs(en).some((href) => href.startsWith("/_astro/") && href.endsWith(".css")));
  assert.ok(attrs(en).includes(`${xmeta}/docs/cli.md`));
  assert.ok(attrs(en).includes("/llms.txt"));
  assert.doesNotMatch(en, /eidos\.space\/hexis/);
  assert.match(en, /data-copy="curl -fsSL https:\/\/xmeta\.eidos\.space\/install\.sh \| sh"/);
});

test("landing build serves only the two pages under /hexis with absolute machine links", async (t) => {
  run([path.join(site, "scripts", "build-landing.mjs")], process.env);
  const en = await page(landingDir, path.join("hexis", "index.html"));
  const zh = await page(landingDir, path.join("zh", "hexis", "index.html"));

  for (const file of ["_redirects", "_headers", "robots.txt", "install.sh", "install.ps1", "llms.txt", "docs", "cli", "index.html"]) {
    assert.equal(await exists(path.join(landingDir, file)), false, file);
  }
  assert.equal(await exists(path.join(landingDir, "hexis", "og.png")), true);
  assert.equal(await exists(path.join(landingDir, "hexis", "favicon.svg")), true);
  assert.equal(await exists(path.join(landingDir, "hexis", "logo.svg")), true);

  assert.equal(meta(en, "rel", "canonical"), "https://eidos.space/hexis/");
  assert.equal(meta(zh, "rel", "canonical"), "https://eidos.space/zh/hexis/");
  assert.match(en, /property="og:url" content="https:\/\/eidos\.space\/hexis\/"/);
  assert.match(zh, /property="og:url" content="https:\/\/eidos\.space\/zh\/hexis\/"/);
  assert.match(en, /property="og:image" content="https:\/\/eidos\.space\/hexis\/og\.png\?v=hexis"/);
  assert.equal(meta(en, "hreflang", "en"), "https://eidos.space/hexis/");
  assert.equal(meta(en, "hreflang", "zh-CN"), "https://eidos.space/zh/hexis/");
  assert.equal(meta(en, "rel", "describedby"), `${xmeta}/llms.txt`);

  const enHrefs = attrs(en);
  const zhHrefs = attrs(zh);
  assert.ok(enHrefs.includes("/zh/hexis/"));
  assert.ok(zhHrefs.includes("/hexis/"));
  assert.ok(enHrefs.includes("/hexis/logo.svg"));
  assert.ok(enHrefs.some((href) => href.startsWith("/hexis/_astro/") && href.endsWith(".css")));
  assert.ok(enHrefs.some((href) => href.startsWith("/hexis/favicon.svg")));
  for (const doc of ["cli.md", "extension.md", "agent-guide.md"]) {
    assert.ok(enHrefs.includes(`${xmeta}/docs/${doc}`), doc);
    assert.ok(zhHrefs.includes(`${xmeta}/docs/${doc}`), doc);
  }
  assert.ok(enHrefs.includes(`${xmeta}/llms.txt`));
  assert.doesNotMatch(en, /(?:href|src)="\/(?:llms|docs|_astro)\//);
  assert.doesNotMatch(en, /eidos\.space\/hexis\/zh\//);
  assert.match(en, /data-copy="curl -fsSL https:\/\/xmeta\.eidos\.space\/install\.sh \| sh"/);

  const css = await page(landingDir, enHrefs.find((href) => href.startsWith("/hexis/_astro/") && href.endsWith(".css")).slice(1));
  assert.match(css, /url\(\/hexis\/_astro\//);
  assert.doesNotMatch(css, /url\(\/(?!hexis\/_astro\/)/);
});

test("landing worker config routes only hexis paths and passes neighbours through", async () => {
  const parseJsonc = (text) => JSON.parse(text.replace(/,(\s*[}\]])/g, "$1"));
  const config = parseJsonc(await readFile(path.join(site, "wrangler.landing.jsonc"), "utf8"));
  const main = parseJsonc(await readFile(path.join(site, "wrangler.jsonc"), "utf8"));
  assert.equal(config.name, "hexis-landing");
  assert.equal(config.account_id, main.account_id);
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal(config.assets.directory, "./dist-landing");
  assert.equal(config.assets.binding, "ASSETS");
  assert.equal(config.assets.html_handling, "none");
  assert.equal(config.assets.run_worker_first, true);
  assert.deepEqual(config.routes, [
    { pattern: "eidos.space/hexis*", zone_name: "eidos.space" },
    { pattern: "eidos.space/zh/hexis*", zone_name: "eidos.space" },
  ]);

  const worker = await readFile(path.join(site, "landing-worker.ts"), "utf8");
  for (const [from, to] of [["/hexis", "/hexis/index.html"], ["/hexis/", "/hexis/index.html"], ["/zh/hexis", "/zh/hexis/index.html"], ["/zh/hexis/", "/zh/hexis/index.html"]]) {
    assert.ok(worker.includes(`["${from}", "${to}"]`), from);
  }
  assert.match(worker, /return fetch\(request\)/);
  assert.match(worker, /env\.ASSETS\.fetch/);
  assert.doesNotMatch(worker, /eidos\.space\/hexis\s+3(01|02)/);
});
