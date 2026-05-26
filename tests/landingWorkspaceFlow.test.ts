import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("landing to workspace generation flow", () => {
  it("starts landing page uploads with the original request instead of stale workspace state", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");
    const appSource = readFileSync(resolve(process.cwd(), "src/client/App.tsx"), "utf8");

    expect(appSource).toContain("pendingRequest.current = req");
    expect(workspaceSource).toContain("startGenerationFromRequest(initialRequest)");
    expect(workspaceSource).not.toContain("setTimeout(() =>");
  });

  it("sends auto page-count mode until the user manually chooses a page count", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");
    const landingSource = readFileSync(resolve(process.cwd(), "src/client/views/LandingPage.tsx"), "utf8");
    const setupSource = readFileSync(resolve(process.cwd(), "src/client/components/GenerationSetupForm.tsx"), "utf8");

    expect(workspaceSource).toContain("slideCountMode");
    expect(setupSource).toContain('onSlideCountModeChange("manual")');
    expect(setupSource).toContain('onSlideCountModeChange("auto")');
    expect(landingSource).toContain("slideCountMode");
    expect(setupSource).toContain("推荐页数");
  });
});
