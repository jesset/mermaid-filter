const BEAUTIFUL_MERMAID_HEADERS = [
  /^(?:graph|flowchart)\s+/i,
  /^stateDiagram(-v2)?\s*$/i,
  /^sequenceDiagram\b/i,
  /^classDiagram\b/i,
  /^erDiagram\b/i,
  /^xychart(-beta)?\b/i
]

function isBeautifulMermaidSupported (content) {
  const firstLine = content.trim().split(/[\n;]/)[0]?.trim() ?? ''
  return BEAUTIFUL_MERMAID_HEADERS.some(re => re.test(firstLine))
}

const THEME_MAP = {
  'default': 'zinc-light',
  'dark': 'zinc-dark',
  'forest': 'nord',
  'neutral': 'zinc-light'
}

function mapThemeToBeautifulMermaid (theme, background, THEMES) {
  if (THEMES && THEMES[theme]) return { ...THEMES[theme] }
  const mapped = THEME_MAP[theme]
  if (mapped && THEMES && THEMES[mapped]) return { ...THEMES[mapped] }
  return {
    bg: background === 'transparent' ? '#FFFFFF' : (background || '#FFFFFF'),
    fg: '#27272A'
  }
}

function mapToAsciiOptions (options) {
  return {
    useAscii: false,
    paddingX: 5,
    paddingY: 5,
    boxBorderPadding: 1,
    colorMode: 'none'
  }
}

// Mix two hex colors by a ratio (0-1), simulating CSS color-mix(in srgb, ...)
function mixColors (c1, c2, ratio) {
  const parse = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]
  const [r1, g1, b1] = parse(c1)
  const [r2, g2, b2] = parse(c2)
  const mix = (a, b) => Math.round(a * ratio + b * (1 - ratio))
  const r = mix(r1, r2)
  const g = mix(g1, g2)
  const b = mix(b1, b2)
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')
}

// Resolve CSS variables in beautiful-mermaid SVG so rsvg-convert can render it.
// rsvg-convert does not support var(), color-mix(), or @import.
function resolveCssVars (svg, themeOpts, font) {
  const bg = themeOpts.bg || '#FFFFFF'
  const fg = themeOpts.fg || '#27272A'
  const line = themeOpts.line || mixColors(fg, bg, 0.5)
  const accent = themeOpts.accent || mixColors(fg, bg, 0.85)
  const muted = themeOpts.muted || mixColors(fg, bg, 0.6)
  const surface = themeOpts.surface || mixColors(fg, bg, 0.03)
  const border = themeOpts.border || mixColors(fg, bg, 0.2)

  // Computed derived values (matching beautiful-mermaid's CSS logic)
  const computed = {
    '--bg': bg,
    '--fg': fg,
    '--line': line,
    '--accent': accent,
    '--muted': muted,
    '--surface': surface,
    '--border': border,
    '--_text': fg,
    '--_text-sec': muted,
    '--_text-muted': mixColors(fg, bg, 0.4),
    '--_text-faint': mixColors(fg, bg, 0.25),
    '--_line': line,
    '--_arrow': accent,
    '--_node-fill': surface,
    '--_node-stroke': border,
    '--_group-fill': bg,
    '--_group-hdr': mixColors(fg, bg, 0.05),
    '--_inner-stroke': mixColors(fg, bg, 0.12),
    '--_key-badge': mixColors(fg, bg, 0.1)
  }

  let result = svg

  // Remove @import (Google Fonts) — rsvg-convert can't fetch remote resources
  result = result.replace(/@import[^;]+;/g, '')

  // Replace the entire <style> block with a simplified version
  // that only keeps font-family rules (no CSS variables)
  const fontFamily = font || 'Inter, system-ui, sans-serif'
  result = result.replace(/<style[^>]*>[\s\S]*?<\/style>/, (match) => {
    return `<style>\n  text { font-family: ${fontFamily}; }\n</style>`
  })

  // Replace all var(--xxx) references with computed hex values
  // Handle var(--xxx, fallback) pattern too
  result = result.replace(/var\(([^,)]+)(?:,\s*[^)]*)?\)/g, (m, varName) => {
    return computed[varName.trim()] || fg
  })

  return result
}

exports.isBeautifulMermaidSupported = isBeautifulMermaidSupported
exports.mapThemeToBeautifulMermaid = mapThemeToBeautifulMermaid
exports.mapToAsciiOptions = mapToAsciiOptions
exports.resolveCssVars = resolveCssVars
exports.THEME_MAP = THEME_MAP
