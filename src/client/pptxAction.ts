export type PptxActionStatus = "idle" | "exporting" | "ready" | "export";

export function getPptxActionState(input: {
  hasDeck: boolean;
  exporting: boolean;
  preparedUrl: string;
  hasLocalEdits?: boolean;
}): { disabled: boolean; label: string; status: PptxActionStatus } {
  if (!input.hasDeck) {
    return {
      disabled: true,
      label: "等待生成",
      status: "idle"
    };
  }

  if (input.exporting) {
    return {
      disabled: true,
      label: "正在打包 PPT",
      status: "exporting"
    };
  }

  if (input.preparedUrl) {
    return {
      disabled: false,
      label: "下载 PPTX",
      status: "ready"
    };
  }

  return {
    disabled: false,
    label: input.hasLocalEdits ? "重新打包 PPT" : "打包 PPT",
    status: "export"
  };
}

export type PptxExportSource = "prepared-url" | "workflow" | "local-deck";

export function getPptxExportSource(input: {
  hasLocalEdits: boolean;
  hasPreparedUrl: boolean;
  hasReadyWorkflowExport: boolean;
}): PptxExportSource {
  if (input.hasPreparedUrl) return "prepared-url";
  if (input.hasLocalEdits) return "local-deck";
  if (input.hasReadyWorkflowExport) return "workflow";
  return "local-deck";
}
