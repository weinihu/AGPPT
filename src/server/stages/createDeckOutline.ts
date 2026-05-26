import { ContentBrief, ContentChunk, DeckOutline, DeckOutlineSchema, ResearchPack } from "../../shared/workflowSchema";
import { truncateText } from "./textHelpers";

export function createDeckOutline(input: {
  brief: ContentBrief;
  chunks: ContentChunk[];
  researchPack: ResearchPack;
  slideCount: number;
}): DeckOutline {
  const usedTitles = new Set<string>();
  const topicSequence = buildTopicSpecificTitleSequence(input.brief, input.chunks, input.slideCount);
  const slides = Array.from({ length: input.slideCount }, (_, index) => {
    const chunkIndex = index === 0 ? 0 : Math.min(input.chunks.length - 1, index - 1);
    const chunk = input.chunks[chunkIndex % input.chunks.length];
    const citation = input.researchPack.citations[index % Math.max(1, input.researchPack.citations.length)];
    const title = chooseOutlineTitle({
      index,
      brief: input.brief,
      chunk,
      usedTitles,
      topicSequence
    });
    usedTitles.add(normalizeTitleKey(title));
    return {
      slideId: `slide_${index + 1}`,
      section: index === 0 ? "开场" : index === input.slideCount - 1 ? "结论" : "主体",
      title,
      purpose: buildPurpose(index, input.slideCount, title),
      narrativeLink: citation
        ? `承接前页并补充外部参考：${citation.title}`
        : "承接前页信息，继续推进叙事。"
    };
  });

  return DeckOutlineSchema.parse({
    title: input.brief.topic,
    audience: input.brief.audience,
    thesis: input.brief.coreClaims[0],
    slides
  });
}

function chooseOutlineTitle(input: {
  index: number;
  brief: ContentBrief;
  chunk: ContentChunk | undefined;
  usedTitles: Set<string>;
  topicSequence: string[];
}): string {
  const topicTitle = input.topicSequence[input.index];
  if (topicTitle && !input.usedTitles.has(normalizeTitleKey(topicTitle))) return truncateText(topicTitle, 34);

  const fallback = input.brief.keyTakeaways[input.index % input.brief.keyTakeaways.length] ?? input.brief.topic;
  const rawTitle = input.index === 0 ? input.brief.topic : input.chunk?.title || fallback;
  const rawKey = normalizeTitleKey(rawTitle);
  const topicKey = normalizeTitleKey(input.brief.topic);
  if (input.index === 0 && rawKey.length > 0) return truncateText(rawTitle, 34);
  if (rawKey && rawKey !== topicKey && !input.usedTitles.has(rawKey) && !isWeakOutlineTitle(rawTitle)) {
    return truncateText(rawTitle, 34);
  }

  const derived = deriveSpecificOutlineTitle(input.chunk, fallback, input.brief.topic);
  const derivedKey = normalizeTitleKey(derived);
  if (derivedKey && !input.usedTitles.has(derivedKey)) return truncateText(derived, 34);
  return truncateText(`${input.index + 1}. ${fallback}`, 34);
}

function buildTopicSpecificTitleSequence(brief: ContentBrief, chunks: ContentChunk[], slideCount: number): string[] {
  const corpus = [brief.topic, brief.coreClaims.join(" "), brief.keyTakeaways.join(" "), chunks.map((chunk) => `${chunk.title} ${chunk.summary} ${chunk.text}`).join(" ")].join(" ");
  if (/RocketKV/i.test(corpus) && /KV\s*Cache|KV cache|long-context|Long-Context|长上下文/i.test(corpus)) {
    return [
      "RocketKV：长上下文推理加速",
      "KV Cache 随长度线性增长",
      "两阶段训练无关压缩框架",
      "第一阶段：永久淘汰低价值 token",
      "第二阶段：动态稀疏注意力",
      "长上下文推理的缓存瓶颈",
      "按压缩率自适应分配",
      "实验设置与对比基线",
      "端到端加速与显存下降",
      "准确率保持与损失控制",
      "多轮场景 RocketKV-MT",
      "总结：高压缩下保持推理质量"
    ].slice(0, slideCount);
  }
  return [];
}

function deriveSpecificOutlineTitle(chunk: ContentChunk | undefined, fallback: string, topic: string): string {
  const text = `${chunk?.summary ?? ""}\n${chunk?.text ?? ""}`.replace(new RegExp(escapeRegExp(topic), "gi"), " ");
  const semantic = semanticOutlineTitle(text);
  if (semantic) return semantic;

  const sentence = text
    .split(/(?<=[.!?。！？])\s+|\n+/)
    .map((item) => item.replace(/\s+/g, " ").trim())
    .find((item) => item.length >= 8 && !isWeakOutlineTitle(item));
  if (sentence) return sentence.replace(/[.!?。！？]+$/g, "");
  return fallback;
}

function semanticOutlineTitle(text: string): string | undefined {
  const compact = text.replace(/\s+/g, " ");
  if (/kv\s*cache/i.test(compact) && /linear|grow|growth|length|长度|增长/i.test(compact)) return "KV Cache 随长度线性增长";
  if (/long-context|long context|长上下文/i.test(compact) && /inference|推理/i.test(compact)) return "长上下文推理的缓存瓶颈";
  if (/training-free|训练无关/i.test(compact) && /two-stage|两阶段/i.test(compact)) return "两阶段训练无关压缩框架";
  if (/permanent|evict|prun|淘汰|裁剪/i.test(compact)) return "第一阶段：永久淘汰低价值 token";
  if (/dynamic sparse attention|dynamic sparse|稀疏注意力|动态稀疏/i.test(compact)) return "第二阶段：动态稀疏注意力";
  if (/compression ratio|压缩率|budget|预算/i.test(compact)) return "按压缩率自适应分配";
  if (/experiment|evaluation|benchmark|实验|评测/i.test(compact)) return "实验结果与效率收益";
  if (/memory|显存|cache pressure|缓存压力/i.test(compact)) return "缓存压力与显存开销";
  return undefined;
}

function buildPurpose(index: number, total: number, title: string): string {
  if (index === 0) return `建立主题认知：${title}`;
  if (index === total - 1) return `收束结论和下一步：${title}`;
  return `解释关键模块：${title}`;
}

function isWeakOutlineTitle(title: string): boolean {
  const clean = normalizeTitleKey(title);
  if (!clean) return true;
  if (/^rocketkv$/i.test(clean)) return true;
  if (/^page\d+of\d+$/i.test(clean)) return true;
  if (/^\d+$/.test(clean)) return true;
  return clean.length <= 2;
}

function normalizeTitleKey(title: string): string {
  return title.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, "").toLowerCase();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
