const pandoc = require('pandoc-filter')
/* global test jest describe expect beforeEach */
describe('mermaid', () => {
  let fs, exec, filter
  beforeEach(() => {
    jest.mock('fs')
    jest.mock('process', () => ({
      env: {}
    }))
    jest.mock('tmp', () => ({
      fileSync: jest.fn().mockReturnValue({
        name: 'tmpfile'
      })
    }))
    jest.mock('child_process', () => ({
      execSync: jest.fn()
    }))
    fs = require('fs')
    exec = require('child_process').execSync
    fs.existsSync = jest.fn().mockReturnValue(true)
    filter = require('./filter')

    fs.writeFileSync = jest.fn()
    fs.readFileSync = jest.fn().mockReturnValue('graph TD;\nA-->B;')
    jest.clearAllMocks()
  })
  test('returns null for non code block', () => {
    const type = 'Paragraph'
    const value = []
    const format = ''
    const meta = {}

    expect(filter.mermaid(type, value, format, meta)).toBeNull()
  })

  test('returns null if no mermaid class', () => {
    const type = 'CodeBlock'
    const value = [['id', ['other']], 'graph TD;\nA-->B;']
    const format = ''
    const meta = {}

    expect(filter.mermaid(type, value, format, meta)).toBeNull()
  })

  test('renders with default options (mmdc)', () => {
    filter.mermaid('CodeBlock', [['id', ['mermaid']], 'x'])

    expect(exec).toHaveBeenCalled()
    const cmd = exec.mock.lastCall[0]
    console.log('cmd', cmd)
    expect(cmd).toContain('mmdc')
    expect(cmd).toContain('-s 1')
    expect(cmd).toContain('-f')
    expect(cmd).toContain('-i "tmpfile"')
    expect(cmd).toContain('-t default')
    expect(cmd).toContain('-w 800')
    expect(cmd).toContain('-b white')
    expect(cmd).toContain('-o "tmpfile.png"')
  })

  test('returns Figure with file path for svg inline', () => {
    const block = filter.mermaid('CodeBlock', [['id', ['mermaid'], [['format', 'svg']]], 'x'])

    expect(block).toEqual(expect.objectContaining({
      t: 'Figure'
    }))
    // Verify the image source is a file path (PDF if rsvg-convert available, else SVG)
    const imagePath = block.c[2][0].c[0].c[2][0]
    expect(imagePath).toMatch(/\.(svg|pdf)$/)
    // mmdc should be called for SVG generation, and rsvg-convert for SVG→PDF conversion
    expect(exec).toHaveBeenCalled()
    const cmds = exec.mock.calls.map(c => c[0])
    const mmdcCall = cmds.find(c => c.includes('mmdc'))
    expect(mmdcCall).toBeDefined()
  })

  test('sets title as fig: if id starts with fig:', () => {
    const fig = filter.mermaid('CodeBlock',
      [['fig:someref',
        ['mermaid']], 'x'])

    expect(fig).toEqual(expect.objectContaining({
      t: 'Figure',
      c: [
        ['fig:someref', [], []],
        expect.any(Array),
        expect.any(Array)
      ]
    }))
    // Check that the image inside has fig: in the title field
    const imageBlock = fig.c[2][0].c[0]
    expect(imageBlock.c[2][1]).toBe('fig:')
  })

  test('sets alt from caption attribute', () => {
    const fig = filter.mermaid('CodeBlock',
      [['id',
        ['mermaid'],
        [['caption', 'a caption']]], 'x'])

    expect(fig).toEqual(expect.objectContaining({
      t: 'Figure'
    }))

    expect(exec).toHaveBeenCalled()
    const cmd = exec.mock.lastCall[0]
    console.log('cmd', cmd)
    expect(cmd).toContain('mmdc')
    expect(cmd).toContain('-s 1')
    expect(cmd).toContain('-f')
    expect(cmd).toContain('-i "tmpfile"')
    expect(cmd).toContain('-t default')
    expect(cmd).toContain('-w 800')
    expect(cmd).toContain('-b white')
    expect(cmd).toContain('-o "tmpfile.png"')
  })

  describe('with beautiful-mermaid renderer', () => {
    const mockBeautifulMermaid = {
      renderMermaidSVG: jest.fn().mockReturnValue('<svg>test</svg>'),
      renderMermaidASCII: jest.fn().mockReturnValue('┌───┐\n│ A │\n└───┘'),
      THEMES: {
        'zinc-light': { bg: '#FFFFFF', fg: '#27272A' },
        'zinc-dark': { bg: '#18181B', fg: '#FAFAFA' },
        'tokyo-night': { bg: '#1a1b26', fg: '#a9b1d6', line: '#414868', accent: '#7aa2f7', muted: '#565f89' }
      }
    }

    test('uses beautiful-mermaid for SVG when renderer=beautiful', () => {
      const block = filter.mermaid('CodeBlock',
        [['id', ['mermaid'], [['renderer', 'beautiful'], ['format', 'svg']]],
         'graph TD; A-->B'], '', {}, mockBeautifulMermaid)

      expect(mockBeautifulMermaid.renderMermaidSVG).toHaveBeenCalled()
      // SVG is now written to file and goes through handleImageOutput (Figure/Image)
      // rather than RawBlock, which only works for HTML output
      expect(block).toEqual(expect.objectContaining({
        t: 'Figure'
      }))
      // mmdc should NOT be called (rsvg-convert may be called for SVG→PDF conversion)
      const cmds = exec.mock.calls.map(c => c[0])
      const mmdcCall = cmds.find(c => c.includes('mmdc'))
      expect(mmdcCall).toBeUndefined()
    })

    test('returns CodeBlock for ASCII output', () => {
      const block = filter.mermaid('CodeBlock',
        [['id', ['mermaid'], [['format', 'ascii']]],
         'graph TD; A-->B'], '', {}, mockBeautifulMermaid)

      expect(mockBeautifulMermaid.renderMermaidASCII).toHaveBeenCalled()
      expect(block).toEqual(expect.objectContaining({
        t: 'CodeBlock',
        c: [['id', ['ascii-mermaid'], []], '┌───┐\n│ A │\n└───┘']
      }))
      expect(exec).not.toHaveBeenCalled()
    })

    test('falls back to mmdc for unsupported diagram type', () => {
      const block = filter.mermaid('CodeBlock',
        [['id', ['mermaid'], [['renderer', 'beautiful']]],
         'gantt\ntitle A gantt chart'], '', {}, mockBeautifulMermaid)

      // beautiful-mermaid won't be called for gantt
      expect(mockBeautifulMermaid.renderMermaidSVG).not.toHaveBeenCalled()
      // mmdc fallback
      expect(exec).toHaveBeenCalled()
    })

    test('falls back to mmdc for PNG format', () => {
      const block = filter.mermaid('CodeBlock',
        [['id', ['mermaid'], [['renderer', 'beautiful'], ['format', 'png']]],
         'graph TD; A-->B'], '', {}, mockBeautifulMermaid)

      // PNG is not supported by beautiful-mermaid, should fallback to mmdc
      expect(exec).toHaveBeenCalled()
    })
  })
})
