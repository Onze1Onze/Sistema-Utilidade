import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SETTINGS, EFFECTS, sanitizeSettings, createTransition,
  createEffectUniforms, getTransitionProgress, isTransitionComplete
} from "../transition.js";

test("valores padrão oferecem durações e efeitos independentes", () => {
  assert.equal(DEFAULT_SETTINGS.durationIn, 900);
  assert.equal(DEFAULT_SETTINGS.durationOut, 700);
  assert.notEqual(DEFAULT_SETTINGS.effectIn, DEFAULT_SETTINGS.effectOut);
});

test("normalização limita tempos e rejeita efeitos inválidos", () => {
  const value = sanitizeSettings({
    durationIn: 99999, durationOut: -4, effectIn: "unknown", effectOut: "glitch", volume: 2
  });
  assert.equal(value.durationIn, 6000);
  assert.equal(value.durationOut, 100);
  assert.equal(value.effectIn, DEFAULT_SETTINGS.effectIn);
  assert.equal(value.effectOut, "glitch");
  assert.equal(value.volume, 1);
  assert.deepEqual(EFFECTS, ["fade", "dissolve", "scan", "glitch", "radial"]);
});

test("ocultar e revelar carregam direções, efeitos e tempos separados", () => {
  const settings = sanitizeSettings({ durationIn: 1200, durationOut: 400, effectIn: "radial", effectOut: "scan" });
  const show = createTransition(true, settings, 1000, "show-1");
  const hide = createTransition(false, settings, 1000, "hide-1");
  assert.equal(show.duration, 1200);
  assert.equal(show.effect, "radial");
  assert.equal(show.sound, "reveal");
  assert.equal(hide.duration, 400);
  assert.equal(hide.effect, "scan");
  assert.equal(hide.sound, "hide");
});

test("progresso da animação segue o mesmo relógio compartilhado", () => {
  const show = createTransition(true, { durationIn: 1000 }, 5000, "show");
  const hide = createTransition(false, { durationOut: 1000 }, 5000, "hide");
  assert.equal(getTransitionProgress(show, 5000), 0);
  assert.equal(getTransitionProgress(show, 5500), 0.5);
  assert.equal(getTransitionProgress(show, 6000), 1);
  assert.equal(getTransitionProgress(hide, 5000), 1);
  assert.equal(getTransitionProgress(hide, 5500), 0.5);
  assert.equal(getTransitionProgress(hide, 6000), 0);
  assert.equal(isTransitionComplete(hide, 6000), true);
});

test("uniforms do shader convertem o relógio e a duração para segundos", () => {
  const show = createTransition(true, { durationIn: 1250 }, 1500, "show");
  const hide = createTransition(false, { durationOut: 800 }, 2750, "hide");
  assert.deepEqual(createEffectUniforms(show, 12), [
    { name: "startTime", value: 1.5 },
    { name: "duration", value: 1.25 },
    { name: "targetVisible", value: 1 },
    { name: "seed", value: 12 }
  ]);
  assert.deepEqual(createEffectUniforms(hide, 9).slice(0, 3), [
    { name: "startTime", value: 2.75 },
    { name: "duration", value: 0.8 },
    { name: "targetVisible", value: 0 }
  ]);
});
