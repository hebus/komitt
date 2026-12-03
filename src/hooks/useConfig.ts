import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Config } from "../types";
import { generateId } from "../types";
import { moveRepo, withRoot, withoutColumn } from "../lib/reorder";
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
  columns: [],
};

export function useConfig() {
  const [config, setConfig] = useState<Config>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    invoke<Config>("get_config")
      .then((c) => setConfig({ ...c, columns: c.columns ?? [] }))
      .finally(() => setLoading(false));
  }, []);

  async function saveConfig(newConfig: Config) {
    await invoke("save_config", { config: newConfig });
    setConfig(newConfig);
  }

  /** Dashboard layout changes (columns, repositories dragged around): applied at once, as an
   *  animated transition when asked to, then written to disk; put back if the write fails. */
  function applyLayout(next: Config, animated = true) {
    if (next === config) return;
    const previous = config;
    if (animated) withTransition(() => setConfig(next), "layout");
    else setConfig(next);
    invoke("save_config", { config: next }).catch(() => setConfig(previous));
  }

  /** Drag and drop: `toId` is the repository the card was dropped on, or `col:<id>` for a column. */
  function moveRepository(fromId: string, toId: string) {
    const repositories = moveRepo(config.repositories, withRoot(config.columns), fromId, toId);
    if (repositories === config.repositories) return;
    applyLayout({ ...config, repositories });
  }

  function addColumn(name: string) {
    const columns = [...withRoot(config.columns), { id: generateId(), name: name.trim() || "New column" }];
    applyLayout({ ...config, columns });
  }

  function renameColumn(id: string, name: string) {
    const trimmed = name.trim();
    const columns = withRoot(config.columns);
    if (!trimmed || columns.find((c) => c.id === id)?.name === trimmed) return;
    applyLayout({ ...config, columns: columns.map((c) => (c.id === id ? { ...c, name: trimmed } : c)) }, false);
  }

  /** The repositories of the removed column go back to the root column. */
  function removeColumn(id: string) {
    applyLayout(withoutColumn(config, id));
  }

  return { config, loading, saveConfig, moveRepository, addColumn, renameColumn, removeColumn };
}
