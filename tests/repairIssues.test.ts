import { describe, expect, it } from "vitest";
import { repairIssues } from "../src/server/stages/repairIssues";
import { LogicReview, SlideContent, SlideLayerPlan, VisualReview } from "../src/shared/workflowSchema";

describe("repair issues stage", () => {
  it("applies local patches to only affected slides and layers", () => {
    const slideContents: SlideContent[] = [
      baseContent("slide_1", "重复标题"),
      baseContent("slide_2", "重复标题")
    ];
    const slideLayerPlans: SlideLayerPlan[] = [
      baseLayerPlan("slide_1", "重复标题", "• 这是一个非常长的正文要点，用来模拟文字溢出。".repeat(12)),
      baseLayerPlan("slide_2", "重复标题", "• 第二页内容")
    ];
    const logicReview: LogicReview = {
      status: "warning",
      issues: [
        {
          id: "logic_duplicate_slide_2",
          severity: "warning",
          slideId: "slide_2",
          message: "标题重复",
          suggestion: "重命名重复页"
        }
      ]
    };
    const visualReview: VisualReview = {
      status: "warning",
      issues: [
        {
          id: "visual_overflow_slide_1_body",
          severity: "warning",
          slideId: "slide_1",
          layerId: "body",
          message: "正文溢出",
          suggestion: "缩短正文"
        }
      ]
    };

    const result = repairIssues({ logicReview, visualReview, slideContents, slideLayerPlans });

    expect(result.patches.filter((patch) => patch.status === "applied")).toHaveLength(2);
    expect(result.slideContents[1].title).not.toBe("重复标题");
    expect(result.slideLayerPlans[1].layers.find((layer) => layer.id === "title")?.content).toBe(result.slideContents[1].title);
    expect(result.slideLayerPlans[0].layers.find((layer) => layer.id === "body")?.content.length).toBeLessThan(
      slideLayerPlans[0].layers.find((layer) => layer.id === "body")!.content.length
    );
    expect(result.slideContents[0].title).toBe("重复标题");
  });

  it("removes next-page wording from the final slide before delivery", () => {
    const slideContents: SlideContent[] = [
      baseContent("slide_1", "问题背景"),
      {
        ...baseContent("slide_2", "结论与下一页"),
        bullets: ["下一页说明后续风险", "保留关键结论"],
        speakerNotes: "翻到下一页继续解释。"
      }
    ];
    const slideLayerPlans: SlideLayerPlan[] = [
      baseLayerPlan("slide_1", "问题背景", "• 第一页内容"),
      baseLayerPlan("slide_2", "结论与下一页", "• 下一页说明后续风险\n• 保留关键结论")
    ];
    const logicReview: LogicReview = {
      status: "fail",
      issues: [
        {
          id: "logic_final_slide_next_page",
          severity: "error",
          slideId: "slide_2",
          message: "最后一页仍出现“下一页”等过渡表述，无法作为收束页交付。",
          suggestion: "改为结论、局限或下一步行动，不要指向不存在的后续页面。"
        }
      ]
    };
    const visualReview: VisualReview = { status: "pass", issues: [] };

    const result = repairIssues({ logicReview, visualReview, slideContents, slideLayerPlans });

    expect(result.patches[0]).toMatchObject({ status: "applied", slideId: "slide_2" });
    expect([result.slideContents[1].title, ...result.slideContents[1].bullets, result.slideContents[1].speakerNotes].join("\n")).not.toMatch(
      /下一页|下页|后续页|翻到下一页/
    );
    expect(result.slideLayerPlans[1].layers.find((layer) => layer.id === "title")?.content).not.toContain("下一页");
    expect(result.slideLayerPlans[1].layers.find((layer) => layer.id === "body")?.content).not.toContain("下一页");
    expect(result.slideContents[0].title).toBe("问题背景");
  });
});

function baseContent(slideId: string, title: string): SlideContent {
  return {
    slideId,
    title,
    bullets: ["核心要点"],
    chartSuggestion: "建议使用柱状图表达完成度",
    speakerNotes: "讲者备注",
    citationIds: []
  };
}

function baseLayerPlan(slideId: string, title: string, body: string): SlideLayerPlan {
  return {
    slideId,
    title,
    backgroundColor: "#F7F8FA",
    layers: [
      {
        id: "title",
        name: "标题",
        type: "text",
        x: 0.1,
        y: 0.1,
        w: 0.5,
        h: 0.12,
        zIndex: 1,
        content: title,
        editable: true,
        editHint: "标题层"
      },
      {
        id: "body",
        name: "正文",
        type: "text",
        x: 0.1,
        y: 0.3,
        w: 0.2,
        h: 0.2,
        zIndex: 2,
        content: body,
        editable: true,
        editHint: "正文层"
      }
    ]
  };
}
