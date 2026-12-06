import OBR, { buildEffect } from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import {
  EXTENSION_ID,
  TRANSITION_KEY,
  FADE_DURATION,
  createTransition,
  createEffectUniforms
} from "./transition.js";

const ICON_URL = "https://rawcdn.githack.com/Onze1Onze/Sistema-Utilidade/main/cortina-cinematografica/icon.svg";

// Um único fade linear. O código do shader fica aqui, sem arquivos ou efeitos externos.
const FADE_SHADER = [
  "uniform shader scene;",
  "uniform mat3 modelView;",
  "uniform float time;",
  "uniform float startTime;",
  "uniform float duration;",
  "uniform float targetVisible;",
  "half4 main(float2 coord) {",
  "  vec2 uv = (vec3(coord, 1.0) * modelView).xy;",
  "  half4 source = scene.eval(uv);",
  "  float elapsed = clamp((time - startTime) / max(duration, 0.001), 0.0, 1.0);",
  "  float opacity = targetVisible > 0.5 ? elapsed : 1.0 - elapsed;",
  "  return source * opacity;",
  "}"
].join("\n");

const activeEffects = new Map();
const finalizers = new Map();
let role = "PLAYER";

function getTransition(item) {
  return item?.metadata?.[TRANSITION_KEY] ?? null;
}

async function removeEffect(itemId, expectedState = null) {
  const state = activeEffects.get(itemId);
  if (!state || (expectedState && state !== expectedState)) return;

  activeEffects.delete(itemId);
  state.cancelled = true;
  clearTimeout(state.cleanupTimer);

  if (state.effectId) {
    try {
      await OBR.scene.local.deleteItems([state.effectId]);
    } catch {
      // O efeito pode já ter sido removido junto com a cena.
    }
  }
}

async function startLocalFade(item, transition) {
  const previous = activeEffects.get(item.id);
  if (previous?.transition.id === transition.id) return;
  if (previous) await removeEffect(item.id, previous);

  const state = {
    transition,
    effectId: null,
    cleanupTimer: null,
    cancelled: false
  };
  activeEffects.set(item.id, state);

  const effect = buildEffect()
    .effectType("ATTACHMENT")
    .attachedTo(item.id)
    .sksl(FADE_SHADER)
    .uniforms(createEffectUniforms(transition))
    .blendMode("SRC")
    .locked(true)
    .disableHit(true)
    .layer("POST_PROCESS")
    .build();

  try {
    await OBR.scene.local.addItems([effect]);

    if (state.cancelled || activeEffects.get(item.id) !== state) {
      try {
        await OBR.scene.local.deleteItems([effect.id]);
      } catch {
        // O efeito já não existe.
      }
      return;
    }

    state.effectId = effect.id;
    state.cleanupTimer = window.setTimeout(
      () => { void removeEffect(item.id, state); },
      FADE_DURATION + 250
    );
  } catch (error) {
    console.error("[Cortina Cinematográfica] Falha ao criar fade local:", error);
    activeEffects.delete(item.id);
  }
}

function scheduleVisibilityFinalizer(itemId, transition) {
  const previousTimer = finalizers.get(itemId);
  if (previousTimer) clearTimeout(previousTimer);

  const elapsed = Date.now() - Number(transition.startedAt);
  const remaining = Math.max(0, FADE_DURATION - elapsed);

  const timer = window.setTimeout(async () => {
    finalizers.delete(itemId);

    try {
      await OBR.scene.items.updateItems(
        (item) => item.id === itemId,
        (items) => {
          for (const item of items) {
            const current = getTransition(item);
            if (!current || current.id !== transition.id) continue;

            item.visible = transition.targetVisible;
            item.metadata = item.metadata || {};
            delete item.metadata[TRANSITION_KEY];
          }
        }
      );
    } catch (error) {
      console.error("[Cortina Cinematográfica] Falha ao concluir visibilidade:", error);
    }
  }, remaining + 40);

  finalizers.set(itemId, timer);
}

function processSceneItems(items) {
  const presentIds = new Set();

  for (const item of items) {
    presentIds.add(item.id);
    const transition = getTransition(item);

    if (transition && item.visible !== false) {
      if (role === "GM") scheduleVisibilityFinalizer(item.id, transition);
      void startLocalFade(item, transition);
    } else {
      const timer = finalizers.get(item.id);
      if (timer) clearTimeout(timer);
      finalizers.delete(item.id);

      if (activeEffects.has(item.id)) void removeEffect(item.id);
    }
  }

  for (const itemId of [...activeEffects.keys()]) {
    if (!presentIds.has(itemId)) void removeEffect(itemId);
  }

  for (const [itemId, timer] of finalizers) {
    if (!presentIds.has(itemId)) {
      clearTimeout(timer);
      finalizers.delete(itemId);
    }
  }
}

async function toggleSelectedVisibility(context) {
  if (role !== "GM" || !Array.isArray(context.items) || context.items.length === 0) return;

  // Se todos estão visíveis, oculta. Se algum está oculto, revela a seleção inteira.
  const targetVisible = !context.items.every((item) => item.visible !== false);

  await OBR.scene.items.updateItems(context.items, (items) => {
    for (const item of items) {
      // Para revelar, primeiro torna o item renderizável; para ocultar, só muda
      // visible no final do fade. A transição compartilhada sincroniza os clientes.
      if (targetVisible) item.visible = true;

      item.metadata = item.metadata || {};
      item.metadata[TRANSITION_KEY] = createTransition(targetVisible);
    }
  });
}

function registerContextMenu() {
  OBR.contextMenu.create({
    id: EXTENSION_ID + "/toggle-visibility",
    icons: [
      {
        icon: ICON_URL,
        label: "Alternar visibilidade com fade"
      }
    ],
    onClick(context) {
      void toggleSelectedVisibility(context);
    }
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
      try {
        processSceneItems(await OBR.scene.items.getItems());
      } catch {
        // A cena ainda pode estar sincronizando.
      }
      return;
    }

    for (const itemId of [...activeEffects.keys()]) {
      await removeEffect(itemId);
    }
    for (const timer of finalizers.values()) clearTimeout(timer);
    finalizers.clear();
  });
}

OBR.onReady(() => {
  void boot().catch((error) => {
    console.error("[Cortina Cinematográfica]", error);
  });
});
