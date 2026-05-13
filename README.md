# AutomaticGeneratePPT

上传或粘贴长文本，生成可编辑的分层 PPTX。

当前 MVP 已实现：

- 长文本输入和 Word `.docx` / PDF `.pdf` / Markdown / TXT 上传。
- 自动生成整套 PPT 大纲、每页内容和每页图层。
- 每个图层都有 `layerPrompt`，图片素材层额外有 `prompt` / `negativePrompt` / `alt`。
- 禁止整页图片式 PPT，导出的 PPTX 保留文本层、形状层和图片素材占位层。
- 前端按页面顺序预览堆叠图层，并展示当前页图层清单。
- 一键导出 `.pptx`。
- 有 `OPENAI_API_KEY` 时走 OpenAI 结构化生成；没有 Key 时走离线演示生成。

## 启动

```powershell
npm.cmd install
npm.cmd run build
npm.cmd start
```

打开：

```text
http://127.0.0.1:3001
```

## OpenAI 配置

复制 `.env.example` 为 `.env`，填入你的 API Key。不要把真实 Key 提交到代码仓库。

```text
OPENAI_API_KEY=你的 key
OPENAI_BASE_URL=https://www.inroi.shop
OPENAI_TEXT_MODEL=gpt-5.4
```

如果 OpenAI 调用失败，默认会回落到离线演示生成。需要严格失败时设置：

```text
OPENAI_ALLOW_FALLBACK=false
```

## 后续扩展点

- `src/server/openai/deckGenerator.ts`：GPT 结构化生成。
- `src/server/planner/offlinePlanner.ts`：离线演示生成和图层模板。
- `src/server/pptx/exportDeck.ts`：PPTX 分层导出。
- 下一阶段建议增加图片素材生成服务，把 image layer 的 `prompt` 交给图像模型生成局部素材，再写回 `assetUrl`。

## 关于图像模型和分层

图像模型可以一次请求生成多张候选图，但返回的是多张独立位图，不是 PSD / Figma 那种内含可编辑图层的文件。

本项目采用应用层分层：

- 每一页 slide 都有自己的 `layerGroups`，只整理该页图层。
- 每个图层都有 `layerPrompt`，图片素材层另有 `prompt`。
- 图像模型只生成局部素材图，PPTX 导出时按 `order` 堆叠到页面里。
- 标题、正文、形状、页脚仍由 PPT 原生对象生成，方便用户编辑。
