import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import App, { AppErrorAlert, GlobalTooltips } from "./App";
import { clearAppError, reportAppError } from "./lib/errors";
import "./style.css";

class AppErrorBoundary extends React.Component<React.PropsWithChildren, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("SongKart could not render this view.", error, errorInfo);
    reportAppError("app-render", error.message || "This view could not load.");
  }

  render() {
    if (this.state.hasError) {
      return <main className="fatal-fallback" role="alert">
        <AppErrorAlert className="fatal-error-alert" />
        <div className="error-mark">!</div>
        <h1>This view couldn’t load.</h1>
        <p>Your playback and account are still safe. Reload SongKart or go back to the home page.</p>
        <div><button className="primary-btn" onClick={() => window.location.reload()}>Reload SongKart</button><a className="secondary-btn" href="/">Go home</a></div>
      </main>;
    }
    return this.props.children;
  }
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").then(() => clearAppError("service-worker")).catch((error: unknown) => {
      console.error("SongKart's offline app shell could not be installed.", error);
      reportAppError("service-worker", error instanceof Error ? error.message : "The offline app shell could not be installed.");
    });
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
      <GlobalTooltips />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
