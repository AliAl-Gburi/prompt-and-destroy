// Prompt & Destroy as vectors, for the surfaces that draw `Svg` (the desktop
// app): under it all the place (places.ts) and what stands in it and acts
// (worldlook.ts), drawn anew only when some of that has changed (backdrop);
// over it, while aiming, one transparent SVG document per frame with
// everything else (vector); and for a shot in flight, the whole flight
// recorded (replay.ts) and drawn as one SVG animation (animation) that the
// surface plays at its own frame rate, the place put in where it is shown
// (dress).
//
// Pure, like engine.ts. Shapes, strokes, gradients, opacity and SMIL, and
// `<use>` of what a picture defines itself: what the desktop's sanitizer keeps
// (no filters, which cost every frame an animation redraws). Each picture
// defines the gradients it uses once, at its end (`withPaints`).

import {
  BUG,
  LAUNCHER_X,
  LIVE,
  MATERIALS,
  RISE,
  TICK_MS,
  TIP_L,
  TIP_R,
  WORLD_H,
  WORLD_W,
  bugsLeft,
  elementCode,
  hexColor,
  isRock,
  jointAnchor,
  mix,
  parseColor,
  pouchPosition,
  shade,
  shapeOf,
  statusLine,
  stepParticle,
  trajectory,
  visible,
  type Ammo,
  type Body,
  type Effect,
  type Game,
  type Kin,
  type Matter,
  type Particle,
  type Pellet,
  type Round,
  type ShapeInfo,
  type ShotSpec,
} from './engine'
import {
  BASE_VIEW,
  DOWN,
  FONT,
  MAX_TALL,
  MAX_WIDE,
  MIN_TYPE,
  S,
  span,
  VIEW_H,
  VIEW_W,
  begin,
  dots,
  esc,
  hash,
  hasSky,
  LEVEL_LEFT,
  linear,
  loop,
  n,
  paintsFor,
  place,
  radial,
  since,
  stop,
  stroke,
  sx,
  sy,
  tenths,
  timed,
  timeless,
  tinted,
  useClock,
  useView,
  view,
  withPaints,
  type View,
} from './ink'
import type { Sounded } from '../types'
import type { Place } from './levels'
import { placeLife, placeScene } from './places'
import type { Machine, Sensor, SensorKind, Zone } from './world'
import { barrierLook, cable, draught, machineLook, machineLoop, machineUnder, pressRods, rockLook, sensorLook, worksMarkup, zoneOver, zoneUnder } from './worldlook'

export { BASE_VIEW, useClock, useView, type View } from './ink'

/**
 * A desktop cell in pixels, measured from a screenshot of a ruler drawn in
 * the pane: 96 columns spanned 844 pixels, 9 rows 180.
 */
export const CELL_W = 8.8
export const CELL_H = 20

/**
 * How big the game is drawn in a desktop pane `cols` wide with `rows` under
 * the Forge field, and what of the world it shows: it fills them.
 */
export function pictureSize(cols: number, rows: number): { W: number; H: number; view: View } {
  const room = Math.max(8, rows) * CELL_H
  let W = Math.round(Math.max(320, cols * CELL_W))
  let aspect = Math.min(MAX_TALL, room / W)
  // Past the widest shape, as tall as the room and no wider than that shape.
  if (aspect < MAX_WIDE) {
    W = Math.round(room / MAX_WIDE)
    aspect = MAX_WIDE
  }
  const H = Math.round(W * aspect)
  const round = (v: number) => Math.round(v * 100) / 100
  let v: View
  if (aspect >= WORLD_H / WORLD_W) {
    v = { ...BASE_VIEW, y1: round(BASE_VIEW.y0 + WORLD_W * aspect) }
  } else {
    const wide = WORLD_H / aspect
    const x0 = round((WORLD_W - wide) / 2)
    v = { ...BASE_VIEW, x0, x1: round(x0 + wide) }
  }
  // Pixels to a picture unit: past the floor, the words grow to keep it.
  const px = W / ((v.x1 - v.x0) * S)
  v.k = round(Math.min(1.8, Math.max(1, MIN_TYPE / px)))

  return { W, H, view: v }
}

// ---------------------------------------------------------------------------
// Blocks and bugs

/** How knocked about a block looks: 0, 1 or 2 stages of its own kind of damage (cracks, splits, dents). */
export function crackLevel(b: Body): number {
  const worn = b.wear / b.strength
  if (!Number.isFinite(worn) || worn < 0.25) return 0

  return worn > 0.6 ? 2 : 1
}

/** How eaten away a block looks, by acid or by melting: 0, 1 or 2 stages of pits. What fire took shows as char instead. */
export function eatenLevel(b: Body): number {
  const eaten = b.decay - b.char
  if (!(eaten >= 0.12)) return 0

  return eaten >= 0.4 ? 2 : 1
}

/** A crack's wandering line from an edge of a w by h block toward its middle, the same for the same seed. */
function crackPath(seed: number, w: number, h: number): string {
  let x = (hash(seed) - 0.5) * w
  let y = -h / 2
  if (hash(seed + 1) > 0.5) {
    x = -w / 2
    y = (hash(seed + 2) - 0.5) * h
  }
  let d = `M${n(x)} ${n(y)}`
  for (let i = 0; i < 4; i++) {
    x += (-x * 0.35 + (hash(seed + 3 + i) - 0.5) * w * 0.5) * 0.9
    y += (-y * 0.35 + (hash(seed + 9 + i) - 0.5) * h * 0.5) * 0.9 + h * 0.08
    d += `L${n(x)} ${n(y)}`
  }

  return d
}

/** A point inside a w by h block, `pad` in from its edges, the same for the same seed. */
function spotIn(seed: number, w: number, h: number, pad: number): [number, number] {
  return [(hash(seed) - 0.5) * Math.max(0, w - 2 * pad), (hash(seed + 1) - 0.5) * Math.max(0, h - 2 * pad)]
}

/** Whose knocks a material shows, where they are not its own; what is all give shows none. */
const MARKED_AS: Record<string, string> = { keg: 'wood', rope: 'wood', ice: 'glass', tank: 'glass', vat: 'glass', cryo: 'glass', crystal: 'glass', glacier: 'glass', cell: 'metal', web: 'none', slime: 'none', thorn: 'none', field: 'none' }

/**
 * A block's two stages of knocks, in its frame, each its material's own: wood
 * splits along its grain then splinters, stone cracks, concrete cracks in
 * branches then spalls to show the steel bars inside, glass stars then webs,
 * and steel dents then buckles.
 */
function damageMarks(b: Body): [string, string] {
  const w = b.hw * 2 * S
  const h = b.hh * 2 * S
  const x0 = -w / 2
  const y0 = -h / 2
  const seed = b.id * 7
  switch (MARKED_AS[b.mat] ?? b.mat) {
    case 'none':
      return ['', '']
    case 'wood': {
      const long = w >= h
      const split = (k: number) => {
        const s = seed + k * 13
        const across = (hash(s) - 0.5) * 0.6
        const reach = 0.45 + hash(s + 1) * 0.3
        let d = ''
        for (let i = 0; i <= 4; i++) {
          const along = k ? 0.5 - (i / 4) * reach : (i / 4) * reach - 0.5
          const wob = (hash(s + 2 + i) - 0.5) * 2.4
          d += `${i ? 'L' : 'M'}${n(long ? along * w : across * w + wob)} ${n(long ? across * h + wob : along * h)}`
        }

        return d
      }
      const notch = long
        ? `M${n(w * 0.12)} ${n(y0)}L${n(w * 0.2)} ${n(y0 + h * 0.4)}L${n(w * 0.3)} ${n(y0)}Z`
        : `M${n(x0)} ${n(h * 0.1)}L${n(x0 + w * 0.4)} ${n(h * 0.18)}L${n(x0)} ${n(h * 0.28)}Z`

      return [stroke(split(0), '#2b1a0b', 1.8), stroke(split(1), '#2b1a0b', 1.8) + `<path d="${notch}" fill="#3a2412" stroke="#2b1a0b" stroke-width="1"/>`]
    }
    case 'glass': {
      const [cx, cy] = spotIn(seed, w, h, 4)
      const inside = (v: number, size: number) => Math.max(-size / 2 + 1, Math.min(size / 2 - 1, v))
      const len = Math.max(w, h) * 0.45
      const rays = (from: number, count: number, reach: number) => {
        let d = ''
        for (let i = 0; i < count; i++) {
          const ang = ((i + hash(seed + from + i) * 0.6) / count) * Math.PI * 2
          const r = reach * (0.5 + hash(seed + from + 20 + i) * 0.7)
          d += `M${n(cx)} ${n(cy)}L${n(inside(cx + Math.cos(ang) * r, w))} ${n(inside(cy + Math.sin(ang) * r, h))}`
        }

        return d
      }
      let web = ''
      for (let i = 0; i <= 6; i++) {
        const ang = (i / 6) * Math.PI * 2
        web += `${i ? 'L' : 'M'}${n(inside(cx + Math.cos(ang) * len * 0.3, w))} ${n(inside(cy + Math.sin(ang) * len * 0.3, h))}`
      }

      return [stroke(rays(0, 5, len), '#ffffff', 1.2, ' opacity="0.9"'), stroke(rays(40, 4, len * 1.3) + web, '#ffffff', 1, ' opacity="0.75"')]
    }
    case 'concrete': {
      const cw = Math.min(w * 0.4, 18)
      const ch = Math.min(h * 0.45, 14)
      const right = hash(seed + 5) > 0.5
      const sx = right ? -x0 : x0
      const dir = right ? -1 : 1
      const sy = -y0
      const spall = `M${n(sx)} ${n(sy - ch)}L${n(sx + dir * cw * 0.5)} ${n(sy - ch * 0.9)}L${n(sx + dir * cw)} ${n(sy - ch * 0.3)}L${n(sx + dir * cw * 0.8)} ${n(sy)}L${n(sx)} ${n(sy)}Z`
      const bar = `M${n(sx + dir * cw * 0.85)} ${n(sy - ch * 0.5)}L${n(sx)} ${n(sy - ch * 0.5)}`

      return [
        stroke(crackPath(seed, w, h), '#4a463f', 2) + stroke(crackPath(seed + 5, w * 0.6, h * 0.6), '#4a463f', 1.3),
        stroke(crackPath(seed + 13, w, h), '#4a463f', 2) +
          `<path d="${spall}" fill="#8c867b" stroke="#5f5a52" stroke-width="1" stroke-linejoin="round"/>` +
          stroke(bar, '#9a5b33', 2.4) +
          stroke(bar, '#d0946a', 0.8),
      ]
    }
    case 'metal': {
      const r = Math.max(3, Math.min(9, Math.min(w, h) * 0.3))
      // A dent: shadowed at its upper left, lit at its lower right, its floor a little darker than the plate.
      const dent = (s: number, rx: number) => {
        const [cx, cy] = spotIn(s, w, h, rx + 2)
        const ry = rx * 0.7
        const oval = (dx: number, dy: number, k: number, fill: string, opacity: number) =>
          `<ellipse cx="${n(cx + dx * rx)}" cy="${n(cy + dy * ry)}" rx="${n(rx * k)}" ry="${n(ry * k)}" fill="${fill}" opacity="${opacity}"/>`

        return oval(0, 0, 1, '#3f4d5c', 0.55) + oval(0.14, 0.2, 0.84, '#dfe8f1', 0.7) + oval(-0.06, -0.06, 0.74, '#7d91a5', 1)
      }
      const crease = w >= h ? `M${n(x0 + w * 0.3)} ${n(y0 + 2)}L${n(x0 + w * 0.45)} ${n(-y0 - 2)}` : `M${n(x0 + w * 0.1)} ${n(y0 + h * 0.3)}L${n(-x0 - w * 0.12)} ${n(y0 + h * 0.42)}`

      return [dent(seed, r), dent(seed + 9, r * 0.8) + stroke(crease, '#26303b', 1.6) + `<g transform="translate(1 1)">${stroke(crease, '#e6eef7', 0.9, ' opacity="0.6"')}</g>`]
    }
    default:
      return [stroke(crackPath(seed, w, h), '#33373d', 1.6, ' opacity="0.85"'), stroke(crackPath(seed + 13, w, h), '#33373d', 1.6, ' opacity="0.85"')]
  }
}

/** How each material's pits look: the shadow round each, the lit lip at its foot, its depth, and what runs from it (steel's rust). */
const PITS: Record<string, { rim: string; lip: string; core: string; run: string }> = {
  wood: { rim: '#6e4a26', lip: '#d09a5e', core: '#1d1209', run: '' },
  stone: { rim: '#6a6f77', lip: '#c3c8cf', core: '#2f3237', run: '' },
  concrete: { rim: '#86806f', lip: '#dcd7cc', core: '#3f3b35', run: '' },
  glass: { rim: '#e8f8ff', lip: '#ffffff', core: '#ffffff', run: '' },
  metal: { rim: '#b45f22', lip: '#e39257', core: '#40200c', run: '#9b4a1a' },
  ice: { rim: '#e8f8ff', lip: '#ffffff', core: '#ffffff', run: '' },
  rubber: { rim: '#8e2018', lip: '#ff8a7a', core: '#3a0a06', run: '' },
  keg: { rim: '#6e4a26', lip: '#d09a5e', core: '#1d1209', run: '' },
  rope: { rim: '#6b5330', lip: '#e6c88e', core: '#2a1d0c', run: '' },
  cell: { rim: '#b45f22', lip: '#e39257', core: '#40200c', run: '#9b4a1a' },
  tank: { rim: '#e8f8ff', lip: '#ffffff', core: '#ffffff', run: '' },
  vat: { rim: '#e8f8ff', lip: '#ffffff', core: '#ffffff', run: '' },
  cryo: { rim: '#e8f8ff', lip: '#ffffff', core: '#ffffff', run: '' },
  web: { rim: '#c8d4e2', lip: '#ffffff', core: '#0d1428', run: '' },
  slime: { rim: '#1a5a24', lip: '#c8ff9a', core: '#0e3316', run: '' },
  thorn: { rim: '#2a1c10', lip: '#8a7a4a', core: '#0d0a06', run: '' },
  crystal: { rim: '#6a40c0', lip: '#f6ecff', core: '#2a1460', run: '' },
  glacier: { rim: '#3478a8', lip: '#f2fcff', core: '#12405f', run: '' },
  field: { rim: '#a8f4ff', lip: '#ffffff', core: '#0d1428', run: '' },
}

/** A block's two stages of being eaten away, in its frame: pits, then more and a ragged bite out of its top. */
function eatenMarks(b: Body): [string, string] {
  const w = b.hw * 2 * S
  const h = b.hh * 2 * S
  const x0 = -w / 2
  const y0 = -h / 2
  const look = PITS[b.mat] ?? PITS.stone!
  const r = Math.max(2, Math.min(6, Math.min(w, h) * 0.22))
  // Each pit a hole: its shadow, a lit lip at its foot, and its dark depth; every other one smaller.
  const pits = (from: number, count: number, size: number) => {
    let out = ''
    for (const k of [1, 0.7]) {
      const pts: [number, number][] = []
      for (let i = k === 1 ? 0 : 1; i < count; i += 2) pts.push(spotIn(b.id * 11 + from + i * 3, w, h, size))
      if (pts.length === 0) continue
      const z = size * k
      out +=
        `<path d="${dots(pts)}" stroke="${look.rim}" stroke-width="${n(z * 2)}" stroke-linecap="round" opacity="0.85"/>` +
        `<path d="${dots(pts.map(([x, y]) => [x, y + z * 0.35]))}" stroke="${look.lip}" stroke-width="${n(z * 1.2)}" stroke-linecap="round" opacity="0.6"/>` +
        `<path d="${dots(pts.map(([x, y]) => [x, y - z * 0.12]))}" stroke="${look.core}" stroke-width="${n(z * 1.15)}" stroke-linecap="round"/>`
    }

    return out
  }
  let runs = ''
  if (look.run) {
    for (let i = 0; i < 3; i++) {
      const [x, y] = spotIn(b.id * 11 + i * 3, w, h, r)
      const len = Math.min(10, h / 2 - y - r)
      if (len > 1) runs += `M${n(x)} ${n(y + r)}v${n(len)}`
    }
  }
  const xa = x0 + w * (0.2 + hash(b.id * 11 + 90) * 0.3)
  const span = w * 0.3
  const depth = Math.min(h * 0.35, 9)
  let bite = `M${n(xa)} ${n(y0)}`
  for (let i = 1; i < 5; i++) bite += `L${n(xa + (span * i) / 5)} ${n(y0 + depth * (0.5 + hash(b.id * 11 + 91 + i) * 0.5))}`
  bite += `L${n(xa + span)} ${n(y0)}Z`

  return [pits(0, 3, r) + (runs ? stroke(runs, look.run, 1.4, ' opacity="0.75"') : ''), pits(50, 4, r * 1.3) + `<path d="${bite}" fill="${look.core}" opacity="0.85"/>`]
}

/** What a block shows of the knocks it took and what has eaten it, up to the stages given. */
function blockMarks(b: Body, cracked: number, eaten: number): string {
  return eatenMarks(b).slice(0, eaten).join('') + damageMarks(b).slice(0, cracked).join('')
}

function drawBlock(b: Body, lite = false): string {
  return `<g transform="${place(b.x, b.y, b.a)}">${blockLook(b, blockMarks(b, crackLevel(b), eatenLevel(b)), lite)}${atWork(b)}`
}

/**
 * Closes a body's turned group with what is at work on it, and draws what
 * stays upright round it.
 */
function atWork(b: Body): string {
  const code = elementCode(b)
  if (!code) return '</g>'
  const l = elementLayers(b, code)

  return `${l.turned}</g>${l.near ? `<g transform="translate(${n(sx(b.x))} ${n(sy(b.y))})">${l.near}</g>` : ''}`
}

/** Each material's paint and edge. */
const BLOCK_PAINT: Record<string, [string, string]> = {
  wood: ['pd-wood', '#3a2412'],
  stone: ['pd-stone', '#2c3036'],
  concrete: ['pd-concrete', '#4a463f'],
  metal: ['pd-metal', '#232b35'],
  glass: ['pd-glass', '#1f5a78'],
  ice: ['pd-icy', '#6fa8c8'],
  rubber: ['pd-rubber', '#6e1c16'],
  keg: ['pd-keg', '#3a2412'],
  cell: ['pd-cell', '#1b222b'],
  tank: ['pd-glass', '#1f5a78'],
  vat: ['pd-glass', '#1f5a78'],
  cryo: ['pd-glass', '#1f5a78'],
  rope: ['pd-rope', '#6b5330'],
}

/**
 * A block that is no box, in its own frame: a boulder come loose, a weight or
 * a blade off its machine. Its material's paint, lit round its upper left,
 * and a little of what it is made of.
 */
function lumpLook(b: Body, lite: boolean): string {
  const [paint, edge] = BLOCK_PAINT[b.mat] ?? BLOCK_PAINT.stone!
  const R = b.r * S * 0.9
  const spots = (count: number, seed: number): [number, number][] =>
    Array.from({ length: count }, (_, i) => {
      const a = (i + hash(seed + i)) * 2.4
      const r = R * (0.2 + 0.5 * hash(seed + i + 9))

      return [Math.cos(a) * r, Math.sin(a) * r]
    })
  let body = outline(b, `url(#${paint})`, edge)
  if (lite) return body
  if (b.mat === 'wood') body += `<g fill="none" stroke="#7a4d24" stroke-width="1.4" opacity="0.7"><circle r="${n(R * 0.72)}"/><circle r="${n(R * 0.46)}"/><circle r="${n(R * 0.2)}"/></g>`
  else if (b.mat === 'metal') body += `<circle r="${n(R * 0.62)}" fill="none" stroke="#5a6c80" stroke-width="1.6"/><path d="${dots(spots(4, 3))}" stroke="#2a333e" stroke-width="3.4" stroke-linecap="round"/>`
  else if (b.mat === 'ice') body += `<path d="M${n(-R * 0.5)} ${n(-R * 0.4)}L${n(-R * 0.05)} ${n(R * 0.05)}L${n(-R * 0.2)} ${n(R * 0.6)}M${n(-R * 0.05)} ${n(R * 0.05)}L${n(R * 0.5)} ${n(R * 0.25)}" stroke="#ffffff" stroke-width="1.4" fill="none" opacity="0.8"/>`
  else {
    const pits = spots(Math.max(4, Math.round(R / 6)), b.id * 7)
    body += `<path d="${dots(pits)}" stroke="${edge}" stroke-width="4.4" stroke-linecap="round" opacity="0.4"/><path d="${dots(pits.map(([x, y]) => [x + 0.8, y + 1]))}" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" opacity="0.35"/>`
    body += `<path d="M${n(R * 0.1)} ${n(-R * 0.75)}L${n(R * 0.24)} ${n(-R * 0.3)}L${n(R * 0.05)} ${n(R * 0.1)}L${n(R * 0.3)} ${n(R * 0.5)}" stroke="${edge}" stroke-width="1.5" fill="none" opacity="0.45"/>`
  }

  // Lit along its upper left, in shadow along its lower right, whatever its outline.
  return `${body}<path d="M${n(-R * 0.82)} ${n(R * 0.16)}A${n(R * 0.84)} ${n(R * 0.84)} 0 0 1 ${n(R * 0.16)} ${n(-R * 0.82)}" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" fill="none" opacity="0.4"/><path d="M${n(R * 0.82)} ${n(-R * 0.16)}A${n(R * 0.84)} ${n(R * 0.84)} 0 0 1 ${n(-R * 0.16)} ${n(R * 0.82)}" stroke="#000000" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.25"/>`
}

/** What a tank holds, by the color it shows through the glass. */
const HELD: Record<string, string> = { tank: '#3fa7ff', vat: '#8cff3a', cryo: '#d6f4ff' }

/**
 * A block in its own frame (pixels, y down), with `marks` (its damage) drawn
 * over it: its material's paint, lit from the upper left, the grain or
 * courses or rivets of it, and its edges caught by the light, lit along its
 * top and left and shaded along its foot and right. `lite`: its paint, edge
 * and bevel only, for a picture with much to draw in little room.
 */
function blockLook(b: Body, marks: string, lite = false): string {
  const wall = barrierLook(b, lite)
  if (wall) return wall + marks
  if (b.shape !== 'box') return lumpLook(b, lite) + marks
  const w = b.hw * 2 * S
  const h = b.hh * 2 * S
  const x0 = -w / 2
  const y0 = -h / 2
  const rect = (fill: string, edge: string) =>
    `<rect x="${n(x0)}" y="${n(y0)}" width="${n(w)}" height="${n(h)}" rx="3" fill="${fill}" stroke="${edge}" stroke-width="2.6"/>`
  const bevel = (paint = 'pd-bevel') =>
    w > 7 && h > 7 ? `<rect x="${n(x0 + 2.1)}" y="${n(y0 + 2.1)}" width="${n(w - 4.2)}" height="${n(h - 4.2)}" rx="1.5" fill="none" stroke="url(#${paint})" stroke-width="1.7"/>` : ''
  if (lite) {
    const [paint, edge] = BLOCK_PAINT[b.mat] ?? BLOCK_PAINT.glass!

    return rect(`url(#${paint})`, edge) + (b.mat === 'glass' ? '' : bevel(b.mat === 'metal' ? 'pd-sheen' : 'pd-bevel')) + marks
  }
  const long = w >= h
  let body = ''
  if (b.mat === 'wood') {
    body += rect('url(#pd-wood)', '#3a2412')
    // Grain along the long side, a knot on big pieces, and a pair of nails at each end of a long one.
    let grain = ''
    for (const t of [-0.28, 0.06, 0.3]) {
      grain += long
        ? `M${n(x0 + 4)} ${n(h * t)}Q${n(0)} ${n(h * t + 2)} ${n(-x0 - 4)} ${n(h * t - 1)}`
        : `M${n(w * t)} ${n(y0 + 4)}Q${n(w * t + 2)} ${n(0)} ${n(w * t - 1)} ${n(-y0 - 4)}`
    }
    body += `<path d="${grain}" stroke="#7a4d24" stroke-width="1.3" fill="none" opacity="0.6"/>`
    if (w * h > 900) body += `<ellipse cx="${n(w * 0.18)}" cy="${n(h * 0.12)}" rx="3.2" ry="2.1" fill="#8a5a2c" stroke="#5c3a1c" stroke-width="1.2"/>`
    if (Math.max(w, h) > 70 && Math.min(w, h) > 9) {
      const e = Math.max(w, h) / 2 - 6
      const s = Math.min(w, h) * 0.22
      const nails: [number, number][] = long
        ? [[-e, -s], [-e, s], [e, -s], [e, s]]
        : [[-s, -e], [s, -e], [-s, e], [s, e]]
      body += `<path d="${dots(nails)}" stroke="#3b2a1a" stroke-width="2.6" stroke-linecap="round"/><path d="${dots(nails.map(([x, y]) => [x - 0.4, y - 0.4]))}" stroke="#d9b48a" stroke-width="0.9" stroke-linecap="round"/>`
    }
    body += bevel()
  } else if (b.mat === 'stone') {
    body += rect('url(#pd-stone)', '#2c3036')
    // Mortar: courses and staggered joints, each stone's foot lit just under its line.
    let mortar = ''
    const course = 18
    const rows = Math.max(1, Math.round(h / course))
    for (let r = 1; r < rows; r++) mortar += `M${n(x0 + 2)} ${n(y0 + (r * h) / rows)}H${n(-x0 - 2)}`
    for (let r = 0; r < rows; r++) {
      const ya = y0 + (r * h) / rows
      const yb = y0 + ((r + 1) * h) / rows
      for (let x = x0 + (r % 2 ? 14 : 26); x < -x0 - 6; x += 28) mortar += `M${n(x)} ${n(ya + 1)}V${n(yb - 1)}`
    }
    if (mortar) body += `<path d="${mortar}" stroke="#d7dbe2" stroke-width="1" fill="none" opacity="0.45" transform="translate(1 1.3)"/><path d="${mortar}" stroke="#555b64" stroke-width="1.5" fill="none"/>`
    body += bevel()
  } else if (b.mat === 'concrete') {
    body += rect('url(#pd-concrete)', '#4a463f')
    // Cast in one piece: grit through it, and the holes its form was tied with on big pieces.
    const dark: [number, number][] = []
    const light: [number, number][] = []
    const count = Math.min(14, Math.max(4, Math.round((w * h) / 140)))
    for (let i = 0; i < count; i++) (i % 3 ? dark : light).push(spotIn(b.id * 31 + i * 2, w, h, 4))
    body += `<path d="${dots(dark)}" stroke="#827c71" stroke-width="2" stroke-linecap="round"/><path d="${dots(light)}" stroke="#e2ddd2" stroke-width="1.6" stroke-linecap="round"/>`
    if (w * h > 1100) {
      const ties: [number, number][] = long ? [[-w * 0.28, 0], [w * 0.28, 0]] : [[0, -h * 0.28], [0, h * 0.28]]
      body += `<path d="${dots(ties)}" stroke="#57524a" stroke-width="3.2" stroke-linecap="round"/><path d="${dots(ties.map(([x, y]) => [x + 0.5, y + 0.7]))}" stroke="#e8e3d8" stroke-width="1" stroke-linecap="round" opacity="0.6"/>`
    }
    body += bevel()
  } else if (b.mat === 'metal') {
    body += rect('url(#pd-metal)', '#232b35')
    // Brushed along its length, a seam on long plates, a rivet at each corner, lit on its upper left.
    let brush = ''
    for (const t of [-0.3, -0.1, 0.12, 0.32]) brush += long ? `M${n(x0 + 3)} ${n(h * t)}H${n(-x0 - 3)}` : `M${n(w * t)} ${n(y0 + 3)}V${n(-y0 - 3)}`
    body += `<path d="${brush}" stroke="#dfe8f2" stroke-width="0.8" opacity="0.22"/>`
    const k = Math.min(w, h)
    if (long && w > 80) body += `<path d="M0 ${n(y0 + 2)}V${n(-y0 - 2)}" stroke="#3d4a58" stroke-width="1.2"/><path d="M1.2 ${n(y0 + 2)}V${n(-y0 - 2)}" stroke="#e6eef7" stroke-width="0.7" opacity="0.5"/>`
    const inset = Math.max(3, Math.min(5, k * 0.25))
    const corners: [number, number][] = [
      [x0 + inset, y0 + inset],
      [-x0 - inset, y0 + inset],
      [x0 + inset, -y0 - inset],
      [-x0 - inset, -y0 - inset],
    ]
    body += `<path d="${dots(corners)}" stroke="#2a333e" stroke-width="3.4" stroke-linecap="round"/><path d="${dots(corners.map(([x, y]) => [x - 0.6, y - 0.6]))}" stroke="#f4f8fc" stroke-width="1.2" stroke-linecap="round"/>`
    body += bevel('pd-sheen')
  } else if (b.mat === 'ice') {
    body += rect('url(#pd-icy)', '#6fa8c8')
    // Rimed at its edge, a flaw of light through it, and a glint.
    body += `<rect x="${n(x0 + 2.5)}" y="${n(y0 + 2.5)}" width="${n(w - 5)}" height="${n(h - 5)}" rx="1.5" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-dasharray="3 2.5" opacity="0.75"/>`
    body += `<path d="M${n(x0 + w * 0.2)} ${n(y0 + 3)}L${n(x0 + w * 0.42)} ${n(h * 0.05)}L${n(x0 + w * 0.32)} ${n(-y0 - 3)}M${n(x0 + w * 0.42)} ${n(h * 0.05)}L${n(x0 + w * 0.62)} ${n(h * 0.2)}" stroke="#ffffff" stroke-width="1.2" fill="none" opacity="0.8"/>`
    body += `<path d="M${n(-x0 - 5)} ${n(y0 + 5)}h.01" stroke="#ffffff" stroke-width="3.4" stroke-linecap="round"/>`
  } else if (b.mat === 'rubber') {
    // A bumper: round-cornered, a white stripe down its length.
    body += `<rect x="${n(x0)}" y="${n(y0)}" width="${n(w)}" height="${n(h)}" rx="${n(Math.min(9, Math.min(w, h) / 2))}" fill="url(#pd-rubber)" stroke="#6e1c16" stroke-width="2.6"/>`
    body += stroke(long ? `M${n(x0 + 5)} 0H${n(-x0 - 5)}` : `M0 ${n(y0 + 5)}V${n(-y0 - 5)}`, '#ffe2dc', 2.4, ' stroke-dasharray="7 5"')
    body += bevel()
  } else if (b.mat === 'keg') {
    // A barrel: staves, two iron hoops, a red band, and a fuse on top.
    body += `<rect x="${n(x0)}" y="${n(y0)}" width="${n(w)}" height="${n(h)}" rx="${n(Math.min(8, w / 3))}" fill="url(#pd-keg)" stroke="#3a2412" stroke-width="2.6"/>`
    body += stroke(`M${n(-w * 0.22)} ${n(y0 + 2)}V${n(-y0 - 2)}M${n(w * 0.22)} ${n(y0 + 2)}V${n(-y0 - 2)}M0 ${n(y0 + 2)}V${n(-y0 - 2)}`, '#3a2412', 1, ' opacity="0.6"')
    body += `<rect x="${n(x0 + 1)}" y="${n(-h * 0.08)}" width="${n(w - 2)}" height="${n(h * 0.16)}" fill="#c0392b" opacity="0.9"/>`
    body += stroke(`M${n(x0 + 1)} ${n(-h * 0.33)}H${n(-x0 - 1)}M${n(x0 + 1)} ${n(h * 0.33)}H${n(-x0 - 1)}`, '#2a2a30', 3.2)
    body += stroke(`M0 ${n(y0)}q2.5 -5 6.5 -6`, '#3a2a20', 2) + `<circle cx="6.8" cy="${n(y0 - 6.5)}" r="2.4" fill="#ffd166"/>`
  } else if (b.mat === 'cell') {
    // A battery: a dark can, its copper cap pulsing, a bolt on its side.
    body += rect('url(#pd-cell)', '#1b222b')
    const k = Math.min(w, h)
    body += `<rect x="${n(-w * 0.2)}" y="${n(y0 - 4)}" width="${n(w * 0.4)}" height="5" rx="1.5" fill="#d08a3a" stroke="#6a3a10" stroke-width="1"/>`
    body += `<path d="M${n(k * 0.08)} ${n(-k * 0.3)}L${n(-k * 0.14)} ${n(k * 0.04)}H${n(k * 0.02)}L${n(-k * 0.08)} ${n(k * 0.32)}L${n(k * 0.16)} ${n(-k * 0.04)}H${n(0)}Z" fill="#ffd166" stroke="#7a4a00" stroke-width="0.8"/>`
    body += `<circle cy="${n(y0 - 2)}" r="${n(Math.max(5, w * 0.3))}" fill="url(#pg-ffd166)"><animate attributeName="opacity" values="0.3;1;0.3" dur="0.8s" begin="${loop(0.8, b.id * 0.2)}" repeatCount="indefinite"/></circle>`
    body += bevel('pd-sheen')
  } else if (b.mat === 'tank' || b.mat === 'vat' || b.mat === 'cryo') {
    // A glass tank three parts full, the surface rippling, held in two straps.
    body += rect('url(#pd-glass)', '#1f5a78')
    const top = y0 + h * 0.28
    const q = (w - 5) / 4
    body += `<path d="M${n(x0 + 2.5)} ${n(top)}q${n(q / 2)} -3 ${n(q)} 0t${n(q)} 0t${n(q)} 0t${n(q)} 0V${n(-y0 - 2.5)}H${n(x0 + 2.5)}Z" fill="${HELD[b.mat]}" opacity="0.8"/>`
    body += `<path d="M${n(x0 + w * 0.3)} ${n(h * 0.2)}h.01M${n(x0 + w * 0.62)} ${n(h * 0.05)}h.01M${n(x0 + w * 0.5)} ${n(h * 0.32)}h.01" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" opacity="0.6"/>`
    body += stroke(`M${n(-w * 0.3)} ${n(y0)}V${n(-y0)}M${n(w * 0.3)} ${n(y0)}V${n(-y0)}`, '#1f5a78', 3)
    body += `<path d="M${n(x0 + 4.5)} ${n(y0 + 4.5)}h.01" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>`
  } else if (b.mat === 'rope') {
    // Twisted strands, an eye at each end.
    body += `<rect x="${n(x0)}" y="${n(y0)}" width="${n(w)}" height="${n(h)}" rx="${n(w / 2)}" fill="url(#pd-rope)" stroke="#6b5330" stroke-width="1.4"/>`
    let twist = ''
    for (let y = y0 + 4; y < -y0 - 3; y += 5) twist += `M${n(x0 + 0.6)} ${n(y)}l${n(w - 1.2)} 3`
    body += stroke(twist, '#7a5a30', 1, ' opacity="0.8"')
    body += `<g fill="none" stroke="#3a2a1a" stroke-width="1.6"><circle cy="${n(y0 + 1)}" r="3.2"/><circle cy="${n(-y0 - 1)}" r="3.2"/></g>`
  } else {
    body += rect('url(#pd-glass)', '#1f5a78')
    body += `<rect x="${n(x0 + 2.5)}" y="${n(y0 + 2.5)}" width="${n(w - 5)}" height="${n(h - 5)}" rx="1.5" fill="none" stroke="#e4f8ff" stroke-width="1.2" opacity="0.7"/>`
    // Two streaks of shine, and a glint at its corner.
    const k = Math.min(w, h)
    body += `<path d="M${n(x0 + k * 0.25)} ${n(-y0 - 3)}L${n(x0 + k * 0.75)} ${n(y0 + 3)}M${n(x0 + k * 0.55)} ${n(-y0 - 3)}L${n(x0 + k * 0.85)} ${n(y0 + k * 0.5)}" stroke="#ffffff" stroke-width="2" stroke-linecap="round" opacity="0.55"/>`
    body += `<path d="M${n(x0 + 4.5)} ${n(y0 + 4.5)}h.01" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>`
  }

  return body + marks
}

function drawBug(b: Body, look: { x: number; y: number } | null): string {
  return `<g transform="${place(b.x, b.y, b.a)}">${bugLook(b, look)}${atWork(b)}`
}

/** The soft shadow at a bug's feet, round its center (pixels): it stands on whatever it stands on. */
const BUG_SHADOW = '<ellipse cy="15.5" rx="17" ry="4.2" fill="url(#pd-shadow)"/>'

/** The shadow at a bug's feet, as big as it is; none under a flier, in the air. */
function kinShadow(b: Body): string {
  if (b.lift > 0) return ''
  if (!bugStretch(b)) return BUG_SHADOW

  return `<ellipse cy="${n(b.hh * S - 0.5)}" rx="${n(b.hw * S * 0.94)}" ry="${n(Math.min(7, 4.2 * Math.sqrt(b.hh / 0.4)))}" fill="url(#pd-shadow)"/>`
}

function bugShadow(b: Body): string {
  const shadow = kinShadow(b)

  return shadow ? `<g transform="translate(${n(sx(b.x))} ${n(sy(b.y))})">${shadow}</g>` : ''
}

/** The frame every bug is drawn in, whatever its size: the plain bug's, in pixels. */
const BUG_W = 36
const BUG_H = 32

/** How a bug's drawing is stretched to its body (its kind's size, or a piece split off one); '' as it is. */
function bugStretch(b: Body): string {
  const kx = (b.hw * 2 * S) / BUG_W
  const ky = (b.hh * 2 * S) / BUG_H

  return Math.abs(kx - 1) < 0.01 && Math.abs(ky - 1) < 0.01 ? '' : ` transform="scale(${n(kx)} ${n(ky)})"`
}

/** A kind's drawing's id: the plain bug's own, or its kind's (its wings folded, `fallen`). */
function kinId(k: Kin, fallen: boolean): string {
  return k.key === BUG.key ? 'pd-bug' : `pd-k-${k.key}${fallen ? '-x' : ''}`
}

/** The ink a kind is outlined in: its edge, deepened. */
function kinInk(k: Kin): string {
  return k.key === BUG.key ? '#2e1236' : hexColor(shade(k.edge, 0.55))
}

/** How big a kind's eyes are: what is wary looks out of big ones. */
function kinEye(k: Kin): number {
  return k.hop > 0 ? 6.4 : 5.4
}

/** The color of what a thing holds: sparks, acid, frost, water or fire. */
function heldColor(h: Matter): string {
  if (h.electric >= LIVE) return '#fff36b'
  if (h.acid >= 0.1) return '#8cff3a'
  if (h.heat <= -0.3) return '#bfefff'
  if (h.heat >= 0.3) return '#ff9f1c'

  return '#3fa7ff'
}

/**
 * A kind's drawing, built from its numbers in the plain bug's frame: a shell
 * of its color lit from the upper left, and a part for each thing it is or
 * does. Walkers have legs; a puff is round, what it holds showing in its
 * belly; jelly is see-through, bubbled and legless; a steel shell is plated
 * and riveted; what is hot glows in its cracks and from under it; what is
 * cold is frosted and hung with icicles; what goes off has a lit fuse; what
 * splits has a seam; a flier has wings, beating (`fallen`: drooping, failed);
 * what leaps has long hind legs, long feelers and big eyes; a mother carries
 * eggs on her back; what lays wears a crown; and what takes breaks scowls.
 */
function kinDef(k: Kin, fallen: boolean): string {
  const m = k.matter
  const ink = kinInk(k)
  const jelly = m.hard <= 0.05 && m.wet >= 0.3
  const flies = k.fly > 0
  const leaps = k.hop > 0
  const hot = m.heat >= 0.3
  const cold = m.heat <= -0.3
  const ry = k.round ? 15.6 : 14
  const cy = k.round ? 0 : 1
  const eye = kinEye(k)
  let back = ''
  let front = ''
  // Under it: the glow of its heat, or the puddle of itself it sits in.
  if (hot) back += `<ellipse cx="0" cy="15" rx="21" ry="5.5" fill="url(#pg-ff7a1a)"/>`
  if (jelly) back += `<ellipse cx="0" cy="12.5" rx="18.5" ry="4.5" fill="${hexColor(k.color)}" opacity="0.6"/>`
  if (!k.round && !jelly && !flies) {
    back += leaps
      ? `<path d="M-11 5l-8 4l4 7M11 5l8 4l-4 7M-4 10l-2 6M4 10l2 6" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
      : `<path d="M-11 9l-3 7M-5 9l3 7M-3 9l-3 7M3 9l3 7M6 9l-3 7M12 9l3 7" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>`
  }
  if (flies) {
    const wing = (side: number) => `<ellipse cx="${side * 12}" cy="-12" rx="13" ry="7" transform="rotate(${side * (fallen ? 60 : 22)} ${side * 3} -6)"/>`
    const flap = fallen ? '' : `<animateTransform attributeName="transform" type="scale" values="1 1;1 0.15;1 1" dur="0.2s" begin="${loop(0.2)}" repeatCount="indefinite"/>`
    back += `<g fill="#f2fdff" fill-opacity="0.88" stroke="${ink}" stroke-width="1.4"><g>${flap}${wing(-1)}${wing(1)}</g></g>`
  }
  if (!k.round && !jelly && k.lays <= 0) {
    const tip = hot ? 'ff9f1c' : cold ? 'bfefff' : 'ffd166'
    const [tx, ty] = leaps ? [17, -27] : [15, -20]
    back +=
      `<path d="M-6 -12Q-10 ${ty - 1} ${-tx} ${ty}M6 -12Q10 ${ty - 1} ${tx} ${ty}" stroke="${ink}" stroke-width="2" fill="none" stroke-linecap="round"/>` +
      `<g fill="url(#pg-${tip})"><circle cx="${-tx}" cy="${ty}" r="7"/><circle cx="${tx}" cy="${ty}" r="7"/></g>` +
      `<g fill="${hexColor(mix(parseInt(tip, 16), 0xffffff, 0.45))}" stroke="${ink}" stroke-width="1.2"><circle cx="${-tx}" cy="${ty}" r="2.6"/><circle cx="${tx}" cy="${ty}" r="2.6"/></g>`
  }
  // Eggs carried on its back, peeping over its shell.
  if (k.brood > 0) back += `<g fill="#f6ead0" stroke="${ink}" stroke-width="1.2"><ellipse cx="-8" cy="-11" rx="4.2" ry="5"/><ellipse cx="8" cy="-11" rx="4.2" ry="5"/><ellipse cx="0" cy="-14" rx="4.2" ry="5"/></g>`

  // Steel plates across its shell, riveted.
  if (m.hard >= 0.7) {
    front +=
      `<path d="M-16 -2Q0 -10 16 -2M-17 6Q0 -1 17 6" stroke="${ink}" stroke-width="1.8" fill="none"/>` +
      `<path d="M-16 -0.6Q0 -8.6 16 -0.6M-17 7.4Q0 0.4 17 7.4" stroke="#ffffff" stroke-width="0.8" fill="none" opacity="0.45"/>` +
      `<path d="M-12 1h.01M12 1h.01M-9 10h.01M9 10h.01M0 6h.01" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>`
  }
  // Glowing cracks, breathing.
  if (hot) {
    front += `<path d="M-15 3l5 2l2 6M14 1l-5 3l-1 6M-3 9l3 4l3 -3M-2 -10l2 3l3 -2" stroke="#ffb347" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><animate attributeName="stroke-opacity" values="1;0.35;1" dur="1.4s" begin="${loop(1.4)}" repeatCount="indefinite"/></path>`
  }
  // Frost on its shell, icicles under it.
  if (cold) {
    front +=
      `<path d="M-13 2l2.5 -3l2.5 3M-10.5 -1v6M8 6l2.5 -3l2.5 3M10.5 3v6M-2 9h4" stroke="#ffffff" stroke-width="1.4" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>` +
      `<path d="M-9 13l1.6 6l1.6 -6ZM-1.5 14.5l1.6 7l1.6 -7ZM6 13l1.4 5l1.4 -5Z" fill="#effcff" stroke="#7fc8e8" stroke-width="0.8"/>`
  }
  // See-through, bubbles rising in it, its shine.
  if (jelly) front += `<path d="M-9 7h.01M7 9h.01M10 2h.01M-3 11h.01" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity="0.55"/><path d="M-13 -3Q-11 -9 -5 -10" stroke="#ffffff" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.7"/>`
  // Where it splits.
  if (k.divide > 0) front += `<path d="M0 -12V14" stroke="${ink}" stroke-width="1.2" stroke-dasharray="2.5 2" opacity="0.55"/>`
  // What it holds, in its belly.
  if (k.holds) {
    const h = k.holds
    const mark =
      h.electric >= LIVE
        ? 'M-2 -1l3 3l-2 1l3 4'
        : h.acid >= 0.1
          ? 'M-4 7h.01M3 4h.01M1 9h.01'
          : h.heat <= -0.3
            ? 'M-3 5h6M0 2v6M-2 3l4 4M-2 7l4 -4'
            : 'M-7 5q2 -2 4 0t4 0t4 0'
    front += `<ellipse cx="0" cy="5" rx="11" ry="7.5" fill="${heldColor(h)}" opacity="0.8" stroke="#ffffff" stroke-opacity="0.6"/><path d="${mark}" stroke="#ffffff" stroke-width="${h.acid >= 0.1 ? 3 : 1.4}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
  }
  // A fuse, lit, and warning spots.
  if (m.explodes >= 0.5) {
    front +=
      `<path d="M-10 4h.01M10 7h.01M-4 10h.01M12 -1h.01" stroke="${ink}" stroke-width="3" stroke-linecap="round" opacity="0.45"/>` +
      `<path d="M0 -15q2 -5 6 -6" stroke="#3a2a20" stroke-width="2" fill="none" stroke-linecap="round"/>` +
      `<circle cx="6.5" cy="-21.5" r="3.4" fill="url(#pk-ffd166)"><animate attributeName="r" values="3.4;4.6;3.4" dur="0.3s" begin="${loop(0.3)}" repeatCount="indefinite"/></circle>`
  }
  // A crown on what lays; a scowl on what takes breaks.
  if (k.lays > 0) front += `<path d="M-9 -12l1.5 -8l4 5l3.5 -7l3.5 7l4 -5l1.5 8Z" fill="url(#pd-gold)" stroke="#7a4a00" stroke-width="1.2" stroke-linejoin="round"/>`
  if (k.lives > 1) front += `<path d="M-12.5 -11l9 3M12.5 -11l-9 3" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>`
  front +=
    `<path d="${k.lives > 1 ? 'M-5 9Q0 6 5 9' : 'M-5 7Q0 10.5 5 7'}" stroke="${ink}" stroke-width="1.6" fill="none" stroke-linecap="round"/>` +
    `<g fill="url(#pd-eye)" stroke="${ink}" stroke-width="1.6"><circle cx="-6" cy="-4" r="${eye}"/><circle cx="6" cy="-4" r="${eye}"/></g>`

  return (
    `<g id="${kinId(k, fallen)}">${back}` +
    `<ellipse cx="0" cy="${cy}" rx="17.5" ry="${ry}" fill="url(#pl-${hexColor(k.color).slice(1)})" stroke="${ink}" stroke-width="2.8"${jelly ? ' fill-opacity="0.78"' : ''}/>` +
    `${front}</g>`
  )
}

/**
 * Everything of a bug but where it looks, defined once a picture for every
 * bug to use: a round purple beetle, its shell lit from the upper left and
 * glossy, its antennae glowing at their tips, blushing under big eyes.
 */
const BUG_DEF =
  `<g id="pd-bug">` +
  `<path d="${[-11, -3, 6].map(x => `M${x} 9l-3 7M${x + 6} 9l3 7`).join('')}" stroke="#2e1236" stroke-width="2.8" stroke-linecap="round"/>` +
  `<path d="M-6 -12Q-10 -21 -15 -20M6 -12Q10 -21 15 -20" stroke="#4a1f55" stroke-width="2" fill="none" stroke-linecap="round"/>` +
  `<g fill="url(#pg-ffd166)"><circle cx="-15" cy="-20" r="7"/><circle cx="15" cy="-20" r="7"/></g>` +
  `<g fill="#ffe08a" stroke="#2e1236" stroke-width="1.2"><circle cx="-15" cy="-20" r="2.6"/><circle cx="15" cy="-20" r="2.6"/></g>` +
  `<ellipse cx="0" cy="1" rx="17.5" ry="14" fill="url(#pd-shell)" stroke="#2e1236" stroke-width="2.8"/>` +
  `<path d="M-12 7Q0 13 12 7" stroke="#6d2382" stroke-width="1.6" fill="none"/>` +
  `<g fill="#86289f" opacity="0.75"><circle cx="-9" cy="7" r="2.4"/><circle cx="10" cy="6" r="2"/><circle cx="1" cy="10" r="1.6"/></g>` +
  `<g fill="#ff8fd8" opacity="0.45"><ellipse cx="-12.5" cy="2.6" rx="3" ry="1.7"/><ellipse cx="12.5" cy="2.6" rx="3" ry="1.7"/></g>` +
  `<ellipse cx="-10" cy="-8" rx="4.6" ry="2.2" fill="#ffffff" opacity="0.4" transform="rotate(-35 -10 -8)"/><circle cx="-14" cy="-3" r="1.2" fill="#ffffff" opacity="0.7"/>` +
  `<g fill="url(#pd-eye)" stroke="#2e1236" stroke-width="1.6"><circle cx="-6" cy="-4" r="5.4"/><circle cx="6" cy="-4" r="5.4"/></g></g>`

/** Whether a bug is a flier whose wings have failed. */
function hasFallen(b: Body): boolean {
  return (b.kin?.fly ?? 0) > 0 && b.lift <= 0
}

/** The drawings of the kinds among `bugs`, each once, for a picture with them in it: of each, as it is seen there, its wings failed or not (or both). */
function bugDefs(bugs: Body[], downs = (b: Body) => [hasFallen(b)]): string {
  const done = new Set<string>()
  let defs = ''
  for (const b of bugs) {
    if (b.kind !== 'bug') continue
    const k = b.kin ?? BUG
    for (const down of downs(b)) {
      const id = kinId(k, down)
      if (done.has(id)) continue
      done.add(id)
      defs += k.key === BUG.key ? BUG_DEF : kinDef(k, down)
    }
  }

  return defs ? `<defs>${defs}</defs>` : ''
}

/** A boss's breaks left, as gold pips over its head. */
function livesPips(b: Body): string {
  if (b.lives <= 1) return ''
  let d = ''
  for (let i = 0; i < b.lives; i++) d += `M${n((i - (b.lives - 1) / 2) * 7)} -27h.01`

  return `<path d="${d}" stroke="#7a4a00" stroke-width="6.4" stroke-linecap="round"/><path d="${d}" stroke="#ffd166" stroke-width="4.2" stroke-linecap="round"/>`
}

function bugLook(b: Body, look: { x: number; y: number } | null, fallen = hasFallen(b)): string {
  const c = Math.cos(b.a)
  const s = Math.sin(b.a)
  // Where to look, in the bug's own frame, y down.
  let ex = -1
  let ey = 0
  if (look) {
    const dx = look.x - b.x
    const dy = look.y - b.y
    const d = Math.hypot(dx, dy) || 1
    ex = (c * dx + s * dy) / d
    ey = -(-s * dx + c * dy) / d
  }
  // Each pupil with the moon caught in it.
  const pupil = (x: number) => `<circle cx="${n(x + ex * 2.3)}" cy="${n(-4 + ey * 2.3)}" r="2.6"/>`
  const glint = (x: number) => `<circle cx="${n(x + ex * 2.3 - 0.9)}" cy="${n(-5 + ey * 2.3)}" r="0.9"/>`
  // Alive: a slow breath, and a blink every few seconds, each bug at its own pace.
  // Periods in tenths, the same written as reckoned with, so frames agree on where each loop is.
  const breath = tenths(1.5 + hash(b.id * 7 + 1) * 0.7)
  const blink = tenths(2.8 + hash(b.id * 7 + 2) * 2.4)
  // Its lids its own color, as big as its eyes.
  const k = b.kin ?? BUG
  const plain = k.key === BUG.key
  const lid = n(kinEye(k) + 0.9)
  const living =
    `<g><animateTransform attributeName="transform" type="scale" values="1 1;1.04 0.96;1 1" dur="${n(breath)}s" begin="${loop(breath, b.id * 0.37)}" repeatCount="indefinite"/>` +
    `<use href="#${kinId(k, fallen)}"/><g fill="#1b0f22">${pupil(-6)}${pupil(6)}</g><g fill="#ffffff">${glint(-6)}${glint(6)}</g>` +
    `<g transform="translate(0 -4)"><g transform="scale(1 0)">` +
    `<animateTransform attributeName="transform" type="scale" values="1 0;1 0;1 1;1 0" keyTimes="0;0.9;0.95;1" dur="${n(blink)}s" begin="${loop(blink, b.id * 1.3)}" repeatCount="indefinite"/>` +
    `<g fill="${plain ? '#c45fdc' : hexColor(k.color)}" stroke="${kinInk(k)}" stroke-width="1.6"><ellipse cx="-6" cy="0" rx="${lid}" ry="${lid}"/><ellipse cx="6" cy="0" rx="${lid}" ry="${lid}"/></g></g></g></g>`
  const stretch = bugStretch(b)
  const pips = livesPips(b)

  return stretch || pips ? `<g${stretch}>${living}${pips}</g>` : living
}

/** A bug hopping for joy, out of the player's reach: its own rhythm, the clock's beat. */
function hopping(b: Body, inner: string): string {
  return (
    `<g><animateTransform attributeName="transform" type="translate" values="0 0;0 -14;0 0" keyTimes="0;0.45;1" calcMode="spline" keySplines="0.2 0.6 0.4 1;0.6 0 0.8 0.4" dur="0.6s" begin="${loop(0.6, b.id * 0.17)}" repeatCount="indefinite"/>` +
    `${inner}</g>`
  )
}

// ---------------------------------------------------------------------------
// Shots

/** The outline of a shape as an SVG element, in the body frame, pixels, y down. */
function outline(info: ShapeInfo, fill: string, stroke: string, extra = ''): string {
  if (info.shape === 'circle') {
    return `<circle cx="0" cy="0" r="${n(info.rad * S)}" fill="${fill}" stroke="${stroke}" stroke-width="2.5"${extra}/>`
  }
  let pts = ''
  for (let i = 0; i < info.verts.length; i += 2) pts += `${n(info.verts[i]! * S)},${n(-info.verts[i + 1]! * S)} `

  return `<polygon points="${pts.trim()}" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"${extra}/>`
}

/** What a drawing of the Forge's goes by in a picture, which has it once for everything that wears it. */
function artId(art: string): string {
  let h = 5381
  for (let i = 0; i < art.length; i++) h = (Math.imul(h, 33) ^ art.charCodeAt(i)) >>> 0

  return `i-${h.toString(36)}`
}

/** The first `most` of the drawings `specs` wear, set down for them to use, and which those are. */
function artDefs(specs: (ShotSpec | null | undefined)[], most: number): { defs: string; has: Set<string> } {
  const has = new Set<string>()
  for (const spec of specs) if (spec?.art && has.size < most) has.add(spec.art)

  return { has, defs: has.size > 0 ? `<defs>${[...has].map(art => `<g id="${artId(art)}">${art}</g>`).join('')}</defs>` : '' }
}

/** A shot's look: the Forge's art where there is one (set down by `artDefs`), its colored outline otherwise. */
function shotLook(spec: ShotSpec | null, info: ShapeInfo, color: number, scale: number, art: boolean): string {
  if (spec && spec.art && art) {
    const k = (S / 100) * scale
    const W = spec.width * 100
    const H = spec.height * 100

    return `<use href="#${artId(spec.art)}" transform="translate(${n(info.artX * S)} ${n(-info.artY * S)}) scale(${Math.round(k * 1000) / 1000}) translate(${n(-W / 2)} ${n(-H / 2)})"/>`
  }
  const edge = hexColor(shade(color, 0.35))
  let look = outline(info, tinted('l', color), edge)
  if (info.shape === 'circle') {
    const r = info.rad * S
    look += `<path d="M${n(-r * 0.8)} 0H${n(r * 0.8)}" stroke="${edge}" stroke-width="2" opacity="0.6"/>`
    look += `<circle cx="${n(-r * 0.35)}" cy="${n(-r * 0.35)}" r="${n(r * 0.28)}" fill="#ffffff" opacity="0.3"/>`
  } else {
    look += `<ellipse cx="${n(-info.hw * S * 0.3)}" cy="${n(-info.hh * S * 0.35)}" rx="${n(info.hw * S * 0.35)}" ry="${n(info.hh * S * 0.18)}" fill="#ffffff" opacity="0.25"/>`
  }

  return look
}

// ---------------------------------------------------------------------------
// What is at work on a body (engine's `elementCode`): char, a glow of heat,
// fire, a lit fuse, water, frost, a shock, acid. A tint over the body, turned with it, and a
// look round it that stays upright (flames rise whichever way it lies), each
// look defined once per picture for every body showing it to use.

/** The letters of `elementCode`, in the order they are drawn, bottom up. */
const ELEMENTS = 'gchwiafzx'

/**
 * A tongue of fire: its light round it, breathing over `glow` seconds; its
 * three layers, red tips to a white-hot root, flickering through `flicker`'s
 * scales. Two of them, so fires side by side differ.
 */
function flame(id: string, glow: [string, number], flicker: [string, number], outer: string, middle: string, inner: string): string {
  return (
    `<g id="${id}"><ellipse cx="0" cy="-36" rx="72" ry="68" fill="url(#pg-ff8a3d)" opacity="0.8"><animate attributeName="opacity" values="${glow[0]}" dur="${glow[1]}s" repeatCount="indefinite"/></ellipse>` +
    `<g><animateTransform attributeName="transform" type="scale" values="${flicker[0]}" dur="${flicker[1]}s" repeatCount="indefinite"/>` +
    `<path d="${outer}" fill="url(#pd-flame)"/><path d="${middle}" fill="url(#pd-core)"/><path d="${inner}" fill="#fff6c8"/></g></g>`
  )
}

const ELEMENT_DEFS: Record<string, string> = {
  f:
    flame(
      'pd-fire2',
      ['0.95;0.6;0.95', 0.43],
      ['1 0.92;0.93 1.12;1.05 0.88;1 0.92', 0.37],
      'M-46 0Q-50 -46 -28 -58Q-28 -40 -12 -36Q-16 -64 6 -96Q14 -66 30 -60Q28 -74 42 -80Q54 -40 46 0Z',
      'M-30 0Q-32 -26 -16 -40Q-14 -26 -2 -22Q-2 -50 12 -66Q18 -42 28 -38Q36 -18 30 0Z',
      'M-14 0Q-16 -16 -2 -28Q4 -14 10 -32Q18 -16 14 0Z',
    ) +
    flame(
      'pd-fire',
      ['0.6;1;0.6', 0.5],
      ['1 1;1.06 0.84;0.94 1.1;1 1', 0.42],
      'M-48 0Q-54 -40 -22 -62Q-26 -38 -8 -30Q-10 -70 12 -100Q16 -60 34 -52Q30 -66 40 -72Q58 -36 48 0Z',
      'M-32 0Q-34 -30 -14 -46Q-14 -28 -2 -24Q0 -54 14 -72Q16 -40 30 -34Q38 -18 32 0Z',
      'M-16 0Q-18 -18 -4 -30Q2 -16 8 -36Q20 -18 16 0Z',
    ),
  x: `<g id="pd-fuse"><circle r="56" fill="url(#pg-ff2a2a)" opacity="0"><animate attributeName="opacity" values="0;1;0" dur="0.24s" repeatCount="indefinite"/></circle></g>`,
  z:
    `<g id="pd-zap"><animate attributeName="opacity" values="1;0.15;0.9;0" calcMode="discrete" dur="0.18s" repeatCount="indefinite"/>` +
    `<circle r="62" fill="url(#pg-fff36b)"/>` +
    `<g fill="none" stroke-linejoin="round" stroke-linecap="round"><polyline points="-50,-6 -30,12 -12,-14 6,10 24,-12 50,4" stroke="#fff36b" stroke-width="7"/>` +
    `<polyline points="-20,-48 -6,-20 -22,0 4,22 -8,48" stroke="#9ff6ff" stroke-width="5"/>` +
    `<path d="M-50 -6L-30 12L-12 -14L6 10L24 -12L50 4M-20 -48L-6 -20L-22 0L4 22L-8 48" stroke="#ffffff" stroke-width="2"/></g></g>`,
  a: `<g id="pd-bubbles">${[
    [-25, 7, 0.8, 0],
    [5, 5, 0.65, -0.3],
    [28, 6, 0.9, -0.5],
  ]
    .map(
      ([x, r, dur, begin]) =>
        `<circle cx="${x}" cy="0" r="${r! * 1.6}" fill="url(#pk-b6ff6a)" opacity="0"><animate attributeName="cy" values="0;-60" dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/>` +
        `<animate attributeName="opacity" values="1;0" dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/></circle>`,
    )
    .join('')}</g>`,
  w:
    `<g id="pd-drip"><g opacity="0"><path d="M0 -6Q5 2 0 6Q-5 2 0 -6Z" fill="#7fd4ff"/><circle cx="-1.2" cy="1" r="1.1" fill="#ffffff" opacity="0.8"/>` +
    `<animateTransform attributeName="transform" type="translate" values="0 0;0 26" dur="0.7s" repeatCount="indefinite"/>` +
    `<animate attributeName="opacity" values="1;0" dur="0.7s" repeatCount="indefinite"/></g></g>`,
}

/** The looks the letters in `codes` need, defined once. */
function elementDefs(codes: Iterable<string>): string {
  const used = new Set<string>()
  for (const c of codes) for (const ch of c) used.add(ch)
  const defs = [...ELEMENTS].filter(ch => used.has(ch) && ELEMENT_DEFS[ch]).map(ch => ELEMENT_DEFS[ch]).join('')

  // (Each flicker where the clock has it, as every loop is.)
  return defs ? `<defs>${defs.replace(/dur="([\d.]+)s"(?: begin="-([\d.]+)s")? repeat/g, (_, dur: string, on: string | undefined) => `dur="${dur}s" begin="${loop(Number(dur), Number(on ?? 0))}" repeat`)}</defs>` : ''
}

/** A body's own shape filled over, in its frame (a bug's round shell, else its outline). */
function overShape(b: Body, fill: string, opacity: number, stroke = 'none'): string {
  const extra = ` opacity="${opacity}"`
  if (b.kind === 'bug') {
    const kx = (b.hw * 2 * S) / BUG_W
    const ky = (b.hh * 2 * S) / BUG_H
    const round = b.kin?.round ?? false

    return `<ellipse cx="0" cy="${n((round ? 0 : 1) * ky)}" rx="${n(17.5 * kx)}" ry="${n((round ? 15.6 : 14) * ky)}" fill="${fill}" stroke="${stroke}" stroke-width="2.5"${extra}/>`
  }

  return outline(b, fill, stroke, extra)
}

/**
 * What `letter` looks like on `b`: `turned`, in the body's frame, turned with
 * it; `near`, round its center, upright.
 */
function elementLayer(b: Body, letter: string): { turned: string; near: string } {
  const reach = Math.min(b.r, 1.4)
  const low = Math.min(b.hh, b.hw, b.r)
  const use = (id: string, transform: string) => `<use href="#${id}" transform="${transform}"/>`
  switch (letter) {
    case 'c':
      // Blackened, the more the more it burnt; soot streaks on the worst.
      return {
        turned:
          overShape(b, '#160b04', Math.round((0.18 + 0.5 * b.char) * 100) / 100) +
          (b.char > 0.45 && b.kind === 'block'
            ? `<path d="M${n(-b.hw * S * 0.6)} ${n(-b.hh * S * 0.3)}l${n(b.hw * S * 0.35)} ${n(b.hh * S * 0.5)}M${n(b.hw * S * 0.1)} ${n(-b.hh * S * 0.5)}l${n(b.hw * S * 0.3)} ${n(b.hh * S * 0.7)}" stroke="#000000" stroke-width="2" stroke-linecap="round" opacity="0.35"/>`
            : ''),
        near: '',
      }
    case 'h':
      // Glowing hot: red at its edges, orange to yellow at its heart, breathing; its outline lit.
      return {
        turned:
          `<g>${overShape(b, 'url(#pd-heat)', 0.9)}<animate attributeName="opacity" values="0.6;1;0.6" dur="0.9s" begin="${loop(0.9)}" repeatCount="indefinite"/></g>` +
          overShape(b, 'none', 0.85, '#ffb03a'),
        near: '',
      }
    case 'f':
      return {
        turned: overShape(b, '#1a0d05', 0.15),
        near: use(b.id % 2 ? 'pd-fire2' : 'pd-fire', `translate(0 ${n(low * 0.4 * S)}) scale(${n((reach * 0.75 * S) / 50)} ${n(((reach * 0.6 + 0.4) * 1.2 * S) / 100)})`),
      }
    case 'x':
      return { turned: '', near: use('pd-fuse', `scale(${n(((Math.min(b.r, 1.6) + 0.2) * S) / 50)})`) }
    case 'w':
      return { turned: overShape(b, '#3fa7ff', 0.3), near: use('pd-drip', `translate(0 ${n(low * S)})`) }
    case 'i':
      return {
        turned:
          overShape(b, 'url(#pd-ice)', 0.9, '#ffffff') +
          `<path d="M-6 0H6M0 -6V6M-4 -4L4 4M-4 4L4 -4" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/>`,
        near: '',
      }
    case 'z':
      return { turned: overShape(b, '#fff36b', 0.25), near: use('pd-zap', `scale(${n(((reach + 0.15) * S) / 50)})`) }
    case 'a':
      return { turned: overShape(b, '#8cff3a', 0.3), near: use('pd-bubbles', `scale(${n((Math.min(b.r, 1.2) * S) / 50)})`) }
    case 'g':
      // Ghostly: washed pale and see-through, its outline shimmering.
      return { turned: `<g>${overShape(b, '#d8f1ff', 0.6, '#ffffff')}<animate attributeName="opacity" values="0.7;1;0.7" dur="0.3s" repeatCount="indefinite"/></g>`, near: '' }
    default:
      return { turned: '', near: '' }
  }
}

/** Everything in `code` at work on `b` at once, for a still frame. */
function elementLayers(b: Body, code: string): { turned: string; near: string } {
  let turned = ''
  let near = ''
  for (const ch of ELEMENTS) {
    if (!code.includes(ch)) continue
    const l = elementLayer(b, ch)
    turned += l.turned
    near += l.near
  }

  return { turned, near }
}

/** The stretches of ticks a letter is on in a per-tick list of codes: first tick, and the first it is off (-1: to the end). */
function spans(states: string[], letter: string): { from: number; until: number }[] {
  const out: { from: number; until: number }[] = []
  let start = -1
  states.forEach((s, i) => {
    const on = s.includes(letter)
    if (on && start < 0) start = i
    if (!on && start >= 0) {
      out.push({ from: start, until: i })
      start = -1
    }
  })
  if (start >= 0) out.push({ from: start, until: -1 })

  return out
}

/** How much wider than the shot the light of an ability ready to fire reaches: soft, it fades out to its edge. */
const READY = 1.5

/** A power's flash: a fifth of a second, a little wider than the shot. */
const FLASH_TICKS = 5
function flashRadius(b: Body): number {
  return Math.min(b.r, 1) * 0.7 + 0.25
}

function drawShot(g: Game, b: Body, art: boolean, ready: boolean): string {
  let out = ''
  const speed = Math.hypot(b.vx, b.vy)
  // A piercing shot at speed leaves streaks behind it.
  if (b.spec?.traits.includes('piercing') && speed > 4) {
    const ux = b.vx / speed
    const uy = b.vy / speed
    let d = ''
    for (const o of [-0.25, 0, 0.25]) {
      const x = b.x - uy * o
      const y = b.y + ux * o
      d += `M${n(sx(x - ux * 0.4))} ${n(sy(y - uy * 0.4))}L${n(sx(x - ux * 1.6))} ${n(sy(y - uy * 1.6))}`
    }
    out += `<path d="${d}" stroke="#ffffff" stroke-width="2" stroke-linecap="round" opacity="0.45"/>`
  }
  // A magnet's field, pulsing.
  if (b.spec?.traits.includes('magnetic') && g.phase === 'flying') {
    const pulse = (g.frame % 12) / 12
    for (const k of [0, 0.5]) {
      const r = (b.r + 0.6 + ((pulse + k) % 1) * 2.4) * S
      out += `<circle cx="${n(sx(b.x))}" cy="${n(sy(b.y))}" r="${n(r)}" fill="none" stroke="#7fb2ff" stroke-width="2" stroke-dasharray="6 7" opacity="${n(0.5 * (1 - ((pulse + k) % 1)))}"/>`
    }
  }
  // Its power just went off: a flash round it.
  const since = b.powerAt >= 0 ? g.frame - b.powerAt : Infinity
  if (since < FLASH_TICKS) {
    const k = since / FLASH_TICKS
    out += `<circle cx="${n(sx(b.x))}" cy="${n(sy(b.y))}" r="${n((flashRadius(b) + 0.5 * k) * S)}" fill="#ffffff" opacity="${n(0.7 * (1 - k))}"/>`
  }
  // Ready to fire its ability: a beat of light around it.
  if (ready) {
    const glow = 0.6 + 0.35 * Math.sin(g.frame * 0.6)
    out += `<circle cx="${n(sx(b.x))}" cy="${n(sy(b.y))}" r="${n((b.r + 0.25) * S * READY)}" fill="url(#pg-ffd166)" opacity="${n(glow)}"/>`
  }
  const code = elementCode(b)
  // Under the ground there is only the earth it throws up; about on its own, it looks the way it goes.
  if (code.includes('u')) return `${out}<g transform="translate(${n(sx(b.x))} ${n(sy(0))})">${mound(b.r * S)}</g>`
  const look = shotLook(b.spec, b, b.color, b.scale, art && !b.shard)
  out += `<g transform="${place(b.x, b.y, b.a)}">${code.includes('m') ? `<g transform="scale(-1 1)">${look}</g>` : look}${atWork(b)}`

  return out
}

// ---------------------------------------------------------------------------
// Rounds a shooting power fires

/** The five points of a star, outer radius 8. */
const STAR = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 3.4 : 8
  const a = (i * Math.PI) / 5 - Math.PI / 2

  return `${n(Math.cos(a) * r)},${n(Math.sin(a) * r)}`
}).join(' ')
const ZAG = 'M-24 0L-15 -8L-7 4L1 -7L10 0'

const CONFETTI = ['#ffd166', '#ff6b6b', '#7ee787', '#5fb8ff', '#c6a8ff', '#ff8a3d']

/**
 * A level won, `e` seconds ago: confetti falling and swaying, spinning as it
 * goes, for as long as the win shows; while its words are up, three stars
 * popping out round them, one over them and one at either end.
 */
function celebration(e: number, words: string | null): string {
  let out = ''
  for (let i = 0; i < 36; i++) {
    const x = hash(i * 3 + 5000) * VIEW_W
    const dur = 2.6 + hash(i * 3 + 5001) * 1.8
    const sway = (hash(i * 3 + 5002) - 0.5) * 90
    const w = 6 + hash(i + 5100) * 5
    out +=
      `<g transform="translate(${n(x)} -20)"><animateTransform attributeName="transform" type="translate" values="${n(x)} -20;${n(x + sway)} ${n(VIEW_H * 0.55)};${n(x - sway * 0.4)} ${n(VIEW_H + 20)}" dur="${n(dur)}s" begin="${since(e + hash(i + 5300) * dur)}" repeatCount="indefinite"/>` +
      `<rect x="${n(-w / 2)}" y="${n(-w / 4)}" width="${n(w)}" height="${n(w / 2)}" rx="1" fill="${CONFETTI[i % CONFETTI.length]}">` +
      `<animateTransform attributeName="transform" type="rotate" values="0;360" dur="${n(0.7 + hash(i + 5200) * 0.9)}s" begin="${since(e)}" repeatCount="indefinite"/></rect></g>`
  }
  if (!words) return out
  // Round the banner, as wordsMarkup sets it.
  const k = view.k
  const { x: mid, y: base, size } = bannerAt(words)
  const half = textWidth(words, size) / 2
  out += `<ellipse cx="${n(mid)}" cy="${n(base - size * 0.4)}" rx="${n(half + 90 * k)}" ry="${n(size * 1.7)}" fill="url(#pg-ffd166)" opacity="0.5"><animate attributeName="opacity" values="0.35;0.6;0.35" dur="1.6s" begin="${since(e)}" repeatCount="indefinite"/></ellipse>`
  ;[-1, 0, 1].forEach((side, i) => {
    const x = mid + side * (half + 26 * k)
    const y = side === 0 ? base - size * 1.45 : base - size * 0.36
    const scale = (side === 0 ? 2.6 : 2.1) * k
    out +=
      `<g transform="translate(${n(x)} ${n(y)})"><g transform="scale(0)">` +
      `<animateTransform attributeName="transform" type="scale" values="0;${n(scale * 1.3)};${n(scale)}" keyTimes="0;0.6;1" dur="0.5s" begin="${since(e, 0.15 * i)}" fill="freeze"/>` +
      `<polygon points="${STAR}" fill="#ffd166" stroke="#7a4a00" stroke-width="0.9" stroke-linejoin="round"/></g></g>`
  })

  return out
}

/** A stock round drawn around 0,0 in picture units, pointing along +x. */
function stockLook(ammo: Ammo, color: number): string {
  const c = hexColor(color)
  switch (ammo) {
    case 'bullet':
      return `<path d="M-26 0H-4" stroke="${c}" stroke-width="3" stroke-linecap="round" opacity="0.5"/><rect x="-7" y="-3" width="15" height="6" rx="3" fill="${c}" stroke="#2b1d08" stroke-width="1.2"/>`
    case 'laser':
      return `<path d="M-30 0H6" stroke="${c}" stroke-width="7" stroke-linecap="round" opacity="0.45"/><path d="M-28 0H4" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>`
    case 'water':
      return `<circle r="5.5" fill="${c}"/><circle cx="-1.8" cy="-1.8" r="1.7" fill="#ffffff" opacity="0.7"/>`
    case 'fire':
      return `<circle r="15" fill="${tinted('k', color)}"/>`
    case 'spike':
      return `<path d="M13 0L-13 -3L-10 0L-13 3Z" fill="${c}" stroke="#1b1b2b" stroke-width="1.2" stroke-linejoin="round"/>`
    case 'ball':
      return `<circle r="8" fill="${tinted('l', color)}" stroke="#1b1b2b" stroke-width="1.8"/><circle cx="-2.8" cy="-2.8" r="1.8" fill="#ffffff" opacity="0.7"/>`
    case 'note':
      return `<ellipse cx="-3" cy="5" rx="5" ry="3.6" transform="rotate(-20 -3 5)" fill="${c}" stroke="#1b1b2b" stroke-width="1"/><path d="M1.6 4V-11L9 -7" stroke="${c}" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
    case 'star':
      return `<polygon points="${STAR}" fill="${c}" stroke="#ffffff" stroke-width="1" stroke-linejoin="round"/>`
    case 'bubble':
      return `<circle r="9" fill="${c}" fill-opacity="0.15" stroke="${c}" stroke-width="1.8"/><path d="M-5 -3A6 6 0 0 1 -1 -6.4" stroke="#ffffff" stroke-width="1.8" fill="none" stroke-linecap="round"/>`
    case 'gas':
      return `<g fill="${tinted('s', color)}" opacity="0.55"><circle r="17"/><circle cx="10" cy="-7" r="13"/><circle cx="-10" cy="6" r="14"/></g>`
    case 'zap':
      return `<path d="${ZAG}" stroke="${c}" stroke-width="6" fill="none" stroke-linejoin="round" stroke-linecap="round" opacity="0.55"/><path d="${ZAG}" stroke="#ffffff" stroke-width="2.5" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`
  }
}

/** How much bigger than life a round is drawn: a small one at least half a meter long, to be seen. */
function roundZoom(r: Round): number {
  return Math.max(1, 0.45 / Math.max(r.width, r.height, 0.01))
}

/** The ids of the rounds' own drawings in one picture, by drawing. */
type RoundIds = Map<string, string>

/** Each drawing among `rounds` defined once, centered on 0,0 at its drawn size, for each round to use. */
function roundDefs(rounds: Round[]): { defs: string; ids: RoundIds } {
  const ids: RoundIds = new Map()
  let defs = ''
  for (const r of rounds) {
    if (!r.art || ids.has(r.art)) continue
    const id = `pd-round-${ids.size}`
    ids.set(r.art, id)
    const k = (S / 100) * roundZoom(r)
    defs += `<g id="${id}" transform="scale(${n(k)}) translate(${n(-r.width * 50)} ${n(-r.height * 50)})">${r.art}</g>`
  }

  return { defs: defs ? `<defs>${defs}</defs>` : '', ids }
}

/** A round around 0,0, pointing along +x: the Forge's drawing of it, a stock one, or a plain shape in its color. */
function roundLook(r: Round, color: number, ids: RoundIds): string {
  const id = r.art ? ids.get(r.art) : undefined
  if (id) return `<use href="#${id}"/>`
  const c = hexColor(color)
  if (r.look) return stockLook(r.look, color)
  const z = roundZoom(r) * S
  const w = r.width * z
  const h = r.height * z

  return `<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(Math.min(w, h) / 2)}" fill="${c}" stroke="#1b1b2b" stroke-width="1.2"/>`
}

/** The streak a round leaves, along -x from 0,0: as long as a twentieth of a second of its flight. */
function trailLook(r: Round): string {
  if (!r.trail) return ''
  const len = Math.min(70, r.speed * 0.05 * S)
  const w = Math.max(2, Math.min(10, Math.max(r.width, r.height) * roundZoom(r) * S * 0.5))

  return [0.55, 0.3, 0.12]
    .map((o, i) => `<path d="M${n((-len * i) / 3)} 0H${n((-len * (i + 1)) / 3)}" stroke="${r.trail}" stroke-width="${n(w * (1 - i * 0.25))}" stroke-linecap="round" opacity="${o}"/>`)
    .join('')
}

/** The way a round heads on the picture, in degrees. */
export function heading(vx: number, vy: number): number {
  return (-Math.atan2(vy, vx) * 180) / Math.PI
}

/** A round as it is now, for a still frame. */
function drawPellet(p: Pellet, ids: RoundIds): string {
  const r = p.round
  const t = Math.min(1, p.age / r.life)
  const head = heading(p.vx, p.vy)
  const deg = r.turn === 'point' ? head : r.turn === 'spin' ? (p.age * 600) % 360 : 0
  const puff = r.fade ? ` scale(${n(1 + 1.2 * t)})` : ''
  const fade = r.fade ? ` opacity="${n(1 - t * t)}"` : ''
  const at = `translate(${n(sx(p.x))} ${n(sy(p.y))})`
  const trail = r.trail ? `<g transform="${at} rotate(${n(head)})">${trailLook(r)}</g>` : ''

  return `${trail}<g transform="${at} rotate(${n(deg)})${puff}"${fade}>${roundLook(r, p.color, ids)}</g>`
}

// ---------------------------------------------------------------------------
// Particles, blasts, points won and the shot's path, as they are at a moment

/** How far through its life a particle is, 0 to 1. */
function aged(p: Particle): number {
  return Math.max(0, Math.min(1, 1 - p.life / p.max))
}

/** How much wider than its size a puff of smoke is drawn: soft, it fades out toward its edge. */
const SOFT = 1.4
/** How much wider a spark is drawn: a hot point in its own glow. */
const GLOW = 2.3

/** What a bug feels, as it shows over its head: a heart, or a mark of fright. */
function feeling(p: Particle): string {
  const u = p.size * S
  const at = (pts: number[]) => pts.map(v => n(v * u)).join(' ')
  if (p.kind === 'heart') return `M0 ${at([0.5])}C${at([-0.9, -0.05, -0.45, -0.7, 0, -0.25])}C${at([0.45, -0.7, 0.9, -0.05, 0, 0.5])}Z`

  return `M${at([-0.16, -0.7])}L${at([0.16, -0.7])}L${at([0.07, 0.12])}L${at([-0.07, 0.12])}ZM${at([-0.13, 0.28])}H${at([0.13])}V${at([0.54])}H${at([-0.13])}Z`
}

/** A particle around 0,0 as it looks `k` of the way through its life, `spun` degrees round. */
function particleLook(p: Particle, k: number, spun: number): string {
  if (p.kind === 'smoke') return `<circle r="${n(p.size * S * 0.5 * SOFT * (1 + 1.2 * k))}" fill="${tinted('s', p.color)}" opacity="${n(0.5 * (1 - k))}"/>`
  if (p.kind === 'heart' || p.kind === 'fright') return `<path d="${feeling(p)}" fill="${hexColor(p.color)}" stroke="#2a1020" stroke-width="1.2" paint-order="stroke" opacity="${n(Math.min(1, (1 - k) * 3))}"/>`
  if (p.kind === 'chunk') {
    const w = p.size * S
    const h = w * 0.6

    return `<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" rx="1" fill="${hexColor(p.color)}" stroke="#1b1b2b" stroke-width="0.8" transform="rotate(${n(spun)})" opacity="${n(Math.min(1, (1 - k) * 4))}"/>`
  }
  const r = Math.max(1.1, p.size * S * 0.6 * (1 - 0.4 * k))

  return `<circle r="${n(r * GLOW)}" fill="${tinted('k', p.color)}" opacity="${n(Math.min(1, (1 - k) * 2.2))}"/>`
}

function drawParticle(p: Particle): string {
  const age = p.max - p.life

  return `<g transform="translate(${n(sx(p.x))} ${n(sy(p.y))})">${particleLook(p, aged(p), (-p.spin * age * 180) / Math.PI)}</g>`
}

/** Points won, outlined dark so they read on anything. */
function scoreText(text: string, color: number): string {
  return `<text text-anchor="middle" font-size="21" stroke="#1b1030" stroke-width="4.5" stroke-linejoin="round" paint-order="stroke" font-weight="800" fill="${hexColor(color)}">${esc(text)}</text>`
}

/** How far a blast's light reaches, and how much wider than its lobes its fireball is drawn (soft, it fades out at its edge). */
const LIGHT = 2.4
const BALL = 1.3

/**
 * A fireball's lobes: five blobs round a bright core, each from its first
 * radius to its last over the blast, as fractions of the blast's radius.
 */
const LOBES: [number, number, number, number][] = [0, 1, 2, 3, 4].map(i => {
  const a = (i * 2 * Math.PI) / 5 + 0.4

  return [Math.cos(a) * 0.28, Math.sin(a) * 0.24 - 0.05, 0.22 + (i % 2) * 0.06, 0.42 + (i % 3) * 0.06]
})

/** A blast and points won as they are `t` seconds in, for a still frame. */
function drawEffectNow(fx: Effect): string {
  const cx = n(sx(fx.x))
  const cy = n(sy(fx.y))
  const k = Math.min(1, fx.t / fx.life)
  if (fx.kind === 'blast') {
    const R = fx.r * S
    const hold = k < 0.35 ? 0.9 - (0.2 * k) / 0.35 : (0.7 * (1 - k)) / 0.65
    // Its light thrown wide round it, the fireball's lobes, and its white-hot heart.
    let out = `<circle cx="${cx}" cy="${cy}" r="${n(R * LIGHT)}" fill="url(#pg-ff9a3a)" opacity="${n(Math.max(0, 1 - k * 1.4))}"/>`
    out += `<g transform="translate(${cx} ${cy})" opacity="${n(hold)}">`
    for (const [dx, dy, r0, r1] of LOBES) out += `<circle cx="${n(dx * R * (1 + k))}" cy="${n(dy * R * (1 + k))}" r="${n(R * (r0 + (r1 - r0) * k) * BALL)}" fill="url(#pd-fireball)"/>`
    out += `<circle r="${n(R * (0.3 + 0.2 * k) * BALL)}" fill="url(#pd-fireball)"/><circle r="${n(R * (0.16 + 0.1 * k))}" fill="#fff1a8" opacity="${n(Math.max(0, 1 - k * 1.8))}"/></g>`
    if (fx.t < 0.14) out += `<circle cx="${cx}" cy="${cy}" r="${n(R * 0.45)}" fill="#ffffff" opacity="${n(0.9 * (1 - fx.t / 0.14))}"/>`

    return out
  }
  if (fx.kind === 'score') {
    const fade = k < 0.6 ? 1 : (1 - k) / 0.4

    return `<g transform="translate(${cx} ${n(sy(fx.y + RISE * k))})" opacity="${n(fade)}">${scoreText(fx.text ?? '', fx.color)}</g>`
  }

  return ''
}

/** The shot's path: a dot every other tick, big and small by turns, as it flew. */
function pathDot(i: number, x: number, y: number, opacity = 0.75): string {
  return `<circle cx="${n(sx(x))}" cy="${n(sy(y))}" r="${i % 4 === 0 ? 4 : 2.6}" fill="#ffffff" opacity="${opacity}"/>`
}

/** The last shot's path; between shots dimmed, so the next one's aim reads over it. */
function drawPath(g: Game): string {
  const opacity = g.phase === 'flying' ? 0.75 : 0.35
  let out = ''
  for (let i = 2; i < g.path.length; i += 2) out += pathDot(i, g.path[i]!.x, g.path[i]!.y, opacity)

  return out
}

// ---------------------------------------------------------------------------
// The frame

/**
 * `arc`: draw the aim's arc here. On the desktop the game module draws it
 * under the pointer instead, as the frames trail the pointer. `from`: where
 * the pouch was in the frame before, for the sling to glide from it to where
 * it is now over `glide` ms, so frames a pane draws ten times a second move
 * it smoothly. `fresh`: ms since the level was first shown.
 */
type Detail = { art: number; particles: boolean; arc: boolean; from: { x: number; y: number } | null; glide: number; fresh: number; lite?: boolean }

/** The band across an empty launcher. */
function drawEmptyBand(): string {
  const d = `M${n(sx(TIP_L.x))} ${n(sy(TIP_L.y))}Q${n(sx(LAUNCHER_X))} ${n(sy(TIP_L.y - 0.25))} ${n(sx(TIP_R.x))} ${n(sy(TIP_R.y))}`

  return (
    `<path d="${d}" stroke="#1c1108" stroke-width="7" fill="none" stroke-linecap="round"/><path d="${d}" stroke="#e8b67a" stroke-width="4" fill="none" stroke-linecap="round"/>` +
    `<path d="${d}" stroke="#ffe7c2" stroke-width="1.1" fill="none" stroke-linecap="round" opacity="0.55" transform="translate(0 -1)"/>`
  )
}

/** How wide a run of text is drawn, near enough, at this size: what lays the words out. */
const textWidth = (text: string, size: number) => text.length * size * 0.56

/**
 * The bar along the top: level, shots, bugs, score, laid out left to right
 * at the view's size of type. On a narrow picture the name goes first, then
 * the best score, then the level's title, to keep the rest on one line.
 */
export function hudMarkup(g: Game): string {
  const k = view.k
  const bugs = bugsLeft(g)
  const best = Math.max(g.best, g.score)
  const gap = 26 * k
  const shotsW = (50 + g.maxShots * 15) * k
  const bugsW = textWidth(`Bugs ${bugs}`, 15 * k)
  let level = `Level ${g.level}: ${g.title}`
  let withBest = true
  const scoreW = () => textWidth(withBest ? `Score ${g.score}  Best ${best}` : `Score ${g.score}`, 15 * k)
  const room = () => VIEW_W - 28 * k - textWidth(level, 15 * k) - shotsW - bugsW - scoreW() - 2 * gap
  const brandW = textWidth('PROMPT & DESTROY', 16 * k) + 16 * k + gap
  const brand = room() >= brandW
  if (!brand && room() < 0) withBest = false
  if (!brand && room() < 0) level = `Level ${g.level}`

  const y = n(23 * k)
  let x = 14 * k
  // A dark glass bar, ruled underneath in the game's fire; the name lit in it.
  let out = `<rect x="0" y="0" width="${VIEW_W}" height="${n(34 * k)}" fill="url(#pd-bar)"/><rect x="0" y="${n(34 * k)}" width="${VIEW_W}" height="${n(2 * k)}" fill="url(#pd-rule)"/>`
  if (brand) {
    out += `<text x="${n(x)}" y="${y}" font-size="${n(16 * k)}" font-weight="800" fill="url(#pd-brand)" letter-spacing="1">PROMPT &amp; DESTROY</text>`
    x += brandW
  }
  out += `<text x="${n(x)}" y="${y}" font-size="${n(15 * k)}" fill="#e6ecff">${esc(level)}</text>`
  x += textWidth(level, 15 * k) + gap
  out += `<text x="${n(x)}" y="${y}" font-size="${n(13 * k)}" fill="#9aa5c4">Shots</text>`
  for (let i = 0; i < g.maxShots; i++) {
    const cx = n(x + (50 + i * 15) * k)
    out +=
      i < g.shots
        ? `<circle cx="${cx}" cy="${n(17 * k)}" r="${n(5.5 * k)}" fill="url(#pd-coin)" stroke="#7a4a00" stroke-width="${n(1.2 * k)}"/>`
        : `<circle cx="${cx}" cy="${n(17 * k)}" r="${n(5 * k)}" fill="#ffd166" fill-opacity="0.08" stroke="#ffd166" stroke-width="${n(1.5 * k)}" stroke-opacity="0.45"/>`
  }
  x += shotsW
  out += `<text x="${n(x)}" y="${y}" font-size="${n(15 * k)}" fill="#e6ecff">Bugs <tspan fill="#d68ae6" font-weight="700">${bugs}</tspan></text>`
  out +=
    `<text x="${n(VIEW_W - 14 * k)}" y="${y}" font-size="${n(15 * k)}" fill="#e6ecff" text-anchor="end">Score <tspan font-weight="700">${g.score}</tspan>` +
    (withBest ? `  <tspan fill="#9aa5c4">Best ${best}</tspan>` : '') +
    `</text>`

  return out
}

function frame(g: Game, detail: Detail): string {
  const parts: string[] = []
  const pouch = pouchPosition(g)

  // The sling: drawn where the pouch is, gliding there from where it was.
  const from = detail.from && Math.hypot(detail.from.x - pouch.x, detail.from.y - pouch.y) > 0.01 ? detail.from : null
  const dur = `${detail.glide / 1000}s" begin="${since(0)}`
  const band = (tip: { x: number; y: number }, color: string) => {
    const to = `M${n(sx(tip.x))} ${n(sy(tip.y))}L${n(sx(pouch.x))} ${n(sy(pouch.y))}`
    const glide = from ? `<animate attributeName="d" from="M${n(sx(tip.x))} ${n(sy(tip.y))}L${n(sx(from.x))} ${n(sy(from.y))}" to="${to}" dur="${dur}" fill="freeze"/>` : ''

    return (
      `<path d="${to}" stroke="#1c1108" stroke-width="8" stroke-linecap="round">${glide}</path><path d="${to}" stroke="${color}" stroke-width="4.5" stroke-linecap="round">${glide}</path>` +
      `<path d="${to}" stroke="#ffe7c2" stroke-width="1.2" stroke-linecap="round" opacity="0.55" transform="translate(0 -1.2)">${glide}</path>`
    )
  }
  if (!g.loaded) parts.push(drawEmptyBand())
  else parts.push(band(TIP_L, '#b98448'))

  // What the bugs watch: the shot in flight, else the pouch.
  const flying = g.bodies.find(b => b.kind === 'shot' && !b.shard)
  const look = flying ? { x: flying.x, y: flying.y } : g.loaded ? pouch : null
  // (What is in the pouch before what has been flung, the last of that first.)
  const drawn = artDefs([g.loaded, ...g.bodies.filter(b => b.kind === 'shot' && !b.shard).map(b => b.spec).reverse()], detail.art)
  const ready = g.phase === 'flying' && !g.abilityUsed && g.activeAbility !== 'none'
  parts.push(drawn.defs, elementDefs(g.bodies.map(elementCode)), bugDefs(g.bodies))
  let shadows = ''
  for (const b of g.bodies) if (b.kind === 'block' || b.kind === 'shot') shadows += groundShadow(b, b.x, b.y, b.a)
  parts.push(shadows, drawPath(g))
  for (const b of g.bodies) {
    // (The land and the machines on it are drawn with the place: see `worksMarkup`.)
    if (b.kind === 'ground' || b.kind === 'machine') continue
    if (b.kind === 'block') parts.push(drawBlock(b, detail.lite))
    else if (b.kind === 'bug') parts.push(bugShadow(b), g.phase === 'lost' ? hopping(b, drawBug(b, look)) : drawBug(b, look))
    else {
      parts.push(drawShot(g, b, !!b.spec && drawn.has.has(b.spec.art), ready && b === flying))
    }
  }
  for (const j of g.joints) {
    if (j.hinge) continue
    const p = jointAnchor(j)
    parts.push(
      `<circle cx="${n(sx(p.x))}" cy="${n(sy(p.y))}" r="6" fill="#9be564" stroke="#4f8a2a" stroke-width="1.5"/>`,
      `<circle cx="${n(sx(p.x) + 3)}" cy="${n(sy(p.y) + 7)}" r="2.6" fill="#9be564"/>`,
    )
  }

  if (g.loaded) {
    const spec = g.loaded
    const info = shapeOf(spec)
    const color = visible(parseColor(spec.color))
    // The whole arc in bold dots, outlined against sky and towers alike,
    // fading a little toward a target ring where it first hits.
    const arc = detail.arc ? trajectory(g) : { points: [], hit: null }
    const count = arc.points.length
    arc.points.forEach((p, i) => {
      const t = count > 1 ? i / (count - 1) : 0
      parts.push(
        `<circle cx="${n(sx(p.x))}" cy="${n(sy(p.y))}" r="${n(5 - t * 2)}" fill="#ffffff" stroke="#0b1026" stroke-width="1.5" opacity="${n(0.95 - t * 0.4)}"/>`,
      )
    })
    if (arc.hit) {
      const hx = n(sx(arc.hit.x))
      const hy = n(sy(arc.hit.y))
      parts.push(
        `<circle cx="${hx}" cy="${hy}" r="13" fill="none" stroke="#0b1026" stroke-width="6" opacity="0.6"/>`,
        `<circle cx="${hx}" cy="${hy}" r="13" fill="none" stroke="#ff8a3d" stroke-width="3"/>`,
        `<path d="M${hx} ${n(sy(arc.hit.y) - 19)}v12M${hx} ${n(sy(arc.hit.y) + 7)}v12M${n(sx(arc.hit.x) - 19)} ${hy}h12M${n(sx(arc.hit.x) + 7)} ${hy}h12" stroke="#ff8a3d" stroke-width="3" stroke-linecap="round"/>`,
      )
    }
    // Just made: it springs out of the forge in a flash.
    const shown = (g.frame - g.loadedAt) * TICK_S
    const reveal = g.loadedAt >= 0 && shown < REVEAL_S ? revealMarkup(sx(pouch.x), sy(pouch.y), shown, Math.max(info.hw, info.hh) * S) : null
    // The leather pouch behind the shot, the front band over it.
    const offset = from ? `${n(sx(from.x) - sx(pouch.x))} ${n(sy(from.y) - sy(pouch.y))}` : ''
    parts.push(
      reveal?.back ?? '',
      `<g${from ? ` transform="translate(${offset})"` : ''}>` +
        (from ? `<animateTransform attributeName="transform" type="translate" from="${offset}" to="0 0" dur="${dur}" fill="freeze"/>` : '') +
        `<rect x="${n(sx(pouch.x) - 6)}" y="${n(sy(pouch.y) - 7)}" width="12" height="14" rx="3" fill="url(#pd-leather)" stroke="#1c1108" stroke-width="2"/>` +
        `<path d="M${n(sx(pouch.x) - 3)} ${n(sy(pouch.y) - 4.5)}v9M${n(sx(pouch.x) + 3)} ${n(sy(pouch.y) - 4.5)}v9" stroke="#d6a873" stroke-width="0.9" stroke-dasharray="1.6 1.4" opacity="0.8"/>` +
        `<g transform="${place(pouch.x, pouch.y, 0)}"><g>${reveal?.pop ?? ''}${shotLook(spec, info, color, 1, drawn.has.has(spec.art))}</g></g></g>`,
      band(TIP_R, '#e8b67a'),
      reveal?.front ?? '',
    )
  }
  // The Forge at work: its circle over the pouch, timed from when the work began.
  if (g.forge.status === 'forging' && g.forgeSince >= 0 && (g.phase === 'waiting' || g.phase === 'aiming')) {
    parts.push(forgingMarkup(sx(pouch.x), sy(pouch.y), (g.frame - g.forgeSince) * TICK_S))
  }

  for (const fx of g.effects) {
    const life = Math.min(1, fx.t / fx.life)
    if (fx.kind === 'blast' || fx.kind === 'score') parts.push(drawEffectNow(fx))
    else if (fx.kind === 'ring') {
      parts.push(
        `<circle cx="${n(sx(fx.x))}" cy="${n(sy(fx.y))}" r="${n(fx.r * S * (0.25 + 0.75 * life))}" fill="none" stroke="${hexColor(fx.color)}" stroke-width="${n(2 + 7 * (1 - life))}" opacity="${n(1 - life)}"/>`,
      )
    } else if (fx.kind === 'vortex') {
      const { glow, eye } = vortexEye(fx)
      parts.push(`<g transform="translate(${n(sx(fx.x))} ${n(sy(fx.y))})" opacity="${n(1 - life)}">${glow}${vortexArms(fx, fx.t * 7)}${eye}</g>`)
    } else parts.push(lastingNow(fx))
  }

  const rounds = roundDefs(g.pellets.map(p => p.round))
  parts.push(rounds.defs)
  for (const p of g.pellets) parts.push(drawPellet(p, rounds.ids))

  if (detail.particles) for (const p of g.particles) parts.push(drawParticle(p))

  if (g.phase === 'won' && g.endedAt >= 0) parts.push(celebration((g.frame - g.endedAt) * TICK_S, g.banner?.text ?? null))
  // A level just come to: dark while its scenery loads under this, then there.
  if (detail.fresh < DAWN_MS) {
    parts.push(
      `<rect width="${VIEW_W}" height="${VIEW_H}" fill="#060a18"><animate attributeName="opacity" values="1;1;0" keyTimes="0;0.35;1" dur="${DAWN_MS / 1000}s" begin="${since(detail.fresh / 1000)}" fill="freeze"/></rect>`,
    )
  }
  parts.push(hudMarkup(g), wordsMarkup(g, true))

  return svgDoc(withPaints(parts.join('')))
}

/** A whole document; `fill`ing its box, as one drawn in a frame of its own must. */
function svgDoc(body: string, fill = false): string {
  const size = fill ? 'width="100%" height="100%"' : `width="${VIEW_W}" height="${VIEW_H}"`

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" ${size} font-family="${FONT}">${body}</svg>`
}

/** A bolt of lightning from x, y to x2, y2: jagged the same way each time it is drawn, a glow round a white-hot core. */
function boltLook(fx: Effect): string {
  const x0 = sx(fx.x)
  const y0 = sy(fx.y)
  const x1 = sx(fx.x2 ?? fx.x)
  const y1 = sy(fx.y2 ?? fx.y)
  const len = Math.hypot(x1 - x0, y1 - y0) || 1
  const ax = -(y1 - y0) / len
  const ay = (x1 - x0) / len
  const steps = Math.max(3, Math.round(len / 30))
  const seed = Math.round(fx.x * 97 + fx.y * 31)
  let d = `M${n(x0)} ${n(y0)}`
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const jag = (hash(seed + i) - 0.5) * 34
    d += `L${n(x0 + (x1 - x0) * t + ax * jag)} ${n(y0 + (y1 - y0) * t + ay * jag)}`
  }
  d += `L${n(x1)} ${n(y1)}`

  return (
    `<path d="${d}" stroke="${hexColor(fx.color)}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round" fill="none" opacity="0.4"/>` +
    `<path d="${d}" stroke="#ffffff" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" fill="none"/>` +
    `<circle cx="${n(x1)}" cy="${n(y1)}" r="22" fill="url(#pg-fff6b0)"/>`
  )
}

/** The ground quaking: slabs of it heaved up, highest where it began, jolting each in its own time, in the dust they throw. */
function quakeLook(fx: Effect, jolting: boolean): string {
  const foot = n(sy(0) + 3)
  const many = Math.max(9, Math.min(23, Math.round(fx.r * 3)))
  let dust = ''
  let slabs = ''
  for (let i = 0; i < many; i++) {
    const dx = ((i + 0.5) / many) * 2 - 1
    const deep = 1 - dx * dx
    const roll = hash(i + Math.round(fx.x * 13))
    const x = sx(fx.x + dx * fx.r) + (roll - 0.5) * 8
    const w = 9 + 9 * roll
    const h = (9 + 30 * (fx.power ?? 0.5)) * (0.35 + 0.65 * deep) * (0.55 + 0.75 * roll)
    const lean = dx * 12 + (roll - 0.5) * 10
    const jolt = jolting ? `<animateTransform attributeName="transform" type="scale" values="1 0.35;1 1;1 0.6;1 1.15;1 0.35" dur="${n(0.3 + 0.2 * roll)}s" begin="${n(-roll)}s" repeatCount="indefinite"/>` : ''
    slabs += `<g transform="translate(${n(x)} ${foot})"><path d="M${n(-w)} 0L${n(lean - w * 0.35)} ${n(-h)}L${n(lean + w * 0.45)} ${n(-h * 0.74)}L${n(w)} 0Z" fill="url(#pd-slab)" stroke="#1f150c" stroke-width="1.8" stroke-linejoin="round">${jolt}</path></g>`
    if (i % 3 === 1) dust += `<ellipse cx="${n(x)}" cy="${n(sy(0) - 10 - h * 0.4)}" rx="${n(34 + 26 * roll)}" ry="${n(13 + h * 0.5)}" fill="url(#ps-a8967e)" opacity="0.4"/>`
  }

  return dust + slabs
}

/** A column of light lifting what is in it, from the ground to the sky, rings of it rising. */
function liftLook(fx: Effect, rising: boolean): string {
  const x = sx(fx.x - fx.r)
  const w = fx.r * 2 * S
  const top = sy(WORLD_H)
  const foot = sy(0)
  let rings = ''
  for (const k of [0, 0.33, 0.66]) {
    const cy = foot - (foot - top) * (0.15 + 0.6 * k)
    const ring = (y: number) => `<ellipse cx="${n(x + w / 2)}" cy="${n(y)}" rx="${n(w * 0.42)}" ry="${n(w * 0.09)}" fill="none" stroke="#e8fdff" stroke-width="2.5" opacity="0.55"`
    rings += rising
      ? `${ring(foot)}><animate attributeName="cy" values="${n(foot)};${n(top + 40)}" dur="1.2s" begin="${-k * 1.2}s" repeatCount="indefinite"/></ellipse>`
      : `${ring(cy)}/>`
  }

  // Its foot aglow on the ground it lifts from.
  const glow = `<ellipse cx="${n(x + w / 2)}" cy="${n(foot)}" rx="${n(w * 0.55)}" ry="${n(w * 0.14)}" fill="url(#ps-b9f6ff)" opacity="0.7"/>`

  return `${glow}<rect x="${n(x - w * 0.06)}" y="${n(top)}" width="${n(w * 1.12)}" height="${n(foot - top)}" fill="url(#pd-lift)"/>${rings}`
}

/** A twister in its own frame, its foot at 0, 0: turning bands of wind one over another, a rope low down and flaring up into cloud, swaying; dust and bits of the ground whirled round its foot. */
function twisterLook(fx: Effect, whirling: boolean): string {
  const H = (3.5 + 4 * (fx.power ?? 0.5)) * S
  const foot = 0.22 * S
  const mouth = (fx.r + 0.6) * S
  const wide = (k: number) => foot + (mouth - foot) * (0.55 * k + 0.45 * k * k * k)
  const turning = (len: number, dur: number) => (whirling ? `<animate attributeName="stroke-dashoffset" values="${n(len)};0" dur="${n(dur)}s" repeatCount="indefinite"/>` : '')
  const cloud = (dx: number, dy: number, rx: number, tone: string, o: number) => `<ellipse cx="${n(dx * mouth)}" cy="${n(-H + dy * mouth)}" rx="${n(rx * mouth)}" ry="${n(rx * mouth * 0.34)}" fill="url(#ps-${tone})" opacity="${o}"/>`
  let bands = ''
  const many = 8
  for (let i = many; i >= 1; i--) {
    const k = i / many
    const rx = wide(k)
    const ry = rx * 0.24
    // Each sways a little after the one under it, so that it snakes.
    const sway = whirling ? `<animateTransform attributeName="transform" type="translate" values="0 0;${n(3 + 7 * k)} 0;0 0;${n(-3 - 7 * k)} 0;0 0" dur="1.3s" begin="${n(-0.15 * i)}s" repeatCount="indefinite"/>` : ''
    const front = Math.PI * rx * 0.62
    bands +=
      `<g>${sway}<ellipse cy="${n(-H * k)}" rx="${n(rx)}" ry="${n(ry + (H / many) * 0.62)}" fill="url(#pd-funnel)"/>` +
      `<path d="M${n(-rx)} ${n(-H * k)}A${n(rx)} ${n(ry)} 0 0 0 ${n(rx)} ${n(-H * k)}" fill="none" stroke="#ffffff" stroke-width="${n(1.8 + 2.2 * k)}" stroke-linecap="round" stroke-dasharray="${n(front * 0.42)} ${n(front * 0.2)} ${n(front * 0.12)} ${n(front * 0.26)}" opacity="0.62">${turning(front, 0.34 + 0.05 * i)}</path></g>`
  }
  const bits = (rx: number, up: number, size: number, tone: string, dur: number) => `<ellipse cy="${n(-up)}" rx="${n(rx)}" ry="${n(rx * 0.22)}" fill="none" stroke="${tone}" stroke-width="${size}" stroke-linecap="round" stroke-dasharray=".1 ${n(rx * 0.62)}">${turning(rx * 0.62 + 0.1, dur)}</ellipse>`

  return (
    cloud(0, 0.02, 1.35, '8e9bb0', 0.75) +
    bands +
    cloud(-0.35, -0.1, 0.8, 'dfe6f0', 0.55) +
    cloud(0.5, 0, 0.62, 'c4cedc', 0.5) +
    `<ellipse cy="-6" rx="${n(foot * 5)}" ry="17" fill="url(#ps-b7a78c)" opacity="0.75"/>` +
    bits(foot * 3.4, 9, 6, '#4b3a28', 0.22) +
    bits(wide(0.3) * 1.35, H * 0.27, 5, '#5f4a34', 0.3)
  )
}

/** A wave in its own frame, its front at 0, 0 on the ground, rolling right: its back running down to nothing behind it, curling over at its crest in foam and spray. */
function waveLook(fx: Effect): string {
  const h = fx.r * S
  const m = S
  const at = (x: number, y: number) => `${n(x * m)} ${n(-y * h)}`
  const isWater = !(fx.gives && fx.gives.wet < 0.3)
  const foam = isWater ? '#ffffff' : hexColor(mix(fx.color, 0xffffff, 0.72))
  const body = `M${at(-3.6, 0)}C${at(-2.6, 0.08)} ${at(-1.8, 0.72)} ${at(-0.6, 0.98)}Q${at(0.32, 1.14)} ${at(0.56, 0.7)}Q${at(0.2, 0.84)} ${at(0.04, 0.52)}Q${at(-0.04, 0.22)} ${at(0.28, 0)}Z`
  // Blobs of foam along the crest and at the lip, the biggest where it breaks; spray flung off over it.
  const blobs = ([[-1.5, 0.7, 4], [-1.15, 0.83, 5.5], [-0.78, 0.95, 6.5], [-0.38, 1.02, 7.5], [0.02, 1.03, 8.5], [0.36, 0.93, 8], [0.56, 0.73, 6.5], [0.5, 0.57, 4]] as const).map(([x, y, r]) => `<circle cx="${n(x * m)}" cy="${n(-y * h)}" r="${r}"/>`).join('')
  const spray = dots(([[-1, 1.12], [-0.45, 1.3], [0.1, 1.38], [0.5, 1.2], [0.84, 0.98], [0.82, 0.6], [0.3, 1.24]] as const).map(([x, y]) => [x * m, -y * h]))

  return (
    `<path d="${body}" fill="${isWater ? 'url(#pd-water)' : hexColor(fx.color)}" stroke="${isWater ? '#0c3d80' : hexColor(shade(fx.color, 0.45))}" stroke-width="2" stroke-linejoin="round" opacity="0.94"/>` +
    // The hollow under the lip in shade, and the light running up its back.
    `<path d="M${at(0.04, 0.52)}Q${at(0.2, 0.84)} ${at(0.56, 0.7)}Q${at(0.1, 1)} ${at(-0.3, 0.66)}Q${at(-0.42, 0.3)} ${at(0.28, 0)}Q${at(-0.04, 0.22)} ${at(0.04, 0.52)}Z" fill="#04173a" opacity="0.28"/>` +
    `<path d="M${at(-2.7, 0.14)}Q${at(-1.7, 0.5)} ${at(-0.75, 0.8)}M${at(-2.1, 0.12)}Q${at(-1.2, 0.36)} ${at(-0.5, 0.6)}M${at(-1.4, 0.1)}Q${at(-0.8, 0.22)} ${at(-0.4, 0.36)}" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity="0.38"/>` +
    `<g fill="${foam}">${blobs}<ellipse cx="${n(0.2 * m)}" cy="-3" rx="${n(0.55 * m)}" ry="6" opacity="0.8"/></g>` +
    `<path d="${spray}" stroke="${foam}" stroke-width="4.5" stroke-linecap="round" opacity="0.9"/>`
  )
}

/** A lightning bolt, the ground quaking, a lifting column, a twister or a wave, as it is `t` seconds in, for a still frame. */
function lastingNow(fx: Effect): string {
  const k = Math.min(1, fx.t / fx.life)
  const fadeIn = Math.min(1, fx.t / 0.12)
  const fadeOut = Math.min(1, (fx.life - fx.t) / 0.25)
  const ground = (look: string, flip = false) => `<g transform="translate(${n(sx(fx.x))} ${n(sy(0))})${flip ? ' scale(-1 1)' : ''}" opacity="${n(fadeIn * fadeOut)}">${look}</g>`
  if (fx.kind === 'bolt') return `<g opacity="${n(1 - k)}">${boltLook(fx)}</g>`
  if (fx.kind === 'quake') return `<g opacity="${n(1 - k * k)}">${quakeLook(fx, false)}</g>`
  if (fx.kind === 'lift') return `<g opacity="${n(fadeIn * fadeOut)}">${liftLook(fx, false)}</g>`
  if (fx.kind === 'tornado') return ground(twisterLook(fx, false))
  if (fx.kind === 'wave') return ground(waveLook(fx), (fx.vx ?? 1) < 0)

  return ''
}

/** A smooth line through about where these are, from the first of them to the last. */
function curved(pts: [number, number][]): string {
  const last = pts.length - 1

  return pts.slice(1, last).map(([x, y], i) => {
    const [u, v] = pts[i + 2]!

    return i + 2 === last ? `Q${n(x)} ${n(y)} ${n(u)} ${n(v)}` : `Q${n(x)} ${n(y)} ${n((x + u) / 2)} ${n((y + v) / 2)}`
  }).join('')
}

/** A vortex's arms in its own frame, turned by `turn` radians: light drawn in along spirals, each arm widening to the eye. */
function vortexArms(fx: Effect, turn: number): string {
  let out = ''
  for (let arm = 0; arm < 4; arm++) {
    // One edge of it from the eye out to its tip, the other back, `late` radians behind.
    const edge = (late: number) =>
      [0, 0.12, 0.26, 0.42, 0.6, 0.8, 1].map((k): [number, number] => {
        const ang = (arm * Math.PI) / 2 + k * 3.6 - turn - late * (1 - k)
        const r = (0.12 + k * 0.88) * fx.r * S

        return [Math.cos(ang) * r, Math.sin(ang) * r]
      })
    const out0 = edge(0)
    const back = edge(1.05).reverse()
    out += `<path d="M${n(out0[0]![0])} ${n(out0[0]![1])}${curved(out0)}${curved(back)}Z" fill="${arm % 2 ? '#9b7cff' : '#e6eaff'}" opacity="${arm % 2 ? 0.75 : 0.66}"/>`
  }

  return out
}

/** What a vortex's arms turn in and round: the glow of what falls in, and its eye, black, in a ring of light. */
function vortexEye(fx: Effect): { glow: string; eye: string } {
  const r = 9 + 0.09 * fx.r * S

  return {
    glow: `<circle r="${n(fx.r * S)}" fill="url(#pg-7a5cff)"/>`,
    eye: `<circle r="${n(r * 2.1)}" fill="url(#ps-2a1266)" opacity="0.9"/><circle r="${n(r)}" fill="#04030c" stroke="#e9deff" stroke-width="3.5"/>`,
  }
}

/** How wide words may run at size 1. */
const broad = (words: string) => Math.max(words.length * 0.56, span(words))

/** Where a banner stands and how large: in the middle of the picture, or, where its left has the card, of what is right of that; over the level, where the world's own sky put it, under the bar along the top. */
function bannerAt(words: string): { x: number; y: number; size: number; room: number } {
  const k = view.k
  const from = hasSky(view) ? 0 : sx(LEVEL_LEFT)
  const room = VIEW_W - from - 40 * k
  const size = Math.min(30 * k, room / broad(words))

  return { x: (from + VIEW_W) / 2, y: Math.max(sy(9.4), 34 * k + size * 1.4), size, room }
}

/**
 * The words over the sky and the status line along the foot. `pop`: a banner
 * just gone up springs in, as far into that as it has been up (a still
 * frame's); a flight's recording keeps each banner's markup the same from
 * tick to tick, and springs it in where it shows (`layered`).
 */
export function wordsMarkup(g: Game, pop = false): string {
  const k = view.k
  let out = ''
  if (g.banner) {
    const { x, y, size, room } = bannerAt(g.banner.text)
    const text = `<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}" font-weight="800" text-anchor="middle" fill="url(#pd-gold)" stroke="#0b1026" stroke-width="${n(size / 4.5)}" stroke-linejoin="round" paint-order="stroke">${esc(g.banner.text)}</text>`
    const up = (g.frame - g.banner.from) * TICK_S
    // (Its words over it and under it are there from the first.)
    const by = (words: string | undefined, dy: number, most: number, rest: string) => (words ? `<text x="${n(x)}" y="${n(y + dy * k)}" font-size="${n(Math.min(most * k, room / broad(words)))}" text-anchor="middle" stroke="#0b1026" stroke-width="${n(3.4 * k)}" stroke-linejoin="round" paint-order="stroke" ${rest}>${esc(words)}</text>` : '')
    out += by(g.banner.over?.toUpperCase(), -size - 5, 12, 'font-weight="700" letter-spacing="3" fill="#a9b8ea"') + by(g.banner.under, 26, 15, 'fill="#ffe2a8"')
    out += pop && up < BANNER_POP_S ? popIn(text, since(up)) : text
  }
  const st = statusLine(g, false)
  if (st.text && st.text !== g.banner?.text) {
    const size = Math.min(14 * k, (VIEW_W - 28 * k) / broad(st.text))
    const bar = Math.max(26 * k, size * 1.9)
    out +=
      `<rect x="0" y="${n(VIEW_H - bar)}" width="${VIEW_W}" height="${n(bar)}" fill="url(#pd-bar)"/><rect x="0" y="${n(VIEW_H - bar)}" width="${VIEW_W}" height="${n(1.5 * k)}" fill="#e6ecff" opacity="0.14"/>` +
      `<text x="${n(14 * k)}" y="${n(VIEW_H - bar * 0.3)}" font-size="${n(size)}" fill="${st.color}">${esc(st.text)}</text>`
  }

  return out
}

/** Where a flight's picture has the place it is in put, by `dress`. */
export const SCENE_MARK = '<g id="scene"/>'

/** The most characters an `Svg` may have in all. */
const SOURCE_ROOM = 131_072

/** A place as it is `ms` on the clock, with its life or, for want of room, without. */
function scene(where: Place, ms: number, alive = true): string {
  useClock(ms)

  return placeScene(where) + (alive ? placeLife(where) : '')
}

/**
 * What lies under the frames, whole: the place, and what stands in it as
 * `works` has it (`vector`'s, its loops still to be set), `ms` on the clock.
 */
export function backdrop(v: View = BASE_VIEW, where: Place = 'meadow', works = '', ms = 0): string {
  useView(v)

  return svgDoc(withPaints(scene(where, ms) + timed(works, ms)), true)
}

/** A flight as it was posted, with the place it is in put where it is marked. */
export function dress(svg: string, v: View, where: Place, ms: number): string {
  useView(v)
  // The place's own paints with it, but for those the flight has already.
  const put = (alive: boolean) => {
    const under = scene(where, ms, alive)

    return svg.replace(SCENE_MARK, () => under + paintsFor(under, svg + under))
  }
  const whole = put(true)

  return whole.length <= SOURCE_ROOM ? whole : put(false)
}

/** A level's gates, machines, senses and rock as they stand, their loops marked where they begin and not yet set: the same from frame to frame until one of them changes. */
function worksOf(g: Game): string {
  const codes = g.machines.map(m => g.bodies.find(b => b.id === m.body)).map(b => (b ? elementCode(b) : ''))

  return timeless(() => elementDefs(codes) + worksMarkup(g, b => elementLayers(b, elementCode(b))))
}

/**
 * What moves, drawn as one transparent SVG document to lie over the backdrop,
 * what it shows in words, and the `works` the backdrop under it is to have.
 * `arc`: false where the game module draws the aim's arc itself; `fresh`: ms
 * since the level was first shown, which fades in out of the dark.
 */
export function vector(
  g: Game,
  v: View = BASE_VIEW,
  arc = true,
  from: { x: number; y: number } | null = null,
  glide = 100,
  fresh = Infinity,
): { svg: string; alt: string; works: string } {
  useView(v)
  const works = worksOf(g)
  const room = POST_ROOM - postedLength(works)
  // Past what a post holds, fewer drawings are shown, then blocks are drawn plainer.
  let svg = frame(g, { art: 8, particles: true, arc, from, glide, fresh })
  if (postedLength(svg) > room) svg = frame(g, { art: 2, particles: true, arc, from, glide, fresh })
  if (postedLength(svg) > room) svg = frame(g, { art: 1, particles: false, arc, from, glide, fresh, lite: true })
  if (postedLength(svg) > room) svg = frame(g, { art: 0, particles: false, arc, from, glide, fresh, lite: true })
  const st = statusLine(g, false)

  return {
    svg,
    works,
    alt: `Prompt & Destroy, level ${g.level}: ${g.title}. ${bugsLeft(g)} bugs left, ${g.shots} shots, score ${g.score}. ${st.text}`,
  }
}

// ---------------------------------------------------------------------------
// The Forge's emblem: an anvil with a glowing ingot on it, in the same bold
// cartoon style as the shots. At rest the ingot glows and an ember rises; at
// work the hammer swings down on it and every strike throws sparks.

/** The hammer's pivot, the end of its handle, and how far up it swings, at work and at rest. */
const PIVOT = '62 18'
const RAISED = 38
const RESTING = 24

/** The emblem's box: room over the anvil for the hammer raised. */
export const EMBLEM_BOX = { x: -2, y: -16, w: 68, h: 80 }

export function forgeEmblem(busy: boolean): string {
  const ink = 'stroke="#1b1b2b" stroke-width="2.2" stroke-linejoin="round"'
  const beat = busy ? '0.8s' : '1.8s'
  const glow = busy ? '0.55;1;0.55' : '0.45;0.8;0.45'
  let hammer =
    `<rect x="40" y="15.5" width="24" height="5" rx="2" fill="url(#pe-wood)" ${ink}/>` +
    `<rect x="29" y="9" width="13" height="17" rx="2" fill="url(#pe-steel)" ${ink}/>` +
    `<rect x="31" y="11" width="3" height="13" rx="1" fill="#ffffff" opacity="0.45"/>`
  let sparks = ''
  if (busy) {
    // Down on the ingot a third of the way through each beat, then up again.
    hammer = `<g transform="rotate(${RAISED} ${PIVOT})"><animateTransform attributeName="transform" type="rotate" values="${RAISED} ${PIVOT};0 ${PIVOT};${RAISED} ${PIVOT}" keyTimes="0;0.3;1" dur="${beat}" repeatCount="indefinite"/>${hammer}</g>`
    sparks = [
      [-17, -13, '#ffd166'],
      [-9, -20, '#ffffff'],
      [3, -22, '#ffe066'],
      [14, -15, '#ff8a3d'],
      [-21, -3, '#ff8a3d'],
      [19, -5, '#ffd166'],
    ]
      .map(
        ([dx, dy, c]) =>
          `<circle cx="36" cy="26" r="1.7" fill="${c}" opacity="0">` +
          `<animateTransform attributeName="transform" type="translate" values="0 0;0 0;${dx} ${dy}" keyTimes="0;0.3;1" dur="${beat}" repeatCount="indefinite"/>` +
          `<animate attributeName="opacity" values="0;1;0" keyTimes="0;0.3;1" dur="${beat}" repeatCount="indefinite"/></circle>`,
      )
      .join('')
  } else {
    hammer = `<g transform="rotate(${RESTING} ${PIVOT})">${hammer}</g>`
    sparks = [
      [31, '0s'],
      [42, '-0.9s'],
    ]
      .map(
        ([x, begin]) =>
          `<circle cx="${x}" cy="24" r="1.3" fill="#ffd166" opacity="0">` +
          `<animateTransform attributeName="transform" type="translate" values="0 0;0 -18" dur="1.8s" begin="${begin}" repeatCount="indefinite"/>` +
          `<animate attributeName="opacity" values="0.9;0" dur="1.8s" begin="${begin}" repeatCount="indefinite"/></circle>`,
      )
      .join('')
  }
  const b = EMBLEM_BOX

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x} ${b.y} ${b.w} ${b.h}" width="100%" height="100%">` +
    // Iron lit from above, steel from the left, a wooden handle, and the ingot white-hot at its heart.
    `<defs>${radial('pe-glow', stop(0, '#ffc25a', 0.75) + stop(0.45, '#ff8a3d', 0.28) + stop(1, '#ff8a3d', 0))}` +
    linear('pe-iron', stop(0, '#c6ccd6') + stop(0.45, '#8a929e') + stop(1, '#555c68'), DOWN) +
    linear('pe-steel', stop(0, '#f2f5fa') + stop(0.5, '#b4bccb') + stop(1, '#7c8596'), '') +
    linear('pe-wood', stop(0, '#d49058') + stop(1, '#8a532c'), DOWN) +
    `${linear('pe-ingot', stop(0, '#fff6b0') + stop(0.5, '#ffb020') + stop(1, '#ff5a1a'), DOWN)}</defs>` +
    // The ingot's heat on the dark, brightest at its middle.
    `<g opacity="0.55"><animate attributeName="opacity" values="${glow}" dur="${beat}" repeatCount="indefinite"/>` +
    `<circle cx="36.5" cy="29" r="27" fill="url(#pe-glow)"/></g>` +
    `<path d="M3 35Q12 35 17 32H59V41H49L44 47V51L52 56V61H13V56L21 51V47L18 43Q8 41 3 35Z" fill="url(#pe-iron)" ${ink}/>` +
    `<path d="M18 34H57V36.5H18Z" fill="#ffffff" opacity="0.45"/>` +
    `<path d="M44 47V51L52 56V61H40Z" fill="#000000" opacity="0.22"/>` +
    `<rect x="25" y="26" width="23" height="6" rx="2" fill="url(#pe-ingot)" ${ink}/>` +
    `<rect x="27.5" y="27.3" width="12" height="1.8" rx="0.9" fill="#fffbe0" opacity="0.9"/>` +
    sparks +
    hammer +
    `</svg>`
  )
}

// ---------------------------------------------------------------------------
// The Forge at the sling: a forge circle over the pouch while it works, and
// the thing it made popping out of it in a flash when it is done. Each frame
// on the desktop is a new picture, whose animations would start over; so
// every animation here begins as long ago as the work or the reveal did
// (`since`), and a later frame takes it up exactly where the last left off.

/** How long the reveal of a newly made thing lasts, in seconds. */
export const REVEAL_S = 1

/**
 * The forge circle round the pouch at x, y (pixels), `e` seconds into the
 * Forge's work: a molten core and its heat, two rune rings turning against
 * each other, sparks spiralling in, embers rising, and a white strike on
 * every beat, the beat the emblem's hammer keeps.
 */
export function forgingMarkup(x: number, y: number, e: number): string {
  const loop = (attr: string, values: string, dur: number, at = 0, extra = '') =>
    `<animate attributeName="${attr}" values="${values}" dur="${dur}s" begin="${since(e, at)}" repeatCount="indefinite"${extra}/>`
  const spin = (from: number, to: number, dur: number, at = 0) =>
    `<animateTransform attributeName="transform" type="rotate" from="${from}" to="${to}" dur="${dur}s" begin="${since(e, at)}" repeatCount="indefinite"/>`
  let out = `<g transform="translate(${n(x)} ${n(y)})">`
  out += `<circle r="58" fill="url(#pg-ff8a3d)" opacity="0.8">${loop('r', '50;66;50', 1.6)}</circle>`
  out += `<circle r="34" fill="url(#pg-ffc25a)">${loop('r', '28;38;28', 0.8)}</circle>`
  out += `<g>${spin(0, 360, 4)}<circle r="34" fill="none" stroke="#ffd166" stroke-width="2.4" stroke-dasharray="11 5 2 5" opacity="0.85"/></g>`
  let runes = ''
  for (let i = 0; i < 4; i++) runes += `<path d="M0 -51l4 6l-4 6l-4 -6z" fill="#ff8a3d" transform="rotate(${i * 90 + 45})"/>`
  out += `<g>${spin(0, -360, 7)}<circle r="45" fill="none" stroke="#ff8a3d" stroke-width="1.4" stroke-dasharray="2 8" opacity="0.75"/>${runes}</g>`
  // Sparks drawn in from all round, each swinging a little as it comes.
  for (let i = 0; i < 8; i++) {
    const at = i * 0.15
    const a = i * 45
    out +=
      `<g transform="rotate(${a})">${spin(a, a + 160, 1.2, at)}` +
      `<circle r="${i % 2 ? 2 : 2.8}" fill="${i % 2 ? '#fff1a8' : '#ffd166'}" opacity="0">` +
      `<animateTransform attributeName="transform" type="translate" values="60 0;8 0" dur="1.2s" begin="${since(e, at)}" repeatCount="indefinite"/>` +
      `${loop('opacity', '0;1;1;0', 1.2, at, ' keyTimes="0;0.2;0.8;1"')}</circle></g>`
  }
  for (let i = 0; i < 4; i++) {
    const at = i * 0.4
    out +=
      `<circle cx="${(i - 1.5) * 9}" r="1.8" fill="#ffb347" opacity="0">` +
      `<animateTransform attributeName="transform" type="translate" values="0 -6;${i % 2 ? 5 : -5} -48" dur="1.6s" begin="${since(e, at)}" repeatCount="indefinite"/>` +
      `${loop('opacity', '0;0.9;0', 1.6, at)}</circle>`
  }
  out += `<circle r="10" fill="#ff6a2a">${loop('r', '9;12;9', 0.8)}</circle><circle r="6" fill="#fff1a8">${loop('r', '5;7.5;5', 0.8)}</circle>`
  out +=
    `<circle r="10" fill="none" stroke="#ffffff" stroke-width="3" opacity="0">` +
    `${loop('r', '10;10;36', 0.8, 0, ' keyTimes="0;0.3;1"')}${loop('opacity', '0;0;0.9;0', 0.8, 0, ' keyTimes="0;0.29;0.3;1"')}</circle>`

  return out + '</g>'
}

/**
 * The reveal of a newly made thing at x, y (pixels), `e` seconds in, its
 * look `R` pixels across at most: `back`, a golden halo under it; `front`, a
 * white flash, a shockwave and a ring of sparks over it; `pop`, the
 * animation that springs the thing itself out of the forge's core.
 */
export function revealMarkup(x: number, y: number, e: number, R: number): { back: string; front: string; pop: string } {
  const once = (attr: string, values: string, dur: number, extra = '') =>
    `<animate attributeName="${attr}" values="${values}" dur="${dur}s" begin="${since(e)}" fill="freeze"${extra}/>`
  const at = `transform="translate(${n(x)} ${n(y)})"`
  const back = `<g ${at}><circle r="${n(R * 1.5 + 18)}" fill="url(#pg-ffd166)" opacity="0">${once('opacity', '1;0.45;0', 0.7)}${once('r', `${n(R * 1.5 + 6)};${n(R * 1.5 + 27)}`, 0.7)}</circle></g>`
  let front = `<g ${at}>`
  front += `<circle r="16" fill="#ffffff" opacity="0">${once('opacity', '0.95;0', 0.3)}${once('r', '16;60', 0.3)}</circle>`
  front += `<circle r="12" fill="none" stroke="#ffd166" stroke-width="5" opacity="0">${once('r', '12;78', 0.55)}${once('opacity', '1;0', 0.55)}${once('stroke-width', '5;1', 0.55)}</circle>`
  for (let i = 0; i < 12; i++) {
    const d = 46 + (i % 3) * 12
    front +=
      `<g transform="rotate(${i * 30 + (i % 2) * 12})"><circle r="${i % 2 ? 2 : 2.8}" fill="${i % 3 ? '#ffd166' : '#ffffff'}" opacity="0">` +
      `<animateTransform attributeName="transform" type="translate" values="10 0;${d} 0" dur="0.6s" begin="${since(e)}" fill="freeze"/>${once('opacity', '1;0', 0.6)}</circle></g>`
  }
  front += '</g>'
  const pop = `<animateTransform attributeName="transform" type="scale" values="0.15;1.18;0.94;1" keyTimes="0;0.45;0.75;1" dur="0.5s" begin="${since(e)}" fill="freeze"/>`

  return { back, front, pop }
}

// ---------------------------------------------------------------------------
// The aim's arc in cells, for the game module to draw under the pointer: the
// desktop holds back the pane's drawing while the pointer works over it, so
// an arc in the frames would trail the aim.
// Cells are 8.8 by 20 pixels and placed whole; a braille character's 2 by 4
// dots place a point within one, about 4 pixels apart each way.

/** One cell drawn over the picture: where it sits (row and column) and what it shows. */
export type AimCell = { row: number; col: number; text: string; color: string }

/** Braille dot bits by [column][dot row]. */
const BRAILLE = [
  [0x01, 0x02, 0x04, 0x40],
  [0x08, 0x10, 0x20, 0x80],
]
/** How far down its cell, in pixels, each row of a braille glyph's dots sits. */
const DOT_Y = [4, 8, 12, 16]

/** Dots plotted in pixels over the picture, gathered into braille cells, a color to each. */
function dotPainter() {
  const cells = new Map<number, { row: number; col: number; bits: number; color: string }>()
  const set = (row: number, col: number, dx: number, dy: number, color: string) => {
    if (row < 0 || col < 0) return
    const key = row * 4096 + col
    const cell = cells.get(key) ?? { row, col, bits: 0, color }
    cell.bits |= BRAILLE[dx]![dy]!
    cell.color = color
    cells.set(key, cell)
  }
  const plot = (px: number, py: number, color: string) => {
    const col = Math.floor(px / CELL_W)
    const row = Math.floor(py / CELL_H)
    const dx = px - col * CELL_W < CELL_W / 2 ? 0 : 1
    const dy = Math.max(0, Math.min(3, Math.round((py - row * CELL_H - DOT_Y[0]!) / 4)))
    set(row, col, dx, dy, color)
  }

  return {
    plot,
    cells: (): AimCell[] => [...cells.values()].map(c => ({ row: c.row, col: c.col, text: String.fromCharCode(0x2800 + c.bits), color: c.color })),
  }
}

/** The aim's arc, with a target where it first hits, in cells over the picture of a pane `cols` by `rows`. */
export function aimCells(g: Game, cols: number, rows: number): AimCell[] {
  if (g.phase !== 'aiming' || !g.loaded) return []
  const { W, H, view: v } = pictureSize(cols, rows)
  const toPx = (x: number, y: number) => ({ px: ((x - v.x0) / (v.x1 - v.x0)) * W, py: ((v.y1 - y) / (v.y1 - v.y0)) * H })
  const paint = dotPainter()

  // Each point of the arc two dots, one above the other.
  const arc = trajectory(g)
  for (const pt of arc.points) {
    const p = toPx(pt.x, pt.y)
    paint.plot(p.px, p.py - 2, '#ffffff')
    paint.plot(p.px, p.py + 2, '#ffffff')
  }
  const out = paint.cells()
  if (arc.hit) {
    const p = toPx(arc.hit.x, arc.hit.y)
    out.push({ row: Math.floor(p.py / CELL_H), col: Math.floor(p.px / CELL_W), text: '◎', color: '#ff8a3d' })
  }

  return out
}

// ---------------------------------------------------------------------------
// A shot as one animation: its whole flight, recorded tick by tick
// (replay.ts), drawn once with SMIL and played by the surface at its own
// frame rate, nothing crossing to the hooks module until it lands.

/** One body over a recording: how it looks, and where it was each tick. */
export type Track = {
  body: Body
  /** The tick it appeared, and the tick it broke or left (-1: it lasted). */
  born: number
  died: number
  /** x, y and angle per tick from `born`, in world units. */
  poses: number[]
  /** The ticks it first showed each stage of its knocks, cracks or dents (-1: never). */
  cracked: [number, number]
  /** The ticks it first showed each stage of being eaten away (-1: never). */
  eaten: [number, number]
  /** The tick its power went off, flashing round it (-1: never). */
  flash: number
  /** What was at work on it each tick from `born` (engine's `elementCode`). */
  states: string[]
  /** The tick a flier's wings failed (-1: they never did, or it has none). */
  fell: number
  /** Its breaks left as it appeared, and the tick it took one (-1: it took none). */
  lives: number
  broke: number
}

/** A round's flight: where it was each tick from the one it was fired. */
export type PelletTrack = { src: Pellet; round: Round; color: number; born: number; died: number; heading: number; poses: number[] }

/** A particle as it was the tick it appeared; the rest of its flight follows from that. */
export type Spark = Particle & { born: number }

export type Recording = {
  /** The ticks it spans after its first. */
  ticks: number
  tracks: Track[]
  pellets: PelletTrack[]
  sparks: Spark[]
  effects: { born: number; fx: Effect }[]
  /** The flung shot's path, each dot from the tick it was laid. */
  path: { x: number; y: number; born: number }[]
  /** Pins made: on which track, where in its frame (meters, y up), from which tick. */
  joints: { born: number; track: Track; x: number; y: number }[]
  /** Per tick: the HUD, the banner and status line, and the track glowing ready to fire its ability. */
  hud: string[]
  words: string[]
  ready: (Track | null)[]
  /** Where the bugs look. */
  look: { x: number; y: number } | null
  /** The place it is in, and the rock there, which never moves. */
  place: Place
  land: Body[]
  /** What the game's clock said at its first tick, in seconds: what its machines run by. */
  clock: number
  /** The gates, and each tick whether one's air stood still; the machines; the senses, and the tick each had felt enough (-1: never). */
  zones: { zone: Zone; still: boolean[] }[]
  machines: Running[]
  sensors: { sensor: Sensor; on: number }[]
  /** What is heard over it, each from how many ms after its first tick. */
  cues: Sounded[]
}

/**
 * A machine over a recording: as it was at first, its body's track, whether
 * it ran on by its own law all the while, untouched; the tick its door began
 * to open (-1: it did not), and each tick whether it was stopped.
 */
export type Running = { machine: Machine; track: Track; steady: boolean; opened: number; stops: boolean[] }

/**
 * How much of a flight an animation draws: every `stride`th tick looked at
 * for keys, each drawn within `tol` pixels of where it was; at most so many
 * particles, Forge drawings and rounds.
 */
type AnimDetail = {
  stride: number
  tol: number
  sparks: number
  art: number
  pellets: number
  /** At most so many rings: a quake or a loud thing makes one at every knock. */
  rings: number
  /** Blocks and blasts drawn plainer, and what is at work on a body only the first times it comes. */
  lite?: boolean
  /** What is at work on bodies (fire, frost and the rest) not drawn at all. */
  plain?: boolean
  /** Effects drawn at all. */
  effects?: boolean
}

/**
 * Characters a picture may take in a Client post. The desktop refuses a post
 * whose JSON is over 100,000 characters, and a picture's JSON is longer than
 * the picture by every quote in it, escaped; the rest of the post (its kind,
 * number, words and results) has the remainder.
 */
const POST_ROOM = 95_000

/** A picture as it is posted: its attributes in single quotes, which JSON need not escape. */
export function posted(svg: string): string {
  return svg.replace(/="([^"']*)"/g, "='$1'")
}

/** One that has been posted, as it was drawn. */
export function received(svg: string): string {
  return svg.replace(/='([^"']*)'/g, '="$1"')
}

/** How long `svg` is in a post: as JSON, what quotes and backslashes it has left escaped. */
export function postedLength(svg: string): number {
  return JSON.stringify(posted(svg)).length
}

const TICK_S = TICK_MS / 1000
/** Milliseconds an animation starts past its first tick: its clock begins that far in. */
let skip = 0
const at = (tick: number) => `${Math.round(tick * TICK_MS - skip) / 1000}s`
const show = (tick: number) => `<set attributeName="visibility" to="visible" begin="${at(tick)}" fill="freeze"/>`
const hide = (tick: number) => `<set attributeName="visibility" to="hidden" begin="${at(tick)}" fill="freeze"/>`
/**
 * Gone from `tick` on, all of it: what is shown inside by `during` sets its
 * own visibility, which a hidden parent cannot override, so a body that
 * breaks takes no display with it, and leaves no crack or glow hanging.
 */
const gone = (tick: number) => `<set attributeName="display" to="none" begin="${at(tick)}" fill="freeze"/>`

/** `inner`, shown from tick `from` until tick `until` (-1: to the end). */
function during(from: number, until: number, inner: string): string {
  if (from <= 0 && until < 0) return inner

  return `<g${from > 0 ? ' visibility="hidden"' : ''}>${from > 0 ? show(from) : ''}${until >= 0 ? hide(until) : ''}${inner}</g>`
}

/** How long a level just come to takes to fade in. */
const DAWN_MS = 600

/** How long a banner takes to spring in. */
const BANNER_POP_S = 0.4

/** A banner's words springing in from small, around where they stand, beginning at `begin`. */
function popIn(text: string, begin: string): string {
  const m = /^<text x="([-\d.]+)" y="([-\d.]+)"/.exec(text)
  if (!m) return text

  return (
    `<g transform="translate(${m[1]} ${m[2]})"><g transform="scale(1)">` +
    `<animateTransform attributeName="transform" type="scale" values="0.4;1.15;0.95;1" keyTimes="0;0.55;0.8;1" dur="${BANNER_POP_S}s" begin="${begin}" fill="freeze"/>` +
    `${text.replace(/^<text x="[-\d.]+" y="[-\d.]+"/, '<text x="0" y="0"')}</g></g>`
  )
}

/** Whether an element of the words is a banner, which springs in. */
function isBanner(m: string): boolean {
  return m.startsWith('<text') && m.includes('font-weight="800" text-anchor="middle"')
}

/**
 * A per-tick list of flat markup (the bar along the top, the words) drawn
 * element by element: each distinct element once, shown for the ticks it is
 * in, so a score that changes redraws its number and not the whole bar.
 */
function layered(list: string[]): string {
  const ELEMENT = /<(\w+)\b[^>]*\/>|<(\w+)\b[^>]*>[\s\S]*?<\/\2>/g
  // Markup the split would not wholly account for is drawn whole, run by run.
  if (list.some(markup => (markup.match(ELEMENT) ?? []).join('') !== markup)) {
    return runs(list)
      .filter(r => r.value)
      .map(r => during(r.from, r.until, r.value))
      .join('')
  }
  const order: string[] = []
  const on = new Map<string, boolean[]>()
  list.forEach((markup, t) => {
    for (const m of markup.match(ELEMENT) ?? []) {
      let ticks = on.get(m)
      if (!ticks) {
        ticks = []
        on.set(m, ticks)
        order.push(m)
      }
      ticks[t] = true
    }
  })
  let out = ''
  for (const m of order) {
    const ticks = on.get(m)!
    let start = -1
    for (let t = 0; t <= list.length; t++) {
      const here = t < list.length && ticks[t] === true
      if (here && start < 0) start = t
      if (!here && start >= 0) {
        out += during(start, t === list.length ? -1 : t, isBanner(m) ? popIn(m, at(start)) : m)
        start = -1
      }
    }
  }

  return out
}

/** Runs of equal values in a per-tick list: each value, its first tick and the next run's (-1: the last). */
function runs<T>(list: T[]): { value: T; from: number; until: number }[] {
  const out: { value: T; from: number; until: number }[] = []
  list.forEach((value, t) => {
    const last = out[out.length - 1]
    if (last && last.value === value) return
    if (last) last.until = t
    out.push({ value, from: t, until: -1 })
  })

  return out
}

/** A fraction of an animation's span, as a key time: exact enough for a long flight's ticks, and no longer than need be. */
function frac(v: number): string {
  return String(Math.round(v * 10000) / 10000).replace('0.', '.')
}

/**
 * The keys a motion needs, out of the samples at `ticks`: the first, the
 * last, and every one a straight line between its neighbouring keys would
 * miss by more than `tol` in any of its values (Ramer, Douglas and Peucker,
 * over time). A flight's arc keeps a key every few ticks, a body at rest or
 * turning steadily between knocks only its ends.
 */
function keysFor(ticks: number[], value: (i: number) => number[], tol: number): number[] {
  const keep = ticks.map((_, k) => k === 0 || k === ticks.length - 1)
  const spans: [number, number][] = [[0, ticks.length - 1]]
  while (spans.length > 0) {
    const [a, b] = spans.pop()!
    if (b - a < 2) continue
    const va = value(ticks[a]!)
    const vb = value(ticks[b]!)
    let worst = 0
    let at = -1
    for (let k = a + 1; k < b; k++) {
      const t = (ticks[k]! - ticks[a]!) / (ticks[b]! - ticks[a]!)
      const v = value(ticks[k]!)
      for (let c = 0; c < v.length; c++) {
        const miss = Math.abs(v[c]! - (va[c]! + (vb[c]! - va[c]!) * t))
        if (miss > worst) {
          worst = miss
          at = k
        }
      }
    }
    if (worst > tol) {
      keep[at] = true
      spans.push([a, at], [at, b])
    }
  }

  return ticks.filter((_, k) => keep[k])
}

/**
 * A motion keyed at `keys` (ticks, from `from` to `from + span`): its values
 * and, unless the keys are evenly spaced, the time of each.
 */
function keyed(keys: number[], from: number, span: number, value: (i: number) => string): string {
  const step = keys.length > 1 ? keys[1]! - keys[0]! : 0
  const even = keys.every((t, k) => t === keys[0]! + k * step)

  return `values="${keys.map(value).join(';')}" ${even ? '' : `keyTimes="${keys.map(t => frac((t - from) / span)).join(';')}" `}`
}

/** At most this many stretches of each element are drawn on one body. */
const MAX_SPANS = 8

/**
 * The stretch of a track where it moves: from the pose before it first moved
 * to the one it came to rest at (null: it never moved). Most of a tower
 * stands still.
 */
function motion(tr: Track): { from: number; last: number } | null {
  const p = tr.poses
  const count = p.length / 3
  const same = (i: number, j: number) =>
    Math.abs(sx(p[3 * i]!) - sx(p[3 * j]!)) < 0.05 && Math.abs(sy(p[3 * i + 1]!) - sy(p[3 * j + 1]!)) < 0.05 && Math.abs(((p[3 * i + 2]! - p[3 * j + 2]!) * 180) / Math.PI) < 0.05
  let first = -1
  for (let i = 1; i < count; i++) {
    if (!same(i, 0)) {
      first = i
      break
    }
  }
  if (first <= 0) return null
  let last = count - 1
  while (last > first && same(last - 1, count - 1)) last--

  return { from: first - 1, last }
}

/**
 * The soft shadow on the ground under a body standing on it, at a pose
 * (meters, radians); '' when it is off the ground.
 */
function groundShadow(b: Body, x: number, y: number, a: number): string {
  let lo = y - b.r
  let left = x - b.r
  let right = x + b.r
  if (b.shape !== 'circle') {
    const c = Math.cos(a)
    const s = Math.sin(a)
    lo = Infinity
    left = Infinity
    right = -Infinity
    for (let i = 0; i < b.verts.length; i += 2) {
      const vx = x + c * b.verts[i]! - s * b.verts[i + 1]!
      const vy = y + s * b.verts[i]! + c * b.verts[i + 1]!
      lo = Math.min(lo, vy)
      left = Math.min(left, vx)
      right = Math.max(right, vx)
    }
  }
  if (lo > 0.12) return ''

  return `<ellipse cx="${n(sx((left + right) / 2))}" cy="${n(sy(0) + 1.5)}" rx="${n(((right - left) * S) / 2 + 7)}" ry="5.5" fill="url(#pd-shadow)"/>`
}

/**
 * A track's shadows on the ground: where it stood, until it moves off, and
 * where it comes to rest, from then on; each gone with the body.
 */
function trackShadow(tr: Track): string {
  const b = tr.body
  if (b.kind === 'bug' || b.kind === 'machine') return ''
  const p = tr.poses
  const last = p.length / 3 - 1
  const end = tr.died >= 0 ? gone(tr.died) : ''
  const span = motion(tr)
  const start = groundShadow(b, p[0]!, p[1]!, p[2]!)
  // Each in a group of its own: what hides it must hide nothing else.
  if (!span) return start ? `<g${tr.born > 0 ? ' visibility="hidden"' : ''}>${tr.born > 0 ? show(tr.born) : ''}${end}${start}</g>` : ''
  let out = ''
  if (start && tr.born === 0) out += `<g>${end}<animate attributeName="opacity" values="1;0" begin="${at(tr.born + span.from)}" dur="0.12s" fill="freeze"/>${start}</g>`
  const rest = groundShadow(b, p[3 * last]!, p[3 * last + 1]!, p[3 * last + 2]!)
  if (rest) out += `<g opacity="0">${end}<animate attributeName="opacity" values="0;1" begin="${at(tr.born + span.last)}" dur="0.2s" fill="freeze"/>${rest}</g>`

  return out
}

/** The earth thrown up over what goes along under it, `r` pixels of it: a mound with a ripple running through. */
function mound(r: number): string {
  const w = Math.max(14, r)

  return `<path d="M${n(-w)} 3Q${n(-w * 0.5)} ${n(-w * 0.55)} 0 ${n(-w * 0.6)}T${n(w)} 3Z" fill="#6b4d33" stroke="#2a1d14" stroke-width="2.2"><animateTransform attributeName="transform" type="scale" values="1 1;1.12 0.8;1 1" dur="0.3s" repeatCount="indefinite"/></path><path d="${dots([[-w * 0.4, -w * 0.2], [w * 0.1, -w * 0.36], [w * 0.5, -w * 0.12]])}" stroke="#a37b54" stroke-width="3.4" stroke-linecap="round"/>`
}

/**
 * A drawing facing the way its body goes: drawn once, and mirrored from tick
 * to tick as it turns about ('m'), and out of sight while it is under the
 * ground ('u').
 */
function facing(ways: { value: string; from: number }[], born: number, own: string): string {
  let way = ''
  const looks = ways.map(w => (way = w.value === 'u' ? way : w.value))
  const turns = ways.map((w, i) => ({ from: w.from, to: looks[i]! })).filter((_, i) => i === 0 || looks[i] !== looks[i - 1])
  const flip = (to: string) => (to ? '-1 1' : '1 1')
  const span = turns[turns.length - 1]!.from + 1
  const turning =
    turns.length < 2
      ? ''
      : `<animateTransform attributeName="transform" type="scale" calcMode="discrete" values="${turns.map(t => flip(t.to)).join(';')}" keyTimes="${turns.map(t => frac(t.from / span)).join(';')}" begin="${at(born)}" dur="${Math.round(span * TICK_MS) / 1000}s" fill="freeze"/>`
  const seen = ways
    .map((w, i) => ((w.value === 'u') === (i > 0 && ways[i - 1]!.value === 'u') ? '' : `<set attributeName="display" to="${w.value === 'u' ? 'none' : 'inline'}" begin="${at(born + w.from)}" fill="freeze"/>`))
    .join('')
  const mirrored = turning || turns[0]!.to ? `<g transform="scale(${flip(turns[0]!.to)})">${turning}${own}</g>` : own

  return seen ? `<g>${seen}${mirrored}</g>` : mirrored
}

/** A body's track: placed at its first pose, then moved and turned through the rest. `worn`: what it looks like, where that is no body's own look (a machine's). */
function trackMarkup(rec: Recording, tr: Track, detail: AnimDetail, art: boolean, worn = ''): string {
  const p = tr.poses
  const X = (i: number) => sx(p[3 * i]!)
  const Y = (i: number) => sy(p[3 * i + 1]!)
  const D = (i: number) => (-p[3 * i + 2]! * 180) / Math.PI
  // To the whole pixel, where its keys may stray further than one from where it was.
  const round = detail.tol < 1.4 ? n : (v: number) => String(Math.round(v))
  let move = ''
  let turn = ''
  const moving = motion(tr)
  if (moving) {
    const { from, last } = moving
    const ticks: number[] = []
    for (let i = from; i < last; i += detail.stride) ticks.push(i)
    ticks.push(last)
    const span = last - from
    const begin = at(tr.born + from)
    const dur = `${Math.round(span * TICK_MS) / 1000}s`
    const moves = ticks.some(i => Math.abs(X(i) - X(from)) >= 0.05 || Math.abs(Y(i) - Y(from)) >= 0.05)
    const turns = ticks.some(i => Math.abs(D(i) - D(from)) >= 0.05)
    if (moves) {
      const keys = keysFor(ticks, i => [X(i), Y(i)], detail.tol)
      move = `<animateTransform attributeName="transform" type="translate" ${keyed(keys, from, span, i => `${round(X(i))} ${round(Y(i))}`)}begin="${begin}" dur="${dur}" fill="freeze"/>`
    }
    if (turns) {
      // As far round as moves its rim the same fraction of a pixel.
      const rim = Math.max(4, tr.body.r * S)
      const keys = keysFor(ticks, i => [D(i)], Math.min(3 * detail.tol, ((detail.tol * 1.3) / rim) * (180 / Math.PI)))
      turn = `<animateTransform attributeName="transform" type="rotate" ${keyed(keys, from, span, i => round(D(i)))}begin="${begin}" dur="${dur}" fill="freeze"/>`
    }
  }

  const b = tr.body
  let look = worn
  let near = ''
  if (b.kind === 'machine') {
    // (Its look came with it.)
  } else if (b.kind === 'block') {
    // Each stage of its damage from the tick it reached it: pits under cracks. Drawn plainer, none.
    const pits = eatenMarks(b)
    const dents = damageMarks(b)
    const marks = detail.lite ? '' : tr.eaten.map((t, k) => (t < 0 ? '' : during(t, -1, pits[k]!))).join('') + tr.cracked.map((t, k) => (t < 0 ? '' : during(t, -1, dents[k]!))).join('')
    look = blockLook(b, marks, detail.lite)
  } else if (b.kind === 'bug') {
    // A flier's wings beat until they fail, and droop from then; a big one's pips go out as it takes its breaks.
    const pose = { ...b, x: p[0]!, y: p[1]!, a: p[2]! }
    const turns = [...new Set([0, tr.fell, tr.broke].filter(t => t >= 0))].sort((u, v) => u - v)
    look = turns
      .map((from, i) => {
        const lives = tr.broke >= 0 && (i === 0 || from < tr.broke) ? tr.lives : b.lives
        const fallen = tr.fell >= 0 && from >= tr.fell
        const until = turns[i + 1]

        return during(i ? tr.born + from : 0, until === undefined ? -1 : tr.born + until, bugLook({ ...pose, lives }, rec.look, fallen))
      })
      .join('')
    // Its shadow at its feet; a flier's only once it has fallen.
    const flier = (b.kin?.fly ?? 0) > 0
    if (!flier) near += kinShadow({ ...b, lift: 0 })
    else if (tr.fell >= 0) near += during(tr.born + tr.fell, -1, kinShadow({ ...b, lift: 0 }))
  } else {
    look = shotLook(b.spec, b, b.color, b.scale, art && !b.shard)
    for (const j of rec.joints) {
      if (j.track !== tr) continue
      const jx = j.x * S
      const jy = -j.y * S
      look += during(
        j.born,
        -1,
        `<circle cx="${n(jx)}" cy="${n(jy)}" r="6" fill="#9be564" stroke="#4f8a2a" stroke-width="1.5"/><circle cx="${n(jx + 3)}" cy="${n(jy + 7)}" r="2.6" fill="#9be564"/>`,
      )
    }
    // About on its own, it looks the way it goes; under the ground there is only the earth it throws up.
    const ways = runs(tr.states.map(s => (s.includes('u') ? 'u' : s.includes('m') ? 'm' : '')))
    if (ways.length > 1 || ways[0]?.value) {
      look = facing(ways, tr.born, look)
      near += ways
        .filter(w => w.value === 'u')
        .map(w => during(w.from <= 0 ? 0 : tr.born + w.from, w.until < 0 ? -1 : tr.born + w.until, `<g transform="translate(0 ${n(-(b.r + 0.15) * S)})">${mound(b.r * S)}</g>`))
        .join('')
    }
    // Unturned with the shot: a magnet's field, and the glow while its ability is ready.
    if (b.spec?.traits.includes('magnetic') && !b.shard) {
      const r0 = (b.r + 0.6) * S
      for (const delay of ['0s', '0.25s']) {
        near += `<circle r="${n(r0)}" fill="none" stroke="#7fb2ff" stroke-width="2" stroke-dasharray="6 7" opacity="0"><animate attributeName="r" values="${n(r0)};${n(r0 + 2.4 * S)}" dur="0.5s" begin="${delay}" repeatCount="indefinite"/><animate attributeName="opacity" values="0.5;0" dur="0.5s" begin="${delay}" repeatCount="indefinite"/></circle>`
      }
    }
    if (tr.flash >= 0) {
      const r0 = flashRadius(b) * S
      const dur = `${(FLASH_TICKS * TICK_MS) / 1000}s`
      near +=
        `<circle r="${n(r0)}" fill="#ffffff" opacity="0">` +
        `<animate attributeName="opacity" values="0.7;0" begin="${at(tr.flash)}" dur="${dur}" fill="freeze"/>` +
        `<animate attributeName="r" values="${n(r0)};${n(r0 + 0.5 * S)}" begin="${at(tr.flash)}" dur="${dur}" fill="freeze"/></circle>`
    }
    for (const r of runs(rec.ready)) {
      if (r.value !== tr) continue
      near += during(
        r.from,
        r.until,
        `<circle r="${n((b.r + 0.25) * S * READY)}" fill="url(#pg-ffd166)" opacity="0.6"><animate attributeName="opacity" values="0.4;0.95;0.4" dur="0.5s" repeatCount="indefinite"/></circle>`,
      )
    }
  }

  // Fire, frost, water, acid and shocks as they came and went; drawn plainer, only the first two times each.
  for (const ch of detail.plain ? '' : ELEMENTS) {
    const on = spans(tr.states, ch)
    if (on.length === 0) continue
    const l = elementLayer(b, ch)
    for (const s of on.slice(0, detail.lite ? 2 : MAX_SPANS)) {
      const from = tr.born + s.from
      const until = s.until < 0 ? -1 : tr.born + s.until
      if (l.turned) look += during(from, until, l.turned)
      if (l.near) near += during(from, until, l.near)
    }
  }

  const born = tr.born > 0 ? ` visibility="hidden"` : ''
  const sets = (tr.born > 0 ? show(tr.born) : '') + (tr.died >= 0 ? gone(tr.died) : '')
  const deg = D(0)

  return (
    `<g transform="translate(${n(X(0))} ${n(Y(0))})"${born}>${move}${sets}${near}` +
    `<g${Math.abs(deg) >= 0.05 ? ` transform="rotate(${n(deg)})"` : ''}>${turn}${look}</g></g>`
  )
}

/**
 * A round's flight: moved through its poses, a key every `stride` ticks and
 * at its last, timed to the tick, so it reaches what it struck as it is
 * hidden. Fire and gas swell and fade over their lives; a star spins.
 */
function pelletMarkup(tr: PelletTrack, stride: number, tol: number, ids: RoundIds): string {
  const p = tr.poses
  const count = p.length / 2
  const X = (i: number) => sx(p[2 * i]!)
  const Y = (i: number) => sy(p[2 * i + 1]!)
  const r = tr.round
  let move = ''
  if (count > 1) {
    const ticks: number[] = []
    for (let i = 0; i < count - 1; i += stride) ticks.push(i)
    ticks.push(count - 1)
    const last = count - 1
    const keys = keysFor(ticks, i => [X(i), Y(i)], tol * 1.5)
    move = `<animateTransform attributeName="transform" type="translate" ${keyed(keys, 0, last, i => `${n(X(i))} ${n(Y(i))}`)}begin="${at(tr.born)}" dur="${Math.round(last * TICK_MS) / 1000}s" fill="freeze"/>`
  }
  let look = roundLook(r, tr.color, ids)
  if (r.fade) {
    const life = `${r.life}s`
    look =
      `<g><animateTransform attributeName="transform" type="scale" values="1;2.2" begin="${at(tr.born)}" dur="${life}" fill="freeze"/>` +
      `<animate attributeName="opacity" values="1;0.75;0" begin="${at(tr.born)}" dur="${life}" fill="freeze"/>${look}</g>`
  }
  if (r.turn === 'spin') look = `<g>${look}<animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="0.6s" repeatCount="indefinite"/></g>`
  else if (r.turn === 'point' && Math.abs(tr.heading) >= 0.5) look = `<g transform="rotate(${n(tr.heading)})">${look}</g>`
  const trail = r.trail ? `<g transform="rotate(${n(tr.heading)})">${trailLook(r)}</g>` : ''
  const hidden = tr.born > 0 ? ' visibility="hidden"' : ''
  const sets = (tr.born > 0 ? show(tr.born) : '') + (tr.died >= 0 ? gone(tr.died) : '')

  return `<g transform="translate(${n(X(0))} ${n(Y(0))})"${hidden}>${sets}${move}${trail}${look}</g>`
}

/**
 * A particle's flight, stepped tick by tick as the engine steps it, keyed at
 * a few points along it: a spark or an ember fading, smoke swelling as it
 * fades, a chunk tumbling down to the ground.
 */
function sparkMarkup(s0: Spark): string {
  const p: Particle = { ...s0 }
  const pts: [number, number][] = [[p.x, p.y]]
  while (p.life > 0 && p.y > -1 && pts.length <= 60) {
    stepParticle(p, TICK_S)
    pts.push([p.x, p.y])
  }
  const ticks = pts.length - 1
  if (ticks === 0) return ''
  const nKeys = s0.kind === 'chunk' ? 6 : 4
  const keys = Array.from({ length: nKeys }, (_, k) => pts[Math.round((k * ticks) / (nKeys - 1))]!)
  const dur = `${Math.round(ticks * TICK_MS) / 1000}s`
  const time = `begin="${at(s0.born)}" dur="${dur}"`
  // Whole pixels: a particle is a speck, and its markup adds up.
  const move = `<animateTransform attributeName="transform" type="translate" values="${keys.map(([kx, ky]) => `${Math.round(sx(kx))} ${Math.round(sy(ky))}`).join(';')}" ${time}/>`
  const fade = (values: string) => `<animate attributeName="opacity" values="${values}" ${time}/>`
  let look: string
  if (s0.kind === 'smoke') {
    const r0 = s0.size * S * 0.5 * SOFT
    look = `<circle r="${n(r0)}" fill="${tinted('s', s0.color)}" opacity="0"><animate attributeName="r" values="${n(r0)};${n(r0 * 2.2)}" ${time}/>${fade('0.5;0.34;0')}</circle>`
  } else if (s0.kind === 'chunk') {
    const w = s0.size * S
    const h = w * 0.6
    const turn = Math.round((-s0.spin * ticks * TICK_S * 180) / Math.PI)
    look =
      `<g opacity="0">${fade('1;1;1;0')}<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" rx="1" fill="${hexColor(s0.color)}" stroke="#1b1b2b" stroke-width="0.8">` +
      `<animateTransform attributeName="transform" type="rotate" values="0;${turn}" ${time}/></rect></g>`
  } else if (s0.kind === 'heart' || s0.kind === 'fright') {
    look = `<path d="${feeling(s0)}" fill="${hexColor(s0.color)}" stroke="#2a1020" stroke-width="1.2" paint-order="stroke" opacity="0">${fade('0;1;1;0')}</path>`
  } else {
    const r = Math.max(1.1, s0.size * S * 0.6) * GLOW
    look = `<circle r="${n(r)}" fill="${tinted('k', s0.color)}" opacity="0">${fade(`${n(Math.min(1, s0.life * 2.2))};0`)}</circle>`
  }

  // Unseen before it begins and once it ends: no place to start from, nothing held at the end.
  return `<g>${move}${look}</g>`
}

/**
 * An effect from the tick it appeared, as far through its life as it already
 * was. `lite`: a blast as a fireball and its shock ring alone, for a flight
 * with much to draw in little room.
 */
function effectMarkup(born: number, fx: Effect, lite = false): string {
  const left = fx.life - fx.t
  if (left <= 0) return ''
  const begin = at(born)
  const dur = `${Math.round(left * 1000) / 1000}s`
  const done = fx.t / fx.life
  const cx = n(sx(fx.x))
  const cy = n(sy(fx.y))
  if (fx.kind === 'blast' && lite) {
    const R = fx.r * S

    return (
      `<g transform="translate(${cx} ${cy})"><circle r="${n(R * 0.4 * BALL)}" fill="url(#pd-fireball)" opacity="0">` +
      `<animate attributeName="r" values="${n(R * 0.4 * BALL)};${n(R * 0.75 * BALL)}" begin="${begin}" dur="${dur}" fill="freeze"/>` +
      `<animate attributeName="opacity" values="1;0.8;0" keyTimes="0;0.35;1" begin="${begin}" dur="${dur}" fill="freeze"/></circle>` +
      `<circle r="${n(R * 0.4)}" fill="none" stroke="#fff1a8" stroke-width="5" opacity="0">` +
      `<animate attributeName="r" values="${n(R * 0.4)};${n(R * 1.35)}" begin="${begin}" dur="0.32s" fill="freeze"/>` +
      `<animate attributeName="opacity" values="0.8;0" begin="${begin}" dur="0.32s" fill="freeze"/></circle></g>`
    )
  }
  if (fx.kind === 'blast') {
    const R = fx.r * S
    const grow = (r0: number, r1: number) => `<animate attributeName="r" values="${n(r0)};${n(r1)}" begin="${begin}" dur="${dur}" fill="freeze"/>`
    const drift = (dx: number, dy: number) =>
      `<animateTransform attributeName="transform" type="translate" values="${n(dx * R)} ${n(dy * R)};${n(dx * R * 2)} ${n(dy * R * 2)}" begin="${begin}" dur="${dur}" fill="freeze"/>`
    let lobes = ''
    for (const [dx, dy, r0, r1] of LOBES) lobes += `<circle r="${n(R * r0 * BALL)}" fill="url(#pd-fireball)" transform="translate(${n(dx * R)} ${n(dy * R)})">${grow(R * r0 * BALL, R * r1 * BALL)}${drift(dx, dy)}</circle>`
    // A big one lights up the whole picture for a moment.
    const flash = fx.r >= 2 ? `<rect x="${n(-sx(fx.x))}" y="${n(-sy(fx.y))}" width="${VIEW_W}" height="${VIEW_H}" fill="#fff3d6" opacity="0"><animate attributeName="opacity" values="0.24;0" begin="${begin}" dur="0.2s" fill="freeze"/></rect>` : ''

    return (
      `<g transform="translate(${cx} ${cy})">${flash}` +
      // Its light thrown wide round it, flaring and dying away.
      `<circle r="${n(R * LIGHT)}" fill="url(#pg-ff9a3a)" opacity="0"><animate attributeName="opacity" values="1;0.55;0" keyTimes="0;0.3;1" begin="${begin}" dur="${dur}" fill="freeze"/></circle>` +
      `<g opacity="0"><animate attributeName="opacity" values="0.9;0.7;0" keyTimes="0;0.35;1" begin="${begin}" dur="${dur}" fill="freeze"/>` +
      lobes +
      `<circle r="${n(R * 0.3 * BALL)}" fill="url(#pd-fireball)">${grow(R * 0.3 * BALL, R * 0.5 * BALL)}</circle>` +
      `<circle r="${n(R * 0.16)}" fill="#fff1a8">${grow(R * 0.16, R * 0.26)}<animate attributeName="opacity" values="1;0;0" begin="${begin}" dur="${dur}" fill="freeze"/></circle></g>` +
      `<circle r="${n(R * 0.45)}" fill="#ffffff" opacity="0"><animate attributeName="opacity" values="0.9;0" begin="${begin}" dur="0.14s" fill="freeze"/></circle>` +
      // A shock ring racing out past the fireball, thinning as it goes.
      `<circle r="${n(R * 0.4)}" fill="none" stroke="#fff1a8" stroke-width="6" opacity="0">` +
      `<animate attributeName="r" values="${n(R * 0.4)};${n(R * 1.35)}" calcMode="spline" keySplines="0.2 0.7 0.4 1" begin="${begin}" dur="0.32s" fill="freeze"/>` +
      `<animate attributeName="opacity" values="0.8;0" begin="${begin}" dur="0.32s" fill="freeze"/>` +
      `<animate attributeName="stroke-width" values="6;1" begin="${begin}" dur="0.32s" fill="freeze"/></circle></g>`
    )
  }
  if (fx.kind === 'score') {
    return (
      `<g transform="translate(${cx} ${cy})"><g opacity="0">` +
      `<animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.08;0.6;1" begin="${begin}" dur="${dur}" fill="freeze"/>` +
      `<animateTransform attributeName="transform" type="translate" values="0 0;0 ${-RISE * S}" begin="${begin}" dur="${dur}" fill="freeze"/>` +
      `${scoreText(fx.text ?? '', fx.color)}</g></g>`
    )
  }
  if (fx.kind === 'ring') {
    const r0 = fx.r * S * (0.25 + 0.75 * done)
    return (
      `<circle cx="${cx}" cy="${cy}" r="${n(r0)}" fill="none" stroke="${hexColor(fx.color)}" stroke-width="9" opacity="0">` +
      `<animate attributeName="r" values="${n(r0)};${n(fx.r * S)}" begin="${begin}" dur="${dur}" fill="freeze"/>` +
      `<animate attributeName="opacity" values="${n(1 - done)};0" begin="${begin}" dur="${dur}" fill="freeze"/>` +
      `<animate attributeName="stroke-width" values="${n(2 + 7 * (1 - done))};2" begin="${begin}" dur="${dur}" fill="freeze"/></circle>`
    )
  }
  // Shown from its tick, fading in and out as `values` and `keyTimes` say.
  const seen = (values: string, keyTimes: string, look: string) =>
    `<g opacity="0"><animate attributeName="opacity" values="${values}" keyTimes="${keyTimes}" begin="${begin}" dur="${dur}" fill="freeze"/>${look}</g>`
  if (fx.kind === 'bolt') return seen('1;0.35;1;0', '0;0.25;0.45;1', boltLook(fx))
  if (fx.kind === 'quake') return seen('1;1;0', '0;0.6;1', quakeLook(fx, true))
  if (fx.kind === 'lift') return seen('0;1;1;0', '0;0.12;0.8;1', liftLook(fx, true))
  if (fx.kind === 'tornado' || fx.kind === 'wave') {
    // Sweeping along the ground at its speed for what is left of it.
    const x1 = sx(fx.x + (fx.vx ?? 0) * left)
    const look = fx.kind === 'tornado' ? twisterLook(fx, true) : `<g${(fx.vx ?? 1) < 0 ? ' transform="scale(-1 1)"' : ''}>${waveLook(fx)}</g>`

    return (
      `<g transform="translate(${cx} ${n(sy(0))})"><animateTransform attributeName="transform" type="translate" values="${cx} ${n(sy(0))};${n(x1)} ${n(sy(0))}" begin="${begin}" dur="${dur}" fill="freeze"/>` +
      seen('0;1;1;0', '0;0.1;0.85;1', look) +
      '</g>'
    )
  }
  if (fx.kind !== 'vortex') return ''
  const { glow, eye } = vortexEye(fx)

  return (
    `<g transform="translate(${cx} ${cy})"><g opacity="0"><animate attributeName="opacity" values="1;1;0" keyTimes="0;${n(Math.max(0, Math.min(0.9, (0.6 - done) / (1 - done))))};1" begin="${begin}" dur="${dur}" fill="freeze"/>` +
    `${glow}<g>${vortexArms(fx, 0)}<animateTransform attributeName="transform" type="rotate" from="0" to="-360" begin="${begin}" dur="0.9s" repeatCount="indefinite"/></g>${eye}</g></g>`
  )
}

/**
 * The world shaken at each blast, harder and longer the bigger it is, and
 * all the while the ground quakes, dying away (the bar over it stays still).
 */
function shakes(rec: Recording): string {
  let out = ''
  for (const e of rec.effects) {
    if (e.fx.kind === 'quake' && e.fx.t < 0.1) {
      const a = 2.5 + 5 * (e.fx.power ?? 0.5)
      const left = e.fx.life - e.fx.t
      const steps = Math.max(4, Math.round(left / 0.07))
      const values: string[] = []
      for (let i = 0; i < steps; i++) {
        const k = a * (1 - i / steps)
        values.push(`${n((i % 2 ? -1 : 1) * k)} ${n(((i % 3) - 1) * k * 0.4)}`)
      }
      out += `<animateTransform attributeName="transform" type="translate" values="${values.join(';')};0 0" begin="${at(e.born)}" dur="${n(left)}s"/>`
    }
    if (e.fx.kind !== 'blast' || e.fx.t > 0 || e.fx.r < 1) continue
    const a = Math.min(16, 2 + 1.6 * e.fx.r)
    out += `<animateTransform attributeName="transform" type="translate" values="0 0;${n(-a)} ${n(a * 0.5)};${n(a * 0.8)} ${n(-a * 0.6)};${n(-a * 0.5)} ${n(a * 0.3)};0 0" begin="${at(e.born)}" dur="${n(0.3 + 0.03 * e.fx.r)}s"/>`
  }

  return out
}

/** The shot's path, its dots shown in fives from the tick each five was laid. */
function pathMarkup(rec: Recording): string {
  let out = ''
  for (let i = 2; i < rec.path.length; i += 10) {
    let dots = ''
    for (let j = i; j < Math.min(rec.path.length, i + 10); j += 2) dots += pathDot(j, rec.path[j]!.x, rec.path[j]!.y)
    out += during(rec.path[i]!.born, -1, dots)
  }

  return out
}

/** A machine that was stopped, or opened, or caught something, as it was tick by tick. */
function runningMarkup(rec: Recording, r: Running, sense: SensorKind | null, detail: AnimDetail): string {
  const m = r.machine
  const tr = r.track
  const b = tr.body
  // What of its look changes: whether it runs (a belt, a fan), and its lamp once it opens.
  const looks = m.kind === 'belt' || m.kind === 'fan' ? runs(r.stops).map(o => during(o.from, o.until, machineLook(m, b, !o.value))) : r.opened > 0 ? [during(0, r.opened, machineLook(m, b, true, sense, false)), during(r.opened, -1, machineLook(m, b, true, sense, true))] : [machineLook(m, b, true, sense, r.opened === 0)]
  let rods = ''
  if (m.kind === 'press') {
    const foot = (i: number) => sy(tr.poses[3 * i + 1]! + b.hh * 0.6)
    const last = tr.poses.length / 3 - 1
    const ticks: number[] = []
    for (let i = 0; i < last; i += detail.stride) ticks.push(i)
    ticks.push(last)
    const keys = keysFor(ticks, i => [foot(i)], detail.tol)
    const move = last > 0 ? `<animate attributeName="y2" ${keyed(keys, 0, last, i => n(foot(i)))}begin="${at(tr.born)}" dur="${Math.round(last * TICK_MS) / 1000}s" fill="freeze"/>` : ''
    rods = during(tr.born, tr.died, pressRods(m, b, tr.poses[1]!, move))
  }

  return rods + trackMarkup(rec, tr, detail, false, looks.join(''))
}

/** What stands and acts in a recorded level: what of it is under what flies, and what over it. */
function worksRecorded(rec: Recording, detail: AnimDetail): { under: string; over: string } {
  const zones = rec.zones.map(z => z.zone)
  let under = rec.zones
    .map(({ zone, still }) =>
      zone.kind !== 'wind'
        ? zoneUnder(zone, zones)
        : runs(still)
            .filter(r => !r.value)
            .map(r => during(r.from, r.until, draught(zone)))
            .join(''),
    )
    .join('')
  // Off until the tick it had felt enough, on from then.
  const lit = (on: number, look: (on: boolean) => string) => (on === 0 ? look(true) : on < 0 ? look(false) : during(0, on, look(false)) + during(on, -1, look(true)))
  for (const o of rec.sensors) {
    const m = rec.machines.find(r => r.machine.id === o.sensor.door)?.machine
    if (m) under += lit(o.on, on => cable(o.sensor, m, on))
  }
  under += rec.machines.map(r => machineUnder(r.machine)).join('')
  const from = (period: number, shift: number) => begin(rec.clock * 1000 + skip, period, shift)
  for (const r of rec.machines) {
    const sense = rec.sensors.find(o => o.sensor.door === r.machine.id)?.sensor.kind ?? null
    const b = r.track.body
    under += r.steady ? machineLoop(r.machine, b, machineLook(r.machine, b, true, sense, r.opened === 0), '', from) : runningMarkup(rec, r, sense, detail)
  }
  under += rec.land.map(b => rockLook(b, rec.place)).join('')
  under += rec.sensors.map(o => lit(o.on, on => sensorLook(o.sensor, on))).join('')

  return { under, over: detail.plain ? '' : zones.map(z => zoneOver(z, zones)).join('') }
}

function animate(rec: Recording, detail: AnimDetail): string {
  const works = worksRecorded(rec, detail)
  const shots = rec.tracks.filter(t => t.body.kind === 'shot' && !t.body.shard)
  const drawn = artDefs(shots.map(t => t.body.spec).reverse(), detail.art)
  const fell = new Map(rec.tracks.map(t => [t.body, t.fell]))
  const parts: string[] = [
    `<g>${shakes(rec)}`,
    SCENE_MARK,
    works.under,
    drawEmptyBand(),
    drawn.defs,
    elementDefs(detail.plain ? [] : rec.tracks.flatMap(t => t.states)),
    bugDefs(
      rec.tracks.map(t => t.body),
      // Beating until its wings fail, if they do, and drooping from then on.
      b => (fell.get(b)! < 0 ? [false] : fell.get(b) === 0 ? [true] : [false, true]),
    ),
    rec.tracks.map(trackShadow).join(''),
    pathMarkup(rec),
  ]
  for (const tr of rec.tracks) {
    if (tr.body.kind === 'machine') continue
    parts.push(trackMarkup(rec, tr, detail, !!tr.body.spec && drawn.has.has(tr.body.spec.art)))
  }
  parts.push(works.over)
  // Past the budget, an even share of the rounds, and of the sparks.
  const share = rec.pellets.length > detail.pellets ? rec.pellets.length / Math.max(1, detail.pellets) : 1
  if (detail.pellets > 0) {
    const rounds = roundDefs(rec.pellets.map(t => t.round))
    parts.push(rounds.defs)
    for (let i = 0; i < rec.pellets.length; i += share) parts.push(pelletMarkup(rec.pellets[Math.floor(i)]!, detail.stride, detail.tol, rounds.ids))
  }
  if (detail.effects !== false) {
    // The same of the rings, and of the rest each one.
    const rings = rec.effects.filter(e => e.fx.kind === 'ring')
    const each = rings.length / Math.max(1, detail.rings)
    const some = rings.length > detail.rings ? new Set(Array.from({ length: detail.rings }, (_, i) => rings[Math.floor(i * each)]!)) : null
    for (const e of rec.effects) if (!some || e.fx.kind !== 'ring' || some.has(e)) parts.push(effectMarkup(e.born, e.fx, detail.lite))
  }
  // Past the budget, an even share of the sparks.
  const step = rec.sparks.length > detail.sparks ? rec.sparks.length / Math.max(1, detail.sparks) : 1
  if (detail.sparks > 0) for (let i = 0; i < rec.sparks.length; i += step) parts.push(sparkMarkup(rec.sparks[Math.floor(i)]!))
  parts.push('</g>')
  parts.push(layered(rec.hud), layered(rec.words))

  return svgDoc(withPaints(parts.join('')), true)
}

/**
 * A recorded flight as one SVG animation, the place it is in marked for
 * `dress` to put there, within what a post can carry; `from` ms into its first tick when it starts, to take over from
 * a flight on screen between two of its ticks.
 */
export function animation(rec: Recording, v: View = BASE_VIEW, from = 0): string {
  useView(v)
  skip = Math.max(0, from)
  // Each rung gives up less than the next. Particles, rounds and drawings go
  // first; then the keys are let stray a little further from the flight,
  // which keeps every one the motion needs; only then are ticks skipped.
  // Past those, blocks and blasts are drawn plainer and the keys sparser
  // still; then what is at work on bodies goes, then the effects; at the
  // last, a flight with more going on than any post holds keeps only a key
  // a second, rather than not be sent at all.
  const details: AnimDetail[] = [
    { stride: 1, tol: 0.6, sparks: 120, art: 8, pellets: 200, rings: 90 },
    { stride: 1, tol: 0.6, sparks: 60, art: 6, pellets: 100, rings: 60 },
    { stride: 1, tol: 0.8, sparks: 30, art: 4, pellets: 50, rings: 40 },
    { stride: 1, tol: 1.4, sparks: 20, art: 3, pellets: 30, rings: 30 },
    { stride: 1, tol: 2.5, sparks: 10, art: 2, pellets: 20, rings: 20 },
    { stride: 1, tol: 2.5, sparks: 0, art: 2, pellets: 16, rings: 12, lite: true },
    { stride: 2, tol: 4, sparks: 0, art: 1, pellets: 12, rings: 8, lite: true },
    { stride: 4, tol: 6, sparks: 0, art: 1, pellets: 8, rings: 4, lite: true },
    { stride: 6, tol: 8, sparks: 0, art: 1, pellets: 4, rings: 2, lite: true },
    { stride: 8, tol: 10, sparks: 0, art: 0, pellets: 0, rings: 0, lite: true, plain: true },
    { stride: 8, tol: 10, sparks: 0, art: 0, pellets: 0, rings: 0, lite: true, plain: true, effects: false },
    { stride: 25, tol: 20, sparks: 0, art: 0, pellets: 0, rings: 0, lite: true, plain: true, effects: false },
  ]
  let svg = ''
  for (const d of details) {
    svg = animate(rec, d)
    if (postedLength(svg) <= POST_ROOM) break
  }
  skip = 0

  return svg
}
