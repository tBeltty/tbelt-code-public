/**
 * Render the install icons of the Web application from the application tile.
 *
 * This script rasterizes the tBelt tile (`apps/desktop/resources/icon.png`)
 * into the committed PNGs under `public/`. The source is a flat bitmap: a dark
 * rounded tile with a transparent margin and the logo in its center. Every
 * install icon repaints that tile as a vector rectangle and draws only the
 * logo from the bitmap, so an icon has the corners its launcher needs. The
 * generic 192px and 512px icons have transparent rounded corners matching the
 * desktop tile. Safari prefers the linked Apple touch icon, which stays square
 * for system masking. The maskable variant scales the logo inside the
 * platform's safe zone while the tile color reaches the edges, so no platform
 * mask meets a seam.
 *
 * The committed PNGs are the output; rerun
 * `pnpm --filter @deepseek-ai/dsh-web-frontend run render:app-icons` after the
 * tile artwork changes.
 * @module render-app-icons
 */

import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertNever } from '@deepseek-ai/dsh-util-values'

/** Bitmap source owned by the desktop application. */
export const TILE_SOURCE = fileURLToPath(new URL('../../desktop/resources/icon.png', import.meta.url))

/** Directory the generated PNGs are committed to. */
export const ICON_OUTPUT_DIRECTORY = fileURLToPath(new URL('../public/', import.meta.url))

/** Square edge of the source bitmap in pixels, which are the units of every length below. */
const SOURCE_EDGE = 1024

/** Tile edge; every render density is expressed against it. */
export const TILE_EDGE = 824

/** Transparent margin on each side of the tile in the source bitmap. */
export const TILE_INSET = (SOURCE_EDGE - TILE_EDGE) / 2

/** Corner radius of the tile, matching the corners drawn in the source bitmap. */
const TILE_CORNER_RADIUS = 185

/** Tile color of the source bitmap, as 8-bit red, green and blue. */
const TILE_FILL = [9, 13, 22] as const

/** Largest per-channel difference from {@link TILE_FILL} that is not a visible seam. */
const TILE_FILL_TOLERANCE = 2

/** Centered square of the source bitmap that holds the logo with its glow; plain tile color surrounds it. */
const ARTWORK_WINDOW = { offset: 200, edge: 624 } as const

/** Tile center in source units, the fixed point of the maskable scale. */
const TILE_CENTER = SOURCE_EDGE / 2

/** Density at which one source unit renders as one pixel. */
const SOURCE_DENSITY = 72

/** Samples per output pixel along each axis before reduction. */
const RENDER_SCALE = 4

/**
 * Fraction of a maskable icon the artwork keeps: the platform may crop the
 * border outside it. The logo with its glow reaches 0.416 of the tile edge from
 * the center, so 0.96 is the largest scale a circular mask still shows whole;
 * `pwa-manifest.e2e.ts` checks the committed artwork against that circle.
 */
export const MASKABLE_ARTWORK_SCALE = 0.82

/** Radius a platform mask is guaranteed to show, as a fraction of the icon edge. */
export const MASKABLE_SAFE_RADIUS_RATIO = 0.4

/** First bytes of every PNG file: the signature and the header of its first chunk. */
const PNG_IHDR = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82])

/** One committed install icon: the manifest or link member it serves and its edge in pixels. */
export interface AppIconVariant {
  /** File name inside `public/`. */
  readonly file: string
  /** Square edge in pixels. */
  readonly size: number
  /** Target rendering; `tile` is an opaque square for system masking. */
  readonly kind: 'rounded' | 'tile' | 'maskable'
}

/**
 * Install icons the Web application ships. Chrome requires the 192px and 512px
 * raster pair to offer installation. Platforms that apply their own masks
 * receive a separate opaque maskable icon; Safari prefers the linked Apple touch icon.
 */
export const APP_ICON_VARIANTS: readonly AppIconVariant[] = [
  { file: 'icon-192.png', size: 192, kind: 'rounded' },
  { file: 'icon-512.png', size: 512, kind: 'rounded' },
  { file: 'icon-maskable-512.png', size: 512, kind: 'maskable' },
  { file: 'apple-touch-icon.png', size: 180, kind: 'tile' },
]

/**
 * Read the dimensions of a PNG with its mandatory first IHDR chunk.
 * @param png - encoded image bytes.
 * @returns width and height in pixels.
 * @throws when the PNG signature or IHDR chunk is missing.
 */
export function pngSize(png: Buffer): readonly [number, number] {
  if (png.length < 33 || !png.subarray(0, PNG_IHDR.length).equals(PNG_IHDR)) throw new Error('Expected a PNG IHDR chunk')
  return [png.readUInt32BE(16), png.readUInt32BE(20)]
}

/** Compose one icon document: the tile as a rectangle with `cornerRadius`, and the logo scaled about its center. */
function iconDocument(source: Buffer, cornerRadius: number, artworkScale: number): string {
  const [width, height] = pngSize(source)
  if (width !== SOURCE_EDGE || height !== SOURCE_EDGE) {
    throw new Error(`app icons: the tile source is ${String(width)}x${String(height)}, expected ${String(SOURCE_EDGE)}x${String(SOURCE_EDGE)}`)
  }
  const tile = `x="${String(TILE_INSET)}" y="${String(TILE_INSET)}" width="${String(TILE_EDGE)}" height="${String(TILE_EDGE)}"`
  const window = `x="${String(ARTWORK_WINDOW.offset)}" y="${String(ARTWORK_WINDOW.offset)}"`
    + ` width="${String(ARTWORK_WINDOW.edge)}" height="${String(ARTWORK_WINDOW.edge)}"`
  const transform = artworkScale === 1 ? ''
    : ` transform="translate(${String(TILE_CENTER)} ${String(TILE_CENTER)}) scale(${String(artworkScale)})`
      + ` translate(${String(-TILE_CENTER)} ${String(-TILE_CENTER)})"`
  return `<svg width="${String(TILE_EDGE)}" height="${String(TILE_EDGE)}"`
    + ` viewBox="${String(TILE_INSET)} ${String(TILE_INSET)} ${String(TILE_EDGE)} ${String(TILE_EDGE)}" xmlns="http://www.w3.org/2000/svg">`
    + `<defs><clipPath id="artwork-window"><rect ${window}/></clipPath></defs>`
    + `<rect ${tile} rx="${String(cornerRadius)}" fill="rgb(${TILE_FILL.join(', ')})"/>`
    + `<g clip-path="url(#artwork-window)"${transform}>`
    + `<image width="${String(SOURCE_EDGE)}" height="${String(SOURCE_EDGE)}" href="data:image/png;base64,${source.toString('base64')}"/>`
    + '</g></svg>'
}

/**
 * Compose the opaque square tile for launchers that apply their own mask.
 * @param source - complete `icon.png` file.
 * @returns an SVG document whose square canvas is the tile without rounded corners.
 */
export function tileDocument(source: Buffer): string {
  return iconDocument(source, 0, 1)
}

/**
 * Compose the generic install tile for launchers that display it without a mask.
 * @param source - complete `icon.png` file.
 * @returns an SVG document with transparent rounded corners and unscaled artwork.
 */
export function roundedDocument(source: Buffer): string {
  return iconDocument(source, TILE_CORNER_RADIUS, 1)
}

/**
 * Compose a maskable icon. The tile color reaches the icon's border; only the
 * logo scales into the safe zone a platform mask may crop.
 * @param source - complete `icon.png` file.
 * @returns an SVG document whose artwork survives a circular mask whole.
 */
export function maskableDocument(source: Buffer): string {
  return iconDocument(source, 0, MASKABLE_ARTWORK_SCALE)
}

/** Reject a source whose tile color is not {@link TILE_FILL}: its logo would sit in a visible square. */
async function assertTileFill(source: Buffer): Promise<void> {
  const { default: sharp } = await import('sharp')
  const { offset } = ARTWORK_WINDOW
  const corner = await sharp(source).extract({ left: offset, top: offset, width: 1, height: 1 }).removeAlpha().raw().toBuffer()
  if (TILE_FILL.some((channel, index) => Math.abs(channel - corner.readUInt8(index)) > TILE_FILL_TOLERANCE)) {
    throw new Error(`app icons: the tile color is rgb(${[...corner].join(', ')}), expected rgb(${TILE_FILL.join(', ')})`)
  }
}

/**
 * Rasterize one composed document at a square edge.
 * @param document - output of {@link tileDocument}, {@link roundedDocument} or {@link maskableDocument}.
 * @param size - square edge in pixels.
 * @returns the PNG bytes.
 */
async function renderPng(document: string, size: number): Promise<Buffer> {
  const { default: sharp } = await import('sharp')
  const renderSize = Math.max(TILE_EDGE, size * RENDER_SCALE)
  // A separate raster keeps the logo at full resolution and prevents SVG resize
  // optimizations from bypassing the downsampling step.
  const raster = await sharp(Buffer.from(document), { density: SOURCE_DENSITY * renderSize / TILE_EDGE })
    .png()
    .toBuffer()
  return sharp(raster)
    .resize(size, size, { kernel: 'lanczos3' })
    .png()
    .toBuffer()
}

function documentForVariant(source: Buffer, kind: AppIconVariant['kind']): string {
  switch (kind) {
    case 'rounded': return roundedDocument(source)
    case 'tile': return tileDocument(source)
    case 'maskable': return maskableDocument(source)
    default: return assertNever(kind)
  }
}

/**
 * Render every install icon from the tile source.
 * @param source - complete `icon.png` file.
 * @returns one PNG per {@link APP_ICON_VARIANTS} entry, in declaration order.
 * @throws when the source has another size or tile color.
 */
export async function renderAppIcons(source: Buffer): Promise<readonly { variant: AppIconVariant; png: Buffer }[]> {
  await assertTileFill(source)
  return Promise.all(APP_ICON_VARIANTS.map(async variant => ({
    variant,
    png: await renderPng(
      documentForVariant(source, variant.kind),
      variant.size,
    ),
  })))
}

async function main(): Promise<void> {
  const icons = await renderAppIcons(await readFile(TILE_SOURCE))
  await Promise.all(icons.map(async ({ variant, png }) => {
    await writeFile(resolve(ICON_OUTPUT_DIRECTORY, variant.file), png)
  }))
  console.info(`app icons: wrote ${icons.map(icon => icon.variant.file).join(', ')} to ${ICON_OUTPUT_DIRECTORY}`)
}

if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) await main()
