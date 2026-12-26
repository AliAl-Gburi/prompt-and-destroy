// The pen every picture is drawn with: what of the world a picture shows and
// at what size, the clock its loops run on, numbers written short, and the
// paints. Everything that draws vectors (vector.ts, places.ts, worldlook.ts,
// card.ts) draws with it.
//
// Pure, like engine.ts, which it only reads.

import { WORLD_H, WORLD_W, hexColor, mix, shade } from './engine'

/** Picture units per meter. */
export const S = 40

/**
 * What a picture shows of the world, in meters: from x0 to x1 across, from
 * y0 (a meter under the ground) up to y1. The whole level always shows; a
 * pane taller than the world's 2:1 shows more sky over it, a wider one more
 * land either side. `k` scales the words and bars to stay readable on a
 * narrow picture.
 */
export type View = { x0: number; x1: number; y0: number; y1: number; k: number }
/** The world as it was made: 26 by 13 meters. */
export const BASE_VIEW: View = { x0: 0, x1: WORLD_W, y0: -1, y1: WORLD_H - 1, k: 1 }
/** The tallest and the widest a picture gets, height over width: past them it fills the pane one way only. */
export const MAX_TALL = 2
export const MAX_WIDE = 0.3
/** A picture's words are drawn at least this many pixels to a unit of type. */
export const MIN_TYPE = 0.62

/** How far from the left, in meters, there is only the sling, and how far up a level and its words reach. */
export const LEVEL_LEFT = 10.2
export const LEVEL_TOP = 11.2

/** Whether a picture has more room for a card in the sky over its level (a tall one) than left of the level, over the sling. */
export function hasSky(v: View): boolean {
  return (v.y1 - LEVEL_TOP - v.k) * 1.6 >= LEVEL_LEFT - v.x0
}

// The view being drawn: everything below draws through sx and sy and these.
export let view = BASE_VIEW
export let VIEW_W = WORLD_W * S
export let VIEW_H = WORLD_H * S

/**
 * The wall clock, in ms, when the picture being drawn was made. Loops that
 * run all the time (bugs breathing and blinking, clouds drifting, stars
 * twinkling) begin as far into themselves as this clock is, so every
 * picture, made whenever and shown over whichever, has them at the same
 * point: nothing jumps when a flight goes over a frame. 0 until set.
 */
let clock = 0
/** Whether beginnings are left open, as marks for `timed` to set. */
let open = false

export function useClock(ms: number): void {
  clock = ms
}

/**
 * What `draw` draws with its beginnings left open. A loop's stands as a mark
 * of its period and shift (`~period,shift~`), so the same thing drawn at
 * another time reads the same; that of what happens once, as one of when it
 * does (`~@ms~`). `timed` sets them, for whenever the drawing is shown: each
 * time anew for a picture the surface makes afresh at every redraw, which
 * then goes on from where it was.
 */
export function timeless<T>(draw: () => T): T {
  const was = open
  open = true
  try {
    return draw()
  } finally {
    open = was
  }
}

/** Such a drawing as it is at `ms` on the clock. */
export function timed(markup: string, ms: number): string {
  return markup.replace(/~(?:@(\d+)|([\d.]+),(-?[\d.]+))~/g, (_, once: string | undefined, period: string, shift: string) => (once ? `${(Number(once) - ms) / 1000}s` : begin(ms, Number(period), Number(shift))))
}

/** A SMIL begin for a loop of `period` seconds, `shift` seconds along, `ms` on some clock. */
export function begin(ms: number, period: number, shift: number): string {
  const t = (((ms / 1000 + shift) % period) + period) % period

  return `${-Math.round(t * 1000) / 1000}s`
}

/** Seconds to the tenth: a loop's period, written as it is reckoned with. */
export function tenths(v: number): number {
  return Math.round(v * 10) / 10
}

/** A SMIL begin for a loop of `period` seconds, at the clock's point in it, `shift` seconds along. */
export function loop(period: number, shift = 0): string {
  return open ? `~${Math.round(period * 1000) / 1000},${Math.round(shift * 1000) / 1000}~` : begin(clock, period, shift)
}

/** A SMIL begin for what began `e` seconds ago, `at` seconds after that. */
export function since(e: number, at = 0): string {
  return open ? `~@${Math.round(clock + (at - e) * 1000)}~` : `${Math.round((at - e) * 1000) / 1000}s`
}

/** Draws what follows for this view. */
export function useView(v: View): void {
  if (v.x0 === view.x0 && v.x1 === view.x1 && v.y0 === view.y0 && v.y1 === view.y1 && v.k === view.k) return
  view = v
  VIEW_W = Math.round((v.x1 - v.x0) * S)
  VIEW_H = Math.round((v.y1 - v.y0) * S)
}

export const FONT = 'ui-rounded, ui-sans-serif, system-ui, -apple-system, Segoe UI, Helvetica, Arial, sans-serif'

export const sx = (x: number) => (x - view.x0) * S
export const sy = (y: number) => (view.y1 - y) * S

/** A number short: one decimal at most. */
export function n(v: number): string {
  const r = Math.round(v * 10) / 10

  return Object.is(r, -0) ? '0' : String(r)
}

/** Letters as wide as they are high: of Chinese, Japanese and Korean, and pictures. */
const SQUARE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/u
/** How wide a line is at size 1, near enough: narrow letters, wide ones, capitals and the rest. */
export const span = (s: string) => [...s].reduce((w, c) => w + (/[iljtfr.,:;'’!| “”()]/.test(c) ? 0.33 : /[mwMW@]/.test(c) ? 0.88 : /[A-Z\d]/.test(c) ? 0.68 : SQUARE.test(c) ? 1.04 : 0.57), 0)

export function esc(s: string): string {
  // (No tilde of its own either, as a beginning left open is marked with them; nor a quote of either kind, as a picture is posted with its own changed.)
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;').replace(/~/g, '&#126;')
}

export function hash(i: number): number {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)

  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Places a body's own frame (y up, meters) on screen (y down, pixels). */
export function place(x: number, y: number, a: number): string {
  const deg = (-a * 180) / Math.PI

  return `translate(${n(sx(x))} ${n(sy(y))})${Math.abs(deg) > 0.05 ? ` rotate(${n(deg)})` : ''}`
}

// ---------------------------------------------------------------------------
// Paints: the gradients the pictures are lit with. Each is drawn on the box
// of what it fills, so one wood serves every plank, a diagonal one lighting
// a plank from above and a post from its left; and a picture defines only the
// ones it uses, once, at its end (`withPaints`).

export const stop = (at: number, color: string, alpha = 1) => `<stop offset="${at}" stop-color="${color}"${alpha < 1 ? ` stop-opacity="${alpha}"` : ''}/>`
export const linear = (id: string, stops: string, dir: string) => `<linearGradient id="${id}"${dir}>${stops}</linearGradient>`
export const radial = (id: string, stops: string, at = '') => `<radialGradient id="${id}"${at}>${stops}</radialGradient>`
/** Top to bottom, and top left to bottom right. */
export const DOWN = ' x2="0" y2="1"'
export const SLANT = ' x2="1" y2="1"'

const PAINTS: Record<string, string> = {
  // Blocks, lit from the upper left.
  'pd-wood': linear('pd-wood', stop(0, '#dca46a') + stop(0.5, '#b47c43') + stop(1, '#87582b'), SLANT),
  'pd-stone': linear('pd-stone', stop(0, '#b9bec8') + stop(0.5, '#9298a2') + stop(1, '#6b717c'), SLANT),
  'pd-concrete': linear('pd-concrete', stop(0, '#d6d0c4') + stop(0.5, '#b3ada2') + stop(1, '#8b857a'), SLANT),
  'pd-metal': linear('pd-metal', stop(0, '#c8d5e2') + stop(0.28, '#8ea2b6') + stop(0.5, '#c2d0de') + stop(0.72, '#7b8fa4') + stop(1, '#5a6c80'), SLANT),
  'pd-glass': linear('pd-glass', stop(0, '#e2f8ff', 0.75) + stop(0.45, '#9fdcf5', 0.35) + stop(1, '#4fb0d8', 0.6), SLANT),
  // Ice, a rubber bumper, a powder keg's staves, a cell's can, rope.
  'pd-icy': linear('pd-icy', stop(0, '#f6feff', 0.95) + stop(0.5, '#cdeeff', 0.85) + stop(1, '#9fd3ee', 0.9), SLANT),
  'pd-rubber': linear('pd-rubber', stop(0, '#ff8a7a') + stop(0.5, '#d8453a') + stop(1, '#8e2018'), SLANT),
  'pd-keg': linear('pd-keg', stop(0, '#5a3818') + stop(0.3, '#c08850') + stop(1, '#4a2e14'), ''),
  'pd-cell': linear('pd-cell', stop(0, '#5a6a7c') + stop(0.35, '#3d4a58') + stop(1, '#1b222b'), ''),
  'pd-rope': linear('pd-rope', stop(0, '#e6c88e') + stop(1, '#9a7440'), ''),
  // Rock where the land rises, and the turf on it.
  'pd-rock': linear('pd-rock', stop(0, '#a39a8c') + stop(0.45, '#766d62') + stop(1, '#4a443d'), SLANT),
  // A block's edges catching the light: lit along its top and left, shaded along its foot and right; steel's brighter.
  'pd-bevel': linear('pd-bevel', stop(0, '#ffffff', 0.55) + stop(0.42, '#ffffff', 0.06) + stop(0.58, '#000000', 0.06) + stop(1, '#000000', 0.42), SLANT),
  'pd-sheen': linear('pd-sheen', stop(0, '#ffffff', 0.9) + stop(0.4, '#ffffff', 0.12) + stop(0.6, '#000000', 0.08) + stop(1, '#000000', 0.5), SLANT),
  // A bug's round shell, its eyes, and the shadow under things.
  'pd-shell': radial('pd-shell', stop(0, '#f2c2ff') + stop(0.35, '#c865e0') + stop(0.8, '#9234b0') + stop(1, '#6a1f84'), ' fx="0.36" fy="0.28"'),
  'pd-eye': radial('pd-eye', stop(0, '#ffffff') + stop(0.7, '#f3efff') + stop(1, '#cdc3e6'), ' fx="0.42" fy="0.36"'),
  'pd-shadow': radial('pd-shadow', stop(0, '#000000', 0.5) + stop(0.55, '#000000', 0.22) + stop(1, '#000000', 0)),
  // Fire, from its red tips down to its yellow root; its heart; a thing glowing hot; frost.
  'pd-flame': linear('pd-flame', stop(0, '#ff2a12', 0.55) + stop(0.35, '#ff5420') + stop(0.75, '#ff9a1c') + stop(1, '#ffc93c'), DOWN),
  'pd-core': linear('pd-core', stop(0, '#ffb347') + stop(0.55, '#ffe066') + stop(1, '#fff8d0'), DOWN),
  'pd-heat': radial('pd-heat', stop(0, '#fff3a6', 0.95) + stop(0.35, '#ffb020', 0.85) + stop(0.75, '#ff6a1a', 0.7) + stop(1, '#ff3300', 0.55)),
  'pd-ice': linear('pd-ice', stop(0, '#ffffff', 0.9) + stop(0.5, '#d6f4ff', 0.55) + stop(1, '#8fd6ff', 0.7), SLANT),
  // A fireball: white at its heart, out through yellow and orange to a red that fades.
  'pd-fireball': radial('pd-fireball', stop(0, '#fff7cc') + stop(0.3, '#ffd166') + stop(0.62, '#ff8a2a') + stop(0.86, '#e8451e', 0.9) + stop(1, '#b8261a', 0)),
  // The bars and the words.
  'pd-bar': linear('pd-bar', stop(0, '#111a40', 0.92) + stop(1, '#070b1a', 0.8), DOWN),
  'pd-rule': linear('pd-rule', stop(0, '#ff8a3d', 0) + stop(0.12, '#ff8a3d') + stop(0.88, '#ffd166') + stop(1, '#ffd166', 0), ''),
  'pd-gold': linear('pd-gold', stop(0, '#fff5bf') + stop(0.5, '#ffd166') + stop(1, '#ff9a1f'), DOWN),
  'pd-brand': linear('pd-brand', stop(0, '#ff6f2a') + stop(1, '#ffc34d'), ''),
  'pd-coin': radial('pd-coin', stop(0, '#fff7d4') + stop(0.5, '#ffd166') + stop(1, '#d4870f'), ' fx="0.35" fy="0.3"'),
  'pd-leather': linear('pd-leather', stop(0, '#8a5d36') + stop(1, '#4a2d16'), SLANT),
  'pd-cloud': radial('pd-cloud', stop(0, '#cdd8ff', 0.16) + stop(0.55, '#b9c6f5', 0.08) + stop(1, '#b9c6f5', 0)),
  'pd-meteor': linear('pd-meteor', stop(0, '#ffffff') + stop(1, '#c8d4ff', 0), ''),
  // A column lifting things, brightest at its foot; a twister's funnel, lit on its left; a wave, pale at its crest.
  // Light with no edge to it: brightest a little in from either side, gone at the sides.
  'pd-lift': linear('pd-lift', stop(0, '#b9f6ff', 0) + stop(0.16, '#c9f8ff', 0.34) + stop(0.5, '#b9f6ff', 0.16) + stop(0.84, '#c9f8ff', 0.34) + stop(1, '#b9f6ff', 0), ''),
  'pd-funnel': linear('pd-funnel', stop(0, '#f4f7fb', 0.1) + stop(0.14, '#eef2f8', 0.62) + stop(0.42, '#c3ccda', 0.46) + stop(0.8, '#76829a', 0.62) + stop(1, '#6b778d', 0.08), ''),
  // A slab of earth heaved up, lit along its top.
  'pd-slab': linear('pd-slab', stop(0, '#c9a77c') + stop(0.4, '#8a6a48') + stop(1, '#4a3521'), DOWN),
  'pd-water': linear('pd-water', stop(0, '#d8f4ff') + stop(0.25, '#6fd0ff') + stop(1, '#1f6fd0'), DOWN),
}

/** Adds to the paints there are: a place's own, a machine's. */
export function morePaints(paints: Record<string, string>): void {
  Object.assign(PAINTS, paints)
}

/**
 * A paint made for a color, named for it (short: a flight has many): `ps-`
 * a soft round puff of it, `pk-` a white-hot point glowing out into it,
 * `pg-` light of it fading out, `pl-` a ball of it lit from its upper left.
 */
function colorPaint(id: string): string {
  const m = /^p([skgl])-([0-9a-f]{6})$/.exec(id)
  if (!m) return ''
  const c = `#${m[2]}`
  switch (m[1]) {
    case 's':
      return radial(id, stop(0, c, 0.9) + stop(0.5, c, 0.6) + stop(1, c, 0))
    case 'k':
      return radial(id, stop(0, '#ffffff') + stop(0.28, c) + stop(1, c, 0))
    case 'g':
      return radial(id, stop(0, c, 0.55) + stop(0.4, c, 0.22) + stop(1, c, 0))
    default: {
      const v = parseInt(m[2]!, 16)

      return radial(id, stop(0, hexColor(mix(v, 0xffffff, 0.5))) + stop(0.5, c) + stop(1, hexColor(shade(v, 0.55))), ' fx="0.34" fy="0.3"')
    }
  }
}

/** A color's paint of a kind (see `colorPaint`): soft, spark, glow or lit, as a fill or stroke. */
export function tinted(kind: 's' | 'k' | 'g' | 'l', color: number): string {
  return `url(#p${kind}-${hexColor(color).slice(1)})`
}

/** Every paint `body` uses and `has` does not define, each once. */
export function paintsFor(body: string, has: string): string {
  let defs = ''
  const done = new Set<string>()
  for (const m of body.matchAll(/url\(#(p[a-z]{0,2}-[a-z0-9-]+)\)/g)) {
    const id = m[1]!
    if (done.has(id)) continue
    done.add(id)
    if (!has.includes(`id="${id}"`)) defs += PAINTS[id] ?? colorPaint(id)
  }

  return defs ? `<defs>${defs}</defs>` : ''
}

/** `body`, and after it every paint it uses and does not define itself, each once. */
export function withPaints(body: string): string {
  return body + paintsFor(body, body)
}

// ---------------------------------------------------------------------------
// Lines and dots

/** A number to the whole pixel: what never moves is drawn at whole pixels, and its markup is the shorter. */
export const px = (v: number) => String(Math.round(v))

/** Dots, as one path: round-capped steps of next to nothing. */
export function dots(pts: [number, number][]): string {
  return pts.map(([x, y]) => `M${n(x)} ${n(y)}h.01`).join('')
}

export function stroke(d: string, color: string, width: number, extra = ''): string {
  return `<path d="${d}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linecap="round" stroke-linejoin="round"${extra}/>`
}
