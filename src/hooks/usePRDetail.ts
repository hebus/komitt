import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import type { PipelineStage, PrAction, PrDetail } from "../types";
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

/** Replays one job of the pipeline on its own, then refreshes the detail and the list. */
export function useRetryJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ item, stage }: { item: Item; stage: PipelineStage }) =>
      invoke<void>("retry_pipeline_job", {
        provider: item.repo.provider,
        owner: item.repo.owner,
        repo: item.repo.name,
        jobId: stage.jobId,
        token: item.token,
        baseUrl: item.baseUrl,
      }),
    onSettled: async () => {
      // The new job shows up a moment after the host accepted the request.
      queryClient.invalidateQueries({ queryKey: ["pr-detail"] });
      await queryClient.invalidateQueries({ queryKey: ["prs"] });
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["prs"] });
        queryClient.invalidateQueries({ queryKey: ["pr-detail"] });
      }, 3000);
    },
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
