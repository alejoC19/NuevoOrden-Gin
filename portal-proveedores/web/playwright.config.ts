import { defineConfig } from "@playwright/test";
import { existsSync, readFileSync } from "fs";

// Contraseña de los usuarios de prueba: .env.e2e (fuera del repo) o variable de entorno E2E_PASSWORD
// y la URL/clave pública de Supabase de .env.local (para los tests a nivel base de datos)
for (const archivo of [".env.e2e", ".env.local"]) {
  if (!existsSync(archivo)) continue;
  for (const l of readFileSync(archivo, "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const PUERTO = 3100;

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  workers: 1, // los tests comparten usuarios y datos de prueba
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PUERTO}`,
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH, args: ["--no-sandbox"] } : {},
  },
  webServer: { command: `npx next build && npx next start --port ${PUERTO}`, url: `http://localhost:${PUERTO}/login`, reuseExistingServer: true, timeout: 300_000 },
});
