import { describe, expect, it } from "vitest";
import { reviewLogic } from "../src/server/stages/reviewLogic";
import { reviewVisualReferences } from "../src/server/stages/reviewVisualReferences";
import { createSlideVisualPrompts } from "../src/server/stages/createSlideVisualPrompts";
import type { DeckOutline, DesignSystem, ResearchPack, SlideContent, SlideStoryboard } from "../src/shared/workflowSchema";

const outline: DeckOutline = {
  title: "RocketKV 汇报",
  audience: "技术团队",
  thesis: "围绕长上下文推理压缩方案说明设计取舍。",
  slides: [
    {
      slideId: "slide_1",
      section: "方案",
      title: "RocketKV 总体方案",
      purpose: "说明整体方案",
      narrativeLink: "从问题进入方案。"
    }
  ]
};

const researchPack: ResearchPack = {
  status: "completed",
  query: "RocketKV long context inference",
  citations: [
    {
      id: "c1",
      title: "RocketKV paper",
      url: "https://example.com/rocketkv",
      source: "Example",
      summary: "Long context compression reference.",
      usablePoint: "KV Cache compression requires trade-off analysis."
    }
  ],
  notes: []
};

const designSystem: DesignSystem = {
  name: "Research Editorial",
  fontFamily: "Aptos",
  titleSize: 30,
  bodySize: 14,
  colors: {
    background: "#F7F8FA",
    surface: "#FFFFFF",
    primary: "#245B73",
    accent: "#D2875B",
    text: "#17212B",
    muted: "#65717C"
  },
  spacingRule: "16:9 grid with consistent margins.",
  shapeStyle: "quiet editorial cards and thin dividers",
  imageStyle: "clean report page with restrained technical diagrams",
  templateRules: {
    templateCode: "REPORT-MASTER-01",
    brandMark: "No logo or watermark.",
    titleAnchor: "Use the same title position.",
    footerFormat: "No visible footer, page number, template name, or logo.",
    dividerRule: "Use one thin accent divider.",
    punctuation: "Use consistent Chinese punctuation.",
    terminology: ["image2", "PPTX"]
  }
};

const storyboards: SlideStoryboard[] = [
  {
    slideId: "slide_1",
    goal: "Explain the method",
    title: "RocketKV 总体方案",
    sequence: ["problem", "method", "trade-off"],
    keyMessage: "先粗粒度删除，再细粒度筛选。",
    visualExpression: "technical workflow with three balanced cards",
    speakerNoteDirection: "Explain the two-stage method."
  }
];

describe("AGCPPT presentation quality gates", () => {
  it("flags AI-flavored slide copy, emoji icons and generic titles before image2", () => {
    const slideContents: SlideContent[] = [
      {
        slideId: "slide_1",
        title: "主题概览",
        bullets: ["🚀 一键赋能极致体验", "无缝重塑智能化闭环"],
        chartSuggestion: "workflow",
        speakerNotes: "当然，下面是根据你的要求生成的内容。",
        citationIds: []
      }
    ];

    const review = reviewLogic({ outline, slideContents, researchPack });

    expect(review.status).toBe("fail");
    expect(review.issues.map((issue) => issue.id)).toEqual(
      expect.arrayContaining([
        "quality_generic_title_slide_1",
        "quality_emoji_slide_1_bullet_0",
        "quality_ai_slop_slide_1_bullet_0",
        "quality_chat_residue_slide_1_notes"
      ])
    );
  });

  it("requires full-page image2 prompts to include icon, copy and consistency constraints", () => {
    const slideContents: SlideContent[] = [
      {
        slideId: "slide_1",
        title: "RocketKV 总体方案",
        bullets: ["两阶段处理 KV 缓存", "先粗粒度删除，再细粒度筛选"],
        chartSuggestion: "two-stage process",
        speakerNotes: "Explain the method.",
        citationIds: ["c1"]
      }
    ];

    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents,
      layoutStyleCandidate: {
        name: "机制拆解图型",
        reportCategory: "research",
        layoutSignature: "central-mechanism-diagram-side-notes",
        styleContract: "same title lockup, no visible footer and same divider",
        hardConstraints: ["same icon family only", "no emoji icons", "readable 1920x1080 page"],
        softConstraints: ["concise bullets", "balanced whitespace", "simple chart labels"],
        positiveExamples: ["one clear mechanism diagram"],
        negativeExamples: ["no random logos"]
      }
    });

    expect(prompts[0].prompt).toContain("1920x1080");
    expect(prompts[0].prompt).toContain("no emoji icons");
    expect(prompts[0].prompt).toContain("shared style contract");
    expect(prompts[0].prompt).toContain("PPT_MASTER_STYLE_LOCK");
    expect(prompts[0].prompt).toContain("template_id:");
    expect(prompts[0].prompt).toContain("title_anchor:");
    expect(prompts[0].prompt).toContain("palette_roles:");
    expect(prompts[0].prompt).toContain("footer_policy: no visible footer");
    expect(prompts[0].prompt).toContain("same icon family");
    expect(prompts[0].prompt).toContain("Hard constraints from selected layout candidate");
    expect(prompts[0].prompt).toContain("Soft constraints from selected layout candidate");
    expect(prompts[0].prompt).toContain("Use at most three body bullets");
    expect(prompts[0].prompt).toContain("Diagram labels must be short");
    expect(prompts[0].prompt).toContain("Do not add trailing punctuation");
    expect(prompts[0].negativePrompt).toContain("emoji icons");
    expect(prompts[0].negativePrompt).toContain("style drift");
    expect(prompts[0].negativePrompt).toContain("changed title anchor");
    expect(prompts[0].negativePrompt).toContain("AI-flavored slogan");
    expect(prompts[0].negativePrompt).toContain("trailing punctuation");
  });

  it("does not cut mixed Chinese and English diagram labels mid-token", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "RocketKV：两阶段 KV 压缩",
          bullets: ["面向长上下文 LLM 推理加速", "训练无关，降低 KV 缓存压力", "采用两阶段压缩策略"],
          chartSuggestion: "mechanism",
          speakerNotes: "Explain.",
          citationIds: ["c1"]
        }
      ]
    });

    const approvedSection = prompts[0].prompt.match(/Allowed visible text only:[^.]+/)?.[0] ?? "";
    expect(approvedSection).not.toContain("面向长上下文 L");
    expect(approvedSection).not.toContain("面向长上下文LL");
    expect(approvedSection).toContain("长上下文推理");
    expect(approvedSection).toContain("KV缓存压力");
  });

  it("keeps the selected style candidate palette in every full-page image2 prompt without repeating long contracts", () => {
    const slideContents: SlideContent[] = [
      {
        slideId: "slide_1",
        title: "RocketKV 的两阶段压缩思路",
        bullets: ["先做粗粒度永久裁剪", "再做动态稀疏注意力", "共同控制压缩率"],
        chartSuggestion: "two-stage mechanism diagram",
        speakerNotes: "Explain how the two stages work together.",
        citationIds: ["c1"]
      }
    ];

    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents,
      layoutStyleCandidate: {
        name: "Dark lab contrast",
        displayName: "暗色实验室",
        reportCategory: "research",
        format: "深色主视觉 + 发光机制图 + 结论边栏",
        visualTone: "高对比、沉稳、技术发布会感",
        palette: "charcoal and midnight base, crisp white text, cyan signal lines, small violet and lime highlights",
        layoutPattern: "深色全页背景 / 中央机制图 / 右侧结论栏 / 顶部短标题",
        bestFor: "技术论文解读、系统架构、算法机制和工程方案汇报",
        layoutSignature: "dark-lab-mechanism-map-with-verdict-rail",
        styleContract: "x".repeat(1400),
        hardConstraints: Array.from({ length: 10 }, (_, index) => `hard rule ${index} ${"x".repeat(120)}`),
        softConstraints: Array.from({ length: 8 }, (_, index) => `soft rule ${index} ${"y".repeat(120)}`),
        positiveExamples: ["serious technical keynote slide", "clear mechanism diagram"],
        negativeExamples: ["no placeholder text", "no fake metrics", "no random logos", "no watermark"]
      }
    });

    expect(prompts[0].style).toContain("selected candidate palette overrides");
    expect(prompts[0].prompt).toContain("charcoal and midnight base");
    expect(prompts[0].prompt).toContain("This palette is mandatory");
    expect(prompts[0].prompt.length).toBeLessThan(5600);
    expect(prompts[0].prompt).toContain("Style contract summary");
  });

  it("adapts each page from semantic meaning instead of forcing a fixed template", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "RocketKV：长上下文推理压缩方案",
          bullets: ["KV Cache 随上下文增长", "先粗粒度筛选，再细粒度保留", "在压缩率与精度之间平衡"],
          chartSuggestion: "semantic mechanism diagram",
          speakerNotes: "Explain the concept.",
          citationIds: ["c1"]
        }
      ]
    });

    expect(prompts[0].prompt).toContain("Semantic adaptation");
    expect(prompts[0].prompt).toContain("Do not force this slide into a fixed template");
    expect(prompts[0].prompt).toContain("Visual hierarchy must be");
    expect(prompts[0].prompt).toContain("This page must feel specific to this slide");
    expect(prompts[0].prompt).toContain("Single-slide regeneration contract");
  });

  it("fails visual prompt review when prompt quality gates are missing", () => {
    const review = reviewVisualReferences(
      [
        {
          id: "reference_slide_1",
          slideId: "slide_1",
          layerId: "visual-reference",
          status: "generated",
          url: "data:image/png;base64,AA",
          mimeType: "image/png"
        }
      ],
      [
        {
          id: "visual_prompt_slide_1",
          slideId: "slide_1",
          layerId: "visual-reference",
          prompt: "Create a slide with 🚀 icons and a cool AI layout.",
          negativePrompt: "watermark",
          style: "report",
          aspectRatio: "16:9",
          alt: "slide",
          usage: "Whole-page visual"
        }
      ]
    );

    expect(review.status).toBe("fail");
    expect(review.issues.map((issue) => issue.id)).toEqual(
      expect.arrayContaining([
        "visual_prompt_emoji_slide_1",
        "visual_prompt_missing_style_contract_slide_1",
        "visual_prompt_missing_ppt_master_lock_slide_1",
        "visual_prompt_missing_semantic_adaptation_slide_1",
        "visual_prompt_missing_single_slide_contract_slide_1"
      ])
    );
  });
});
