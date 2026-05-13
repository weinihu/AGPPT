import { describe, expect, it } from "vitest";
import { createOfflineDeck } from "../src/server/planner/offlinePlanner";
import { exportDeckToPptxBuffer } from "../src/server/pptx/exportDeck";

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
});
