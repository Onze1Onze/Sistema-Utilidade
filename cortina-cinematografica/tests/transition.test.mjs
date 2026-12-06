import test from "node:test";
import assert from "node:assert/strict";
import {
  FADE_DURATION,
  createTransition,
  getTransitionProgress,
  isTransitionComplete
} from "../transition.js";

test("a Cortina mantém a duração fixa de 700 ms", () => {
  assert.equal(FADE_DURATION, 700);
});

test("fade-in permanece transparente durante a preparação", () => {
  const transition = createTransition(true, 5000, "show");
  assert.equal(transition.phase, "preparing");
  assert.equal(getTransitionProgress(transition, 5000), 0);
});

test("fade-in progride linearmente de 0 a 1", () => {
  const transition = {
    ...createTransition(true, 5000, "show"),
    phase: "running",
    startedAt: 5000
  };

  assert.equal(getTransitionProgress(transition, 5000), 0);
  assert.equal(getTransitionProgress(transition, 5350), 0.5);
  assert.equal(getTransitionProgress(transition, 5700), 1);
});

test("fade-out progride linearmente de 1 a 0", () => {
  const transition = {
    ...createTransition(false, 5000, "hide"),
    phase: "running",
    startedAt: 5000
  };

  assert.equal(getTransitionProgress(transition, 5000), 1);
  assert.equal(getTransitionProgress(transition, 5350), 0.5);
  assert.equal(getTransitionProgress(transition, 5700), 0);
});

test("uma transição só termina depois de iniciar e completar 700 ms", () => {
  const preparing = createTransition(true, 5000, "prep");
  assert.equal(isTransitionComplete(preparing, 9000), false);

  const running = {
    ...preparing,
    phase: "running",
    startedAt: 5000
  };
  assert.equal(isTransitionComplete(running, 5699), false);
  assert.equal(isTransitionComplete(running, 5700), true);
});
