import { useQuery } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import type { Config, Provider } from "../types";
import { GITHUB_COM_URL } from "../types";

export interface Viewer {
  login: string;
  name: string | null;
  avatarUrl: string;
}

interface Source {
  provider: Provider;
  token: string;
  baseUrl: string;
}

/** First configured source that has a token (GitHub Enterprise, then github.com, then GitLab). */
export function primarySource(config: Config): Source | null {
  const candidates: Source[] = [
    { provider: "github", token: config.githubToken, baseUrl: config.githubUrl },
    { provider: "githubcom", token: config.githubComToken, baseUrl: GITHUB_COM_URL },
    { provider: "gitlab", token: config.gitlabToken, baseUrl: config.gitlabUrl },
  ];
  const used = new Set(config.repositories.map((r) => r.provider));
  return candidates.find((c) => c.token.length > 0 && used.has(c.provider)) ?? null;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** The signed-in user of the primary source, for the sidebar footer. */
export function useViewer(config: Config) {
  const source = primarySource(config);
  const query = useQuery({
    queryKey: ["viewer", source?.provider, source?.baseUrl, source?.token],
    enabled: !!source,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: () =>
      invoke<Viewer>("fetch_viewer", {
        provider: source!.provider,
        token: source!.token,
        baseUrl: source!.baseUrl,
      }),
  });
  return { viewer: query.data ?? null, source };
}
