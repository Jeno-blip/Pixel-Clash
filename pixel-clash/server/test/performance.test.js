import test from "node:test";
import assert from "node:assert/strict";
import { PerformanceMonitor } from "../src/PerformanceMonitor.js";

function createMonitor() {
  let now = 0;
  let cpu = { user: 0, system: 0 };
  const monitor = new PerformanceMonitor({
    now: () => now,
    cpuUsage(previous) {
      if (!previous) return { ...cpu };
      return { user: cpu.user - previous.user, system: cpu.system - previous.system };
    },
    memoryUsage: () => ({ rss: 12_345 }),
  });
  return {
    monitor,
    setNow(value) { now = value; },
    setCpu(value) { cpu = value; },
  };
}

test("performance monitor calculates bounded tick, RTT, resource, and rate metrics", () => {
  const { monitor, setNow, setCpu } = createMonitor();
  for (let value = 1; value <= 20; value += 1) monitor.recordTick(value);
  for (let value = 0; value < 10; value += 1) {
    monitor.recordSocketEvent();
    monitor.recordSnapshot({ value: "payload" }, 2);
  }
  monitor.recordRtt(20);
  monitor.recordRtt(40);
  monitor.recordRtt(-1);
  monitor.recordRtt(60_001);
  setCpu({ user: 200_000, system: 50_000 });
  setNow(1_000);

  const stats = monitor.getSnapshot({ connectedPlayers: 5, activeRooms: 1 });
  assert.equal(stats.tickLastMs, 20);
  assert.equal(stats.tickAverageMs, 10.5);
  assert.equal(stats.tickP95Ms, 19);
  assert.equal(stats.cpuPercent, 25);
  assert.equal(stats.memoryBytes, 12_345);
  assert.equal(stats.connectedPlayers, 5);
  assert.equal(stats.activeRooms, 1);
  assert.equal(stats.socketEventsPerSecond, 10);
  assert.equal(stats.snapshotsPerSecond, 20);
  assert.equal(stats.snapshotAverageBytes, Buffer.byteLength(JSON.stringify({ value: "payload" })));
  assert.equal(stats.averageRttMs, 30);
  assert.equal(stats.p95RttMs, 40);
});

test("snapshot payload sizing is sampled and largest measured payload is retained", () => {
  const { monitor } = createMonitor();
  for (let value = 0; value < 20; value += 1) {
    monitor.recordSnapshot({ payload: "x".repeat(value) });
  }
  const stats = monitor.getSnapshot();
  assert.equal(stats.snapshotAverageBytes, (
    Buffer.byteLength(JSON.stringify({ payload: "x".repeat(9) })) +
    Buffer.byteLength(JSON.stringify({ payload: "x".repeat(19) }))
  ) / 2);
  assert.equal(stats.snapshotMaxBytes, Buffer.byteLength(JSON.stringify({ payload: "x".repeat(19) })));
});

test("reconnect counters reject invalid client values and retain disconnection totals", () => {
  const { monitor } = createMonitor();
  monitor.recordDisconnect();
  monitor.recordReconnectionAttempts(4);
  monitor.recordReconnectionAttempts(100);
  monitor.recordReconnectionAttempts("3");
  monitor.recordSuccessfulReconnection();

  const stats = monitor.getSnapshot();
  assert.equal(stats.disconnects, 1);
  assert.equal(stats.reconnectionAttempts, 24);
  assert.equal(stats.successfulReconnections, 1);
});
