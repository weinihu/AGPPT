import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("server runtime", () => {
  it("disables the default HTTP timeout for long-running streamed image workflows", () => {
    const source = readFileSync("src/server/index.ts", "utf8");

    expect(source).toContain("server.requestTimeout = 0");
    expect(source).toContain("server.timeout = 0");
  });
});
