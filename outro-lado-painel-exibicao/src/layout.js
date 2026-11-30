export const DEFAULT_LAYOUT = Object.freeze({ x: 0, y: 0, zoom: 100 });

function clamp(value, fallback, min, max) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, numeric));
}

export function normalizeLayout(settings) {
  const source = settings && typeof settings === "object" ? settings : {};
  return {
    x: clamp(source.x, DEFAULT_LAYOUT.x, -50, 50),
    y: clamp(source.y, DEFAULT_LAYOUT.y, -50, 50),
    zoom: clamp(source.zoom, DEFAULT_LAYOUT.zoom, 50, 200)
  };
}

export function applyLayout(frame, settings) {
  if (!frame?.style) return;
  const normalized = normalizeLayout(settings);
  frame.style.setProperty("--ol-x", `${normalized.x}%`);
  frame.style.setProperty("--ol-y", `${normalized.y}%`);
  frame.style.setProperty("--ol-zoom", String(normalized.zoom / 100));
}
