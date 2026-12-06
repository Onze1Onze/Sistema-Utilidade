import OBR, { buildEffect } from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import {
  EXTENSION_ID, SETTINGS_KEY, TRANSITION_KEY, DEFAULT_SETTINGS,
  sanitizeSettings, createTransition, createEffectUniforms
} from "./transition.js";

const AUDIO = { hide: "./assets/audio/whoosh.ogg", reveal: "./assets/audio/reveal.ogg" };
const ASSET_BASE = "https://rawcdn.githack.com/Onze1Onze/Sistema-Utilidade/main/cortina-cinematografica/assets/";

// Fade linear puro. O shader não possui dissolução, ruído, varredura ou easing.
// SRC é obrigatório: o padrão do EffectBuilder é SRC_OVER; como o shader lê a
// própria cena, SRC_OVER mistura a amostra sem remover a imagem original.
const SHADER = [
  "uniform shader scene;",
  "uniform mat3 modelView;",
  "uniform float time;",
  "uniform float startTime;",
  "uniform float duration;",
  "uniform float targetVisible;",
  "half4 main(float2 coord) {",
  "  vec2 uv = (vec3(coord, 1.0) * modelView).xy;",
  "  half4 color = scene.eval(uv);",
  "  float elapsed = clamp((time - startTime) / max(duration, 0.001), 0.0, 1.0);",
  "  float opacity = mix(1.0 - elapsed, elapsed, targetVisible);",
  "  return color * opacity;",
  "}"
].join("\n");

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
    // O navegador pode bloquear áudio iniciado por um evento remoto.
  }
}

async function removeEffect(itemId, expectedState = null) {
  const state = activeEffects.get(itemId);
  if (!state || (expectedState && state !== expectedState)) return;
  activeEffects.delete(itemId);
  state.cancelled = true;
  clearTimeout(state.cleanupTimer);
  if (state.effectId) {
    try { await OBR.scene.local.deleteItems([state.effectId]); } catch { /* já removido */ }
  }
}

async function startLocalTransition(item, transition) {
  const previous = activeEffects.get(item.id);
  if (previous && previous.transition.id === transition.id) return;
  if (previous) await removeEffect(item.id, previous);

  const state = { transition, effectId: null, cleanupTimer: null, cancelled: false };
  activeEffects.set(item.id, state);

  const effect = buildEffect()
    .effectType("ATTACHMENT")
    .attachedTo(item.id)
    .sksl(SHADER)
    .uniforms(createEffectUniforms(transition))
    .blendMode("SRC")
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

    const duration = Math.max(1, Number(transition.duration) || 1);
    state.cleanupTimer = window.setTimeout(
      () => { void removeEffect(item.id, state); },
      duration + 1200
    );
  } catch (error) {
    console.warn("[Cortina Cinematográfica] Não foi possível criar o fade local:", error);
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

  for (const id of [...activeEffects.keys()]) {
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
      await OBR.scene.items.updateItems((item) => item.id === itemId, (items) => {
        for (const item of items) {
          const current = getTransition(item);
          if (!current || current.id !== transition.id) continue;
          item.visible = transition.targetVisible;
          delete item.metadata[TRANSITION_KEY];
        }
      });
    } catch (error) {
      console.warn("[Cortina Cinematográfica] Falha ao finalizar fade:", error);
    }
  }, wait + 60);
  finalizers.set(itemId, timer);
}

async function runVisibilityTransition(context) {
  if (role !== "GM" || !context.items || context.items.length === 0) return;
  const settings = await readSettings();
  const targetVisible = !context.items.every((item) => item.visible !== false);

  await OBR.scene.items.updateItems(context.items, (items) => {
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
        label: "Ocultar com fade",
        filter: { every: [{ key: "visible", value: true }] }
      },
      {
        icon: ASSET_BASE + "show.svg",
        label: "Revelar com fade"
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
      try { processSceneItems(await OBR.scene.items.getItems()); } catch { /* cena ainda sincronizando */ }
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
