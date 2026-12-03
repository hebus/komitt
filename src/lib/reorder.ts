import type { ColumnConfig, Config, RepositoryConfig } from "../types";
import { ROOT_COLUMN_ID } from "../types";

/** Moves the item `fromId` to the position currently held by `toId` (drag down: it lands after
 *  the target, drag up: before it), which is what dropping a card onto another one means.
 *  Returns the same array when nothing would change. */
export function reorderById<T extends { id: string }>(list: T[], fromId: string, toId: string): T[] {
  const from = list.findIndex((x) => x.id === fromId);
  const to = list.findIndex((x) => x.id === toId);
  if (from < 0 || to < 0 || from === to) return list;
  const next = list.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

// ── Dashboard columns ───────────────────────────────────────────────────────

/** Drop target id of a column's body (a repository card uses its own id). */
export const COLUMN_TARGET_PREFIX = "col:";
export const columnTarget = (columnId: string) => `${COLUMN_TARGET_PREFIX}${columnId}`;

/** The configured columns, with the root one guaranteed to exist and come first. */
export function withRoot(columns: ColumnConfig[] | undefined): ColumnConfig[] {
  return columns && columns.length > 0 ? columns : [{ id: ROOT_COLUMN_ID, name: "Main" }];
}

/** Column a repository sits in: its own when it still exists, the root one otherwise. */
export function columnOf(repo: RepositoryConfig, columns: ColumnConfig[]): string {
  return columns.some((c) => c.id === repo.columnId) ? repo.columnId! : columns[0].id;
}

/** Drops the repository `fromId` onto `target`: either another repository (it takes its place and
 *  its column, see `reorderById` for the direction within a column) or a column body (`col:<id>`,
 *  it goes to the end of that column). Returns the same array when nothing would change. */
export function moveRepo(
  repos: RepositoryConfig[],
  columns: ColumnConfig[],
  fromId: string,
  target: string,
): RepositoryConfig[] {
  const from = repos.find((r) => r.id === fromId);
  if (!from) return repos;
  const fromColumn = columnOf(from, columns);

  if (target.startsWith(COLUMN_TARGET_PREFIX)) {
    const columnId = target.slice(COLUMN_TARGET_PREFIX.length);
    if (!columns.some((c) => c.id === columnId)) return repos;
    // Already last in its column: nothing to do.
    const after = repos.slice(repos.indexOf(from) + 1);
    if (columnId === fromColumn && after.every((r) => columnOf(r, columns) !== columnId)) return repos;
    const rest = repos.filter((r) => r.id !== fromId);
    const lastIdx = rest.map((r) => columnOf(r, columns)).lastIndexOf(columnId);
    const moved = { ...from, columnId };
    const at = lastIdx < 0 ? rest.length : lastIdx + 1;
    return [...rest.slice(0, at), moved, ...rest.slice(at)];
  }

  const to = repos.find((r) => r.id === target);
  if (!to || to === from) return repos;
  const toColumn = columnOf(to, columns);
  const placed = toColumn === from.columnId ? repos : repos.map((r) => (r === from ? { ...r, columnId: toColumn } : r));
  if (toColumn === fromColumn) return reorderById(placed, fromId, target);
  // Another column: take the target's slot, so it lands right before it (the target moves down).
  const fromIdx = placed.findIndex((r) => r.id === fromId);
  const next = placed.slice();
  const [moved] = next.splice(fromIdx, 1);
  next.splice(next.findIndex((r) => r.id === target), 0, moved);
  return next;
}

/** A config without column `id`: its repositories fall back to the root column. The root column
 *  itself can't be removed. */
export function withoutColumn(config: Config, id: string): Config {
  const columns = withRoot(config.columns);
  if (columns[0].id === id || !columns.some((c) => c.id === id)) return config;
  return {
    ...config,
    columns: columns.filter((c) => c.id !== id),
    repositories: config.repositories.map((r) => (r.columnId === id ? { ...r, columnId: undefined } : r)),
  };
}
