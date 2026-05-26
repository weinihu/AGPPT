import { describe, expect, it } from "vitest";
import { buildSlideContentRequest, normalizeSlideContentResponse } from "../src/server/services/openaiSlideContent";
import { ContentChunk, ResearchPack, SlideContent, SlideStoryboard } from "../src/shared/workflowSchema";

describe("OpenAI slide content generation", () => {
  it("builds a compact JSON-only request for per-slide PPT content", () => {
    const request = buildSlideContentRequest(
      {
        chunks: [chunk()],
        researchPack: researchPack(),
        storyboards: [storyboard()],
        seedContents: [seedContent()]
      },
      "gpt-5.4"
    );
    const serialized = JSON.stringify(request);

    expect(request.model).toBe("gpt-5.4");
    expect(serialized).toContain("只输出 JSON 数组");
    expect(serialized).toContain("bullets 为 2-4 条");
    expect(serialized).toContain("seedContents");
    expect(serialized).not.toContain("base64");
    expect(serialized).not.toContain("assetUrl");
  });

  it("normalizes GPT output back to seed slide order and allowed citations", () => {
    const secondSeed = {
      ...seedContent(),
      slideId: "slide_2",
      title: "可编辑图层",
      bullets: ["标题层", "正文层", "图片素材层"],
      citationIds: ["citation_1"]
    };

    const normalized = normalizeSlideContentResponse(
      [
        {
          slideId: "slide_2",
          title: "  第二页 GPT 标题  ",
          bullets: [" 重新组织叙事顺序 ", "过滤无效引用", "避免长段落", "保留可编辑层", "多余要点会被截断"],
          chartSuggestion: "分层结构图",
          speakerNotes: "说明第二页。",
          citationIds: ["citation_1", "missing_citation"]
        },
        {
          slideId: "slide_1",
          title: "第一页 GPT 标题",
          bullets: ["只保留短要点", "可进入 PPTX 合成"],
          chartSuggestion: "流程图",
          speakerNotes: "说明第一页。",
          citationIds: ["missing_citation"]
        }
      ],
      {
        chunks: [chunk()],
        researchPack: researchPack(),
        storyboards: [storyboard()],
        seedContents: [seedContent(), secondSeed]
      }
    );

    expect(normalized).toHaveLength(2);
    expect(normalized.map((item) => item.slideId)).toEqual(["slide_1", "slide_2"]);
    expect(normalized[0].title).toBe("第一页 GPT 标题");
    expect(normalized[0].citationIds).toEqual(["citation_1"]);
    expect(normalized[1].bullets).toEqual(["重新组织叙事顺序", "过滤无效引用", "避免长段落", "保留可编辑层"]);
    expect(normalized[1].citationIds).toEqual(["citation_1"]);
  });

  it("falls back to seed content when GPT omits slides or returns unusable fields", () => {
    const secondSeed = {
      ...seedContent(),
      slideId: "slide_2",
      title: "第二页本地标题",
      bullets: ["本地要点一", "本地要点二"],
      citationIds: ["citation_1"]
    };

    const normalized = normalizeSlideContentResponse(
      {
        slides: [
          {
            slideId: "slide_1",
            title: "",
            bullets: ["   "],
            chartSuggestion: "",
            speakerNotes: "",
            citationIds: ["not_real"]
          }
        ]
      },
      {
        chunks: [chunk()],
        researchPack: researchPack(),
        storyboards: [storyboard()],
        seedContents: [seedContent(), secondSeed]
      }
    );

    expect(normalized).toHaveLength(2);
    expect(normalized[0]).toEqual(seedContent());
    expect(normalized[1]).toEqual(secondSeed);
  });

  it("normalizes spacing around product and file-format terms in Chinese content", () => {
    const normalized = normalizeSlideContentResponse(
      [
        {
          slideId: "slide_1",
          title: "AGCPPT：自动生成可编辑PPT",
          bullets: ["支持Word、PDF、Markdown、TXT", "调用image2生成页面", "导出PPTX继续编辑"],
          chartSuggestion: "用PPTX流程图表达",
          speakerNotes: "说明AGCPPT如何调用gpt-image-2生成页面",
          citationIds: ["citation_1"]
        }
      ],
      {
        chunks: [chunk()],
        researchPack: researchPack(),
        storyboards: [storyboard()],
        seedContents: [seedContent()]
      }
    );

    expect(normalized[0].title).toBe("AGCPPT：自动生成可编辑 PPT");
    expect(normalized[0].bullets).toEqual(["支持 Word、PDF、Markdown、TXT", "调用 image2 生成页面", "导出 PPTX 继续编辑"]);
    expect(normalized[0].chartSuggestion).toBe("用 PPTX 流程图表达");
    expect(normalized[0].speakerNotes).toContain("AGCPPT 如何调用 gpt-image-2 生成页面");
  });
});

function chunk(): ContentChunk {
  return {
    id: "chunk_1",
    title: "资料理解",
    summary: "AGCPPT 需要理解资料并生成可编辑 PPTX。",
    text: "AGCPPT 需要理解资料并生成可编辑 PPTX。",
    startOffset: 0,
    endOffset: 20,
    importance: "high"
  };
}

function researchPack(): ResearchPack {
  return {
    status: "completed",
    query: "AGCPPT",
    citations: [
      {
        id: "citation_1",
        title: "Editable AI presentations",
        url: "https://example.com/editable-ai-presentations",
        source: "Example",
        summary: "可编辑输出比整页截图更利于正式交付。",
        usablePoint: "PPTX 应保留文本、形状、图表和图片素材层。"
      }
    ],
    notes: []
  };
}

function storyboard(): SlideStoryboard {
  return {
    slideId: "slide_1",
    goal: "说明 AGCPPT 的核心差异",
    title: "可组合 PPTX",
    sequence: ["先讲资料理解", "再讲图层合成"],
    keyMessage: "AGCPPT 不生成整页截图。",
    visualExpression: "流程图",
    speakerNoteDirection: "强调可编辑交付。"
  };
}

function seedContent(): SlideContent {
  return {
    slideId: "slide_1",
    title: "可组合 PPTX",
    bullets: ["资料理解", "图层合成", "可编辑交付"],
    chartSuggestion: "使用流程图。",
    speakerNotes: "强调可编辑交付。",
    citationIds: ["citation_1"]
  };
}
