import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));

test("manifest Owlbear possui versão e entry points válidos", () => {
  assert.equal(manifest.manifest_version, 1);
  assert.equal(manifest.name, "Outro Lado — Painel de Exibição");
  assert.ok(manifest.version);
  assert.ok(manifest.action?.popover.endsWith("/index.html"));
  assert.ok(manifest.background_url.endsWith("/background.html"));
  assert.ok(manifest.icon.endsWith("/icon.svg"));
  assert.equal(manifest.permissions?.length ?? 0, 0);
});
