# mermaid-filter — 项目上下文

Pandoc JSON filter，将 Markdown 中的 mermaid 代码块渲染为图片。核心文件 `lib/filter.js`，入口 `index.js`。

## 项目结构

```
index.js                          # 入口：CJS + ESM 动态 import 桥接
lib/filter.js                     # 核心逻辑：mermaid() 函数、mmdc/beautiful 渲染路径
lib/beautiful-mermaid-utils.js    # beautiful-mermaid 工具：图表检测、主题映射、CSS 变量解析
lib/mermaid.test.js               # 核心逻辑单元测试
lib/beautiful-mermaid-utils.test.js # 工具函数单元测试
lib/utils.test.js                 # getOptions 单元测试
README.md                         # 用户文档
```

## 双渲染器架构

### mmdc（默认渲染器）

- 调用 `@mermaid-js/mermaid-cli`（依赖 Puppeteer/Chromium）
- 支持所有 mermaid 图表类型
- 输出格式：png、svg、pdf
- 通过 `externalTool('mmdc')` 惰性加载路径，找不到返回 null 而非 `process.exit(1)`

### beautiful-mermaid（可选渲染器）

- 纯 JS 渲染，无需浏览器
- ESM-only 模块，通过 `import('beautiful-mermaid')` 在 CJS `index.js` 中动态加载
- 支持图表类型：flowchart、stateDiagram、sequenceDiagram、classDiagram、erDiagram、xychart-beta
- 输出格式：svg、ascii（不能输出 png/pdf）
- 作为 `optionalDependencies` 安装，失败不阻断整体安装
- 不支持的图表类型/输出格式自动 fallback 到 mmdc

### 渲染决策流程

```
mermaid 代码块
  ├── format=ascii? → 强制 renderer=beautiful → ASCII CodeBlock 输出
  ├── renderer=beautiful && beautifulMermaid 可用?
  │     ├── 图表类型支持? → beautiful-mermaid SVG 渲染
  │     └── 不支持? → fallback 到 mmdc
  └── renderer=mmdc (默认) → mmdc 渲染
```

## 关键技术决策

### 1. ESM/CJS 桥接（index.js）

beautiful-mermaid 是 ESM-only，mermaid-filter 是 CJS。解决方案：

```js
const beautifulMermaidReady = import('beautiful-mermaid')
  .then(mod => { global.__beautifulMermaid = mod })
  .catch(() => { global.__beautifulMermaid = null })

beautifulMermaidReady.then(() => {
  pandoc.toJSONFilter(function (ele, format, meta) {
    return utils.mermaid(ele.t, ele.c, format, meta, global.__beautifulMermaid)
  })
})
```

- `import()` 在 CJS 中可用（Node 14+）
- pandoc 从 stdin 读取 JSON 有天然异步间隔，import 在 filter 回调前完成
- 加载失败时 graceful 降级到 mmdc

### 2. mmdc 惰性加载（lib/filter.js）

原始实现在模块加载时调用 `externalTool('mmdc')` 找不到则 `process.exit(1)`。改为：

```js
let _mmdcCmd = undefined
function getMmdcCmd (env) {
  if (_mmdcCmd !== undefined) return _mmdcCmd
  _mmdcCmd = externalTool('mmdc', env || process.env, () => null)
  return _mmdcCmd
}
```

找不到时返回 null，由 `mermaid()` 函数决定如何处理（输出错误信息 + 返回 null），允许 beautiful-mermaid 在无 mmdc 时独立工作。

### 3. SVG → PDF 转换管线

SVG 格式在 LaTeX/PDF 输出中的处理经历了三次迭代：

| 方案 | 问题 |
|------|------|
| `pandoc.RawBlock('html', svg)` | 只在 HTML 输出中有效，LaTeX 完全忽略 |
| `data:image/svg+xml;base64` URI | LaTeX 不支持 data URI |
| 写 SVG 文件 + rsvg-convert 转 PDF → `\includegraphics` | 正确方案 |

最终流程：
1. beautiful-mermaid 生成 SVG
2. `resolveCssVars()` 解析 CSS 变量为实际 hex 颜色
3. 写 SVG 到工作目录（`{filename}.svg`）
4. `rsvg-convert -f pdf` 转换为 PDF（`{filename}.pdf`）
5. 返回 PDF 文件路径，pandoc 使用 `\includegraphics` 引用

rsvg-convert 不可用时 fallback 到 SVG 文件路径（需 `svg` LaTeX 包）。

### 4. CSS 变量解析（resolveCssVars）

**问题**：rsvg-convert 不支持 `var()`、`color-mix()`、`@import` 等 CSS 特性，导致 beautiful-mermaid SVG 转换后节点填充和描边默认为黑色（"小黑块"）。

**解决方案**（`lib/beautiful-mermaid-utils.js`）：

```js
function resolveCssVars (svg, themeOpts, font)
```

1. 根据主题选项预计算所有 CSS 变量的实际 hex 颜色值
2. 移除 `@import` 远程字体引用（rsvg-convert 无法获取远程资源）
3. 将 `<style>` 块替换为简化的 `font-family` 规则（使用 `font` 参数，默认 `Inter, system-ui, sans-serif`）
4. 将所有 `var(--xxx)` 引用替换为计算后的 hex 颜色值

支持的 CSS 变量映射：
- `--bg`、`--fg`、`--line`、`--accent`、`--muted` → 来自主题选项
- `--_text`、`--_node-fill`、`--_node-stroke`、`--_arrow`、`--_line` 等 → 根据 `color-mix` 逻辑预计算

### 5. 主题映射

mmdc 主题名映射到 beautiful-mermaid 主题：

| mmdc 主题 | beautiful-mermaid 主题 |
|-----------|----------------------|
| `default` | `zinc-light` |
| `dark` | `zinc-dark` |
| `forest` | `nord` |
| `neutral` | `zinc-light` |

也可直接使用 beautiful-mermaid 主题名（如 `tokyo-night`、`dracula`、`github-dark`）。

### 6. 图表类型检测

通过首行正则匹配判断是否被 beautiful-mermaid 支持：

```js
const BEAUTIFUL_MERMAID_HEADERS = [
  /^(?:graph|flowchart)\s+/i,
  /^stateDiagram(-v2)?\s*$/i,
  /^sequenceDiagram\b/i,
  /^classDiagram\b/i,
  /^erDiagram\b/i,
  /^xychart(-beta)?\b/i
]
```

## 测试

```bash
npm test           # 单元测试（jest），65 个测试
./test.sh          # E2E 测试
```

## 常见问题排查

- **PDF 中图表为小黑块**：rsvg-convert 不支持 CSS 变量，确认 `resolveCssVars()` 被调用
- **PDF 中字体与 SVG 不同**：`system-ui` 在 rsvg-convert（Pango）和浏览器中解析不同；通过 `MERMAID_FILTER_FONT` 指定具体字体名
- **PDF 中无图表**：检查 `PATH` 是否指向本地修改版的 mermaid-filter（`node_modules/.bin` 优先）
- **beautiful-mermaid 不生效**：确认 `MERMAID_FILTER_RENDERER=beautiful` 已设置，且 `beautiful-mermaid` 包已安装
- **PNG 格式不使用 beautiful-mermaid 样式**：beautiful-mermaid 只能输出 SVG，PNG 会 fallback 到 mmdc（这是设计行为），推荐使用 `format=svg`
