/** Plugin feature previews are one fixed-canvas English SVG per package, beside its detail document. */
import { globSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { JSDOM } from 'jsdom'
import { expect, it, onTestFinished } from 'vitest'

const root = `${import.meta.dirname}/..`
const svgPaths = globSync('packages/*/*/docs/*.svg', { cwd: root }).sort()
/** Size cap of one preview file, which the standalone bundle and Host routes serve individually. */
const MAX_PREVIEW_BYTES = 1024 * 1024

function expectPreviewCanvas(element: Element, path: string): void {
  expect(element.getAttribute('width'), path).toBe('640')
  expect(element.getAttribute('height'), path).toBe('360')
  expect(element.getAttribute('viewBox'), path).toBe('0 0 640 360')
}

it.each([
  { height: '300', viewBox: '0 0 640 300' },
  { height: '300', viewBox: '0 0 640 360' },
  { height: '360', viewBox: '0 0 640 300' },
])('rejects preview canvas height=$height viewBox=$viewBox', ({ height, viewBox }) => {
  const browser = new JSDOM('')
  onTestFinished(() => { browser.window.close() })
  const parser = new browser.window.DOMParser()
  const document = parser.parseFromString(
    [
      `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="${height}" viewBox="${viewBox}">`,
      `<rect width="640" height="${height}" />`,
      '</svg>',
    ].join(''),
    'image/svg+xml',
  )
  expect(document.querySelector('parsererror')).toBeNull()
  expect(() => { expectPreviewCanvas(document.documentElement, 'invalid preview') }).toThrow()
})

// tBelt Code ships no Chinese locale, so the check covers the English preview of each package and ignores `.zh.svg` files.
it('keeps every English preview a self-contained 640×360 SVG', () => {
  const previews = svgPaths.filter(path => !basename(path, '.svg').endsWith('.zh'))
  // Guard against a narrowed corpus: each preview moved into a bundle's docs directory stays checked.
  expect(previews.length).toBeGreaterThan(0)
  const browser = new JSDOM('')
  onTestFinished(() => { browser.window.close() })
  const parser = new browser.window.DOMParser()
  for (const path of previews) {
    expect(basename(path), path).toBe('preview.svg')
    const svg = readFileSync(join(root, path), 'utf8')
    expect(Buffer.byteLength(svg), path).toBeLessThanOrEqual(MAX_PREVIEW_BYTES)
    const document = parser.parseFromString(svg, 'image/svg+xml')
    expect(document.querySelector('parsererror'), path).toBeNull()
    expect(document.documentElement.namespaceURI, path).toBe('http://www.w3.org/2000/svg')
    expect(document.documentElement.localName, path).toBe('svg')
    expectPreviewCanvas(document.documentElement, path)
    expect(document.querySelector('path, rect, circle, ellipse, line, polyline, polygon'), path).not.toBeNull()
    expect(document.querySelector('script, style, foreignObject, text, animate, animateTransform, animateMotion, set'), path).toBeNull()
    const ids = new Set([...document.querySelectorAll('[id]')].map(element => element.id))
    for (const element of [document.documentElement, ...document.querySelectorAll('*')]) {
      for (const attribute of element.attributes) {
        expect(attribute.name, path).not.toMatch(/^on/iu)
        const references = [...attribute.value.matchAll(/url\(([^)]+)\)/gu)].map(match => (match[1] ?? '').replace(/['"]/gu, '').trim())
        if (attribute.localName === 'href') references.push(attribute.value)
        for (const reference of references) {
          if (element.localName === 'image' && attribute.localName === 'href'
            && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z\d+/]+=*$/u.test(reference)) continue
          expect(reference.startsWith('#') && ids.has(reference.slice(1)), `${path}: ${reference}`).toBe(true)
        }
      }
    }
  }
})
