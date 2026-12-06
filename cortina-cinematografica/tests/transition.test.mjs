import test from "node:test";
import assert from "node:assert/strict";
import {
  FADE_DURATION,
  createTransition,
  createEffectUniforms,
  getTransitionProgress,
  isTransitionComplete
} from "../transition.js";

test("a Cortina usa uma única duração fixa e curta", () => {
  assert.equal(FADE_DURATION, 700);
});

test("fade-in começa transparente e termina visível", () => {
  const transition = createTransition(true, 5000, "show");
  assert.equal(getTransitionProgress(transition, 5000), 0);
  assert.equal(getTransitionProgress(transition, 5350), 0.5);
  assert.equal(getTransitionProgress(transition, 5700), 1);
  assert.equal(isTransitionComplete(transition, 5700), true);
});

test("fade-out começa visível e termina transparente", () => {
  const transition = createTransition(false, 5000, "hide");
  assert.equal(getTransitionProgress(transition, 5000), 1);
  assert.equal(getTransitionProgress(transition, 5350), 0.5);
  assert.equal(getTransitionProgress(transition, 5700), 0);
  assert.equal(isTransitionComplete(transition, 5700), true);
});

test("shader recebe somente horário, duração e direção", () => {
  const transition = createTransition(true, 1500, "show");
  assert.deepEqual(createEffectUniforms(transition), [
    { name: "startTime", value: 1.5 },
    { name: "duration", value: 0.7 },
    { name: "targetVisible", value: 1 }
  ]);
});
