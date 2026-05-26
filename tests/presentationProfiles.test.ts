import { describe, expect, it } from "vitest";
import {
  PPT_TYPE_OPTIONS,
  buildStructuredGenerationPrompt,
  buildPresentationProfile
} from "../src/client/components/GenerationSetupForm";
import { createLayoutStyleCandidates, createLayoutStyleOverviewPrompts } from "../src/server/stages/createLayoutStyleCandidates";
import { createSlideContentPrompts } from "../src/server/stages/createSlideContentPrompts";
import type { ContentChunk, ResearchPack, SlideContent, SlideStoryboard } from "../src/shared/workflowSchema";

const technicalType = PPT_TYPE_OPTIONS.find((option) => option.id === "technical-report")!;
const roadshowType = PPT_TYPE_OPTIONS.find((option) => option.id === "fundraising-roadshow")!;

const slideContents: SlideContent[] = [
  {
    slideId: "slide_1",
    title: "长上下文推理瓶颈",
    bullets: ["KV Cache 线性增长", "推理吞吐下降", "显存开销上升"],
    chartSuggestion: "机制解释图",
    speakerNotes: "说明机制、限制和改进方向。",
    citationIds: []
  }
];

const storyboard: SlideStoryboard = {
  slideId: "slide_1",
  goal: "解释技术问题与机制",
  title: "长上下文推理瓶颈",
  sequence: ["问题", "机制", "影响"],
  keyMessage: "KV Cache 是长上下文推理的主要瓶颈。",
  visualExpression: "机制图",
  speakerNoteDirection: "解释背景和机制。"
};

const chunk: ContentChunk = {
  id: "chunk_1",
  title: "KV Cache",
  summary: "长上下文推理会放大 KV Cache 显存压力。",
  text: "KV Cache grows with sequence length and increases memory pressure.",
  sourceRange: "1-2",
  importance: "high"
};

const researchPack: ResearchPack = {
  status: "completed",
  query: "KV Cache",
  citations: []
};

describe("presentation profiles", () => {
  it("separates report type from content density and visual strategy", () => {
    expect(technicalType.contentDensity).toBe("explanatory");
    expect(technicalType.textStrategy).toContain("必要解释");
    expect(technicalType.visualStrategy).toContain("机制");

    expect(roadshowType.contentDensity).toBe("visual-led");
    expect(roadshowType.textStrategy).toContain("大标题");
    expect(roadshowType.visualStrategy).toContain("舞台感");
  });

  it("puts the selected presentation profile into the customer prompt", () => {
    const prompt = buildStructuredGenerationPrompt({
      freeText: "重点讲清楚技术路线和风险。",
      pptType: technicalType,
      requirementIds: ["citation-strict"]
    });

    expect(prompt).toContain("页面表达策略");
    expect(prompt).toContain("文字密度：解释型");
    expect(prompt).toContain("技术汇报允许保留必要解释");
    expect(prompt).toContain("机制图、架构图、流程图");
  });

  it("passes the profile into layout candidates and preview prompts", () => {
    const presentationProfile = buildPresentationProfile(technicalType);
    const candidates = createLayoutStyleCandidates({
      reportCategory: "research",
      slideContents,
      presentationProfile
    });
    const prompts = createLayoutStyleOverviewPrompts({
      candidates,
      slideContents,
      presentationProfile
    });

    expect(candidates.every((candidate) => candidate.contentDensity === "explanatory")).toBe(true);
    expect(candidates.every((candidate) => candidate.textImageBalance.includes("技术汇报允许保留必要解释"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("Content density strategy: explanatory"))).toBe(true);
    expect(prompts.every((prompt) => prompt.prompt.includes("Text-image balance"))).toBe(true);
  });

  it("passes the profile into per-slide content prompts", () => {
    const prompts = createSlideContentPrompts({
      chunks: [chunk],
      researchPack,
      storyboards: [storyboard],
      presentationProfile: buildPresentationProfile(technicalType)
    });

    expect(prompts[0].reportPrompt).toContain("页面表达策略");
    expect(prompts[0].reportPrompt).toContain("技术汇报允许保留必要解释");
    expect(prompts[0].constraints).toContain("技术页允许保留必要背景、机制、路径和限制说明，但必须用短段或结构化图解承载。");
  });
});
