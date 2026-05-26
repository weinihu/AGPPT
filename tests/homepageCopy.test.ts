import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("homepage positioning copy", () => {
  it("frames AGCPPT around composable delivery instead of passive loading feedback", () => {
    const landingSource = readFileSync(resolve(process.cwd(), "src/client/views/LandingPage.tsx"), "utf8");

    expect(landingSource).toContain("可组合 PPTX");
    expect(landingSource).toContain("自动生成可编辑 PPT");
    expect(landingSource).toContain("每页拆成独立图层");
    expect(landingSource).toContain("工作流");
    expect(landingSource).toContain("能力");
    expect(landingSource).toContain("图层级可编辑");
    expect(landingSource).toContain("双重审查");
    expect(landingSource).not.toContain("盯着加载转圈");
    expect(landingSource).not.toContain("AGCPPT · Structured Workflow");
  });

  it("keeps the full workspace visible while generation is running", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");

    // New workspace uses explicit render modes instead of a three-branch shell that can blank out.
    expect(workspaceSource).toContain("resolveWorkspaceRenderMode");
    expect(workspaceSource).toContain('const isInterrupted = renderMode === "interrupted"');
    expect(workspaceSource).toContain('"stage-area"');
    expect(workspaceSource).not.toContain("<dialog");
    expect(workspaceSource).not.toContain("preview-modal");
  });

  it("defaults core GPT content planning on while keeping it user-controllable", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");
    const setupSource = readFileSync(resolve(process.cwd(), "src/client/components/GenerationSetupForm.tsx"), "utf8");

    expect(workspaceSource).toContain("const [refineWithOpenAI, setRefineWithOpenAI] = useState(true);");
    expect(setupSource).toContain("文案润色与结构整理");
    expect(setupSource).toContain("生成页面预览图");
  });

  it("keeps the homepage quick form as an optional PPT prompt instead of default source text", () => {
    const landingSource = readFileSync(resolve(process.cwd(), "src/client/views/LandingPage.tsx"), "utf8");

    expect(landingSource).not.toContain("const sampleText");
    expect(landingSource).toContain('useState("")');
    expect(landingSource).toContain("GenerationSetupForm");
    expect(landingSource).not.toContain("<label>文本内容</label>");
    expect(landingSource).not.toContain("isTextPreviewable");
  });

  it("reuses the same generation setup component on homepage and workspace", () => {
    const landingSource = readFileSync(resolve(process.cwd(), "src/client/views/LandingPage.tsx"), "utf8");
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");
    const sharedSource = readFileSync(resolve(process.cwd(), "src/client/components/GenerationSetupForm.tsx"), "utf8");

    expect(landingSource).toContain("<GenerationSetupForm");
    expect(workspaceSource).toContain("<GenerationSetupForm");
    expect(sharedSource).toContain("PPT_TYPE_OPTIONS");
    expect(sharedSource).toContain("DETAIL_REQUIREMENT_OPTIONS");
    expect(landingSource).not.toContain("PROMPT_PRESETS");
    expect(landingSource).not.toContain("STYLE_OPTIONS");
    expect(workspaceSource).not.toContain("PPT_TYPE_OPTIONS = [");
    expect(workspaceSource).not.toContain("DETAIL_REQUIREMENT_OPTIONS = [");
  });

  it("keeps a visible app error boundary instead of allowing a blank React root", () => {
    const mainSource = readFileSync(resolve(process.cwd(), "src/client/main.tsx"), "utf8");
    const boundarySource = readFileSync(resolve(process.cwd(), "src/client/components/AppErrorBoundary.tsx"), "utf8");

    expect(mainSource).toContain("AppErrorBoundary");
    expect(boundarySource).toContain("页面遇到问题");
    expect(boundarySource).toContain("window.location.reload");
  });
});
