import { WorkflowRun } from "../../shared/workflowSchema";

const workflowRuns = new Map<string, WorkflowRun>();

export function saveWorkflowRun(run: WorkflowRun): WorkflowRun {
  workflowRuns.set(run.id, run);
  return run;
}

export function getWorkflowRun(id: string): WorkflowRun | undefined {
  return workflowRuns.get(id);
}
