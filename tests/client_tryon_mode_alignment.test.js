import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { beforeEach, describe, expect, it } from 'vitest'
import { JSDOM } from 'jsdom'

const SCRIPT_PATH = resolve(process.cwd(), 'sidebar/modules/handle_tryon_processing.js')

describe('sidebar try-on mode alignment', () => {
  let window

  beforeEach(() => {
    const dom = new JSDOM('<!doctype html><html><body></body></html>', {
      runScripts: 'dangerously',
      url: 'https://example.com',
    })

    window = dom.window
    window.state = { selectedItems: [] }
    window.elements = {}
    window.console = console
    window.t = key => key

    global.window = window
    global.document = window.document
    global.state = window.state
    global.elements = window.elements
    global.t = window.t

    window.eval(readFileSync(SCRIPT_PATH, 'utf8'))
  })

  it('uses copy_outfit for a single selected item', () => {
    const mode = window.resolveTryOnModeForSelection([
      { category: 'top', imageType: 'unknown' },
    ])

    expect(mode).toBe('copy_outfit')
  })

  it('uses style_items for multi-item selections', () => {
    const mode = window.resolveTryOnModeForSelection([
      { category: 'top', imageType: 'unknown' },
      { category: 'bottom', imageType: 'unknown' },
    ])

    expect(mode).toBe('style_items')
  })
})
