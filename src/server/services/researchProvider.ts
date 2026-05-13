import { ResearchPack, ResearchPackSchema } from "../../shared/workflowSchema";

export type ResearchProvider = (query: string) => Promise<ResearchPack>;

export const defaultResearchProvider: ResearchProvider = async (query) => {
  try {
    const url = `https://duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const response = await fetch(url, {
      headers: {
        "User-Agent": "AGCPPT/0.1 research bot"
      },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) {
      throw new Error(`搜索请求返回 ${response.status}`);
    }
    const html = await response.text();
    const citations = Array.from(html.matchAll(/class="result__a" href="([^"]+)">([^<]+)<\/a>/g))
      .slice(0, 5)
      .map((match, index) => ({
        id: `citation_${index + 1}`,
        title: decodeHtml(match[2]),
        url: normalizeDuckDuckGoUrl(match[1]),
        source: "DuckDuckGo",
        summary: `与“${query}”相关的公开搜索结果，可用于补充行业背景或竞品上下文。`,
        usablePoint: "作为外部参考，进入引用池，生成内容时需避免写成未经验证的事实。"
      }))
      .filter((item) => item.url.startsWith("http"));

    if (!citations.length) {
      throw new Error("没有解析到可用搜索结果");
    }

    return ResearchPackSchema.parse({
      status: "completed",
      query,
      citations,
      notes: ["联网搜索完成，引用内容需在页面中保留来源。"]
    });
  } catch (error) {
    return ResearchPackSchema.parse({
      status: "failed",
      query,
      citations: [],
      notes: [],
      error: error instanceof Error ? error.message : "联网研究失败"
    });
  }
};

function normalizeDuckDuckGoUrl(value: string): string {
  const clean = decodeHtml(value);
  try {
    const parsed = new URL(clean, "https://duckduckgo.com");
    const uddg = parsed.searchParams.get("uddg");
    return uddg ? decodeURIComponent(uddg) : parsed.href;
  } catch {
    return clean;
  }
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
