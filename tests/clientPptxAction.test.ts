import { describe, expect, it } from "vitest";
import { getPptxActionState, getPptxExportSource } from "../src/client/pptxAction";

describe("client pptx action state", () => {
  it("disables export before a deck exists", () => {
    expect(getPptxActionState({ hasDeck: false, exporting: false, preparedUrl: "" })).toEqual({
      disabled: true,
      label: "等待生成",
      status: "idle"
    });
  });

  it("shows plain packing copy while export is running", () => {
    expect(getPptxActionState({ hasDeck: true, exporting: true, preparedUrl: "" })).toEqual({
      disabled: true,
      label: "正在打包 PPT",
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

  it("asks for recomposition after local layer edits", () => {
    expect(getPptxActionState({ hasDeck: true, exporting: false, preparedUrl: "", hasLocalEdits: true })).toEqual({
      disabled: false,
      label: "重新打包 PPT",
      status: "export"
    });
  });

  it("exports the local deck instead of stale workflow output after local edits", () => {
    expect(
      getPptxExportSource({
        hasLocalEdits: true,
        hasPreparedUrl: false,
        hasReadyWorkflowExport: true
      })
    ).toBe("local-deck");

    expect(
      getPptxExportSource({
        hasLocalEdits: false,
        hasPreparedUrl: false,
        hasReadyWorkflowExport: true
      })
    ).toBe("workflow");
  });
});
