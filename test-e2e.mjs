// Quick E2E test — verify the workflow produces a valid PPTX
const text = `# AGCPPT 产品方案

用户上传 Word、PDF、Markdown 或 TXT 后，系统需要先解析资料，再按主题和信息密度拆解长文，提炼主题、受众、核心论点和关键结论。

最终 PPT 不能被烘焙成整页图片。每页必须拆成可编辑图层，包括标题、正文、形状、图表、图片素材、图注、页脚和讲者备注。`;

async function main() {
  console.log("=== E2E Workflow Test ===");

  // Step 1: Health check
  const health = await fetch("http://127.0.0.1:3001/api/health");
  console.log("Health:", await health.json());

  // Step 2: Start workflow (offline mode, no images, 3 slides)
  console.log("\nStarting workflow (3 slides, offline)...");
  const startTime = Date.now();
  const response = await fetch("http://127.0.0.1:3001/api/workflows/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      options: { slideCount: 3, style: "product", refineWithOpenAI: false, generateImages: false }
    })
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    console.error("FAILED:", response.status, err);
    process.exit(1);
  }

  const { run } = await response.json();
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\nWorkflow completed in ${elapsed}s`);
  console.log("  Status:", run.status);
  console.log("  Stages:", run.stages.length);
  console.log("  Completed stages:", run.stages.filter(s => s.status === "completed").length);
  console.log("  Failed stages:", run.stages.filter(s => s.status === "failed").length);
  console.log("  Skipped stages:", run.stages.filter(s => s.status === "skipped").length);

  if (run.errors.length > 0) {
    console.log("  Errors:", run.errors.map(e => e.message).join("; "));
  }

  const deck = run.artifacts?.deckSpec;
  if (!deck) {
    console.error("\n✗ NO DECK PRODUCED");
    process.exit(1);
  }

  console.log("\n=== Deck Output ===");
  console.log("  Title:", deck.title);
  console.log("  Style:", deck.style);
  console.log("  Slides:", deck.slides.length);
  for (const slide of deck.slides) {
    console.log(`    [${slide.id}] ${slide.title} — ${slide.layers.length} layers`);
  }

  // Step 3: Export PPTX
  console.log("\nExporting PPTX...");
  const exportResp = await fetch(`http://127.0.0.1:3001/api/workflows/${run.id}/export`);
  if (!exportResp.ok) {
    const err = await exportResp.json().catch(() => ({}));
    console.error("EXPORT FAILED:", exportResp.status, err);
    process.exit(1);
  }

  const pptxBuffer = await exportResp.arrayBuffer();
  console.log(`  PPTX size: ${(pptxBuffer.byteLength / 1024).toFixed(1)} KB`);

  if (pptxBuffer.byteLength < 1000) {
    console.error("\n✗ PPTX too small, likely invalid");
    process.exit(1);
  }

  console.log("\n✓ E2E TEST PASSED — workflow produced valid PPTX");
}

main().catch(err => {
  console.error("FATAL:", err);
  process.exit(1);
});
