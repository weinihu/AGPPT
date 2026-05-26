import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import "./styles/tokens.css";
import "./styles/components.css";
import "./styles/landing.css";
import "./styles/landing-form.css";
import "./styles/landing-sections.css";
import "./styles/workspace.css";
import "./styles/skeleton.css";
import "./styles/hover.css";

createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
);
