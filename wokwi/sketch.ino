// AgriSense Wokwi ESP32. Serial mode works without a network or any credentials.
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "DHTesp.h"
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <time.h>
#include <esp_system.h>

// Optional private build only. Never put secrets in a public simulator project.
#if __has_include("secrets.h")
#include "secrets.h"
#define SEND_HTTPS 1
#else
#define SEND_HTTPS 0
#endif

constexpr int DHT_PIN = 27, MOISTURE_PIN = 34;
constexpr int NITROGEN_PIN = 35, PHOSPHORUS_PIN = 32, POTASSIUM_PIN = 33;
constexpr char DEVICE_ID[] = "NODE-001";
DHTesp dhtSensor;
float temperature = NAN, humidity = NAN;
int moisture, nitrogen, phosphorus, potassium;
time_t sampleTime = 0;
Adafruit_SSD1306 oled(128, 64, &Wire, -1);
bool screen;
uint32_t bootHigh, bootLow, sequenceNo = 0;
unsigned long previousSensorMillis = 0, previousUploadMillis = 0;
const unsigned long sensorInterval = 2000, uploadInterval = 5000;
bool sampled = false;

#if SEND_HTTPS
String queueData[12];
unsigned head = 0, queued = 0;
unsigned long retryAt = 0, retryDelay = 2000;
bool halted = false;

void enqueueSample(const String &json) {
  if (queued == 12) {
    Serial.println("Queue full. New sample available only on Serial.");
    return;
  }
  queueData[(head + queued++) % 12] = json;
}

void uploadNext() {
  if (halted || !queued || WiFi.status() != WL_CONNECTED || time(nullptr) < 1700000000 ||
      (int32_t)(millis() - retryAt) < 0) return;
  WiFiClientSecure client;
  client.setCACert(ROOT_CA);
  HTTPClient http;
  http.setConnectTimeout(4000);
  http.setTimeout(5000);
  int code = -1;
  const String url = String(API_BASE) + "/api/iot/telemetry/" + DEVICE_ID;
  if (url.startsWith("https://") && http.begin(client, url)) {
    http.addHeader("Content-Type", "application/json");
    http.addHeader("x-iot-api-key", DEVICE_KEY);
    code = http.POST(queueData[head]);
    http.end();
  }
  Serial.printf("Upload HTTP %d\n", code);
  if (code == 200 || code == 400 || code == 409) {
    if (code != 200) Serial.println("Sample rejected. Check the serial record.");
    queueData[head] = "";
    head = (head + 1) % 12;
    queued--;
    retryDelay = 2000;
    retryAt = millis() + 250;
  } else if (code == 401 || code == 403 || code == 404) {
    halted = true;
    Serial.println("Uploads stopped. Check the endpoint, ID and key, then restart.");
  } else {
    retryAt = millis() + retryDelay;
    if (retryDelay < 32000) retryDelay *= 2;
  }
}
#endif

int scaled(int pin, int maximum) {
  return map(analogRead(pin), 0, 4095, 0, maximum);
}

void readSensors() {
  const TempAndHumidity data = dhtSensor.getTempAndHumidity();
  temperature = data.temperature;
  humidity = data.humidity;
  moisture = scaled(MOISTURE_PIN, 100);
  nitrogen = scaled(NITROGEN_PIN, 140);
  phosphorus = scaled(PHOSPHORUS_PIN, 140);
  potassium = scaled(POTASSIUM_PIN, 140);
  sampleTime = time(nullptr);
  sampled = true;
  if (!isfinite(temperature) || !isfinite(humidity)) {
    Serial.println("DHT22 unavailable. Missing fields will be omitted.");
  }
  if (!screen) return;
  oled.clearDisplay();
  oled.setCursor(0, 0);
  oled.printf("AGRISENSE %s\n", DEVICE_ID);
  if (isfinite(temperature)) oled.printf("Air temp: %.1f C\n", temperature);
  else oled.println("Air temp: --");
  if (isfinite(humidity)) oled.printf("Humidity: %.1f%%\n", humidity);
  else oled.println("Humidity: --");
  oled.printf("Moisture: %d%%\n", moisture);
  oled.printf("Nitrogen: %d\n", nitrogen);
  oled.printf("Phosphorus: %d\n", phosphorus);
  oled.printf("Potassium: %d\n", potassium);
#if SEND_HTTPS
  oled.print(halted ? "Check upload config" : WiFi.status() == WL_CONNECTED ? "WiFi + Serial" : "Offline + Serial");
#else
  oled.print("Serial only");
#endif
  oled.display();
}

void sendTelemetry() {
  char id[40];
  snprintf(id, sizeof(id), "%08lx%08lx-%lu", (unsigned long)bootHigh,
           (unsigned long)bootLow, (unsigned long)++sequenceNo);
  String json = String("{\"readingId\":\"") + id + "\"";
  json += String(",\"deviceId\":\"") + DEVICE_ID + "\",\"source\":\"wokwi\"";
  const time_t now = sampleTime;
  if (now >= 1700000000) {
    char stamp[24];
    struct tm utc;
    gmtime_r(&now, &utc);
    strftime(stamp, sizeof(stamp), "%Y-%m-%dT%H:%M:%SZ", &utc);
    json += String(",\"measuredAt\":\"") + stamp + "\"";
  }
  json += String(",\"nitrogen\":") + nitrogen + ",\"phosphorus\":" + phosphorus;
  json += String(",\"potassium\":") + potassium + ",\"soilMoisture\":" + moisture;
  if (isfinite(temperature)) json += String(",\"airTemperature\":") + String(temperature, 1);
  if (isfinite(humidity)) json += String(",\"humidity\":") + String(humidity, 1);
  json += "}";
  Serial.println(json);
#if SEND_HTTPS
  // Do not replay undated samples across farm assignments.
  if (now >= 1700000000) enqueueSample(json);
  else Serial.println("Waiting for clock sync. Sample available on Serial only.");
#endif
}

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);
  screen = oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  if (screen) {
    oled.setTextSize(1);
    oled.setTextColor(SSD1306_WHITE);
  }
  dhtSensor.setup(DHT_PIN, DHTesp::DHT22);
  analogReadResolution(12);
  bootHigh = esp_random();
  bootLow = esp_random();
#if SEND_HTTPS
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin("Wokwi-GUEST", "", 6);
  configTime(0, 0, "pool.ntp.org", "time.google.com");
#endif
}

void loop() {
  const unsigned long now = millis();
  if (now - previousSensorMillis >= sensorInterval) {
    previousSensorMillis = now;
    readSensors();
  }
  if (sampled && now - previousUploadMillis >= uploadInterval) {
    previousUploadMillis = now;
    sendTelemetry();
  }
#if SEND_HTTPS
  static unsigned long lastReconnect = 0;
  if (WiFi.status() != WL_CONNECTED && millis() - lastReconnect > 15000) {
    lastReconnect = millis();
    WiFi.reconnect();
  }
  uploadNext();
#endif
  delay(20);
}
