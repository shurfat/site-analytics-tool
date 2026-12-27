import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ChannelsPage } from "@/features/channels/ChannelsPage";
import "../src/index.css";

const client = new QueryClient();

// Preview only: ?select=<channel> opens that channel's landing pages so the
// drill-down can be captured in a screenshot.
function AutoSelect() {
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get("select");
    if (!want) return;
    const timer = setInterval(() => {
      const row = [...document.querySelectorAll("tbody tr")].find((tr) =>
        tr.textContent?.trim().startsWith(want),
      );
      if (row) {
        (row as HTMLElement).click();
        clearInterval(timer);
      }
    }, 200);
    return () => clearInterval(timer);
  }, []);
  return null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <div className="min-h-screen bg-background p-6">
        <div className="mx-auto max-w-5xl">
          <AutoSelect />
          <ChannelsPage />
        </div>
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
