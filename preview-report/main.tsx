import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { PublicReportPage } from "@/features/reports/PublicReportPage";
import "../src/index.css";

// ?edit=1 opens edit mode; ?save=1 also saves, to capture the confirmation.
function Driver() {
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!q.get("edit") && !q.get("save")) return;
    const clickByText = (text: string) =>
      [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as
        | HTMLElement
        | undefined;
    const timers: number[] = [];
    timers.push(window.setTimeout(() => clickByText("تعديل التقرير")?.click(), 400));
    if (q.get("save")) {
      timers.push(window.setTimeout(() => clickByText("حفظ")?.click(), 1200));
    }
    return () => timers.forEach(clearTimeout);
  }, []);
  return null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MemoryRouter initialEntries={["/r/preview"]}>
      <Driver />
      <Routes>
        <Route path="/r/:token" element={<PublicReportPage />} />
      </Routes>
    </MemoryRouter>
  </StrictMode>,
);
