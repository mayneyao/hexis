import assert from "node:assert/strict";
import { lstat, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
const skillsRoot = path.join(repoRoot, "skills");

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  assert.ok(match, "SKILL.md must begin with YAML frontmatter delimited by ---");
  const [, rawYaml, body] = match;
  const fields = {};
  for (const line of rawYaml.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    assert.ok(kv, `Unsupported or malformed frontmatter line: ${line}`);
    const [, key, rawValue] = kv;
    let value = rawValue.trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    fields[key] = value;
  }
  return { fields, body };
}

async function assertNoSymlinks(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const info = await lstat(fullPath);
    assert.equal(info.isSymbolicLink(), false, `Symlinks are not allowed in skills: ${fullPath}`);
    if (info.isDirectory()) {
      await assertNoSymlinks(fullPath);
    }
  }
}

function extractCliSubcommands(argsSource) {
  const enumMatch = argsSource.match(/pub enum Command\s*\{([\s\S]*?)\n\}/);
  assert.ok(enumMatch, "Could not locate pub enum Command in src/bin/xmeta/args.rs");
  const commands = [];
  for (const line of enumMatch[1].split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("//")) continue;
    const variant = trimmed.match(/^([A-Z][A-Za-z0-9]*)\(/);
    if (variant) {
      commands.push(variant[1].toLowerCase());
    }
  }
  assert.ok(commands.length >= 9, `Expected CLI subcommands, found: ${commands.join(", ")}`);
  return commands;
}

test("skills directory discovers the xmeta skill and contains no symlinks", async () => {
  const entries = await readdir(skillsRoot, { withFileTypes: true });
  const skillDirs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  assert.ok(skillDirs.includes("xmeta"), "Expected skills/xmeta directory to exist");
  await assertNoSymlinks(path.join(skillsRoot, "xmeta"));
});

test("all SKILL.md files comply with the Agent Skills specification", async () => {
  const entries = await readdir(skillsRoot, { withFileTypes: true });
  const skillDirs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  assert.ok(skillDirs.length > 0, "Expected at least one skill directory under skills/");

  for (const dirName of skillDirs) {
    const skillDir = path.join(skillsRoot, dirName);
    const skillMdPath = path.join(skillDir, "SKILL.md");
    const content = await readFile(skillMdPath, "utf8");
    const lineCount = content.split(/\r?\n/).length;
    assert.ok(lineCount < 500, `${dirName}/SKILL.md has ${lineCount} lines; expected < 500`);

    const { fields, body } = parseFrontmatter(content);

    assert.equal(fields.name, dirName, "Frontmatter name must match parent directory name");
    assert.ok(
      fields.name.length >= 1 && fields.name.length <= 64,
      `Skill name length must be 1-64 characters: ${fields.name}`,
    );
    assert.match(
      fields.name,
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      `Skill name must use lowercase alphanumeric segments separated by single hyphens: ${fields.name}`,
    );

    assert.ok(
      typeof fields.description === "string" && fields.description.length > 0,
      "Frontmatter description must be non-empty",
    );
    assert.ok(
      fields.description.length <= 1024,
      `Frontmatter description exceeds 1024 chars (${fields.description.length})`,
    );
    assert.equal(/[<>]/.test(fields.description), false, "Description must not contain < or >");

    if (fields.compatibility !== undefined) {
      assert.ok(
        fields.compatibility.length <= 500,
        `Frontmatter compatibility exceeds 500 chars (${fields.compatibility.length})`,
      );
      assert.equal(
        /[<>]/.test(fields.compatibility),
        false,
        "Compatibility must not contain < or >",
      );
    }

    const linkRegex = /(?<!!)\[[^\]]+\]\(([^)]+)\)/g;
    for (const match of body.matchAll(linkRegex)) {
      const target = match[1].trim();
      if (
        target.startsWith("http://") ||
        target.startsWith("https://") ||
        target.startsWith("#") ||
        target.startsWith("mailto:")
      ) {
        continue;
      }
      const relativeFile = target.split("#")[0];
      const resolved = path.resolve(skillDir, relativeFile);
      const relFromSkill = path.relative(skillDir, resolved);
      assert.ok(
        relFromSkill && !relFromSkill.startsWith("..") && !path.isAbsolute(relFromSkill),
        `Relative link escapes skill directory: ${target}`,
      );
      const info = await lstat(resolved);
      assert.equal(info.isFile(), true, `Referenced path is not a regular file: ${target}`);
      assert.equal(
        info.isSymbolicLink(),
        false,
        `Referenced path must not be a symlink: ${target}`,
      );
    }
  }
});

test("xmeta skill and CLI reference cover all CLI subcommands", async () => {
  const argsRs = await readFile(path.join(repoRoot, "src/bin/xmeta/args.rs"), "utf8");
  const subcommands = extractCliSubcommands(argsRs);

  const skillMd = await readFile(path.join(skillsRoot, "xmeta/SKILL.md"), "utf8");
  const cliRef = await readFile(path.join(skillsRoot, "xmeta/references/cli-reference.md"), "utf8");

  for (const cmd of subcommands) {
    const pattern = new RegExp(`\\b${cmd}\\b`);
    assert.match(skillMd, pattern, `SKILL.md must document subcommand '${cmd}'`);
    assert.match(cliRef, pattern, `references/cli-reference.md must document subcommand '${cmd}'`);
  }
});

test("README documents npx skills installation and links SKILL.md", async () => {
  const readme = await readFile(path.join(repoRoot, "README.md"), "utf8");
  assert.match(readme, /npx skills add mayneyao\/xmeta/);
  assert.match(readme, /skills\/xmeta\/SKILL\.md/);
});
