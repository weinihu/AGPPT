import { describe, expect, it } from "vitest";
import { parseBingResults, parseDuckDuckGoResults } from "../src/server/services/researchProvider";

describe("research citation quality filter", () => {
  it("rejects irrelevant search results instead of treating them as usable references", () => {
    const html = `
      <li class="b_algo"><h2><a href="https://mail.google.com/mail/inbox">Gmail</a></h2><p>We would like to show you a description here.</p></li>
      <li class="b_algo"><h2><a href="https://example.org/donate">Donate Now</a></h2><p>Make a donation to an unrelated organization.</p></li>
      <li class="b_algo"><h2><a href="https://example.com/editable-pptx-workflow">Editable PPTX workflow for AI presentation automation</a></h2><p>How document parsing, slide planning and editable presentation export work together.</p></li>
    `;

    const citations = parseBingResults(html, "editable PPTX workflow AI presentation automation");

    expect(citations).toHaveLength(1);
    expect(citations[0].title).toContain("Editable PPTX workflow");
    expect(citations[0].usablePoint).toContain("可引用观点");
  });

  it("keeps only DuckDuckGo results related to the query domain", () => {
    const html = `
      <a class="result__a" href="https://duckduckgo.com/l/?uddg=https%3A%2F%2Fmail.google.com">Gmail</a>
      <a class="result__a" href="https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fpptx-layer-export">Layered PPTX export and editable slide composition</a>
    `;

    const citations = parseDuckDuckGoResults(html, "layered PPTX editable slide composition");

    expect(citations).toHaveLength(1);
    expect(citations[0].title).toContain("Layered PPTX");
  });
});
