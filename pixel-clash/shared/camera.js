const FORMAT_ZOOM = { 1: 1, 2: 0.85, 3: 0.75, 4: 0.70, 5: 0.65, 6: 0.60 };
const ZOOM_PREFERENCE = { near: 1.12, normal: 1, wide: 0.84 };

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function distanceBetween(first, second) {
  return Math.hypot(
    first.x + first.width / 2 - second.x - second.width / 2,
    first.y + first.height / 2 - second.y - second.height / 2,
  );
}

function selectFocusPlayers(fighters, local, format, mode) {
  if (format === 1) return fighters;
  if (mode === "follow") return [local];

  const enemies = fighters
    .filter((fighter) => fighter.team !== local.team)
    .sort((first, second) => distanceBetween(first, local) - distanceBetween(second, local));
  const teammates = fighters
    .filter((fighter) => fighter !== local && fighter.team === local.team)
    .sort((first, second) => distanceBetween(first, local) - distanceBetween(second, local));
  if (mode === "wide") return [local, ...enemies.slice(0, 2), ...teammates.slice(0, 1)];
  return [local, ...enemies.slice(0, format >= 4 ? 1 : 2), ...teammates.slice(0, 1)];
}

export function calculateCameraFrame(match, localSeat, viewport, preferences = {}) {
  const fighters = (match?.fighters ?? []).filter((fighter) => fighter.health > 0);
  if (!fighters.length) return null;

  const local = fighters.find((fighter) => fighter.seat === localSeat) ?? fighters[0];
  const world = match.world ?? { width: viewport.width, height: viewport.height, ground: viewport.height };
  const format = clamp(Number(match.format) || 1, 1, 6);
  const mode = ["follow", "combat", "wide"].includes(preferences.mode) ? preferences.mode : "combat";
  const zoomPreference = ZOOM_PREFERENCE[preferences.zoom] ?? ZOOM_PREFERENCE.normal;
  const focus = selectFocusPlayers(fighters, local, format, mode);
  const left = Math.min(...focus.map((fighter) => fighter.x));
  const right = Math.max(...focus.map((fighter) => fighter.x + fighter.width));
  const top = Math.min(...focus.map((fighter) => fighter.y));
  const bottom = Math.max(...focus.map((fighter) => fighter.y + fighter.height));
  const centerX = focus.reduce((sum, fighter) => sum + fighter.x + fighter.width / 2, 0) / focus.length;
  const centerY = focus.reduce((sum, fighter) => sum + fighter.y + fighter.height / 2, 0) / focus.length;
  const margin = 96;
  const fitWidth = right - left + margin * 2;
  const fitHeight = bottom - top + margin * 2;
  const fitZoom = Math.min(
    viewport.width / Math.max(viewport.width, fitWidth),
    viewport.height / Math.max(viewport.height, fitHeight),
  );
  const formatZoom = FORMAT_ZOOM[format] ?? FORMAT_ZOOM[6];
  const modeZoom = mode === "wide" ? 0.9 : 1;
  const zoom = clamp(Math.min(formatZoom * zoomPreference * modeZoom, fitZoom), 0.52, 1.12);

  const visibleWidth = viewport.width / zoom;
  const visibleHeight = viewport.height / zoom;
  const targetX = format === 1 || mode !== "follow" ? centerX : local.x + local.width / 2;
  const x = world.width <= visibleWidth
    ? world.width / 2
    : clamp(targetX, visibleWidth / 2, world.width - visibleWidth / 2);
  const targetY = centerY + visibleHeight * 0.08;
  const y = world.height <= visibleHeight
    ? world.height / 2
    : clamp(targetY, visibleHeight / 2, world.height - visibleHeight / 2);

  return {
    x,
    y,
    zoom,
    worldView: {
      x: x - visibleWidth / 2,
      y: y - visibleHeight / 2,
      width: visibleWidth,
      height: visibleHeight,
    },
    focusSeats: focus.map((fighter) => fighter.seat),
  };
}

export function getOffscreenIndicator(point, worldView, viewport, margin = 26) {
  const screenX = (point.x - worldView.x) * viewport.width / worldView.width;
  const screenY = (point.y - worldView.y) * viewport.height / worldView.height;
  if (screenX >= margin && screenX <= viewport.width - margin &&
      screenY >= margin && screenY <= viewport.height - margin) return null;

  const dx = screenX - viewport.width / 2;
  const dy = screenY - viewport.height / 2;
  const scaleX = Math.abs(dx) > 0 ? (viewport.width / 2 - margin) / Math.abs(dx) : Infinity;
  const scaleY = Math.abs(dy) > 0 ? (viewport.height / 2 - margin) / Math.abs(dy) : Infinity;
  const scale = Math.min(scaleX, scaleY);
  return {
    x: viewport.width / 2 + dx * scale,
    y: viewport.height / 2 + dy * scale,
    angle: Math.atan2(dy, dx),
    distance: Math.hypot(point.x - (worldView.x + worldView.width / 2), point.y - (worldView.y + worldView.height / 2)),
  };
}

export function worldToMinimap(point, world, rect) {
  return {
    x: rect.x + point.x / world.width * rect.width,
    y: rect.y + point.y / world.height * rect.height,
  };
}

export function getZoomForFormat(format) {
  return FORMAT_ZOOM[clamp(Number(format) || 1, 1, 6)] ?? FORMAT_ZOOM[6];
}
