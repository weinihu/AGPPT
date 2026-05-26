import { ContentChunk, SourceDocument } from "../../shared/workflowSchema";

export function recommendSlideCount(input: {
  source: SourceDocument;
  chunks: ContentChunk[];
  requestedSlideCount?: number;
  mode?: "auto" | "manual";
}) {
  const mode = input.mode ?? (input.requestedSlideCount ? "manual" : "auto");
  const chunkCount = input.chunks.length;
  const charCount = input.source.charCount;
  const highImportanceCount = input.chunks.filter((chunk) => chunk.importance === "high").length;

  const recommendedSlideCount =
    mode === "manual" && input.requestedSlideCount
      ? clampSlideCount(input.requestedSlideCount)
      : recommendByContent({ chunkCount, charCount, highImportanceCount });

  return {
    chunkCount,
    charCount,
    highImportanceCount,
    recommendedSlideCount,
    mode,
    reason:
      mode === "manual"
        ? `用户指定 ${recommendedSlideCount} 页，系统保留该页数。`
        : `系统根据 ${chunkCount} 个内容要点、${highImportanceCount} 个高重要度要点和 ${charCount} 个字符推荐 ${recommendedSlideCount} 页。`,
    adjustableRange: { min: 3, max: 12 }
  };
}

function recommendByContent(input: { chunkCount: number; charCount: number; highImportanceCount: number }): number {
  if (input.chunkCount <= 3 && input.charCount < 2400) return 3;
  if (input.chunkCount <= 5 && input.charCount < 5200) return 5;
  if (input.chunkCount <= 8 && input.charCount < 9500) return 8;
  if (input.chunkCount <= 10 && input.charCount < 14000) return 10;
  return 12;
}

function clampSlideCount(value: number): number {
  if (!Number.isFinite(value)) return 5;
  return Math.max(3, Math.min(12, Math.round(value)));
}
