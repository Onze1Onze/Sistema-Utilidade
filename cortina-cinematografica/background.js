import OBR, { buildEffect } from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import {
  EXTENSION_ID, SETTINGS_KEY, TRANSITION_KEY, DEFAULT_SETTINGS,
  sanitizeSettings, createTransition, getTransitionProgress
} from "./transition.js";

const AUDIO = { hide: "./assets/audio/whoosh.ogg", reveal: "./assets/audio/reveal.ogg" };
const ASSET_BASE = "https://rawcdn.githack.com/Onze1Onze/Sistema-Utilidade/main/cortina-cinematografica/assets/";
const SHADER = [
  "uniform shader scene;",
  "uniform mat3 modelView;",
  "uniform vec2 size;",
  "uniform float progress;",
  "uniform float style;",
  "uniform float seed;",
  "half4 main(float2 coord) {",
  "  vec2 uv = (vec3(coord, 1.0) * modelView).xy;",
  "  half4 color = scene.eval(uv);",
  "  vec2 p = coord / size;",
  "  float mask = progress;",
  "  if (style > 0.5 && style < 1.5) {",
  "    float n = fract(sin(dot(floor(coord / 4.0), vec2(12.9898, 78.233)) + seed) * 43758.5453);",
  "    mask = smoothstep(n - 0.055, n + 0.055, progress);",
  "  } else if (style > 1.5 && style < 2.5) {",
  "    float edge = progress * 1.18 - 0.09;",
  "    mask = 1.0 - smoothstep(edge - 0.035, edge + 0.035, p.y);",
  "  } else if (style > 2.5 && style < 3.5) {",
  "    float row = floor(p.y * 28.0);",
  "    float jitter = (fract(sin(row * 12.9898 + seed) * 43758.5453) - 0.5) * 0.22;",
  "    float edge = progress * 1.18 - 0.09 + jitter;",
  "    mask = 1.0 - smoothstep(edge - 0.04, edge + 0.04, p.y);",
  "  } else if (style > 3.5) {",
  "    float aspect = size.x / max(size.y, 1.0);",
  "    float dist = length((p - vec2(0.5)) * vec2(aspect, 1.0));",
  "    float edge = progress * 0.78 - 0.035;",
  "    mask = 1.0 - smoothstep(edge - 0.045, edge + 0.045, dist);",
  "  }",
  "  return color * mask;",
  "}"
].join("\\n");

const EFFECT_STYLE = { fade: 0, dissolve: 1, scan: 2, glitch: 3, radial: 4 };
const activeEffects = new Map();
const finalizers = new Map();
let role = "PLAYER";

function getTransition(item) {
  return item && item.metadata ? item.metadata[TRANSITION_KEY] : null;
}

function playTransitionSound(transition) {
  if (!transition.soundEnabled || !transition.sound || !AUDIO[transition.sound]) return;
  try {
    const audio = new Audio(new URL(AUDIO[transition.sound], window.location.href).href);
    audio.preload = "auto";
    audio.volume = Math.max(0, Math.min(1, Number(transition.volume) || 0));
    const playback = audio.play();
    if (playback && typeof playback.catch === "function") playback.catch(() => {});
  } catch {
    // O navegador pode bloquear eventos de áudio recebidos sem gesto local do jogador.
  }
}

async function removeEffect(itemId, expectedState = null) {
  const state = activeEffects.get(itemId);
  if (!state || (expectedState && state !== expectedState)) return;
  activeEffects.delete(itemId);
  state.cancelled = true;
  if (state.frame !== null) cancelAnimationFrame(state.frame);
  clearTimeout(state.cleanupTimer);
  if (state.effectId) {
    try { await OBR.scene.local.deleteItems([state.effectId]); } catch { /* já removido */ }
  }
}

async function updateEffectProgress(effectId, progress) {
  await OBR.scene.local.updateItems([effectId], (items) => {
    for (const item of items) {
      if (!Array.isArray(item.uniforms)) continue;
      item.uniforms = item.uniforms.map((uniform) =>
        uniform.name === "progress" ? { ...uniform, value: progress } : uniform
      );
    }
  });
}

function animateEffect(itemId, state) {
  const duration = Math.max(1, Number(state.transition.duration) || 1);
  const tick = async () => {
    if (state.cancelled || activeEffects.get(itemId) !== state || !state.effectId) return;
    const progress = getTransitionProgress(state.transition, Date.now());
    try { await updateEffectProgress(state.effectId, progress); } catch { return; }
    if (progress >= 1 || (progress <= 0 && !state.transition.targetVisible)) {
      state.frame = null;
      return;
    }
    state.frame = requestAnimationFrame(tick);
  };
  state.frame = requestAnimationFrame(tick);
  state.cleanupTimer = window.setTimeout(() => removeEffect(itemId, state), duration + 1200);
}

async function startLocalTransition(item, transition) {
  const previous = activeEffects.get(item.id);
  if (previous && previous.transition.id === transition.id) return;
  if (previous) await removeEffect(item.id, previous);

  const state = { transition, effectId: null, frame: null, cleanupTimer: null, cancelled: false };
  activeEffects.set(item.id, state);
  const effect = buildEffect()
    .effectType("ATTACHMENT")
    .attachedTo(item.id)
    .sksl(SHADER)
    .uniforms([
      { name: "progress", value: getTransitionProgress(transition, Date.now()) },
      { name: "style", value: EFFECT_STYLE[transition.effect] ?? 0 },
      { name: "seed", value: Math.random() * 1000 }
    ])
    .locked(true)
    .disableHit(true)
    .layer("POST_PROCESS")
    .build();

  try {
    await OBR.scene.local.addItems([effect]);
    if (state.cancelled || activeEffects.get(item.id) !== state) {
      try { await OBR.scene.local.deleteItems([effect.id]); } catch { /* já removido */ }
      return;
    }
    state.effectId = effect.id;
    playTransitionSound(transition);
    animateEffect(item.id, state);
  } catch (error) {
    console.warn("[Cortina Cinematográfica] Não foi possível criar o efeito local:", error);
    activeEffects.delete(item.id);
  }
}

function processSceneItems(items) {
  const seen = new Set();
  for (const item of items) {
    seen.add(item.id);
    const transition = getTransition(item);
    if (transition && item.visible !== false) {
      if (role === "GM") scheduleFinalizer(item.id, transition);
      void startLocalTransition(item, transition);
    } else {
      const finalizer = finalizers.get(item.id);
      if (finalizer) clearTimeout(finalizer);
      finalizers.delete(item.id);
      if (activeEffects.has(item.id)) void removeEffect(item.id);
    }
  }
  for (const id of activeEffects.keys()) {
    if (!seen.has(id)) void removeEffect(id);
  }
  for (const [id, timer] of finalizers) {
    if (!seen.has(id)) {
      clearTimeout(timer);
      finalizers.delete(id);
    }
  }
}

async function readSettings() {
  try {
    const metadata = await OBR.room.getMetadata();
    return sanitizeSettings(metadata[SETTINGS_KEY] || DEFAULT_SETTINGS);
  } catch {
    return sanitizeSettings(DEFAULT_SETTINGS);
  }
}

function scheduleFinalizer(itemId, transition) {
  const oldTimer = finalizers.get(itemId);
  if (oldTimer) clearTimeout(oldTimer);
  const wait = Math.max(0, Number(transition.duration) - (Date.now() - Number(transition.startedAt)));
  const timer = window.setTimeout(async () => {
    finalizers.delete(itemId);
    try {
      await OBR.scene.items.updateItems([itemId], (items) => {
        for (const item of items) {
          const current = getTransition(item);
          if (!current || current.id !== transition.id) continue;
          item.visible = transition.targetVisible;
          delete item.metadata[TRANSITION_KEY];
        }
      });
    } catch (error) {
      console.warn("[Cortina Cinematográfica] Falha ao finalizar transição:", error);
    }
  }, wait + 60);
  finalizers.set(itemId, timer);
}

async function runVisibilityTransition(context) {
  if (role !== "GM" || !context.items || context.items.length === 0) return;
  const settings = await readSettings();
  const targetVisible = !context.items.every((item) => item.visible !== false);
  const selected = context.items.map((item) => item.id);

  await OBR.scene.items.updateItems(selected, (items) => {
    for (const item of items) {
      if (targetVisible) item.visible = true;
      item.metadata = item.metadata || {};
      item.metadata[TRANSITION_KEY] = createTransition(targetVisible, settings);
    }
  });
}

function registerContextMenu() {
  OBR.contextMenu.create({
    id: EXTENSION_ID + "/visibility-menu",
    icons: [
      {
        icon: ASSET_BASE + "hide.svg",
        label: "Ocultar com efeito",
        filter: { every: [{ key: "visible", value: true }] }
      },
      {
        icon: ASSET_BASE + "show.svg",
        label: "Revelar com efeito"
      }
    ],
    onClick(context) { void runVisibilityTransition(context); }
  });
}

async function boot() {
  if (!OBR.isAvailable) return;
  role = await OBR.player.getRole();
  if (role === "GM") registerContextMenu();
  OBR.scene.items.onChange(processSceneItems);
  processSceneItems(await OBR.scene.items.getItems());
  OBR.scene.onReadyChange(async (ready) => {
    if (ready) {
      try { processSceneItems(await OBR.scene.items.getItems()); } catch { /* a cena ainda está sincronizando */ }
    } else {
      for (const id of [...activeEffects.keys()]) await removeEffect(id);
      for (const timer of finalizers.values()) clearTimeout(timer);
      finalizers.clear();
    }
  });
}

OBR.onReady(() => {
  void boot().catch((error) => console.error("[Cortina Cinematográfica]", error));
});