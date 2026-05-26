import { describe, expect, it } from "vitest";
import {
  AVAILABLE_LAYOUT_PRESETS,
  createLayoutStyleCandidates,
  createLayoutStyleOverviewPrompts,
  createLayoutStylePreviewPrompts,
  reviewLayoutStyleCandidates
} from "../src/server/stages/createLayoutStyleCandidates";
import type { SlideContent } from "../src/shared/workflowSchema";

const slideContents: SlideContent[] = [
  {
    slideId: "slide_1",
    title: "Topic framing",
    bullets: ["Define audience", "State the central claim", "Set the story structure"],
    chartSuggestion: "three-part argument structure",
    speakerNotes: "Explain the overall report line.",
    citationIds: []
  },
  {
    slideId: "slide_2",
    title: "Key findings",
    bullets: ["Evidence supports the conclusion", "Compare different options", "Show main risks"],
    chartSuggestion: "comparison matrix",
    speakerNotes: "Highlight the most important judgment.",
    citationIds: []
  }
];

describe("layout style candidates", () => {
  it("keeps a larger layout preset pool while generating six dynamic previews per run by default", () => {
    expect(AVAILABLE_LAYOUT_PRESETS.length).toBeGreaterThanOrEqual(6);
    expect(new Set(AVAILABLE_LAYOUT_PRESETS.map((preset) => preset.layoutSignature)).size).toBe(AVAILABLE_LAYOUT_PRESETS.length);
  });

  it("keeps semantic typography and content-adaptive visual directions available instead of fixed templates only", () => {
    const signatures = AVAILABLE_LAYOUT_PRESETS.map((preset) => preset.layoutSignature);

    expect(signatures).toContain("semantic-typography-main-word-visual");
    expect(signatures).toContain("source-figure-remix-report-page");
    expect(
      AVAILABLE_LAYOUT_PRESETS.some((preset) =>
        preset.positiveExamples.some((example) => /visual protagonist|semantic|source image/i.test(example))
      )
    ).toBe(true);
  });

  it("creates six different layout/UI candidates inside the same report category", () => {
    const candidates = createLayoutStyleCandidates({
      reportCategory: "executive",
      slideContents
    });

    expect(candidates).toHaveLength(6);
    expect(new Set(candidates.map((item) => item.reportCategory))).toEqual(new Set(["executive"]));
    expect(new Set(candidates.map((item) => item.layoutSignature)).size).toBe(6);
    expect(candidates.every((item) => item.styleContract.includes("executive"))).toBe(true);
    expect(candidates.every((item) => item.displayName.length > 0)).toBe(true);
    expect(candidates.every((item) => item.format.length > 0)).toBe(true);
    expect(candidates.every((item) => item.visualTone.length > 0)).toBe(true);
    expect(candidates.every((item) => item.palette.length > 0)).toBe(true);
    expect(candidates.every((item) => item.layoutPattern.length > 0)).toBe(true);
    expect(candidates.every((item) => item.bestFor.length > 0)).toBe(true);
    expect(candidates.every((item) => item.hardConstraints.some((rule) => rule.includes("same icon family")))).toBe(true);
    expect(candidates.every((item) => item.hardConstraints.some((rule) => rule.includes("no emoji icons")))).toBe(true);
    expect(candidates.every((item) => item.softConstraints.length >= 3)).toBe(true);
    expect(candidates.every((item) => item.negativeExamples.some((example) => example.includes("Do not change the report category")))).toBe(true);
    expect(candidates.every((item) => item.negativeExamples.some((example) => example.includes("only changing colors")))).toBe(true);
  });

  it("gives technical research reports structurally different style choices instead of one pale template family", () => {
    const candidates = createLayoutStyleCandidates({
      reportCategory: "research",
      slideContents
    });

    expect(candidates).toHaveLength(6);
    expect(candidates.map((item) => item.id)).toContain("layout_dark-lab-contrast");
    expect(candidates.map((item) => item.id)).toContain("layout_technical-poster");
    expect(candidates.map((item) => item.id)).toContain("layout_signal-map");
    expect(candidates.some((item) => /charcoal|midnight|dark/i.test(item.palette))).toBe(true);
    expect(candidates.some((item) => /paper|poster/i.test(`${item.name} ${item.palette}`))).toBe(true);
    expect(candidates.some((item) => /flow|signal/i.test(`${item.name} ${item.layoutSignature}`))).toBe(true);
  });

  it("reorders candidates from source signals instead of using a fixed static order", () => {
    const comparisonCandidates = createLayoutStyleCandidates({
      reportCategory: "executive",
      slideContents: [
        {
          slideId: "slide_1",
          title: "方案对比与权衡",
          bullets: ["Compare three options", "Show tradeoff matrix", "Clarify decision criteria"],
          chartSuggestion: "comparison matrix",
          speakerNotes: "Use a matrix to explain decision tradeoffs.",
          citationIds: []
        }
      ]
    });
    const roadmapCandidates = createLayoutStyleCandidates({
      reportCategory: "executive",
      slideContents: [
        {
          slideId: "slide_1",
          title: "下一步路线与里程碑",
          bullets: ["Phase one delivery", "Milestone risk", "Next step plan"],
          chartSuggestion: "roadmap lanes",
          speakerNotes: "Use phased roadmap lanes.",
          citationIds: []
        }
      ]
    });

    expect(comparisonCandidates[0].id).toBe("layout_matrix-decision");
    expect(roadmapCandidates[0].id).toBe("layout_roadmap-lanes");
  });

  it("creates full-page preview prompts for every slide in every candidate", () => {
    const candidates = createLayoutStyleCandidates({
      reportCategory: "executive",
      slideContents
    });
    const prompts = createLayoutStylePreviewPrompts({
      candidates,
      slideContents
    });

    expect(prompts).toHaveLength(candidates.length * slideContents.length);
    expect(prompts.every((prompt) => prompt.aspectRatio === "16:9")).toBe(true);
    expect(prompts.every((prompt) => prompt.renderSize === "1920x1080")).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("Positive examples"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("Negative examples"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("Hard constraints"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("Soft constraints"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("Report category must remain: executive"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("no watermark"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("no AGCPPT logo"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("do not render internal field labels"))).toBe(true);
  });

  it("creates six full-deck overview style preview prompts before final slide generation", () => {
    const candidates = createLayoutStyleCandidates({
      reportCategory: "executive",
      slideContents
    });
    const prompts = createLayoutStyleOverviewPrompts({
      candidates,
      slideContents
    });

    expect(prompts).toHaveLength(6);
    expect(prompts.every((prompt) => prompt.slideId === "deck_overview")).toBe(true);
    expect(prompts.every((prompt) => prompt.aspectRatio === "16:9")).toBe(true);
    expect(prompts.every((prompt) => prompt.renderSize === "1920x1080")).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("full-deck PPT style overview board"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("not one single slide"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("large cover or key slide"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("smaller page thumbnails arranged in reading order"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("Format difference"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("Palette"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("Layout pattern"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("No browser chrome"))).toBe(true);
    expect(prompts.every((prompt) => prompt.negativePrompt.includes("AGCPPT logo"))).toBe(true);
  });

  it("instructs overview previews to adapt visual style to the document instead of using a fixed template", () => {
    const candidates = createLayoutStyleCandidates({
      reportCategory: "research",
      slideContents: [
        {
          slideId: "slide_1",
          title: "GPT-Image2 字体美学与 PPT 生成",
          bullets: ["主题词必须成为视觉主角", "每页根据语义选择字体气质", "提示词需要正反样例约束"],
          chartSuggestion: "semantic typography preview",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });
    const prompts = createLayoutStyleOverviewPrompts({
      candidates,
      slideContents
    });

    expect(prompts.some((prompt) => prompt.prompt.includes("semantic visual protagonist"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("Do not force every topic into the same fixed template"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("positive and negative visual examples"))).toBe(true);
  });

  it("fails review when candidates drift into different report categories or only recolor the same layout", () => {
    const candidates = createLayoutStyleCandidates({
      reportCategory: "executive",
      slideContents
    });

    const review = reviewLayoutStyleCandidates({
      expectedReportCategory: "executive",
      candidates: [
        candidates[0],
        { ...candidates[1], reportCategory: "research" },
        { ...candidates[2], layoutSignature: candidates[0].layoutSignature }
      ]
    });

    expect(review.status).toBe("fail");
    expect(review.issues.some((issue) => issue.message.includes("Report category drift"))).toBe(true);
    expect(review.issues.some((issue) => issue.message.includes("Layout difference is too weak"))).toBe(true);
  });
});
