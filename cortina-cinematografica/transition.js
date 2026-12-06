export const EXTENSION_ID = "com.onze11.cortina-cinematografica";
export const TRANSITION_KEY = EXTENSION_ID + "/transition";
export const FADE_DURATION = 700;

export function createTransition(targetVisible, now = Date.now(), id = null) {
  return {
    id: id || makeId(),
    targetVisible: Boolean(targetVisible),
    startedAt: Number(now),
    duration: FADE_DURATION
  };
}

export function createEffectUniforms(transition) {
  return [
    { name: "startTime", value: Number(transition.startedAt) / 1000 },
    { name: "duration", value: FADE_DURATION / 1000 },
    { name: "targetVisible", value: transition.targetVisible ? 1 : 0 }
  ];
}

export function getTransitionProgress(transition, now = Date.now()) {
  const elapsed = Math.max(0, Number(now) - Number(transition.startedAt));
  const progress = Math.min(1, elapsed / FADE_DURATION);
  return transition.targetVisible ? progress : 1 - progress;
}

export function isTransitionComplete(transition, now = Date.now()) {
  return Number(now) - Number(transition.startedAt) >= FADE_DURATION;
}

function makeId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "fade-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
}
