import { describe, expect, it } from "vitest";
import { applyDeckRefinement, buildDeckRefinementRequest, parseJsonObjectFromText } from "../src/server/openai/refinement";
import { readOpenAIConfig } from "../src/server/openai/config";
import { createOfflineDeck } from "../src/server/planner/offlinePlanner";

describe("OpenAI deck refinement", () => {
  it("builds a lightweight Responses request compatible with the inroi gateway", () => {
    const seedDeck = createOfflineDeck({
      text: "自动生成 PPT 需要保留可编辑图层，并用 GPT 优化标题、正文和图片提示词。",
      options: { slideCount: 3, style: "product" }
    });
    const request = buildDeckRefinementRequest(
      {
        text: "自动生成 PPT 需要保留可编辑图层，并用 GPT 优化标题、正文和图片提示词。",
        options: { slideCount: 3, style: "product", refineWithOpenAI: true }
      },
      seedDeck,
      readOpenAIConfig({ OPENAI_API_KEY: "test-key", OPENAI_TEXT_MODEL: "gpt-5.4" })
    );
    const serialized = JSON.stringify(request);

    expect(serialized).not.toContain('"text":{"format"');
    expect(serialized).not.toContain('"layerPrompt"');
    expect(serialized).not.toContain('"layerGroups"');
    expect(serialized).toContain('"max_output_tokens"');
    expect(serialized).toContain('"effort":"low"');
  });

  it("parses plain JSON and fenced JSON from model text", () => {
    expect(parseJsonObjectFromText('{"title":"A"}')).toEqual({ title: "A" });
    expect(parseJsonObjectFromText('```json\n{"title":"B"}\n```')).toEqual({ title: "B" });
  });

  it("merges a compact refinement patch back into editable slide layers", () => {
    const seedDeck = createOfflineDeck({
      text: "上传文本后生成 PPT。",
      options: { slideCount: 3, style: "product" }
    });
    const refined = applyDeckRefinement(seedDeck, {
      title: "优化后的标题",
      slides: [
        {
          id: seedDeck.slides[0].id,
          title: "封面标题",
          bullets: ["保留可编辑文本", "图片只做局部素材"],
          visualPrompt: "clean modular product illustration, no text"
        }
      ],
      reviewChecklist: ["逻辑一致", "不生成整页图片"]
    });

    expect(refined.title).toBe("优化后的标题");
    expect(refined.slides[0].title).toBe("封面标题");
    expect(refined.slides[0].layers.some((layer) => layer.kind === "text" && layer.text.includes("保留可编辑文本"))).toBe(true);
    expect(refined.slides[0].layers.some((layer) => layer.kind === "image" && layer.prompt.includes("clean modular"))).toBe(true);
  });
});
