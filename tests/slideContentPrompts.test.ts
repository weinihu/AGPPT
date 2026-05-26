import { describe, expect, it } from "vitest";
import { createSlideContentPrompts } from "../src/server/stages/createSlideContentPrompts";
import { createSlideVisualPrompts } from "../src/server/stages/createSlideVisualPrompts";
import { generateSlideContent } from "../src/server/stages/generateSlideContent";
import type { ContentChunk, DesignSystem, ResearchPack, SlideStoryboard } from "../src/shared/workflowSchema";

const chunks: ContentChunk[] = [
  {
    id: "chunk_1",
    title: "可编辑交付",
    summary: "AGCPPT 需要把长文拆成可编辑 PPT 图层，而不是整页截图。",
    text: "用户上传文档后，系统先理解材料，再生成每页汇报内容提示词和 AI 绘图提示词。",
    startOffset: 0,
    endOffset: 42,
    importance: "high"
  }
];

const researchPack: ResearchPack = {
  status: "completed",
  query: "editable AI PPT workflow",
  citations: [
    {
      id: "citation_1",
      title: "Editable AI presentation workflow",
      url: "https://example.com/editable-ai-ppt",
      source: "Example",
      summary: "Editable PPT output is more useful than baked screenshots.",
      usablePoint: "用户需要能继续编辑标题、正文、图表和图片素材。"
    }
  ],
  notes: []
};

const storyboards: SlideStoryboard[] = [
  {
    slideId: "slide_1",
    goal: "说明 AGCPPT 的 v2 工作流",
    title: "从文档到可编辑 PPTX",
    sequence: ["文档解析", "内容提示词", "视觉参考图", "可编辑图层"],
    keyMessage: "先生成每页汇报内容提示词，再生成视觉参考并拆成图层。",
    visualExpression: "left report structure, right visual workflow reference",
    speakerNoteDirection: "强调 image2 参考图不是最终 PPT 页面。"
  }
];

const designSystem: DesignSystem = {
  name: "Composable Product System",
  fontFamily: "Aptos",
  titleSize: 30,
  bodySize: 14,
  colors: {
    background: "#F6F8FB",
    surface: "#FFFFFF",
    primary: "#0F4C5C",
    accent: "#22C55E",
    text: "#111827",
    muted: "#64748B"
  },
  spacingRule: "16:9 canvas, clear hierarchy.",
  shapeStyle: "editable panels and dividers",
  imageStyle: "premium product workflow illustration, no readable text"
};

describe("slide content prompts", () => {
  it("creates one report-content prompt per slide before generating slide copy", () => {
    const prompts = createSlideContentPrompts({ chunks, researchPack, storyboards });

    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toMatchObject({
      slideId: "slide_1",
      title: "从文档到可编辑 PPTX",
      sourceChunkIds: ["chunk_1"],
      citationIds: ["citation_1"]
    });
    expect(prompts[0].reportPrompt).toContain("每页汇报内容提示词");
    expect(prompts[0].reportPrompt).toContain("不要直接复制原文");
    expect(prompts[0].constraints).toContain("正文要点 2-4 条，每条不超过 34 个中文字符");
  });

  it("uses report-content prompts as the source for slide copy and visual prompts", () => {
    const contentPrompts = createSlideContentPrompts({ chunks, researchPack, storyboards });
    const slideContents = generateSlideContent({ chunks, researchPack, storyboards, contentPrompts });
    const visualPrompts = createSlideVisualPrompts({ designSystem, storyboards, slideContents, contentPrompts });

    expect(slideContents[0].speakerNotes).toContain("汇报内容提示词");
    expect(slideContents[0].citationIds).toEqual(["citation_1"]);
    expect(visualPrompts[0].prompt).toContain("Report content source title");
    expect(visualPrompts[0].prompt).not.toContain("Report content prompt");
    expect(visualPrompts[0].prompt).toContain("从文档到可编辑 PPTX");
  });

  it("turns source material into report-ready claims instead of process placeholder copy", () => {
    const slideContents = generateSlideContent({
      chunks: [
        {
          id: "chunk_rcc",
          title: "RCC 方法",
          summary: "RCC 通过循环压缩上下文，把长序列信息沉淀成可复用状态，减少重复推理成本。",
          text: "实验结论显示，RCC 在长上下文任务中能够降低 token 开销，并保持关键信息的连续性。",
          startOffset: 0,
          endOffset: 72,
          importance: "high"
        }
      ],
      researchPack,
      storyboards: [
        {
          ...storyboards[0],
          keyMessage: "先说明本页讨论主题，为后续分析建立预期。"
        }
      ],
      contentPrompts: [
        {
          id: "prompt_slide_1",
          slideId: "slide_1",
          title: "RCC 方法如何降低长上下文成本",
          pageGoal: "先说明本页讨论主题",
          reportPrompt: "把 RCC 的机制、成本价值和适用场景整理成可直接汇报的页面要点。",
          sourceChunkIds: ["chunk_rcc"],
          citationIds: ["citation_1"],
          constraints: ["正文要点 2-4 条，每条不超过 34 个中文字符"]
        }
      ]
    });

    expect(slideContents[0].bullets[0]).toContain("RCC");
    expect(slideContents[0].bullets.join(" ")).toContain("降低");
    expect(slideContents[0].bullets.join(" ")).not.toMatch(/先说明本页|为后续|聚焦关键事实|讨论主题/);
  });

  it("does not use markdown headings or outline purposes as slide body bullets", () => {
    const slideContents = generateSlideContent({
      chunks: [
        {
          id: "chunk_product",
          title: "AGCPPT 产品汇报",
          summary: "# AGCPPT 产品汇报",
          text: "# AGCPPT 产品汇报\n\nAGCPPT 将文档解析、内容策划、局部图片生成和 PPTX 原生图层合成串成一条交付链路。",
          startOffset: 0,
          endOffset: 90,
          importance: "high"
        }
      ],
      researchPack,
      storyboards: [
        {
          ...storyboards[0],
          keyMessage: "建立主题认知：AGCPPT 产品汇报"
        }
      ],
      contentPrompts: [
        {
          id: "prompt_slide_1",
          slideId: "slide_1",
          title: "AGCPPT 如何形成可交付 PPTX",
          pageGoal: "建立主题认知：AGCPPT 产品汇报",
          reportPrompt: "提炼 AGCPPT 从文档到可编辑 PPTX 的交付链路。",
          sourceChunkIds: ["chunk_product"],
          citationIds: ["citation_1"],
          constraints: ["正文要点 2-4 条，每条不超过 34 个中文字符"]
        }
      ]
    });

    const body = slideContents[0].bullets.join(" ");

    expect(body).toContain("文档解析");
    expect(body).toContain("PPTX 原生图层");
    expect(body).not.toContain("#");
    expect(body).not.toContain("建立主题认知");
  });

  it("keeps unrelated external research citations out of slide body bullets", () => {
    const slideContents = generateSlideContent({
      chunks: [
        {
          id: "chunk_product",
          title: "AGCPPT 交付链路",
          summary: "AGCPPT 将文档解析、内容策划和 PPTX 原生图层合成串成一条交付链路。",
          text: "最终 PPT 需要保留标题、正文、形状和图片素材的可编辑性。",
          startOffset: 0,
          endOffset: 42,
          importance: "high"
        }
      ],
      researchPack: {
        status: "completed",
        query: "AGCPPT 产品汇报",
        citations: [
          {
            id: "citation_bad",
            title: "游戏账号开通教程",
            url: "https://example.com/game-account",
            source: "Bing",
            summary: "开通账号后返回页面，点击网址进入游戏活动。",
            usablePoint: "可引用观点：开通账号后返回页面，点击网址进入游戏活动。"
          }
        ],
        notes: []
      },
      storyboards,
      contentPrompts: [
        {
          id: "prompt_slide_1",
          slideId: "slide_1",
          title: "AGCPPT 交付链路",
          pageGoal: "说明产品交付链路",
          reportPrompt: "提炼 AGCPPT 的可编辑 PPTX 交付链路。",
          sourceChunkIds: ["chunk_product"],
          citationIds: ["citation_bad"],
          constraints: ["正文要点 2-4 条，每条不超过 34 个中文字符"]
        }
      ]
    });

    const body = slideContents[0].bullets.join(" ");

    expect(body).toContain("PPTX 原生图层");
    expect(body).not.toContain("开通账号");
    expect(body).not.toContain("游戏活动");
  });

  it("splits dense source sentences into short presentation bullets", () => {
    const slideContents = generateSlideContent({
      chunks: [
        {
          id: "chunk_dense",
          title: "AGCPPT 链路",
          summary: "AGCPPT 的目标是把 Word、PDF、Markdown、TXT 等资料转成可编辑的分层 PPTX。系统必须先解析资料，再拆出主题、受众、核心论点和结论。",
          text: "AGCPPT 的目标是把 Word、PDF、Markdown、TXT 等资料转成可编辑的分层 PPTX。系统必须先解析资料，再拆出主题、受众、核心论点和结论。",
          startOffset: 0,
          endOffset: 120,
          importance: "high"
        }
      ],
      researchPack,
      storyboards,
      contentPrompts: [
        {
          id: "prompt_slide_1",
          slideId: "slide_1",
          title: "AGCPPT 链路",
          pageGoal: "说明产品链路",
          reportPrompt: "提炼 AGCPPT 从资料到 PPTX 的核心链路。",
          sourceChunkIds: ["chunk_dense"],
          citationIds: [],
          constraints: ["正文要点 2-4 条，每条不超过 34 个中文字符"]
        }
      ]
    });

    expect(slideContents[0].bullets.length).toBeGreaterThanOrEqual(2);
    expect(slideContents[0].bullets.every((bullet) => bullet.length <= 64)).toBe(true);
    expect(slideContents[0].bullets.join(" ")).toContain("可编辑的分层 PPTX");
    expect(slideContents[0].bullets.join(" ")).toContain("解析资料");
  });
});
