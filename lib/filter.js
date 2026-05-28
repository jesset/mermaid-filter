const path = require('path')
const fs = require('fs')
const pandoc = require('pandoc-filter')
const exec = require('child_process').execSync
const sanfile = require('sanitize-filename')
const prefix = 'diagram'
let counter = 0
const folder = process.cwd()
const tmp = require('tmp')

function firstExisting (paths, error) {
  for (let i = 0; i < paths.length; i++) {
    if (fs.existsSync(paths[i])) return `"${paths[i]}"`
  }
  error()
}

function externalTool (command, env, onError) {
  env = env || {}
  let paths = [
    path.resolve(__dirname, '..', 'node_modules', '.bin', command),
    path.resolve(__dirname, '..', '.bin', command)
  ]
  // Ability to replace path of external tool by environment variable
  // to replace `mmdc` use `MERMAID_FILTER_CMD_MMDC`
  // to replace `imgur` use `MERMAID_FILTER_CMD_IMGUR`
  const envCmdName = 'MERMAID_FILTER_CMD_' + (command || '').toUpperCase().replace(/[^A-Z0-9-]/g, '_')
  const envCmd = env[envCmdName]
  if (envCmd) {
    paths = [envCmd]
    command = 'env: ' + envCmdName // for error message
  }
  const found = firstExisting(paths, () => null)
  if (found) return found
  // Fallback: npm dependency hoisting lifts deps to CWD's node_modules/.bin
  const hoistedPath = path.join(folder, 'node_modules', '.bin', command)
  if (fs.existsSync(hoistedPath)) return `"${hoistedPath}"`
  if (onError) return onError()
  console.error('External tool not found: ' + command)
  process.exit(1)
}

// attributes are passed as an array of arrays
// ex: [['width', 600], ['format', 'svg']]
function getOptions (attrs, env) {
  env = env || process.env
  const options = {
    width: env.MERMAID_FILTER_WIDTH || 800,
    format: env.MERMAID_FILTER_FORMAT || 'png',
    loc: env.MERMAID_FILTER_LOC || 'inline',
    theme: env.MERMAID_FILTER_THEME || 'default',
    background: env.MERMAID_FILTER_BACKGROUND || 'white',
    caption: env.MERMAID_FILTER_CAPTION || '',
    filename: env.MERMAID_FILTER_FILENAME || '',
    scale: env.MERMAID_FILTER_SCALE || 1,
    imageClass: env.MERMAID_FILTER_IMAGECLASS || '',
    renderer: env.MERMAID_FILTER_RENDERER || 'mmdc',
    font: env.MERMAID_FILTER_FONT || '',
  }
  const configFile = env.MERMAID_FILTER_MERMAID_CONFIG || path.join(folder, '.mermaid-config.json')
  options.confFileOpts = ''
  if (fs.existsSync(configFile)) {
    options.confFileOpts += ` -c "${configFile}"`
  }
  const puppeteerConfig = env.MERMAID_FILTER_PUPPETEER_CONFIG || path.join(folder, '.puppeteer.json')
  options.puppeteerOpts = ''
  if (fs.existsSync(puppeteerConfig)) {
    options.puppeteerOpts += ` -p "${puppeteerConfig}"`
  }
  const cssFile = env.MERMAID_FILTER_MERMAID_CSS || path.join(folder, '.mermaid.css')
  if (fs.existsSync(cssFile)) {
    options.confFileOpts += ` -C "${cssFile}"`
  }
  const fromAttribs = attrs || []
  fromAttribs.forEach(item => {
    if (item.length === 1) options[item[0]] = true
    else options[item[0]] = item[1]
  })

  if (options.caption !== '' && options.filename === '') {
    options.filename = sanfile(options.caption, { replacement: '' }).replace(/[#$~%+;()\[\]{}&=_\-\s]/g, '')
  }

  if (options.filename === '') {
    options.filename = `${prefix}-${counter}`
  }
  return options
}

const bmUtils = require('./beautiful-mermaid-utils')

function renderWithBeautiful (content, options, id, beautifulMermaid) {
  // ASCII output path
  if (options.format === 'ascii') {
    if (!bmUtils.isBeautifulMermaidSupported(content)) {
      console.error('mermaid-filter: ASCII output not supported for this diagram type')
      return null
    }
    try {
      const asciiOpts = bmUtils.mapToAsciiOptions(options)
      const ascii = beautifulMermaid.renderMermaidASCII(content, asciiOpts)
      return pandoc.CodeBlock([id || '', ['ascii-mermaid'], []], ascii)
    } catch (err) {
      console.error('mermaid-filter: beautiful-mermaid ASCII render error:', err.message)
      return null
    }
  }

  // SVG output path
  if (!bmUtils.isBeautifulMermaidSupported(content)) return null

  try {
    const bmOpts = bmUtils.mapThemeToBeautifulMermaid(options.theme, options.background, beautifulMermaid.THEMES)
    if (options.background === 'transparent') bmOpts.transparent = true
    let svg = beautifulMermaid.renderMermaidSVG(content, bmOpts)

    // Resolve CSS variables so rsvg-convert can render the SVG correctly
    // (rsvg-convert does not support var(), color-mix(), or @import)
    svg = bmUtils.resolveCssVars(svg, bmOpts, options.font)

    // Always write SVG to file so pandoc can handle it for any output format
    // (RawBlock('html', svg) only works for HTML output, not PDF/LaTeX)
    if (options.format === 'svg') {
      const tmpfileObj = tmp.fileSync()
      const savePath = tmpfileObj.name + '.svg'
      fs.writeFileSync(savePath, svg)
      return handleImageOutput(savePath, options, id)
    }

    // PNG/PDF: beautiful-mermaid cannot produce, fallback to mmdc
    return null
  } catch (err) {
    console.error('mermaid-filter: beautiful-mermaid SVG render error:', err.message)
    return null
  }
}

function handleImageOutput (savePath, options, id) {
  let newPath
  const imageClasses = options.imageClass ? [options.imageClass] : []

  if (options.loc === 'inline') {
    if (options.format === 'svg') {
      // Write SVG to the current working directory, then convert to PDF via rsvg-convert
      // so that pandoc can use \includegraphics for PDF/LaTeX output.
      // Falls back to SVG file path if rsvg-convert is not available.
      const outdir = folder
      const svgPath = path.join(outdir, `${options.filename}.svg`)
      const parent = path.dirname(svgPath)
      if (!fs.existsSync(parent)) {
        fs.mkdirSync(parent, { recursive: true })
      }
      const svgContent = fs.readFileSync(savePath, 'utf8')
      fs.writeFileSync(svgPath, svgContent)
      // Try to convert SVG to PDF for better LaTeX compatibility
      const pdfPath = path.join(outdir, `${options.filename}.pdf`)
      try {
        exec(`rsvg-convert -f pdf -o "${pdfPath}" "${svgPath}"`)
        newPath = pdfPath
      } catch (e) {
        // rsvg-convert not available, use SVG file path
        // (requires svg LaTeX package for PDF output)
        newPath = svgPath
      }
    } else if (options.format === 'pdf') {
      newPath = savePath
    } else {
      const data = fs.readFileSync(savePath)
      newPath = 'data:image/png;base64,' + Buffer.from(data).toString('base64')
    }
  } else if (options.loc === 'imgur') {
    newPath = exec(`${getImgurCmd()} ${savePath}`)
      .toString()
      .trim()
      .replace('http://', 'https://')
  } else {
    const outdir = options.loc
    newPath = path.join(outdir, `${options.filename}.${options.format}`)
    mv(savePath, newPath)
  }

  const fig = id.startsWith('fig:') ? 'fig:' : ''

  return pandoc.Figure(
    [id, imageClasses, []],
    [undefined, [
        pandoc.Plain([pandoc.Str(options.caption)])
    ]],
    [pandoc.Plain(
        [pandoc.Image(
            [id, imageClasses, []],
            [pandoc.Str(options.caption)],
            [newPath, fig]
        )]
    )]
  )
}

function mermaid (type, value, _format, _meta, beautifulMermaid) {
  if (type !== 'CodeBlock') return null
  const attrs = value[0]
  const content = value[1]
  const id = attrs[0]
  const classes = attrs[1]
  if (classes.indexOf('mermaid') < 0) return null

  const options = getOptions(attrs[2])
  counter++

  // format=ascii forces renderer=beautiful (mmdc has no ASCII mode)
  if (options.format === 'ascii') {
    options.renderer = 'beautiful'
  }

  // beautiful-mermaid rendering path
  if (options.renderer === 'beautiful' && beautifulMermaid) {
    const result = renderWithBeautiful(content, options, id, beautifulMermaid)
    if (result !== null) return result
    // null means unsupported diagram type or PNG/PDF requested; fallback to mmdc
    if (options.format === 'ascii') {
      // ASCII has no mmdc fallback
      console.error('mermaid-filter: ASCII output not supported for this diagram type')
      return null
    }
    console.error('mermaid-filter: falling back to mmdc for diagram type or output format not supported by beautiful-mermaid')
  }

  // mmdc rendering path
  const mmdcCmd = getMmdcCmd()
  if (!mmdcCmd) {
    console.error('mermaid-filter: mmdc not found and beautiful-mermaid cannot render this diagram')
    return null
  }

  const tmpfileObj = tmp.fileSync()
  fs.writeFileSync(tmpfileObj.name, content)
  const savePath = tmpfileObj.name + '.' + options.format
  const fullCmd = `${mmdcCmd}  ${options.confFileOpts} ${options.puppeteerOpts} -w ${options.width} -s ${options.scale} -f -i "${tmpfileObj.name}" -t ${options.theme} -b ${options.background} -o "${savePath}"`

  try {
    exec(fullCmd)
  } catch (err) {
    console.error('mermaid-filter: mmdc execution failed:', err.message)
    return null
  }

  return handleImageOutput(savePath, options, id)
}
function mv (from, to) {
  const readStream = fs.createReadStream(from)
  const writeStream = fs.createWriteStream(to)

  const parent = path.dirname(to)
  if (!fs.existsSync(parent)) {
    fs.mkdirSync(parent, { recursive: true })
  }

  readStream.on('close', () => {
    fs.unlinkSync(from)
  })
  readStream.pipe(writeStream)
}

let _mmdcCmd = undefined
let _imgurCmd = undefined

function getMmdcCmd (env) {
  if (_mmdcCmd !== undefined) return _mmdcCmd
  _mmdcCmd = externalTool('mmdc', env || process.env, () => null)
  return _mmdcCmd
}

function getImgurCmd (env) {
  if (_imgurCmd !== undefined) return _imgurCmd
  _imgurCmd = externalTool('imgur', env || process.env, () => null)
  return _imgurCmd
}

exports.externalTool = externalTool
exports.mermaid = mermaid
exports.getOptions = getOptions
exports.getMmdcCmd = getMmdcCmd
exports.getImgurCmd = getImgurCmd
