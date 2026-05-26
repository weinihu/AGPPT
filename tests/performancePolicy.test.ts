import { describe, expect, it } from "vitest";
import {
  readWorkflowGenerationMode,
  readWorkflowImageConcurrency,
  resolveLayoutPreviewImageBudget
} from "../src/server/workflow/performancePolicy";

describe("workflow performance policy", () => {
  it("defaults to standard mode so style choices do not spend image2 calls before user selection", () => {
    expect(readWorkflowGenerationMode(undefined, {})).toBe("standard");
    expect(resolveLayoutPreviewImageBudget({ mode: "standard", candidateCount: 6, env: {} })).toBe(0);
  });

  it("allows full quality mode to spend image2 calls on all style overview previews", () => {
    expect(readWorkflowGenerationMode("full", {})).toBe("full");
    expect(resolveLayoutPreviewImageBudget({ mode: "full", candidateCount: 6, env: {} })).toBe(6);
  });

  it("keeps local gateway pressure lower by reducing default image concurrency outside full mode", () => {
    expect(readWorkflowImageConcurrency({ generationMode: "standard", env: {} })).toBe(3);
    expect(readWorkflowImageConcurrency({ generationMode: "full", env: {} })).toBe(4);
    expect(readWorkflowImageConcurrency({ generationMode: "standard", env: { OPENAI_IMAGE_CONCURRENCY: "6" } })).toBe(6);
  });
});
