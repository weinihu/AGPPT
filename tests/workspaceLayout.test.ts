import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("workspace embedded preview layout", () => {
  it("keeps the slide canvas embedded in the workspace instead of behaving like a blocking overlay", () => {
    const css = readFileSync(resolve(process.cwd(), "src/client/styles/workspace.css"), "utf8");

    // The stage-area should exist and be grid-based for slide canvas embedding.
    expect(css).toContain(".ws-canvas-wrap .stage-area{min-height:clamp(420px,60vh,760px)");
    expect(css).toContain("overflow:auto");
    expect(css).toContain(".ws-canvas-wrap{display:grid;place-items:start center");
    expect(css).toContain("#root>.ws{display:block");
    expect(css).not.toContain("max-height:min(70vh,680px)");

    // Slide canvas should be position:relative, never fixed
    const slideCanvasRule = css.match(/\.slide-canvas\{[^}]+\}/)?.[0] ?? "";
    expect(slideCanvasRule).toContain("position:relative");
    expect(slideCanvasRule).toContain("width:min(100%,1080px)");
    expect(slideCanvasRule).not.toContain("position:fixed");
  });

  it("keeps the initial loading styles scoped so they cannot shrink the hydrated workspace", () => {
    const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");

    expect(html).not.toContain("#root > div");
    expect(html).toContain(".boot-shell");
  });

  it("uses a wide two-column idle workspace so upload settings and submit remain visible together", () => {
    const css = readFileSync(resolve(process.cwd(), "src/client/styles/workspace.css"), "utf8");
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");
    const setupSource = readFileSync(resolve(process.cwd(), "src/client/components/GenerationSetupForm.tsx"), "utf8");

    expect(workspaceSource).toContain("ws-input-shell");
    expect(workspaceSource).toContain("ws-input-side");
    expect(css).toContain(".ws-input-shell");
    expect(css).toContain("grid-template-columns:minmax(0,1fr) minmax(320px,360px)");
    expect(css).toContain("min-height:calc(100vh - 56px)");
    expect(css).toContain(".ws-input-card{width:100%;max-width:none");
    expect(css).toContain(".setup-upload{");
    expect(css).toContain("min-height:64px");
    expect(css).toContain(".setup-field textarea{");
    expect(css).toContain("height:70px");
    expect(setupSource).toContain(">推荐<");
  });

  it("does not let hover highlighting reorder slide layers or crop full-page images", () => {
    const hoverCss = readFileSync(resolve(process.cwd(), "src/client/styles/hover.css"), "utf8");
    const workspaceCss = readFileSync(resolve(process.cwd(), "src/client/styles/workspace.css"), "utf8");
    const slideCanvasSource = readFileSync(resolve(process.cwd(), "src/client/components/SlideCanvas.tsx"), "utf8");

    expect(hoverCss).not.toContain("z-index");
    expect(hoverCss).not.toContain("!important");
    expect(workspaceCss).toContain(".layer-image--page");
    expect(workspaceCss).toContain("object-fit:contain");
    expect(slideCanvasSource).toContain("isPageImageLayer");
  });
});
