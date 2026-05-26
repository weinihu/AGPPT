import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { WorkflowRun, WorkflowRunSchema } from "../../shared/workflowSchema";

const workflowRuns = new Map<string, WorkflowRun>();

export function saveWorkflowRun(run: WorkflowRun): WorkflowRun {
  workflowRuns.set(run.id, run);
  persistWorkflowRun(run);
  return run;
}

export function getWorkflowRun(id: string): WorkflowRun | undefined {
  const cached = workflowRuns.get(id);
  if (cached) return cached;

  const restored = readPersistedWorkflowRun(id);
  if (restored) workflowRuns.set(restored.id, restored);
  return restored;
}

export function clearWorkflowRunMemoryForTests(): void {
  workflowRuns.clear();
}

function persistWorkflowRun(run: WorkflowRun): void {
  const storeDir = getWorkflowRunStoreDir();
  mkdirSync(storeDir, { recursive: true });
  const file = workflowRunFilePath(run.id);
  const tempFile = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tempFile, JSON.stringify(run), "utf8");
  replaceFileWithRetry(tempFile, file);
}

function readPersistedWorkflowRun(id: string): WorkflowRun | undefined {
  const file = workflowRunFilePath(id);
  if (!existsSync(file)) return undefined;
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  return WorkflowRunSchema.parse(parsed);
}

function workflowRunFilePath(id: string): string {
  return path.join(getWorkflowRunStoreDir(), `${sanitizeRunId(id)}.json`);
}

function getWorkflowRunStoreDir(): string {
  return process.env.AGCPPT_WORKFLOW_STORE_DIR?.trim() || path.resolve(process.cwd(), ".tmp", "workflow-runs");
}

function sanitizeRunId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function replaceFileWithRetry(tempFile: string, file: string): void {
  const maxAttempts = 6;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      renameSync(tempFile, file);
      return;
    } catch (error) {
      lastError = error;
      if (!isRetriableFileReplaceError(error) || !existsSync(tempFile)) {
        cleanupTempFile(tempFile);
        throw error;
      }
      sleepSync(20 * (attempt + 1));
    }
  }

  try {
    copyFileSync(tempFile, file);
  } catch (error) {
    cleanupTempFile(tempFile);
    throw error;
  }
  cleanupTempFile(tempFile);

  if (!existsSync(file) && lastError instanceof Error) {
    throw lastError;
  }
}

function isRetriableFileReplaceError(error: unknown): boolean {
  const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code?: unknown }).code) : "";
  return ["EPERM", "EBUSY", "EACCES"].includes(code);
}

function cleanupTempFile(tempFile: string): void {
  try {
    rmSync(tempFile, { force: true });
  } catch {
    // Best effort cleanup only; the canonical workflow file is the source of truth.
  }
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
