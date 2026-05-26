import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createInitialWorkflowRun } from "../src/shared/workflowSchema";
import { getCustomerProgressSummary, getProgressiveDeckFocusIndex, getSlideCustomerPreview } from "../src/client/workflowView";

describe("customer-facing workspace", () => {
  it("summarizes generation by customer outcomes instead of raw backend artifacts", () => {
    const run = createInitialWorkflowRun({
      inputName: "proposal.md",
      slideCount: 5,
      style: "product"
    });
    run.stages[0].status = "completed";
    run.stages[1].status = "completed";
    run.stages[2].status = "completed";
    run.stages[3].status = "completed";
    run.stages[4].status = "completed";
    run.stages[5].status = "running";
    run.currentStageId = "create-storyboards";

    const summary = getCustomerProgressSummary(run);

    expect(summary.phaseCards.map((phase) => phase.label)).toEqual([
      "整理资料",
      "\u89c4\u5212\u9875\u9762",
      "选择风格",
      "生成页面预览",
      "检查修改",
      "导出 PPT"
    ]);
    expect(summary.currentLabel).toBe("\u6b63\u5728\u89c4\u5212\u9875\u9762");
    expect(summary.completedPhaseCount).toBe(1);
    expect(summary.totalPhaseCount).toBe(6);
  });

  it("uses each slide visual reference image as the primary in-progress preview when image2 has produced it", () => {
    const run = createInitialWorkflowRun({
      inputName: "proposal.md",
      slideCount: 5,
      style: "product"
    });
    run.artifacts.slideContents = [
      {
        slideId: "slide_1",
        title: "方案价值：稳定交付高质量演示文稿",
        bullets: ["聚焦可编辑 PPTX", "保持页面层级", "可局部返工"],
        chartSuggestion: "用三段式价值图呈现",
        speakerNotes: "说明为什么不能把整页烘焙成图片。",
        citationIds: []
      }
    ];
    run.artifacts.slideVisualReferences = [
      {
        id: "ref_1",
        slideId: "slide_1",
        layerId: "visual-reference",
        status: "generated",
        url: "data:image/png;base64,AA",
        mimeType: "image/png"
      }
    ];

    const preview = getSlideCustomerPreview(run, 0);

    expect(preview).toMatchObject({
      slideId: "slide_1",
      title: "方案价值：稳定交付高质量演示文稿",
      previewKind: "visual-reference",
      imageUrl: "data:image/png;base64,AA"
    });
  });

  it("moves the selected preview to the newest slide that received visual or image progress", () => {
    const run = createInitialWorkflowRun({
      inputName: "proposal.md",
      slideCount: 5,
      style: "product"
    });
    run.artifacts.slideVisualReferences = [
      { id: "ref_1", slideId: "slide_1", layerId: "visual-reference", status: "generated", url: "data:image/png;base64,AA" },
      { id: "ref_2", slideId: "slide_2", layerId: "visual-reference", status: "generating" },
      { id: "ref_3", slideId: "slide_3", layerId: "visual-reference", status: "pending" }
    ];

    expect(getProgressiveDeckFocusIndex(run, 0, "slideVisualReferences")).toBe(1);

    run.artifacts.generatedAssets = [
      { id: "asset_1", slideId: "slide_1", layerId: "image", status: "generated", url: "data:image/png;base64,AA" },
      { id: "asset_2", slideId: "slide_2", layerId: "image", status: "generated", url: "data:image/png;base64,BB" },
      { id: "asset_3", slideId: "slide_3", layerId: "image", status: "generating" }
    ];

    expect(getProgressiveDeckFocusIndex(run, 0, "generatedAssets")).toBe(2);
  });

  it("keeps diagnostics available but removes the raw artifact matrix from the main canvas", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");
    const feedbackSource = readFileSync(resolve(process.cwd(), "src/client/components/WorkflowFeedback.tsx"), "utf8");
    const intermediateSource = readFileSync(resolve(process.cwd(), "src/client/components/IntermediateCanvas.tsx"), "utf8");

    // Workspace should not expose raw artifact matrix to customers
    expect(workspaceSource).not.toContain("<ArtifactProgressGrid run={workflowRun} />");
    // Feedback component still has customer-delivery-panel for reuse
    expect(feedbackSource).toContain("customer-delivery-panel");
    // IntermediateCanvas still uses customer preview logic
    expect(intermediateSource).toContain("getSlideCustomerPreview");
    expect(intermediateSource).toContain("slide-visual-reference-preview");
  });

  it("renders progressive slide previews while generation is still running", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");

    expect(workspaceSource).toContain("CustomerDeliveryPanel");
    expect(workspaceSource).toContain('const isLoadingLive = renderMode === "loading-live"');
    expect(workspaceSource).toContain("{isLoadingLive && workflowRun && (");
    expect(workspaceSource).toContain("<IntermediateCanvas");
    expect(workspaceSource).toContain("ws-live-generation");
    expect(workspaceSource).toContain('const isInterrupted = renderMode === "interrupted"');
    expect(workspaceSource).toContain("ws-live-generation--interrupted");
    expect(workspaceSource).not.toContain("loading && !hasResult && (");
  });

  it("keeps realtime debug visible in the right panel and supports custom slide counts", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");
    const setupSource = readFileSync(resolve(process.cwd(), "src/client/components/GenerationSetupForm.tsx"), "utf8");

    expect(workspaceSource).toContain("DebugStatusPanel");
    expect(workspaceSource).toContain("ws-debug-panel");
    expect(workspaceSource).toContain("progressMessages");
    expect(setupSource).toContain('type="number"');
    expect(setupSource).toContain("setup-page-custom");
  });

  it("uses report-ready page count choices instead of bare number buttons", () => {
    const setupSource = readFileSync(resolve(process.cwd(), "src/client/components/GenerationSetupForm.tsx"), "utf8");

    expect(setupSource).toContain("3页");
    expect(setupSource).toContain("5页");
    expect(setupSource).toContain("8页");
    expect(setupSource).toContain("10页");
    expect(setupSource).toContain("自定义");
    expect(setupSource).toContain("同一汇报用途下会生成 6 套风格预览");
    expect(setupSource).not.toContain("短汇报");
    expect(setupSource).not.toContain("常规汇报");
    expect(setupSource).not.toContain("完整分析");
    expect(setupSource).not.toContain("详细汇报");
  });

  it("uses an empty optional PPT generation prompt instead of default source text", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");
    const setupSource = readFileSync(resolve(process.cwd(), "src/client/components/GenerationSetupForm.tsx"), "utf8");

    expect(workspaceSource).not.toContain("const sampleText");
    expect(workspaceSource).toContain('useState("")');
    expect(setupSource).toContain("补充说明");
    expect(workspaceSource).toContain("PPT_TYPE_OPTIONS");
    expect(setupSource).toContain("高管决策");
    expect(setupSource).toContain("技术汇报");
    expect(setupSource).toContain("融资路演");
    expect(setupSource).toContain("经营复盘");
    expect(setupSource).toContain("销售提案");
    expect(setupSource).toContain("项目复盘");
    expect(setupSource).toContain("学术答辩");
    expect(setupSource).toContain("数据分析");
    expect(setupSource).not.toContain("<label>文本内容</label>");
  });

  it("separates PPT type from detailed generation requirements and builds a structured prompt", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");
    const setupSource = readFileSync(resolve(process.cwd(), "src/client/components/GenerationSetupForm.tsx"), "utf8");

    expect(setupSource).toContain("DETAIL_REQUIREMENT_OPTIONS");
    expect(setupSource).toContain("汇报用途");
    expect(setupSource).toContain("生成偏好");
    expect(workspaceSource).toContain("buildStructuredGenerationPrompt");
    expect(workspaceSource).toContain("selectedRequirementIds");
    expect(setupSource).toContain("汇报用途：");
    expect(setupSource).toContain("生成偏好：");
    expect(setupSource).toContain("补充说明：");
    expect(workspaceSource).not.toContain("PROMPT_PRESETS");
    expect(workspaceSource).not.toContain("applyPromptPreset");
  });

  it("keeps expanded generation preferences in a stable full-width area", () => {
    const setupSource = readFileSync(resolve(process.cwd(), "src/client/components/GenerationSetupForm.tsx"), "utf8");
    const componentsCss = readFileSync(resolve(process.cwd(), "src/client/styles/components.css"), "utf8");

    expect(setupSource).toContain("setup-field--requirements");
    expect(componentsCss).toContain(".setup-field--requirements{grid-column:1/-1");
    expect(componentsCss).toContain(".setup-requirement-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(116px,1fr))");
    expect(componentsCss).toContain("max-height:112px");
    expect(componentsCss).toContain("overflow-y:auto");
  });

  it("keeps the PPT type picker compact when more presentation types are added", () => {
    const setupSource = readFileSync(resolve(process.cwd(), "src/client/components/GenerationSetupForm.tsx"), "utf8");
    const componentsCss = readFileSync(resolve(process.cwd(), "src/client/styles/components.css"), "utf8");

    expect(setupSource).toContain("vision-keynote");
    expect(setupSource).toContain("implementation-plan");
    expect(setupSource).toContain("research-reading");
    expect(componentsCss).toContain(".setup-type-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr))");
    expect(componentsCss).toContain("max-height:126px");
    expect(componentsCss).toContain("overflow-y:auto");
  });

  it("keeps only one result download action and explains page preview generation without internal API wording", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");

    expect(workspaceSource).not.toContain("ws-nav__download");
    expect(workspaceSource).not.toContain("image2 renders the complete page");
    expect(workspaceSource).toContain("系统会先生成每页完整预览图");
  });

  it("lets users choose a generated style by clicking the whole preview card", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");
    const workspaceCss = readFileSync(resolve(process.cwd(), "src/client/styles/workspace.css"), "utf8");

    expect(workspaceSource).toContain('role={canSelect ? "button" : undefined}');
    expect(workspaceSource).toContain("handleChooseCandidate");
    expect(workspaceSource).toContain("ws-layout-choice-card__select-badge");
    expect(workspaceSource).toContain('status: "running"');
    expect(workspaceCss).toContain(".ws-layout-choice-card.ready{cursor:pointer");
    expect(workspaceCss).toContain(".ws-layout-choice-card__select-badge");
  });

  it("lets users regenerate the current slide with a slide-specific prompt", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");

    expect(workspaceSource).toContain("ws-slide-revision");
    expect(workspaceSource).toContain("修改这一页");
    expect(workspaceSource).toContain("重新生成这一页");
    expect(workspaceSource).toContain("visual-reference/regenerate");
  });

  it("uses plain customer-facing copy for live progress instead of internal workflow terms", () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), "src/client/views/WorkspacePage.tsx"), "utf8");
    const feedbackSource = readFileSync(resolve(process.cwd(), "src/client/components/WorkflowFeedback.tsx"), "utf8");
    const workflowViewSource = readFileSync(resolve(process.cwd(), "src/client/workflowView.ts"), "utf8");

    expect(workspaceSource).toContain("正在整理你的资料");
    expect(workspaceSource).toContain("正在生成，完成一页就显示一页");
    expect(workspaceSource).toContain("生成进度");
    expect(feedbackSource).toContain("当前进度");
    expect(workflowViewSource).toContain("正在生成每一页的完整预览图，完成一页就会显示一页。");
    expect(feedbackSource).toContain("formatCustomerPhaseLabel");
    expect(feedbackSource).not.toContain("{phase.completed}/{phase.total}");
    expect(workspaceSource).not.toContain("当前执行代理");
    expect(workspaceSource).not.toContain("实时调试");
    expect(workspaceSource).not.toContain("当前工作流没有可下载 PPTX");
    expect(feedbackSource).not.toContain("当前交付状态");
    expect(feedbackSource).not.toContain("image2 生成失败");
  });

  it("keeps the creation form submit action visible in the first viewport on desktop", () => {
    const workspaceCss = readFileSync(resolve(process.cwd(), "src/client/styles/workspace.css"), "utf8");
    const componentsCss = readFileSync(resolve(process.cwd(), "src/client/styles/components.css"), "utf8");

    expect(workspaceCss).toContain(".ws-input-card{width:100%;max-width:1180px");
    expect(componentsCss).toContain(".generation-setup-form{display:grid");
    expect(componentsCss).toContain("grid-template-columns:minmax(0,1fr) minmax(340px,.76fr)");
    expect(componentsCss).toContain(".setup-submit{grid-column:1/-1");
    expect(componentsCss).toContain(".setup-field--supplement");
  });
});
