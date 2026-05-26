import { ContentChunk, ContentChunkSchema, SourceDocument } from "../../shared/workflowSchema";
import { cleanHeading, splitParagraphs, splitSentences, truncateText } from "./textHelpers";

export function chunkContent(source: SourceDocument): ContentChunk[] {
  const slideLikeChunks = chunkSlideLikeLines(source);
  if (slideLikeChunks.length >= 3) return slideLikeChunks;

  let cursor = 0;
  let pendingHeading = "";
  let chunkIndex = 0;
  const chunks = splitParagraphs(source.text).flatMap((paragraph) => {
    const startOffset = source.text.indexOf(paragraph, cursor);
    const safeStart = startOffset >= 0 ? startOffset : cursor;
    const endOffset = safeStart + paragraph.length;
    cursor = endOffset;
    const rawLines = paragraph
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (isHeadingOnlyParagraph(rawLines)) {
      pendingHeading = cleanHeading(rawLines[0]);
      return [];
    }

    const leadingHeading = rawLines[0] && /^#{1,6}\s+/.test(rawLines[0]) ? cleanHeading(rawLines[0]) : "";
    const bodyLines = leadingHeading ? rawLines.slice(1) : rawLines;
    const contentText = bodyLines.join("\n").trim() || paragraph;
    const lines = contentText
      .split(/\n+/)
      .map(cleanHeading)
      .filter(Boolean);
    const title = pendingHeading || leadingHeading || pickChunkTitle(lines, chunkIndex);
    pendingHeading = "";
    const sentences = splitSentences(contentText);

    return [
      ContentChunkSchema.parse({
        id: `chunk_${++chunkIndex}`,
        title,
        summary: truncateText(sentences[0] ?? paragraph, 120),
        text: contentText,
        startOffset: safeStart,
        endOffset,
        importance: scoreImportance(contentText, chunkIndex - 1)
      })
    ];
  });

  return chunks.length
    ? chunks
    : [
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

function chunkSlideLikeLines(source: SourceDocument): ContentChunk[] {
  let cursor = 0;
  let chunkIndex = 0;
  const lines = source.text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const slideLines = lines.filter(isSlideLikeLine);
  if (slideLines.length < 3) return [];

  return slideLines.map((line) => {
    const startOffset = source.text.indexOf(line, cursor);
    const safeStart = startOffset >= 0 ? startOffset : cursor;
    const endOffset = safeStart + line.length;
    cursor = endOffset;
    const parsed = parseSlideLikeLine(line, chunkIndex);
    return ContentChunkSchema.parse({
      id: `chunk_${++chunkIndex}`,
      title: parsed.title,
      summary: truncateText(parsed.summary, 120),
      text: parsed.text,
      startOffset: safeStart,
      endOffset,
      importance: "high"
    });
  });
}

function isSlideLikeLine(line: string): boolean {
  return /^(slide|page)\s*\d+\s*[:：]/i.test(line) || /^第\s*\d+\s*(页|頁|张|張)\s*[:：]/.test(line);
}

function parseSlideLikeLine(line: string, index: number): { title: string; summary: string; text: string } {
  const body = line.replace(/^(slide|page)\s*\d+\s*[:：]\s*/i, "").replace(/^第\s*\d+\s*(页|頁|张|張)\s*[:：]\s*/, "");
  const parts = body
    .split("|")
    .map((part) => cleanHeading(part).trim())
    .filter(Boolean)
    .filter((part) => !/^slide\s*\d+$/i.test(part));
  const title = parts.find((part) => !/^-|^•/.test(part) && part.length <= 36) ?? `内容要点 ${index + 1}`;
  const points = parts.filter((part) => part !== title);
  return {
    title,
    summary: points[0]?.replace(/^[-•]\s*/, "") || title,
    text: [title, ...points].join("\n")
  };
}

function isHeadingOnlyParagraph(lines: string[]): boolean {
  return lines.length === 1 && /^#{1,6}\s+/.test(lines[0]);
}

function pickChunkTitle(lines: string[], index: number): string {
  const first = lines[0] ?? "";
  if (first.length > 0 && first.length <= 36) return first;
  const inferred = inferSemanticChunkTitle(lines);
  if (inferred) return inferred;
  return index === 0 ? "核心主题" : `内容模块 ${index + 1}`;
}

function inferSemanticChunkTitle(lines: string[]): string | undefined {
  const text = lines.join(" ").replace(/\s+/g, " ").trim();
  if (!text) return undefined;
  if (/上传|解析|提炼|主题|受众|核心论点|关键结论|GPT-5\.5|页级内容|汇报内容提示词|讲解要点/.test(text)) {
    return "资料解析与页级内容生成";
  }
  if (/整页视觉|视觉参考|gpt-image-2|image2|1920|1080|水印|伪文字|乱码|虚构指标|unsupported file formats/.test(text)) {
    return "整页视觉生成与质量约束";
  }
  if (/审查|门禁|失败页|重新生成|修复|校验/.test(text)) {
    return "审查门禁与局部重生成";
  }
  if (/PPTX|可编辑|合成|导出|图层|交付/.test(text)) {
    return "PPTX 合成与可编辑交付";
  }
  const phrase = text
    .split(/[。！？；;.!?，,：:\n]/)
    .map((item) => item.trim())
    .find((item) => item.length >= 6);
  if (!phrase) return undefined;
  return truncateText(phrase, 34);
}

function scoreImportance(text: string, index: number): ContentChunk["importance"] {
  if (index === 0) return "high";
  if (/结论|目标|问题|风险|机会|建议|关键|核心|summary|conclusion|risk|goal/i.test(text)) return "high";
  if (text.length > 260) return "medium";
  return "low";
}
