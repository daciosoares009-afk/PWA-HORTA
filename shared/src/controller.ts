import { configurationSchema, defaultConfiguration, type Configuration } from './contracts';

// Reference model for the simulator. Real firmware implementation belongs to phase 2.
export class IrrigationController {
  config: Configuration = { ...defaultConfiguration };
  state: 'IDLE' | 'WATERING' | 'SOAKING' | 'COOLDOWN' | 'ERROR' = 'IDLE';
  fault: 'SENSOR_INVALID' | 'RUNTIME_LIMIT' | 'ATTEMPT_LIMIT' | null = null;
  runtimeSeconds = 0;
  attempts = 0;
  private changedAt = 0;
  private lastTick: number | null = null;
  private duration = 0;
  private demanded = false;
  private manual = false;

  get pumpOn() {
    return this.state === 'WATERING';
  }
  configure(config: Configuration) {
    this.config = configurationSchema.parse(config);
    if (!config.automatic) this.stop(this.lastTick ?? 0);
  }
  stop(now: number) {
    this.state = this.fault ? 'ERROR' : 'COOLDOWN';
    this.changedAt = now;
    this.demanded = false;
    this.manual = false;
  }
  recover(now: number, moisture: number | null) {
    // Runtime budgets cannot be reset remotely: restart/inspection is required.
    if (moisture === null || this.fault === 'RUNTIME_LIMIT') return false;
    this.fault = null;
    this.attempts = 0;
    this.stop(now);
    return true;
  }
  requestManual(now: number, seconds: number, moisture: number | null): boolean {
    if (
      !Number.isInteger(seconds) ||
      seconds < 1 ||
      seconds > this.config.pulseSeconds ||
      this.state !== 'IDLE' ||
      this.attempts >= this.config.maxAttempts ||
      moisture === null ||
      !Number.isFinite(moisture) ||
      this.runtimeSeconds + seconds > this.config.maxRuntimeSeconds ||
      this.fault
    )
      return false;
    this.manual = true;
    this.duration = seconds;
    this.state = 'WATERING';
    this.changedAt = now;
    this.lastTick = now;
    this.attempts++;
    return true;
  }
  tick(now: number, moisture: number | null) {
    const elapsed = this.lastTick === null ? 0 : Math.max(0, (now - this.lastTick) / 1000);
    this.lastTick = now;
    if (this.pumpOn)
      this.runtimeSeconds += Math.min(
        elapsed,
        Math.max(0, this.duration - (now - this.changedAt) / 1000 + elapsed),
      );
    if (moisture === null || !Number.isFinite(moisture) || moisture < 0 || moisture > 100) {
      this.state = 'ERROR';
      this.fault = 'SENSOR_INVALID';
      return;
    }
    if (this.pumpOn && this.runtimeSeconds >= this.config.maxRuntimeSeconds) {
      this.state = 'ERROR';
      this.fault = 'RUNTIME_LIMIT';
      return;
    }
    if (this.state === 'ERROR') return;
    if (this.pumpOn && now - this.changedAt >= this.duration * 1000) {
      this.state = 'SOAKING';
      this.changedAt = now;
      this.manual = false;
      return;
    }
    if (this.state === 'SOAKING' && now - this.changedAt >= this.config.soakSeconds * 1000) {
      this.state = 'COOLDOWN';
      this.changedAt = now;
    }
    if (this.state === 'COOLDOWN' && now - this.changedAt >= this.config.cooldownSeconds * 1000)
      this.state = 'IDLE';
    if (moisture >= this.config.target) {
      this.demanded = false;
      this.attempts = 0;
    }
    if (moisture < this.config.minimum) this.demanded = true;
    if (this.state === 'IDLE' && this.config.automatic && this.demanded && !this.manual) {
      if (this.runtimeSeconds + this.config.pulseSeconds > this.config.maxRuntimeSeconds) {
        this.fault = 'RUNTIME_LIMIT';
        this.state = 'ERROR';
        return;
      }
      if (this.attempts >= this.config.maxAttempts) {
        this.fault = 'ATTEMPT_LIMIT';
        this.state = 'ERROR';
        return;
      }
      this.duration = this.config.pulseSeconds;
      this.changedAt = now;
      this.state = 'WATERING';
      this.attempts++;
    }
  }
}
