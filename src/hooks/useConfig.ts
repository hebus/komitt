import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Config } from "../types";
import { reorderById } from "../lib/reorder";
import { withTransition } from "../lib/viewTransition";

const DEFAULT_CONFIG: Config = {
  githubToken: "",
  githubUrl: "https://github.sinequa.com",
  githubComToken: "",
  gitlabToken: "",
  gitlabUrl: "https://gitlab.chapsvision.in",
  refreshInterval: 60,
  repositories: [],
  highlights: [],
};

export function useConfig() {
  const [config, setConfig] = useState<Config>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    invoke<Config>("get_config")
      .then(setConfig)
      .finally(() => setLoading(false));
  }, []);

  async function saveConfig(newConfig: Config) {
    await invoke("save_config", { config: newConfig });
    setConfig(newConfig);
  }

  /** Dashboard drag and drop: the repositories' order is their order of importance (top left
   *  first), stored in the config like the rest of Settings > Repositories. Applied at once, as an
   *  animated transition, then written to disk; put back if the write fails. */
  function reorderRepositories(fromId: string, toId: string) {
    const repositories = reorderById(config.repositories, fromId, toId);
    if (repositories === config.repositories) return;
    const previous = config;
    const next = { ...config, repositories };
    withTransition(() => setConfig(next), "layout");
    invoke("save_config", { config: next }).catch(() => setConfig(previous));
  }

  return { config, loading, saveConfig, reorderRepositories };
}
