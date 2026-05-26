import { useEffect, useRef, useState } from "react";
import { LandingPage } from "./views/LandingPage";
import { WorkspacePage } from "./views/WorkspacePage";
import type { GenerationMode } from "../shared/schema";

export type AppRoute = "home" | "workspace";

export interface GenerationRequest {
  text: string;
  file: File | null;
  slideCount: number;
  slideCountMode: "auto" | "manual";
  style: string;
  generationMode?: GenerationMode;
  pptTypeId?: string;
  requirementIds?: string[];
  refineWithOpenAI: boolean;
  generateImages: boolean;
  pauseForLayoutChoice?: boolean;
}

function getCurrentRoute(): AppRoute {
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/workspace")) {
    return "workspace";
  }
  return "home";
}

export function App() {
  const [route, setRoute] = useState<AppRoute>(getCurrentRoute);
  const pendingRequest = useRef<GenerationRequest | null>(null);

  useEffect(() => {
    const handlePopState = () => setRoute(getCurrentRoute());
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  function navigate(nextRoute: AppRoute) {
    const nextPath = nextRoute === "workspace" ? "/workspace" : "/";
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, "", nextPath);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0 });
  }

  function handleStartGeneration(req: GenerationRequest) {
    pendingRequest.current = req;
    navigate("workspace");
  }

  if (route === "workspace") {
    const initial = pendingRequest.current;
    pendingRequest.current = null;
    return <WorkspacePage onNavigate={navigate} initialRequest={initial} />;
  }

  return <LandingPage onNavigate={navigate} onStartGeneration={handleStartGeneration} />;
}
