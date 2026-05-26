import { describe, expect, it } from "vitest";
import { applyTextLayerEdit } from "../src/client/deckEditing";
import { createOfflineDeck } from "../src/server/planner/offlinePlanner";

describe("deck editing helpers", () => {
  it("updates one editable text layer without changing other layers", () => {
    const deck = createOfflineDeck({
      text: "AGCPPT 工作台需要允许用户编辑标题、正文和图注，导出 PPTX 时保留这些编辑。",
      options: { slideCount: 3, style: "product" }
    });
    const slide = deck.slides[0];
    const titleLayer = slide.layers.find((layer) => layer.kind === "text" && layer.role === "title");
    expect(titleLayer?.kind).toBe("text");

    const nextDeck = applyTextLayerEdit(deck, slide.id, titleLayer!.id, "用户修改后的标题");

    const editedLayer = nextDeck.slides[0].layers.find((layer) => layer.id === titleLayer!.id);
    const originalLayer = deck.slides[0].layers.find((layer) => layer.id === titleLayer!.id);
    expect(editedLayer?.kind).toBe("text");
    if (editedLayer?.kind === "text") expect(editedLayer.text).toBe("用户修改后的标题");
    if (originalLayer?.kind === "text") expect(originalLayer.text).not.toBe("用户修改后的标题");
    expect(nextDeck.slides[1]).toEqual(deck.slides[1]);
  });

  it("ignores edits for non-text layers", () => {
    const deck = createOfflineDeck({
      text: "非文本图层不应该被文本编辑器误改。",
      options: { slideCount: 3, style: "product" }
    });
    const imageLayer = deck.slides[0].layers.find((layer) => layer.kind === "image");
    expect(imageLayer?.kind).toBe("image");

    const nextDeck = applyTextLayerEdit(deck, deck.slides[0].id, imageLayer!.id, "不应该写入图片层");

    expect(nextDeck).toEqual(deck);
  });
});
