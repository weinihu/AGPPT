import { SourceDocument, SourceDocumentSchema } from "../../shared/workflowSchema";
import { normalizeText, truncateText } from "./textHelpers";

export function parseSource(input: {
  text: string;
  fileName: string;
  kind: SourceDocument["kind"];
  images?: SourceDocument["images"];
}): SourceDocument {
  const text = normalizeText(cleanSourceText(input.text));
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
    summary: truncateText(text, 140),
    images: input.images ?? []
  });
}

function cleanSourceText(text: string): string {
  const normalized = normalizeText(text);
  const lines = normalized.split("\n");
  const repeatedShortLines = findRepeatedShortLines(lines);
  return lines
    .filter((line) => !isPdfPageMarker(line))
    .filter((line) => !repeatedShortLines.has(line.trim()))
    .join("\n");
}

function isPdfPageMarker(line: string): boolean {
  const clean = line.trim();
  return /^--\s*\d+\s+of\s+\d+\s*--$/i.test(clean) || /^page\s+\d+\s+of\s+\d+$/i.test(clean);
}

function findRepeatedShortLines(lines: string[]): Set<string> {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const clean = line.trim();
    if (!isLikelyRunningHeader(clean)) continue;
    counts.set(clean, (counts.get(clean) ?? 0) + 1);
  }
  return new Set([...counts.entries()].filter(([, count]) => count >= 3).map(([line]) => line));
}

function isLikelyRunningHeader(line: string): boolean {
  if (!line || line.length > 140) return false;
  if (/[。！？；，、.!?;]/.test(line)) return false;
  if (/^\d+$/.test(line)) return true;
  if (/^[-–—\s\d/ofpage]+$/i.test(line)) return true;
  const words = line.split(/\s+/).filter(Boolean);
  return words.length <= 14;
}
