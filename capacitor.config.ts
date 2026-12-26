import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl =
  process.env.SILA_NATIVE_URL?.trim() || "https://silka.apps.grok.bot";

const config: CapacitorConfig = {
  appId: "bot.sila.app",
  appName: "SIŁA",
  webDir: "native-www",
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith("http://"),
    allowNavigation: [
      "silka.apps.grok.bot",
      "accounts.google.com",
      "appleid.apple.com",
      "*.google.com",
      "*.apple.com",
    ],
  },
  ios: {
    contentInset: "automatic",
    preferredContentMode: "mobile",
  },
};

export default config;
