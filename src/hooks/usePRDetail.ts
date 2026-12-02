import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import type { PrAction, PrDetail } from "../types";
import type { Item } from "../lib/pr";

/** Description, pipeline stages, reviewers and activity of the selected PR/MR.
 *  The list query already refreshes on an interval; `updatedAt` in the key makes
 *  the detail follow it without polling twice. */
export function usePRDetail(item: Item | null) {
  return useQuery({
    queryKey: ["pr-detail", item?.key, item?.pr.updatedAt],
    enabled: !!item && item.token.length > 0,
    staleTime: 60_000,
    queryFn: () =>
      invoke<PrDetail>("fetch_pr_detail", {
        provider: item!.repo.provider,
        owner: item!.repo.owner,
        repo: item!.repo.name,
        number: item!.pr.number,
        token: item!.token,
        baseUrl: item!.baseUrl,
      }),
  });
}

/** Runs one of the main actions, then refreshes the list and the detail. */
export function usePRAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ item, action }: { item: Item; action: PrAction }) =>
      invoke<void>("run_pr_action", {
        provider: item.repo.provider,
        owner: item.repo.owner,
        repo: item.repo.name,
        number: item.pr.number,
        action,
        token: item.token,
        baseUrl: item.baseUrl,
      }),
    onSettled: async () => {
      // Hosts compute mergeability / pipelines lazily: refetch now, and once more shortly after.
      await queryClient.invalidateQueries({ queryKey: ["prs"] });
      queryClient.invalidateQueries({ queryKey: ["pr-detail"] });
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["prs"] });
        queryClient.invalidateQueries({ queryKey: ["pr-detail"] });
      }, 4000);
    },
  });
}
