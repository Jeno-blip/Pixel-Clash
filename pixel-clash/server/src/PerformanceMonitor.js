import { performance } from "node:perf_hooks";

const HISTORY_LIMIT = 120;
const SNAPSHOT_SIZE_SAMPLE_INTERVAL = 10;

function average(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function percentile(values, percentileValue) {
  if (!values.length) return 0;
  const sorted = [...values].sort((first, second) => first - second);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * percentileValue) - 1)];
}

function pushBounded(values, value) {
  values.push(value);
  if (values.length > HISTORY_LIMIT) values.shift();
}

export class PerformanceMonitor {
  constructor({ now = () => performance.now(), cpuUsage = process.cpuUsage, memoryUsage = process.memoryUsage } = {}) {
    this.now = now;
    this.cpuUsage = cpuUsage;
    this.memoryUsage = memoryUsage;
    this.tickDurations = [];
    this.rttSamples = [];
    this.snapshotSizes = [];
    this.snapshotEmissions = 0;
    this.disconnectTimes = [];
    this.snapshotCount = 0;
    this.snapshotRate = 0;
    this.eventCount = 0;
    this.eventRate = 0;
    this.disconnects = 0;
    this.reconnectionAttempts = 0;
    this.successfulReconnections = 0;
    this.bucketStartedAt = this.now();
    this.lastTickMs = 0;
    this.lastCpuSampleAt = this.bucketStartedAt;
    this.lastCpuUsage = this.cpuUsage();
    this.cpuPercent = 0;
  }

  recordTick(durationMs) {
    if (Number.isFinite(durationMs) && durationMs >= 0) {
      this.lastTickMs = durationMs;
      pushBounded(this.tickDurations, durationMs);
    }
    this.advanceRateBucket();
  }

  recordSocketEvent() {
    this.advanceRateBucket();
    this.eventCount += 1;
  }

  recordSnapshot(payload, recipients = 1) {
    const recipientCount = Number.isInteger(recipients) && recipients > 0 ? recipients : 1;
    this.advanceRateBucket();
    this.snapshotCount += recipientCount;
    this.snapshotEmissions += 1;
    if (this.snapshotEmissions % SNAPSHOT_SIZE_SAMPLE_INTERVAL !== 0) return;
    const size = Buffer.byteLength(JSON.stringify(payload), "utf8");
    pushBounded(this.snapshotSizes, size);
  }

  recordRtt(rttMs) {
    if (Number.isFinite(rttMs) && rttMs >= 0 && rttMs <= 60_000) {
      pushBounded(this.rttSamples, rttMs);
    }
  }

  recordDisconnect() {
    this.disconnects += 1;
    this.disconnectTimes.push(this.now());
    this.pruneDisconnectTimes();
  }

  recordReconnectionAttempts(count) {
    if (Number.isInteger(count) && count > 0) {
      this.reconnectionAttempts += Math.min(count, 20);
    }
  }

  recordSuccessfulReconnection() {
    this.successfulReconnections += 1;
  }

  advanceRateBucket() {
    const now = this.now();
    this.sampleCpuUsage(now);
    const elapsedMs = now - this.bucketStartedAt;
    if (elapsedMs < 1_000) return;
    const elapsedSeconds = elapsedMs / 1_000;
    this.eventRate = this.eventCount / elapsedSeconds;
    this.snapshotRate = this.snapshotCount / elapsedSeconds;
    this.eventCount = 0;
    this.snapshotCount = 0;
    this.bucketStartedAt = now;
  }

  sampleCpuUsage(now) {
    const elapsedMs = now - this.lastCpuSampleAt;
    if (elapsedMs < 1_000) return;
    const currentCpuUsage = this.cpuUsage();
    const cpuDelta = this.cpuUsage(this.lastCpuUsage);
    this.cpuPercent = ((cpuDelta.user + cpuDelta.system) / (elapsedMs * 1_000)) * 100;
    this.lastCpuUsage = currentCpuUsage;
    this.lastCpuSampleAt = now;
  }

  getSnapshot({ connectedPlayers = 0, activeRooms = 0 } = {}) {
    this.advanceRateBucket();
    this.pruneDisconnectTimes();
    const memory = this.memoryUsage();
    return {
      tickLastMs: this.lastTickMs,
      tickAverageMs: average(this.tickDurations),
      tickP95Ms: percentile(this.tickDurations, 0.95),
      cpuPercent: this.cpuPercent,
      memoryBytes: memory.rss,
      connectedPlayers,
      activeRooms,
      socketEventsPerSecond: this.eventRate,
      snapshotsPerSecond: this.snapshotRate,
      snapshotAverageBytes: average(this.snapshotSizes),
      snapshotMaxBytes: this.snapshotSizes.length ? Math.max(...this.snapshotSizes) : 0,
      averageRttMs: average(this.rttSamples),
      p95RttMs: percentile(this.rttSamples, 0.95),
      disconnects: this.disconnects,
      disconnectsPerMinute: this.disconnectTimes.length,
      reconnectionAttempts: this.reconnectionAttempts,
      successfulReconnections: this.successfulReconnections,
    };
  }

  pruneDisconnectTimes() {
    const cutoff = this.now() - 60_000;
    while (this.disconnectTimes.length && this.disconnectTimes[0] < cutoff) this.disconnectTimes.shift();
  }
}
