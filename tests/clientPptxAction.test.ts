import { describe, expect, it } from "vitest";
import { getPptxActionState } from "../src/client/pptxAction";

describe("client pptx action state", () => {
  it("disables export before a deck exists", () => {
    expect(getPptxActionState({ hasDeck: false, exporting: false, preparedUrl: "" })).toEqual({
      disabled: true,
      label: "等待生成",
      status: "idle"
    });
  });

  it("shows PPTX composition while export is running", () => {
    expect(getPptxActionState({ hasDeck: true, exporting: true, preparedUrl: "" })).toEqual({
      disabled: true,
      label: "合成 PPTX 中",
      status: "exporting"
    });
  });

  it("shows download once a prepared PPTX url exists", () => {
    expect(getPptxActionState({ hasDeck: true, exporting: false, preparedUrl: "blob:deck" })).toEqual({
      disabled: false,
      label: "下载 PPTX",
      status: "ready"
    });
  });
});
