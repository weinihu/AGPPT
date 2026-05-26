import { describe, expect, it } from "vitest";
import { createOfflineDeck } from "../src/server/planner/offlinePlanner";
import { exportDeckToPptxBuffer } from "../src/server/pptx/exportDeck";
import { DeckSpecSchema } from "../src/shared/schema";

describe("pptx exporter", () => {
  it("exports layered deck specs to a valid pptx buffer", async () => {
    const deck = createOfflineDeck({
      text: "项目背景：用户需要从长文本自动生成可编辑 PPT。方案：先拆解内容，再生成每页分层结构，最后导出 PPTX。",
      options: {
        slideCount: 3,
        style: "product"
      }
    });

    const buffer = await exportDeckToPptxBuffer(deck);

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(1000);
    expect(buffer.subarray(0, 2).toString()).toBe("PK");
  });

  it("exports native editable chart layers instead of flattening charts into images", async () => {
    const seedDeck = createOfflineDeck({
      text: "AGCPPT 需要把图表作为 PPTX 原生对象输出，供用户在 PowerPoint 或 WPS 中继续编辑数据。",
      options: {
        slideCount: 3,
        style: "product"
      }
    });

    const deck = DeckSpecSchema.parse({
      ...seedDeck,
      slides: seedDeck.slides.map((slide, index) =>
        index === 0
          ? {
              ...slide,
              layers: [
                ...slide.layers,
                {
                  id: "chart_test",
                  name: "Editable chart",
                  kind: "chart",
                  x: 0.68,
                  y: 0.48,
                  w: 0.24,
                  h: 0.18,
                  order: 20,
                  layerPrompt: "PPTX native chart layer with editable categories and series.",
                  opacity: 1,
                  chartType: "bar",
                  title: "流程产物完整度",
                  categories: ["解析", "图层", "导出"],
                  series: [{ name: "完成度", values: [80, 92, 88] }]
                }
              ]
            }
          : slide
      )
    });

    const buffer = await exportDeckToPptxBuffer(deck);

    expect(buffer.length).toBeGreaterThan(1000);
    expect(buffer.toString("latin1")).toContain("ppt/charts/chart");
  });
});
