#include <AgroControl.h>
#include <Arduino.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <esp_system.h>
#include <esp_task_wdt.h>
#include <time.h>

#include <algorithm>

#include "hardware.h"
#if __has_include("secrets.h")
#include "secrets.h"
#else
#include "secrets.example.h"
#endif

using namespace agro;
Controller control;
Calibration calibrationA, calibrationB;
Preferences prefs;
float flow = NAN, moistureA = NAN, moistureB = NAN;
int rawA = 0, rawB = 0, valuesA[5]{}, valuesB[5]{};
uint8_t sampleCount = 0, samplePosition = 0;
struct Message {
  char json[2048];
};
struct Ack {
  char id[37];
  char message[160];
  bool accepted;
};
struct Event {
  char id[37];
  time_t at;
  float seconds;
  float flow;
  bool calibration;
  bool manual;
};
QueueHandle_t readingsQueue, commandsQueue, ackQueue, eventsQueue, eventAckQueue;
Event durableEvents[32]{};
uint8_t durableCount = 0;
char seenCommands[32][37]{};
uint8_t seenPosition = 0;
bool manualPulse = false, calibrationPulse = false, previousPump = false;
uint32_t pumpStartedAt = 0;
bool clockValid() { return time(nullptr) > 1767225600; }
String iso(time_t value) {
  char result[25];
  tm utc{};
  gmtime_r(&value, &utc);
  strftime(result, sizeof(result), "%Y-%m-%dT%H:%M:%S.000Z", &utc);
  return String(result);
}
void uuid(char* result) {
  uint8_t bytes[16];
  esp_fill_random(bytes, sizeof(bytes));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  snprintf(result, 37, "%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%02x%02x",
           bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7], bytes[8],
           bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]);
}
void output(bool on) {
  if (!HARDWARE_VERIFIED) return;  // Physically disconnect relay until commissioning.
  digitalWrite(RELAY_PIN, on ? (RELAY_ACTIVE_LOW ? LOW : HIGH) : (RELAY_ACTIVE_LOW ? HIGH : LOW));
}
bool saveConfig() {
  return prefs.putBytes("control", &control.config, sizeof(control.config)) ==
             sizeof(control.config) &&
         prefs.putBytes("calA", &calibrationA, sizeof(calibrationA)) == sizeof(calibrationA) &&
         prefs.putBytes("calB", &calibrationB, sizeof(calibrationB)) == sizeof(calibrationB) &&
         prefs.putFloat("flow", flow) == sizeof(float);
}
struct EventStore {
  uint8_t count;
  Event events[32];
};
bool persistEvents() {
  EventStore store{};
  store.count = durableCount;
  std::copy(durableEvents, durableEvents + 32, store.events);
  return prefs.putBytes("eventStore", &store, sizeof(store)) == sizeof(store);
}
void applyCommand(const Message& input, uint32_t now) {
  JsonDocument doc;
  if (deserializeJson(doc, input.json)) return;
  const char* id = doc["commandId"] | "";
  const char* type = doc["type"] | "";
  Ack ack{};
  strlcpy(ack.id, id, sizeof(ack.id));
  strlcpy(ack.message, "Recusado pelas proteções locais.", sizeof(ack.message));
  if (strlen(id) != 36 || !clockValid()) return;
  tm expires{};
  const char* expiry = doc["expiresAt"] | "";
  if (!strptime(expiry, "%Y-%m-%dT%H:%M:%S", &expires) || mktime(&expires) <= time(nullptr)) return;
  for (const auto& seen : seenCommands)
    if (!strcmp(seen, id)) return;
  // Durable anti-replay is written before any physical action; failure to persist refuses
  // execution.
  strlcpy(seenCommands[seenPosition], id, 37);
  seenPosition = (seenPosition + 1) % 32;
  if (prefs.putBytes("seen", seenCommands, sizeof(seenCommands)) != sizeof(seenCommands)) {
    control.fail(Fault::QUEUE_FULL);
    output(false);
    return;
  }
  const JsonObject payload = doc["payload"];
  if (!strcmp(type, "STOP")) {
    control.stop(now);
    output(false);
    ack.accepted = true;
  } else if (!strcmp(type, "RECOVER"))
    ack.accepted = control.recover(now, moistureA);
  else if (!strcmp(type, "MANUAL") && HARDWARE_VERIFIED) {
    ack.accepted = control.manual(now, (payload["seconds"] | 0) * 1000, moistureA);
    if (ack.accepted) {
      manualPulse = true;
      calibrationPulse = payload["calibration"] | false;
    }
  } else if (!strcmp(type, "CONFIG")) {
    Config next;
    next.automatic = payload["automatic"] | false;
    next.minimum = payload["minimum"] | 0.0f;
    next.target = payload["target"] | 0.0f;
    next.pulseMs = (payload["pulseSeconds"] | 0) * 1000;
    next.soakMs = (payload["soakSeconds"] | 0) * 1000;
    next.cooldownMs = (payload["cooldownSeconds"] | 0) * 1000;
    next.maxRuntimeMs = (payload["maxRuntimeSeconds"] | 0) * 1000;
    next.maxAttempts = payload["maxAttempts"] | 0;
    if (!next.automatic || (HARDWARE_VERIFIED && calibrationA.valid()))
      ack.accepted = control.configure(next, now);
    if (ack.accepted && !saveConfig()) {
      control.fail(Fault::QUEUE_FULL);
      ack.accepted = false;
    }
  } else if (!strcmp(type, "CALIBRATE_SENSOR") && !control.pump()) {
    Calibration next;
    next.dry = payload["dry"] | 0;
    next.wet = payload["wet"] | 0;
    if (next.valid()) {
      if (!strcmp(payload["garden"] | "", "A"))
        calibrationA = next;
      else if (!strcmp(payload["garden"] | "", "B"))
        calibrationB = next;
      else
        return;
      ack.accepted = saveConfig();
      if (!ack.accepted) control.fail(Fault::QUEUE_FULL);
    }
  } else if (!strcmp(type, "CALIBRATE_FLOW") && !control.pump()) {
    float next = payload["flowMlPerSecond"] | 0.0f;
    if (isfinite(next) && next > 0 && next <= 500) {
      flow = next;
      ack.accepted = saveConfig();
      if (!ack.accepted) control.fail(Fault::QUEUE_FULL);
    }
  }
  if (ack.accepted)
    strlcpy(ack.message,
            "Aceito pelo controle local. Consulte a telemetria para o estado da bomba.",
            sizeof(ack.message));
  if (xQueueSend(ackQueue, &ack, 0) != pdTRUE) {
    control.fail(Fault::QUEUE_FULL);
    output(false);
  }
}
int request(const String& route, const String* body, String& result) {
  if (WiFi.status() != WL_CONNECTED || !clockValid() || strlen(ROOT_CA) < 100 ||
      !String(API_BASE_URL).startsWith("https://") || strlen(DEVICE_TOKEN) < 32)
    return -1;
  WiFiClientSecure tls;
  tls.setCACert(ROOT_CA);
  tls.setHandshakeTimeout(5);
  HTTPClient http;
  http.setConnectTimeout(4000);
  http.setTimeout(4000);
  http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
  if (!http.begin(tls, String(API_BASE_URL) + route)) return -1;
  http.addHeader("Authorization", String("Bearer ") + DEVICE_TOKEN);
  http.addHeader("Content-Type", "application/json");
  const int status = body ? http.POST(*body) : http.GET();
  if (status >= 200 && status < 300 && http.getSize() <= 16384) result = http.getString();
  http.end();
  return status;
}
void networkTask(void*) {
  uint32_t wifiAt = 0, nextAttempt = 0;
  uint8_t failures = 0;
  char queued[37]{};
  for (;;) {
    const uint32_t now = millis();
    if (WiFi.status() != WL_CONNECTED && now - wifiAt >= 10000) {
      wifiAt = now;
      if (strlen(WIFI_SSID)) WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    }
    if (int32_t(now - nextAttempt) >= 0 && WiFi.status() == WL_CONNECTED && clockValid()) {
      bool success = true;
      String response;
      Ack ack;
      if (xQueuePeek(ackQueue, &ack, 0) == pdTRUE) {
        JsonDocument doc;
        doc["status"] = ack.accepted ? "accepted" : "rejected";
        doc["message"] = ack.message;
        String body;
        serializeJson(doc, body);
        int status = request(String("/commands/") + ack.id + "/ack", &body, response);
        if ((status >= 200 && status < 300) || status == 409) {
          xQueueReceive(ackQueue, &ack, 0);
          queued[0] = 0;
        } else
          success = false;
      }
      Event event;
      if (success && xQueuePeek(eventsQueue, &event, 0) == pdTRUE) {
        JsonDocument doc;
        doc["eventId"] = event.id;
        if (event.at > 0)
          doc["occurredAt"] = iso(event.at);
        else
          doc["occurredAt"] = nullptr;
        doc["runtimeSeconds"] = event.seconds;
        if (isfinite(event.flow))
          doc["flowMlPerSecond"] = event.flow;
        else
          doc["flowMlPerSecond"] = nullptr;
        doc["reason"] = event.manual ? "manual" : "automatic";
        doc["calibration"] = event.calibration;
        String body;
        serializeJson(doc, body);
        int status = request("/irrigations", &body, response);
        if (status >= 200 && status < 300) {
          xQueueReceive(eventsQueue, &event, 0);
          xQueueSend(eventAckQueue, event.id, 0);
        } else
          success = false;
      }
      Message reading;
      if (success && xQueuePeek(readingsQueue, &reading, 0) == pdTRUE) {
        String body = String("{\"readings\":[") + reading.json + "]}";
        int status = request("/telemetry", &body, response);
        if (status >= 200 && status < 300)
          xQueueReceive(readingsQueue, &reading, 0);
        else
          success = false;
      }
      const int commandsStatus = success ? request("/commands", nullptr, response) : -1;
      if (success && commandsStatus >= 200 && commandsStatus < 300) {
        JsonDocument commands;
        if (!deserializeJson(commands, response))
          for (JsonObject command : commands.as<JsonArray>()) {
            const char* id = command["commandId"] | "";
            if (!strcmp(id, queued)) continue;
            Message item{};
            if (measureJson(command) < sizeof(item.json)) {
              serializeJson(command, item.json, sizeof(item.json));
              if (xQueueSend(commandsQueue, &item, 0) == pdTRUE) {
                strlcpy(queued, id, sizeof(queued));
                break;
              }
            }
          }
      } else
        success = false;
      failures = success ? 0 : std::min(uint8_t(5), uint8_t(failures + 1));
      nextAttempt = now + (success ? 1000 : std::min(30000, 1000 * (1 << failures)));
    }
    vTaskDelay(pdMS_TO_TICKS(20));  // Network task only; relay timing never waits for HTTP.
  }
}
void setup() {
  if (HARDWARE_VERIFIED) {
    digitalWrite(RELAY_PIN, RELAY_ACTIVE_LOW ? HIGH : LOW);
    pinMode(RELAY_PIN, OUTPUT);
  } else
    pinMode(RELAY_PIN, INPUT);
  Serial.begin(115200);
  analogReadResolution(12);
  analogSetPinAttenuation(SENSOR_A_PIN, ADC_11db);
  analogSetPinAttenuation(SENSOR_B_PIN, ADC_11db);
  prefs.begin("agrosense", false);
  Config stored;
  if (prefs.getBytesLength("control") == sizeof(stored)) {
    prefs.getBytes("control", &stored, sizeof(stored));
    if (stored.valid()) control.config = stored;
  }
  prefs.getBytes("calA", &calibrationA, sizeof(calibrationA));
  prefs.getBytes("calB", &calibrationB, sizeof(calibrationB));
  flow = prefs.getFloat("flow", NAN);
  control.budgetMs = prefs.getUInt("budget", 0);
  control.stop(millis());  // A reboot never bypasses the minimum safety interval.
  prefs.getBytes("seen", seenCommands, sizeof(seenCommands));
  readingsQueue = xQueueCreate(60, sizeof(Message));
  commandsQueue = xQueueCreate(5, sizeof(Message));
  ackQueue = xQueueCreate(10, sizeof(Ack));
  eventsQueue = xQueueCreate(32, sizeof(Event));
  eventAckQueue = xQueueCreate(32, 37);
  if (!readingsQueue || !commandsQueue || !ackQueue || !eventsQueue || !eventAckQueue) {
    output(false);
    abort();
  }
  if (prefs.getBytesLength("eventStore") == sizeof(EventStore)) {
    EventStore storedEvents{};
    prefs.getBytes("eventStore", &storedEvents, sizeof(storedEvents));
    durableCount = std::min(uint8_t(32), storedEvents.count);
    std::copy(storedEvents.events, storedEvents.events + 32, durableEvents);
  }
  for (uint8_t i = 0; i < durableCount; i++) xQueueSend(eventsQueue, &durableEvents[i], 0);
  if (!HARDWARE_VERIFIED) control.fail(Fault::HARDWARE_LOCKED);
  setenv("TZ", "UTC0", 1);
  tzset();
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  esp_task_wdt_config_t watchdog{};
  watchdog.timeout_ms = 5000;
  watchdog.idle_core_mask = 0;
  watchdog.trigger_panic = true;
  if (esp_task_wdt_status(nullptr) == ESP_ERR_NOT_FOUND) {
    if (esp_task_wdt_init(&watchdog) == ESP_ERR_INVALID_STATE) esp_task_wdt_reconfigure(&watchdog);
    esp_task_wdt_add(nullptr);
  } else
    esp_task_wdt_reconfigure(&watchdog);
  xTaskCreatePinnedToCore(networkTask, "network", 12288, nullptr, 1, nullptr, 0);
  Serial.println(
      "AgroSense: controles bloqueados até verificação física, calibração e configuração. Sem "
      "leitura válida a bomba fica desligada.");
}
void loop() {
  const uint32_t now = millis();
  static uint32_t sampleAt = 0, sendAt = 0;
  static char serialCommand[24]{};
  static uint8_t serialLength = 0;
  if (now - sampleAt >= 100) {
    sampleAt = now;
    valuesA[samplePosition] = analogRead(SENSOR_A_PIN);
    valuesB[samplePosition] = analogRead(SENSOR_B_PIN);
    samplePosition = (samplePosition + 1) % 5;
    sampleCount = std::min(uint8_t(5), uint8_t(sampleCount + 1));
    int a[5], b[5];
    std::copy(valuesA, valuesA + 5, a);
    std::copy(valuesB, valuesB + 5, b);
    std::sort(a, a + sampleCount);
    std::sort(b, b + sampleCount);
    rawA = a[sampleCount / 2];
    rawB = b[sampleCount / 2];
    moistureA = sampleCount == 5 ? calibrationA.index(rawA) : NAN;
    moistureB = sampleCount == 5 ? calibrationB.index(rawB) : NAN;
  }
  Message command;
  if (xQueueReceive(commandsQueue, &command, 0) == pdTRUE) applyCommand(command, now);
  if (HARDWARE_VERIFIED && sampleCount == 5) {
    if (!calibrationA.valid())
      control.fail(Fault::NOT_CALIBRATED);
    else
      control.tick(now, moistureA);
  }
  if (control.pump() && !previousPump) {
    // Reserve the entire pulse in NVS BEFORE energizing. Power cycling never restores this budget.
    if (durableCount >= 32 || prefs.putUInt("budget", control.budgetMs) != sizeof(uint32_t)) {
      control.fail(Fault::QUEUE_FULL);
    } else
      pumpStartedAt = now;
  }
  output(control.pump());
  if (previousPump && !control.pump()) {
    const float seconds = (now - pumpStartedAt) / 1000.0f;
    if (seconds > 0 && durableCount < 32) {
      Event event{};
      uuid(event.id);
      event.at = clockValid() ? time(nullptr) : 0;
      event.seconds = seconds;
      event.flow = flow;
      event.calibration = calibrationPulse;
      event.manual = manualPulse;
      durableEvents[durableCount++] = event;
      if (!persistEvents() || xQueueSend(eventsQueue, &event, 0) != pdTRUE)
        control.fail(Fault::QUEUE_FULL);
    }
    manualPulse = false;
    calibrationPulse = false;
  }
  previousPump = control.pump();
  if (!control.pump()) {
    char acknowledged[37];
    if (xQueueReceive(eventAckQueue, acknowledged, 0) == pdTRUE) {
      for (uint8_t i = 0; i < durableCount; i++)
        if (!strcmp(durableEvents[i].id, acknowledged)) {
          for (uint8_t j = i + 1; j < durableCount; j++) durableEvents[j - 1] = durableEvents[j];
          durableCount--;
          if (!persistEvents()) control.fail(Fault::QUEUE_FULL);
          break;
        }
    }
    while (Serial.available()) {
      char c = Serial.read();
      if (c == '\n') {
        serialCommand[serialLength] = 0;
        if (!strcmp(serialCommand, "RESET_BUDGET")) {
          control.budgetMs = 0;
          control.attempts = 0;
          prefs.putUInt("budget", 0);
          if (control.fault == Fault::RUNTIME_LIMIT) {
            control.fault = Fault::NONE;
            control.stop(now);
          }
          Serial.println(
              "Orçamento reiniciado localmente. Operador deve registrar a inspeção no diário.");
        }
        serialLength = 0;
      } else if (serialLength < sizeof(serialCommand) - 1 && c != '\r')
        serialCommand[serialLength++] = c;
    }
  }
  if (now - sendAt >= 10000 && clockValid()) {
    sendAt = now;
    JsonDocument doc;
    char id[37];
    uuid(id);
    doc["readingId"] = id;
    doc["measuredAt"] = iso(time(nullptr));
    doc["a"]["raw"] = rawA;
    doc["b"]["raw"] = rawB;
    if (isfinite(moistureA))
      doc["a"]["moisture"] = moistureA;
    else
      doc["a"]["moisture"] = nullptr;
    if (isfinite(moistureB))
      doc["b"]["moisture"] = moistureB;
    else
      doc["b"]["moisture"] = nullptr;
    doc["pumpOn"] = control.pump();
    doc["state"] = stateName(control.state);
    doc["runtimeSeconds"] = (control.runtimeMs + control.currentDuration(now)) / 1000.0f;
    doc["firmwareVersion"] = "esp32-0.2.0";
    if (control.fault == Fault::NONE)
      doc["fault"] = nullptr;
    else
      doc["fault"] = faultName(control.fault);
    Message item{};
    serializeJson(doc, item.json, sizeof(item.json));
    if (xQueueSend(readingsQueue, &item, 0) != pdTRUE) {
      Message dropped;
      xQueueReceive(readingsQueue, &dropped, 0);
      xQueueSend(readingsQueue, &item, 0);
      Serial.println(
          "Fila de leituras cheia; lacuna de amostragem registrada por ausência de leituras.");
    }
  }
  esp_task_wdt_reset();
  delay(1);  // Yield 1 ms only; the control state machine is millis-based.
}
