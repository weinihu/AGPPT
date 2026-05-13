import { ContentChunk, ContentChunkSchema, SourceDocument } from "../../shared/workflowSchema";
import { cleanHeading, splitParagraphs, splitSentences, truncateText } from "./textHelpers";

export function chunkContent(source: SourceDocument): ContentChunk[] {
  let cursor = 0;
  const chunks = splitParagraphs(source.text).map((paragraph, index) => {
    const startOffset = source.text.indexOf(paragraph, cursor);
    const safeStart = startOffset >= 0 ? startOffset : cursor;
    const endOffset = safeStart + paragraph.length;
    cursor = endOffset;
    const lines = paragraph
      .split(/\n+/)
      .map(cleanHeading)
      .filter(Boolean);
    const title = pickChunkTitle(lines, index);
    const sentences = splitSentences(paragraph);

    return ContentChunkSchema.parse({
      id: `chunk_${index + 1}`,
      title,
      summary: truncateText(sentences[0] ?? paragraph, 120),
      text: paragraph,
      startOffset: safeStart,
      endOffset,
      importance: scoreImportance(paragraph, index)
    });
  });

  return chunks.length ? chunks : [
    ContentChunkSchema.parse({
      id: "chunk_1",
      title: "核心内容",
      summary: source.summary,
      text: source.text,
      startOffset: 0,
      endOffset: source.text.length,
      importance: "high"
    })
  ];
}

function pickChunkTitle(lines: string[], index: number): string {
  const first = lines[0] ?? "";
  if (first.length > 0 && first.length <= 36) return first;
  return index === 0 ? "核心主题" : `内容模块 ${index + 1}`;
}

function scoreImportance(text: string, index: number): ContentChunk["importance"] {
  if (index === 0) return "high";
  if (/结论|目标|问题|风险|机会|建议|关键|核心|summary|conclusion|risk|goal/i.test(text)) return "high";
  if (text.length > 260) return "medium";
  return "low";
}
