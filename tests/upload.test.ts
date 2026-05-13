import { describe, expect, it } from "vitest";
import { getFirstSupportedUploadFile, isTextPreviewable } from "../src/client/upload";

function makeFile(name: string, type = ""): File {
  return new File(["content"], name, { type });
}

describe("upload helpers", () => {
  it("selects the first supported file from a drag payload", () => {
    const files = [
      makeFile("cover.png", "image/png"),
      makeFile("proposal.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    ];

    expect(getFirstSupportedUploadFile(files)?.name).toBe("proposal.docx");
  });

  it("knows which uploaded files can be previewed as text immediately", () => {
    expect(isTextPreviewable(makeFile("notes.md", "text/markdown"))).toBe(true);
    expect(isTextPreviewable(makeFile("report.pdf", "application/pdf"))).toBe(false);
  });
});
