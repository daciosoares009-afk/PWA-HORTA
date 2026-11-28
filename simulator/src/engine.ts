import { randomUUID } from 'node:crypto';
import { IrrigationController } from '../../shared/src/controller';
import { calibrate, estimateVolume } from '../../shared/src/science';
import type { Configuration, Telemetry } from '../../shared/src/contracts';

export type SimulatedWater = {
  eventId: string;
  volumeMl: number;
  runtimeSeconds: number;
  flowMlPerSecond: number;
  occurredAt: string;
  reason: 'automatic' | 'manual';
  calibration: boolean;
};

export class SimulatorEngine {
  controller = new IrrigationController();
  a = 49;
  b = 49;
  failedSensor = false;
  waterEvents: SimulatedWater[] = [];
  flowMlPerSecond = 8;
  calibrationA = { dry: 3200, wet: 1200 };
  calibrationB = { dry: 3200, wet: 1200 };
  private pendingInfiltration = 0;
  private pulseRuntime = 0;
  private pulseReason: 'automatic' | 'manual' = 'automatic';
  private calibrationPulse = false;
  private previousPump = false;
  private randomState = 8327;
  private samplesA: number[] = [];
  private samplesB: number[] = [];
  configure(config: Configuration) {
    this.controller.configure(config);
  }
  private noise() {
    this.randomState = (Math.imul(this.randomState, 1664525) + 1013904223) | 0;
    return ((this.randomState >>> 0) / 4294967296 - 0.5) * 0.8;
  }
  manual(now: number, seconds: number, calibration = false) {
    const accepted = this.controller.requestManual(now, seconds, this.failedSensor ? null : this.a);
    if (accepted) {
      this.pulseReason = 'manual';
      this.calibrationPulse = calibration;
    }
    return accepted;
  }
  manualB(volumeMl: number) {
    this.b = Math.min(90, this.b + volumeMl / 15);
  }
  tick(now: number): Telemetry {
    // One simulated second per tick; demo history uses the same local controller.
    this.a = Math.max(3, this.a - 0.0012);
    this.b = Math.max(3, this.b - 0.0012);
    if (this.pendingInfiltration > 0) {
      const infiltrated = Math.min(this.pendingInfiltration, 0.28);
      this.a = Math.min(95, this.a + infiltrated);
      this.pendingInfiltration -= infiltrated;
    }
    const rawA = this.failedSensor ? null : Math.round(3200 - (this.a + this.noise()) * 20);
    const rawB = Math.round(3200 - (this.b + this.noise()) * 20);
    if (rawA !== null) {
      this.samplesA.push(rawA);
      this.samplesA = this.samplesA.slice(-5);
    }
    this.samplesB.push(rawB);
    this.samplesB = this.samplesB.slice(-5);
    const median = (values: number[]) =>
      [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
    const moistureA =
      rawA === null
        ? null
        : calibrate(median(this.samplesA), this.calibrationA.dry, this.calibrationA.wet);
    const moistureB = calibrate(
      median(this.samplesB),
      this.calibrationB.dry,
      this.calibrationB.wet,
    );
    const before = this.controller.runtimeSeconds;
    this.controller.tick(now, moistureA);
    const used = this.controller.runtimeSeconds - before;
    if (used > 0) {
      this.pulseRuntime += used;
      if (!this.calibrationPulse) this.pendingInfiltration += used * 2.6;
    }
    if (
      (this.previousPump || this.pulseRuntime > 0) &&
      !this.controller.pumpOn &&
      this.pulseRuntime > 0
    ) {
      this.waterEvents.push({
        eventId: randomUUID(),
        volumeMl: estimateVolume(this.flowMlPerSecond, this.pulseRuntime),
        runtimeSeconds: this.pulseRuntime,
        flowMlPerSecond: this.flowMlPerSecond,
        occurredAt: new Date(now).toISOString(),
        reason: this.pulseReason,
        calibration: this.calibrationPulse,
      });
      this.pulseRuntime = 0;
      this.pulseReason = 'automatic';
      this.calibrationPulse = false;
    }
    this.previousPump = this.controller.pumpOn;
    return {
      readingId: randomUUID(),
      measuredAt: new Date(now).toISOString(),
      a: { raw: rawA, moisture: moistureA },
      b: { raw: rawB, moisture: moistureB },
      pumpOn: this.controller.pumpOn,
      state: this.controller.state,
      runtimeSeconds: this.controller.runtimeSeconds,
      fault: this.controller.fault,
      firmwareVersion: 'simulator-0.1.0',
    };
  }
}
