/* global test describe expect */
const { isBeautifulMermaidSupported, mapThemeToBeautifulMermaid, resolveCssVars, THEME_MAP } = require('./beautiful-mermaid-utils')

describe('isBeautifulMermaidSupported', () => {
  const supportedHeaders = [
    ['graph TD; A-->B', 'flowchart (graph syntax)'],
    ['flowchart LR; A-->B', 'flowchart (flowchart syntax)'],
    ['stateDiagram-v2', 'state diagram v2'],
    ['stateDiagram', 'state diagram'],
    ['sequenceDiagram', 'sequence diagram'],
    ['classDiagram', 'class diagram'],
    ['erDiagram', 'ER diagram'],
    ['xychart-beta', 'xychart beta'],
    ['xychart', 'xychart'],
  ]

  test.each(supportedHeaders)('supports %s (%s)', (code) => {
    expect(isBeautifulMermaidSupported(code)).toBe(true)
  })

  const unsupportedHeaders = [
    ['gantt\ntitle A gantt', 'gantt chart'],
    ['pie title Pets\n"Dogs" : 50', 'pie chart'],
    ['mindmap', 'mindmap'],
    ['timeline', 'timeline'],
    ['gitGraph', 'git graph'],
    ['journey', 'user journey'],
    ['sankey-beta', 'sankey diagram'],
  ]

  test.each(unsupportedHeaders)('does not support %s (%s)', (code) => {
    expect(isBeautifulMermaidSupported(code)).toBe(false)
  })
})

describe('mapThemeToBeautifulMermaid', () => {
  const mockThemes = {
    'zinc-light': { bg: '#FFFFFF', fg: '#27272A' },
    'zinc-dark': { bg: '#18181B', fg: '#FAFAFA' },
    'nord': { bg: '#2e3440', fg: '#d8dee9' },
    'tokyo-night': { bg: '#1a1b26', fg: '#a9b1d6', line: '#414868' }
  }

  test('maps mmdc default theme to zinc-light', () => {
    const result = mapThemeToBeautifulMermaid('default', 'white', mockThemes)
    expect(result).toEqual({ bg: '#FFFFFF', fg: '#27272A' })
  })

  test('maps mmdc dark theme to zinc-dark', () => {
    const result = mapThemeToBeautifulMermaid('dark', '#18181B', mockThemes)
    expect(result).toEqual({ bg: '#18181B', fg: '#FAFAFA' })
  })

  test('maps mmdc forest theme to nord', () => {
    const result = mapThemeToBeautifulMermaid('forest', 'white', mockThemes)
    expect(result).toEqual({ bg: '#2e3440', fg: '#d8dee9' })
  })

  test('passes through beautiful-mermaid theme name directly', () => {
    const result = mapThemeToBeautifulMermaid('tokyo-night', '#1a1b26', mockThemes)
    expect(result).toEqual({ bg: '#1a1b26', fg: '#a9b1d6', line: '#414868' })
  })

  test('falls back to bg/fg from background option for unknown theme', () => {
    const result = mapThemeToBeautifulMermaid('unknown', '#333333', mockThemes)
    expect(result).toEqual({ bg: '#333333', fg: '#27272A' })
  })

  test('handles transparent background', () => {
    const result = mapThemeToBeautifulMermaid('unknown', 'transparent', mockThemes)
    expect(result).toEqual({ bg: '#FFFFFF', fg: '#27272A' })
  })

  test('works without THEMES object', () => {
    const result = mapThemeToBeautifulMermaid('default', 'white', null)
    expect(result).toEqual({ bg: 'white', fg: '#27272A' })
  })
})

describe('resolveCssVars', () => {
  const makeSvg = (vars) => {
    const varDefs = Object.entries(vars).map(([k, v]) => `  ${k}: ${v};`).join('\n')
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter&display=swap');
  svg {
${varDefs}
  }
</style>
<rect fill="var(--_node-fill)" stroke="var(--_node-stroke)" width="50" height="50"/>
<text fill="var(--_text)">A</text>
<path stroke="var(--_arrow)" d="M0,0 L10,10"/>
<line stroke="var(--_line)" x1="0" y1="0" x2="10" y2="10"/>
<rect fill="var(--bg)" width="10" height="10"/>
</svg>`
  }

  test('removes @import directives', () => {
    const svg = makeSvg({ '--_node-fill': 'var(--surface, color-mix(in srgb, var(--fg) 3%, var(--bg)))' })
    const result = resolveCssVars(svg, { bg: '#FFFFFF', fg: '#27272A' })
    expect(result).not.toContain('@import')
  })

  test('replaces var() references with hex colors', () => {
    const svg = makeSvg({ '--_node-fill': 'var(--surface, color-mix(in srgb, var(--fg) 3%, var(--bg)))' })
    const result = resolveCssVars(svg, { bg: '#FFFFFF', fg: '#27272A' })
    expect(result).not.toContain('var(')
    expect(result).toContain('fill="#')
    expect(result).toContain('stroke="#')
  })

  test('replaces color-mix expressions', () => {
    const svg = makeSvg({ '--_node-fill': 'color-mix(in srgb, var(--fg) 3%, var(--bg))' })
    const result = resolveCssVars(svg, { bg: '#FFFFFF', fg: '#27272A' })
    expect(result).not.toContain('color-mix')
  })

  test('produces valid SVG with no CSS variable references', () => {
    const svg = makeSvg({
      '--_text': 'var(--fg)',
      '--_node-fill': 'var(--surface, color-mix(in srgb, var(--fg) 3%, var(--bg)))',
      '--_node-stroke': 'var(--border, color-mix(in srgb, var(--fg) 20%, var(--bg)))',
    })
    const result = resolveCssVars(svg, { bg: '#FFFFFF', fg: '#27272A' })
    expect(result).not.toContain('var(')
    expect(result).not.toContain('color-mix')
    expect(result).not.toContain('@import')
    expect(result).toContain('<svg')
    expect(result).toContain('</svg>')
  })

  test('respects theme options with custom line/accent/muted', () => {
    const svg = makeSvg({ '--_line': 'var(--line, color-mix(in srgb, var(--fg) 50%, var(--bg)))' })
    const result = resolveCssVars(svg, { bg: '#1a1b26', fg: '#a9b1d6', line: '#414868', accent: '#7aa2f7', muted: '#565f89' })
    expect(result).not.toContain('var(')
    expect(result).toContain('#414868')
  })

  test('simplifies style block to remove CSS variable definitions', () => {
    const svg = makeSvg({ '--_text': 'var(--fg)' })
    const result = resolveCssVars(svg, { bg: '#FFFFFF', fg: '#27272A' })
    expect(result).not.toContain('--_text')
    expect(result).toContain('font-family')
  })

  test('uses default font when none specified', () => {
    const svg = makeSvg({ '--_text': 'var(--fg)' })
    const result = resolveCssVars(svg, { bg: '#FFFFFF', fg: '#27272A' })
    expect(result).toContain('font-family: Inter, system-ui, sans-serif')
  })

  test('uses custom font when provided', () => {
    const svg = makeSvg({ '--_text': 'var(--fg)' })
    const result = resolveCssVars(svg, { bg: '#FFFFFF', fg: '#27272A' }, 'Helvetica Neue, Arial, sans-serif')
    expect(result).toContain('font-family: Helvetica Neue, Arial, sans-serif')
  })
})
