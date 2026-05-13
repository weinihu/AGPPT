import { nanoid } from "nanoid";
import {
  DeckSpec,
  DeckSpecSchema,
  GenerateDeckOptions,
  GenerateDeckOptionsSchema,
  ImageLayer,
  Layer,
  LayerGroup,
  ShapeLayer,
  SlideSpec,
  TextLayer
} from "../../shared/schema";
import { buildDeckWorkflow } from "../orchestrator/workflow";

type CreateOfflineDeckInput = {
  text: string;
  options?: Partial<GenerateDeckOptions>;
};

type ContentSection = {
  heading: string | undefined;
  body: string;
  topic: string;
  sentences: string[];
};

type BuildOutlineArgs = {
  sections: ContentSection[];
  slideCount: number;
  title: string;
};

type BuildBodyBulletsArgs = {
  sections: ContentSection[];
  index: number;
  total: number;
  title: string;
  point: string;
  purpose: string;
};

const DEFAULT_TITLE = "自动生成演示文稿";
const DEFAULT_SECTION_TOPIC = "关键内容拆解";
const GENERIC_HEADINGS = new Set([
  "文档目的",
  "现状问题",
  "背景",
  "目标",
  "实施路径",
  "解决方案",
  "总结",
  "结论",
  "下一步",
  "建议",
  "概述",
  "说明"
]);

const STRUCTURAL_CUE_RE = /\u76ee\u6807|\u73b0\u72b6|\u884c\u52a8|\u4ef7\u503c|\u98ce\u9669/;

const themes: Record<GenerateDeckOptions["style"], DeckSpec["theme"]> = {
  executive: {
    name: "Executive Clarity",
    background: "#F6F4EF",
    surface: "#FFFFFF",
    primary: "#16324F",
    accent: "#B66A3C",
    text: "#17202A",
    mutedText: "#667085"
  },
  research: {
    name: "Research Editorial",
    background: "#F7F8FA",
    surface: "#FFFFFF",
    primary: "#2E5E4E",
    accent: "#C7A756",
    text: "#1E2528",
    mutedText: "#637178"
  },
  product: {
    name: "Product System",
    background: "#F4F7F9",
    surface: "#FFFFFF",
    primary: "#245B73",
    accent: "#D2875B",
    text: "#17212B",
    mutedText: "#65717C"
  },
  minimal: {
    name: "Minimal Ink",
    background: "#FAFAF8",
    surface: "#FFFFFF",
    primary: "#202124",
    accent: "#8A9A5B",
    text: "#202124",
    mutedText: "#6F746F"
  }
};

export function createOfflineDeck(input: CreateOfflineDeckInput): DeckSpec {
  const text = normalizeText(input.text);
  const options = GenerateDeckOptionsSchema.parse(input.options ?? {});
  const paragraphs = splitParagraphs(text);
  const sections = buildSections(paragraphs);
  const title = extractTitle(text, sections);
  const outline = buildOutline({
    sections,
    slideCount: options.slideCount,
    title
  });
  const theme = themes[options.style];
  const slides = outline.map((point, index) =>
    buildSlide({
      point,
      index,
      total: outline.length,
      title,
      sections,
      style: options.style,
      theme
    })
  );

  return DeckSpecSchema.parse({
    id: `deck_${nanoid(8)}`,
    title,
    sourceSummary: summarizeText(sections),
    audience: options.audience,
    style: options.style,
    language: "zh",
    outline,
    theme,
    slides,
    workflow: buildDeckWorkflow(slides),
    reviewChecklist: [
      "每页保留可编辑文本层，不生成整页截图。",
      "图片层只承担背景、插图或局部信息图，需附带 prompt 和 alt。",
      "图层按 order 从底到顶堆叠，便于后续编辑。",
      "同一套主题色、字体和版式节奏贯穿全文。"
    ]
  });
}

function normalizeText(text: string): string {
  return text.replace(/\r/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function splitParagraphs(text: string): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);
  return paragraphs.length > 0 ? paragraphs : [text];
}

function buildSections(paragraphs: string[]): ContentSection[] {
  const sections = paragraphs
    .map((paragraph) => {
      const lines = paragraph
        .split(/\n+/)
        .map((line) => line.replace(/^#+\s*/, "").trim())
        .filter(Boolean);

      if (lines.length === 0) {
        return null;
      }

      const firstLine = lines[0];
      const useFirstLineAsHeading = lines.length > 1 && looksLikeHeadingLine(firstLine);
      const heading = useFirstLineAsHeading ? cleanHeadingLine(firstLine) : undefined;
      const body = (useFirstLineAsHeading ? lines.slice(1) : lines).join(" ").trim();
      const sentenceSource = body || lines.join(" ");
      const sentences = uniqueTextItems(
        splitSentences(sentenceSource)
          .map((sentence) => stripLeadingLabel(sentence))
          .filter(isReadableText)
      );
      const topic = deriveSectionTopic({
        heading,
        body,
        sentences
      });

      if (!heading && !body && sentences.length === 0) {
        return null;
      }

      return {
        heading,
        body,
        topic,
        sentences
      };
    })
    .filter((section): section is ContentSection => Boolean(section));

  if (sections.length > 0) {
    return sections;
  }

  return [
    {
      heading: undefined,
      body: paragraphs.join(" ").trim(),
      topic: DEFAULT_SECTION_TOPIC,
      sentences: splitSentences(paragraphs.join(" "))
    }
  ];
}

function deriveSectionTopic(section: {
  heading?: string;
  body: string;
  sentences: string[];
}): string {
  const heading = section.heading ? stripLeadingLabel(section.heading) : "";
  if (isReadableTopic(heading) && !isGenericHeading(heading)) {
    return compactSentence(heading, 28);
  }

  if (section.body) {
    const bodyTopic = naturalizeTopic(section.body, 28);
    if (isReadableTopic(bodyTopic)) {
      return bodyTopic;
    }
  }

  for (const sentence of section.sentences) {
    const topic = naturalizeTopic(sentence, 28);
    if (isReadableTopic(topic)) {
      return topic;
    }
  }

  if (heading && isReadableText(heading)) {
    return compactSentence(heading, 28);
  }

  return DEFAULT_SECTION_TOPIC;
}

function extractTitle(text: string, sections: ContentSection[]): string {
  const rawLines = text
    .split(/\n+/)
    .map((line) => line.replace(/^#+\s*/, "").trim())
    .filter(Boolean);

  for (const line of rawLines) {
    const title = naturalizeTopic(line, 24);
    if (isReadableTitle(title) && !hasNumberingPrefix(line)) {
      return title;
    }
  }

  for (const section of sections) {
    if (isReadableTitle(section.topic)) {
      return compactSentence(section.topic, 24);
    }
  }

  const sentenceCandidate = splitSentences(text)
    .map((sentence) => naturalizeTopic(sentence, 24))
    .find((candidate) => isReadableTitle(candidate));

  return sentenceCandidate || DEFAULT_TITLE;
}

function summarizeText(sections: ContentSection[]): string {
  const merged = uniqueTextItems(
    sections.flatMap((section) => [section.topic, ...section.sentences]).filter(isReadableText)
  ).join(" ");
  return compactSentence(merged, 120);
}

function buildOutline(args: BuildOutlineArgs): string[] {
  const { sections, slideCount, title } = args;
  const middleCount = Math.max(1, slideCount - 2);
  const rawCandidates = uniqueTextItems(
    sections
      .flatMap((section) => [
        section.topic,
        ...section.sentences.map((sentence) => naturalizeTopic(sentence, 34))
      ])
      .map((item) => naturalizeTopic(item, 34))
      .filter((item) => isReadableOutlineItem(item, title))
  );

  const middle: string[] = [];
  for (const candidate of rawCandidates) {
    if (!isSimilarTopic(candidate, title) && !middle.some((item) => isSimilarTopic(item, candidate))) {
      middle.push(candidate);
    }
    if (middle.length >= middleCount) {
      break;
    }
  }

  for (const fallback of buildFallbackOutlineItems(title)) {
    if (middle.length >= middleCount) {
      break;
    }
    if (!middle.some((item) => isSimilarTopic(item, fallback))) {
      middle.push(fallback);
    }
  }

  return [
    `${title}的核心判断`,
    ...middle.slice(0, middleCount),
    `${title}的行动重点与下一步`
  ];
}

function buildFallbackOutlineItems(title: string): string[] {
  return [
    `${title}的现状与关键约束`,
    `${title}的推进抓手与协同路径`,
    `${title}的业务价值与衡量方式`,
    `${title}的风险控制与落地节奏`
  ];
}

function splitSentences(text: string): string[] {
  const normalized = text.replace(/\n+/g, "。");
  return normalized
    .split(/(?<=[。！？!?；;])/)
    .map((sentence) => sentence.trim())
    .map((sentence) => sentence.replace(/^[•·\-–—\s]+/, "").trim())
    .filter((sentence) => sentence.length > 0)
    .filter(isReadableText);
}

function compactSentence(text: string, maxLength: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) {
    return clean;
  }
  return `${clean.slice(0, maxLength - 1).trim()}…`;
}

function buildSlide(args: {
  point: string;
  index: number;
  total: number;
  title: string;
  sections: ContentSection[];
  style: GenerateDeckOptions["style"];
  theme: DeckSpec["theme"];
}): SlideSpec {
  const { point, index, total, title, sections, style, theme } = args;
  const slideNumber = index + 1;
  const layout: SlideSpec["layout"] =
    index === 0 ? "cover" : index === total - 1 ? "summary" : index % 3 === 0 ? "section" : "split";
  const slideTitle = index === 0 ? title : point;
  const purpose =
    layout === "cover"
      ? "建立主题认知并快速说明业务背景"
      : layout === "summary"
        ? "收束结论并明确后续行动"
        : "解释关键内容并给出可执行信息";
  const body = buildBodyBullets({
    sections,
    index,
    total,
    title,
    point: slideTitle,
    purpose
  });
  const visualPrompt = buildVisualPrompt({
    title,
    point: slideTitle,
    purpose,
    style,
    slideNumber
  });
  const layers = buildSlideLayers({
    body,
    layout,
    slideNumber,
    slideTitle,
    theme,
    total,
    visualPrompt
  });

  return {
    id: `slide_${slideNumber}`,
    title: slideTitle,
    purpose,
    layout,
    backgroundColor: theme.background,
    visualPrompt,
    speakerNotes: `本页要点：${body.join("；")}`,
    layerGroups: buildLayerGroups(layers),
    layers: layers.sort((a, b) => a.order - b.order)
  };
}

function buildSlideLayers(args: {
  body: string[];
  layout: SlideSpec["layout"];
  slideNumber: number;
  slideTitle: string;
  theme: DeckSpec["theme"];
  total: number;
  visualPrompt: string;
}): Layer[] {
  const { body, layout, slideNumber, slideTitle, theme, total, visualPrompt } = args;
  const kicker = `SLIDE ${String(slideNumber).padStart(2, "0")}`;
  const caption = "AI 视觉素材层，可单独替换或删除";
  const footer = `${slideNumber}/${total}  ${theme.name}`;
  const alt = `用于呈现“${slideTitle}”的局部插图素材`;

  if (layout === "cover") {
    return [
      shapeLayer("background", 0, 0, 0, 1, 1, "rect", theme.background),
      shapeLayer("surface-panel", 1, 0.06, 0.16, 0.58, 0.66, "roundRect", theme.surface, "#E1E7EA"),
      shapeLayer("accent-bar", 2, 0.06, 0.16, 0.012, 0.66, "rect", theme.accent),
      textLayer("kicker", 3, 0.095, 0.21, 0.24, 0.045, kicker, 10, theme.accent, true, "kicker"),
      textLayer("title", 4, 0.095, 0.29, 0.47, 0.18, slideTitle, 29, theme.text, true, "title"),
      textLayer("body", 5, 0.098, 0.53, 0.42, 0.18, body.join("\n"), 13, theme.mutedText, false, "body"),
      imageLayer("visual-asset", 6, 0.68, 0.2, 0.24, 0.36, visualPrompt, alt),
      shapeLayer("image-caption-rule", 7, 0.68, 0.61, 0.24, 0.01, "rect", theme.accent),
      textLayer("caption", 8, 0.68, 0.65, 0.24, 0.08, caption, 9, theme.mutedText, false, "caption"),
      textLayer("footer", 9, 0.095, 0.76, 0.34, 0.04, footer, 8, theme.mutedText, false, "footer")
    ];
  }

  if (layout === "section") {
    return [
      shapeLayer("background", 0, 0, 0, 1, 1, "rect", theme.background),
      shapeLayer("surface-panel", 1, 0.08, 0.14, 0.84, 0.68, "roundRect", theme.surface, "#E1E7EA"),
      shapeLayer("accent-bar", 2, 0.08, 0.14, 0.84, 0.018, "rect", theme.accent),
      textLayer("kicker", 3, 0.12, 0.2, 0.2, 0.045, kicker, 10, theme.accent, true, "kicker"),
      textLayer("title", 4, 0.12, 0.29, 0.36, 0.22, slideTitle, 27, theme.text, true, "title"),
      textLayer("body", 5, 0.54, 0.26, 0.31, 0.26, body.join("\n"), 14, theme.mutedText, false, "body"),
      imageLayer("visual-asset", 6, 0.12, 0.57, 0.26, 0.16, visualPrompt, alt),
      shapeLayer("image-caption-rule", 7, 0.54, 0.58, 0.31, 0.01, "rect", theme.accent),
      textLayer("caption", 8, 0.54, 0.62, 0.28, 0.07, caption, 9, theme.mutedText, false, "caption"),
      textLayer("footer", 9, 0.12, 0.76, 0.34, 0.04, footer, 8, theme.mutedText, false, "footer")
    ];
  }

  if (layout === "summary") {
    return [
      shapeLayer("background", 0, 0, 0, 1, 1, "rect", theme.background),
      shapeLayer("surface-panel", 1, 0.07, 0.14, 0.86, 0.68, "roundRect", theme.surface, "#E1E7EA"),
      shapeLayer("accent-bar", 2, 0.07, 0.72, 0.86, 0.018, "rect", theme.accent),
      textLayer("kicker", 3, 0.11, 0.2, 0.22, 0.045, kicker, 10, theme.accent, true, "kicker"),
      textLayer("title", 4, 0.11, 0.29, 0.38, 0.18, slideTitle, 25, theme.text, true, "title"),
      textLayer("body", 5, 0.11, 0.52, 0.48, 0.18, body.join("\n"), 14, theme.mutedText, false, "body"),
      imageLayer("visual-asset", 6, 0.68, 0.25, 0.18, 0.22, visualPrompt, alt),
      shapeLayer("image-caption-rule", 7, 0.68, 0.52, 0.18, 0.01, "rect", theme.accent),
      textLayer("caption", 8, 0.66, 0.56, 0.22, 0.08, caption, 9, theme.mutedText, false, "caption"),
      textLayer("footer", 9, 0.11, 0.76, 0.34, 0.04, footer, 8, theme.mutedText, false, "footer")
    ];
  }

  return [
    shapeLayer("background", 0, 0, 0, 1, 1, "rect", theme.background),
    shapeLayer("surface-panel", 1, 0.055, 0.11, 0.56, 0.78, "roundRect", theme.surface, "#E3E7EA"),
    shapeLayer("accent-bar", 2, 0.055, 0.11, 0.01, 0.78, "rect", theme.accent),
    textLayer("kicker", 3, 0.085, 0.15, 0.26, 0.045, kicker, 10, theme.accent, true, "kicker"),
    textLayer("title", 4, 0.085, 0.21, 0.46, 0.16, slideTitle, 25, theme.text, true, "title"),
    textLayer("body", 5, 0.088, 0.41, 0.44, 0.28, body.join("\n"), 14, theme.mutedText, false, "body"),
    imageLayer("visual-asset", 6, 0.66, 0.18, 0.27, 0.46, visualPrompt, alt),
    shapeLayer("image-caption-rule", 7, 0.66, 0.69, 0.27, 0.01, "rect", theme.accent),
    textLayer("caption", 8, 0.66, 0.72, 0.27, 0.07, caption, 9, theme.mutedText, false, "caption"),
    textLayer("footer", 9, 0.085, 0.83, 0.36, 0.04, footer, 8, theme.mutedText, false, "footer")
  ];
}

function buildLayerGroups(layers: Layer[]): LayerGroup[] {
  const byName = new Map(layers.map((layer) => [layer.name, layer.id]));
  return [
    {
      id: "group_background",
      name: "背景与版面骨架",
      purpose: "控制底色、内容面板和强调线条，保持页面结构清晰。",
      layerIds: pickLayerIds(byName, ["background", "surface-panel", "accent-bar"])
    },
    {
      id: "group_content",
      name: "可编辑文本内容",
      purpose: "承载标题、正文和页内说明，全部保持为 PPT 可编辑文本。",
      layerIds: pickLayerIds(byName, ["kicker", "title", "body"])
    },
    {
      id: "group_visual_asset",
      name: "AI 素材与图注",
      purpose: "包含局部插图 prompt、素材占位和图注，可单独生成或替换。",
      layerIds: pickLayerIds(byName, ["visual-asset", "image-caption-rule", "caption"])
    },
    {
      id: "group_footer",
      name: "页脚信息",
      purpose: "显示页码和主题信息，保持整套 PPT 的导航一致性。",
      layerIds: pickLayerIds(byName, ["footer"])
    }
  ].filter((group) => group.layerIds.length > 0);
}

function pickLayerIds(byName: Map<string, string>, names: string[]): string[] {
  return names.map((name) => byName.get(name)).filter((id): id is string => Boolean(id));
}

function buildBodyBullets(args: BuildBodyBulletsArgs): string[] {
  const { sections, index, total, title, point, purpose } = args;
  const sentencePool = uniqueTextItems(
    sections
      .flatMap((section) => section.sentences.map((sentence) => compactSentence(stripLeadingLabel(sentence), 42)))
      .filter(isReadableText)
  );
  const start = Math.max(0, (index - 1) * 2);
  const selected: string[] = [];

  if (sentencePool.length > 0) {
    for (let offset = 0; offset < sentencePool.length && selected.length < 3; offset += 1) {
      const sentence = sentencePool[(start + offset) % sentencePool.length];
      if (!selected.some((item) => isSimilarTopic(item, sentence))) {
        selected.push(sentence);
      }
    }
  }

  for (const fallback of buildFallbackBullets({ title, point, purpose, index, total })) {
    if (selected.length >= 3) {
      break;
    }
    if (!selected.some((item) => isSimilarTopic(item, fallback))) {
      selected.push(fallback);
    }
  }

  const finalBullets = selected.slice(0, 3);
  if (index > 0 && index < total - 1 && finalBullets.length > 0 && !finalBullets.some(hasStructuralCue)) {
    finalBullets[finalBullets.length - 1] =
      `\u884c\u52a8\u91cd\u70b9\uff1a\u56f4\u7ed5\u201c${point}\u201d\u660e\u786e\u4e0b\u4e00\u6b65\u63a8\u8fdb\u8def\u5f84`;
  }

  return finalBullets.map((item) => `\u2022 ${item}`);
}

function hasStructuralCue(text: string): boolean {
  return STRUCTURAL_CUE_RE.test(text);
}

function buildFallbackBullets(args: {
  title: string;
  point: string;
  purpose: string;
  index: number;
  total: number;
}): string[] {
  const { title, point, purpose, index, total } = args;
  if (index === 0) {
    return [
      `背景判断：本次内容聚焦“${title}”的核心问题与业务机会`,
      `汇报重点：围绕“${point}”说明当前现状、关键变化和推进方向`,
      `阅读预期：帮助听众在开场阶段快速建立统一认知`
    ];
  }

  if (index === total - 1) {
    return [
      `行动重点：围绕“${title}”明确下一阶段的优先事项`,
      "协同要求：把负责人、时间节点和资源安排提前对齐",
      "结果衡量：用效率、质量和业务反馈验证推进效果"
    ];
  }

  return [
    `现状判断：从“${point}”定位当前最需要解决的业务约束`,
    "关键动作：把策略拆成可执行的步骤、责任人与协作关系",
    `页面用途：${purpose}`
  ];
}

function buildVisualPrompt(args: {
  title: string;
  point: string;
  purpose: string;
  style: GenerateDeckOptions["style"];
  slideNumber: number;
}): string {
  return [
    "为一页可编辑商业 PPT 生成单独插图素材，不要包含任何文字、标题、页码、水印或整页幻灯片截图。",
    `页面主题：${args.point}。`,
    `页面用途：${args.purpose}。`,
    `内容语境：该页属于“${args.title}”这套汇报的第 ${args.slideNumber} 页，需要帮助观众理解本页业务信息。`,
    `风格要求：${args.style}，现代、克制、清晰，适合作为右侧局部视觉图层或信息插图。`,
    "画面重点：主体明确、结构简洁、留白充足、浅色背景、边缘干净，便于与文本层叠放。"
  ].join(" ");
}

function buildLayerPrompt(kind: string, name: string, purpose: string): string {
  return `图层类型：${kind}。图层名称：${name}。用途：${purpose}。保持为独立可编辑图层，不要合并成整页图片。`;
}

function shapeLayer(
  name: string,
  order: number,
  x: number,
  y: number,
  w: number,
  h: number,
  shape: ShapeLayer["shape"],
  fill?: string,
  stroke?: string
): ShapeLayer {
  return {
    id: `${name}_${order}`,
    kind: "shape",
    name,
    order,
    layerPrompt: buildLayerPrompt(
      "形状",
      name,
      fill ? `绘制 ${fill} 色块或分隔元素，用于建立页面层级与版式结构` : "绘制透明结构层"
    ),
    x,
    y,
    w,
    h,
    opacity: 1,
    shape,
    fill,
    stroke
  };
}

function textLayer(
  name: string,
  order: number,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  fontSize: number,
  color: string,
  bold: boolean,
  role: TextLayer["role"]
): TextLayer {
  return {
    id: `${name}_${order}`,
    kind: "text",
    name,
    order,
    layerPrompt: buildLayerPrompt("文本", name, `保留为可编辑文字，内容为“${compactSentence(text, 40)}”`),
    x,
    y,
    w,
    h,
    opacity: 1,
    role,
    text,
    fontSize,
    fontFace: "Microsoft YaHei",
    color,
    bold,
    align: "left",
    valign: "top"
  };
}

function imageLayer(
  name: string,
  order: number,
  x: number,
  y: number,
  w: number,
  h: number,
  prompt: string,
  alt: string
): ImageLayer {
  return {
    id: `${name}_${order}`,
    kind: "image",
    name,
    order,
    layerPrompt: buildLayerPrompt("图片素材", name, "根据 prompt 生成独立插图素材，作为局部视觉层叠放在页面中"),
    x,
    y,
    w,
    h,
    opacity: 1,
    prompt,
    negativePrompt: "文字、水印、logo、复杂边框、低清晰度、整页 PPT 截图",
    alt,
    assetStatus: "prompt-only",
    fit: "cover"
  };
}

function looksLikeHeadingLine(line: string): boolean {
  const clean = line.replace(/^#+\s*/, "").trim();
  if (!clean) {
    return false;
  }
  if (hasNumberingPrefix(clean)) {
    return true;
  }
  return clean.length <= 18 && !/[。！？!?；;，,:：]/.test(clean);
}

function cleanHeadingLine(line: string): string {
  return stripLeadingLabel(line).replace(/[：:、，。；;]+$/g, "").trim();
}

function stripLeadingLabel(text: string): string {
  let clean = text.replace(/^#+\s*/, "").trim();
  clean = clean.replace(
    /^(?:(?:\d+(?:\.\d+)*|[（(]?\d+[）)]|[一二三四五六七八九十]+)[、.．\)\s-]*|第[一二三四五六七八九十\d]+[章节部分篇]\s*)+/,
    ""
  );
  clean = clean.trim();

  for (const heading of GENERIC_HEADINGS) {
    if (clean.startsWith(heading) && clean.length > heading.length) {
      clean = clean.slice(heading.length).replace(/^[：:\s、，。；;]+/, "").trim();
    }
  }

  return clean;
}

function naturalizeTopic(text: string, maxLength: number): string {
  const clean = stripLeadingLabel(text).replace(/\s+/g, " ").trim();
  if (!clean) {
    return "";
  }

  const clauses = clean
    .split(/[。！？!?；;：:\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

  const preferred =
    clauses.find((item) => !isGenericHeading(item) && item.replace(/\s+/g, "").length >= 4) ||
    clauses.find((item) => item.replace(/\s+/g, "").length >= 4) ||
    clean;

  return compactSentence(preferred.replace(/[，、,]+$/g, "").trim(), maxLength);
}

function hasNumberingPrefix(text: string): boolean {
  return /^(?:\d+(?:\.\d+)*|[（(]?\d+[）)]|[一二三四五六七八九十]+[、.．]|第[一二三四五六七八九十\d]+[章节部分篇])/.test(
    text.trim()
  );
}

function isGenericHeading(text: string): boolean {
  const clean = text.replace(/\s+/g, "");
  return GENERIC_HEADINGS.has(clean);
}

function isReadableText(text: string): boolean {
  const clean = text.replace(/\s+/g, "").trim();
  return clean.length >= 4 && /[\u4e00-\u9fa5A-Za-z]/.test(clean);
}

function isReadableTopic(text: string): boolean {
  return isReadableText(text) && !isGenericHeading(text) && !/^\d+(?:\.\d+)*$/.test(text.trim());
}

function isReadableTitle(text: string): boolean {
  const clean = text.replace(/\s+/g, "").trim();
  return clean.length >= 4 && clean.length <= 24 && isReadableTopic(text);
}

function isReadableOutlineItem(text: string, title: string): boolean {
  return isReadableTopic(text) && !hasNumberingPrefix(text) && !isSimilarTopic(text, `${title}的核心判断`);
}

function uniqueTextItems(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const key = normalizeForComparison(item);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(item.trim());
  }
  return result;
}

function normalizeForComparison(text: string): string {
  return text.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, "").toLowerCase();
}

function isSimilarTopic(left: string, right: string): boolean {
  const normalizedLeft = normalizeForComparison(left);
  const normalizedRight = normalizeForComparison(right);
  if (!normalizedLeft || !normalizedRight) {
    return false;
  }
  return (
    normalizedLeft === normalizedRight ||
    normalizedLeft.includes(normalizedRight) ||
    normalizedRight.includes(normalizedLeft)
  );
}
