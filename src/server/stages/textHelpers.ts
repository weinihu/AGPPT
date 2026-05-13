export function normalizeText(text: string): string {
  return text.replace(/\r/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function splitParagraphs(text: string): string[] {
  const paragraphs = normalizeText(text)
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);
  return paragraphs.length ? paragraphs : [normalizeText(text)];
}

export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[。！？!?；;])\s+|(?<=\.)\s+|\n+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function cleanHeading(line: string): string {
  return line.replace(/^#+\s*/, "").replace(/^[\d一二三四五六七八九十]+[.、)]\s*/, "").trim();
}

export function truncateText(text: string, maxLength: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > maxLength ? `${clean.slice(0, Math.max(0, maxLength - 1))}…` : clean;
}

export function uniqueItems(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}
