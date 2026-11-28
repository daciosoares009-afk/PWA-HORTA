#pragma once
// Copy to secrets.h (ignored). Fill locally. Never commit the populated file.
constexpr const char* WIFI_SSID = "";
constexpr const char* WIFI_PASSWORD = "";
constexpr const char* API_BASE_URL = "";  // https://your-api.example/api/device, no trailing slash
constexpr const char* DEVICE_TOKEN = "";  // provisioned with npm run device:provision
constexpr const char* DEVICE_ID = "";
constexpr const char* ROOT_CA = R"PEM(
)PEM";  // trusted PEM root/chain for the real API; verification is mandatory
