import { LogicReview, RepairPatch, RepairPatchSchema, VisualReview } from "../../shared/workflowSchema";

export function repairIssues(input: { logicReview: LogicReview; visualReview: VisualReview }): RepairPatch[] {
  const issues = [...input.logicReview.issues, ...input.visualReview.issues];
  if (!issues.length) {
    return [
      RepairPatchSchema.parse({
        id: "repair_not_needed",
        status: "not-needed",
        reason: "逻辑审查和视觉审查未发现阻断问题。",
        changeSummary: "没有执行局部重生成。"
      })
    ];
  }

  return issues.map((issue, index) =>
    RepairPatchSchema.parse({
      id: `repair_${index + 1}`,
      status: issue.severity === "error" ? "applied" : "not-needed",
      slideId: issue.slideId,
      layerId: issue.layerId,
      reason: issue.message,
      changeSummary:
        issue.severity === "error"
          ? `已为 ${issue.slideId ?? "整套"} 记录局部修复任务：${issue.suggestion}`
          : `非阻断问题，保留为用户可见审查建议：${issue.suggestion}`
    })
  );
}
