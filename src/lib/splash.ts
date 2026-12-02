/** The splash lives in index.html (it shows before any JS runs). The app removes it
 *  once it can draw something, with a short fade. Safe to call more than once. */
export function hideSplash(): void {
  const el = document.getElementById("splash");
  if (!el || el.classList.contains("done")) return;
  el.classList.add("done");
  setTimeout(() => el.remove(), 250);
}
