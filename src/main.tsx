import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@fontsource-variable/inter";
import "@fontsource-variable/figtree";
import "@fontsource-variable/jetbrains-mono";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { applyTheme, loadThemeId } from "./lib/themes";
import { hideSplash } from "./lib/splash";
import "./index.css";

// Never leave the splash covering an error screen.
setTimeout(hideSplash, 15000);

// Before the first render, so there is no flash of the wrong theme.
applyTheme(loadThemeId());

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
    },
  },
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
