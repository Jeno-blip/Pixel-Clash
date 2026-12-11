import test from "node:test";
import assert from "node:assert/strict";
import { calculateCameraFrame, getOffscreenIndicator, getZoomForFormat, worldToMinimap } from "../../shared/camera.js";
import { createMatch } from "../../shared/combat.js";

test("1v1 multiplayer fighters spawn inside the initial camera frame with platforms", () => {
  const match = createMatch({
    players: [
      { seat: 0, name: "One", team: "red" },
      { seat: 1, name: "Two", team: "blue" },
    ],
    format: 1,
  });
  const frame = calculateCameraFrame(match, 0, { width: 960, height: 540 });

  assert.ok(frame.worldView.x <= match.fighters[0].x);
  assert.ok(frame.worldView.x + frame.worldView.width >= match.fighters[1].x + match.fighters[1].width);
  assert.ok(match.fighters.every((fighter) => fighter.x >= 0 && fighter.x + fighter.width <= match.world.width));
  assert.equal(match.platforms.length, 7);
  assert.ok(match.platforms.every((platform) =>
    platform.x >= 0 && platform.x + platform.width <= match.world.width && platform.y < match.world.ground));
});

test("camera zoom presets cover 1v1 through 6v6 and preferences adjust field of view", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(getZoomForFormat), [1, 0.85, 0.75, 0.7, 0.65, 0.6]);
  const match = createMatch({
    players: [
      { seat: 0, team: "red" },
      { seat: 1, team: "blue" },
    ],
    format: 3,
  });
  const normal = calculateCameraFrame(match, 0, { width: 960, height: 540 });
  const wide = calculateCameraFrame(match, 0, { width: 960, height: 540 }, { zoom: "wide" });
  const near = calculateCameraFrame(match, 0, { width: 960, height: 540 }, { zoom: "near" });
  assert.ok(wide.zoom < normal.zoom);
  assert.ok(near.zoom > normal.zoom);
});

test("camera follows the local seat in large teams and clamps to world bounds", () => {
  for (const format of [5, 6]) {
    const players = Array.from({ length: format * 2 }, (_, seat) => ({
      seat,
      team: seat < format ? "red" : "blue",
    }));
    const match = createMatch({ players, format });
    const frame = calculateCameraFrame(match, format * 2 - 1, { width: 960, height: 540 }, { mode: "follow" });
    const local = match.fighters[match.fighters.length - 1];
    assert.ok(frame.focusSeats.includes(local.seat));
    assert.ok(frame.x >= 960 / frame.zoom / 2);
    assert.ok(frame.x <= match.world.width - 960 / frame.zoom / 2);
  }
});

test("1v1 camera zoom adapts to fighter separation and keeps both inside view", () => {
  const match = createMatch({
    players: [
      { seat: 0, team: "red" },
      { seat: 1, team: "blue" },
    ],
    format: 1,
  });
  const closeFrame = calculateCameraFrame(match, 0, { width: 960, height: 540 });
  match.fighters[0].x = 0;
  match.fighters[1].x = match.world.width - match.fighters[1].width;
  const farFrame = calculateCameraFrame(match, 0, { width: 960, height: 540 });
  assert.ok(farFrame.zoom < closeFrame.zoom);
  assert.ok(farFrame.worldView.x <= match.fighters[0].x);
  assert.ok(farFrame.worldView.x + farFrame.worldView.width >= match.fighters[1].x + match.fighters[1].width);
});

test("camera zoom and vertical focus keep jumping fighters in frame", () => {
  const match = createMatch({
    players: [
      { seat: 0, team: "red" },
      { seat: 1, team: "blue" },
    ],
    format: 1,
  });
  match.fighters[0].y = 190;
  match.fighters[1].y = 700;
  const frame = calculateCameraFrame(match, 0, { width: 960, height: 540 });

  assert.ok(frame.zoom < 1, "vertical separation should reduce zoom as needed");
  for (const fighter of match.fighters) {
    assert.ok(frame.worldView.x <= fighter.x);
    assert.ok(frame.worldView.x + frame.worldView.width >= fighter.x + fighter.width);
    assert.ok(frame.worldView.y <= fighter.y);
    assert.ok(frame.worldView.y + frame.worldView.height >= fighter.y + fighter.height);
  }
});

test("off-screen indicators point toward players beyond the viewport", () => {
  const viewport = { width: 960, height: 540 };
  const view = { x: 200, y: 100, width: 960, height: 540 };
  const right = getOffscreenIndicator({ x: 1_300, y: 370 }, view, viewport);
  const left = getOffscreenIndicator({ x: 100, y: 370 }, view, viewport);
  assert.ok(right.x > 900);
  assert.ok(Math.abs(right.angle) < 0.01);
  assert.ok(left.x < 60);
  assert.ok(Math.abs(Math.abs(left.angle) - Math.PI) < 0.01);
  assert.equal(getOffscreenIndicator({ x: 600, y: 300 }, view, viewport), null);
});

test("world coordinates map to exact minimap edges and center", () => {
  const world = { width: 4_800, height: 2_400 };
  const rect = { x: 10, y: 20, width: 200, height: 100 };
  assert.deepEqual(worldToMinimap({ x: 0, y: 0 }, world, rect), { x: 10, y: 20 });
  assert.deepEqual(worldToMinimap({ x: 2_400, y: 1_200 }, world, rect), { x: 110, y: 70 });
  assert.deepEqual(worldToMinimap({ x: 4_800, y: 2_400 }, world, rect), { x: 210, y: 120 });
});
