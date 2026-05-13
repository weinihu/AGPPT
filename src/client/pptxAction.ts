export type PptxActionStatus = "idle" | "exporting" | "ready" | "export";

export function getPptxActionState(input: {
  hasDeck: boolean;
  exporting: boolean;
  preparedUrl: string;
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
      label: "合成 PPTX 中",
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
    label: "合成 PPTX",
    status: "export"
  };
}
