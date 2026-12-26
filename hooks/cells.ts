// The places, and what stands and acts in them, as the terminal has them: two
// pixels to a character cell, so a silhouette and a few colors for each.
//
// Called by engine.ts as it renders, and calling it: neither may read the
// other while it loads.

import type { Place } from '../types'
import { hash, mix, shade, WORLD_H, type Body, type Game, type Material } from './engine'
import { mouthColor, type SensorKind, type Zone } from './world'

/**
 * A place in few colors: its sky, high and low; the land far off and near; the
 * turf, the soil and the grit in it; its rock and the rock's outline; how high
 * the land stands at x, far off and near (meters); and what else there is to
 * see at a point, over the sky and the land behind (`c`, what was there).
 */
type Land = {
  sky: [number, number]
  land: [number, number]
  turf: number
  soil: number
  grit: number
  rock: number
  edge: number
  far: (x: number) => number
  near: (x: number) => number
  more?: (x: number, y: number, c: number, far: boolean, seed: number) => number
}

/** 1 at each `gap` meters, 0 halfway between: a ridge of peaks. */
const peak = (x: number, gap: number) => Math.abs(((((x / gap) % 1) + 1) % 1) - 0.5) * 2
/** The top of a skyline of blocks `w` wide. */
const block = (x: number, w: number, low: number, high: number, seed: number) => low + (high - low) * hash(Math.floor(x / w), seed)
/** Stars, some brighter. */
const stars = (y: number, c: number, seed: number) => (y > 4 && seed > 0.985 ? mix(c, 0xc8d4ff, 0.35 + ((seed * 1000) % 1) * 0.5) : c)

const LANDS: Record<Place, Land> = {
  meadow: {
    sky: [0x0b1026, 0x2b3d6e],
    land: [0x223259, 0x1a2747],
    turf: 0x4c8a3f,
    soil: 0x4a3524,
    grit: 0x3d2b1d,
    rock: 0x6f675d,
    edge: 0x2f2a25,
    far: x => 2.2 + 0.9 * Math.sin(x * 0.23 + 1.3) + 0.5 * Math.sin(x * 0.61),
    near: x => 1.1 + 0.6 * Math.sin(x * 0.37 + 4) + 0.3 * Math.sin(x * 1.1 + 2),
    more: (_x, y, c, land, seed) => (land ? c : stars(y, c, seed)),
  },
  // Blocks and chimneys, windows alight, the sky red behind them.
  foundry: {
    sky: [0x120b18, 0x8a3a24],
    land: [0x4a2226, 0x24131a],
    turf: 0x9aa4ae,
    soil: 0x33201d,
    grit: 0x241614,
    rock: 0x5c4c48,
    edge: 0x1c1414,
    far: x => (hash(Math.floor(x / 0.9), 3) > 0.84 ? 6.4 : block(x, 1.8, 2, 4.4, 5)),
    near: x => block(x + 0.6, 2.4, 0.5, 1.7, 9),
    more: (x, y, c, land) => (land && y > 1.9 && y < 4.2 && hash(Math.floor(x * 1.6), Math.floor(y * 1.7)) > 0.88 ? 0xffb454 : c),
  },
  // Mountains white at the top, and the northern lights.
  peaks: {
    sky: [0x040818, 0x33607c],
    land: [0x41708b, 0x6a93ac],
    turf: 0xeef8fc,
    soil: 0x39566b,
    grit: 0x2a4153,
    rock: 0x6d8396,
    edge: 0x1f2f3e,
    far: x => 2.2 + 4.6 * Math.max(peak(x + 1.5, 8.5), 0.72 * peak(x - 2, 6.1)),
    near: x => 1 + 0.35 * Math.sin(x * 0.5 + 1),
    more: (x, y, c, land, seed) => {
      if (land) return y > 4.4 + 0.5 * Math.sin(x * 3.1) ? 0xdcedf6 : c
      const band = 10.2 + 1.2 * Math.sin(x * 0.33 + 0.6)
      const off = y - band
      // (In steps: every new color along a row is one more run of it to draw.)
      const lit = Math.round(3 * (off < 0 ? Math.max(0, 1 + off * 1.8) : Math.max(0, 1 - off / 3.2))) / 3

      return lit > 0 ? mix(c, off > 1.4 ? 0x6f9dff : 0x4dffb4, lit * 0.34) : stars(y, c, seed)
    },
  },
  // A canopy, columns still standing, light falling through.
  garden: {
    sky: [0x061a24, 0x2f6a56],
    land: [0x2b5f55, 0x174038],
    turf: 0x6fae48,
    soil: 0x35371f,
    grit: 0x262a18,
    rock: 0x7d8570,
    edge: 0x232b1c,
    far: x => 3.4 + 1.1 * Math.abs(Math.sin(x * 0.52)) + 0.5 * Math.sin(x * 0.21 + 2),
    near: x => 0.9 + 0.5 * Math.abs(Math.sin(x * 1.3 + 1)),
    more: (x, y, c, land) => {
      const stone = x > 14 && x < 21.4 && y < 5.4 && ((x - 14) % 2.4 < 0.7 || y > 4.8)
      const lit = !land && ((((x - y * 0.55) % 7) + 7) % 7) < 1.5

      return stone ? 0x5b8272 : lit ? mix(c, 0xfff6c8, 0.12) : c
    },
  },
  // Banks of cloud, keeps on islands of their own above them.
  stormhold: {
    sky: [0x0a0c1c, 0x6a6488],
    land: [0x4c4b74, 0x23233f],
    turf: 0xa56fb4,
    soil: 0x34324a,
    grit: 0x252439,
    rock: 0x5d5976,
    edge: 0x191728,
    far: x => 3.1 + 1.2 * Math.abs(Math.sin(x * 0.43 + 0.7)),
    near: x => 0.9 + 0.35 * Math.sin(x * 0.6) + 0.2 * Math.sin(x * 1.9),
    more: (x, y, c, land) => {
      if (land) return c
      for (const [ix, iy, w] of [
        [3.2, 7.2, 2.1],
        [20.5, 9.4, 2.7],
      ] as const) {
        const dx = Math.abs(x - ix)
        if (y <= iy && y > iy - (w - dx) * 0.8 && dx < w) return y > iy - 0.4 ? 0x6a6690 : 0x2e2c4c
        const tall = dx < 0.45 ? 2.9 : dx < 1.1 ? 1.7 : 0
        if (y > iy && y < iy + tall) return hash(Math.floor(x * 3.6), Math.floor(y * 1.9)) > 0.84 ? 0xffd98a : 0x38365a
      }

      return c
    },
  },
  // A roof of stone teeth, and crystals that light it.
  hollow: {
    sky: [0x100d28, 0x3a3680],
    land: [0x2a2560, 0x17132f],
    turf: 0x3fd0b0,
    soil: 0x2a2448,
    grit: 0x1a1632,
    rock: 0x544a90,
    edge: 0x161232,
    far: x => 1.5 + 2.6 * peak(x, 4.3) ** 3,
    near: x => 0.7 + 1.1 * peak(x + 1.1, 3.1) ** 4,
    more: (x, y, c, land) => {
      if (y > WORLD_H - 2.2 - 2.4 * peak(x + 0.4, 2.7) ** 3 - 0.7 * Math.sin(x * 0.4)) return 0x120f2e
      for (const [ix, h, ink] of [
        [2.2, 3.3, 0x6fdcff],
        [9.4, 2.6, 0xe88aff],
        [24.4, 3.6, 0x6fdcff],
      ] as const) {
        const dx = Math.abs(x - ix)
        if (y < h - dx * 3) return x < ix ? shade(ink, 1.3) : ink
        const off = Math.hypot(dx, y - h * 0.5)
        if (!land && off < 3.4) return mix(c, ink, 0.09 * Math.ceil(3 * (1 - off / 3.4)))
      }

      return c
    },
  },
}

/** What of a place its rock is painted with: its stone, its outline, its turf. */
export function rockOf(place: Place): { color: number; edge: number; turf: number } {
  const l = LANDS[place]

  return { color: l.rock, edge: l.edge, turf: l.turf }
}

/** What a place shows at x, y, a pixel of the terminal's at `px`, `pr`. */
export function placeAt(place: Place, x: number, y: number, px: number, pr: number): number {
  const l = LANDS[place]
  const seed = hash(px, pr)
  if (y < 0) return y > -0.22 ? l.turf : seed > 0.85 ? l.grit : l.soil
  if (y < l.near(x)) return l.land[1]
  const land = y < l.far(x)
  const c = land ? l.land[0] : mix(l.sky[1], l.sky[0], y / WORLD_H)

  return l.more ? l.more(x, y, c, land, seed) : c
}

/** What draws a point at x, y (meters), wholly or so much of it; and how wide a pixel is. */
export type Pen = { dot: (x: number, y: number, c: number, much?: number) => void; px: number }

/** The color a sense is waiting in, and the one it has felt enough in. */
const SENSE: Record<SensorKind, number> = { weight: 0xffc46a, light: 0xfff2a8, noise: 0xffa8d8, spark: 0xfff36b }
const FELT = 0x7ee787

function streak(pen: Pen, x0: number, y0: number, x1: number, y1: number, c: number, gap = 1): void {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / pen.px))
  for (let i = 0; i <= n; i += gap) pen.dot(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c)
}

/** Water, moving air, and what machines hang from and are told by: behind what stands there. */
export function paintUnder(g: Game, pen: Pen): void {
  for (const z of g.zones) {
    if (z.kind === 'fall') {
      const run = g.clock * Math.abs(z.vy)
      for (let x = z.x - z.w / 2; x <= z.x + z.w / 2; x += pen.px) {
        const col = Math.round(x / pen.px)
        for (let y = Math.max(0, z.y - z.h / 2); y <= z.y + z.h / 2; y += pen.px) pen.dot(x, y, (((y + run + hash(col, 5) * 6) % 3) + 3) % 3 < 1 ? 0xe8faff : 0x5fb8f0, 0.55)
      }
      // The cloud it falls from.
      for (let x = -z.w * 0.75; x <= z.w * 0.75; x += pen.px) for (let y = 0; y < 0.9 - Math.abs(x) * 0.35; y += pen.px) pen.dot(z.x + x, z.y + z.h / 2 + y, 0xa9c8d6)
    } else if (z.kind === 'wind' && !z.still && (z.vx !== 0 || z.vy !== 0)) {
      const speed = Math.hypot(z.vx, z.vy)
      const [ux, uy] = [z.vx / speed, z.vy / speed]
      const long = Math.abs(ux) * z.w + Math.abs(uy) * z.h
      const wide = Math.abs(uy) * z.w + Math.abs(ux) * z.h
      const many = Math.max(3, Math.round((long * wide) / 3))
      for (let i = 0; i < many; i++) {
        const along = ((((hash(i, z.id) + (g.clock * speed * 0.3) / long) % 1) + 1) % 1) * long - long / 2
        const off = (hash(i, z.id + 7) - 0.5) * wide * 0.9
        for (let k = 0; k < 3; k++) pen.dot(z.x + ux * (along - k * pen.px) - uy * off, z.y + uy * (along - k * pen.px) + ux * off, 0xe6f4ff, 0.5 - k * 0.14)
      }
    }
  }
  for (const o of g.sensors) {
    const m = g.machines.find(d => d.id === o.door)
    if (m) streak(pen, o.x, o.y, m.x0, m.y0, o.on ? shade(FELT, 0.6) : 0x59656f, 3)
  }
  for (const m of g.machines) {
    const b = g.bodies.find(o => o.id === m.body)
    if (!b || b.dead) continue
    if (m.kind === 'swing') streak(pen, m.x0, m.y0, b.x, b.y, 0x93a3b3)
    else if (m.kind === 'press') for (const side of [-0.5, 0.5]) streak(pen, m.x0 + side * b.hw, m.y0 + b.hh + 0.3, m.x0 + side * b.hw, b.y, 0xc3ced9)
    else if (m.kind === 'saw') streak(pen, m.x0, m.y0, m.x1, m.y1, 0x2a333c)
  }
}

/** The gates in the sky, what turns on the machines, and each sense's lamp: before what stands there. */
export function paintOver(g: Game, pen: Pen): void {
  for (const z of g.zones) {
    if (z.kind === 'fall' || z.kind === 'wind') continue
    paintGate(g, z, pen)
  }
  for (const m of g.machines) {
    const b = g.bodies.find(o => o.id === m.body)
    if (!b || b.dead) continue
    const c = Math.cos(b.a)
    const s = Math.sin(b.a)
    const at = (x: number, y: number, ink: number) => pen.dot(b.x + c * x - s * y, b.y + s * x + c * y, ink)
    if (m.kind === 'saw') for (let i = 0; i < 6; i++) at(Math.cos((i * Math.PI) / 3 + g.clock * 9) * b.r, Math.sin((i * Math.PI) / 3 + g.clock * 9) * b.r, 0xf2f6fa)
    else if (m.kind === 'press') for (let x = -b.hw; x < b.hw; x += pen.px) at(x, -b.hh + pen.px * 0.5, Math.floor(x / 0.3) % 2 ? 0xf2b632 : 0x1c1a16)
    else if (m.kind === 'belt') {
      const run = ((g.clock * m.amp) % 0.9) + 0.9
      for (let x = -b.hw + (run % 0.9); x < b.hw; x += 0.9) at(x, b.hh - pen.px * 0.4, 0xf2b632)
    } else if (m.kind === 'wheel') at(0, 0, 0xdbe4ed)
    else if (m.kind === 'door') {
      const o = g.sensors.find(k => k.door === m.id)
      for (const y of [-0.3, 0, 0.3]) at(0, y * b.hh, o?.on ? FELT : SENSE[o?.kind ?? 'weight'])
    }
  }
  for (const o of g.sensors) {
    const ink = o.on ? FELT : SENSE[o.kind]
    pen.dot(o.x, o.y, ink)
    pen.dot(o.x + pen.px, o.y, ink)
    pen.dot(o.x, o.y + pen.px, shade(ink, 0.7))
    pen.dot(o.x + pen.px, o.y + pen.px, shade(ink, 0.7))
  }
}

/** A ring of an element, or a mouth of a portal, seen a little from its side. */
function paintGate(g: Game, z: Zone, pen: Pen): void {
  const c = Math.cos(z.a)
  const s = Math.sin(z.a)
  const at = (x: number, y: number, ink: number, much = 1) => pen.dot(z.x + c * x - s * y, z.y + s * x + c * y, ink, much)
  const slim = Math.max(z.r * 0.3, pen.px)
  if (z.kind === 'portal') for (let y = -z.r; y <= z.r; y += pen.px * 0.7) for (let x = -slim; x <= slim; x += pen.px * 0.7) if ((x / slim) ** 2 + (y / z.r) ** 2 < 1) at(x, y, 0x080616, 0.8)
  const inks = z.kind === 'fire' ? [0xff6a1a, 0xffd166] : z.kind === 'frost' ? [0x8fd4f5, 0xffffff] : z.kind === 'spark' ? [0xd08a3a, 0xfff9c4] : [mouthColor(g.zones, z), shade(mouthColor(g.zones, z), 1.5)]
  const many = Math.ceil((z.r * 5) / pen.px)
  const beat = Math.floor(g.clock * 8)
  for (let i = 0; i < many; i++) {
    const t = (i / many) * Math.PI * 2
    at(Math.sin(t) * slim, Math.cos(t) * z.r, inks[hash(i, beat + z.id) > 0.6 ? 1 : 0]!)
  }
}

/**
 * What a barrier shows at lx, ly in its own frame (hw by hh from its middle,
 * `px` a pixel's width): a color, null where it is seen through, or undefined
 * where it is not a barrier.
 */
export function barrierAt(mat: Material, color: number, lx: number, ly: number, hw: number, hh: number, px: number): number | null | undefined {
  const col = Math.round(lx / px)
  const row = Math.round(ly / px)
  if (mat === 'web') return (col + row) % 3 === 0 || (col - row) % 4 === 0 ? color : null
  if (mat === 'field') return Math.abs(hw > hh ? ly : lx) < px * 0.6 ? 0xf2ffff : (col + row) % 2 === 0 ? color : null
  if (mat === 'slime') return hash(col, row) > 0.93 ? 0xc8ff9a : mix(shade(color, 1.2), shade(color, 0.6), (hh - ly) / (2 * hh))
  if (mat === 'thorn') return hash(col, row) > 0.9 ? 0xd8556a : (col * 2 + row) % 3 === 0 ? shade(color, 1.3) : (col + row * 2) % 5 === 0 ? shade(color, 0.55) : color
  if (mat === 'crystal') return [shade(color, 1.35), color, shade(color, 0.75), shade(color, 0.55)][(((Math.floor((lx * 1.7 + ly) / 0.55) % 4) + 4) % 4)]!
  if (mat === 'glacier') return Math.abs(lx - ly * 0.4 - Math.sin(ly * 2.3) * 0.2) < px * 0.5 ? 0xf4fcff : hash(Math.floor(lx / 0.7), Math.floor(ly / 0.5)) > 0.6 ? shade(color, 0.85) : color

  return undefined
}

/** Something on its way under the ground: the earth it throws up. */
export function paintMound(b: Body, pen: Pen, turf: number, soil = 0x5f432c): void {
  for (let x = -b.r; x <= b.r; x += pen.px) for (let y = 0; y < (1 - Math.abs(x) / b.r) * b.r * 0.8; y += pen.px) pen.dot(b.x + x, y, y > b.r * 0.45 ? turf : soil)
}
