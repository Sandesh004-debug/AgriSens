# AgriSense · NODE-001

## First reading on your PC

Use Node.js 24.18.0 and the existing npm dependencies. If an older instance is running, stop it in its terminal with Ctrl+C first.

```powershell
Set-Location -LiteralPath 'D:\Final FYP  - AgriSens\AgriSens'
npm.cmd run test:iot
npm.cmd run dev
```

1. Open [AgriSense](http://localhost:3000) or the URL printed by the server. Sign in as an administrator. Go to **IoT & Soil Monitoring**.
2. Register `NODE-001` with the name of your choice, the correct district and region, and **Wokwi ESP32**. Keep the new key somewhere private. It appears once. The browser generates it and the server stores its hash. Retire the old key anywhere it was used.
3. For the farmer dashboard, choose an eligible farm and **Link farm** before uploading. Only farms with one matching active owner and no previous link are eligible. Existing JSON links and ambiguous IDs are untouched. Unlinked devices still record readings for administrators.
4. In your Wokwi project use `sketch.ino` and `libraries.txt` from this folder. Keep your original wiring or use `diagram.json`. Run the simulation. Adjust the DHT22 and four knobs. Serial Monitor should print a JSON line about every five seconds.
5. Choose `NODE-001` in the local dashboard. Paste a full Serial Monitor JSON line, enter the new key and select **Save Wokwi reading**. Check the history. Submit the same line twice to confirm there is only one record. Restart AgriSense and sign in again to check persistence.

For a local test without a simulator, paste this example as a simulated reading. Use a different readingId for a new sample.

```json
{"deviceId":"NODE-001","source":"wokwi","readingId":"example-001","nitrogen":80,"phosphorus":44,"potassium":32,"soilMoisture":62,"airTemperature":24.5,"humidity":68}
```

## Sensors and display

| Sensor | GPIO | Output |
| --- | --- | --- |
| DHT22, DHTesp | 27 | Air temperature in °C and relative humidity in % |
| Moisture knob | 34 | Simulated 0–100% |
| Nitrogen, phosphorus, potassium knobs | 35, 32, 33 | Simulated 0–140 each |
| SSD1306, 128 × 64 at 0x3C | SDA 21, SCL 22 | Updated every two seconds |

The DHT22 measures air. No soil temperature or pH is invented. A failed DHT22 reading omits the missing fields. The dashboard refreshes every 15 seconds. Devices start in standby and show offline when the latest sample is over five minutes old. The crop planner imports fresh linked values and leaves other inputs unchanged.

## Optional HTTPS uploads

Serial mode works without an internet-facing backend or credentials in Wokwi. The [public Wokwi gateway](https://docs.wokwi.com/guides/esp32-wifi) cannot reach localhost. Keep secrets out of public projects. No tunnel is started automatically. Do not publish the development server or its admin login.

For a private build with an existing trusted HTTPS endpoint, add `secrets.h` beside `sketch.ino`. Replace all three placeholders. Use the current hostname only, without the API path or a trailing slash. The sketch adds `/api/iot/telemetry/NODE-001`. Verify the destination and issuing certificate before use. The previous temporary tunnel hostname is not embedded.

```cpp
#pragma once
#define API_BASE "https://YOUR_CURRENT_HOST"
#define DEVICE_KEY "YOUR_NEW_DEVICE_KEY"
static const char ROOT_CA[] = R"PEM(-----BEGIN CERTIFICATE-----
REPLACE_WITH_THE_ISSUING_ROOT_CA_PEM
-----END CERTIFICATE-----
)PEM";
```

The HTTPS build uses Wokwi-GUEST and verifies the server certificate. It waits for clock sync before queueing samples. The RAM queue holds 12 dated messages and retries with a delay. A restart clears it. When full, additional samples go to Serial only. Undated samples use server receipt time. Avoid submitting old undated samples after changing farms.

## API and troubleshooting

| Request | Behavior |
| --- | --- |
| POST `/api/iot/nodes/register` | Admin session. Send deviceId, name, locationDistrict, zone, source and a fresh 64-character lowercase random hex apiKey. |
| GET `/api/admin/iot/nodes` | Admin session. Registered devices, eligible farms and separate demo fixtures. |
| PUT `/api/iot/nodes/:deviceId/assignment` | Admin session. Send farmId and farmerId. DELETE the same route to end the assignment. |
| POST `/api/iot/telemetry/:deviceId` | Send JSON and `x-iot-api-key`. Optional measuredAt uses UTC ISO format ending in Z. |
| GET `/api/iot/nodes/:deviceId/history?limit=20` | Admin session. Newest first, up to 500 results. |
| GET `/api/farmer/soil/:farmId` | Owner session. Latest reading and up to 20 samples for the current assignment only. |

A 400 means a field is invalid. Check the device ID, source and numeric ranges. A 401 means the login or device credentials need checking. A 409 means the ID, key or assignment conflicts with an existing record. Retry with the same readingId and identical data. If the key is lost, register a different device ID, update DEVICE_ID in the sketch and relink the farm.

SQLite stores devices, assignment history and readings in `backend/data/iot.sqlite`. Monitor disk use for continuous uploads. Stop the server and copy all of `backend/data` including any SQLite sidecar files for backup. Keep backups private. To roll back, preserve the current folder and run the pre-change copy separately. The old code cannot display SQLite readings.

Use `npm.cmd run lint`, `npm.cmd run test:iot` and `npm.cmd run build` to verify this batch. The broader model tests can train models in memory.
