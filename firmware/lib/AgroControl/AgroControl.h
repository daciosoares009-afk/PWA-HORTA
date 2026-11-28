#pragma once
#include <math.h>
#include <stdint.h>
#include <stdlib.h>

namespace agro {
enum class State { IDLE, WATERING, SOAKING, COOLDOWN, ERROR };
enum class Fault {
  NONE,
  SENSOR_INVALID,
  RUNTIME_LIMIT,
  ATTEMPT_LIMIT,
  NOT_CALIBRATED,
  QUEUE_FULL,
  HARDWARE_LOCKED
};
struct Config {
  bool automatic = false;
  float minimum = 35, target = 55;
  uint32_t pulseMs = 3000, soakMs = 30000, cooldownMs = 30000, maxRuntimeMs = 30000;
  uint8_t maxAttempts = 3;
  bool valid() const {
    return isfinite(minimum) && isfinite(target) && minimum >= 5 && minimum <= 85 &&
           target >= minimum + 5 && target <= 95 && pulseMs >= 1000 && pulseMs <= 10000 &&
           soakMs >= 10000 && soakMs <= 600000 && cooldownMs >= 10000 && cooldownMs <= 3600000 &&
           maxRuntimeMs >= 10000 && maxRuntimeMs <= 120000 && maxRuntimeMs >= pulseMs &&
           maxAttempts >= 1 && maxAttempts <= 5;
  }
};
struct Calibration {
  int dry = 0, wet = 0;
  bool valid() const {
    return dry > 0 && dry < 4095 && wet > 0 && wet < 4095 && abs(dry - wet) >= 100;
  }
  float index(int raw) const {
    if (!valid() || raw <= 0 || raw >= 4095) return NAN;
    const float v = float(raw - dry) / float(wet - dry) * 100;
    return fmaxf(0, fminf(100, v));
  }
};
class Controller {
 public:
  Config config;
  State state = State::IDLE;
  Fault fault = Fault::NONE;
  uint32_t budgetMs = 0, runtimeMs = 0;
  uint8_t attempts = 0;
  bool pump() const { return state == State::WATERING; }
  uint32_t currentDuration(uint32_t now) const { return pump() ? now - changedAt : 0; }
  bool configure(const Config& next, uint32_t now) {
    if (!next.valid() || pump()) return false;
    config = next;
    if (!config.automatic) stop(now);
    return true;
  }
  void stop(uint32_t now) {
    state = fault == Fault::NONE ? State::COOLDOWN : State::ERROR;
    changedAt = now;
    demand = false;
  }
  void fail(Fault f) {
    fault = f;
    state = State::ERROR;
  }
  bool recover(uint32_t now, float moisture) {
    if (!isfinite(moisture) || moisture < 0 || moisture > 100 || fault == Fault::RUNTIME_LIMIT ||
        fault == Fault::HARDWARE_LOCKED || fault == Fault::QUEUE_FULL)
      return false;
    fault = Fault::NONE;
    attempts = 0;
    stop(now);
    return true;
  }
  bool manual(uint32_t now, uint32_t duration, float moisture) {
    if (state != State::IDLE || !isfinite(moisture) || moisture < 0 || moisture > 100 ||
        duration < 1000 || duration > config.pulseMs || fault != Fault::NONE ||
        attempts >= config.maxAttempts || budgetMs + duration > config.maxRuntimeMs)
      return false;
    start(now, duration);
    return true;
  }
  void tick(uint32_t now, float moisture) {
    if (!isfinite(moisture)) {
      fail(Fault::SENSOR_INVALID);
      return;
    }
    if (state == State::ERROR) return;
    if (pump()) {
      if (now - changedAt >= durationMs) {
        runtimeMs += now - changedAt;
        state = State::SOAKING;
        changedAt = now;
      }
      return;
    }
    if (state == State::SOAKING && now - changedAt >= config.soakMs) {
      state = State::COOLDOWN;
      changedAt = now;
    }
    if (state == State::COOLDOWN && now - changedAt >= config.cooldownMs) state = State::IDLE;
    if (moisture >= config.target) {
      demand = false;
      attempts = 0;
    }
    if (moisture < config.minimum) demand = true;
    if (state == State::IDLE && config.automatic && demand) {
      if (budgetMs + config.pulseMs > config.maxRuntimeMs) {
        fail(Fault::RUNTIME_LIMIT);
        return;
      }
      if (attempts >= config.maxAttempts) {
        fail(Fault::ATTEMPT_LIMIT);
        return;
      }
      start(now, config.pulseMs);
    }
  }

 private:
  uint32_t changedAt = 0, durationMs = 0;
  bool demand = false;
  void start(uint32_t now, uint32_t duration) {
    budgetMs += duration;
    attempts++;
    durationMs = duration;
    changedAt = now;
    state = State::WATERING;
  }
};
inline const char* stateName(State s) {
  static const char* names[] = {"IDLE", "WATERING", "SOAKING", "COOLDOWN", "ERROR"};
  return names[int(s)];
}
inline const char* faultName(Fault f) {
  static const char* names[] = {
      "",           "SENSOR_INVALID", "RUNTIME_LIMIT", "ATTEMPT_LIMIT", "NOT_CALIBRATED",
      "QUEUE_FULL", "HARDWARE_LOCKED"};
  return names[int(f)];
}
}  // namespace agro
