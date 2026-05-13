import { DesignSystem, DesignSystemSchema, WorkflowRun } from "../../shared/workflowSchema";

const designSystems: Record<WorkflowRun["style"], Omit<DesignSystem, "name"> & { name: string }> = {
  product: {
    name: "Composable Product Editorial",
    fontFamily: "Microsoft YaHei",
    titleSize: 30,
    bodySize: 13,
    colors: {
      background: "#F4F7F9",
      surface: "#FFFFFF",
      primary: "#245B73",
      accent: "#D2875B",
      text: "#17212B",
      muted: "#65717C"
    },
    spacingRule: "16:9 宽屏，单页保留 10% 以上安全留白，文字区不超过画面 55%。",
    shapeStyle: "8px 半径以内的克制卡片、细线分隔和强调条。",
    imageStyle: "干净、局部、无文字的产品信息图素材。"
  },
  executive: {
    name: "Executive Clarity",
    fontFamily: "Microsoft YaHei",
    titleSize: 28,
    bodySize: 13,
    colors: {
      background: "#F6F4EF",
      surface: "#FFFFFF",
      primary: "#16324F",
      accent: "#B66A3C",
      text: "#17202A",
      muted: "#667085"
    },
    spacingRule: "高密度但清晰，标题和结论优先，图表保持简洁。",
    shapeStyle: "直角面板、细分隔线、低饱和强调色。",
    imageStyle: "商务汇报风格，低噪声，局部图解。"
  },
  research: {
    name: "Research Editorial",
    fontFamily: "Microsoft YaHei",
    titleSize: 29,
    bodySize: 12,
    colors: {
      background: "#F7F8FA",
      surface: "#FFFFFF",
      primary: "#2E5E4E",
      accent: "#C7A756",
      text: "#1E2528",
      muted: "#637178"
    },
    spacingRule: "学术报告节奏，重证据、重注释、少装饰。",
    shapeStyle: "论文式留白、细边框、引用角标。",
    imageStyle: "干净学术信息图，无文字，无水印。"
  },
  minimal: {
    name: "Minimal Ink",
    fontFamily: "Microsoft YaHei",
    titleSize: 31,
    bodySize: 13,
    colors: {
      background: "#FAFAF8",
      surface: "#FFFFFF",
      primary: "#202124",
      accent: "#8A9A5B",
      text: "#202124",
      muted: "#6F746F"
    },
    spacingRule: "少元素、大留白、强层级。",
    shapeStyle: "极简线框和单一强调色。",
    imageStyle: "极简抽象局部素材，无文字。"
  }
};

export function createDesignSystem(style: WorkflowRun["style"]): DesignSystem {
  return DesignSystemSchema.parse(designSystems[style]);
}
