export const EXTENSION_ID = "com.onze11.cortina-cinematografica";
export const SETTINGS_KEY = EXTENSION_ID + "/settings";
export const TRANSITION_KEY = EXTENSION_ID + "/transition";
export const EFFECTS = ["fade", "dissolve", "scan", "glitch", "radial"];

export const DEFAULT_SETTINGS = Object.freeze({
  durationIn: 900,
  durationOut: 700,
  effectIn: "dissolve",
  effectOut: "fade",
  soundEnabled: true,
  volume: 0.42
});

function clamp(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

export function sanitizeSettings(input = {}) {
  const settings = input && typeof input === "object" ? input : {};
  return {
    durationIn: clamp(settings.durationIn, 100, 6000, DEFAULT_SETTINGS.durationIn),
    durationOut: clamp(settings.durationOut, 100, 6000, DEFAULT_SETTINGS.durationOut),
    effectIn: EFFECTS.includes(settings.effectIn) ? settings.effectIn : DEFAULT_SETTINGS.effectIn,
    effectOut: EFFECTS.includes(settings.effectOut) ? settings.effectOut : DEFAULT_SETTINGS.effectOut,
    soundEnabled: settings.soundEnabled !== false,
    volume: Math.min(1, Math.max(0, Number.isFinite(Number(settings.volume)) ? Number(settings.volume) : DEFAULT_SETTINGS.volume))
  };
}

export function createTransition(targetVisible, settings, now = Date.now(), id = null) {
  const safe = sanitizeSettings(settings);
  const entering = Boolean(targetVisible);
  return {
    id: id || makeId(),
    targetVisible: entering,
    direction: entering ? "in" : "out",
    startedAt: Number(now),
    duration: entering ? safe.durationIn : safe.durationOut,
    effect: entering ? safe.effectIn : safe.effectOut,
    soundEnabled: safe.soundEnabled,
    volume: safe.volume,
    sound: entering ? "reveal" : "hide"
  };
}

export function createEffectUniforms(transition, seed = 0) {
  const startedAt = Number(transition && transition.startedAt);
  const duration = Math.max(1, Number(transition && transition.duration) || 1);
  return [
    { name: "startTime", value: Number.isFinite(startedAt) ? startedAt / 1000 : Date.now() / 1000 },
    { name: "duration", value: duration / 1000 },
    { name: "targetVisible", value: transition && transition.targetVisible ? 1 : 0 },
    { name: "seed", value: Number.isFinite(Number(seed)) ? Number(seed) : 0 }
  ];
}

export function getTransitionProgress(transition, now = Date.now()) {
  if (!transition || !Number.isFinite(Number(transition.startedAt))) return 1;
  const duration = Math.max(1, Number(transition.duration) || 1);
  const elapsed = Math.max(0, Number(now) - Number(transition.startedAt));
  const ratio = Math.min(1, elapsed / duration);
  return transition.targetVisible ? ratio : 1 - ratio;
}

export function isTransitionComplete(transition, now = Date.now()) {
  if (!transition) return true;
  return Number(now) - Number(transition.startedAt) >= Math.max(1, Number(transition.duration) || 1);
}

function makeId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") return globalThis.crypto.randomUUID();
  return "transition-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
}
