import { describe, expect, it } from "vitest";
import { buildWorkflowDeps } from "../src/server/app";

describe("workflow dependency wiring", () => {
  it("wires the visual reference inspector for real image workflows", () => {
    const deps = buildWorkflowDeps({ generateImages: true });

    expect(deps.visualReferenceInspector).toBeTypeOf("function");
  });

  it("does not add visual inspection work when images are disabled", () => {
    const deps = buildWorkflowDeps({ generateImages: false });

    expect(deps.visualReferenceInspector).toBeUndefined();
  });
});
