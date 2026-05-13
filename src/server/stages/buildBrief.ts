import { ContentBrief, ContentBriefSchema, ContentChunk } from "../../shared/workflowSchema";
import { splitSentences, truncateText, uniqueItems } from "./textHelpers";

export function buildBrief(chunks: ContentChunk[], audience = "业务用户"): ContentBrief {
  const highPriority = chunks.filter((chunk) => chunk.importance === "high");
  const topicSource = highPriority[0] ?? chunks[0];
  const sentences = uniqueItems(chunks.flatMap((chunk) => splitSentences(chunk.text)));
  const coreClaims = sentences.length
    ? sentences.slice(0, 4).map((sentence) => truncateText(sentence, 90))
    : chunks.slice(0, 4).map((chunk) => chunk.summary);

  return ContentBriefSchema.parse({
    topic: truncateText(topicSource?.title || "自动生成演示文稿", 42),
    audience,
    coreClaims: coreClaims.length ? coreClaims : ["需要把资料转成可编辑、可审查、可交付的 PPT。"],
    informationHierarchy: chunks.slice(0, 6).map((chunk) => `${chunk.title}：${chunk.summary}`),
    keyTakeaways: (sentences.length ? sentences : chunks.map((chunk) => chunk.summary)).slice(0, 3).map((item) => truncateText(item, 86))
  });
}
