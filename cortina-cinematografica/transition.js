export const EXTENSION_ID = "com.onze11.cortina-cinematografica";
export const TRANSITION_KEY = EXTENSION_ID + "/transition";
export const FADE_DURATION = 700;

export function createTransition(targetVisible, now = Date.now(), id = null) {
  return {
    id: id || makeId(),
    targetVisible: Boolean(targetVisible),
    phase: "preparing",
    createdAt: Number(now),
    startedAt: null,
    duration: FADE_DURATION
  };
}

export function getTransitionProgress(transition, now = Date.now()) {
  const targetVisible = Boolean(transition?.targetVisible);

  if (transition?.phase !== "running" || transition.startedAt == null) {
    return targetVisible ? 0 : 1;
  }

  const elapsed = Math.max(0, Number(now) - Number(transition.startedAt));
  const progress = Math.min(1, elapsed / FADE_DURATION);
  return targetVisible ? progress : 1 - progress;
}

export function isTransitionComplete(transition, now = Date.now()) {
  if (transition?.phase !== "running" || transition.startedAt == null) {
    return false;
  }

  return Number(now) - Number(transition.startedAt) >= FADE_DURATION;
}

function makeId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "fade-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
}
