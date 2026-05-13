import { describe, expect, it } from "vitest";
import { createOfflineDeck } from "../src/server/planner/offlinePlanner";

function getBodyLines(slide: ReturnType<typeof createOfflineDeck>["slides"][number]): string[] {
  const body = slide.layers.find((layer) => layer.kind === "text" && layer.name === "body");
  expect(body?.kind).toBe("text");
  return body!.text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

describe("offline planner content quality", () => {
  it("extracts a readable deck title from正文 instead of keeping numeric headings", () => {
    const deck = createOfflineDeck({
      text: `1

1.1 文档目的
建立统一的售后知识中台，缩短客服定位答案的时间。

1.2 现状问题
各团队知识分散在工单、群聊和个人文档中，复用率低。

1.3 实施路径
先统一数据接入，再建设检索问答和审核反馈闭环。`,
      options: {
        slideCount: 5,
        style: "product"
      }
    });

    expect(deck.title).not.toBe("1");
    expect(deck.title).not.toMatch(/^\d+(?:\.\d+)*$/);
    expect(deck.title.length).toBeGreaterThanOrEqual(4);
    expect(deck.title).toMatch(/售后|知识|客服|中台|检索/);
  });

  it("builds natural-language outline items instead of directory-style numbering", () => {
    const deck = createOfflineDeck({
      text: `1

1.1 文档目的
建立统一的售后知识中台，缩短客服定位答案的时间。

1.2 现状问题
各团队知识分散在工单、群聊和个人文档中，复用率低。

1.3 实施路径
先统一数据接入，再建设检索问答和审核反馈闭环。`,
      options: {
        slideCount: 5,
        style: "executive"
      }
    });

    expect(deck.outline).toHaveLength(5);
    for (const item of deck.outline) {
      expect(item).not.toMatch(/^\d+(?:\.\d+)+/);
    }
    expect(deck.outline).not.toContain("文档目的");
    expect(deck.outline).not.toContain("现状问题");
    expect(deck.outline.some((item) => /售后|知识|客服|中台|检索|闭环/.test(item))).toBe(true);
  });

  it("keeps bullets non-repetitive and adds complementary structure when source text is sparse", () => {
    const deck = createOfflineDeck({
      text: `渠道投放复盘

本季度新增线索增长明显，但成交转化仍受制于跟进效率。`,
      options: {
        slideCount: 4,
        style: "research"
      }
    });

    const lines = getBodyLines(deck.slides[1]);

    expect(lines).toHaveLength(3);
    expect(new Set(lines).size).toBe(lines.length);
    expect(
      lines.some((line) =>
        /\u76ee\u6807|\u73b0\u72b6|\u884c\u52a8|\u4ef7\u503c|\u98ce\u9669/.test(line)
      )
    ).toBe(true);
  });

  it("writes visual prompts with the page theme and slide purpose", () => {
    const deck = createOfflineDeck({
      text: `客户成功运营提效

把分散在工单、企业微信和培训资料中的经验整合起来，让客服和实施团队都能快速调用成熟打法。`,
      options: {
        slideCount: 4,
        style: "minimal"
      }
    });

    const slide = deck.slides[1];
    expect(slide.visualPrompt).toContain(`页面主题：${slide.title}`);
    expect(slide.visualPrompt).toContain(`页面用途：${slide.purpose}`);
  });
});
