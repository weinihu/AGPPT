import {
  ImageLayerPrompt,
  LayoutStylePreviewAsset,
  LayoutStylePreviewAssetSchema,
  LayoutStylePreviewPrompt
} from "../../shared/workflowSchema";
import { defaultImageProvider, ImageProvider } from "../services/openaiImage";
import { generateImageAssets, GenerateImageAssetsOptions } from "./generateImageAssets";

export type GenerateLayoutStylePreviewsOptions = Omit<GenerateImageAssetsOptions, "onAssetProgress"> & {
  onAssetProgress?: (asset: LayoutStylePreviewAsset, index: number) => void;
};

export async function generateLayoutStylePreviews(
  prompts: LayoutStylePreviewPrompt[],
  provider: ImageProvider = defaultImageProvider,
  options: GenerateLayoutStylePreviewsOptions = {}
): Promise<LayoutStylePreviewAsset[]> {
  const imagePrompts: ImageLayerPrompt[] = prompts.map((prompt) => ({
    id: prompt.id,
    slideId: prompt.candidateId,
    layerId: "layout-overview",
    prompt: prompt.prompt,
    negativePrompt: prompt.negativePrompt,
    style: prompt.layoutSignature,
    aspectRatio: prompt.aspectRatio,
    alt: `${prompt.candidateId} style overview`,
    usage: "layout-style-overview-preview"
  }));

  const { onAssetProgress, ...imageOptions } = options;
  const assets = await generateImageAssets(imagePrompts, provider, {
    ...imageOptions,
    onAssetProgress: onAssetProgress
      ? (asset, index) => {
          onAssetProgress(
            LayoutStylePreviewAssetSchema.parse({
              id: `layout_preview_${asset.slideId}`,
              candidateId: asset.slideId,
              status: asset.status,
              url: asset.url,
              mimeType: asset.mimeType,
              error: asset.error
            }),
            index
          );
        }
      : undefined
  });
  return assets.map((asset) =>
    LayoutStylePreviewAssetSchema.parse({
      id: `layout_preview_${asset.slideId}`,
      candidateId: asset.slideId,
      status: asset.status,
      url: asset.url,
      mimeType: asset.mimeType,
      error: asset.error
    })
  );
}

export function createLocalLayoutStylePreviewAssets(prompts: LayoutStylePreviewPrompt[]): LayoutStylePreviewAsset[] {
  return prompts.map((prompt, index) =>
    LayoutStylePreviewAssetSchema.parse({
      id: `layout_preview_${prompt.candidateId}`,
      candidateId: prompt.candidateId,
      status: "generated",
      url: createLocalOverviewSvgDataUrl(prompt, index),
      mimeType: "image/svg+xml"
    })
  );
}

function createLocalOverviewSvgDataUrl(prompt: LayoutStylePreviewPrompt, index: number): string {
  const palettes = [
    ["#101828", "#14b8a6", "#a7f3d0", "#f8fafc"],
    ["#2f1b53", "#7c3aed", "#f0abfc", "#fff7ed"],
    ["#172554", "#2563eb", "#f59e0b", "#eef2ff"],
    ["#1f2937", "#ef4444", "#f97316", "#fff1f2"],
    ["#064e3b", "#10b981", "#c4b5fd", "#f0fdf4"],
    ["#27272a", "#eab308", "#38bdf8", "#fafaf9"]
  ];
  const palette = palettes[index % palettes.length];
  const title = escapeXml(readableCandidateName(prompt.candidateId));
  const signature = escapeXml(prompt.layoutSignature.replace(/[-_]/g, " "));
  const layoutVariant = index % 6;
  const body = renderPreviewBody(layoutVariant, palette);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${palette[3]}"/>
      <stop offset="1" stop-color="#ffffff"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="24" stdDeviation="30" flood-color="#0f172a" flood-opacity="0.14"/>
    </filter>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)"/>
  <rect x="78" y="72" width="1764" height="936" rx="42" fill="#ffffff" opacity="0.82" filter="url(#shadow)"/>
  <text x="138" y="150" font-family="Inter, Arial, sans-serif" font-size="42" font-weight="800" fill="${palette[0]}">${title}</text>
  <text x="138" y="204" font-family="Inter, Arial, sans-serif" font-size="24" fill="#667085">整套风格预览 · ${signature}</text>
  <rect x="138" y="248" width="520" height="300" rx="28" fill="${palette[0]}"/>
  <rect x="180" y="310" width="270" height="24" rx="12" fill="${palette[1]}"/>
  <rect x="180" y="362" width="360" height="18" rx="9" fill="#ffffff" opacity="0.72"/>
  <rect x="180" y="406" width="300" height="18" rx="9" fill="#ffffff" opacity="0.5"/>
  <circle cx="558" cy="440" r="54" fill="${palette[2]}" opacity="0.92"/>
  ${body}
  <g transform="translate(138 680)">
    ${[0, 1, 2, 3, 4, 5].map((item) => renderThumbnail(item, palette)).join("")}
  </g>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function renderPreviewBody(variant: number, palette: string[]): string {
  if (variant === 0) {
    return `<rect x="742" y="248" width="470" height="300" rx="28" fill="#f8fafc" stroke="#d0d5dd"/>
      <rect x="790" y="308" width="372" height="34" rx="17" fill="${palette[1]}"/>
      <rect x="790" y="384" width="300" height="18" rx="9" fill="#98a2b3"/>
      <rect x="790" y="430" width="350" height="18" rx="9" fill="#d0d5dd"/>
      <rect x="1284" y="248" width="420" height="300" rx="28" fill="${palette[2]}" opacity="0.42"/>
      <circle cx="1398" cy="392" r="58" fill="${palette[1]}"/>
      <rect x="1492" y="332" width="142" height="22" rx="11" fill="${palette[0]}"/>
      <rect x="1492" y="386" width="178" height="16" rx="8" fill="#667085"/>`;
  }
  if (variant === 1) {
    return `<rect x="742" y="248" width="962" height="300" rx="28" fill="#f9fafb" stroke="#d0d5dd"/>
      <path d="M824 438 C980 270, 1140 560, 1324 360 S1590 368, 1652 292" fill="none" stroke="${palette[1]}" stroke-width="18" stroke-linecap="round"/>
      <circle cx="824" cy="438" r="24" fill="${palette[0]}"/>
      <circle cx="1140" cy="424" r="24" fill="${palette[0]}"/>
      <circle cx="1448" cy="374" r="24" fill="${palette[0]}"/>
      <rect x="834" y="500" width="740" height="16" rx="8" fill="#d0d5dd"/>`;
  }
  if (variant === 2) {
    return `<rect x="742" y="248" width="962" height="300" rx="28" fill="#ffffff" stroke="#d0d5dd"/>
      ${[0, 1, 2].map((item) => `<rect x="${804 + item * 292}" y="306" width="236" height="180" rx="26" fill="${item === 1 ? palette[1] : "#f2f4f7"}"/>
        <rect x="${832 + item * 292}" y="386" width="150" height="18" rx="9" fill="${item === 1 ? "#ffffff" : palette[0]}"/>`).join("")}`;
  }
  return `<rect x="742" y="248" width="962" height="300" rx="28" fill="#ffffff" stroke="#d0d5dd"/>
    <rect x="806" y="304" width="360" height="180" rx="28" fill="${palette[2]}" opacity="0.52"/>
    <rect x="1238" y="304" width="380" height="34" rx="17" fill="${palette[1]}"/>
    <rect x="1238" y="376" width="308" height="18" rx="9" fill="#98a2b3"/>
    <rect x="1238" y="426" width="348" height="18" rx="9" fill="#d0d5dd"/>`;
}

function renderThumbnail(index: number, palette: string[]): string {
  const x = index * 278;
  return `<g transform="translate(${x} 0)">
    <rect width="240" height="150" rx="18" fill="#ffffff" stroke="#d0d5dd"/>
    <rect x="22" y="24" width="${120 + (index % 3) * 24}" height="14" rx="7" fill="${index % 2 === 0 ? palette[1] : palette[0]}"/>
    <rect x="22" y="58" width="166" height="10" rx="5" fill="#d0d5dd"/>
    <rect x="22" y="86" width="${120 + (index % 4) * 16}" height="10" rx="5" fill="#eaecf0"/>
    <rect x="${150 - (index % 2) * 26}" y="92" width="58" height="34" rx="10" fill="${palette[2]}" opacity="0.86"/>
  </g>`;
}

function readableCandidateName(candidateId: string): string {
  return candidateId
    .replace(/^layout_/, "")
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(" ");
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (char) => {
    switch (char) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case '"':
        return "&quot;";
      default:
        return "&apos;";
    }
  });
}
