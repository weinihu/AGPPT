import JSZip from "jszip";
import PDFDocument from "pdfkit";
import { describe, expect, it } from "vitest";
import { extractTextFromUpload } from "../src/server/files/extractText";

describe("uploaded file text extraction", () => {
  it("extracts markdown and plain text files as UTF-8 text", async () => {
    const result = await extractTextFromUpload({
      originalname: "brief.md",
      mimetype: "text/markdown",
      buffer: Buffer.from("# 标题\n\n这是 Markdown 内容。", "utf8")
    });

    expect(result.text).toContain("Markdown 内容");
    expect(result.kind).toBe("markdown");
  });

  it("extracts raw text from docx files", async () => {
    const docx = await createDocxBuffer("Word 文档里的 PPT 生成需求");
    const result = await extractTextFromUpload({
      originalname: "input.docx",
      mimetype: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: docx
    });

    expect(result.text).toContain("Word 文档里的 PPT 生成需求");
    expect(result.kind).toBe("docx");
  });

  it("extracts embedded docx images as source images for PPT reuse", async () => {
    const docx = await createDocxWithImageBuffer("带图文档：请在 PPT 中解释这张图");
    const result = await extractTextFromUpload({
      originalname: "with-image.docx",
      mimetype: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: docx
    });

    expect(result.text).toContain("带图文档");
    expect(result.images).toHaveLength(1);
    expect(result.images?.[0]).toMatchObject({
      id: "source_image_1",
      mimeType: "image/png",
      source: "docx"
    });
    expect(result.images?.[0].dataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it("extracts text from pdf files", async () => {
    const pdf = await createPdfBuffer("PDF 文档里的 PPT 生成需求");
    const result = await extractTextFromUpload({
      originalname: "input.pdf",
      mimetype: "application/pdf",
      buffer: pdf
    });

    expect(result.text).toContain("PDF");
    expect(result.text).toContain("PPT");
    expect(result.kind).toBe("pdf");
  }, 30_000);

  it("rejects unsupported upload formats", async () => {
    await expect(
      extractTextFromUpload({
        originalname: "archive.zip",
        mimetype: "application/zip",
        buffer: Buffer.from("zip")
      })
    ).rejects.toThrow("暂不支持");
  });
});

async function createDocxBuffer(text: string): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.folder("_rels")?.file(".rels", `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.folder("word")?.file("document.xml", `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>${escapeXml(text)}</w:t></w:r></w:p>
  </w:body>
</w:document>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

async function createDocxWithImageBuffer(text: string): Promise<Buffer> {
  const zip = new JSZip();
  const image = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAAXNSR0IArs4c6QAAAAlwSFlzAAAOvgAADr4B6kKxwAAAABNJREFUKFNj/M+ADzDhlWUYqdIAQSwBE8U+X40AAAAASUVORK5CYII=",
    "base64"
  );
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.folder("_rels")?.file(".rels", `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.folder("word")?.folder("_rels")?.file("document.xml.rels", `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdImage1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
</Relationships>`);
  zip.folder("word")?.folder("media")?.file("image1.png", image);
  zip.folder("word")?.file("document.xml", `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    <w:p><w:r><w:t>${escapeXml(text)}</w:t></w:r></w:p>
    <w:p><w:r><w:drawing><wp:inline>
      <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
        <pic:pic><pic:blipFill><a:blip r:embed="rIdImage1"/></pic:blipFill><pic:spPr/></pic:pic>
      </a:graphicData></a:graphic>
    </wp:inline></w:drawing></w:r></w:p>
  </w:body>
</w:document>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

function createPdfBuffer(text: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.text(text);
    doc.end();
  });
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
