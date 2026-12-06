import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SETTINGS, sanitizeSettings, createTransition,
  createEffectUniforms, getTransitionProgress, isTransitionComplete
} from "../transition.js";

test("padrão usa fade linear com durações independentes", () => {
  assert.equal(DEFAULT_SETTINGS.durationIn, 1000);
  assert.equal(DEFAULT_SETTINGS.durationOut, 1000);
  assert.equal(DEFAULT_SETTINGS.soundEnabled, true);
});

test("normalização limita durações, volume e áudio", () => {
  const value = sanitizeSettings({
    durationIn: 99999, durationOut: -4, soundEnabled: false, volume: 2
  });
  assert.equal(value.durationIn, 6000);
  assert.equal(value.durationOut, 100);
  assert.equal(value.soundEnabled, false);
  assert.equal(value.volume, 1);
});

test("revelação e ocultação recebem direções e durações corretas", () => {
  const settings = sanitizeSettings({ durationIn: 1200, durationOut: 400 });
  const show = createTransition(true, settings, 1000, "show-1");
  const hide = createTransition(false, settings, 1000, "hide-1");
  assert.equal(show.direction, "in");
  assert.equal(show.duration, 1200);
  assert.equal(show.targetVisible, true);
  assert.equal(show.sound, "reveal");
  assert.equal(hide.direction, "out");
  assert.equal(hide.duration, 400);
  assert.equal(hide.targetVisible, false);
  assert.equal(hide.sound, "hide");
});

test("opacidade do fade-in e fade-out varia linearmente", () => {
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

test("uniforms usam o relógio Unix em segundos e não dependem de estilos extras", () => {
  const show = createTransition(true, { durationIn: 1250 }, 1500, "show");
  const hide = createTransition(false, { durationOut: 800 }, 2750, "hide");
  assert.deepEqual(createEffectUniforms(show), [
    { name: "startTime", value: 1.5 },
    { name: "duration", value: 1.25 },
    { name: "targetVisible", value: 1 }
  ]);
  assert.deepEqual(createEffectUniforms(hide), [
    { name: "startTime", value: 2.75 },
    { name: "duration", value: 0.8 },
    { name: "targetVisible", value: 0 }
  ]);
});
