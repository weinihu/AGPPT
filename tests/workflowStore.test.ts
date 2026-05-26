import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createInitialWorkflowRun } from "../src/shared/workflowSchema";
import {
  clearWorkflowRunMemoryForTests,
  getWorkflowRun,
  saveWorkflowRun
} from "../src/server/workflow/store";

const tempDirs: string[] = [];

describe("workflow run store", () => {
  afterEach(() => {
    delete process.env.AGCPPT_WORKFLOW_STORE_DIR;
    clearWorkflowRunMemoryForTests();
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("recovers a saved run from disk after the in-memory cache is cleared", () => {
    const storeDir = mkdtempSync(path.join(tmpdir(), "agcppt-runs-"));
    tempDirs.push(storeDir);
    process.env.AGCPPT_WORKFLOW_STORE_DIR = storeDir;
    const run = createInitialWorkflowRun({
      inputName: "rocket.pdf",
      slideCount: 5,
      style: "research"
    });
    run.status = "running";
    run.currentStageId = "generate-slide-visual-references";

    saveWorkflowRun(run);
    clearWorkflowRunMemoryForTests();

    const restored = getWorkflowRun(run.id);
    expect(restored?.id).toBe(run.id);
    expect(restored?.status).toBe("running");
    expect(restored?.currentStageId).toBe("generate-slide-visual-references");
  });
});
