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
