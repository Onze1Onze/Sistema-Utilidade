export const EXTENSION_ID = "com.onze11.cortina-cinematografica";
export const SETTINGS_KEY = EXTENSION_ID + "/settings";
export const TRANSITION_KEY = EXTENSION_ID + "/transition";

export const DEFAULT_SETTINGS = Object.freeze({
  durationIn: 1000,
  durationOut: 1000,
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
  const volume = Number(settings.volume);
  return {
    durationIn: clamp(settings.durationIn, 100, 6000, DEFAULT_SETTINGS.durationIn),
    durationOut: clamp(settings.durationOut, 100, 6000, DEFAULT_SETTINGS.durationOut),
    soundEnabled: settings.soundEnabled !== false,
    volume: Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : DEFAULT_SETTINGS.volume))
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
    soundEnabled: safe.soundEnabled,
    volume: safe.volume,
    sound: entering ? "reveal" : "hide"
  };
}

export function createEffectUniforms(transition) {
  const startedAt = Number(transition && transition.startedAt);
  const duration = Math.max(1, Number(transition && transition.duration) || 1);
  return [
    { name: "startTime", value: Number.isFinite(startedAt) ? startedAt / 1000 : Date.now() / 1000 },
    { name: "duration", value: duration / 1000 },
    { name: "targetVisible", value: transition && transition.targetVisible ? 1 : 0 }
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
