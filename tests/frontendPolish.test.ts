import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("restrained premium frontend direction", () => {
  it("uses a product-first landing hero without continuous decorative animation", () => {
    const landingSource = readFileSync(resolve(process.cwd(), "src/client/views/LandingPage.tsx"), "utf8");
    const landingCss = readFileSync(resolve(process.cwd(), "src/client/styles/landing.css"), "utf8");

    expect(landingSource).toContain("lp-hero__visual");
    expect(landingSource).not.toContain("ParticleField");
    expect(landingSource).not.toContain("requestAnimationFrame");
    // setInterval is allowed for workflow timeline auto-cycling
    expect(landingCss).not.toContain("lp-particles");
    expect(landingCss).not.toContain("lp-orb");
  });

  it("keeps anchor navigation and reduced-motion behavior product-grade", () => {
    const landingCss = readFileSync(resolve(process.cwd(), "src/client/styles/landing.css"), "utf8");
    const componentCss = readFileSync(resolve(process.cwd(), "src/client/styles/components.css"), "utf8");

    expect(landingCss).toContain("scroll-padding-top:80px");
    expect(componentCss).toContain("scroll-padding-top:80px");
    expect(componentCss).toContain("transition:none!important");
  });

  it("summarizes workflow progress by phases before exposing detailed stage dots", () => {
    const feedbackSource = readFileSync(resolve(process.cwd(), "src/client/components/WorkflowFeedback.tsx"), "utf8");

    // WorkflowFeedback still organizes progress by customer-facing phases
    expect(feedbackSource).toContain("workflowPhases");
    expect(feedbackSource).toContain("phase-strip");
    // No raw 20-column grid exposed
    expect(feedbackSource).not.toContain("repeat(20,minmax(18px,1fr))");
  });

  it("uses a modern automation palette instead of a one-note purple surface", () => {
    const tokensCss = readFileSync(resolve(process.cwd(), "src/client/styles/tokens.css"), "utf8");

    expect(tokensCss).toContain("--color-ink:");
    expect(tokensCss).toContain("--color-automation:");
    expect(tokensCss).toContain("--color-bg: #fbfaf7");
    expect(tokensCss).toContain("--gradient-accent-btn: linear-gradient(135deg, #745cf4 0%, #18a99b 100%)");
    expect(tokensCss).toContain("--gradient-warm:");
    expect(tokensCss).not.toContain("--gradient-accent-btn: linear-gradient(135deg, #635bff 0%, #7c3aed 100%)");
    expect(tokensCss).not.toContain("--gradient-accent-btn: linear-gradient(135deg, #0f172a 0%, #2563eb 46%, #14b8a6 100%)");
  });

  it("keeps page count controls readable on narrow viewports", () => {
    const workspaceCss = readFileSync(resolve(process.cwd(), "src/client/styles/workspace.css"), "utf8");
    const componentCss = readFileSync(resolve(process.cwd(), "src/client/styles/components.css"), "utf8");

    expect(workspaceCss).toContain(".ws-inline-options{display:grid");
    expect(workspaceCss).toContain(".ws-pills--compact{display:grid");
    expect(workspaceCss).toContain("grid-template-columns:repeat(3,minmax(0,1fr))");
    expect(componentCss).toContain(".setup-inline-options{display:grid");
    expect(componentCss).toContain(".setup-pills{display:grid");
    expect(componentCss).toContain(".setup-pills{grid-template-columns:repeat(3,minmax(0,1fr))}");
  });

  it("keeps the workspace creation form compact enough for the first viewport", () => {
    const workspaceCss = readFileSync(resolve(process.cwd(), "src/client/styles/workspace.css"), "utf8");

    expect(workspaceCss).toContain(".ws-input-card .generation-setup-form{grid-template-columns:minmax(0,1.05fr) minmax(320px,.9fr)");
    expect(workspaceCss).toContain(".ws-input-card .setup-field--supplement .setup-active-type-note{display:none}");
    expect(workspaceCss).toContain(".ws-input-card .setup-field textarea{height:52px");
    expect(workspaceCss).toContain(".ws-input-card .setup-submit{height:44px}");
    expect(workspaceCss).toContain(".ws-input-card .generation-setup-form{grid-template-columns:1fr}");
  });

  it("keeps the landing creation area dominant without duplicate floating hero CTAs", () => {
    const landingSource = readFileSync(resolve(process.cwd(), "src/client/views/LandingPage.tsx"), "utf8");
    const landingFormCss = readFileSync(resolve(process.cwd(), "src/client/styles/landing-form.css"), "utf8");

    expect(landingSource).not.toContain('className="lp-hero__actions"');
    expect(landingFormCss).toContain(".lp-create__inner{display:grid");
    expect(landingFormCss).not.toContain("margin-top:clamp(-");
    expect(landingFormCss).toContain("grid-template-columns:minmax(720px,1fr) minmax(300px,360px)");
    expect(landingFormCss).toContain("align-items:start");
    expect(landingFormCss).toContain(".lp-create__form-wrap {\n  order:1");
    expect(landingFormCss).toContain(".lp-create__preview{display:grid");
    expect(landingFormCss).toContain("min-height:0");
    expect(landingFormCss).toContain(".lp-window{height:auto");
    expect(landingFormCss).toContain(".lp-create .setup-field--supplement .setup-active-type-note{display:none}");
  });

  it("keeps customer-facing copy away from generic AI marketing phrases", () => {
    const landingSource = readFileSync(resolve(process.cwd(), "src/client/views/LandingPage.tsx"), "utf8");
    const setupSource = readFileSync(resolve(process.cwd(), "src/client/components/GenerationSetupForm.tsx"), "utf8");
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");
    const visibleSource = [landingSource, setupSource, workspaceSource].join("\n");

    expect(visibleSource).not.toContain("文档一键变为");
    expect(visibleSource).not.toContain("AI 自动完成剩余工作");
    expect(visibleSource).not.toContain("全自动演示文稿");
    expect(visibleSource).not.toContain("盯着加载转圈");
    expect(setupSource).toContain("文案润色与结构整理");
    expect(setupSource).toContain("推荐页数");
  });

  it("uses product-grade icons and removes AI-flavored landing claims", () => {
    const landingSource = readFileSync(resolve(process.cwd(), "src/client/views/LandingPage.tsx"), "utf8");
    const setupSource = readFileSync(resolve(process.cwd(), "src/client/components/GenerationSetupForm.tsx"), "utf8");
    const inspectorSource = readFileSync(resolve(process.cwd(), "src/client/components/InspectorPanels.tsx"), "utf8");
    const visibleSource = [landingSource, setupSource, inspectorSource].join("\n");

    expect(visibleSource).not.toContain("Sparkles");
    expect(visibleSource).not.toContain("WandSparkles");
    expect(visibleSource).not.toContain("免费使用");
    expect(visibleSource).not.toContain("智能创作之旅");
    expect(visibleSource).not.toContain("黑盒等待");
    expect(landingSource).toContain("Presentation");
    expect(landingSource).toContain("Route");
    expect(setupSource).toContain("Presentation");
    expect(inspectorSource).toContain("RefreshCw");
  });

  it("shows a live refresh cue while slides are being generated", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");
    const workspaceCss = readFileSync(resolve(process.cwd(), "src/client/styles/workspace.css"), "utf8");

    expect(workspaceSource).toContain("ws-live-refresh");
    expect(workspaceSource).toContain("预览实时更新");
    expect(workspaceSource).toContain("ws-live-canvas-card--refreshing");
    expect(workspaceCss).toContain("@keyframes live-refresh-sweep");
  });
});
