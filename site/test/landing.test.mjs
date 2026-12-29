import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("only the three human entry points redirect to the main Eidos site", async () => {
  const rules = await readFile(new URL("../public/_redirects", import.meta.url), "utf8");
  assert.deepEqual(rules.trim().split("\n").map(line => line.split(/\s+/)), [
    ["/", "https://eidos.space/hexis", "301"],
    ["/zh", "https://eidos.space/zh/hexis", "301"],
    ["/zh/", "https://eidos.space/zh/hexis", "301"],
  ]);
});
