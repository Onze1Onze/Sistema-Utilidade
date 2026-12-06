import OBR, { buildImage } from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import {
  EXTENSION_ID,
  TRANSITION_KEY,
  FADE_DURATION,
  createTransition,
  getTransitionProgress
} from "./transition.js?v=1.0.5";

const ICON_URL = "https://rawcdn.githack.com/Onze1Onze/Sistema-Utilidade/main/cortina-cinematografica/icon.svg?v=1.0.5";
const PREPARE_DELAY = 250;
const FRAME_INTERVAL = 50;

const activeFades = new Map();
const startTimers = new Map();
const finalizers = new Map();
let role = "PLAYER";

function getTransition(item) {
  const transition = item?.metadata?.[TRANSITION_KEY];
  if (!transition) return null;

  // Compatibilidade com metadados criados pela versão anterior.
  if (!transition.phase && transition.startedAt != null) {
    transition.phase = "running";
    transition.createdAt = transition.createdAt ?? transition.startedAt;
    transition.duration = FADE_DURATION;
  }

  return transition;
}

function cloneJson(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function clamp(value, min = 0, max = 1) {
  return Math.min(max, Math.max(min, Number(value) || 0));
}

function imageTransformKey(item) {
  return [
    item.position?.x,
    item.position?.y,
    item.rotation,
    item.scale?.x,
    item.scale?.y,
    item.layer,
    item.zIndex
  ].join("|");
}

function makeTextAtOpacity(text, opacity) {
  const copy = cloneJson(text);
  if (!copy?.style) return copy;

  copy.style.fillOpacity = clamp(copy.style.fillOpacity, 0, 1) * opacity;
  copy.style.strokeOpacity = clamp(copy.style.strokeOpacity, 0, 1) * opacity;
  return copy;
}

function renderPngFrame(state, opacity) {
  const { canvas, context, bitmap } = state;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = "source-over";
  context.globalAlpha = clamp(opacity);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  context.globalAlpha = 1;
  return canvas.toDataURL("image/png");
}

async function loadSourceImage(state) {
  const response = await fetch(state.item.image.url, {
    mode: "cors",
    credentials: "omit",
    cache: "force-cache",
    signal: state.abortController.signal
  });

  if (!response.ok) {
    throw new Error("Não foi possível carregar a imagem original (" + response.status + ").");
  }

  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  if (!bitmap.width || !bitmap.height) {
    bitmap.close();
    throw new Error("A imagem original não possui dimensões válidas.");
  }

  if (state.cancelled) {
    bitmap.close();
    return;
  }

  state.bitmap = bitmap;
  state.canvas = document.createElement("canvas");
  state.canvas.width = bitmap.width;
  state.canvas.height = bitmap.height;
  state.context = state.canvas.getContext("2d", { alpha: true });

  if (!state.context) {
    bitmap.close();
    state.bitmap = null;
    throw new Error("Canvas 2D indisponível.");
  }
}

function buildLocalImage(item, imageContent, opacity, visible) {
  const grid = cloneJson(item.grid) || {
    offset: { x: 0, y: 0 },
    dpi: 100
  };

  const builder = buildImage(imageContent, grid)
    .name(item.name || "Transição")
    .position({ ...item.position })
    .rotation(item.rotation)
    .scale({ ...item.scale })
    .layer(item.layer)
    .zIndex(Number(item.zIndex) + 0.001)
    .disableAutoZIndex(true)
    .visible(visible)
    .locked(true)
    .disableHit(true);

  if (item.text) {
    builder
      .text(makeTextAtOpacity(item.text, opacity))
      .textItemType(item.textItemType || "LABEL");
  }

  if (item.description) builder.description(item.description);
  return builder.build();
}

function initialOpacity(transition) {
  if (transition.phase !== "running") {
    return transition.targetVisible ? 0 : 1;
  }
  return getTransitionProgress(transition);
}

function initialVisibility(transition) {
  return transition.phase === "running" || transition.targetVisible;
}

async function createLocalFade(item, transition) {
  const state = {
    itemId: item.id,
    transition,
    item,
    cloneId: null,
    bitmap: null,
    canvas: null,
    context: null,
    abortController: new AbortController(),
    frameTimer: null,
    creating: null,
    rendering: false,
    cancelled: false,
    fallback: false,
    lastOpacity: -1,
    transformKey: imageTransformKey(item)
  };

  activeFades.set(item.id, state);

  try {
    await loadSourceImage(state);
  } catch (error) {
    if (state.cancelled) return;
    state.fallback = true;
    console.warn("[Cortina Cinematográfica] Fade de imagem indisponível; usando troca simples:", error);
  }

  if (state.cancelled || activeFades.get(item.id) !== state) {
    state.bitmap?.close?.();
    return;
  }

  const opacity = initialOpacity(state.transition);
  let imageContent;
  let visible = initialVisibility(state.transition);

  try {
    imageContent = state.fallback
      ? cloneJson(item.image)
      : {
          url: renderPngFrame(state, opacity),
          mime: "image/png",
          width: state.bitmap.width,
          height: state.bitmap.height
        };
  } catch (error) {
    state.fallback = true;
    visible = true;
    imageContent = cloneJson(item.image);
    console.warn("[Cortina Cinematográfica] Não foi possível gerar o PNG transparente; usando troca simples:", error);
  }

  // Sem canvas/CORS, mostramos uma cópia intacta para evitar que o item
  // desapareça enquanto a sala aplica a troca de visibilidade.
  if (state.fallback) visible = true;

  try {
    const clone = buildLocalImage(item, imageContent, state.fallback ? 1 : opacity, visible);
    await OBR.scene.local.addItems([clone]);
    if (state.cancelled || activeFades.get(item.id) !== state) {
      await OBR.scene.local.deleteItems([clone.id]).catch(() => {});
      state.bitmap?.close?.();
      return;
    }

    state.cloneId = clone.id;
    state.lastOpacity = state.fallback ? 1 : opacity;
    state.transformKey = imageTransformKey(item);
    startFrameLoop(state);
  } catch (error) {
    console.error("[Cortina Cinematográfica] Não foi possível criar a cópia local do token:", error);
    state.bitmap?.close?.();
    activeFades.delete(item.id);
    if (role === "GM") {
      void finishTransitionImmediately(item.id, transition.id, transition.targetVisible);
    }
  }
}

function startFrameLoop(state) {
  if (state.cancelled || !state.cloneId || state.frameTimer || state.fallback) return;

  state.frameTimer = window.setInterval(() => {
    void updateLocalFrame(state);
  }, FRAME_INTERVAL);

  void updateLocalFrame(state);
}

async function updateLocalFrame(state) {
  if (
    state.cancelled ||
    state.rendering ||
    !state.cloneId ||
    !state.bitmap ||
    state.fallback
  ) return;

  const transition = state.transition;
  if (transition.phase !== "running") return;

  const opacity = clamp(getTransitionProgress(transition));
  const transformKey = imageTransformKey(state.item);
  const transformChanged = transformKey !== state.transformKey;

  if (!transformChanged && Math.abs(opacity - state.lastOpacity) < 0.012) return;

  state.rendering = true;
  try {
    const imageUrl = renderPngFrame(state, opacity);
    await OBR.scene.local.updateItems(
      [state.cloneId],
      (items) => {
        for (const clone of items) {
          clone.image = {
            url: imageUrl,
            mime: "image/png",
            width: state.bitmap.width,
            height: state.bitmap.height
          };
          clone.visible = true;
          clone.position = { ...state.item.position };
          clone.rotation = state.item.rotation;
          clone.scale = { ...state.item.scale };
          clone.layer = state.item.layer;
          clone.zIndex = Number(state.item.zIndex) + 0.001;

          if (state.item.text && clone.text) {
            clone.text = makeTextAtOpacity(state.item.text, opacity);
          }
        }
      },
      true
    );

    state.lastOpacity = opacity;
    state.transformKey = transformKey;
  } catch (error) {
    console.error("[Cortina Cinematográfica] Falha ao atualizar o quadro do fade; restaurando a imagem original:", error);
    state.fallback = true;
    if (state.frameTimer) clearInterval(state.frameTimer);
    state.frameTimer = null;

    try {
      await OBR.scene.local.updateItems(
        [state.cloneId],
        (items) => {
          for (const clone of items) {
            clone.image = cloneJson(state.item.image);
            clone.visible = true;
            clone.position = { ...state.item.position };
            clone.rotation = state.item.rotation;
            clone.scale = { ...state.item.scale };
            clone.layer = state.item.layer;
            clone.zIndex = Number(state.item.zIndex) + 0.001;
            if (state.item.text && clone.text) clone.text = cloneJson(state.item.text);
          }
        },
        true
      );
      state.lastOpacity = 1;
    } catch (restoreError) {
      console.error("[Cortina Cinematográfica] Não foi possível restaurar a imagem original:", restoreError);
    }
  } finally {
    state.rendering = false;
  }
}

async function removeLocalFade(itemId, expectedState = null) {
  const state = activeFades.get(itemId);
  if (!state || (expectedState && state !== expectedState)) return;

  activeFades.delete(itemId);
  state.cancelled = true;
  state.abortController.abort();

  if (state.frameTimer) clearInterval(state.frameTimer);
  state.frameTimer = null;

  if (state.cloneId) {
    try {
      await OBR.scene.local.deleteItems([state.cloneId]);
    } catch {
      // A cópia local pode já ter sido removida com a cena.
    }
  }

  state.bitmap?.close?.();
}

async function finishTransitionImmediately(itemId, transitionId, targetVisible) {
  if (role !== "GM") return;

  try {
    await OBR.scene.items.updateItems(
      (item) => item.id === itemId,
      (items) => {
        for (const item of items) {
          const current = getTransition(item);
          if (!current || current.id !== transitionId) continue;
          item.visible = targetVisible;
          delete item.metadata[TRANSITION_KEY];
        }
      }
    );
  } catch (error) {
    console.error("[Cortina Cinematográfica] Falha ao concluir a troca simples:", error);
  }
}

function scheduleTransitionStart(itemId, transition) {
  if (transition.phase !== "preparing") return;

  const existing = startTimers.get(itemId);
  if (existing) clearTimeout(existing);

  const elapsed = Date.now() - Number(transition.createdAt);
  const remaining = Math.max(0, PREPARE_DELAY - elapsed);

  const timer = window.setTimeout(async () => {
    startTimers.delete(itemId);

    try {
      await OBR.scene.items.updateItems(
        (item) => item.id === itemId,
        (items) => {
          for (const item of items) {
            const current = getTransition(item);
            if (!current || current.id !== transition.id || current.phase !== "preparing") continue;

            current.phase = "running";
            current.startedAt = Date.now();
            item.visible = false;
          }
        }
      );
    } catch (error) {
      console.error("[Cortina Cinematográfica] Falha ao iniciar a transição:", error);
      void finishTransitionImmediately(itemId, transition.id, transition.targetVisible);
    }
  }, remaining);

  startTimers.set(itemId, timer);
}

function scheduleVisibilityFinalizer(itemId, transition) {
  if (transition.phase !== "running" || transition.startedAt == null) return;

  const existing = finalizers.get(itemId);
  if (existing) clearTimeout(existing);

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
            delete item.metadata[TRANSITION_KEY];
          }
        }
      );
    } catch (error) {
      console.error("[Cortina Cinematográfica] Falha ao concluir visibilidade:", error);
    }
  }, remaining + 50);

  finalizers.set(itemId, timer);
}

function processSceneItems(items) {
  const presentIds = new Set();

  for (const item of items) {
    presentIds.add(item.id);
    const transition = getTransition(item);

    if (transition && item.type === "IMAGE" && item.image?.url) {
      const state = activeFades.get(item.id);
      if (state && state.transition.id === transition.id) {
        state.item = item;
        state.transition = transition;
        if (transition.phase === "running") startFrameLoop(state);
      } else {
        if (state) void removeLocalFade(item.id, state);
        void createLocalFade(item, transition);
      }

      if (role === "GM") {
        if (transition.phase === "preparing") scheduleTransitionStart(item.id, transition);
        if (transition.phase === "running") scheduleVisibilityFinalizer(item.id, transition);
      }
      continue;
    }

    const startTimer = startTimers.get(item.id);
    if (startTimer) clearTimeout(startTimer);
    startTimers.delete(item.id);

    const finalizer = finalizers.get(item.id);
    if (finalizer) clearTimeout(finalizer);
    finalizers.delete(item.id);

    if (activeFades.has(item.id)) void removeLocalFade(item.id);

    // Itens que não são imagens não possuem textura editável via API.
    // São alternados diretamente, sem criar um efeito que cubra o mapa.
  }

  for (const itemId of [...activeFades.keys()]) {
    if (!presentIds.has(itemId)) void removeLocalFade(itemId);
  }

  for (const [itemId, timer] of startTimers) {
    if (!presentIds.has(itemId)) {
      clearTimeout(timer);
      startTimers.delete(itemId);
    }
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

  const targetVisible = !context.items.every((item) => item.visible !== false);

  await OBR.scene.items.updateItems(context.items, (items) => {
    for (const item of items) {
      if (item.type === "IMAGE" && item.image?.url) {
        // Ao revelar uma seleção mista, imagens que já estavam visíveis
        // permanecem intactas; somente as ocultas recebem fade-in.
        if (targetVisible && item.visible !== false) continue;

        item.metadata = item.metadata || {};
        item.metadata[TRANSITION_KEY] = createTransition(targetVisible);
      } else {
        item.visible = targetVisible;
        if (item.metadata?.[TRANSITION_KEY]) delete item.metadata[TRANSITION_KEY];
      }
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
        // A cena ainda está sincronizando.
      }
      return;
    }

    for (const itemId of [...activeFades.keys()]) {
      await removeLocalFade(itemId);
    }
    for (const timer of startTimers.values()) clearTimeout(timer);
    for (const timer of finalizers.values()) clearTimeout(timer);
    startTimers.clear();
    finalizers.clear();
  });
}

OBR.onReady(() => {
  void boot().catch((error) => {
    console.error("[Cortina Cinematográfica]", error);
  });
});
