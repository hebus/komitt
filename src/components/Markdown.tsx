import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import { invoke } from "@tauri-apps/api/core";

const REMARK = [remarkGfm];
// Raw HTML (<details>, <img>, comments…) is parsed, then sanitized with GitHub's own
// allow-list: scripts, event handlers and javascript: links never reach the DOM.
const REHYPE = [rehypeRaw, [rehypeSanitize, defaultSchema]] as never;

const components: Components = {
  // Links open in the system browser, never inside the app window.
  a({ href, children }) {
    const external = !!href && /^https?:\/\//i.test(href);
    return (
      <a
        href={href}
        title={href}
        onClick={(e) => {
          e.preventDefault();
          if (external) invoke("open_url", { url: href }).catch(() => {});
        }}
      >
        {children}
      </a>
    );
  },
  // A private attachment can't be loaded without the host's session: drop the broken icon.
  img({ src, alt }) {
    return (
      <img
        src={src}
        alt={alt ?? ""}
        loading="lazy"
        onError={(e) => {
          e.currentTarget.style.display = "none";
        }}
      />
    );
  },
};

/** Renders a PR/MR description (GitHub / GitLab flavoured Markdown). */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="kb-md">
      <ReactMarkdown remarkPlugins={REMARK} rehypePlugins={REHYPE} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
