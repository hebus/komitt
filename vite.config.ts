import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;
// 1420 by default; `npm run tauri dev` (Komitt Dev) sets 1430 so it can run next to another project on 1420.
// @ts-expect-error process is a nodejs global
const port = Number(process.env.KOMITT_DEV_PORT) || 1420;

export default defineConfig(async ({ mode }) => ({
  plugins: [react(), tailwindcss()],
  // `npm run demo`: the real UI in a browser with fictional data (screenshots, landing page).
  resolve:
    mode === "demo"
      ? {
          alias: {
            "@tauri-apps/api/core": fileURLToPath(new URL("./src/demo/tauri-core.ts", import.meta.url)),
          },
        }
      : undefined,
  clearScreen: false,
  server: {
    port,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: port + 1,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
}));
