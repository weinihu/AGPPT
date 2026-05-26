import { ArrowRight, ChevronDown, FileText, Presentation, UploadCloud, X } from "lucide-react";
import { type ChangeEvent, type DragEvent, type FormEvent, useState } from "react";
import type { DeckSpec, GenerationMode, PresentationContentDensity, PresentationProfile } from "../../shared/schema";
import { formatFileSize, getFirstSupportedUploadFile } from "../upload";

export const PAGE_OPTIONS = [
  { value: 3, label: "3页" },
  { value: 5, label: "5页" },
  { value: 8, label: "8页" },
  { value: 10, label: "10页" }
] as const;

export const GENERATION_MODE_OPTIONS: Array<{
  value: GenerationMode;
  label: string;
  description: string;
  estimate: string;
}> = [
  {
    value: "standard",
    label: "标准生成",
    description: "先用快速预览选风格，再逐页生成正式页面。",
    estimate: "约 3-6 分钟"
  },
  {
    value: "full",
    label: "汇报精修",
    description: "风格预览和正式页面都走高质量图片生成。",
    estimate: "约 8-10 分钟"
  },
  {
    value: "fast",
    label: "快速草稿",
    description: "优先快速出稿，适合先确认结构和页数。",
    estimate: "约 1-3 分钟"
  }
];

const DENSITY_LABELS: Record<PresentationContentDensity, string> = {
  explanatory: "解释型",
  balanced: "均衡型",
  "visual-led": "视觉主导型",
  structured: "步骤讲解型"
};

type PptTypeProfile = {
  contentDensity: PresentationContentDensity;
  textStrategy: string;
  visualStrategy: string;
  reviewStrategy: string;
  recommendedRequirementIds: string[];
};

const PROFILE_PRESETS = {
  explanatory: {
    contentDensity: "explanatory",
    textStrategy: "技术汇报允许保留必要解释，用短段、编号要点和结论句讲清背景、机制、路径、限制。",
    visualStrategy: "优先使用机制图、架构图、流程图、公式/实验图解释复杂关系，图旁必须有清晰注释。",
    reviewStrategy: "审查重点是术语准确、因果链完整、引用可靠、图中文字可读。",
    recommendedRequirementIds: ["citation-strict", "process-map", "data-chart", "consistent-style", "presentation-ready"]
  },
  balanced: {
    contentDensity: "balanced",
    textStrategy: "每页保留一个明确判断和两到四条支撑要点，文字与图表均衡，不写长段落。",
    visualStrategy: "根据内容选择证据卡、流程图、对比矩阵、指标卡或路线图，保持信息层级清楚。",
    reviewStrategy: "审查重点是标题与正文一致、页面不拥挤、结论与证据匹配。",
    recommendedRequirementIds: ["executive-summary", "risk-actions", "consistent-style", "presentation-ready"]
  },
  visualLed: {
    contentDensity: "visual-led",
    textStrategy: "使用大标题、短判断和少量证据点，避免解释型长文字，让页面先被看懂。",
    visualStrategy: "优先使用大图、大字、舞台感构图、单一主视觉、关键数字或价值标签承载信息。",
    reviewStrategy: "审查重点是主视觉是否支撑结论、文字是否够短够准、全套风格是否统一。",
    recommendedRequirementIds: ["visual-first", "executive-summary", "consistent-style", "presentation-ready"]
  },
  structured: {
    contentDensity: "structured",
    textStrategy: "按学习路径、步骤、案例和复盘组织，允许解释但必须拆成清楚的小模块。",
    visualStrategy: "优先使用步骤卡、教学画布、流程路线、示例框和总结区，避免装饰性大图。",
    reviewStrategy: "审查重点是学习顺序清楚、概念解释准确、案例与总结能闭环。",
    recommendedRequirementIds: ["process-map", "case-page", "timeline", "consistent-style", "presentation-ready"]
  }
} satisfies Record<string, PptTypeProfile>;

export const PPT_TYPE_OPTIONS = [
  {
    id: "executive-decision",
    style: "executive" as const,
    label: "高管决策",
    description: "结论前置，突出风险、证据、建议和决策口径。",
    ...PROFILE_PRESETS.balanced,
    prompt:
      "请把上传资料整理成面向高管决策的正式汇报 PPT。重点突出结论、证据、风险、建议和下一步行动；语言克制、直接，适合会议当众汇报。"
  },
  {
    id: "technical-report",
    style: "research" as const,
    label: "技术汇报",
    description: "解释背景、机制、路径、指标、限制和落地建议。",
    ...PROFILE_PRESETS.explanatory,
    prompt:
      "请把上传资料整理成面向技术团队的专业汇报 PPT。重点说明背景、核心机制、技术路径、关键指标、风险限制和落地建议；避免营销话术，保持术语准确。"
  },
  {
    id: "product-proposal",
    style: "product" as const,
    label: "产品方案",
    description: "强调用户问题、方案价值、流程和交付计划。",
    ...PROFILE_PRESETS.balanced,
    prompt:
      "请把上传资料整理成产品方案 PPT。突出用户问题、方案价值、核心流程、差异化优势、交付路径和后续计划，适合产品评审或客户演示。"
  },
  {
    id: "training-course",
    style: "minimal" as const,
    label: "课程培训",
    description: "按学习路径组织定义、步骤、案例和总结。",
    ...PROFILE_PRESETS.structured,
    prompt:
      "请把上传资料整理成课程培训 PPT。按学习路径组织内容，保留定义、步骤、案例、练习提示和总结页，适合讲师逐页讲解。"
  },
  {
    id: "fundraising-roadshow",
    style: "executive" as const,
    label: "融资路演",
    description: "展示市场机会、产品差异、增长证据和资金用途。",
    ...PROFILE_PRESETS.visualLed,
    prompt:
      "请把上传资料整理成融资路演 PPT。重点呈现市场机会、目标用户、产品差异、商业模式、增长证据、资金用途和阶段里程碑；不夸大承诺，关键数字必须来自资料或明确标注来源。"
  },
  {
    id: "business-review",
    style: "executive" as const,
    label: "经营复盘",
    description: "围绕目标、结果、偏差、原因和下一步动作展开。",
    ...PROFILE_PRESETS.balanced,
    prompt:
      "请把上传资料整理成经营复盘 PPT。按目标、结果、偏差、原因、风险、资源需求和下一步动作组织内容；优先使用数据、事实和对比，不写空泛总结。"
  },
  {
    id: "sales-proposal",
    style: "product" as const,
    label: "销售提案",
    description: "面向客户痛点、方案匹配、实施路径和成交依据。",
    ...PROFILE_PRESETS.visualLed,
    prompt:
      "请把上传资料整理成销售提案 PPT。围绕客户痛点、方案匹配度、实施路径、投入产出、风险控制和下一步合作安排展开；表达要专业可信，避免过度宣传。"
  },
  {
    id: "project-retrospective",
    style: "executive" as const,
    label: "项目复盘",
    description: "梳理项目背景、过程、问题、经验和改进计划。",
    ...PROFILE_PRESETS.balanced,
    prompt:
      "请把上传资料整理成项目复盘 PPT。说明项目背景、关键节点、结果、问题原因、经验沉淀和改进计划；保留事实链路，避免把问题写成口号。"
  },
  {
    id: "academic-defense",
    style: "research" as const,
    label: "学术答辩",
    description: "呈现问题、方法、实验、结论和局限。",
    ...PROFILE_PRESETS.explanatory,
    prompt:
      "请把上传资料整理成学术答辩 PPT。重点呈现研究问题、相关工作、方法设计、实验结果、结论、局限和后续工作；术语和引用必须严谨。"
  },
  {
    id: "data-analysis",
    style: "executive" as const,
    label: "数据分析",
    description: "把指标变化转化为判断、解释和行动建议。",
    ...PROFILE_PRESETS.balanced,
    prompt:
      "请把上传资料整理成数据分析 PPT。围绕指标口径、趋势、异常、原因假设、业务解释和行动建议组织内容；图表必须服务结论，不能堆数据。"
  },
  {
    id: "vision-keynote",
    style: "product" as const,
    label: "发布演讲",
    description: "用大图大字讲清一个核心观点，适合对外发布或大会分享。",
    ...PROFILE_PRESETS.visualLed,
    prompt:
      "请把上传资料整理成发布演讲型 PPT。每页只保留一个核心观点，用大标题、主视觉和少量证据点支撑表达；避免技术细节堆叠，适合大屏展示。"
  },
  {
    id: "implementation-plan",
    style: "product" as const,
    label: "实施方案",
    description: "按目标、路径、资源、风险和里程碑拆解落地动作。",
    ...PROFILE_PRESETS.structured,
    prompt:
      "请把上传资料整理成实施方案 PPT。围绕目标、范围、路径、资源、风险、里程碑和验收标准组织内容；页面要便于项目成员照着执行。"
  },
  {
    id: "research-reading",
    style: "research" as const,
    label: "论文解读",
    description: "围绕研究问题、方法图、实验结论和可复用启发展开。",
    ...PROFILE_PRESETS.explanatory,
    prompt:
      "请把上传资料整理成论文解读 PPT。重点解释研究问题、方法机制、核心图表、实验结论、局限和可复用启发；必要时使用较多文字解释，但必须保持版面清晰。"
  }
];

export const DETAIL_REQUIREMENT_OPTIONS = [
  { id: "executive-summary", label: "结论前置", prompt: "每页先给结论，再给依据，避免铺垫过长。" },
  { id: "visual-first", label: "少文字大图", prompt: "降低页面文字密度，优先使用整页视觉、图表和结构化信息。" },
  { id: "process-map", label: "流程图", prompt: "涉及步骤、链路、架构或方法时，优先使用流程图表达。" },
  { id: "comparison-matrix", label: "对比矩阵", prompt: "涉及方案、竞品、版本或能力差异时，优先使用对比矩阵。" },
  { id: "risk-actions", label: "风险建议", prompt: "保留关键风险、约束条件、应对建议和下一步行动。" },
  { id: "citation-strict", label: "引用严谨", prompt: "外部研究和引用必须标注来源，避免未经证实的事实。" },
  { id: "consistent-style", label: "风格统一", prompt: "全套 PPT 保持统一配色、字体、标题层级、图标风格和标点规则。" },
  { id: "presentation-ready", label: "当众汇报", prompt: "页面文字必须适合当众汇报，标题清楚，要点可讲，不堆长段落。" },
  { id: "data-chart", label: "数据图表", prompt: "有指标、比例、趋势或对比时，使用可解释的图表或指标卡。" },
  { id: "timeline", label: "时间线", prompt: "有阶段、版本、里程碑或计划时，使用统一的时间线或路线图。" },
  { id: "case-page", label: "案例页", prompt: "涉及用户、项目、场景或经验时，沉淀成案例卡片或证据页。" },
  { id: "no-marketing-tone", label: "无营销话术", prompt: "避免赋能、重塑、极致、黑科技、全自动等空泛表达。" }
];

export const DEFAULT_REQUIREMENT_IDS = ["executive-summary", "visual-first", "consistent-style", "presentation-ready"];

export function normalizeSlideCount(value: number) {
  if (!Number.isFinite(value)) return 5;
  return Math.max(3, Math.min(12, Math.round(value)));
}

export function resolvePptTypeByStyle(style: DeckSpec["style"]) {
  return PPT_TYPE_OPTIONS.find((option) => option.style === style) ?? PPT_TYPE_OPTIONS[2];
}

export function buildPresentationProfile(pptType: (typeof PPT_TYPE_OPTIONS)[number]): PresentationProfile {
  return {
    id: pptType.id,
    label: pptType.label,
    contentDensity: pptType.contentDensity,
    textStrategy: pptType.textStrategy,
    visualStrategy: pptType.visualStrategy,
    reviewStrategy: pptType.reviewStrategy
  };
}

export function buildStructuredGenerationPrompt({
  freeText,
  pptType,
  requirementIds
}: {
  freeText: string;
  pptType: (typeof PPT_TYPE_OPTIONS)[number];
  requirementIds: string[];
}) {
  const selectedRequirements = requirementIds
    .map((id) => DETAIL_REQUIREMENT_OPTIONS.find((option) => option.id === id))
    .filter((option): option is (typeof DETAIL_REQUIREMENT_OPTIONS)[number] => Boolean(option));
  const requirementText = selectedRequirements.length
    ? selectedRequirements.map((option) => `${option.label}：${option.prompt}`).join("\n")
    : "保持专业、清晰，适合当众汇报。";
  const supplement = freeText.trim();
  const densityLabel = DENSITY_LABELS[pptType.contentDensity];
  return [
    `汇报用途：${pptType.label}`,
    `类型目标：${pptType.prompt}`,
    `页面表达策略：\n文字密度：${densityLabel}\n文字策略：${pptType.textStrategy}\n视觉策略：${pptType.visualStrategy}\n审查重点：${pptType.reviewStrategy}`,
    `生成偏好：\n${requirementText}`,
    supplement ? `补充说明：\n${supplement}` : "补充说明：无，优先根据上传文档自动提炼。"
  ].join("\n\n");
}

export interface GenerationSetupFormProps {
  text: string;
  selectedFile: File | null;
  uploadNotice: string;
  slideCount: number;
  slideCountMode: "auto" | "manual";
  style: DeckSpec["style"];
  generationMode: GenerationMode;
  selectedPptTypeId: string;
  selectedRequirementIds: string[];
  refineWithOpenAI: boolean;
  generateImages: boolean;
  submitLabel?: string;
  disabled?: boolean;
  onTextChange: (value: string) => void;
  onFileAccepted: (file: File) => void | Promise<void>;
  onUploadNoticeChange: (value: string) => void;
  onClearFile: () => void;
  onSlideCountChange: (value: number) => void;
  onSlideCountModeChange: (value: "auto" | "manual") => void;
  onStyleChange: (value: DeckSpec["style"]) => void;
  onGenerationModeChange: (value: GenerationMode) => void;
  onPptTypeIdChange: (value: string) => void;
  onRequirementIdsChange: (value: string[]) => void;
  onRefineWithOpenAIChange: (value: boolean) => void;
  onGenerateImagesChange: (value: boolean) => void;
  onSubmit: (event: FormEvent) => void;
}

export function GenerationSetupForm(props: GenerationSetupFormProps) {
  const [isUploadDragging, setIsUploadDragging] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showMoreRequirements, setShowMoreRequirements] = useState(false);
  const activePptType =
    PPT_TYPE_OPTIONS.find((option) => option.id === props.selectedPptTypeId) ?? resolvePptTypeByStyle(props.style);
  const compactRequirementIds = new Set([...DEFAULT_REQUIREMENT_IDS, ...props.selectedRequirementIds]);
  const visibleRequirementOptions = showMoreRequirements
    ? DETAIL_REQUIREMENT_OPTIONS
    : DETAIL_REQUIREMENT_OPTIONS.filter((option) => compactRequirementIds.has(option.id));
  const hiddenRequirementCount = DETAIL_REQUIREMENT_OPTIONS.length - visibleRequirementOptions.length;

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = getFirstSupportedUploadFile(event.currentTarget.files);
    event.currentTarget.value = "";
    if (!file) {
      props.onUploadNoticeChange("仅支持 Word / PDF / Markdown / TXT。");
      return;
    }
    await props.onFileAccepted(file);
  }

  function handleUploadDragOver(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsUploadDragging(true);
  }

  function handleUploadDragLeave(event: DragEvent<HTMLElement>) {
    const relatedTarget = event.relatedTarget;
    if (relatedTarget instanceof Node && event.currentTarget.contains(relatedTarget)) return;
    setIsUploadDragging(false);
  }

  async function handleUploadDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsUploadDragging(false);
    const file = getFirstSupportedUploadFile(event.dataTransfer.files);
    if (!file) {
      props.onUploadNoticeChange("没有找到可解析文件，请拖入 Word / PDF / Markdown / TXT。");
      return;
    }
    await props.onFileAccepted(file);
  }

  function selectPptType(option: (typeof PPT_TYPE_OPTIONS)[number]) {
    props.onPptTypeIdChange(option.id);
    props.onStyleChange(option.style);
    props.onRequirementIdsChange(option.recommendedRequirementIds);
  }

  function toggleRequirement(id: string) {
    props.onRequirementIdsChange(
      props.selectedRequirementIds.includes(id)
        ? props.selectedRequirementIds.filter((item) => item !== id)
        : [...props.selectedRequirementIds, id]
    );
  }

  return (
    <form onSubmit={props.onSubmit} className="generation-setup-form">
      <label
        className={`setup-upload ${isUploadDragging ? "setup-upload--active" : ""}`}
        onDragEnter={handleUploadDragOver}
        onDragLeave={handleUploadDragLeave}
        onDragOver={handleUploadDragOver}
        onDrop={handleUploadDrop}
      >
        <UploadCloud size={21} />
        <span>
          <strong>点击上传文件</strong> 或拖放至此
        </span>
        <small>支持 Word、PDF、Markdown、TXT</small>
        <input
          type="file"
          accept=".docx,.pdf,.md,.markdown,.txt,.text,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={handleFile}
        />
      </label>

      {props.uploadNotice && <div className="setup-notice">{props.uploadNotice}</div>}
      {props.selectedFile && (
        <div className="setup-file-chip">
          <FileText size={14} />
          <span>{props.selectedFile.name}</span>
          <small>{formatFileSize(props.selectedFile.size)}</small>
          <button type="button" onClick={props.onClearFile}>
            <X size={14} />
          </button>
        </div>
      )}

      <div className="setup-field setup-field--supplement">
        <label>汇报用途</label>
        <div className="setup-type-grid" aria-label="汇报用途">
          {PPT_TYPE_OPTIONS.map((option) => (
            <button
              className={`setup-type-card ${props.selectedPptTypeId === option.id ? "setup-type-card--active" : ""}`}
              type="button"
              key={option.id}
              onClick={() => selectPptType(option)}
            >
              <strong>{option.label}</strong>
            </button>
          ))}
        </div>
        <p className="setup-active-type-note">{activePptType.description}</p>
        <p className="setup-active-type-note">
          {DENSITY_LABELS[activePptType.contentDensity]}：{activePptType.textStrategy}
        </p>
        <p className="setup-style-note setup-style-note--visible">
          系统会先给出 6 套同一用途下的不同排版预览，选中一种后，再按该风格生成整套 PPT。
        </p>
      </div>

      <div className="setup-field setup-field--requirements">
        <div className="setup-field-row">
          <label>生成偏好</label>
          <span>可多选，默认显示常用项</span>
        </div>
        <div className="setup-requirement-grid" aria-label="生成偏好">
          {visibleRequirementOptions.map((option) => (
            <label
              className={`setup-requirement-chip ${props.selectedRequirementIds.includes(option.id) ? "setup-requirement-chip--active" : ""}`}
              key={option.id}
            >
              <input
                type="checkbox"
                checked={props.selectedRequirementIds.includes(option.id)}
                onChange={() => toggleRequirement(option.id)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
        {hiddenRequirementCount > 0 && (
          <button className="setup-more-toggle" type="button" onClick={() => setShowMoreRequirements(true)}>
            展开更多偏好（{hiddenRequirementCount}）
          </button>
        )}
        {showMoreRequirements && (
          <button className="setup-more-toggle" type="button" onClick={() => setShowMoreRequirements(false)}>
            收起生成偏好
          </button>
        )}
      </div>

      <div className="setup-field">
        <label>补充说明</label>
        <textarea
          value={props.text}
          onChange={(event) => props.onTextChange(event.target.value)}
          placeholder="可补充这份 PPT 的用途、受众、必须呈现的结论、禁止表达、参考对象或原文主题。上传文件后这里可以留空。"
        />
      </div>

      <div className="setup-inline-options">
        <span className="setup-inline-label">页数</span>
        <div className="setup-pills">
          <button
            type="button"
            aria-label="推荐页数"
            title="推荐页数"
            className={`setup-pill ${props.slideCountMode === "auto" ? "setup-pill--active" : ""}`}
            onClick={() => props.onSlideCountModeChange("auto")}
          >推荐</button>
          {PAGE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`setup-pill ${props.slideCountMode === "manual" && props.slideCount === option.value ? "setup-pill--active" : ""}`}
              onClick={() => {
                props.onSlideCountModeChange("manual");
                props.onSlideCountChange(normalizeSlideCount(option.value));
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
        <label className="setup-page-custom">
          <span>自定义</span>
          <input
            type="number"
            min={3}
            max={12}
            value={props.slideCount}
            onChange={(event) => {
              props.onSlideCountModeChange("manual");
              props.onSlideCountChange(normalizeSlideCount(Number(event.target.value)));
            }}
          />
        </label>
      </div>

      <button type="button" className="setup-advanced-toggle" onClick={() => setShowAdvanced(!showAdvanced)}>
        <ChevronDown size={14} className={showAdvanced ? "rotated" : ""} />
        高级选项
      </button>
      {showAdvanced && (
        <div className="setup-advanced-panel">
          <div className="setup-generation-mode" aria-label="生成速度与质量">
            {GENERATION_MODE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`setup-mode-card ${props.generationMode === option.value ? "setup-mode-card--active" : ""}`}
                onClick={() => props.onGenerationModeChange(option.value)}
              >
                <strong>{option.label}</strong>
                <span>{option.estimate}</span>
                <small>{option.description}</small>
              </button>
            ))}
          </div>
          <p className="setup-style-note">同一汇报用途下会生成 6 套风格预览，确认风格后再生成每页 1920×1080 整页图。</p>
          <label className="setup-check">
            <input
              type="checkbox"
              checked={props.refineWithOpenAI}
              onChange={(event) => props.onRefineWithOpenAIChange(event.target.checked)}
            />
            <span>文案润色与结构整理</span>
            <small>优化标题、要点和讲述顺序；失败时保留本地草稿。</small>
          </label>
          <label className="setup-check">
            <input
              type="checkbox"
              checked={props.generationMode === "fast" ? false : props.generateImages}
              disabled={props.generationMode === "fast"}
              onChange={(event) => props.onGenerateImagesChange(event.target.checked)}
            />
            <span>生成页面预览图</span>
            <small>
              {props.generationMode === "fast"
                ? "快速草稿会跳过图片生成，先交付可编辑 PPTX 草稿。"
                : "每页生成一张 16:9 完整预览图，PPTX 中作为可替换页面图层。"}
            </small>
          </label>
        </div>
      )}

      <button className="setup-submit" type="submit" disabled={props.disabled}>
        <Presentation size={18} />
        {props.submitLabel ?? "开始生成演示文稿"}
        <ArrowRight size={16} />
      </button>
    </form>
  );
}
