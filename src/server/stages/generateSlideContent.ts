import {
  ContentChunk,
  ResearchPack,
  SlideContent,
  SlideContentPrompt,
  SlideContentSchema,
  SlideStoryboard
} from "../../shared/workflowSchema";
import { splitSentences, truncateText, uniqueItems } from "./textHelpers";

export function generateSlideContent(input: {
  chunks: ContentChunk[];
  researchPack: ResearchPack;
  storyboards: SlideStoryboard[];
  contentPrompts?: SlideContentPrompt[];
}): SlideContent[] {
  return input.storyboards.map((storyboard, index) => {
    const contentPrompt = input.contentPrompts?.find((prompt) => prompt.slideId === storyboard.slideId);
    const chunk = input.chunks[index % input.chunks.length];
    const citationId = contentPrompt?.citationIds[0];
    const citation =
      input.researchPack.citations.find((item) => item.id === citationId) ??
      input.researchPack.citations[index % Math.max(1, input.researchPack.citations.length)];
    const citationBullet =
      citation && isRelevantCitation(citation.usablePoint, [chunk?.title, chunk?.summary, chunk?.text, storyboard.title, storyboard.keyMessage, contentPrompt?.reportPrompt])
        ? citation.usablePoint
        : undefined;
    const sourceText = chunk ? stripMarkdownHeadings(chunk.text) : "";
    const sourceSentences = sourceText ? splitSentences(sourceText) : [];
    const summary = chunk && !isHeadingLike(chunk.summary, chunk.title) ? chunk.summary : undefined;
    const bulletSource = [
      summary,
      ...sourceSentences,
      storyboard.keyMessage,
      contentPrompt?.pageGoal,
      contentPrompt?.reportPrompt
    ]
      .filter((item): item is string => Boolean(item))
      .flatMap(expandReportClaims)
      .map(toReportBullet)
      .filter(isReportReadyBullet);
    const bullets = uniqueItems(bulletSource).slice(0, 4);

    return SlideContentSchema.parse({
      slideId: storyboard.slideId,
      title: contentPrompt?.title ?? storyboard.title,
      bullets: bullets.length ? bullets : [truncateText(storyboard.keyMessage, 42)],
      chartSuggestion: chooseChartSuggestion(storyboard.visualExpression),
      speakerNotes: contentPrompt
        ? `${storyboard.speakerNoteDirection} 本页依据汇报内容提示词组织：${truncateText(contentPrompt.reportPrompt, 120)}`
        : `${storyboard.speakerNoteDirection} 本页引用和素材应服务于“${storyboard.keyMessage}”。`,
      citationIds: citationBullet && citation ? [citation.id] : []
    });
  });
}

function chooseChartSuggestion(visualExpression: string): string {
  if (visualExpression.includes("流程")) return "使用横向流程图表达步骤关系。";
  if (visualExpression.includes("对比")) return "使用双栏对比表达差异。";
  if (visualExpression.includes("矩阵")) return "使用 2x2 矩阵归纳维度。";
  return "使用重点摘要卡片和局部插图。";
}

function toReportBullet(value: string): string {
  return truncateText(
    value
      .replace(/^[-•\s]+/, "")
      .replace(/^#{1,6}\s*/, "")
      .replace(/^本页(将|要|用于)?/, "")
      .replace(/^先(说明|承接|点出)/, "")
      .replace(/。?为后续.*$/, "")
      .trim(),
    64
  );
}

function expandReportClaims(value: string): string[] {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= 64) return [clean];
  const clauses = clean
    .split(/[，；;。]/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 8);
  return clauses.length >= 2 ? clauses : [clean];
}

function isReportReadyBullet(value: string): boolean {
  if (value.length < 4) return false;
  return !/先说明本页|为后续|聚焦关键事实|讨论主题|自然过渡|讲述时|页面目标|输出适合 PPT|不要直接复制|建立主题认知|解释关键模块|收束结论/.test(value);
}

function stripMarkdownHeadings(value: string): string {
  return value
    .split(/\n+/)
    .filter((line) => !/^#{1,6}\s+/.test(line.trim()))
    .join("\n")
    .trim();
}

function isHeadingLike(value: string, title: string): boolean {
  const clean = value.replace(/^#{1,6}\s*/, "").trim();
  return value.trim().startsWith("#") || clean === title.trim();
}

function isRelevantCitation(citationText: string, contextTexts: Array<string | undefined>): boolean {
  const citation = citationText.toLowerCase();
  if (/开通账号|游戏活动|论坛|message board|horoscope|彩票|体育比分/.test(citation)) return false;
  const context = contextTexts.filter(Boolean).join(" ").toLowerCase();
  const strongTerms = extractStrongTerms(context);
  if (!strongTerms.length) return false;
  const matches = strongTerms.filter((term) => citation.includes(term.toLowerCase()));
  if (matches.some((term) => /^agcppt$|^pptx$/i.test(term))) return true;
  return matches.length >= 2;
}

function extractStrongTerms(text: string): string[] {
  const terms = new Set<string>();
  for (const match of text.matchAll(/[A-Za-z][A-Za-z0-9-]{2,}/g)) {
    const value = match[0];
    if (!/the|and|for|with|from|into|page|slide|report/i.test(value)) terms.add(value);
  }
  for (const term of ["PPTX", "PPT", "AGCPPT", "文档", "图层", "编辑", "图片", "图表", "正文", "标题", "汇报", "解析", "素材", "生成"]) {
    if (text.includes(term.toLowerCase()) || text.includes(term)) terms.add(term);
  }
  const cjkPhrases = text.match(/[\u4e00-\u9fa5]{4,}/g) ?? [];
  for (const phrase of cjkPhrases) {
    if (!/本页|主题|目标|内容|产品汇报/.test(phrase)) terms.add(phrase.slice(0, 8));
  }
  return Array.from(terms);
}
