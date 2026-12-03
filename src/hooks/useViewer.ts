import { useQueries, useQuery } from "@tanstack/react-query";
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

/** Every source that has a token and at least one repository (GitHub Enterprise, github.com, GitLab). */
function activeSources(config: Config): Source[] {
  const candidates: Source[] = [
    { provider: "github", token: config.githubToken, baseUrl: config.githubUrl },
    { provider: "githubcom", token: config.githubComToken, baseUrl: GITHUB_COM_URL },
    { provider: "gitlab", token: config.gitlabToken, baseUrl: config.gitlabUrl },
  ];
  const used = new Set(config.repositories.map((r) => r.provider));
  return candidates.filter((c) => c.token.length > 0 && used.has(c.provider));
}

/** First configured source that has a token (GitHub Enterprise, then github.com, then GitLab). */
export function primarySource(config: Config): Source | null {
  return activeSources(config)[0] ?? null;
}

function viewerQuery(source: Source) {
  return {
    queryKey: ["viewer", source.provider, source.baseUrl, source.token],
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: () =>
      invoke<Viewer>("fetch_viewer", {
        provider: source.provider,
        token: source.token,
        baseUrl: source.baseUrl,
      }),
  };
}

/** Login of the signed-in user on each source, to tell which PRs are waiting on them. */
export function useViewerLogins(config: Config): Partial<Record<Provider, string>> {
  const sources = activeSources(config);
  return useQueries({
    queries: sources.map(viewerQuery),
    combine: (results) => {
      const logins: Partial<Record<Provider, string>> = {};
      results.forEach((r, i) => {
        if (r.data) logins[sources[i].provider] = r.data.login;
      });
      return logins;
    },
  });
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
    ...viewerQuery(source ?? { provider: "github", token: "", baseUrl: "" }),
    enabled: !!source,
  });
  return { viewer: query.data ?? null, source };
}
