// How what stands in the way looks: the rock of each place, the barriers, the
// machines, the gates in the sky, the senses and what they open.
//
// Everything here says by its look what it answers to: a web is thin and dry,
// slime wet, crystal brittle, a field nothing but light; a door wears the sign
// of the sense that opens it; two mouths of one color lead to each other.
//
// Pure, like engine.ts. What runs on the clock is drawn running by the same
// law the physics has it move by (`poseOf` in world.ts), so a picture shown at
// any moment has it where it is.

import { hexColor, isRock, mix, shade, type Body, type Game } from './engine'
import { DOWN, S, SLANT, dots, hash, linear, loop, morePaints, n, place, px, radial, stop, stroke, sx, sy, tinted, view } from './ink'
import type { Place } from './levels'
import { mouthColor, poseOf, stopped, type Machine, type Sensor, type SensorKind, type Zone } from './world'

type Pt = [number, number]

const down = (id: string, ...stops: [number, string, number?][]) => ({ [id]: linear(id, stops.map(([t, c, a]) => stop(t, c, a)).join(''), DOWN) })
const slant = (id: string, ...stops: [number, string, number?][]) => ({ [id]: linear(id, stops.map(([t, c, a]) => stop(t, c, a)).join(''), SLANT) })
const over = (id: string, ...stops: [number, string, number?][]) => ({ [id]: linear(id, stops.map(([t, c, a]) => stop(t, c, a)).join(''), '') })
morePaints({
  // Barriers.
  ...down('pw-gel', [0, '#c8ff9a', 0.86], [0.35, '#6fd64f', 0.8], [1, '#1f7f38', 0.92]),
  ...slant('pw-glacier', [0, '#f0fbff', 0.5], [0.4, '#7fc4ea', 0.16], [1, '#0f4a7a', 0.6]),
  ...over('pw-fieldv', [0, '#7af0ff', 0], [0.3, '#7af0ff', 0.4], [0.5, '#f2ffff', 0.72], [0.7, '#7af0ff', 0.4], [1, '#7af0ff', 0]),
  ...down('pw-fieldh', [0, '#7af0ff', 0], [0.3, '#7af0ff', 0.4], [0.5, '#f2ffff', 0.72], [0.7, '#7af0ff', 0.4], [1, '#7af0ff', 0]),
  // Machines.
  'pw-ball': radial('pw-ball', stop(0, '#b4c0cc') + stop(0.4, '#5d6976') + stop(1, '#1b2128'), ' fx="0.34" fy="0.28"'),
  ...slant('pw-steel', [0, '#dbe4ed'], [0.3, '#93a3b3'], [0.55, '#b9c6d2'], [1, '#4d5b6a']),
  ...slant('pw-door', [0, '#8996a4'], [0.5, '#5b6875'], [1, '#2f3842']),
  ...over('pw-rod', [0, '#59656f'], [0.35, '#e6edf4'], [1, '#59656f']),
  ...slant('pw-brass', [0, '#ffe9a8'], [0.4, '#d9a441'], [1, '#7a4f14']),
  // Water, and light spilling from a gate.
  ...down('pw-fall', [0, '#d8f6ff', 0.5], [0.2, '#8fdcff', 0.3], [1, '#5fb8f0', 0.42]),
  'pw-mist': radial('pw-mist', stop(0, '#f2fcff', 0.7) + stop(0.5, '#d8f4ff', 0.3) + stop(1, '#d8f4ff', 0)),
  // Rock, by place.
  ...slant('pw-iron', [0, '#8d7a72'], [0.45, '#5c4c48'], [1, '#352a2a']),
  ...slant('pw-alp', [0, '#a9bccb'], [0.45, '#6d8396'], [1, '#3b4f62']),
  ...slant('pw-ashlar', [0, '#b0b39a'], [0.45, '#7d8570'], [1, '#48533f']),
  ...slant('pw-basalt', [0, '#8d88a4'], [0.45, '#5d5976'], [1, '#322f48']),
  ...slant('pw-geode', [0, '#8a7cc8'], [0.45, '#544a90'], [1, '#2a2456']),
})

// ---------------------------------------------------------------------------
// Rock, as each place has it

/** What a place's rock is painted with, its outline, the lines through it, and what covers its top: under, over, and what stands up out of it. */
type RockLook = { paint: string; edge: string; line: string; cap: [string, string, string]; thick: number }

const ROCKS: Record<Place, RockLook> = {
  meadow: { paint: 'pd-rock', edge: '#2f2a25', line: '#3b352f', cap: ['#3f7a33', '#77b955', '#5f9f45'], thick: 7 },
  foundry: { paint: 'pw-iron', edge: '#1c1414', line: '#2a1f1f', cap: ['#3a424c', '#c4ced9', ''], thick: 6 },
  peaks: { paint: 'pw-alp', edge: '#1f2f3e', line: '#2f4456', cap: ['#9fc3d8', '#ffffff', ''], thick: 9 },
  garden: { paint: 'pw-ashlar', edge: '#232b1c', line: '#39432f', cap: ['#3f7a35', '#a8dc62', '#5f9f45'], thick: 7 },
  stormhold: { paint: 'pw-basalt', edge: '#191728', line: '#282540', cap: ['#5a3a70', '#c08ad0', '#8f62a4'], thick: 6 },
  hollow: { paint: 'pw-geode', edge: '#161232', line: '#8f82d8', cap: ['#1f7a78', '#6ff0d0', '#3fc0a4'], thick: 5 },
}

/** Where a level line crosses an outline, each end a little in from the edge; null where it hardly does. */
function across(pts: Pt[], y: number, pad = 0.18): Pt | null {
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]!
    const [x2, y2] = pts[(i + 1) % pts.length]!
    if ((y1 - y) * (y2 - y) > 0 || y1 === y2) continue
    const x = x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)
    lo = Math.min(lo, x)
    hi = Math.max(hi, x)
  }

  return hi - lo > pad * 2 + 0.15 ? [lo + pad, hi - pad] : null
}

/** The same, for a plumb line: from its foot to its top. */
const upright = (pts: Pt[], x: number, pad = 0.12): Pt | null => across(pts.map(([a, b]): Pt => [b, a]), x, pad)

/**
 * Rock where the land rises, drawn where it stands (it never moves): its
 * outline filled with its place's stone, lit from the upper left, what runs
 * through it, and what grows or lies along every edge that faces the sky;
 * ice, where it is slippery.
 */
export function rockLook(b: Body, where: Place): string {
  const look = ROCKS[where]
  const pts: Pt[] = []
  for (let i = 0; i < b.verts.length; i += 2) pts.push([b.x + b.verts[i]!, b.y + b.verts[i + 1]!])
  const k = pts.length
  const seed = Math.round((b.x + 40) * 13 + b.y * 31)
  const bottom = Math.min(...pts.map(p => p[1]))
  const top = Math.max(...pts.map(p => p[1]))
  const left = Math.min(...pts.map(p => p[0]))
  const right = Math.max(...pts.map(p => p[0]))
  let out = `<polygon points="${pts.map(([x, y]) => `${n(sx(x))},${n(sy(y))}`).join(' ')}" fill="url(#${look.paint})" stroke="${look.edge}" stroke-width="2.5" stroke-linejoin="round"/>`
  let lines = ''
  let lit = ''
  const bits: Pt[] = []
  if (where === 'meadow' || where === 'peaks') {
    // Strata, and a few stones bedded in it; on the peaks, veins of ice across them.
    for (let y = bottom + 0.55; y < top - 0.35; y += 0.7) {
      const span = across(pts, y)
      if (span) lines += `M${n(sx(span[0]))} ${n(sy(y))}Q${n(sx((span[0] + span[1]) / 2))} ${n(sy(y) + (hash(seed + Math.round(y * 10)) - 0.5) * 6)} ${n(sx(span[1]))} ${n(sy(y))}`
    }
    for (let i = 0; i < 5; i++) {
      const y = bottom + 0.3 + hash(seed + i) * Math.max(0.1, top - bottom - 0.8)
      const span = across(pts, y, 0.3)
      if (span) bits.push([sx(span[0] + hash(seed + i + 9) * (span[1] - span[0])), sy(y)])
    }
    if (where === 'peaks') for (let x = left + 0.7; x < right - 0.4; x += 1.5) {
      const span = upright(pts, x, 0.25)
      if (span) lit += `M${n(sx(x))} ${n(sy(span[1]))}l${n((hash(seed + Math.round(x)) - 0.5) * 16)} ${n((span[1] - span[0]) * S * 0.36)}l${n((hash(seed + Math.round(x) + 5) - 0.5) * 18)} ${n((span[1] - span[0]) * S * 0.3)}`
    }
  } else if (where === 'foundry') {
    // Plates bolted on, seams between them.
    for (let y = bottom + 0.9; y < top - 0.3; y += 0.9) {
      const span = across(pts, y, 0.05)
      if (span) lines += `M${n(sx(span[0]))} ${n(sy(y))}H${n(sx(span[1]))}`
    }
    for (let x = left + 1.1; x < right - 0.3; x += 1.3) {
      const span = upright(pts, x, 0.04)
      if (!span) continue
      lines += `M${n(sx(x))} ${n(sy(span[0]))}V${n(sy(span[1]))}`
      for (let y = span[0] + 0.24; y < span[1] - 0.1; y += 0.45) bits.push([sx(x) - 5, sy(y)], [sx(x) + 5, sy(y)])
    }
  } else if (where === 'garden') {
    // Cut stone, course on course.
    let r = 0
    for (let y = bottom; y < top; y += 0.5, r++) {
      const span = across(pts, y + 0.001, 0.03)
      if (span && r > 0) lines += `M${n(sx(span[0]))} ${n(sy(y))}H${n(sx(span[1]))}`
      const mid = across(pts, Math.min(top - 0.05, y + 0.25), 0.12)
      if (mid) for (let x = mid[0] + (r % 2 ? 0.35 : 0.75); x < mid[1]; x += 0.9) lines += `M${n(sx(x))} ${n(sy(y) - 1)}v${n(-Math.min(0.5, top - y) * S + 2)}`
    }
  } else if (where === 'stormhold') {
    // Columns, as basalt stands.
    for (let x = left + 0.34; x < right - 0.1; x += 0.36 + hash(seed + Math.round(x * 7)) * 0.2) {
      const span = upright(pts, x, 0.04)
      if (!span) continue
      lines += `M${n(sx(x))} ${n(sy(span[0]))}V${n(sy(span[1]))}`
      const y = span[0] + hash(seed + Math.round(x * 9)) * (span[1] - span[0])
      if (span[1] - span[0] > 0.8) lines += `M${n(sx(x))} ${n(sy(y))}h${n(11 + hash(seed + Math.round(x * 5)) * 5)}`
      lit += `M${n(sx(x) + 1.8)} ${n(sy(span[0]))}V${n(sy(span[1]))}`
    }
  } else {
    // Crystal in the stone: seams of light, and points of it.
    for (let i = 0; i < Math.min(9, 3 + (right - left) * 0.7); i++) {
      const y = bottom + 0.25 + hash(seed + i * 5) * Math.max(0.1, top - bottom - 0.5)
      const span = across(pts, y, 0.35)
      if (!span) continue
      const x = sx(span[0] + hash(seed + i * 5 + 1) * (span[1] - span[0]))
      if (i % 2) bits.push([x, sy(y)])
      else lit += `M${n(x)} ${n(sy(y) - 8)}l5 6l-3 9l-6 -4z`
    }
    for (let x = left + 0.8; x < right - 0.5; x += 1.7) {
      const span = upright(pts, x, 0.2)
      if (span) lines += `M${n(sx(x))} ${n(sy(span[1]))}l${n((hash(seed + Math.round(x * 3)) - 0.5) * 30)} ${n((span[1] - span[0]) * S * 0.5)}l${n((hash(seed + Math.round(x * 3) + 2) - 0.5) * 34)} ${n((span[1] - span[0]) * S * 0.36)}`
    }
  }
  if (lines) out += `<path d="${lines}" stroke="${look.line}" stroke-width="1.6" fill="none" opacity="${where === 'hollow' ? 0.35 : 0.55}"/>`
  if (lit) out += where === 'hollow' ? `<path d="${lit}" fill="#a8f0ff" opacity="0.75"/>` : `<path d="${lit}" stroke="${where === 'peaks' ? '#dff4ff' : '#b0abc8'}" stroke-width="1.3" fill="none" stroke-linejoin="round" opacity="0.4"/>`
  if (bits.length) {
    const [size, ink] = where === 'foundry' ? [2.6, '#a8938a'] : where === 'hollow' ? [3, '#ff9af0'] : [5, where === 'peaks' ? '#4b6072' : '#5a534a']
    out += `<path d="${dots(bits)}" stroke="${ink}" stroke-width="${size}" stroke-linecap="round" opacity="0.9"/>`
  }
  // Each edge by the way it faces: a cover on what faces the sky, and what hangs from what faces the ground.
  let cap = ''
  let tufts = ''
  let hang = ''
  const icy = b.friction < 0.2
  for (let i = 0; i < k; i++) {
    const [x1, y1] = pts[i]!
    const [x2, y2] = pts[(i + 1) % k]!
    const len = Math.hypot(x2 - x1, y2 - y1)
    // (Counter-clockwise: a top edge runs from right to left.)
    const run = (x2 - x1) / (len || 1)
    if (run < -0.5) {
      cap += `M${n(sx(x1))} ${n(sy(y1))}L${n(sx(x2))} ${n(sy(y2))}`
      if (look.cap[2] && !icy) for (let t = 0.12; t < 1; t += 0.6 / Math.max(1, len)) tufts += `M${n(sx(x1 + (x2 - x1) * t) - 3)} ${n(sy(y1 + (y2 - y1) * t) + 1)}l2 -6l2 5l2 -7l2 8`
    } else if (run > 0.7 && Math.min(y1, y2) > 0.3 && len > 0.8) {
      for (let t = 0.08; t < 0.95; t += (0.26 + hash(seed + Math.round(t * 50)) * 0.3) / len) {
        const x = n(sx(x1 + (x2 - x1) * t))
        const y = n(sy(y1 + (y2 - y1) * t))
        const long = 4 + hash(seed + Math.round(t * 90) + 3) * 9
        hang += where === 'garden' ? `M${x} ${y}q${n((hash(seed + Math.round(t * 70)) - 0.5) * 8)} ${n(long * 0.6)} 0 ${n(long * 1.3)}` : `M${n(Number(x) - 2.6)} ${y}l2.6 ${n(long)}l2.6 ${n(-long)}z`
      }
    }
  }
  if (hang && (where === 'peaks' || where === 'hollow')) out += `<path d="${hang}" fill="${where === 'peaks' ? '#d8f2ff' : '#2a2456'}" opacity="0.9"/>`
  if (hang && where === 'garden') out += stroke(hang, '#4f8a3c', 2.2)
  if (!cap) return out
  if (icy) return `${out}<path d="${cap}" stroke="#8fd0ee" stroke-width="7" stroke-linecap="round" fill="none"/><path d="${cap}" stroke="#f4fdff" stroke-width="2.6" stroke-linecap="round" fill="none" transform="translate(0 -1.8)"/>`
  out += `<path d="${cap}" stroke="${look.cap[0]}" stroke-width="${look.thick}" stroke-linecap="${where === 'foundry' ? 'butt' : 'round'}" fill="none"/><path d="${cap}" stroke="${look.cap[1]}" stroke-width="${n(look.thick * (where === 'peaks' ? 0.62 : 0.34))}" stroke-linecap="round" fill="none" transform="translate(0 ${n(-look.thick * 0.27)})"/>`
  if (tufts) out += `<path d="${tufts}" stroke="${look.cap[2]}" stroke-width="1.6" fill="none" stroke-linejoin="round"/>`

  return out
}

// ---------------------------------------------------------------------------
// Barriers, each in its own frame (pixels, y down)

/** A wall's frame: `u` along its long side and `v` across it, each from -0.5 to 0.5, so what is drawn up a wall is drawn along a roof. */
function along(w: number, h: number): { tall: boolean; long: number; short: number; at: (u: number, v: number) => Pt } {
  const tall = h >= w

  return { tall, long: tall ? h : w, short: tall ? w : h, at: (u, v) => (tall ? [v * w, u * h] : [u * w, v * h]) }
}

const xy = ([x, y]: Pt) => `${n(x)} ${n(y)}`

/** A web: threads from its heart to all round its edge, rings slung between them, dew on it, and who spun it. */
function webLook(w: number, h: number, seed: number, lite: boolean): string {
  const c: Pt = [(hash(seed) - 0.5) * w * 0.25, (hash(seed + 1) - 0.5) * h * 0.2]
  const rays = Math.max(9, Math.min(16, Math.round((w + h) / 13)))
  const rim = Array.from({ length: rays }, (_, i): Pt => {
    let s = ((i + (hash(seed + i + 2) - 0.5) * 0.5) / rays) * 2 * (w + h)
    if (s < 0) s += 2 * (w + h)
    if (s < w) return [s - w / 2, -h / 2]
    if (s < w + h) return [w / 2, s - w - h / 2]
    if (s < 2 * w + h) return [w * 1.5 + h - s, h / 2]

    return [-w / 2, h * 1.5 + 2 * w - s]
  })
  const mid = (p: Pt, t: number): Pt => [c[0] + (p[0] - c[0]) * t, c[1] + (p[1] - c[1]) * t]
  let threads = ''
  for (const p of rim) threads += `M${xy(c)}L${xy(p)}`
  let rings = ''
  for (const t of lite ? [0.34, 0.68] : [0.2, 0.4, 0.6, 0.82]) {
    rim.forEach((p, i) => {
      const q = rim[(i + 1) % rays]!
      if (i === 0) rings += `M${xy(mid(p, t))}`
      rings += `Q${xy(mid([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], t * 0.78))} ${xy(mid(q, t))}`
    })
  }
  const dew = Array.from({ length: 7 }, (_, i) => mid(rim[(i * 3) % rays]!, [0.4, 0.6, 0.82][i % 3]!))

  return (
    `<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" rx="4" fill="#dfe9f5" opacity="0.13"/>` +
    `<path d="${threads}" stroke="#f4f8ff" stroke-width="1.5" opacity="0.9"/><path d="${rings}" stroke="#e2eaf5" stroke-width="1.2" fill="none" opacity="0.85"/>` +
    (lite ? '' : `<path d="${dots(dew)}" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/><g transform="translate(${xy(mid(rim[2]!, 0.5))})"><path d="M-6 -4Q-3 -5 0 0Q3 -5 6 -4M-7 0H7M-6 5Q-3 4 0 0Q3 4 6 5" stroke="#1a1620" stroke-width="1.1" fill="none"/><ellipse rx="3" ry="3.6" fill="#2a2230"/><path d="M-1 -1.4h.01M1 -1.4h.01" stroke="#ff6a6a" stroke-width="1.4" stroke-linecap="round"/></g>`)
  )
}

/** Slime's outline, bulging one way or the other as it wobbles (`k` 0 or 1). */
function lump(w: number, h: number, k: number): string {
  const r = Math.min(8, w / 3, h / 3)
  const side = (dx: number, dy: number, i0: number) => {
    const len = Math.abs(dx) + Math.abs(dy)
    const m = Math.max(1, Math.round(len / 24))
    let d = ''
    for (let i = 0; i < m; i++) {
      const out = (i + i0 + k) % 2 ? 2.6 : -1.6
      d += `q${n(dx / m / 2 + (dy / len) * out)} ${n(dy / m / 2 - (dx / len) * out)} ${n(dx / m)} ${n(dy / m)}`
    }

    return d
  }
  const [W, H] = [w - 2 * r, h - 2 * r]

  return `M${n(-W / 2)} ${n(-h / 2)}${side(W, 0, 0)}q${n(r)} 0 ${n(r)} ${n(r)}${side(0, H, 1)}q0 ${n(r)} ${n(-r)} ${n(r)}${side(-W, 0, 0)}q${n(-r)} 0 ${n(-r)} ${n(-r)}${side(0, -H, 1)}q0 ${n(-r)} ${n(r)} ${n(-r)}Z`
}

/** Slime: see-through and wet, wobbling where it stands, bubbles rising in it. */
function slimeLook(w: number, h: number, seed: number, lite: boolean): string {
  const a = lump(w, h, 0)
  const wobble = lite ? '' : `<animate attributeName="d" values="${a};${lump(w, h, 1)};${a}" calcMode="spline" keySplines=".4 0 .6 1;.4 0 .6 1" dur="1.9s" begin="${loop(1.9, seed * 0.3)}" repeatCount="indefinite"/>`
  let bubbles = ''
  for (let i = 0; i < (lite ? 0 : Math.min(5, 2 + Math.round(h / 40))); i++) {
    const period = 2.4 + i * 0.7
    const time = `dur="${n(period)}s" begin="${loop(Math.round(period * 10) / 10, i * 1.3 + seed * 0.1)}" repeatCount="indefinite"`
    bubbles += `<circle cx="${n((hash(seed + i) - 0.5) * (w - 14))}" cy="0" r="${n(1.8 + hash(seed + i + 7) * 2.2)}"><animate attributeName="cy" values="${n(h / 2 - 6)};${n(-h / 2 + 7)}" ${time}/><animate attributeName="opacity" values="0;0.9;0.9;0" ${time}/></circle>`
  }

  return (
    `<path d="${a}" fill="url(#pw-gel)" stroke="#1a5a24" stroke-width="2.4" stroke-linejoin="round">${wobble}</path>` +
    (bubbles ? `<g fill="#eaffd2" fill-opacity="0.35" stroke="#f4ffe6" stroke-width="1">${bubbles}</g>` : '') +
    `<path d="M${n(-w / 2 + 6)} ${n(-h / 2 + 12)}q-1 ${n(h * 0.2)} 0 ${n(h * 0.4)}M${n(-w / 2 + 6)} ${n(-h / 2 + 18 + h * 0.4)}v5" stroke="#f6ffe8" stroke-width="3.2" stroke-linecap="round" fill="none" opacity="0.75"/>` +
    `<path d="M${n(w / 2 - 6)} ${n(h / 2 - 8)}q1 ${n(-h * 0.14)} 0 ${n(-h * 0.28)}" stroke="#12501f" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.4"/>`
  )
}

/** Thorns: dry stems wound round each other, spikes all along them, and a few flowers. */
function thornLook(w: number, h: number, seed: number, lite: boolean): string {
  const f = along(w, h)
  const steps = Math.max(3, Math.round(f.long / 20))
  const stems = Math.max(2, Math.min(4, Math.round(f.short / 11)))
  let vines = ''
  let spikes = ''
  for (let j = 0; j < stems; j++) {
    const v = (i: number) => (((j + 0.5) / stems - 0.5) * 0.5 + (((i + j) % 2 ? 0.2 : -0.2) * (0.6 + 0.6 * hash(seed + i * 7 + j)))) * 0.98
    let at = f.at(-0.5, v(0))
    vines += `M${xy(at)}`
    for (let i = 1; i <= steps; i++) {
      const to = f.at(i / steps - 0.5, v(i))
      const half = f.at((i - 0.5) / steps - 0.5, v(i - 1))
      const back = f.at((i - 0.5) / steps - 0.5, v(i))
      vines += `C${xy(half)} ${xy(back)} ${xy(to)}`
      const m: Pt = [(at[0] + to[0]) / 2, (at[1] + to[1]) / 2]
      const a = hash(seed + i * 5 + j * 11) * Math.PI * 2
      const [c, s] = [Math.cos(a), Math.sin(a)]
      spikes += `M${n(m[0] - s * 2.6)} ${n(m[1] + c * 2.6)}L${n(m[0] + c * 9)} ${n(m[1] + s * 9)}L${n(m[0] + s * 2.6)} ${n(m[1] - c * 2.6)}Z`
      at = to
    }
  }
  const buds: Pt[] = lite ? [] : Array.from({ length: Math.min(5, 1 + Math.round(f.long / 40)) }, (_, i) => f.at((i + 0.3 + hash(seed + i + 60) * 0.5) / Math.min(5, 1 + Math.round(f.long / 40)) - 0.5, (hash(seed + i + 70) - 0.5) * 0.7))

  return (
    `<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" rx="7" fill="#17240f" opacity="0.62"/>` +
    `<path d="${spikes}" fill="#cfd8a4" stroke="#1d2a14" stroke-width="1.1" stroke-linejoin="round"/>` +
    stroke(vines, '#1d2a14', 7.4) +
    stroke(vines, '#5b7f3a', 4.4) +
    `<g transform="translate(-0.8 -0.8)">${stroke(vines, '#a9c66a', 1.2)}</g>` +
    (buds.length ? `<path d="${dots(buds)}" stroke="#7a1f38" stroke-width="9" stroke-linecap="round"/><path d="${dots(buds)}" stroke="#e0476a" stroke-width="6.4" stroke-linecap="round"/><path d="${dots(buds.map(([x, y]) => [x - 0.8, y - 0.8]))}" stroke="#ffb0c0" stroke-width="2.2" stroke-linecap="round"/>` : '')
  )
}

/** A wall cut into facets, each in one of five tones from bright to dark: crystal, and ice as hard as it. */
function facets(w: number, h: number, seed: number, tones: string[], step: number, edge: string, thin: string): string {
  const f = along(w, h)
  const k = Math.max(2, Math.round(f.long / step))
  const L = Array.from({ length: k + 1 }, (_, i) => f.at(i / k - 0.5 + (i > 0 && i < k ? (hash(seed + i) - 0.5) * 0.4 / k : 0), -0.5))
  const R = Array.from({ length: k + 1 }, (_, i) => f.at(i / k - 0.5 + (i > 0 && i < k ? (hash(seed + i + 20) - 0.5) * 0.4 / k : 0), 0.5))
  const M = Array.from({ length: k }, (_, i) => f.at((i + 0.5) / k - 0.5, (hash(seed + i + 40) - 0.5) * 0.5))
  const by = ['', '', '', '', '']
  const tri = (t: number, ...p: Pt[]) => (by[t] += `M${p.map(xy).join(' ')}Z`)
  tri(0, L[0]!, R[0]!, M[0]!)
  tri(4, L[k]!, R[k]!, M[k - 1]!)
  for (let i = 0; i < k; i++) {
    tri(i % 2 ? 1 : 0, L[i]!, M[i]!, L[i + 1]!)
    tri(i % 2 ? 4 : 3, R[i]!, M[i]!, R[i + 1]!)
    if (i + 1 < k) {
      tri(2, M[i]!, L[i + 1]!, M[i + 1]!)
      tri(i % 2 ? 2 : 3, M[i]!, R[i + 1]!, M[i + 1]!)
    }
  }

  return (
    `<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" fill="${tones[2]}" stroke="${edge}" stroke-width="3" stroke-linejoin="round"/>` +
    by.map((d, t) => (d ? `<path d="${d}" fill="${tones[t]}" stroke="${thin}" stroke-width="0.8" stroke-linejoin="round"/>` : '')).join('')
  )
}

const CRYSTAL = ['#f6ecff', '#dcc2ff', '#b58cf6', '#8f62dd', '#6a40c0']
const GLACIER = ['#f2fcff', '#c0e6f7', '#86c8e8', '#559fca', '#3478a8']

/** Crystal, cut and lit from inside, a gleam running over it. */
function crystalLook(w: number, h: number, seed: number, lite: boolean): string {
  const gleam = lite
    ? ''
    : [0, 1, 2]
        .map(i => {
          const x = (hash(seed + i * 3) - 0.5) * (w - 8)
          const y = (hash(seed + i * 3 + 1) - 0.5) * (h - 12)

          return `<path transform="translate(${n(x)} ${n(y)})" d="M0 -7L1.4 -1.4L7 0L1.4 1.4L0 7L-1.4 1.4L-7 0L-1.4 -1.4Z" fill="#ffffff" opacity="0"><animate attributeName="opacity" values="0;0;1;0" keyTimes="0;0.8;0.9;1" dur="${n(2.6 + i)}s" begin="${loop(Math.round((2.6 + i) * 10) / 10, i * 0.9 + seed * 0.1)}" repeatCount="indefinite"/></path>`
        })
        .join('')

  return (lite ? '' : `<ellipse rx="${n(w * 0.5 + 26)}" ry="${n(h * 0.5 + 22)}" fill="${tinted('g', 0xb58cf6)}"/>`) + facets(w, h, seed, CRYSTAL, 27, '#472490', '#f4e8ff') + gleam
}

/** Ice from before there were bugs: blue to its heart, snow on it, and something in it that did not get out in time. */
function glacierLook(w: number, h: number, seed: number, lite: boolean): string {
  const f = along(w, h)
  let old = ''
  if (!lite && f.short > 26 && f.long > 60) {
    const [x, y] = f.at(0.14, 0)
    old = `<path transform="translate(${n(x)} ${n(y)}) rotate(${n(hash(seed) * 70 - 35)})" d="M0 0c3 -3 7 0 5 4c-2 5 -10 4 -11 -2c-1 -8 9 -12 15 -6c7 8 -1 19 -12 17M-9 9l-5 5M-3 12l-2 6M4 12l1 6M10 8l4 4" stroke="#1d4f78" stroke-width="2.6" fill="none" stroke-linecap="round" opacity="0.5"/>`
  }
  let snow = `M${n(-w / 2 - 3)} ${n(-h / 2 + 5)}`
  const m = Math.max(2, Math.round(w / 14))
  for (let i = 0; i < m; i++) snow += `q${n(w / m / 2)} ${n(i % 2 ? 7 : 3)} ${n((w + 6) / m)} 0`
  snow += `q0 -9 -7 -9H${n(-w / 2 + 4)}q-7 0 -7 9Z`

  return facets(w, h, seed, GLACIER, 38, '#1f5f8c', '#eafaff') + `<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" fill="url(#pw-glacier)"/>${old}<path d="${snow}" fill="#f7fdff" stroke="#a8cfe2" stroke-width="1.2" stroke-linejoin="round"/>`
}

/** A field of force: light strung between two irons, humming; nothing to it but that. */
function fieldLook(w: number, h: number, seed: number, lite: boolean): string {
  const f = along(w, h)
  const wave = (k: number) => {
    let d = `M${xy(f.at(-0.47, 0))}`
    const m = Math.max(4, Math.round(f.long / 14))
    for (let i = 1; i <= m; i++) d += ` ${xy(f.at(-0.47 + (0.94 * i) / m, i === m ? 0 : (hash(seed + i * 3 + k * 50) - 0.5) * 0.9))}`

    return d
  }
  const end = (u: number) => {
    const [x, y] = f.at(u, 0)
    const [a, b] = f.tall ? [f.short + 10, 8] : [8, f.short + 10]

    return `<rect x="${n(x - a / 2)}" y="${n(y - b / 2)}" width="${n(a)}" height="${n(b)}" rx="2.5" fill="url(#pw-steel)" stroke="#1b2128" stroke-width="2"/>`
  }
  const flick = (values: string, shift: number) => `<animate attributeName="opacity" values="${values}" calcMode="discrete" dur="0.4s" begin="${loop(0.4, shift)}" repeatCount="indefinite"/>`

  return (
    `<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" fill="url(#pw-field${f.tall ? 'v' : 'h'})">${lite ? '' : `<animate attributeName="opacity" values="1;0.65;1" dur="1.3s" begin="${loop(1.3)}" repeatCount="indefinite"/>`}</rect>` +
    `<path d="${wave(0)}" stroke="#e8ffff" stroke-width="1.8" fill="none" stroke-linejoin="round">${lite ? '' : flick('1;0.2;0.7;0', 0)}</path>` +
    (lite ? '' : `<path d="${wave(1)}" stroke="#a8f4ff" stroke-width="1.6" fill="none" stroke-linejoin="round">${flick('0;1;0.2;0.8', 0)}</path>`) +
    end(-0.5 + 3 / f.long) +
    end(0.5 - 3 / f.long)
  )
}

const BARRIERS: Record<string, (w: number, h: number, seed: number, lite: boolean) => string> = { web: webLook, slime: slimeLook, thorn: thornLook, crystal: crystalLook, glacier: glacierLook, field: fieldLook }

/** A barrier in its own frame; '' for any other block. */
export function barrierLook(b: Body, lite = false): string {
  return BARRIERS[b.mat]?.(b.hw * 2 * S, b.hh * 2 * S, b.id * 7, lite) ?? ''
}

// ---------------------------------------------------------------------------
// The sign of each sense

const SIGNS: Record<SensorKind, string> = {
  weight: '<path d="M-6.4 6L-4.4 -2.4H4.4L6.4 6Z"/><path d="M-2.8 -2.6a2.9 2.9 0 1 1 5.6 0" fill="none" stroke-width="2"/>',
  light: '<path d="M-8 0Q0 -8 8 0Q0 8 -8 0Z" fill="none" stroke-width="1.8"/><circle r="2.7"/>',
  noise: '<path d="M-7.4 -2.4H-3.4L1.4 -6.4V6.4L-3.4 2.4H-7.4Z"/><path d="M4 -3.4Q6 0 4 3.4M6.6 -5.6Q9.6 0 6.6 5.6" fill="none" stroke-width="1.6" stroke-linecap="round"/>',
  spark: '<path d="M1.6 -8.4L-5.4 1.2H-0.8L-2 8.4L5.4 -1.8H0.8Z"/>',
}

/** A sense's sign, lit green once it has felt enough, waiting amber till then. */
function sign(kind: SensorKind, on: boolean, k = 1): string {
  const c = on ? '#8dffa4' : '#ffd38a'

  return `<g transform="scale(${n(k)})" fill="${c}" stroke="${c}" stroke-width="0.6" stroke-linejoin="round">${SIGNS[kind]}</g>`
}

// ---------------------------------------------------------------------------
// Machines

/** Yellow and black along the foot of what comes down, or slides: x from `a` to `b` at `y`. */
const warning = (a: number, b: number, y: number, thick: number) =>
  `<path d="M${n(a)} ${n(y)}H${n(b)}" stroke="#f2b632" stroke-width="${n(thick)}"/><path d="M${n(a)} ${n(y)}H${n(b)}" stroke="#1c1a16" stroke-width="${n(thick)}" stroke-dasharray="6 6"/>`

/** A blade's teeth, all round. */
function teeth(r: number): string {
  const k = Math.max(12, Math.round(r * 0.9))
  let d = ''
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2
    const b = ((i + 0.72) / k) * Math.PI * 2
    d += `${i ? 'L' : 'M'}${n(Math.cos(a) * r)} ${n(Math.sin(a) * r)}L${n(Math.cos(b) * r * 0.8)} ${n(Math.sin(b) * r * 0.8)}`
  }

  return `${d}Z`
}

/**
 * A machine's moving part, in its own body's frame (pixels, y down): the ball
 * and the chain it hangs by, the blade, the head of a press, one of a wheel's
 * bars, a belt with its treads running, a fan with its blades going round, a
 * door with the sign of what opens it. `running`: it is not stopped.
 */
export function machineLook(m: Machine, b: Body, running: boolean, sense: SensorKind | null = null, open = false): string {
  const w = b.hw * 2 * S
  const h = b.hh * 2 * S
  const x0 = -w / 2
  const y0 = -h / 2
  if (m.kind === 'swing') {
    const r = b.rad * S
    const L = m.x1 * S

    return (
      `<path d="M0 ${n(-r + 2)}V${n(-L)}" stroke="#14181d" stroke-width="7" stroke-linecap="round"/><path d="M0 ${n(-r + 2)}V${n(-L)}" stroke="#a7b4c1" stroke-width="3.6" stroke-linecap="round" stroke-dasharray="5 5.6"/>` +
      `<rect x="-6" y="${n(-r - 6)}" width="12" height="9" rx="2.5" fill="#3a444f" stroke="#14181d" stroke-width="2"/><circle r="${n(r)}" fill="url(#pw-ball)" stroke="#14181d" stroke-width="2.6"/>` +
      `<path d="M${n(-r * 0.94)} ${n(r * 0.1)}Q0 ${n(r * 0.52)} ${n(r * 0.94)} ${n(r * 0.1)}" stroke="#11151a" stroke-width="3" fill="none" opacity="0.55"/><ellipse cx="${n(-r * 0.34)}" cy="${n(-r * 0.42)}" rx="${n(r * 0.24)}" ry="${n(r * 0.14)}" transform="rotate(-34 ${n(-r * 0.34)} ${n(-r * 0.42)})" fill="#ffffff" opacity="0.7"/>`
    )
  }
  if (m.kind === 'saw') {
    const r = b.rad * S
    const holes = [0, 1, 2, 3].map((i): Pt => [Math.cos(i * 1.571 + 0.4) * r * 0.46, Math.sin(i * 1.571 + 0.4) * r * 0.46])

    return `<path d="${teeth(r)}" fill="url(#pw-steel)" stroke="#1b232c" stroke-width="1.8" stroke-linejoin="round"/><circle r="${n(r * 0.66)}" fill="none" stroke="#5f6f80" stroke-width="1.6"/><path d="${dots(holes)}" stroke="#1b232c" stroke-width="${n(r * 0.2)}" stroke-linecap="round"/><circle r="${n(r * 0.24)}" fill="#b8392e" stroke="#1b232c" stroke-width="2"/><circle r="${n(r * 0.08)}" fill="#ffd9c8"/>`
  }
  if (m.kind === 'press') {
    const rivets: Pt[] = []
    for (let x = x0 + 8; x <= -x0 - 7; x += Math.max(12, (w - 16) / 5)) rivets.push([x, y0 + 8])

    return (
      `<rect x="${n(x0)}" y="${n(y0)}" width="${n(w)}" height="${n(h)}" rx="3" fill="url(#pw-steel)" stroke="#1b232c" stroke-width="2.6"/><path d="M${n(x0 + 3)} ${n(y0 + 15)}H${n(-x0 - 3)}" stroke="#3a4653" stroke-width="2"/><path d="M${n(x0 + 3)} ${n(y0 + 2.6)}H${n(-x0 - 3)}" stroke="#ffffff" stroke-width="1.6" opacity="0.7"/>` +
      `<path d="${dots(rivets)}" stroke="#2a333e" stroke-width="4" stroke-linecap="round"/>${warning(x0 + 1.4, -x0 - 1.4, -y0 - 6, 9)}`
    )
  }
  if (m.kind === 'wheel') {
    const bolts: Pt[] = [[x0 + 8, 0], [-x0 - 8, 0], [x0 * 0.5, 0], [-x0 * 0.5, 0]]

    return (
      `<rect x="${n(x0)}" y="${n(y0)}" width="${n(w)}" height="${n(h)}" rx="3" fill="url(#pd-wood)" stroke="#3a2412" stroke-width="2.4"/><path d="M${n(x0 + 16)} -1H${n(-x0 - 16)}" stroke="#7a4d24" stroke-width="1.4" opacity="0.7"/>` +
      `<path d="M${n(x0 + 7)} ${n(y0)}V${n(-y0)}M${n(-x0 - 7)} ${n(y0)}V${n(-y0)}" stroke="#4a5663" stroke-width="8"/><path d="${dots(bolts)}" stroke="#dbe4ed" stroke-width="2.6" stroke-linecap="round"/><circle r="11" fill="url(#pw-ball)" stroke="#14181d" stroke-width="2.4"/><circle r="3" fill="#dbe4ed"/>`
    )
  }
  if (m.kind === 'belt') {
    const speed = Math.abs(m.amp) * S
    const dir = m.amp > 0 ? 1 : -1
    const turns = (period: number, values: string, name: string, extra = '') => (running && speed > 0 ? `<animate${name === 'transform' ? 'Transform' : ''} attributeName="${name}"${extra} values="${values}" dur="${n3(period)}s" begin="${loop(n3(period), -m.late)}" repeatCount="indefinite"/>` : '')
    const r = h / 2 - 3
    let rollers = ''
    for (let x = x0 + h / 2; x <= -x0 - h / 2 + 1; x += (w - h) / Math.max(1, Math.round((w - h) / 34))) rollers += `<g transform="translate(${n(x)} 0)"><g>${turns((2 * Math.PI * r) / speed, dir > 0 ? '0;360' : '360;0', 'transform', ' type="rotate"')}<circle r="${n(r)}" fill="#8b99a7" stroke="#14181d" stroke-width="1.6"/><path d="M${n(-r + 1)} 0H${n(r - 1)}M0 ${n(-r + 1)}V${n(r - 1)}" stroke="#2a333e" stroke-width="1.4"/></g></g>`

    return `<rect x="${n(x0)}" y="${n(y0)}" width="${n(w)}" height="${n(h)}" rx="${n(h / 2)}" fill="#262d35"/>${rollers}<rect x="${n(x0 + 1)}" y="${n(y0 + 1)}" width="${n(w - 2)}" height="${n(h - 2)}" rx="${n(h / 2 - 1)}" fill="none" stroke="#11151a" stroke-width="4.6"/><rect x="${n(x0 + 1)}" y="${n(y0 + 1)}" width="${n(w - 2)}" height="${n(h - 2)}" rx="${n(h / 2 - 1)}" fill="none" stroke="#e0a83a" stroke-width="2.6" stroke-dasharray="8 12">${turns(20 / speed, dir > 0 ? '0;-20' : '-20;0', 'stroke-dashoffset')}</rect>`
  }
  if (m.kind === 'fan') {
    const f = along(w, h)
    const spin = (from: number) => {
      const [big, small] = [f.long / 2 - 4, 3]
      const v = from ? `${n(small)};${n(big)};${n(small)}` : `${n(big)};${n(small)};${n(big)}`

      return `<ellipse ${f.tall ? `rx="3.4" ry="${n(from ? small : big)}"` : `rx="${n(from ? small : big)}" ry="3.4"`} fill="${from ? '#8b99a7' : '#c9d4de'}" stroke="#1b232c" stroke-width="1.2">${running ? `<animate attributeName="${f.tall ? 'ry' : 'rx'}" values="${v}" dur="0.32s" begin="${loop(0.32)}" repeatCount="indefinite"/>` : ''}</ellipse>`
    }
    let bars = ''
    for (let u = -0.4; u <= 0.41; u += 0.2) bars += `M${xy(f.at(u, -0.5))}L${xy(f.at(u, 0.5))}`

    return `<rect x="${n(x0)}" y="${n(y0)}" width="${n(w)}" height="${n(h)}" rx="4" fill="#2a323b" stroke="#12161b" stroke-width="2.6"/>${spin(0)}${spin(1)}<circle r="4.6" fill="#e0a83a" stroke="#12161b" stroke-width="1.8"/><path d="${bars}" stroke="#7d8b99" stroke-width="1.6" opacity="0.8"/><rect x="${n(x0 + 2)}" y="${n(y0 + 2)}" width="${n(w - 4)}" height="${n(h - 4)}" rx="3" fill="none" stroke="#93a3b3" stroke-width="1.6"/>`
  }
  // A door.
  const f = along(w, h)
  let ribs = ''
  for (let i = 1; i < Math.round(f.long / 18); i++) ribs += `M${xy(f.at(i / Math.round(f.long / 18) - 0.5, -0.42))}L${xy(f.at(i / Math.round(f.long / 18) - 0.5, 0.42))}`

  return (
    `<rect x="${n(x0)}" y="${n(y0)}" width="${n(w)}" height="${n(h)}" rx="2.5" fill="url(#pw-door)" stroke="#14181d" stroke-width="2.6"/><path d="${ribs}" stroke="#262e37" stroke-width="2"/><path d="${ribs}" stroke="#b9c6d2" stroke-width="0.9" transform="translate(0.8 1.6)" opacity="0.6"/>` +
    `<circle r="13" fill="${tinted('g', open ? 0x5dff84 : 0xffa53a)}"/><rect x="-12" y="-12" width="24" height="24" rx="5" fill="#161b22" stroke="${open ? '#5dff84' : '#d08a2a'}" stroke-width="2"/>${sense ? sign(sense, open) : ''}`
  )
}

/** Three decimals: what a loop has to keep time by. */
const n3 = (v: number) => Math.round(v * 1000) / 1000

/** What holds a machine and stays put, where it stands: the hook a weight swings from, the rail a blade runs along, the post a wheel turns on. */
export function machineUnder(m: Machine): string {
  const X = n(sx(m.x0))
  const Y = n(sy(m.y0))
  if (m.kind === 'swing') return `<path d="M${n(sx(m.x0) - 13)} ${n(sy(m.y0) - 9)}h26l-7 13h-12z" fill="#3a444f" stroke="#14181d" stroke-width="2.4" stroke-linejoin="round"/><circle cx="${X}" cy="${Y}" r="4" fill="#dbe4ed" stroke="#14181d" stroke-width="2"/>`
  if (m.kind === 'saw') {
    const way = `M${X} ${Y}L${n(sx(m.x1))} ${n(sy(m.y1))}`

    return m.x0 === m.x1 && m.y0 === m.y1 ? '' : stroke(way, '#14181d', 9) + stroke(way, '#45525f', 5) + stroke(way, '#c9d4de', 1.2, ' stroke-dasharray="2 9"')
  }

  return ''
}

/** A press's two rods, from where it hangs down to its head at `y` (its middle, meters); `move` what moves their lower ends. */
export function pressRods(m: Machine, b: Body, y: number, move = ''): string {
  const from = n(sy(m.y0 + b.hh + 0.3))
  const rod = (dx: number) =>
    (
      [
        ['#1b232c', 9],
        ['#cfd9e3', 5],
      ] as const
    )
      .map(([color, width]) => `<line x1="${n(sx(m.x0) + dx)}" x2="${n(sx(m.x0) + dx)}" y1="${from}" y2="${n(sy(y + b.hh * 0.6))}" stroke="${color}" stroke-width="${width}">${move}</line>`)
      .join('')

  return rod(-b.hw * S * 0.5) + rod(b.hw * S * 0.5)
}

/** How a sine comes and goes between its ends, as SMIL has it. */
const EASE = '.37 0 .63 1'

/**
 * A running machine by its own law: `look` (in its body's frame) carried
 * round as `poseOf` has it at every moment, and with it `near`, which does
 * not turn as a blade or a wheel does (flames on it). `begin`: where a loop
 * begins, where that is not by the drawing's own clock (a flight's machines
 * go by its game's).
 */
export function machineLoop(m: Machine, b: Body, look: string, near = '', begin: (period: number, shift: number) => string = loop): string {
  const X = n(sx(m.x0))
  const Y = n(sy(m.y0))
  const period = Math.abs(m.period)
  const way = Math.sign(m.period)
  // Where in its round it is at the clock's 0.
  const shift = way * m.shift * period - m.late
  const time = (s = shift) => `dur="${n3(period)}s" begin="${begin(n3(period), n3(s))}" repeatCount="indefinite"`
  const turn = (values: string, rest: string) => `<animateTransform attributeName="transform" type="rotate" values="${values}" ${rest}/>`
  if (m.kind === 'swing') {
    // (From one end of its swing, a quarter of a round on.)
    const a = n(((m.amp * 180) / Math.PI) * way)
    const z = n(((-m.amp * 180) / Math.PI) * way)

    return `<g transform="translate(${X} ${Y})"><g>${turn(`${z};${a};${z}`, `calcMode="spline" keySplines="${EASE};${EASE}" ${time(shift - period / 4)}`)}<g transform="translate(0 ${n(m.x1 * S)})">${look}${near}</g></g></g>`
  }
  if (m.kind === 'saw') {
    const spin = turn('0;360', `dur="0.333s" begin="${begin(0.333, n3(-m.late))}" repeatCount="indefinite"`)
    const slide =
      m.x0 === m.x1 && m.y0 === m.y1
        ? ''
        : `<animateTransform attributeName="transform" type="translate" values="0 0;${n((m.x1 - m.x0) * S)} ${n((m.y0 - m.y1) * S)};0 0" calcMode="spline" keySplines="${EASE};${EASE}" ${time()}/>`

    return `<g transform="translate(${X} ${Y})"><g>${slide}<g>${spin}${look}</g>${near}</g></g>`
  }
  if (m.kind === 'press') {
    const d = n((m.y0 - m.y1) * S)
    const keys = `keyTimes="0;0.5;0.58;0.7;1" ${time()}`
    const top = sy(m.y0 + b.hh * 0.6)

    return (
      pressRods(m, b, m.y0, `<animate attributeName="y2" values="${n(top)};${n(top)};${n(top + Number(d))};${n(top + Number(d))};${n(top)}" ${keys}/>`) +
      `<g transform="translate(${X} ${Y})"><g><animateTransform attributeName="transform" type="translate" values="0 0;0 0;0 ${d};0 ${d};0 0" ${keys}/>${look}${near}</g></g>`
    )
  }
  if (m.kind === 'wheel') {
    const from = (-m.amp * 180) / Math.PI

    return `<g transform="translate(${X} ${Y})"><g>${turn(`${n(from)};${n(from - way * 360)}`, time())}${look}</g>${near}</g>`
  }

  return `<g transform="${place(b.x, b.y, b.a)}">${look}${near}</g>`
}

// ---------------------------------------------------------------------------
// Senses, and what they open

/** The wire from a sense to its door: dark till it has felt enough, then alight and running. */
export function cable(o: Sensor, m: Machine, on: boolean): string {
  const [x0, y0, x1, y1] = [sx(o.x), sy(o.y), sx(m.x0), sy(m.y0)]
  const sag = Math.min(46, 12 + Math.hypot(x1 - x0, y1 - y0) * 0.16)
  const d = `M${n(x0)} ${n(y0)}Q${n((x0 + x1) / 2)} ${n(Math.min(sy(0.12), Math.max(y0, y1) + sag))} ${n(x1)} ${n(y1)}`

  return (
    stroke(d, '#11151b', 5.4) +
    (on
      ? stroke(d, '#2f8a4a', 3) + `<path d="${d}" stroke="#a8ffbc" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-dasharray="5 13"><animate attributeName="stroke-dashoffset" values="0;-18" dur="0.5s" begin="${loop(0.5)}" repeatCount="indefinite"/></path>`
      : stroke(d, '#6a5136', 2.4))
  )
}

/** A sense where it stands: a plate to be trodden on, an eye, an ear, a socket; its sign over it. */
export function sensorLook(o: Sensor, on: boolean): string {
  const X = sx(o.x)
  const Y = sy(o.y)
  const board = (dx: number, dy: number) => `<g transform="translate(${n(dx)} ${n(dy)})"><circle r="15" fill="${tinted('g', on ? 0x5dff84 : 0xffa53a)}"/><rect x="-10.5" y="-10.5" width="21" height="21" rx="5" fill="#161b22" stroke="${on ? '#5dff84' : '#d08a2a'}" stroke-width="1.8"/>${sign(o.kind, on, 0.86)}</g>`
  let look = ''
  if (o.kind === 'weight') {
    const sunk = on ? 2.4 : 0
    look =
      `<path d="M-23 0V-20" stroke="#14181d" stroke-width="5" stroke-linecap="round"/><path d="M-23 0V-20" stroke="#7d8b99" stroke-width="2.2" stroke-linecap="round"/>${board(-23, -28)}` +
      `<path d="M-19 0v-3M-8 0v-3M8 0v-3M19 0v-3" stroke="#93a3b3" stroke-width="3"/><rect x="-27" y="${n(-6.4 + sunk)}" width="54" height="5.6" rx="2" fill="url(#pw-steel)" stroke="#14181d" stroke-width="1.8"/>${warning(-25, 25, -3.6 + sunk, 2)}<rect x="-29" y="-1.6" width="58" height="4" rx="1.5" fill="#262e37"/>`
  } else if (o.kind === 'light') {
    // It sleeps with one lid down; it opens wide at the light.
    const lid = on ? '' : `<path d="M-12.6 -1Q0 4 12.6 -1A12.6 12.6 0 0 0 -12.6 -1Z" fill="#8a5f22" stroke="#3a2408" stroke-width="1.4"><animate attributeName="opacity" values="1;1;0;1" keyTimes="0;0.9;0.94;1" dur="4.6s" begin="${loop(4.6, o.x)}" repeatCount="indefinite"/></path>`
    look =
      `<circle r="30" fill="${tinted('g', on ? 0x5dff84 : 0xffd98a)}"/><circle r="17" fill="url(#pw-brass)" stroke="#3a2408" stroke-width="2.4"/><circle r="12.6" fill="#fbf6ea" stroke="#3a2408" stroke-width="1.8"/>` +
      `<g>${on ? '' : `<animateTransform attributeName="transform" type="translate" values="-3 0;-3 0;2 1;2 1;-3 0;-3 0" keyTimes="0;0.4;0.46;0.8;0.86;1" dur="5.2s" begin="${loop(5.2, o.y)}" repeatCount="indefinite"/>`}<circle r="${on ? 7.4 : 6}" fill="${on ? '#4fe07a' : '#4a9fe0'}" stroke="#16324a" stroke-width="1.4"/><circle r="${on ? 2 : 3.2}" fill="#0b1218"/><circle cx="-2.2" cy="-2.4" r="1.6" fill="#ffffff"/></g>${lid}` +
      `<path d="M-14 -14l-5 -5M0 -19v-7M14 -14l5 -5" stroke="#d9a441" stroke-width="3" stroke-linecap="round"/>`
  } else if (o.kind === 'noise') {
    // An old gramophone's horn, its mouth to where things come from.
    look =
      `${board(17, -19)}<path d="M4 4Q-8 5 -20 18Q-27 0 -20 -18Q-8 -5 4 -4Q10 0 4 4Z" fill="url(#pw-brass)" stroke="#3a2408" stroke-width="2.4" stroke-linejoin="round"/><ellipse cx="-20.6" rx="5.6" ry="18" fill="#5a3a10" stroke="#3a2408" stroke-width="2"/><ellipse cx="-20" rx="2.6" ry="11" fill="#22140a"/><path d="M-14 -9Q-4 -4 3 -2.6" stroke="#fff3c8" stroke-width="1.8" fill="none" stroke-linecap="round" opacity="0.8"/><circle cx="7" r="5" fill="#3a444f" stroke="#14181d" stroke-width="2"/>` +
      (on ? `<path d="M-32 -12Q-38 0 -32 12M-40 -17Q-48 0 -40 17" stroke="#8dffa4" stroke-width="2.6" fill="none" stroke-linecap="round"><animate attributeName="opacity" values="1;0.2;1" dur="0.7s" begin="${loop(0.7)}" repeatCount="indefinite"/></path>` : '')
  } else {
    look =
      `<circle r="26" fill="${tinted('g', on ? 0x5dff84 : 0xfff27a)}"/><rect x="-10" y="-10" width="20" height="20" rx="3.5" fill="#2a323b" stroke="#12161b" stroke-width="2.4"/><rect x="-7.4" y="-7.4" width="14.8" height="14.8" rx="2.5" fill="#d08a3a" stroke="#6a3a10" stroke-width="1.4"/><path d="M-2.8 -2.4v3.4M2.8 -2.4v3.4" stroke="#1b1208" stroke-width="2.6" stroke-linecap="round"/><path d="M0 4.6h.01" stroke="#1b1208" stroke-width="2.8" stroke-linecap="round"/>${board(0, -25)}` +
      (on ? `<path d="M-9 -9l-6 -4l3 -3l-7 -4M9 -9l6 -3l-2 -4l7 -3" stroke="#fff7b0" stroke-width="1.8" fill="none" stroke-linejoin="round"><animate attributeName="opacity" values="1;0;1;0" calcMode="discrete" dur="0.3s" begin="${loop(0.3)}" repeatCount="indefinite"/></path>` : '')
  }

  return `<g transform="translate(${n(X)} ${n(Y)})">${look}</g>`
}

// ---------------------------------------------------------------------------
// Gates in the sky

/** How much narrower than tall a ring is seen: from a little to its side. */
const SLIM = 0.3

/** The half of a ring behind what goes through it (`side` -1), or before it (1), in its own frame. */
const half = (r: number, side: number) => `M0 ${n(-r)}A${n(r * SLIM)} ${n(r)} 0 0 ${side < 0 ? 0 : 1} 0 ${n(r)}`

/** Points round a ring's half, from its top to its foot, turned as it stands: where its flames and its frost sit (pixels from its middle, y down). */
function round(z: Zone, side: number, k: number): Pt[] {
  const r = z.r * S
  const c = Math.cos(-z.a)
  const s = Math.sin(-z.a)

  return Array.from({ length: k }, (_, i) => {
    const t = ((i + 0.5) / k) * Math.PI
    const x = side * Math.sin(t) * r * SLIM
    const y = -Math.cos(t) * r

    return [c * x - s * y, s * x + c * y]
  })
}

/** A flame's outline standing on x, y, `h` tall, leaning `l`. */
const flame = (x: number, y: number, h: number, l: number) => `M${n(x)} ${n(y - h)}Q${n(x + h * 0.4 + l)} ${n(y - h * 0.4)} ${n(x + h * 0.26)} ${n(y)}Q${n(x)} ${n(y + h * 0.2)} ${n(x - h * 0.26)} ${n(y)}Q${n(x - h * 0.42 + l)} ${n(y - h * 0.36)} ${n(x)} ${n(y - h)}Z`

/** One side of a ring of fire, frost or sparks. */
function hoopHalf(z: Zone, side: number): string {
  const r = z.r * S
  const ring = (a: string, wa: number, b: string, wb: number) => `<g transform="rotate(${n((-z.a * 180) / Math.PI)})" fill="none"><path d="${half(r, side)}" stroke="${a}" stroke-width="${wa}"/><path d="${half(r, side)}" stroke="${b}" stroke-width="${wb}"/></g>`
  const flicker = (values: string, period: number, shift: number) => `<animate attributeName="opacity" values="${values}" dur="${period}s" begin="${loop(period, shift)}" repeatCount="indefinite"/>`
  if (z.kind === 'fire') {
    const pts = round(z, side, 6)
    const lick = (k: number, scale: number) => pts.map(([x, y], i) => flame(x, y + 3, (13 + 9 * hash(z.id + i * 3 + k)) * scale, (hash(z.id + i * 5 + k) - 0.5) * 7)).join('')

    return (
      ring('#2a120a', 8, '#8a3a1a', 4) +
      `<g fill="url(#pd-flame)"><path d="${lick(0, 1)}">${flicker('1;0.35;1', 0.5, 0)}</path><path d="${lick(1, 1.1)}">${flicker('0.3;1;0.3', 0.5, 0)}</path></g><path d="${lick(2, 0.5)}" fill="url(#pd-core)">${flicker('1;0.6;1', 0.3, 0.1)}</path>`
    )
  }
  if (z.kind === 'frost') {
    const pts = round(z, side, 7)
    const len = Math.hypot(1, 1)
    let shards = ''
    pts.forEach(([x, y], i) => {
      const d = Math.hypot(x, y) || len
      const [ux, uy] = [x / d, y / d]
      const h = 8 + 9 * hash(z.id + i * 3)
      shards += `M${n(x - uy * 4)} ${n(y + ux * 4)}L${n(x + ux * h)} ${n(y + uy * h)}L${n(x + uy * 4)} ${n(y - ux * 4)}Z`
    })

    return ring('#3f86b0', 8.6, '#d6f4ff', 5.4) + `<path d="${shards}" fill="url(#pd-icy)" stroke="#5fa8cc" stroke-width="1.2" stroke-linejoin="round"/><path d="${dots(pts)}" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round">${flicker('1;0.3;1', 1.7, side)}</path>`
  }
  // Sparks: coils of copper, arcs jumping along them.
  const pts = round(z, side, 9)
  const arc = (k: number) => `M${pts.map(([x, y], i) => `${n(x + (hash(z.id + i * 3 + k) - 0.5) * 17)} ${n(y + (hash(z.id + i * 3 + k + 9) - 0.5) * 9)}`).join(' ')}`
  const jump = (values: string) => `<animate attributeName="opacity" values="${values}" calcMode="discrete" dur="0.36s" begin="${loop(0.36, side * 0.1)}" repeatCount="indefinite"/>`

  return ring('#2a1c10', 9, '#d08a3a', 5.4) + `<g transform="rotate(${n((-z.a * 180) / Math.PI)})"><path d="${half(r, side)}" fill="none" stroke="#6a3a10" stroke-width="5.4" stroke-dasharray="1.6 4"/></g><g fill="none" stroke-linejoin="round" stroke-width="2" stroke="#fff9c4"><path d="${arc(0)}">${jump('1;0;0')}</path><path d="${arc(20)}">${jump('0;1;0')}</path><path d="${arc(40)}" stroke="#bfe6ff">${jump('0;0;1')}</path></g>`
}

/** Water coming down: the sheet, the streaks in it, and the spray at its foot. */
function waterfall(z: Zone, front: boolean): string {
  const w = z.w * S
  const h = z.h * S
  const speed = Math.abs(z.vy) * S
  const streaks = (seed: number, count: number, dash: string, period: number, color: string, wide: number, o: number) => {
    let d = ''
    for (let i = 0; i < count; i++) d += `M${n(-w / 2 + ((i + 0.2 + hash(seed + i) * 0.6) / count) * w)} ${n(-h / 2 - hash(seed + i + 20) * 40 + 34)}V${n(h / 2 - 2)}`

    return `<path d="${d}" stroke="${color}" stroke-width="${wide}" stroke-dasharray="${dash}" opacity="${o}"><animate attributeName="stroke-dashoffset" values="0;${-period}" dur="${n3(period / speed)}s" begin="${loop(n3(period / speed), z.id * 0.1)}" repeatCount="indefinite"/></path>`
  }
  const at = `<g transform="translate(${n(sx(z.x))} ${n(sy(z.y))})">`
  if (!front) return `${at}<path d="M${n(-w / 2)} ${n(-h / 2)}H${n(w / 2)}Q${n(w / 2 + 5)} 0 ${n(w / 2 + 2)} ${n(h / 2)}H${n(-w / 2 - 2)}Q${n(-w / 2 - 5)} 0 ${n(-w / 2)} ${n(-h / 2)}Z" fill="url(#pw-fall)"/>${streaks(z.id, Math.round(w / 9), '46 34', 80, '#e8faff', 2.4, 0.55)}</g>`
  const puff = (dx: number, r: number, shift: number) => `<ellipse cx="${n(dx)}" cy="${n(h / 2 - 3)}" rx="${n(r)}" ry="${n(r * 0.6)}"><animate attributeName="rx" values="${n(r * 0.7)};${n(r * 1.3)};${n(r * 0.7)}" dur="1.1s" begin="${loop(1.1, shift)}" repeatCount="indefinite"/></ellipse>`

  // The cloud it pours out of: no wall to what flies through it, as a ledge would look to be.
  const billow: [number, number, number][] = [
    [-0.52, 0, 0.26],
    [-0.24, -0.2, 0.34],
    [0.12, -0.27, 0.4],
    [0.46, -0.08, 0.3],
    [0.68, 0.03, 0.2],
  ]
  const rounds = (grow: number, dy: number) => billow.map(([x, y, r]) => `<circle cx="${n(x * w)}" cy="${n(y * w + dy)}" r="${n(r * w + grow)}"/>`).join('') + `<rect x="${n(-w * 0.78 - grow)}" y="${n(-w * 0.16 + dy)}" width="${n(w * 1.66 + 2 * grow)}" height="${n(w * 0.36 + grow)}" rx="${n(w * 0.18)}"/>`
  const cloud =
    `<g transform="translate(0 ${n(-h / 2 - 6)})"><g><animateTransform attributeName="transform" type="translate" values="0 0;0 3;0 0" dur="3.4s" begin="${loop(3.4, z.id * 0.3)}" repeatCount="indefinite"/>` +
    `<g fill="#2a4458">${rounds(2.6, 0)}</g><g fill="#6f93a8">${rounds(0, 0)}</g><g fill="#a9c8d6">${billow.map(([x, y, r]) => `<circle cx="${n((x - 0.02) * w)}" cy="${n((y - 0.05) * w)}" r="${n(r * w * 0.74)}"/>`).join('')}</g><g fill="#d6ebf2">${billow.slice(1, 4).map(([x, y, r]) => `<circle cx="${n((x - 0.05) * w)}" cy="${n((y - 0.11) * w)}" r="${n(r * w * 0.42)}"/>`).join('')}</g></g></g>`

  return `${at}${streaks(z.id + 5, Math.round(w / 16), '30 74', 104, '#ffffff', 3.4, 0.6)}${cloud}<g fill="url(#pw-mist)">${puff(-w * 0.36, 26, 0)}${puff(w * 0.02, 34, 0.4)}${puff(w * 0.38, 26, 0.8)}</g></g>`
}

/** Moving air: streaks of it going the way it goes, curling at their ends; none where its fan has stopped. */
export function draught(z: Zone): string {
  const speed = Math.hypot(z.vx, z.vy) * S
  if (speed === 0) return ''
  const turn = (-Math.atan2(z.vy, z.vx) * 180) / Math.PI
  const up = Math.abs(z.vy) > Math.abs(z.vx)
  const L = (up ? z.h : z.w) * S
  const T = (up ? z.w : z.h) * S
  const k = Math.max(3, Math.min(8, Math.round(T / 24)))
  let lines = ''
  let curls = ''
  for (let i = 0; i < k; i++) {
    const y = ((i + 0.5) / k - 0.5) * (T - 8)
    const bow = (hash(z.id + i) - 0.5) * 12
    lines += `M${n(-L / 2 + 6 + hash(z.id + i + 9) * 30)} ${n(y)}q${n(L / 4)} ${n(bow)} ${n(L / 2 - 20)} 0t${n(L / 2 - 26)} 0`
    if (i % 2 === 0) curls += `M${n(-L * 0.1 + hash(z.id + i + 30) * L * 0.3)} ${n(y)}h26q12 0 12 -9q0 -8 -8 -8q-6 0 -6 6`
  }
  const period = n3(190 / Math.max(120, speed))

  return (
    `<g transform="translate(${n(sx(z.x))} ${n(sy(z.y))}) rotate(${n(turn)})" fill="none" stroke="#e6f6ff" stroke-linecap="round"><path d="${lines}" stroke-width="2.4" stroke-dasharray="64 126" opacity="0.6"><animate attributeName="stroke-dashoffset" values="0;-190" dur="${period}s" begin="${loop(period, z.id * 0.2)}" repeatCount="indefinite"/></path>` +
    `<path d="${curls}" stroke-width="2" opacity="0"><animate attributeName="opacity" values="0;0.65;0" dur="1.7s" begin="${loop(1.7, z.id * 0.3)}" repeatCount="indefinite"/><animateTransform attributeName="transform" type="translate" values="-26 0;40 0" dur="1.7s" begin="${loop(1.7, z.id * 0.3)}" repeatCount="indefinite"/></path></g>`
  )
}

/** A portal's mouth: a rim of light round a whirl that goes down for ever, spilling its light the way it faces. */
function mouth(z: Zone, color: number, front: boolean): string {
  const r = z.r * S
  const c = hexColor(color)
  const at = `<g transform="translate(${n(sx(z.x))} ${n(sy(z.y))}) rotate(${n((-z.a * 180) / Math.PI)})">`
  const rim = (side: number) => `<path d="${half(r, side)}" fill="none" stroke="${c}" stroke-width="8"/><path d="${half(r, side)}" fill="none" stroke="${hexColor(mix(color, 0xffffff, 0.75))}" stroke-width="3"/>`
  if (front) return `${at}${rim(1)}</g>`
  let arms = ''
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    const p = (t: number, q: number) => `${n(Math.cos(a + q) * r * t)} ${n(Math.sin(a + q) * r * t)}`
    arms += `M${p(0.94, 0)}Q${p(0.8, 0.9)} ${p(0.45, 1.5)}T${p(0.08, 3)}`
  }

  return (
    `${at}<ellipse rx="${n(r * SLIM + 34)}" ry="${n(r + 30)}" fill="${tinted('g', color)}"/><path d="M0 ${n(-r)}L${n(r * 1.5)} ${n(-r * 1.25)}V${n(r * 1.25)}L0 ${n(r)}Z" fill="${tinted('g', color)}" opacity="0.8"/>` +
    `<g transform="scale(${SLIM} 1)"><circle r="${n(r)}" fill="${hexColor(shade(color, 0.16))}"/><g><animateTransform attributeName="transform" type="rotate" values="0;360" dur="2.6s" begin="${loop(2.6, z.id)}" repeatCount="indefinite"/><path d="${arms}" stroke="${c}" stroke-width="6" fill="none" stroke-linecap="round" opacity="0.85"/><path d="${arms}" stroke="#ffffff" stroke-width="1.8" fill="none" stroke-linecap="round" opacity="0.7"/></g></g>${rim(-1)}</g>`
  )
}

/** What of a gate lies behind the things that go through it. */
export function zoneUnder(z: Zone, zones: Zone[]): string {
  if (z.kind === 'portal') return mouth(z, mouthColor(zones, z), false)
  if (z.kind === 'fall') return waterfall(z, false)
  if (z.kind === 'wind') return z.still ? '' : draught(z)
  const c = z.kind === 'fire' ? 0xff9a3a : z.kind === 'frost' ? 0xbfefff : 0xfff27a

  return `<g transform="translate(${n(sx(z.x))} ${n(sy(z.y))})"><circle r="${n(z.r * S * 1.5)}" fill="${tinted('g', c)}"/>${hoopHalf(z, -1)}</g>`
}

/** What of it lies before them. */
export function zoneOver(z: Zone, zones: Zone[]): string {
  if (z.kind === 'portal') return mouth(z, mouthColor(zones, z), true)
  if (z.kind === 'fall') return waterfall(z, true)
  if (z.kind === 'wind') return ''

  return `<g transform="translate(${n(sx(z.x))} ${n(sy(z.y))})">${hoopHalf(z, 1)}</g>`
}

// ---------------------------------------------------------------------------
// All of it, standing by

/** The sense that opens a door, if one does. */
export const senseOf = (sensors: Sensor[], m: Machine): Sensor | null => sensors.find(o => o.door === m.id) ?? null

/**
 * A level's works as they are between shots: its gates, its machines running
 * by the clock or stopped where they stand, its senses and their wires, and
 * its rock over what slides into it. `on`: what is at work on a machine
 * (fire, frost, a shock), as it turns with it and as it stays upright by it.
 */
export function worksMarkup(g: Pick<Game, 'place' | 'bodies' | 'machines' | 'zones' | 'sensors'>, on: (b: Body) => { turned: string; near: string }): string {
  let out = g.zones.map(z => zoneUnder(z, g.zones)).join('')
  for (const o of g.sensors) {
    const m = g.machines.find(x => x.id === o.door)
    if (m) out += cable(o, m, o.on)
  }
  out += g.machines.map(machineUnder).join('')
  for (const m of g.machines) {
    const b = g.bodies.find(x => x.id === m.body)
    if (!b) continue
    const still = stopped(m, b)
    const sense = senseOf(g.sensors, m)
    const { turned, near } = on(b)
    const look = machineLook(m, b, !still, sense?.kind ?? null, m.opening) + turned
    if (!still) out += machineLoop(m, b, look, near)
    else out += `${m.kind === 'press' ? pressRods(m, b, b.y) : ''}<g transform="${place(b.x, b.y, b.a)}">${look}</g>${near ? `<g transform="${place(b.x, b.y, 0)}">${near}</g>` : ''}`
  }
  out += g.bodies.filter(isRock).map(b => rockLook(b, g.place)).join('')

  return out + g.sensors.map(o => sensorLook(o, o.on)).join('') + g.zones.map(z => zoneOver(z, g.zones)).join('')
}
