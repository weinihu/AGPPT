import { SourceDocument, SourceDocumentSchema } from "../../shared/workflowSchema";
import { normalizeText, truncateText } from "./textHelpers";

export function parseSource(input: {
  text: string;
  fileName: string;
  kind: SourceDocument["kind"];
}): SourceDocument {
  const text = normalizeText(input.text);
  if (!text) {
    throw new Error("未能从输入中读取到有效文本。");
  }

  return SourceDocumentSchema.parse({
    id: "source_1",
    fileName: input.fileName,
    kind: input.kind,
    text,
    charCount: text.length,
    lineCount: text.split("\n").length,
    summary: truncateText(text, 140)
  });
}
