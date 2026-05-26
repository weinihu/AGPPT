import {
  DesignSystem,
  SlideContentPrompt,
  SlideContent,
  SlideStoryboard,
  SourceDocumentImage,
  SlideVisualPrompt,
  SlideVisualPromptSchema
} from "../../shared/workflowSchema";
import type { PresentationProfile } from "../../shared/schema";

const fallbackTemplateRules: DesignSystem["templateRules"] = {
  templateCode: "REPORT-MASTER-01",
  brandMark:
    "Do not render any AGCPPT logo, AGCPPT wordmark, random logo, watermark, URL mark, or model signature. Keep the slide brand-neutral unless the user document explicitly provides a real brand.",
  titleAnchor: "Use the same title anchor on every slide: title starts from the same x/y grid and follows the same hierarchy.",
  footerFormat: "No visible footer, page number, template name, or logo inside the image2 page unless the user explicitly asks for one.",
  dividerRule: "Use the same thin accent divider language on every slide.",
  punctuation: "Use consistent punctuation across the deck. For Chinese mixed content, prefer full-width Chinese punctuation.",
  terminology: ["image2", "PPTX", "page-visual"]
};

type PromptLayoutStyleCandidate = {
  name: string;
  displayName?: string;
  reportCategory: string;
  format?: string;
  visualTone?: string;
  palette?: string;
  layoutPattern?: string;
  bestFor?: string;
  layoutSignature: string;
  styleContract: string;
  hardConstraints?: string[];
  softConstraints?: string[];
  positiveExamples: string[];
  negativeExamples: string[];
};

export function createSlideVisualPrompts(input: {
  designSystem: DesignSystem;
  storyboards: SlideStoryboard[];
  slideContents: SlideContent[];
  contentPrompts?: SlideContentPrompt[];
  sourceImages?: SourceDocumentImage[];
  presentationProfile?: PresentationProfile;
  layoutStyleCandidate?: PromptLayoutStyleCandidate;
}): SlideVisualPrompt[] {
  return input.slideContents.map((content, index) => {
    const storyboard = input.storyboards.find((item) => item.slideId === content.slideId) ?? input.storyboards[index];
    const contentPrompt = input.contentPrompts?.find((item) => item.slideId === content.slideId);
    const sourceImage = selectRelevantSourceImage(input.sourceImages, content, storyboard, index);
    const visualExpression = safePromptContext(storyboard?.visualExpression, "premium presentation composition");
    const templateRules = input.designSystem.templateRules ?? fallbackTemplateRules;
    const layoutCandidate = input.layoutStyleCandidate;
    const profile = input.presentationProfile;
    const sourceTitleForImage = safePromptContext(content.title, "Untitled");
    const visibleTitle = normalizeVisibleTitle(sourceTitleForImage);
    const bullets = content.bullets
      .slice(0, 3)
      .map((bullet) => clipVisibleText(removeTrailingPunctuation(safePromptContext(bullet, "")), 26))
      .filter(Boolean);
    const approvedDiagramLabels = buildApprovedDiagramLabels(visibleTitle, bullets);
    const selectedPalette = layoutCandidate?.palette?.trim();
    const pageStyle = [
      `${input.designSystem.name} full-page presentation slide`,
      `font family ${input.designSystem.fontFamily}`,
      selectedPalette
        ? `selected candidate palette overrides the generic category palette: ${selectedPalette}`
        : `palette background ${input.designSystem.colors.background}, surface ${input.designSystem.colors.surface}, primary ${input.designSystem.colors.primary}, accent ${input.designSystem.colors.accent}, text ${input.designSystem.colors.text}`,
      "readable Chinese and English text, clean diagram blocks, professional report aesthetics, no watermark"
    ].join("; ");
    const deckSpecLock = buildDeckSpecLock({
      designSystem: input.designSystem,
      layoutCandidate,
      profile
    });
    const exactText = [
      `Title: ${visibleTitle}`,
      `Bullets: ${bullets.filter(Boolean).join("；")}`
    ].join("；");
    const keyMessage = safePromptContext(storyboard?.keyMessage, content.bullets[0] ?? content.title);
    const sourceTitle = safePromptContext(contentPrompt?.title, "");
    const titlePunctuationLock = buildTitlePunctuationLock(sourceTitleForImage, visibleTitle);
    const processLabelLock = buildProcessLabelLock(content.bullets);
    const candidateHardRules = (layoutCandidate?.hardConstraints ?? [
      "same icon family",
      "no emoji icons",
      "no watermark",
      "readable 1920x1080 page"
    ])
      .slice(0, 2)
      .map((rule) => clipPromptText(rule, 24))
      .join(" | ");
    const candidateSoftRules = (layoutCandidate?.softConstraints ?? [
      "concise bullets",
      "balanced whitespace",
      "simple charts",
      "clear hierarchy"
    ])
      .slice(0, 2)
      .map((rule) => clipPromptText(rule, 24))
      .join(" | ");
    const positiveExamples = (layoutCandidate?.positiveExamples ?? [
      "finished professional report page",
      "readable title and concise supporting visual"
    ])
      .slice(0, 2)
      .join(" | ");
    const negativeExamples = (layoutCandidate?.negativeExamples ?? [
      "no watermark",
      "no prompt text",
      "no placeholder text",
      "no fake metrics"
    ])
      .slice(0, 3)
      .join(" | ");
    const candidateContext = layoutCandidate
      ? [
          `Selected layout/UI style candidate: ${layoutCandidate.name}${layoutCandidate.displayName ? ` (${layoutCandidate.displayName})` : ""}; report category remains ${layoutCandidate.reportCategory}; layout signature ${layoutCandidate.layoutSignature}.`,
          selectedPalette ? `Palette: ${selectedPalette}. This palette is mandatory.` : "",
          layoutCandidate.layoutPattern ? `Layout pattern: ${clipPromptText(layoutCandidate.layoutPattern, 48)}.` : "",
          `Style contract summary: ${clipPromptText(layoutCandidate.styleContract, 48)}`
        ]
          .filter(Boolean)
          .join(" ")
      : "Selected layout/UI style candidate: default report layout; keep the report category unchanged and vary layout through structure, hierarchy and information rhythm.";
    const sourceFigureInstruction = sourceImage
      ? [
          `Reserve a clean source-figure area for original uploaded document figure ${sourceImage.id}${sourceImage.page ? ` from page ${sourceImage.page}` : ""}.`,
          "The actual uploaded document figure will be overlaid by PPT as a separate replaceable image layer after generation; do not redraw, reinterpret, or invent the source figure.",
          "Keep that source-figure area clear, balanced, and intentionally framed; use only subtle background framing, no fake chart labels, no placeholder bars, no invented legends.",
          `Source figure alt context: ${clipPromptText(sourceImage.alt, 100)}.`
        ].join(" ")
      : "";

    return SlideVisualPromptSchema.parse({
      id: `visual_prompt_${content.slideId}`,
      slideId: content.slideId,
      layerId: "visual-reference",
      prompt: [
        `Create a complete full-page 16:9 PPT visual image at 1920x1080 for slide ${index + 1}/${input.slideContents.length}.`,
        "Render a finished slide, not background, illustration, wireframe, mockup, or placeholder.",
        "Render exact readable slide text inside the page image. The image must include the real title, body bullets, a clear diagram or evidence area, and template details in one coherent slide.",
        `Exact visible text to render: ${exactText}.`,
        deckSpecLock,
        profile
          ? `Report type expression strategy: content density ${profile.contentDensity}; text strategy ${profile.textStrategy}; visual strategy ${profile.visualStrategy}; review focus ${profile.reviewStrategy}.`
          : "",
        profile?.contentDensity === "explanatory"
          ? "This is an explanatory report page: enough text is allowed when it clarifies mechanism, background, path or limitation, but it must be grouped into readable blocks and paired with a diagram."
          : "",
        profile?.contentDensity === "visual-led"
          ? "This is a visual-led report page: use a large visual structure, large title, short claims and very few bullets; do not render dense explanatory paragraphs."
          : "",
        profile?.contentDensity === "structured"
          ? "This is a structured teaching or implementation page: use step cards, route lanes, example blocks or recap areas with a clear learning/execution path."
          : "",
        `Allowed visible text only: title, bullets, and these short diagram labels copied from the source content: ${approvedDiagramLabels.join(" | ")}.`,
        "Use at most three body bullets. Keep bullets to one line or two short wrapped lines. Do not number bullets or add numeric prefixes. Do not add trailing punctuation to the slide title.",
        `Semantic adaptation: understand "${clipPromptText(visibleTitle, 34)}" and message "${clipPromptText(keyMessage, 44)}"; choose layout, metaphor and color from meaning.`,
        "Do not force this slide into a fixed template; make layout and metaphor fit this exact topic.",
        "Visual hierarchy must be: title/key message first, metaphor/evidence second, atmosphere/detail third.",
        "This page must feel specific to this slide; another title should break the visual logic.",
        "Single-slide regeneration contract: this prompt is self-contained and regenerates only this slide.",
        "Do not render any visible footer; no page number, theme label, footer text, badge or QA stamp. Never render the word Approved.",
        "Body bullet phrases may appear only in the body bullet list, not inside diagram cards or badges.",
        "Diagram labels must be short: max 8 Chinese characters or 16 Latin characters; use icon-only cards when labels are long.",
        "Do not add generic section headers such as research index, key findings, constraints, input sequence, candidate set, or output result.",
        "No placeholder bars or line-only panels: visible panels need allowed text or must stay purely graphical.",
        "Do not invent extra labels, unprovided file formats, unprovided metrics, percentages, ratings, input sources, or capabilities.",
        "No ellipsis or clipped text: wrap approved short labels; never render ellipsis marks.",
        "Never create abbreviated partial labels such as cropped KVCache fragments; use complete short labels or icon-only cards.",
        titlePunctuationLock,
        processLabelLock,
        "For compact diagram labels, prefer short terms like \"image2 出图\" instead of long raw model names such as \"gpt-image-2\".",
        "If the slide needs workflow, chart, card or evidence areas, labels must be shortened copies of approved text; captions must not introduce new facts.",
        sourceFigureInstruction,
        "Icon rule: clean vector line icons only; no emoji, stickers, mascots or random logos; keep one icon family, stroke and color treatment.",
        candidateContext,
        `Hard constraints from selected layout candidate: ${candidateHardRules}.`,
        `Soft constraints from selected layout candidate: ${candidateSoftRules}.`,
        `Visual structure: ${visualExpression}. Core message: ${clipPromptText(keyMessage, 120)}.`,
        sourceTitle ? `Report content source title: ${sourceTitle}.` : "",
        `Unified design style: ${pageStyle}. Shape language: ${clipPromptText(input.designSystem.shapeStyle, 72)}.`,
        `shared style contract: ${templateRules.templateCode}; same title lockup, same footer policy, same divider language, same icon family, same color palette, same spacing rhythm, same punctuation style across every slide.`,
        `Template brand/logo rule: ${templateRules.brandMark}`,
        `Master template: ${templateRules.templateCode}. ${templateRules.titleAnchor} ${templateRules.footerFormat} ${templateRules.dividerRule}`,
        `Punctuation and terminology rules: ${templateRules.punctuation} Fixed terms: ${templateRules.terminology.join(", ")}.`,
        `Positive examples: ${positiveExamples}; readable title, concise bullets, clear diagram area, consistent grid.`,
        `Negative examples: ${negativeExamples}; no internal field labels, prompt text, JSON, fake UI chrome, watermark, no AGCPPT logo, random logo, emoji icons, AI slogans, lorem ipsum, grey placeholder bars, wrong footer count, or invented metrics.`
      ]
        .filter(Boolean)
        .join(" "),
      negativePrompt:
        "style drift, different template family, changed title anchor, changed palette, changed icon family, changed shape system, garbled text, wrong text, partial labels, incomplete labels, placeholder text, lorem ipsum, fake grey bars, wireframe, low-fidelity mockup, clipped text, cropped text, ellipsis, page number, footer text, theme footer, ASCII colon spacing, wrong colon, trailing punctuation on titles, oversized sidebar captions, watermark, AGCPPT logo, random logo, emoji icons, sticker icons, AI-flavored slogan, inconsistent icon family, internal field labels, prompt text, JSON, low resolution, clutter, distorted charts, fake source figure, screenshot of existing PPT, UI chrome, invented metrics, unprovided percentages, unprovided ratings, unsupported file formats",
      style: pageStyle,
      aspectRatio: "16:9",
      alt: `Complete PPT page image for ${content.title}`,
      usage:
        "Whole-page image2 visual inserted into PPT as the complete slide page image. Speaker notes are kept separately; visible title/body/footer are not duplicated above the image."
    });
  });
}

function buildDeckSpecLock(input: {
  designSystem: DesignSystem;
  layoutCandidate?: PromptLayoutStyleCandidate;
  profile?: PresentationProfile;
}): string {
  const templateRules = input.designSystem.templateRules ?? fallbackTemplateRules;
  const palette = input.layoutCandidate?.palette?.trim()
    ? input.layoutCandidate.palette.trim()
    : `background=${input.designSystem.colors.background}; surface=${input.designSystem.colors.surface}; primary=${input.designSystem.colors.primary}; accent=${input.designSystem.colors.accent}`;
  const paletteRoleLock = input.layoutCandidate?.palette?.trim()
    ? `${clipPromptText(palette, 128)}; use candidate contrast colors.`
    : `${clipPromptText(palette, 128)}; text=${input.designSystem.colors.text}; accent=${input.designSystem.colors.accent}.`;
  const templateId = `${templateRules.templateCode}::${input.layoutCandidate?.layoutSignature ?? "default-report-system"}`;
  const rhythm = input.profile?.contentDensity ?? "balanced";
  return [
    "PPT_MASTER_STYLE_LOCK:",
    `template_id: ${templateId}`,
    "canvas: 1920x1080 16:9; safe_margins: 112/112/92/72px.",
    "title_anchor: x=112 y=92 w=1180 h<=150; same on every slide; max 2 lines; no trailing punctuation.",
    `palette_roles: ${paletteRoleLock}`,
    `typography_scale: title=${input.designSystem.titleSize}px body=${input.designSystem.bodySize}px caption=${Math.max(10, input.designSystem.bodySize - 2)}px; font=${input.designSystem.fontFamily}.`,
    "icon_system: one vector line family; same stroke, corner and color; no emoji icons.",
    `shape_system: ${clipPromptText(input.designSystem.shapeStyle, 72)}.`,
    "footer_policy: no visible footer, no page number, no template label, no approval badge, no watermark.",
    "divider_policy: one thin accent divider reused consistently.",
    `page_rhythm: ${rhythm}; adapt composition to content, never drift from this lock.`,
    "spec_lock_rule: this lock is source of truth; do not invent a new template."
  ].join(" ");
}

function buildApprovedDiagramLabels(title: string, bullets: string[]): string[] {
  const labels = [title, ...bullets]
    .flatMap((item) => item.split(/[，。；、,;:：|/]/))
    .map((item) => shortenDiagramLabel(item.trim()))
    .filter((item) => item.length >= 2 && !hasCorruptText(item));
  return [...new Set(labels)].slice(0, 10);
}

function shortenDiagramLabel(value: string): string {
  const clean = value.replace(/\s+/g, " ").trim();
  const semantic = semanticShortLabel(clean);
  if (semantic) return semantic;
  const replacements: Array<[RegExp, string]> = [
    [/再调用\s*gpt-image-2\s*(生成参考图|出图)/i, "image2 出图"],
    [/再调用\s*image2\s*生成参考图/i, "image2 出图"],
    [/参考图需含标题.*文字.*版式|参考图需含标题/i, "标题文字版式"],
    [/支持\s*Word\s*PDF\s*Markdown\s*TXT/i, "多格式输入"],
    [/先解析.*再提炼主题与论点|先解析，再提炼主题与论点/, "解析提炼论点"],
    [/按页生成汇报提示词与大纲/, "页级提示词与大纲"],
    [/用\s*GPT-5\.5\s*产出页面内容/i, "GPT-5.5 产出内容"],
    [/交付前必须通过质量审查/, "质量审查"],
    [/自动生成可组合\s*PPT/i, "可组合 PPT"],
    [/面向正式汇报的高频场景/, "正式汇报场景"],
    [/服务产品\s*咨询与技术团队|服务产品、咨询与技术团队/, "产品咨询技术团队"]
  ];
  for (const [pattern, replacement] of replacements) {
    if (pattern.test(clean)) return replacement;
  }
  if (/^[a-z0-9][a-z0-9\s/&+_.:-]*$/i.test(clean)) {
    const words = clean.split(/\s+/).filter(Boolean);
    const label = words.slice(0, 2).join(" ");
    return label.length > 16 ? label.slice(0, 16).trim() : label;
  }
  const compact = clean.replace(/\s+/g, "");
  return compact.length > 8 ? compact.slice(0, 8) : compact;
}

function semanticShortLabel(value: string): string | undefined {
  const compact = value.replace(/\s+/g, "");
  if (/KV.?缓存.*压力|降低KV缓存压力|KVCache.*pressure|KV.*cache.*pressure/i.test(compact)) return "KV缓存压力";
  if (/推理吞吐|吞吐.*下降|吞吐.*降低/.test(compact)) return "吞吐下降";
  if (/显存占用|显存.*攀升|显存.*上升/.test(compact)) return "显存开销";
  if (/显存与推理|显存|推理开销/.test(compact)) return "显存开销";
  if (/聚焦.*KV.?Cache|KV.?Cache.*过大|KV.?Cache.*压力/i.test(compact)) return "KV缓存压力";
  if (/KV.?Cache.*随|KV.?Cache.*长度|KV.?Cache.*线性|KV.?Cache.*膨胀|KV缓存.*增长/i.test(compact)) return "KV缓存增长";
  if (/输入.*长.*缓存.*大|缓存越大|缓存.*增长/.test(compact)) return "缓存增长";
  if (/推理延迟|成本/.test(compact)) return "推理成本";
  if (/长上下文/.test(compact) && /LLM|推理/.test(compact)) return "长上下文推理";
  if (/长上下文场景|长上下文/.test(compact)) return "长上下文";
  if (/长推理|主要瓶颈|成为.*瓶颈|瓶颈/.test(compact)) return "推理瓶颈";
  if (/粗粒度永久缓存|粗粒度|永久缓存/.test(compact)) return "粗粒筛选";
  if (/永久裁剪|裁剪缓存/.test(compact)) return "永久裁剪";
  if (/输入序列.*粗筛|先做粗筛|粗筛/.test(compact)) return "输入粗筛";
  if (/低价值历史|低价值.*token|移除低价值/.test(compact)) return "移除低价值";
  if (/关键.*上下文|保留.*上下文/.test(compact)) return "保留上下文";
  if (/重要片段.*细选|片段细选|针对重要片段/.test(compact)) return "片段细选";
  if (/压缩强度.*调节|按需调节|压缩强度/.test(compact)) return "压缩可调";
  if (/多轮对话.*缓存|多轮.*缓存/.test(compact)) return "多轮缓存";
  if (/缓存压力|压力.*突出/.test(compact)) return "缓存压力";
  if (/现有加速方法|加速方法.*启发/.test(compact)) return "加速启发";
  if (/少量.*token.*关键|token.*关键/i.test(compact)) return "关键token";
  if (/观测窗口|窗口.*筛选/.test(compact)) return "观测窗口";
  if (/压缩率.*自适应|自适应.*设定/.test(compact)) return "自适应压缩";
  if (/总压缩率.*两段|拆成两段/.test(compact)) return "两段压缩率";
  if (/分裂因子|控制配比/.test(compact)) return "分裂因子";
  if (/需求.*动态调整|动态调整/.test(compact)) return "动态调整";
  if (/轮次.*累积缓存|累积缓存|缓存累积/.test(compact)) return "缓存累积";
  if (/注意力计算|计算.*更重/.test(compact)) return "计算更重";
  if (/区分历史.*当前|历史.*当前/.test(compact)) return "历史当前";
  if (/组内统计|统计.*判断/.test(compact)) return "组内统计";
  if (/动态稀疏|稀疏选择/.test(compact)) return "动态稀疏";
  if (/保留后.*精筛|再做精筛|精筛/.test(compact)) return "保留后精筛";
  if (/当前请求.*动态选|动态选.*token|动态选/.test(compact)) return "动态选取";
  if (/精度与效率|兼顾精度|效率.*精度/.test(compact)) return "精度效率";
  if (/稀疏注意力|细化保留/.test(compact)) return "稀疏保留";
  if (/压缩与精度|平衡压缩|两阶段协同/.test(compact)) return "压缩精度";
  if (/两阶段设计兼顾效率|兼顾效率|效率/.test(compact)) return "效率兼顾";
  if (/先粗后细.*损失|控损失|损失/.test(compact)) return "损失可控";
  if (/实验验证/.test(compact)) return "实验验证";
  if (/压缩预算|分配压缩预算|按阶段分配/.test(compact)) return "压缩预算";
  if (/缓存大小|输入长度/.test(compact)) return "缓存增长";
  if (/长上下文/i.test(compact) && /LLM|推理/i.test(compact)) return "长上下文推理";
  if (/KV/i.test(compact) && /缓存|压力|显存|带宽/.test(compact)) return "KV缓存压力";
  if (/两阶段/.test(compact) && /压缩/.test(compact)) return "两阶段压缩";
  if (/训练无关/.test(compact)) return "训练无关";
  if (/压缩策略/.test(compact)) return "压缩策略";
  if (/稀疏/.test(compact) && /注意力/.test(compact)) return "稀疏注意力";
  return undefined;
}

function buildTitlePunctuationLock(sourceTitle: string, imageTitle: string): string {
  if (!/[：:]/.test(sourceTitle)) return "";
  return `Title punctuation lock: The source title contains a colon, but the page image must render the image-safe title "${imageTitle}" exactly. Never render this title as ${sourceTitle.replace(/[：:]/g, " : ")} or with ASCII ":" spacing.`;
}

function buildProcessLabelLock(bullets: string[]): string {
  if (!bullets.some((bullet) => /压缩预算|分配压缩预算|按阶段分配/.test(bullet))) return "";
  return "Process label lock: use the complete short label \"压缩预算\" for budget-related diagram nodes. Never render process labels as cropped fragments like \"按阶段分配压缩预\".";
}

function normalizeVisibleTitle(value: string): string {
  return clipVisibleText(removeTrailingPunctuation(value).replace(/\s*[：:]\s*/g, " "), 34);
}

function removeTrailingPunctuation(value: string): string {
  return value.replace(/[，。；：、,.。;:!?！？]+$/g, "").trim();
}

function clipVisibleText(value: string, maxLength: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > maxLength ? clean.slice(0, maxLength).trim() : clean;
}

function clipPromptText(value: string, maxLength: number): string {
  const clean = value.replace(/[.…]+/g, " ").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) return clean;
  const clipped = clean.slice(0, maxLength).trim();
  const lastBreak = Math.max(clipped.lastIndexOf(" "), clipped.lastIndexOf("；"), clipped.lastIndexOf(";"), clipped.lastIndexOf("，"), clipped.lastIndexOf(","));
  return (lastBreak >= Math.floor(maxLength * 0.55) ? clipped.slice(0, lastBreak) : clipped).trim();
}

function safePromptContext(value: string | undefined, fallback: string): string {
  const clean = value?.trim();
  if (!clean || hasCorruptText(clean)) return fallback;
  return clean;
}

function selectRelevantSourceImage(
  sourceImages: SourceDocumentImage[] | undefined,
  content: SlideContent,
  storyboard: SlideStoryboard | undefined,
  fallbackIndex: number
): SourceDocumentImage | undefined {
  if (!sourceImages?.length) return undefined;
  const query = [
    content.title,
    content.bullets.join(" "),
    content.chartSuggestion,
    storyboard?.title,
    storyboard?.keyMessage,
    storyboard?.visualExpression
  ].join(" ");
  const queryTokens = buildSearchTokens(query);
  if (queryTokens.size === 0) return sourceImages[fallbackIndex];

  let best: { image: SourceDocumentImage; score: number } | undefined;
  for (const image of sourceImages) {
    const imageTokens = buildSearchTokens([image.id, image.alt, image.page ? `page ${image.page}` : ""].join(" "));
    const score = [...queryTokens].reduce((total, token) => total + (imageTokens.has(token) ? 1 : 0), 0);
    if (!best || score > best.score) best = { image, score };
  }

  if (best && best.score > 0) return best.image;
  return sourceImages[fallbackIndex];
}

function buildSearchTokens(value: string): Set<string> {
  const normalized = value
    .toLowerCase()
    .replace(/[_/|:：,，.。;；()（）[\]{}<>《》"'“”‘’]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const latinTokens = normalized.split(" ").filter((token) => token.length >= 2);
  const compact = normalized.replace(/\s+/g, "");
  const chineseTokens = Array.from(compact.matchAll(/[\u4e00-\u9fff]{2,}/g), (match) => match[0]);
  const camelLikeTokens = Array.from(compact.matchAll(/[a-z][a-z0-9]{1,}/g), (match) => match[0]);
  return new Set([...latinTokens, ...chineseTokens, ...camelLikeTokens]);
}

function hasCorruptText(value: string): boolean {
  const mojibakeMarkers = [
    0xfffd, // replacement character
    0x951f,
    0x9286,
    0x951b,
    0x9225,
    0x9435,
    0x9350,
    0x6d93,
    0x7b1f,
    0x20ac
  ].map((code) => String.fromCharCode(code));
  return /\?{2,}/.test(value) || mojibakeMarkers.some((marker) => value.includes(marker));
}
