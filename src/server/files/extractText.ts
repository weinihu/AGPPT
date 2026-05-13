import mammoth from "mammoth";
import path from "node:path";

export type UploadTextKind = "text" | "markdown" | "docx" | "pdf";

export type UploadTextInput = {
  originalname: string;
  mimetype?: string;
  buffer: Buffer;
};

export type UploadTextResult = {
  text: string;
  kind: UploadTextKind;
  fileName: string;
};

export async function extractTextFromUpload(file: UploadTextInput): Promise<UploadTextResult> {
  const ext = path.extname(file.originalname).toLowerCase();
  const mime = (file.mimetype ?? "").toLowerCase();

  if (isMarkdown(ext, mime)) {
    return buildResult(file, "markdown", file.buffer.toString("utf8"));
  }

  if (isPlainText(ext, mime)) {
    return buildResult(file, "text", file.buffer.toString("utf8"));
  }

  if (isDocx(ext, mime)) {
    const result = await mammoth.extractRawText({ buffer: file.buffer });
    return buildResult(file, "docx", result.value);
  }

  if (isPdf(ext, mime)) {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: file.buffer });
    try {
      const result = await parser.getText();
      return buildResult(file, "pdf", result.text);
    } finally {
      await parser.destroy();
    }
  }

  throw new Error("暂不支持该文件格式。请上传 Word .docx、PDF、Markdown、TXT 或其他纯文本文件。");
}

function buildResult(file: UploadTextInput, kind: UploadTextKind, text: string): UploadTextResult {
  const cleanText = text.replace(/\r/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim();
  if (!cleanText) {
    throw new Error("未能从上传文件中读取到有效文本。");
  }
  return {
    text: cleanText,
    kind,
    fileName: file.originalname
  };
}

function isMarkdown(ext: string, mime: string): boolean {
  return ext === ".md" || ext === ".markdown" || mime.includes("markdown");
}

function isPlainText(ext: string, mime: string): boolean {
  return [".txt", ".text", ".csv", ".log"].includes(ext) || mime.startsWith("text/");
}

function isDocx(ext: string, mime: string): boolean {
  return ext === ".docx" || mime.includes("wordprocessingml.document");
}

function isPdf(ext: string, mime: string): boolean {
  return ext === ".pdf" || mime === "application/pdf";
}
