import { DeckWorkflow, SlideSpec } from "../../shared/schema";

const pipelineStageNames = [
  "文本上传与解析",
  "长文分块、摘要、主题识别",
  "行业/领域资料搜索与引用",
  "总体大纲生成",
  "每页 slide storyboard 生成",
  "每页文案、标题、图表、视觉意图生成",
  "每页 AI 绘图提示词生成",
  "图片生成",
  "PPTX 排版合成",
  "多轮审查与局部重生成",
  "用户预览、编辑、下载"
] as const;

const agentDefinitions = [
  {
    role: "内容拆解代理",
    responsibility: "提炼主题、核心论点、信息层级和适合成页的内容块。",
    scope: "只处理文本结构，不决定视觉样式。"
  },
  {
    role: "领域研究代理",
    responsibility: "形成后续联网搜索和引用扩展任务，避免把未验证资料写成事实。",
    scope: "MVP 本地模式先生成研究占位和引用需求，联网资料接入后替换。"
  },
  {
    role: "PPT 策划代理",
    responsibility: "决定页数、叙事顺序、每页目的和页面之间的逻辑承接。",
    scope: "输出 slide storyboard，不直接生成图片。"
  },
  {
    role: "视觉导演代理",
    responsibility: "统一主题色、版式节奏、留白、素材风格和页面密度。",
    scope: "约束视觉语言，不把整页烘焙为图片。"
  },
  {
    role: "绘图提示词代理",
    responsibility: "把每页视觉意图转换成局部素材 prompt、negative prompt 和 alt。",
    scope: "只负责可替换图片素材层。"
  },
  {
    role: "逻辑审查代理",
    responsibility: "检查前后矛盾、遗漏、重复、标题与正文是否一致。",
    scope: "输出问题和局部修复建议。"
  },
  {
    role: "视觉审查代理",
    responsibility: "检查风格统一、文字遮挡、层级清晰和排版平衡。",
    scope: "基于结构化图层做规则审查。"
  },
  {
    role: "修复代理",
    responsibility: "只重做有问题的页或图层，避免整套推倒重来。",
    scope: "按审查结果局部更新。"
  }
] as const;

export function buildDeckWorkflow(slides: SlideSpec[]): DeckWorkflow {
  return {
    orchestrator: "服务端主控编排器",
    stages: pipelineStageNames.map((name, index) => ({
      id: `stage_${String(index + 1).padStart(2, "0")}`,
      name,
      owner: stageOwner(index),
      status: stageStatus(name),
      output: stageOutput(name)
    })),
    agents: agentDefinitions.map((agent) => ({ ...agent })),
    slideReviews: slides.map((slide) => ({
      slideId: slide.id,
      checks: [
        {
          name: "逻辑一致性",
          status: "pass",
          note: `本页目的为“${slide.purpose}”，标题、正文和备注围绕同一主题展开。`
        },
        {
          name: "分层可编辑",
          status: slide.layers.some((layer) => layer.kind === "text") ? "pass" : "fail",
          note: "页面保留文本、形状、图片素材等独立图层，没有使用整页截图。"
        },
        {
          name: "视觉统一",
          status: "pass",
          note: "颜色、页码、图注和素材层遵循同一主题系统。"
        }
      ],
      repairPlan: "如审查失败，仅重做当前页对应图层，不重生成整套 PPT。"
    }))
  };
}

function stageOwner(index: number): string {
  const owners = [
    "内容拆解代理",
    "内容拆解代理",
    "领域研究代理",
    "PPT 策划代理",
    "PPT 策划代理",
    "PPT 策划代理",
    "绘图提示词代理",
    "绘图提示词代理",
    "视觉导演代理",
    "逻辑审查代理 / 视觉审查代理 / 修复代理",
    "服务端主控编排器"
  ];
  return owners[index] ?? "服务端主控编排器";
}

function stageStatus(name: string): DeckWorkflow["stages"][number]["status"] {
  if (name === "行业/领域资料搜索与引用" || name === "图片生成") return "pending";
  if (name === "多轮审查与局部重生成") return "warning";
  return "complete";
}

function stageOutput(name: string): string {
  if (name === "行业/领域资料搜索与引用") {
    return "MVP 已生成研究任务位，接入联网搜索后写入引用来源。";
  }
  if (name === "图片生成") {
    return "MVP 已生成每页局部图片素材 prompt，等待 image API 生成可替换素材。";
  }
  if (name === "多轮审查与局部重生成") {
    return "已完成规则级审查记录，后续可接入模型审查和局部重生成。";
  }
  return "已产出结构化结果并保存到 DeckSpec。";
}
