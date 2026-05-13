import { describe, expect, it } from "vitest";
import { createOfflineDeck } from "../src/server/planner/offlinePlanner";

const sourceText = `
# 自动生成 PPT 的产品方案

用户上传长文本后，系统需要拆解主题、生成大纲、产出可编辑分层页面，并保留可审查的中间结果。
每页都应该包含标题、正文、图层、视觉意图、图片提示词和审查记录，而不是整页图片。
`;

describe("deck workflow metadata", () => {
  it("records the required orchestrated pipeline stages", () => {
    const deck = createOfflineDeck({
      text: sourceText,
      options: { slideCount: 4, style: "product" }
    });

    expect(deck.workflow.stages.map((stage) => stage.name)).toEqual([
      "文本上传与解析",
      "长文分块、摘要、主题识别",
      "行业/领域资料搜索与引用",
      "总体大纲生成",
      "每页 slide storyboard 生成",
      "每页文案、标题、图表、视觉意图生成",
      "每页 AI 绘图提示词生成",
      "图片生成",
      "PPTX 排版合成",
      "多轮审查与局部重生成",
      "用户预览、编辑、下载"
    ]);
  });

  it("keeps agent roles and slide reviews under the main orchestrator", () => {
    const deck = createOfflineDeck({
      text: sourceText,
      options: { slideCount: 3, style: "executive" }
    });

    expect(deck.workflow.orchestrator).toBe("服务端主控编排器");
    expect(deck.workflow.agents.map((agent) => agent.role)).toEqual([
      "内容拆解代理",
      "领域研究代理",
      "PPT 策划代理",
      "视觉导演代理",
      "绘图提示词代理",
      "逻辑审查代理",
      "视觉审查代理",
      "修复代理"
    ]);
    expect(deck.workflow.slideReviews).toHaveLength(deck.slides.length);
    expect(deck.workflow.slideReviews.every((review) => review.slideId.startsWith("slide_"))).toBe(true);
  });
});
