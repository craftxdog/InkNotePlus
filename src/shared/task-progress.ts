const containers = String.raw`(?:[\t ]*>)*[\t ]*`;
const task = new RegExp(
  String.raw`^${containers}(?:[-*+]|\d{1,9}[.)])[\t ]+\[([ xX])\](?=[\t ]|$)`,
);
const fence = new RegExp(String.raw`^${containers}(\`{3,}|~{3,})`);

/** Tasks of a note, also inside quotes and numbered lists, but not in code. */
export function countTasks(body: string) {
  let total = 0;
  let completed = 0;
  let open: string | null = null;
  // Most notes have no task, and the list counts every visible row.
  if (!/\[[ xX]\]/.test(body)) return { total, completed };
  for (const line of body.split('\n')) {
    const mark = fence.exec(line)?.[1];
    if (mark) {
      if (!open) open = mark;
      else if (mark[0] === open[0] && mark.length >= open.length) open = null;
      continue;
    }
    if (open) continue;
    const state = task.exec(line)?.[1];
    if (!state) continue;
    total++;
    if (state !== ' ') completed++;
  }
  return { total, completed };
}
