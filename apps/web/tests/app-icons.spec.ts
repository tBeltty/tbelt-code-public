/** Committed install icon dimensions and the generator's tile corners and safe-zone scale. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  APP_ICON_VARIANTS, ICON_OUTPUT_DIRECTORY, MASKABLE_ARTWORK_SCALE, TILE_SOURCE,
  maskableDocument, pngSize, roundedDocument, tileDocument,
} from '../scripts/render-app-icons.ts'

const TILE_RECT = '<rect x="100" y="100" width="824" height="824"'

describe('web install icons', () => {
  it('ships every declared variant at its declared edge', async () => {
    for (const variant of APP_ICON_VARIANTS) {
      expect(pngSize(await readFile(join(ICON_OUTPUT_DIRECTORY, variant.file))))
        .toEqual([variant.size, variant.size])
    }
  })

  it('crops the desktop margin and scales only the maskable artwork', async () => {
    const source = await readFile(TILE_SOURCE)
    const tile = tileDocument(source)
    const maskable = maskableDocument(source)
    for (const document of [tile, maskable]) {
      expect(document).toContain('viewBox="100 100 824 824"')
      expect(document).toContain(`${TILE_RECT} rx="0" fill="rgb(9, 13, 22)"/>`)
      expect(document).toContain(`href="data:image/png;base64,${source.toString('base64')}"`)
    }
    expect(tile).not.toContain('transform=')
    expect(maskable).toContain(`<g clip-path="url(#artwork-window)" transform="translate(512 512) scale(${MASKABLE_ARTWORK_SCALE}) translate(-512 -512)">`)
  })

  it('rounds the full tile with the desktop corner geometry and unscaled artwork', async () => {
    const source = await readFile(TILE_SOURCE)
    const rounded = roundedDocument(source)
    expect(rounded).toContain('viewBox="100 100 824 824"')
    expect(rounded).toContain(`${TILE_RECT} rx="185" fill="rgb(9, 13, 22)"/>`)
    expect(rounded).not.toContain('transform=')
    expect(rounded).toContain(`href="data:image/png;base64,${source.toString('base64')}"`)
  })

  it('draws only the logo from the source, so its rounded corners never show in a square icon', async () => {
    const source = await readFile(TILE_SOURCE)
    for (const document of [tileDocument(source), roundedDocument(source), maskableDocument(source)]) {
      expect(document).toContain('<clipPath id="artwork-window"><rect x="200" y="200" width="624" height="624"/></clipPath>')
      expect(document).toContain('<g clip-path="url(#artwork-window)"')
    }
  })

  it('rejects non-PNG bytes and incomplete image headers', () => {
    expect(() => pngSize(Buffer.from('<svg/>'))).toThrow(/PNG IHDR/)
    expect(() => pngSize(Buffer.alloc(33))).toThrow(/PNG IHDR/)
  })

  it('fails loudly on a source that is not the tile it composes', async () => {
    expect(() => tileDocument(Buffer.from('<svg></svg>'))).toThrow(/PNG IHDR/)
    const resized = Buffer.from(await readFile(TILE_SOURCE))
    resized.writeUInt32BE(512, 16)
    expect(() => maskableDocument(resized)).toThrow(/512x1024, expected 1024x1024/)
  })
})
