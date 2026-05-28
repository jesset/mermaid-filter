/* global test describe it expect */
const path = require('path')
const utils = require('./filter')

const mmdcBinPath = path.resolve(__dirname, '..', 'node_modules', '.bin', 'mmdc')

describe('external tool lookup', () => {
  function findTool (name, env, onNotFound) {
    return utils.externalTool(name, env, function () {
      if (onNotFound) onNotFound()
      else throw new Error(`expected to find utility ${name}`)
    })
  }
  it('should find mmdc tool', () => {
    findTool('mmdc')
  })
  it('should throw for non existent tool', () => {
    expect(() => findTool('someName', {}, () => {
      throw new Error('expected to fail')
    })).toThrow()
  })
  it('should find imgur tool', () => {
    findTool('imgur')
  })
  describe('env overrides', () => {
    it('should allow tool override from env', () => {
      const p = findTool('mmdc', { MERMAID_FILTER_CMD_MMDC: mmdcBinPath })
      expect(p).toEqual(`"${mmdcBinPath}"`)
    })
    it('should only override where env key matches', () => {
      const p = findTool('imgur', {
        MERMAID_FILTER_CMD_MMDC: mmdcBinPath
      })
      expect(p).not.toEqual(`"${mmdcBinPath}"`)
    })
  })
})

describe('getOptions', () => {
  test('sets default options', () => {
    const options = utils.getOptions()

    expect(options).toEqual(expect.objectContaining({
      width: 800,
      format: 'png',
      renderer: 'mmdc',
      font: ''
    }))
  })

  describe('env overrides', () => {
    it.each([
      ['width', 600],
      ['format', 'svg'],
      ['loc', 'imgur'],
      ['theme', 'forest'],
      ['background', 'transparent'],
      ['caption', 'caption'],
      ['filename', 'filename'],
      ['scale', 2],
      ['imageClass', 'imageClass'],
      ['renderer', 'beautiful'],
      ['font', 'Helvetica Neue, sans-serif']
    ])('overrides options for %s from env', (key, value) => {
      const options = utils.getOptions([], { [`MERMAID_FILTER_${key.toUpperCase()}`]: value })
      expect(options[key]).toBe(value)
    })
  })

  describe('attribute overrides', () => {
    it.each([
      ['width', 600],
      ['format', 'svg'],
      ['loc', 'imgur'],
      ['theme', 'forest'],
      ['background', 'transparent'],
      ['caption', 'caption'],
      ['filename', 'filename'],
      ['scale', 2],
      ['imageClass', 'imageClass'],
      ['renderer', 'beautiful'],
      ['font', 'Helvetica Neue, sans-serif']
    ])('overrides options for %s from attributes', (key, value) => {
      const options = utils.getOptions([[key, value]])
      expect(options[key]).toBe(value)
    })
  })
})
