import { describe, expect, it } from "vitest";
import { parseBingResults, parseDuckDuckGoResults } from "../src/server/services/researchProvider";

describe("research provider parsing", () => {
  it("parses Bing search results as a fallback citation source", () => {
    const citations = parseBingResults(
      `
      <li class="b_algo">
        <h2><a href="https://example.com/editable-ai-ppt">Editable AI PPT workflow</a></h2>
        <p>AI presentation tools should preserve editable PPTX layers.</p>
      </li>
      `,
      "editable AI PPT workflow"
    );

    expect(citations).toEqual([
      expect.objectContaining({
        id: "citation_1",
        title: "Editable AI PPT workflow",
        url: "https://example.com/editable-ai-ppt",
        source: "Bing"
      })
    ]);
  });

  it("parses DuckDuckGo result links when the lightweight page returns normal results", () => {
    const citations = parseDuckDuckGoResults(
      '<a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fpptx">Composable PPTX</a>',
      "composable PPTX"
    );

    expect(citations[0]).toMatchObject({
      title: "Composable PPTX",
      url: "https://example.com/pptx",
      source: "DuckDuckGo"
    });
  });
});
