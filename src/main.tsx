import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import "./index.css";

const queryClient = new QueryClient();
// Unsaved annotations should survive navigation for the whole tablet session.
queryClient.setQueryDefaults(["shot-draft"], { gcTime: Infinity });

function render() {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
}

// Dev-only routes (`npm run dev` / `npm run dev:mock`). The DEV check lets
// Vite drop both branches and their modules from production builds entirely.
if (import.meta.env.DEV && window.location.pathname === "/kitchen-sink") {
  void import("./kitchen-sink/KitchenSinkPage").then(({ KitchenSinkPage }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <KitchenSinkPage />
      </StrictMode>,
    );
  });
} else if (import.meta.env.DEV && import.meta.env.MODE === "mock") {
  void import("./dev/mockGateway").then(render);
} else {
  render();
}
