import { describe, expect, it } from "vitest";
import { createOfflineDeck } from "../src/server/planner/offlinePlanner";
import { DeckSpecSchema } from "../src/shared/schema";

const sourceText = `
# 生成式 AI 在企业知识管理中的应用

企业知识管理长期面临内容分散、搜索效率低、经验难复用的问题。生成式 AI 可以把文档、会议纪要、客服记录和项目资料统一转化为可检索、可总结、可追问的知识资产。

落地时需要关注数据权限、知识更新、事实一致性和人工审核。成熟方案通常包含资料接入、索引构建、问答与总结、反馈闭环、权限审计五个环节。

在组织层面，AI 知识管理可以减少重复劳动，提高新人上手速度，并为销售、客服、研发和管理层提供更及时的信息支持。
`;

describe("offline deck planner", () => {
  it("creates an editable layered deck instead of full-slide images", () => {
    const deck = createOfflineDeck({
      text: sourceText,
      options: {
        slideCount: 5,
        style: "executive"
      }
    });

    const parsed = DeckSpecSchema.parse(deck);
    expect(parsed.slides).toHaveLength(5);

    for (const slide of parsed.slides) {
      expect(slide.layerGroups.length).toBeGreaterThanOrEqual(3);
      const sortedOrders = slide.layers.map((layer) => layer.order).sort((a, b) => a - b);
      expect(slide.layers.map((layer) => layer.order)).toEqual(sortedOrders);
      expect(slide.layers.some((layer) => layer.kind === "text")).toBe(true);

      const fullSlideImages = slide.layers.filter(
        (layer) =>
          layer.kind === "image" &&
          layer.x <= 0.02 &&
          layer.y <= 0.02 &&
          layer.w >= 0.96 &&
          layer.h >= 0.96
      );
      expect(fullSlideImages).toHaveLength(0);
    }
  });

  it("adds promptable image layers with visual intent for generated assets", () => {
    const deck = createOfflineDeck({
      text: sourceText,
      options: {
        slideCount: 4,
        style: "research"
      }
    });

    const imageLayers = deck.slides.flatMap((slide) =>
      slide.layers.filter((layer) => layer.kind === "image")
    );

    expect(imageLayers.length).toBeGreaterThan(0);
    for (const layer of imageLayers) {
      expect(layer.prompt.length).toBeGreaterThan(40);
      expect(layer.alt.length).toBeGreaterThan(4);
      expect(layer.assetStatus).toBe("prompt-only");
    }
  });

  it("attaches a generation prompt to every layer for later review and editing", () => {
    const deck = createOfflineDeck({
      text: sourceText,
      options: {
        slideCount: 3,
        style: "product"
      }
    });

    for (const layer of deck.slides.flatMap((slide) => slide.layers)) {
      expect(layer.layerPrompt).toBeTruthy();
      expect(layer.layerPrompt.length).toBeGreaterThan(12);
    }
  });

  it("groups layers by slide instead of exposing one global unorganized layer stack", () => {
    const deck = createOfflineDeck({
      text: sourceText,
      options: {
        slideCount: 3,
        style: "executive"
      }
    });

    for (const slide of deck.slides) {
      const groupedIds = new Set(slide.layerGroups.flatMap((group) => group.layerIds));
      for (const layer of slide.layers) {
        expect(groupedIds.has(layer.id)).toBe(true);
      }
    }
  });
});
