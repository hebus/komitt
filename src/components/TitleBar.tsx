import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Logo } from "./Logo";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const ICON = {
  width: 12,
  height: 12,
  viewBox: "0 0 12 12",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const wcStyle = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 46,
  height: 40,
  background: "transparent",
  border: 0,
  color: "var(--sub2)",
  cursor: "pointer",
} as const;

/** Custom full-width title bar (the native decorations are off in tauri.conf.json). */
export function TitleBar() {
  const [maximized, setMaximized] = useState(false);
  // "Komitt Dev" in the development build (`npm run tauri dev`), as its own config says.
  const [title, setTitle] = useState("Komitt");
  const dev = /\bdev$/i.test(title);

  useEffect(() => {
    if (!isTauri()) return;
    const win = getCurrentWindow();
    win.title().then(setTitle).catch(() => {});
    let unlisten: (() => void) | undefined;
    const sync = () => win.isMaximized().then(setMaximized).catch(() => {});
    sync();
    win.onResized(sync).then((fn) => { unlisten = fn; }).catch(() => {});
    return () => unlisten?.();
  }, []);

  const run = (fn: (w: ReturnType<typeof getCurrentWindow>) => Promise<unknown>) => () => {
    if (isTauri()) void fn(getCurrentWindow());
  };

  return (
    <header
      data-tauri-drag-region
      style={{
        display: "flex",
        alignItems: "stretch",
        width: "100%",
        height: 40,
        flex: "none",
        background: "var(--side)",
        borderBottom: "1px solid var(--line)",
        userSelect: "none",
      }}
    >
      <div
        data-tauri-drag-region
        style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0, padding: "0 4px 0 14px" }}
      >
        <Logo size={22} dev={dev} />
        <span
          data-tauri-drag-region
          style={{
            fontFamily: "var(--font-head)",
            fontWeight: 600,
            fontSize: 16,
            letterSpacing: "-0.015em",
            color: "var(--txt)",
          }}
        >
          {title}
        </span>
        <span data-tauri-drag-region style={{ flex: 1 }} />
      </div>
      <div style={{ display: "flex", alignItems: "stretch", flex: "none" }}>
        <button className="kb-wc" aria-label="Minimize" onClick={run((w) => w.minimize())} style={wcStyle}>
          <svg {...ICON}><path d="M1 6h10" /></svg>
        </button>
        <button
          className="kb-wc"
          aria-label={maximized ? "Restore" : "Maximize"}
          onClick={run((w) => w.toggleMaximize())}
          style={wcStyle}
        >
          {maximized ? (
            <svg {...ICON}>
              <rect x="1.5" y="3.5" width="7" height="7" rx="1" />
              <path d="M3.5 3.5V2.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1" />
            </svg>
          ) : (
            <svg {...ICON}><rect x="1.5" y="1.5" width="9" height="9" rx="1" /></svg>
          )}
        </button>
        <button className="kb-wc kb-close" aria-label="Close" onClick={run((w) => w.close())} style={wcStyle}>
          <svg {...ICON}><path d="M1.5 1.5l9 9M10.5 1.5l-9 9" /></svg>
        </button>
      </div>
    </header>
  );
}
