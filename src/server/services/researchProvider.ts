import { ResearchCitationSchema, ResearchPack, ResearchPackSchema } from "../../shared/workflowSchema";

export type ResearchProvider = (query: string) => Promise<ResearchPack>;

export const defaultResearchProvider: ResearchProvider = async (query) => {
  const errors: string[] = [];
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
    const citations = parseDuckDuckGoResults(html, query);
    if (!citations.length) {
      throw new Error("没有解析到与主题相关的可用搜索结果");
    }

    return ResearchPackSchema.parse({
      status: "completed",
      query,
      citations,
      notes: ["联网搜索完成，引用内容需要在页面中保留来源。"]
    });
  } catch (error) {
    errors.push(error instanceof Error ? `DuckDuckGo: ${error.message}` : "DuckDuckGo: 联网研究失败");
  }

  try {
    const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}`;
    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 AGCPPT research bot"
      },
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) {
      throw new Error(`搜索请求返回 ${response.status}`);
    }
    const citations = parseBingResults(await response.text(), query);
    if (!citations.length) {
      throw new Error("没有解析到与主题相关的可用搜索结果");
    }
    return ResearchPackSchema.parse({
      status: "completed",
      query,
      citations,
      notes: ["DuckDuckGo 未返回可用结果，已使用 Bing 搜索兜底。"]
    });
  } catch (error) {
    errors.push(error instanceof Error ? `Bing: ${error.message}` : "Bing: 联网研究失败");
    return ResearchPackSchema.parse({
      status: "failed",
      query,
      citations: [],
      notes: [],
      error: errors.join("；") || "联网研究失败"
    });
  }
};

export function parseDuckDuckGoResults(html: string, query: string): ResearchPack["citations"] {
  return Array.from(html.matchAll(/<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g))
    .slice(0, 10)
    .map((match, index) =>
      citation({
        index,
        title: stripTags(decodeHtml(match[2])),
        url: normalizeDuckDuckGoUrl(match[1]),
        source: "DuckDuckGo",
        query
      })
    )
    .filter((item): item is ResearchPack["citations"][number] => Boolean(item))
    .slice(0, 5);
}

export function parseBingResults(html: string, query: string): ResearchPack["citations"] {
  return Array.from(html.matchAll(/<li[^>]+class="[^"]*b_algo[^"]*"[^>]*>([\s\S]*?)<\/li>/g))
    .slice(0, 10)
    .map((match, index) => {
      const link = /<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<\/h2>/i.exec(match[1]);
      if (!link) return undefined;
      const summary = /<p[^>]*>([\s\S]*?)<\/p>/i.exec(match[1])?.[1];
      return citation({
        index,
        title: stripTags(decodeHtml(link[2])),
        url: decodeHtml(link[1]),
        source: "Bing",
        query,
        summary: summary ? stripTags(decodeHtml(summary)) : undefined
      });
    })
    .filter((item): item is ResearchPack["citations"][number] => Boolean(item))
    .slice(0, 5);
}

function citation(input: {
  index: number;
  title: string;
  url: string;
  source: string;
  query: string;
  summary?: string;
}): ResearchPack["citations"][number] | undefined {
  if (!input.url.startsWith("http") || !input.title.trim()) return undefined;
  if (!isRelevantSearchResult(input.query, input.title, input.summary, input.url)) return undefined;

  const fallbackSummary = `与“${input.query}”相关的公开搜索结果，可用于补充行业背景、竞品上下文或方法参考。`;
  const summary = input.summary?.trim() || fallbackSummary;
  return ResearchCitationSchema.parse({
    id: `citation_${input.index + 1}`,
    title: input.title.trim(),
    url: input.url,
    source: input.source,
    summary,
    usablePoint: `可引用观点：${summary}`
  });
}

const lowValueResultPatterns = [
  /\bgmail\b/i,
  /\bmail\.google\.com\b/i,
  /\bdonate\b/i,
  /\blogin\b/i,
  /\bsign\s*in\b/i,
  /\binbox\b/i,
  /\baccount\b/i
];

const searchStopWords = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "about",
  "how",
  "what",
  "why",
  "guide",
  "page",
  "home"
]);

function isRelevantSearchResult(query: string, title: string, summary = "", url = ""): boolean {
  const combined = `${title} ${summary} ${url}`;
  if (lowValueResultPatterns.some((pattern) => pattern.test(combined))) return false;

  const queryTokens = tokenizeSearchText(query);
  if (!queryTokens.length) return true;

  const resultTokens = tokenizeSearchText(combined);
  if (!resultTokens.length) return false;

  const resultTokenSet = new Set(resultTokens);
  const overlap = queryTokens.filter((token) => {
    if (resultTokenSet.has(token)) return true;
    return resultTokens.some((candidate) => candidate.includes(token) || token.includes(candidate));
  });

  return overlap.length >= Math.min(2, queryTokens.length);
}

function tokenizeSearchText(value: string): string[] {
  const tokens: string[] = [];
  const asciiWords = value.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  for (const word of asciiWords) {
    if (!searchStopWords.has(word)) tokens.push(word);
  }

  const cjkChunks = value.match(/[\u4e00-\u9fa5]{2,}/g) ?? [];
  for (const chunk of cjkChunks) {
    tokens.push(chunk);
    for (let index = 0; index < chunk.length - 1; index += 1) {
      tokens.push(chunk.slice(index, index + 2));
    }
  }

  return Array.from(new Set(tokens));
}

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

function stripTags(value: string): string {
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
