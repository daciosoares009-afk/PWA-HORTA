#pragma once

// Verify the actual board, relay voltage, current and active level BEFORE connecting the relay.
// Keep relay/pump disconnected with HARDWARE_VERIFIED=0. This is deliberately the default.
#ifndef SENSOR_A_PIN
#define SENSOR_A_PIN 34
#endif
#ifndef SENSOR_B_PIN
#define SENSOR_B_PIN 35
#endif
#ifndef RELAY_PIN
#define RELAY_PIN 26
#endif
#ifndef RELAY_ACTIVE_LOW
#define RELAY_ACTIVE_LOW 1
#endif
#ifndef HARDWARE_VERIFIED
#define HARDWARE_VERIFIED 0
#endif
constexpr bool adc1Pin(int p) {
  return p == 32 || p == 33 || p == 34 || p == 35 || p == 36 || p == 39;
}
constexpr bool relayPin(int p) {
  return p == 16 || p == 17 || p == 18 || p == 19 || p == 21 || p == 22 || p == 23 || p == 25 ||
         p == 26 || p == 27 || p == 32 || p == 33;
}
static_assert(adc1Pin(SENSOR_A_PIN) && adc1Pin(SENSOR_B_PIN),
              "Sensors require exposed ADC1 pins on classic ESP32.");
static_assert(SENSOR_A_PIN != SENSOR_B_PIN && RELAY_PIN != SENSOR_A_PIN &&
                  RELAY_PIN != SENSOR_B_PIN && relayPin(RELAY_PIN),
              "Invalid/conflicting relay pin.");
