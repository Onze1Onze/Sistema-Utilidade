import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LAYOUT, normalizeLayout, applyLayout } from "../src/layout.js";

test("o enquadramento usa valores centrais como padrão", () => {
  assert.deepEqual(normalizeLayout(null), DEFAULT_LAYOUT);
});

test("os deslocamentos e a escala são limitados às faixas dos controles", () => {
  assert.deepEqual(normalizeLayout({ x: -90, y: 90, zoom: 260 }), {
    x: -50, y: 50, zoom: 200
  });
});

test("valores não numéricos retornam aos padrões sem quebrar a renderização", () => {
  assert.deepEqual(normalizeLayout({ x: "lado", y: NaN, zoom: undefined }), DEFAULT_LAYOUT);
});

test("a posição e a escala são aplicadas ao iframe sem acessar seu documento", () => {
  const values = {};
  const frame = { style: { setProperty: (key, value) => { values[key] = value; } } };
  applyLayout(frame, { x: 12, y: -8, zoom: 125 });
  assert.deepEqual(values, {
    "--ol-x": "12%",
    "--ol-y": "-8%",
    "--ol-zoom": "1.25"
  });
});
