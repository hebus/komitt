// Runs the Tauri CLI. `tauri dev` is always the development build, "Komitt Dev": its own identifier, title
// and icon (src-tauri/tauri.dev.conf.json), so it runs next to the installed app and can't be mistaken for it.
// It still reads and writes the installed app's settings (see src-tauri/src/commands/shared.rs).
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const cli = createRequire(import.meta.url).resolve("@tauri-apps/cli/tauri.js");
const args = process.argv.slice(2);
const env = { ...process.env };
if (args[0] === "dev") {
  args.push("--config", "src-tauri/tauri.dev.conf.json");
  // Dev server on 1430 (vite's default here is 1420, which the installed config and a plain `npm run dev` use),
  // so Komitt Dev can run next to another Vite/Tauri project on 1420. Keep in sync with `devUrl` in
  // tauri.dev.conf.json; vite.config.ts reads it from the environment.
  env.KOMITT_DEV_PORT = "1430";
}

const { status } = spawnSync(process.execPath, [cli, ...args], { stdio: "inherit", env });
process.exit(status ?? 1);
