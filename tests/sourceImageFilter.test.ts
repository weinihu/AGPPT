import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { isReusablePdfSourceImage } from "../src/server/files/extractText";

describe("PDF source image filtering", () => {
  it("rejects logo-like PDF images before they are reused in PPT slides", async () => {
    const logo = await sharp({
      create: {
        width: 658,
        height: 227,
        channels: 4,
        background: "#000000"
      }
    })
      .composite([
        {
          input: Buffer.from(
            `<svg width="658" height="227" xmlns="http://www.w3.org/2000/svg"><rect x="80" y="70" width="160" height="80" fill="#76b900"/><text x="260" y="130" font-family="Arial" font-size="52" font-weight="700" fill="#111">NVIDIA</text></svg>`
          )
        }
      ])
      .png()
      .toBuffer();

    await expect(isReusablePdfSourceImage({ data: logo, byteLength: logo.byteLength })).resolves.toBe(false);
  });

  it("keeps substantial document figures for slide evidence", async () => {
    const figure = await sharp({
      create: {
        width: 1280,
        height: 720,
        channels: 4,
        background: "#ffffff"
      }
    })
      .composite([
        {
          input: Buffer.from(
            `<svg width="1280" height="720" xmlns="http://www.w3.org/2000/svg">
              <rect x="80" y="90" width="1040" height="500" fill="none" stroke="#0f766e" stroke-width="6"/>
              <path d="M160 500 C320 420 460 440 620 320 C780 200 940 250 1080 150" fill="none" stroke="#f59e0b" stroke-width="14"/>
              <g fill="#0f172a">${Array.from({ length: 28 }, (_, index) => `<circle cx="${150 + index * 36}" cy="${580 - (index % 8) * 45}" r="8"/>`).join("")}</g>
            </svg>`
          )
        }
      ])
      .png()
      .toBuffer();

    await expect(isReusablePdfSourceImage({ data: figure, byteLength: figure.byteLength })).resolves.toBe(true);
  });
});
