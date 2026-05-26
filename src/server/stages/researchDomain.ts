import { ContentBrief, ContentChunk, ResearchPack, ResearchPackSchema, SourceDocument } from "../../shared/workflowSchema";
import { defaultResearchProvider, ResearchProvider } from "../services/researchProvider";

export type ResearchDomainContext = {
  chunks?: ContentChunk[];
  sourceDocument?: SourceDocument;
  maxSourceCitations?: number;
};

export async function researchDomain(
  brief: ContentBrief,
  provider: ResearchProvider = defaultResearchProvider,
  context: ResearchDomainContext = {}
): Promise<ResearchPack> {
  const query = buildResearchQuery(brief);
  let pack: ResearchPack;
  try {
    pack = await provider(query);
  } catch (error) {
    pack = ResearchPackSchema.parse({
      status: "failed",
      query,
      citations: [],
      notes: [],
      error: error instanceof Error ? error.message : "联网研究失败"
    });
  }

  if (pack.status === "failed") {
    return buildSourceOnlyResearchPack(query, pack, context) ?? pack;
  }

  return pack;
}

function buildResearchQuery(brief: ContentBrief): string {
  const claimKeywords = brief.coreClaims
    .slice(0, 2)
    .flatMap((claim) => extractKeywords(claim))
    .slice(0, 8);
  const topicKeywords = extractKeywords(brief.topic).slice(0, 6);
  const terms = [
    brief.topic,
    ...topicKeywords,
    ...claimKeywords,
    "行业背景",
    "竞品",
    "公开资料",
    "案例"
  ];
  return dedupeTerms(terms).join(" ");
}

function extractKeywords(value: string): string[] {
  const ascii = value.match(/[A-Za-z0-9][A-Za-z0-9-]{2,}/g) ?? [];
  const cjk = value.match(/[\u4e00-\u9fa5]{2,}/g) ?? [];
  const cjkPhrases = cjk.flatMap((chunk) => chunk.split(/[，。；、：\s]/).filter((item) => item.length >= 2));
  return [...ascii, ...cjkPhrases].map((item) => item.trim()).filter(Boolean);
}

function dedupeTerms(terms: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const term of terms) {
    const clean = term.replace(/\s+/g, " ").trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

function buildSourceOnlyResearchPack(
  query: string,
  failedPack: ResearchPack,
  context: ResearchDomainContext
): ResearchPack | undefined {
  const chunks = selectSourceEvidenceChunks(context.chunks ?? [], context.maxSourceCitations ?? 4);
  const sourceDocument = context.sourceDocument;
  if (!chunks.length || !sourceDocument) return undefined;

  return ResearchPackSchema.parse({
    status: "source-only",
    query,
    citations: chunks.map((chunk) => ({
      id: `source_${safeId(chunk.id)}`,
      title: chunk.title,
      url: `https://agcppt.local/source-document/${encodeURIComponent(sourceDocument.id)}#${encodeURIComponent(chunk.id)}`,
      source: "上传文档",
      summary: chunk.summary,
      usablePoint: chunk.summary
    })),
    notes: [
      `外部搜索失败：${failedPack.error ?? "未返回可用结果"}`,
      "已改用上传文档中的高权重段落作为内部依据；页面引用不会伪装成外部资料。"
    ],
    error: failedPack.error
  });
}

function selectSourceEvidenceChunks(chunks: ContentChunk[], limit: number): ContentChunk[] {
  return [...chunks]
    .sort((left, right) => importanceRank(left.importance) - importanceRank(right.importance))
    .filter((chunk) => chunk.summary.trim() && chunk.title.trim())
    .slice(0, Math.max(1, limit));
}

function importanceRank(importance: ContentChunk["importance"]): number {
  if (importance === "high") return 0;
  if (importance === "medium") return 1;
  return 2;
}

function safeId(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "chunk";
}
