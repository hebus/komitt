/** Stand-in for `@tauri-apps/api/core` in demo mode (`npm run demo`): the real UI in a plain
 *  browser, fed with fictional data. Used for the README / landing-page screenshots, so nothing
 *  private ever ends up in them. Aliased in vite.config.ts only when mode === "demo". */
import { DEMO_CONFIG, demoDetail, demoPrs } from "./data";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function invoke<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  switch (cmd) {
    case "get_config":
      return DEMO_CONFIG as T;
    case "save_config":
      return undefined as T;
    case "fetch_repo_prs": {
      await wait(250);
      const repo = String(args.repo);
      return {
        repo: `${args.owner}/${repo}`,
        prs: demoPrs(repo),
        error: null,
        lastUpdated: new Date(Date.now() - 2 * 60_000).toISOString(),
      } as T;
    }
    case "fetch_pr_detail":
      await wait(350);
      return demoDetail(String(args.repo), Number(args.number)) as T;
    case "fetch_viewer":
      return { login: "ada", name: "Ada Lin", avatarUrl: "" } as T;
    case "run_pr_action":
      // Recorded so a browser test can see which action would have run.
      ((window as unknown as { __demoActions?: unknown[] }).__demoActions ??= []).push(`${args.repo}#${args.number}:${args.action}`);
      await wait(500);
      return undefined as T;
    case "retry_pipeline_job":
      ((window as unknown as { __demoActions?: unknown[] }).__demoActions ??= []).push(`job:${args.jobId}`);
      await wait(500);
      return undefined as T;
    case "check_pr_merged":
      return false as T;
    case "open_url":
      // Recorded so a browser test can see which page would have opened.
      ((window as unknown as { __demoOpened?: unknown[] }).__demoOpened ??= []).push(args.url);
      return undefined as T;
    case "quit_app":
      return undefined as T;
    default:
      throw new Error(`demo mode: unknown command ${cmd}`);
  }
}

// The updater plugin imports these at load time. The demo never reaches a Tauri runtime,
// so empty stand-ins are enough to let the bundle resolve.
export class Resource {
  constructor(public readonly rid: number = 0) {}
  async close(): Promise<void> {}
}
export class Channel<T = unknown> {
  onmessage: (message: T) => void = () => {};
}
