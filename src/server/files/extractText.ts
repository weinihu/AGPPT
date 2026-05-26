import mammoth from "mammoth";
import path from "node:path";
import sharp from "sharp";
import type { SourceDocumentImage } from "../../shared/workflowSchema";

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
  images?: SourceDocumentImage[];
};

const MAX_SOURCE_IMAGES = 4;
const MAX_SOURCE_IMAGE_BYTES = 1_500_000;
const TRANSPARENT_IMAGE_SRC = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";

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
    const images: SourceDocumentImage[] = [];
    const result = await mammoth.extractRawText({ buffer: file.buffer });
    await mammoth
      .convertToHtml(
        { buffer: file.buffer },
        {
          convertImage: mammoth.images.imgElement(async (image) => {
            if (images.length >= MAX_SOURCE_IMAGES) return { src: TRANSPARENT_IMAGE_SRC };
            const buffer = await image.readAsBuffer();
            if (buffer.byteLength > MAX_SOURCE_IMAGE_BYTES) return { src: TRANSPARENT_IMAGE_SRC };
            const mimeType = image.contentType || "image/png";
            images.push({
              id: `source_image_${images.length + 1}`,
              source: "docx",
              mimeType,
              dataUrl: `data:${mimeType};base64,${buffer.toString("base64")}`,
              alt: "Embedded image from uploaded Word document",
              byteLength: buffer.byteLength
            });
            return { src: TRANSPARENT_IMAGE_SRC };
          })
        }
      )
      .catch(() => undefined);
    return buildResult(file, "docx", result.value, images);
  }

  if (isPdf(ext, mime)) {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: file.buffer });
    try {
      const result = await parser.getText();
      const images = await extractPdfImages(parser);
      return buildResult(file, "pdf", result.text, images);
    } finally {
      await parser.destroy();
    }
  }

  throw new Error("暂不支持该文件格式。请上传 Word .docx、PDF、Markdown、TXT 或其他纯文本文件。");
}

async function extractPdfImages(parser: { getImage: (options?: Record<string, unknown>) => Promise<unknown> }): Promise<SourceDocumentImage[]> {
  const result = await parser
    .getImage({
      imageThreshold: 120,
      imageDataUrl: true,
      imageBuffer: true
    })
    .catch(() => undefined);
  if (!result || typeof result !== "object" || !("pages" in result) || !Array.isArray(result.pages)) return [];
  const images: SourceDocumentImage[] = [];
  for (const page of result.pages) {
    const pageImages = typeof page === "object" && page && "images" in page && Array.isArray(page.images) ? page.images : [];
    for (const image of pageImages) {
      if (images.length >= MAX_SOURCE_IMAGES) return images;
      if (!image || typeof image !== "object") continue;
      const dataUrl = "dataUrl" in image && typeof image.dataUrl === "string" ? image.dataUrl : "";
      const data = "data" in image && Buffer.isBuffer(image.data) ? image.data : undefined;
      const byteLength = data?.byteLength ?? estimateDataUrlBytes(dataUrl);
      if (!dataUrl.startsWith("data:image/") || byteLength > MAX_SOURCE_IMAGE_BYTES) continue;
      if (!(await isReusablePdfSourceImage({ dataUrl, data, byteLength }))) continue;
      const mimeType = dataUrl.slice(5, dataUrl.indexOf(";")) || "image/png";
      images.push({
        id: `source_image_${images.length + 1}`,
        source: "pdf",
        mimeType,
        dataUrl,
        alt: `Embedded image from uploaded PDF${typeof page.pageNumber === "number" ? ` page ${page.pageNumber}` : ""}`,
        page: typeof page.pageNumber === "number" ? page.pageNumber : undefined,
        byteLength
      });
    }
  }
  return images;
}

export async function isReusablePdfSourceImage(input: { dataUrl?: string; data?: Buffer; byteLength?: number }): Promise<boolean> {
  const byteLength = input.byteLength ?? input.data?.byteLength ?? estimateDataUrlBytes(input.dataUrl ?? "");
  if (byteLength < 10_000) return false;

  const buffer = input.data ?? decodeDataUrl(input.dataUrl ?? "");
  if (!buffer) return false;

  try {
    const metadata = await sharp(buffer).metadata();
    const width = metadata.width ?? 0;
    const height = metadata.height ?? 0;
    if (width < 480 || height < 260) return false;
    if (width * height < 220_000) return false;
    const aspectRatio = width / Math.max(1, height);
    if (aspectRatio > 2.8 && height < 360) return false;
    return true;
  } catch {
    return false;
  }
}

function estimateDataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.split(",", 2)[1] ?? "";
  return Math.floor((base64.length * 3) / 4);
}

function decodeDataUrl(dataUrl: string): Buffer | undefined {
  const base64 = dataUrl.split(",", 2)[1];
  return base64 ? Buffer.from(base64, "base64") : undefined;
}


function buildResult(file: UploadTextInput, kind: UploadTextKind, text: string, images: SourceDocumentImage[] = []): UploadTextResult {
  const cleanText = text.replace(/\r/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim();
  if (!cleanText) {
    throw new Error("未能从上传文件中读取到有效文本。");
  }
  return {
    text: cleanText,
    kind,
    fileName: file.originalname,
    images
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
