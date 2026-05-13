import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("index html shell", () => {
  it("renders a visible fallback inside root before React loads", async () => {
    const html = await readFile(path.resolve("index.html"), "utf8");

    expect(html).toContain('<div id="root">');
    expect(html).toContain("正在加载自动生成 PPT");
    expect(html).toContain("如果一直停留在这里");
  });
});
