import type { LayoutStylePreviewAsset, SlideContent } from "../../shared/workflowSchema";
import type { PresentationProfile } from "../../shared/schema";

export type ReportCategory = "executive" | "research" | "product" | "minimal";

export type LayoutStyleCandidate = {
  id: string;
  name: string;
  displayName: string;
  reportCategory: ReportCategory;
  contentDensity: PresentationProfile["contentDensity"];
  textImageBalance: string;
  format: string;
  visualTone: string;
  palette: string;
  layoutPattern: string;
  bestFor: string;
  layoutSignature: string;
  styleContract: string;
  hardConstraints: string[];
  softConstraints: string[];
  positiveExamples: string[];
  negativeExamples: string[];
};

export type LayoutStylePreviewPrompt = {
  id: string;
  candidateId: string;
  slideId: string;
  reportCategory: ReportCategory;
  layoutSignature: string;
  renderSize: "1920x1080";
  aspectRatio: "16:9";
  prompt: string;
  negativePrompt: string;
};

export type LayoutStyleCandidateReview = {
  status: "pass" | "warning" | "fail";
  selectedCandidateId?: string;
  issues: Array<{
    id: string;
    severity: "warning" | "error";
    candidateId?: string;
    message: string;
    suggestion: string;
  }>;
};

const DEFAULT_LAYOUT_CANDIDATE_COUNT = 6;

type SourceStyleProfile = {
  mechanism: number;
  comparison: number;
  roadmap: number;
  evidence: number;
  researchFigure: number;
  productFlow: number;
  keynote: number;
};

const categoryNames: Record<ReportCategory, string> = {
  executive: "executive decision report",
  research: "technical or research report",
  product: "product or solution proposal",
  minimal: "training or knowledge briefing"
};

const COMMON_HARD_CONSTRAINTS = [
  "same deck style contract: one title lockup, one footer rule, one divider language, one icon family, one color palette, one spacing rhythm and one punctuation style across all pages.",
  "same icon family only: clean vector line icons with one stroke width, one corner radius language and one visual weight.",
  "no emoji icons, no sticker icons, no mascot marks, no random logos, no AGCPPT wordmark and no watermark.",
  "render a 1920x1080, 16:9 customer-facing presentation preview; all visible text must be readable, aligned and unclipped.",
  "do not invent unsupported facts, fake metrics, lorem ipsum, prompt text, JSON field names or internal workflow labels."
];

const COMMON_SOFT_CONSTRAINTS = [
  "make the difference structural: composition, reading path, information rhythm and component system must change.",
  "prefer fewer, stronger bullets over dense paragraphs.",
  "keep the page useful for a real meeting: clear title, one main point, one supporting visual structure.",
  "keep charts and diagrams simple enough to explain in 30 seconds.",
  "avoid generic AI-SaaS decoration; the report content should drive the visual hierarchy."
];

export const AVAILABLE_LAYOUT_PRESETS = [
  {
    id: "boardroom-dashboard",
    name: "Boardroom dashboard",
    displayName: "决策仪表盘",
    format: "结论先行 + 指标网格",
    visualTone: "克制、清爽、咨询汇报感",
    layoutPattern: "顶部结论条 / 2x2 证据网格 / 右侧决策提示",
    bestFor: "高管决策、方案评审、风险与优先级判断",
    layoutSignature: "dense-kpi-grid-with-decision-callout",
    reportFit: ["executive", "product"] as ReportCategory[],
    palette: "warm off-white surfaces, ink text, restrained cyan and amber accents",
    composition: "top conclusion ribbon, 2x2 KPI or evidence grid, right-side decision callout, compact footer",
    positiveExamples: [
      "Looks like a partner-consulting decision page: the answer is visible in five seconds.",
      "Useful for comparing options, risks, priorities and operating metrics."
    ],
    softConstraints: ["grid rhythm must be strict", "callout must state the decision implication", "avoid decorative hero art"]
  },
  {
    id: "editorial-spread",
    name: "Editorial spread",
    displayName: "杂志式大开页",
    format: "大标题叙事 + 单一视觉焦点",
    visualTone: "高级、留白充足、年报质感",
    layoutPattern: "非对称大标题 / 主视觉区 / 两条证据注释",
    bestFor: "封面、核心洞察、结论页和观点页",
    layoutSignature: "asymmetric-magazine-spread-large-statement-visual",
    reportFit: ["executive", "research", "product", "minimal"] as ReportCategory[],
    palette: "paper white, charcoal, muted sage, small copper accent",
    composition: "large statement title, generous whitespace, one editorial visual block, two evidence notes",
    positiveExamples: [
      "Looks like a premium annual-report spread, not a template dashboard.",
      "Useful for opening pages, key insight pages and final recommendations."
    ],
    softConstraints: ["large whitespace is intentional", "one visual idea per page", "avoid more than three bullets"]
  },
  {
    id: "blueprint-diagram",
    name: "Blueprint diagram",
    displayName: "蓝图机制图",
    format: "中心机制图 + 两侧说明栏",
    visualTone: "理性、结构化、技术说明感",
    layoutPattern: "中央系统图 / 左输入栏 / 右输出栏 / 底部约束",
    bestFor: "技术机制、流程解释、架构方案和方法论",
    layoutSignature: "central-system-diagram-with-annotated-side-rails",
    reportFit: ["research", "product", "minimal"] as ReportCategory[],
    palette: "light blueprint base, deep ink, teal annotation lines, soft grey rails",
    composition: "central mechanism diagram, left input rail, right output rail, bottom constraint notes",
    positiveExamples: [
      "Looks like a clean architecture or method explanation page.",
      "Useful for mechanisms, workflows, causal chains and technical proposals."
    ],
    softConstraints: ["diagram has one clear reading direction", "labels stay short", "side notes remain secondary"]
  },
  {
    id: "consulting-evidence-wall",
    name: "Consulting evidence wall",
    displayName: "证据墙",
    format: "大结论 + 证据卡片",
    visualTone: "稳重、可信、正式汇报感",
    layoutPattern: "左侧主结论 / 右侧三张证据卡 / 底部行动条",
    bestFor: "用事实支撑建议、说明原因和交付价值",
    layoutSignature: "large-conclusion-plus-evidence-card-wall",
    reportFit: ["executive", "product", "minimal"] as ReportCategory[],
    palette: "warm white, dark navy text, muted green proof tags, light sand panels",
    composition: "big conclusion on the left, three proof cards on the right, bottom action strip",
    positiveExamples: [
      "Looks like a McKinsey-style evidence page with a clear recommendation.",
      "Useful when facts, examples or user needs support one conclusion."
    ],
    softConstraints: ["evidence cards must not be placeholders", "bottom strip must contain an action", "avoid fake statistics"]
  },
  {
    id: "dark-lab-contrast",
    name: "Dark lab contrast",
    displayName: "暗色实验室",
    format: "深色主视觉 + 发光机制图 + 结论边栏",
    visualTone: "高对比、沉稳、技术发布会感",
    layoutPattern: "深色全页背景 / 中央机制图 / 右侧结论栏 / 顶部短标题",
    bestFor: "技术论文解读、系统架构、算法机制和工程方案汇报",
    layoutSignature: "dark-lab-mechanism-map-with-verdict-rail",
    reportFit: ["research", "product"] as ReportCategory[],
    palette: "charcoal and midnight base, crisp white text, cyan signal lines, small violet and lime highlights",
    composition: "large central mechanism map, compact title lockup, right verdict rail, glowing but restrained connector system",
    positiveExamples: [
      "Looks like a serious technical keynote slide with a clear mechanism diagram.",
      "Useful for explaining a model, system pipeline, memory flow or algorithmic tradeoff."
    ],
    softConstraints: ["dark mode must stay readable", "use glow only for signal paths", "no sci-fi decoration unrelated to the content"]
  },
  {
    id: "technical-poster",
    name: "Technical poster",
    displayName: "技术海报",
    format: "大图表海报 + 结论标签 + 方法注释",
    visualTone: "研究型、信息丰富、但仍适合投屏",
    layoutPattern: "中央大图表 / 左侧方法索引 / 底部发现标签 / 右下角限制说明",
    bestFor: "论文方法、实验流程、技术报告和研究结论复盘",
    layoutSignature: "technical-poster-large-figure-annotation-tags",
    reportFit: ["research", "minimal"] as ReportCategory[],
    palette: "warm paper base, black ink, cobalt figure strokes, coral tags, pale mint annotation panels",
    composition: "one large figure dominates the page, method index on the left, finding tags below, compact caveat note",
    positiveExamples: [
      "Looks like a conference poster compressed into one readable slide.",
      "Useful when the source has mechanisms, ablations, constraints or multi-step methods."
    ],
    softConstraints: ["large figure must remain the hero", "annotation tags max four", "avoid dense academic paragraphs"]
  },
  {
    id: "conference-keynote",
    name: "Conference keynote",
    displayName: "发布会大页",
    format: "单一大观点 + 全页视觉隐喻 + 少量证据",
    visualTone: "现代、清晰、有舞台感",
    layoutPattern: "超大标题 / 全页视觉场景 / 三个短证据点 / 极简页脚",
    bestFor: "开场页、关键结论页、方案价值页和对外汇报",
    layoutSignature: "keynote-hero-statement-full-bleed-visual",
    reportFit: ["research", "executive", "product", "minimal"] as ReportCategory[],
    palette: "light cinematic gradient, deep ink title, teal and magenta micro accents, translucent glass panels",
    composition: "large hero statement, full-bleed abstract technical scene, three short evidence chips, minimal footer",
    positiveExamples: [
      "Looks like a polished conference keynote slide, not a template form.",
      "Useful when a page needs one memorable conclusion and a strong visual anchor."
    ],
    softConstraints: ["one idea per page", "no more than three evidence chips", "visual metaphor must support the content"]
  },
  {
    id: "signal-map",
    name: "Signal map",
    displayName: "信号地图",
    format: "数据流地图 + 关键节点 + 风险警示",
    visualTone: "动态、工程化、现代系统感",
    layoutPattern: "左到右数据流 / 节点分层 / 问题标记 / 结论出口",
    bestFor: "流程、链路、依赖关系、推理路径和系统瓶颈说明",
    layoutSignature: "signal-flow-map-nodes-risks-output",
    reportFit: ["research", "product", "executive"] as ReportCategory[],
    palette: "soft fog background, ink labels, electric blue flow lines, amber risk chips, green output nodes",
    composition: "left-to-right signal flow map, layered nodes, highlighted bottlenecks, final output block",
    positiveExamples: [
      "Looks like a product-grade system map with a clear route through the problem.",
      "Useful for long-context compression, retrieval, model pipelines or operational workflows."
    ],
    softConstraints: ["flow direction must be obvious", "risk chips must be sparse", "avoid decorative node clouds"]
  },
  {
    id: "roadmap-lanes",
    name: "Roadmap lanes",
    displayName: "路线泳道",
    format: "分阶段路径 + 风险动作",
    visualTone: "清晰、推进感、项目管理感",
    layoutPattern: "三条横向泳道 / 节点标签 / 风险标记 / 下一步",
    bestFor: "实施计划、产品路径、课程节奏和项目交付",
    layoutSignature: "horizontal-lanes-milestones-risks-actions",
    reportFit: ["executive", "product", "minimal"] as ReportCategory[],
    palette: "soft ivory, dark slate, muted violet and teal lane accents",
    composition: "three horizontal lanes, milestone chips, risk markers, final next-step block",
    positiveExamples: [
      "Looks like an execution plan or phased delivery page.",
      "Useful for implementation paths, training modules and project roadmaps."
    ],
    softConstraints: ["lanes align to one rhythm", "arrows stay minimal", "each lane has a short label"]
  },
  {
    id: "matrix-decision",
    name: "Decision matrix",
    displayName: "决策矩阵",
    format: "二维对比 + 判断面板",
    visualTone: "冷静、分析型、判断明确",
    layoutPattern: "大矩阵 / 结论面板 / 来源或限制说明",
    bestFor: "竞品对比、方案取舍、优先级和风险等级",
    layoutSignature: "two-axis-matrix-with-verdict-panel",
    reportFit: ["executive", "research", "product"] as ReportCategory[],
    palette: "clean white, ink black, cool blue axes, restrained amber highlight",
    composition: "large 2x2 or 3x3 matrix, one verdict panel, small source or caveat line",
    positiveExamples: [
      "Looks like a serious option comparison page.",
      "Useful for competitors, solution choices, tradeoffs, priorities and risk levels."
    ],
    softConstraints: ["axis labels must be concise", "verdict panel is mandatory", "avoid more than four columns"]
  },
  {
    id: "research-paper",
    name: "Research paper",
    displayName: "论文图解",
    format: "论文式图表 + 编号发现",
    visualTone: "严谨、干净、研究报告感",
    layoutPattern: "论文页眉 / 中央图表 / 编号发现 / 图注解释",
    bestFor: "论文解读、实验结论、技术研究和知识培训",
    layoutSignature: "paper-figure-layout-with-captioned-findings",
    reportFit: ["research", "minimal"] as ReportCategory[],
    palette: "paper background, graphite text, muted blue figure lines, pale yellow emphasis",
    composition: "paper-like header, central figure, numbered findings, caption and implication note",
    positiveExamples: [
      "Looks like a readable research slide derived from a paper figure.",
      "Useful for mechanisms, ablations, conclusions and literature summaries."
    ],
    softConstraints: ["caption must explain why the figure matters", "numbered findings max three", "avoid academic clutter"]
  },
  {
    id: "product-showcase",
    name: "Product showcase",
    displayName: "产品方案页",
    format: "问题场景 + 产品流程 + 价值栈",
    visualTone: "现代、清楚、有产品质感",
    layoutPattern: "左侧问题 / 中央流程视觉 / 右侧价值分层",
    bestFor: "产品介绍、解决方案、用户旅程和能力说明",
    layoutSignature: "hero-product-flow-plus-benefit-panels",
    reportFit: ["product", "executive"] as ReportCategory[],
    palette: "soft white, deep ink, calm teal, restrained violet accent",
    composition: "left problem statement, central product or process visual, right benefit stack",
    positiveExamples: [
      "Looks like a polished product strategy page, not a marketing poster.",
      "Useful for product value, workflows, user journey and capability explanation."
    ],
    softConstraints: ["benefit stack must be evidence-grounded", "avoid slogans", "main visual should explain a process"]
  },
  {
    id: "teaching-canvas",
    name: "Teaching canvas",
    displayName: "教学画布",
    format: "目标说明 + 步骤卡片 + 复盘",
    visualTone: "亲和、清楚、培训课件感",
    layoutPattern: "学习目标 / 三张步骤卡 / 示例框 / 复盘页脚",
    bestFor: "课程培训、入门说明、方法拆解和操作指南",
    layoutSignature: "lesson-canvas-step-cards-practice-summary",
    reportFit: ["minimal", "research", "product"] as ReportCategory[],
    palette: "warm light canvas, ink text, mint highlights, small blue annotations",
    composition: "lesson objective, three step cards, one example box, recap footer",
    positiveExamples: [
      "Looks like a professional training slide with a clear learning path.",
      "Useful for course modules, onboarding, methods and explainers."
    ],
    softConstraints: ["steps must be numbered consistently", "example box is optional but structured", "avoid childish classroom visuals"]
  },
  {
    id: "semantic-typography",
    name: "Semantic typography",
    displayName: "语义字体主视觉",
    format: "关键词主视觉 + 语义隐喻 + 少量证据",
    visualTone: "有设计感、克制、像专业字体海报而不是模板页",
    layoutPattern: "一个核心词或短标题成为视觉主角 / 周边用两到三个解释性信息块支撑",
    bestFor: "观点页、结论页、封面页、论文核心概念解释页",
    layoutSignature: "semantic-typography-main-word-visual",
    reportFit: ["executive", "research", "product", "minimal"] as ReportCategory[],
    palette: "document-adaptive palette, paper base or deep ink base, one strong accent chosen from the content mood",
    composition: "semantic visual protagonist in the center or left third, compact supporting cards, clear typographic hierarchy",
    positiveExamples: [
      "Use the main word as the semantic visual protagonist and make its shape, texture and rhythm match the document meaning.",
      "Strong title hierarchy with readable report text; typography carries the page instead of generic decoration."
    ],
    softConstraints: [
      "the main word must be readable and meaningful",
      "visual metaphor must come from the slide topic",
      "supporting text stays minimal"
    ]
  },
  {
    id: "source-figure-remix",
    name: "Source figure remix",
    displayName: "原文图重组页",
    format: "原文图重点展示 + 解释框 + 结论",
    visualTone: "可信、研究型、尊重原始材料",
    layoutPattern: "大面积保留源文档图 / 旁侧解释图中关键含义 / 底部给出汇报结论",
    bestFor: "包含论文图、流程图、实验图、架构图或数据图的文档",
    layoutSignature: "source-figure-remix-report-page",
    reportFit: ["research", "product", "executive"] as ReportCategory[],
    palette: "neutral document canvas, source-figure frame, teal annotation lines, restrained amber emphasis",
    composition: "large source figure area, annotation rail, conclusion block, clear figure caption without fake data",
    positiveExamples: [
      "Use the uploaded source image as the evidence anchor and explain it with clean callouts.",
      "Do not redraw the source image; reserve a precise area for the original figure to be inserted as a replaceable PPT layer."
    ],
    softConstraints: [
      "source figure area must stay clear for the real uploaded figure",
      "annotations explain, not overwrite, the original figure",
      "never invent labels or data not present in the source"
    ]
  }
] as const;

const categoryPresetOrder: Record<ReportCategory, string[]> = {
  executive: ["boardroom-dashboard", "editorial-spread", "consulting-evidence-wall", "matrix-decision", "roadmap-lanes", "semantic-typography", "source-figure-remix"],
  research: ["dark-lab-contrast", "technical-poster", "signal-map", "blueprint-diagram", "conference-keynote", "semantic-typography", "source-figure-remix", "research-paper"],
  product: ["product-showcase", "conference-keynote", "signal-map", "roadmap-lanes", "matrix-decision", "semantic-typography", "source-figure-remix", "consulting-evidence-wall"],
  minimal: ["teaching-canvas", "editorial-spread", "conference-keynote", "technical-poster", "semantic-typography", "roadmap-lanes"]
};

export function createLayoutStyleCandidates(input: {
  reportCategory: ReportCategory;
  slideContents: SlideContent[];
  candidateCount?: number;
  presentationProfile?: PresentationProfile;
}): LayoutStyleCandidate[] {
  const sourceProfile = buildSourceStyleProfile(input.slideContents);
  const presets = pickPresets(input.reportCategory, input.candidateCount ?? DEFAULT_LAYOUT_CANDIDATE_COUNT, sourceProfile);
  const presentationProfile = input.presentationProfile ?? defaultPresentationProfile(input.reportCategory);
  return presets.map((preset) => {
    const hardConstraints = [
      ...COMMON_HARD_CONSTRAINTS,
      `candidate-specific composition must follow: ${preset.composition}.`,
      `candidate-specific palette must follow: ${preset.palette}.`
    ];
    const softConstraints = [...COMMON_SOFT_CONSTRAINTS, ...preset.softConstraints];
    return {
      id: `layout_${preset.id}`,
      name: preset.name,
      displayName: preset.displayName,
      reportCategory: input.reportCategory,
      contentDensity: presentationProfile.contentDensity,
      textImageBalance: presentationProfile.textStrategy,
      format: preset.format,
      visualTone: preset.visualTone,
      palette: preset.palette,
      layoutPattern: preset.layoutPattern,
      bestFor: preset.bestFor,
      layoutSignature: preset.layoutSignature,
      styleContract: [
        `Report category remains ${input.reportCategory} (${categoryNames[input.reportCategory]}).`,
        `Content density strategy: ${presentationProfile.contentDensity}.`,
        `Text-image balance: ${presentationProfile.textStrategy}`,
        `Visual strategy: ${presentationProfile.visualStrategy}`,
        `Review strategy: ${presentationProfile.reviewStrategy}`,
        `Layout/UI style candidate: ${preset.name} (${preset.displayName}).`,
        `Format: ${preset.format}.`,
        `Visual tone: ${preset.visualTone}.`,
        `Layout pattern: ${preset.layoutPattern}.`,
        `Best for: ${preset.bestFor}.`,
        `Composition: ${preset.composition}.`,
        `Palette: ${preset.palette}.`,
        `Signature: ${preset.layoutSignature}.`,
        `Source-fit rationale: ${describeSourceFit(preset.layoutSignature, sourceProfile)}.`,
        "This candidate changes composition, reading path, information rhythm and component system, not the report category."
      ].join(" "),
      hardConstraints,
      softConstraints,
      positiveExamples: [...preset.positiveExamples],
      negativeExamples: [
        `Do not change the report category away from ${categoryNames[input.reportCategory]}; only the layout and UI style may change.`,
        "Do not pretend a style is different by only changing colors, background texture or decorative icons.",
        "Do not render internal field names such as pageGoal, storyboard, chartSuggestion, speakerNotes or visualExpression.",
        "Do not include AGCPPT logo, AGCPPT wordmark, watermark, random logo, URL watermark or model signature.",
        "Do not include lorem ipsum, grey fake text bars, garbled text, wrong page count, emoji icons or unrelated numbers.",
        "Do not use AI-flavored slogans such as fully automated, empower, reshape, next-gen, intelligent closed loop or future-leading."
      ]
    };
  });
}

export function createLayoutStylePreviewPrompts(input: {
  candidates: LayoutStyleCandidate[];
  slideContents: SlideContent[];
  presentationProfile?: PresentationProfile;
}): LayoutStylePreviewPrompt[] {
  return input.candidates.flatMap((candidate) =>
    input.slideContents.map((slide, index) => createSingleSlidePreviewPrompt(candidate, slide, index, input.slideContents.length))
  );
}

export function createLayoutStyleOverviewPrompts(input: {
  candidates: LayoutStyleCandidate[];
  slideContents: SlideContent[];
  presentationProfile?: PresentationProfile;
}): LayoutStylePreviewPrompt[] {
  const presentationProfile =
    input.presentationProfile ??
    (input.candidates[0]
      ? {
          id: input.candidates[0].reportCategory,
          label: input.candidates[0].reportCategory,
          contentDensity: input.candidates[0].contentDensity,
          textStrategy: input.candidates[0].textImageBalance,
          visualStrategy: "Use the selected layout candidate visual strategy.",
          reviewStrategy: "Review readability, consistency and meeting readiness."
        }
      : undefined);
  const sampleSlides = input.slideContents.slice(0, 12);
  const sampleText = sampleSlides
    .map((slide, index) => {
      const bullets = slide.bullets.slice(0, 3).join(" / ");
      return `Planned page ${index + 1}/${input.slideContents.length}: ${slide.title}; bullets: ${bullets}`;
    })
    .join("\n");

  return input.candidates.map((candidate) => ({
    id: `overview_prompt_${candidate.id}`,
    candidateId: candidate.id,
    slideId: "deck_overview",
    reportCategory: candidate.reportCategory,
    layoutSignature: candidate.layoutSignature,
    renderSize: "1920x1080",
    aspectRatio: "16:9",
    prompt: [
      "Generate one 1920x1080 full-deck PPT style overview board for user selection before final slide generation.",
      "This is not one single slide. It must show the planned deck as a sequence: a large cover or key slide, one enlarged content slide, and smaller page thumbnails arranged in reading order.",
      "For decks with many pages, compress the remaining pages into grouped thumbnails while preserving page order, page rhythm and style consistency.",
      "The overview board should let a non-designer understand the entire visual direction: cover treatment, content page layout, chart or diagram treatment, footer rule, icon family, color system and spacing rhythm.",
      "Use the candidate-specific composition as the dominant structure of the whole board; each candidate must have a visibly different page grid and reading path.",
      "Use a semantic visual protagonist when the source topic has a strong keyword, concept, source figure or metaphor.",
      "Do not force every topic into the same fixed template; adapt composition, typography, figure treatment and visual rhythm to the document.",
      "Include positive and negative visual examples in the design reasoning: show what this style should look like and what it must avoid.",
      `Report category must remain: ${candidate.reportCategory} (${categoryNames[candidate.reportCategory]}).`,
      `Content density strategy: ${presentationProfile?.contentDensity ?? candidate.contentDensity}.`,
      `Text-image balance: ${presentationProfile?.textStrategy ?? candidate.textImageBalance}.`,
      `Visual strategy from report type: ${presentationProfile?.visualStrategy ?? "Follow the candidate layout pattern."}.`,
      `Review focus from report type: ${presentationProfile?.reviewStrategy ?? "Keep the page readable and consistent."}.`,
      `Candidate name: ${candidate.name} (${candidate.displayName}).`,
      `Format difference: ${candidate.format}.`,
      `Visual tone: ${candidate.visualTone}.`,
      `Palette: ${candidate.palette}.`,
      `Layout pattern: ${candidate.layoutPattern}.`,
      `Best suited for: ${candidate.bestFor}.`,
      `Style contract: ${candidate.styleContract}`,
      `Hard constraints:\n- ${candidate.hardConstraints.join("\n- ")}`,
      `Soft constraints:\n- ${candidate.softConstraints.join("\n- ")}`,
      `Use these source-derived planned pages only:\n${sampleText}`,
      `Positive examples:\n- ${candidate.positiveExamples.join("\n- ")}`,
      `Negative examples:\n- ${candidate.negativeExamples.join("\n- ")}`,
      "No browser chrome, no app UI, no watermark, no AGCPPT logo, no random brand mark, no single-slide-only preview.",
      `All ${input.candidates.length} candidate preview images must be visually and structurally different from each other.`
    ].join("\n"),
    negativePrompt: buildLayoutNegativePrompt()
  }));
}

export function reviewLayoutStyleCandidates(input: {
  expectedReportCategory: ReportCategory;
  candidates: LayoutStyleCandidate[];
  previewAssets?: LayoutStylePreviewAsset[];
  selectedCandidateId?: string;
  expectedCandidateCount?: number;
}): LayoutStyleCandidateReview {
  const issues: LayoutStyleCandidateReview["issues"] = [];
  const signatures = new Set<string>();
  const expectedCandidateCount = input.expectedCandidateCount ?? DEFAULT_LAYOUT_CANDIDATE_COUNT;

  for (const candidate of input.candidates) {
    if (candidate.reportCategory !== input.expectedReportCategory) {
      issues.push({
        id: `layout_category_drift_${candidate.id}`,
        severity: "error",
        candidateId: candidate.id,
        message: `Report category drift: expected ${input.expectedReportCategory}, got ${candidate.reportCategory}.`,
        suggestion: "Regenerate this candidate while preserving the user's selected report category."
      });
    }
    if (signatures.has(candidate.layoutSignature)) {
      issues.push({
        id: `layout_signature_duplicate_${candidate.id}`,
        severity: "error",
        candidateId: candidate.id,
        message: "Layout difference is too weak: this candidate reused an existing layout signature.",
        suggestion: "Regenerate candidates with distinct composition, reading path and component systems."
      });
    }
    signatures.add(candidate.layoutSignature);

    const joinedHardConstraints = candidate.hardConstraints.join("\n");
    if (!joinedHardConstraints.includes("same icon family")) {
      issues.push({
        id: `layout_missing_icon_family_${candidate.id}`,
        severity: "error",
        candidateId: candidate.id,
        message: "Missing hard constraint for one consistent icon family.",
        suggestion: "Add same icon family rules: one stroke width, corner language and visual weight."
      });
    }
    if (!joinedHardConstraints.includes("no emoji icons")) {
      issues.push({
        id: `layout_missing_no_emoji_${candidate.id}`,
        severity: "error",
        candidateId: candidate.id,
        message: "Missing hard constraint forbidding emoji icons.",
        suggestion: "Add no emoji icons to keep the deck professional."
      });
    }
    if (candidate.softConstraints.length < 3) {
      issues.push({
        id: `layout_soft_constraints_thin_${candidate.id}`,
        severity: "warning",
        candidateId: candidate.id,
        message: "Soft constraints are too thin and may lead to color-only variation.",
        suggestion: "Add constraints for layout rhythm, density, chart/icon usage and visual hierarchy."
      });
    }
    if (!candidate.format || !candidate.visualTone || !candidate.layoutPattern || !candidate.bestFor) {
      issues.push({
        id: `layout_missing_user_facing_difference_${candidate.id}`,
        severity: "error",
        candidateId: candidate.id,
        message: "The style option is missing user-facing differences for format, visual tone, layout pattern or use case.",
        suggestion: "Regenerate this candidate with clear format, visual tone, layout pattern and best-for labels."
      });
    }
    if (!candidate.contentDensity || !candidate.textImageBalance) {
      issues.push({
        id: `layout_missing_density_strategy_${candidate.id}`,
        severity: "error",
        candidateId: candidate.id,
        message: "The style option is missing the report-type content density strategy.",
        suggestion: "Attach content density and text-image balance from the selected report type."
      });
    }
  }

  if (input.candidates.length !== expectedCandidateCount) {
    issues.push({
      id: "layout_candidate_count",
      severity: "error",
      message: `Layout candidate count is wrong: ${input.candidates.length}.`,
      suggestion: `Generate exactly ${expectedCandidateCount} same-category layout/UI preview candidates.`
    });
  }

  const previewAssetsToReview = input.previewAssets?.filter((asset) => asset.status !== "skipped") ?? [];
  if (previewAssetsToReview.length > 0) {
    const generated = previewAssetsToReview.filter((asset) => asset.status === "generated").length;
    if (generated < input.candidates.length) {
      issues.push({
        id: "layout_preview_asset_count",
        severity: generated === 0 ? "error" : "warning",
        message: `Only ${generated}/${input.candidates.length} layout preview images are generated.`,
        suggestion: "Regenerate failed style preview images before asking the user to choose."
      });
    }
  }

  if (input.selectedCandidateId && !input.candidates.some((candidate) => candidate.id === input.selectedCandidateId)) {
    issues.push({
      id: "layout_selected_candidate_missing",
      severity: "error",
      message: `Selected layout candidate not found: ${input.selectedCandidateId}.`,
      suggestion: "Choose one of the generated layout candidates."
    });
  }

  return {
    status: issues.some((issue) => issue.severity === "error") ? "fail" : issues.length ? "warning" : "pass",
    selectedCandidateId: input.selectedCandidateId,
    issues
  };
}

function createSingleSlidePreviewPrompt(
  candidate: LayoutStyleCandidate,
  slide: SlideContent,
  index: number,
  total: number
): LayoutStylePreviewPrompt {
  const visibleText = [
    `Title: ${slide.title}`,
    `Bullets: ${slide.bullets.slice(0, 4).join(" | ")}`,
    `Footer: ${index + 1}/${total}`
  ].join("\n");
  return {
    id: `preview_prompt_${candidate.id}_${slide.slideId}`,
    candidateId: candidate.id,
    slideId: slide.slideId,
    reportCategory: candidate.reportCategory,
    layoutSignature: candidate.layoutSignature,
    renderSize: "1920x1080",
    aspectRatio: "16:9",
    prompt: [
      "Generate one complete 1920x1080 full-page PPT preview image.",
      `Report category must remain: ${candidate.reportCategory}.`,
      `Content density strategy: ${candidate.contentDensity}.`,
      `Text-image balance: ${candidate.textImageBalance}.`,
      `Category label: ${categoryNames[candidate.reportCategory]}.`,
      `Use this layout/UI style candidate: ${candidate.name} (${candidate.displayName}).`,
      `Format difference: ${candidate.format}.`,
      `Visual tone: ${candidate.visualTone}.`,
      `Palette: ${candidate.palette}.`,
      `Layout pattern: ${candidate.layoutPattern}.`,
      `Best suited for: ${candidate.bestFor}.`,
      `Style contract: ${candidate.styleContract}`,
      `Hard constraints:\n- ${candidate.hardConstraints.join("\n- ")}`,
      `Soft constraints:\n- ${candidate.softConstraints.join("\n- ")}`,
      `Visible slide text only:\n${visibleText}`,
      `Positive examples:\n- ${candidate.positiveExamples.join("\n- ")}`,
      `Negative examples:\n- ${candidate.negativeExamples.join("\n- ")}`,
      "Keep all text readable, aligned and presentation-grade.",
      "no watermark, no AGCPPT logo, no random logo, no model signature, do not render internal field labels."
    ].join("\n"),
    negativePrompt: buildLayoutNegativePrompt()
  };
}

function defaultPresentationProfile(reportCategory: ReportCategory): PresentationProfile {
  const byCategory: Record<ReportCategory, PresentationProfile> = {
    executive: {
      id: "executive",
      label: "高管决策",
      contentDensity: "balanced",
      textStrategy: "每页保留一个明确判断和两到四条支撑要点，文字与图表均衡。",
      visualStrategy: "优先使用证据卡、指标卡、风险建议和行动路径。",
      reviewStrategy: "审查结论是否清楚、证据是否支撑判断、页面是否适合会议汇报。"
    },
    research: {
      id: "research",
      label: "技术汇报",
      contentDensity: "explanatory",
      textStrategy: "技术汇报允许保留必要解释，用短段、编号要点和结论句讲清机制。",
      visualStrategy: "优先使用机制图、架构图、流程图和实验图解释复杂关系。",
      reviewStrategy: "审查术语准确性、因果链完整性、引用可靠性和图中文字可读性。"
    },
    product: {
      id: "product",
      label: "产品方案",
      contentDensity: "balanced",
      textStrategy: "每页围绕用户问题、方案价值和交付动作组织短要点。",
      visualStrategy: "优先使用产品流程、用户旅程、价值栈和路线图。",
      reviewStrategy: "审查方案是否具体、价值是否可讲、风格是否统一。"
    },
    minimal: {
      id: "minimal",
      label: "课程培训",
      contentDensity: "structured",
      textStrategy: "按学习路径、步骤、案例和复盘组织，允许解释但必须拆成小模块。",
      visualStrategy: "优先使用步骤卡、教学画布、示例框和总结区。",
      reviewStrategy: "审查学习顺序、概念解释和案例闭环。"
    }
  };
  return byCategory[reportCategory];
}

function buildLayoutNegativePrompt() {
  return [
    "wrong report category",
    "only recolored same layout",
    "internal field labels",
    "AGCPPT logo",
    "watermark",
    "random logo",
    "placeholder text",
    "garbled text",
    "wrong page count",
    "emoji icons",
    "sticker icons",
    "inconsistent icon family",
    "AI-flavored slogan",
    "browser chrome",
    "app UI frame",
    "single-slide-only preview"
  ].join(", ");
}

function pickPresets(reportCategory: ReportCategory, count: number, profile: SourceStyleProfile) {
  const orderedIds = categoryPresetOrder[reportCategory];
  const presets = orderedIds
    .map((id) => AVAILABLE_LAYOUT_PRESETS.find((preset) => preset.id === id))
    .filter((preset): preset is (typeof AVAILABLE_LAYOUT_PRESETS)[number] => Boolean(preset))
    .filter((preset) => preset.reportFit.includes(reportCategory));

  const presetIds = new Set(presets.map((preset) => preset.id));
  const compatibleFallbacks = AVAILABLE_LAYOUT_PRESETS.filter(
    (preset) => !presetIds.has(preset.id) && preset.reportFit.includes(reportCategory)
  );
  const orderedIndex = new Map(presets.map((preset, index) => [preset.id, index]));
  return [...presets, ...compatibleFallbacks]
    .map((preset, index) => ({
      preset,
      score: scorePresetForSource(preset, profile) + (presets.length - (orderedIndex.get(preset.id) ?? index)) * 2
    }))
    .sort((a, b) => b.score - a.score)
    .map((item) => item.preset)
    .slice(0, count);
}

function buildSourceStyleProfile(slideContents: SlideContent[]): SourceStyleProfile {
  const text = slideContents
    .flatMap((slide) => [slide.title, slide.chartSuggestion, slide.speakerNotes, ...slide.bullets])
    .join("\n")
    .toLowerCase();
  return {
    mechanism: countSignals(text, ["mechanism", "architecture", "pipeline", "system", "flow", "机制", "架构", "流程", "链路", "系统"]),
    comparison: countSignals(text, ["compare", "comparison", "matrix", "tradeoff", "competitor", "对比", "权衡", "矩阵", "竞品", "差异"]),
    roadmap: countSignals(text, ["roadmap", "milestone", "phase", "timeline", "next step", "路线", "阶段", "里程碑", "计划", "下一步"]),
    evidence: countSignals(text, ["evidence", "risk", "decision", "recommendation", "proof", "证据", "风险", "决策", "建议", "结论"]),
    researchFigure: countSignals(text, ["paper", "experiment", "ablation", "finding", "method", "论文", "实验", "消融", "发现", "方法"]),
    productFlow: countSignals(text, ["product", "user", "value", "solution", "delivery", "产品", "用户", "价值", "方案", "交付"]),
    keynote: countSignals(text, ["vision", "launch", "story", "hero", "insight", "愿景", "发布", "故事", "洞察", "开场"])
  };
}

function countSignals(text: string, signals: string[]): number {
  return signals.reduce((score, signal) => score + (text.includes(signal) ? 1 : 0), 0);
}

function scorePresetForSource(preset: (typeof AVAILABLE_LAYOUT_PRESETS)[number], profile: SourceStyleProfile): number {
  const signature = preset.layoutSignature;
  let score = 0;
  if (/diagram|system|signal|blueprint|mechanism|flow/.test(signature)) score += profile.mechanism * 8;
  if (/matrix|decision/.test(signature)) score += profile.comparison * 9;
  if (/lane|roadmap|milestone/.test(signature)) score += profile.roadmap * 9;
  if (/evidence|conclusion|dashboard|verdict/.test(signature)) score += profile.evidence * 7;
  if (/poster|paper|figure|caption/.test(signature)) score += profile.researchFigure * 8;
  if (/product|benefit|flow/.test(signature)) score += profile.productFlow * 7;
  if (/keynote|hero|statement|editorial/.test(signature)) score += profile.keynote * 6;
  return score;
}

function describeSourceFit(signature: string, profile: SourceStyleProfile): string {
  const strongest = Object.entries(profile).sort((a, b) => b[1] - a[1])[0];
  if (!strongest || strongest[1] === 0) return "balanced option kept for layout diversity because the source has no dominant visual signal";
  return `prioritizes ${strongest[0]} signals while preserving the selected report category; candidate signature ${signature}`;
}
