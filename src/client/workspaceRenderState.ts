export type WorkspaceRenderMode = "idle" | "loading-starting" | "loading-live" | "style-selection" | "interrupted" | "result";

export function resolveWorkspaceRenderMode({
  deck,
  loading,
  workflowRun
}: {
  deck: unknown;
  loading: boolean;
  workflowRun: unknown;
}): WorkspaceRenderMode {
  if (deck) return "result";
  if (isAwaitingStyleSelection(workflowRun)) return "style-selection";
  if (loading && workflowRun) return "loading-live";
  if (loading) return "loading-starting";
  if (workflowRun) return "interrupted";
  return "idle";
}

function isAwaitingStyleSelection(workflowRun: unknown): boolean {
  return Boolean(
    workflowRun &&
      typeof workflowRun === "object" &&
      "status" in workflowRun &&
      (workflowRun as { status?: string }).status === "awaiting_selection"
  );
}
