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

// `npm run dev:mock` swaps the gateway for a simulated machine. The DEV check
// lets the build drop this branch and the mock module entirely.
if (import.meta.env.DEV && import.meta.env.MODE === "mock") void import("./dev/mockGateway").then(render);
else render();
