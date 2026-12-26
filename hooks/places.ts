// The six places the levels are in, as they look: each its own sky, what
// stands far off under it, the ground, and the rock that rises out of it,
// with whatever grows there on top.
//
// A place is drawn in two parts. `placeScene` is what never moves: a view of
// it is drawn once and kept. `placeLife` is what moves in it (smoke, snow,
// fireflies), at the clock's point, so the same scene drawn again, or under
// a flight, has everything where it was.
//
// Pure, like engine.ts. Nothing here means anything to the game: it all lies
// behind what a shot can touch, and is kept dim enough to read that over.

import { LAUNCHER_X, TIP_L, TIP_R, WORLD_H, WORLD_W, type Body } from './engine'
import { DOWN, S, SLANT, VIEW_H, VIEW_W, dots, hash, linear, loop, morePaints, n, px, radial, stop, stroke, sx, sy, tenths, view } from './ink'
import type { Place } from './levels'

/** A place in words, for whoever cannot see it. */
export const PLACE_WORDS: Record<Place, string> = {
  meadow: 'A moonlit meadow under the stars',
  foundry: 'A foundry at night, its furnaces glowing',
  peaks: 'Snowy peaks under the northern lights',
  garden: 'An overgrown garden among old ruins',
  stormhold: 'Castles on floating islands in a storm',
  hollow: 'A cave full of glowing crystals',
}

type Pt = [number, number]

/** Points in meters as a path's coordinates, at whole pixels. */
const at = (pts: Pt[]) => pts.map(([x, y]) => `${px(sx(x))} ${px(sy(y))}`).join(' ')
const shape = (pts: Pt[]) => `M${at(pts)}Z`

/** Between -1 and 1 along x, a new height every `len` meters, the same for the same seed; `sharp`: straight slopes between them. */
function swell(seed: number, x: number, len: number, sharp = false): number {
  const t = x / len + 1000
  const i = Math.floor(t)
  const f = t - i
  const a = hash(i * 13 + seed)

  return (a + (hash((i + 1) * 13 + seed) - a) * (sharp ? f : f * f * (3 - 2 * f))) * 2 - 1
}

/** The land under a skyline `f` (its height in meters at x), a point every `step` meters, down to the picture's foot. */
function skyline(f: (x: number) => number, step = 0.5): string {
  let d = `M-4 ${px(sy(-1))}L-4 ${px(sy(f(view.x0)))}`
  for (let x = view.x0; x <= view.x1 + 0.01; x += step) d += ` ${px(sx(x))} ${px(sy(f(x)))}`

  return `${d} ${VIEW_W + 4} ${px(sy(f(view.x1)))} ${VIEW_W + 4} ${px(sy(-1))}Z`
}

/** A mass of leaves, smoke or cloud: bumps all round an oval, in pixels. */
function heap(seed: number, cx: number, cy: number, rx: number, ry: number, bumps: number): string {
  const p = Array.from({ length: bumps }, (_, i): Pt => {
    const a = ((i + (hash(seed + i) - 0.5) * 0.5) / bumps) * Math.PI * 2

    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]
  })
  let d = `M${px(p[0]![0])} ${px(p[0]![1])}`
  for (let i = 1; i <= bumps; i++) {
    const [x0, y0] = p[i - 1]!
    const [x1, y1] = p[i % bumps]!
    const r = px(Math.hypot(x1 - x0, y1 - y0) * (0.52 + hash(seed + i + 40) * 0.12))
    d += `A${r} ${r} 0 0 1 ${px(x1)} ${px(y1)}`
  }

  return `${d}Z`
}

/** A bank of cloud right across the picture: its top heaped up along `y`, `r` the size of the heaps, its body reaching `deep` down (pixels). */
function bank(seed: number, y: number, r: number, deep: number): string {
  let d = `M${px(-r)} ${px(y)}`
  let x = -r
  let up = 0
  for (let i = 0; x < VIEW_W + r; i++) {
    const w = r * (0.7 + 1.2 * hash(seed + i))
    const to = (hash(seed + i + 60) - 0.5) * r * 0.9
    d += `a${px(w * 0.52)} ${px(w * (0.4 + 0.22 * hash(seed + i + 90)))} 0 0 1 ${px(w)} ${px(to - up)}`
    up = Math.round(up + Math.round(to - up))
    x += Math.round(w)
  }

  return `${d}V${px(y + deep)}H${px(-r)}Z`
}

/** How much wider than the world the picture is, and how much more sky it has than the world's own. */
const across = () => VIEW_W / (WORLD_W * S)
/** How much higher than life what is far off stands: in a tall picture it fills some of the sky. */
const loom = () => Math.max(1, Math.min(2.1, view.y1 / (WORLD_H - 1)))
/** The foot of the bar along the top. */
const bar = () => 34 * view.k
const wash = (id: string) => `<rect width="${VIEW_W}" height="${px(sy(0) + 2)}" fill="url(#${id})"/>`

/** Stars, as many to a patch of sky however much there is, in four brightnesses; a few of the brightest glowing, with a twinkle's cross. */
function stars(many: number, low: number, color = '#e6ecff'): string {
  const count = Math.round((many * VIEW_W * sy(low)) / (WORLD_W * S * (WORLD_H - 4.5) * S))
  const lit: Pt[][] = [[], [], [], []]
  let crosses = ''
  let glows = ''
  for (let i = 0; i < count; i++) {
    const x = Math.round(hash(i) * VIEW_W)
    const y = Math.round(hash(i + 101) * sy(low))
    if (i % 11 === 0) {
      const k = Math.round(3 + hash(i + 202) * 3)
      crosses += `M${x - k} ${y}h${2 * k}M${x} ${y - k}v${2 * k}`
      glows += `<circle cx="${x}" cy="${y}" r="${px(k * 1.6)}"/>`
    }
    lit[Math.min(3, Math.floor(hash(i + 303) * 4))]!.push([x, y])
  }

  return (
    lit.map((pts, o) => `<path d="${dots(pts)}" stroke="${color}" stroke-width="${n(1.3 + o * 0.6)}" stroke-linecap="round" opacity="${n(0.42 + o * 0.17)}"/>`).join('') +
    (glows ? `<g fill="url(#pds-star)">${glows}</g><path d="${crosses}" stroke="#eef2ff" stroke-width="1" opacity="0.7"/>` : '')
  )
}

/** The moon where it always is, high on the right under the bar along the top: its light round it, its far side in shadow, its seas and craters soft. */
function moon(r = 32): string {
  const x = VIEW_W - 160
  const y = n(44 + 34 * view.k)

  return (
    `<circle cx="${x}" cy="${y}" r="${px(r * 4.7)}" fill="url(#pds-halo)"/><g transform="translate(${x} ${y}) scale(${n(r / 32)})">` +
    `<circle r="32" fill="url(#pds-moon)"/>` +
    `<path d="M6 -31.4A32 32 0 0 1 6 31.4A24 32 0 0 0 6 -31.4Z" fill="#b8ad82" opacity="0.32"/>` +
    `<g fill="#d8cfa6" opacity="0.7"><ellipse cx="-9" cy="-9" rx="9" ry="6.5"/><ellipse cx="8" cy="9" rx="7" ry="5"/></g>` +
    `<g fill="none" stroke="#c9bf95" stroke-width="1.2"><circle cx="-14" cy="11" r="3.4"/><circle cx="10" cy="-14" r="2.6"/><circle cx="-2" cy="20" r="2"/></g></g>`
  )
}

/** Stars twinkling, each at its own pace, none over the moon. */
function twinkles(many: number, low: number): string {
  let out = ''
  for (let i = 0; i < Math.round(many * across()); i++) {
    const x = hash(i + 909) * VIEW_W
    const y = 40 + hash(i + 919) * Math.max(10, sy(low) - 60)
    if (Math.hypot(x - VIEW_W + 160, y - 44 - bar()) < 90) continue
    const period = tenths(2.2 + hash(i + 929) * 2.6)
    out +=
      `<circle cx="${n(x)}" cy="${n(y)}" r="${n(1 + hash(i + 939) * 0.8)}" fill="#ffffff">` +
      `<animate attributeName="opacity" values="0.9;0.15;0.9" dur="${n(period)}s" begin="${loop(period, i * 0.7)}" repeatCount="indefinite"/></circle>`
  }

  return out
}

/** Soft clouds drifting slowly to and fro, spread over the sky's width and, in a tall one, down it (two more there, where the world's own sky has no room for them). */
function clouds(paint: string): string {
  const deep = (sy(4) - bar()) / (WORLD_H - 5) / S
  const list: [number, number, number][] = [
    [190, 92, 120],
    [560, 58, 90],
    [700, 140, 150],
  ]
  if (deep > 1.6) list.push([330, 230, 110], [860, 280, 140])

  return list
    .map(([x, y, w], i) => {
      const cx = x * across()
      const cy = bar() + (y - 34) * Math.max(1, deep)
      const period = 150 + i * 23
      // A long low body and the puffs heaped on it, each soft at its edge.
      const puff = (dx: number, dy: number, rx: number, ry: number) => `<ellipse cx="${n(cx + dx * w)}" cy="${n(cy + dy * w)}" rx="${n(rx * w)}" ry="${n(ry * w)}"/>`

      return (
        `<g fill="url(#${paint})"><animateTransform attributeName="transform" type="translate" values="0 0;${n(40 + w / 3)} 0;0 0" dur="${period}s" begin="${loop(period, i * 37)}" repeatCount="indefinite"/>` +
        `${puff(0.05, 0.02, 0.62, 0.2)}${puff(-0.18, -0.07, 0.3, 0.17)}${puff(0.16, -0.09, 0.36, 0.21)}</g>`
      )
    })
    .join('')
}

/** A shooting star across the high sky every quarter of a minute or so, gone in a moment. */
function meteor(): string {
  const time = `dur="13.7s" begin="${loop(13.7, 5)}" repeatCount="indefinite"`
  const far = n(-VIEW_W * 0.26)

  return (
    `<g opacity="0"><animate attributeName="opacity" values="0;1;1;0;0" keyTimes="0;0.01;0.035;0.06;1" ${time}/>` +
    `<animateTransform attributeName="transform" type="translate" values="0 0;${far} 95;${far} 95" keyTimes="0;0.06;1" ${time}/>` +
    `<path d="M${n(VIEW_W * 0.78)} ${n(bar() + 30)}l70 -26" stroke="url(#pd-meteor)" stroke-width="2.2" stroke-linecap="round"/></g>`
  )
}

/** Specks adrift (fireflies, pollen, embers, dust): each wandering round its own way, coming and going. */
function motes(seed: number, count: number, low: number, high: number, paint: string, r: number, rise: number, slow: number): string {
  let out = ''
  for (let i = 0; i < Math.round(count * across()); i++) {
    const h = (k: number) => hash(seed + i * 7 + k)
    const x = h(1) * VIEW_W
    const y = sy(low + h(2) * (high - low))
    const period = tenths(slow * (0.8 + h(3) * 0.7))
    const dx = (h(4) - 0.5) * 70
    const dy = rise > 0 ? -rise * (0.7 + h(5) * 0.6) : (h(5) - 0.5) * 50
    const time = `dur="${period}s" begin="${loop(period, h(6) * period)}" repeatCount="indefinite"`
    out +=
      `<circle cx="${px(x)}" cy="${px(y)}" r="${n(r * (0.7 + h(6) * 0.6))}" opacity="0"><animate attributeName="opacity" values="0;1;0.3;1;0" ${time}/>` +
      `<animateTransform attributeName="transform" type="translate" values="0 0;${px(dx)} ${px(dy / 2)};${rise > 0 ? `${px(dx * 0.4)} ${px(dy)}` : '0 0'}" ${time}/></circle>`
  }

  return `<g fill="url(#${paint})">${out}</g>`
}

/** The ground: earth `soil` darkening with depth, `grit` in it, under a strip of what covers it. */
function ground(soil: string, grit: string, cover: string): string {
  const top = sy(0)
  const pebbles: Pt[] = []
  for (let i = 0; i < Math.round(16 * across()); i++) pebbles.push([Math.round(hash(i + 404) * VIEW_W), Math.round(top + 15 + hash(i + 505) * (VIEW_H - top - 18))])

  return `<rect y="${n(top)}" width="${VIEW_W}" height="${n(VIEW_H - top)}" fill="url(#${soil})"/><path d="${dots(pebbles)}" stroke="${grit}" stroke-width="4.4" stroke-linecap="round"/>${cover}`
}

/** Blades standing along the ground: grass, heather, moss. */
function blades(paint: string, edge: string, tall: number, gap: number): string {
  const top = sy(0)
  let d = ''
  for (let x = 4; x < VIEW_W; x += gap + hash(x) * gap * 1.1) {
    const h = Math.round(tall * (0.4 + hash(x + 1) * 0.6))
    d += `M${Math.round(x)} ${n(top + 1.5)}l2-${h} 1 ${Math.round(h * 0.7)} 2-${Math.round(h * 0.75)} 1 ${h}z`
  }

  return `<path d="${d}" fill="${paint}" stroke="${edge}" stroke-width="0.8" stroke-linejoin="round"/>`
}

/** Dots of each color scattered along the ground, clear of the launcher: flowers. */
function flowers(colors: string[], size: number, high = 4): string {
  const by: Pt[][] = colors.map(() => [])
  for (let i = 0; i < Math.round(4 * colors.length * across()); i++) {
    const x = hash(i + 707) * VIEW_W
    if (Math.abs(x - sx(LAUNCHER_X)) < 30) continue
    by[i % colors.length]!.push([Math.round(x), Math.round(sy(0) - 3 - hash(i + 717) * high)])
  }

  return colors.map((c, i) => `<path d="${dots(by[i]!)}" stroke="${c}" stroke-width="${size}" stroke-linecap="round"/>`).join('')
}

/** The launcher's post and fork, in a shadow of its own: lit from the left, bound with leather at its tips and its middle. */
function launcher(): string {
  const lx = sx(LAUNCHER_X)
  const top = sy(0)
  const fork = `M${n(lx)} ${n(top)}V${n(sy(1.4))}M${n(lx)} ${n(sy(1.4))}L${n(sx(TIP_L.x))} ${n(sy(TIP_L.y))}M${n(sx(LAUNCHER_X + 0.05))} ${n(sy(1.4))}L${n(sx(TIP_R.x))} ${n(sy(TIP_R.y))}`

  return (
    `<ellipse cx="${n(lx + 4)}" cy="${n(top + 2)}" rx="26" ry="6" fill="url(#pd-shadow)"/>` +
    stroke(fork, '#1c1108', 14) +
    stroke(fork, 'url(#pds-post)', 8) +
    `<path d="M${n(lx - 2)} ${n(sy(0.1))}V${n(sy(1.3))}M${n(sx(TIP_L.x) + 1.5)} ${n(sy(TIP_L.y) + 4)}L${n(lx - 1)} ${n(sy(1.4) - 2)}" stroke="#e0ad78" stroke-width="2" stroke-linecap="round" opacity="0.8"/>` +
    `<path d="M${n(lx - 6)} ${n(sy(0.55))}h12M${n(lx - 6)} ${n(sy(0.55) + 5)}h12" stroke="#3b2414" stroke-width="3" stroke-linecap="round"/>` +
    [TIP_L, TIP_R]
      .map(t => `<circle cx="${n(sx(t.x))}" cy="${n(sy(t.y) + 6)}" r="5" fill="#5a3a1f" stroke="#1c1108" stroke-width="2"/><circle cx="${n(sx(t.x) - 1.4)}" cy="${n(sy(t.y) + 4.6)}" r="1.6" fill="#a8774a"/>`)
      .join('')
  )
}

/** Darker toward the corners, as a lens sees a night. */
const vignette = () => `<rect width="${VIEW_W}" height="${VIEW_H}" fill="url(#pds-vignette)"/>`

// ---------------------------------------------------------------------------
// The paints.

const down = (id: string, ...stops: [number, string, number?][]) => ({ [id]: linear(id, stops.map(([t, c, a]) => stop(t, c, a)).join(''), DOWN) })
const round = (id: string, ...stops: [number, string, number?][]) => ({ [id]: radial(id, stops.map(([t, c, a]) => stop(t, c, a)).join('')) })
morePaints({
  // Everywhere.
  ...round('pds-star', [0, '#ffffff', 0.75], [0.25, '#dfe6ff', 0.25], [1, '#dfe6ff', 0]),
  ...round('pds-halo', [0, '#fff6d6', 0.42], [0.24, '#f4efd8', 0.15], [1, '#c8d4ff', 0]),
  'pds-moon': radial('pds-moon', stop(0, '#fffef6') + stop(0.55, '#f2ecce') + stop(1, '#d2c79a'), ' fx="0.36" fy="0.32"'),
  'pds-post': linear('pds-post', stop(0, '#c99360') + stop(0.45, '#97663a') + stop(1, '#5b3a1e'), ''),
  'pds-vignette': radial('pds-vignette', stop(0.55, '#000000', 0) + stop(1, '#01020a', 0.42), ' cy="0.42" r="0.78"'),
  // The meadow.
  ...down('pds-sky', [0, '#070b1f'], [0.62, '#18275a'], [0.88, '#2f3d76'], [1, '#4b4a82']),
  ...round('pds-dusk', [0, '#a07ee6', 0.34], [0.5, '#6d61c9', 0.13], [1, '#6d61c9', 0]),
  ...round('pds-band', [0, '#dfe6ff', 0.1], [0.6, '#c9d3ff', 0.04], [1, '#c9d3ff', 0]),
  ...down('pds-far', [0, '#3a5089'], [1, '#1e2b55']),
  ...down('pds-mid', [0, '#27386a'], [1, '#131d3d']),
  ...down('pds-near', [0, '#1b2649'], [1, '#0c1429']),
  ...down('pds-mist', [0, '#aab8ff', 0], [0.5, '#aab8ff', 0.11], [1, '#aab8ff', 0]),
  ...down('pds-soil', [0, '#5f432c'], [0.3, '#48331f'], [1, '#22170e']),
  ...down('pds-turf', [0, '#a3e886'], [0.3, '#62b14c'], [1, '#2c5925']),
  ...down('pds-blade', [0, '#b3f093'], [1, '#3a7631']),
  ...round('pds-fly', [0, '#fdffd0'], [0.25, '#d9ff6a', 0.8], [1, '#a8e03a', 0]),
  ...round('pds-lamp', [0, '#ffd98a', 0.8], [1, '#ffb347', 0]),
  // The foundry.
  ...down('pds-fsky', [0, '#0d0a18'], [0.45, '#2a1424'], [0.78, '#6a2420'], [1, '#d4622a']),
  ...round('pds-fglow', [0, '#ffb14a', 0.55], [0.45, '#ff6a2a', 0.24], [1, '#ff4a1a', 0]),
  ...down('pds-ffar', [0, '#4c2028'], [1, '#7c3426']),
  ...down('pds-fmid', [0, '#2c141f'], [1, '#4a1f20']),
  ...down('pds-fnear', [0, '#1b0f18'], [1, '#27131a']),
  ...down('pds-iron', [0, '#7d8896'], [0.2, '#525c69'], [1, '#262c35']),
  ...down('pds-fsoil', [0, '#4a2a24'], [1, '#1c0f10']),
  ...down('pds-molten', [0, '#fff2b0'], [0.4, '#ffb52e'], [1, '#ff5a1a']),
  ...round('pds-smoke', [0, '#5a4048', 0.7], [0.6, '#3a2830', 0.4], [1, '#2a1c24', 0]),
  ...round('pds-ember', [0, '#fff3c0'], [0.3, '#ffb03a', 0.9], [1, '#ff5a1a', 0]),
  // The peaks.
  ...down('pds-psky', [0, '#040818'], [0.5, '#0d2644'], [0.82, '#22506e'], [1, '#5f93a8']),
  ...down('pds-aur', [0, '#a58aff', 0], [0.35, '#6f9dff', 0.1], [0.75, '#4dffb4', 0.3], [0.95, '#a8ffdc', 0.5], [1, '#d8fff0', 0]),
  ...down('pds-aur2', [0, '#ff8ae0', 0], [0.4, '#a07dff', 0.12], [0.8, '#5dd8ff', 0.24], [0.96, '#b8f4ff', 0.36], [1, '#d8faff', 0]),
  ...down('pds-pfar', [0, '#33597a'], [1, '#4d7d96']),
  ...down('pds-pfarl', [0, '#6f9cb6'], [1, '#5688a0']),
  ...down('pds-pmid', [0, '#1e3c5a'], [1, '#35607c']),
  ...down('pds-pmidl', [0, '#6d9ab6'], [1, '#41708b']),
  ...down('pds-snow', [0, '#ffffff'], [0.35, '#dcedf6'], [1, '#7fa6c0']),
  ...down('pds-pnear', [0, '#a3c3d4'], [0.4, '#6a93ac'], [1, '#33576f']),
  ...down('pds-psoil', [0, '#5d7f95'], [0.4, '#39566b'], [1, '#182a3a']),
  // The garden.
  ...down('pds-gsky', [0, '#061a24'], [0.5, '#0f3f44'], [0.85, '#3a7558'], [1, '#8fa35e']),
  ...round('pds-gsun', [0, '#fff6c0', 0.6], [0.3, '#f4e08a', 0.24], [1, '#c8d86a', 0]),
  ...down('pds-gfar', [0, '#2b5f55'], [0.6, '#3a7258'], [1, '#4d8058']),
  ...down('pds-gfar2', [0, '#1f5049'], [1, '#35694f']),
  ...down('pds-gmid', [0, '#1f5148'], [1, '#3c7355']),
  ...down('pds-gnear', [0, '#0f3432'], [1, '#1b4a38']),
  ...down('pds-ruin', [0, '#7d9f8c'], [1, '#3f6a5a']),
  ...down('pds-leaf', [0, '#174a3c'], [1, '#082622']),
  ...down('pds-gsoil', [0, '#4a4a2c'], [1, '#1c2114']),
  ...down('pds-moss', [0, '#c9ef7a'], [0.4, '#6fae48'], [1, '#2f5a2c']),
  'pds-shaft': linear('pds-shaft', stop(0, '#fff6c8', 0.34) + stop(1, '#fff6c8', 0), DOWN),
  ...round('pds-pollen', [0, '#ffffff'], [0.3, '#fff2a8', 0.8], [1, '#e8ff9a', 0]),
  // Stormhold.
  ...down('pds-ssky', [0, '#0a0c1c'], [0.5, '#262a4e'], [0.85, '#5a5478'], [1, '#a08a98']),
  ...down('pds-cloud1', [0, '#6d6a92'], [0.3, '#3f4068'], [1, '#262a4c', 0]),
  ...down('pds-cloud2', [0, '#4c4d78'], [0.3, '#2c2f56'], [1, '#1b1f3e', 0]),
  ...down('pds-cloud3', [0, '#8a86a8'], [0.35, '#5a587e'], [1, '#4a4870', 0]),
  ...down('pds-isle', [0, '#4a4668'], [1, '#1e1f3a']),
  ...down('pds-keep', [0, '#38365a'], [1, '#2a2a4a']),
  ...round('pds-flash', [0, '#ffffff', 0.9], [0.3, '#cfd4ff', 0.5], [1, '#8f94e0', 0]),
  ...down('pds-ssoil', [0, '#4d4a5c'], [1, '#1a1a28']),
  ...down('pds-heath', [0, '#d79ae0'], [0.35, '#8a5a9c'], [1, '#3c2c50']),
  // The hollow.
  'pds-hsky': radial('pds-hsky', stop(0, '#4a4a9a') + stop(0.4, '#2a2560') + stop(1, '#0c0a1e'), ' cy="0.62" r="0.75"'),
  ...down('pds-hfar', [0, '#1a1740'], [1, '#2f2a66']),
  ...down('pds-hmid', [0, '#120f2e'], [1, '#221d4c']),
  ...down('pds-hnear', [0, '#0a0819'], [1, '#17132f']),
  ...round('pds-hblue', [0, '#6ff0ff', 0.6], [0.4, '#3ab8ff', 0.22], [1, '#2a7dff', 0]),
  ...round('pds-hpink', [0, '#ff9af0', 0.55], [0.4, '#d85aff', 0.2], [1, '#8a3aff', 0]),
  ...down('pds-gemb', [0, '#e6ffff'], [0.4, '#6fdcff'], [1, '#2a6fd0']),
  ...down('pds-gemp', [0, '#ffe6ff'], [0.4, '#e88aff'], [1, '#7a35c8']),
  ...down('pds-lake', [0, '#5fd0ff', 0.45], [1, '#2a4aa0', 0]),
  ...down('pds-hsoil', [0, '#332c58'], [1, '#0f0c20']),
  ...down('pds-glowmoss', [0, '#b8ffe8'], [0.35, '#3fd0b0'], [1, '#1a5a5c']),
})

// ---------------------------------------------------------------------------
// The meadow: hills under the moon, a farm asleep on them, fireflies.

function meadow(): string {
  const top = sy(0)
  // The sky: deep overhead, dusky violet at the horizon where its glow lies
  // low behind the hills; the galaxy's band rising across it, thick with
  // faint stars.
  let out = wash('pds-sky') + `<ellipse cx="${px(VIEW_W * 0.42)}" cy="${px(top)}" rx="${px(VIEW_W * 0.78)}" ry="${px(Math.min(top * 0.6, 280))}" fill="url(#pds-dusk)"/>`
  const bx = (t: number) => VIEW_W * (-0.05 + 1.05 * t)
  const by = (t: number) => top * (0.6 - 0.5 * t - 0.12 * Math.sin(t * Math.PI))
  let band = ''
  for (let k = 0; k < 7; k++) {
    const t = (k + 0.5) / 7
    const tilt = n((Math.atan2(by(t + 0.1) - by(t - 0.1), bx(t + 0.1) - bx(t - 0.1)) * 180) / Math.PI)
    const cy = by(t) + (hash(k + 61) - 0.5) * 34
    band += `<ellipse cx="${px(bx(t))}" cy="${px(cy)}" rx="${px(VIEW_W * (0.11 + hash(k + 71) * 0.06))}" ry="${px(34 + hash(k + 51) * 34)}" transform="rotate(${tilt} ${px(bx(t))} ${px(cy)})"/>`
  }
  const dust: Pt[] = []
  for (let i = 0; i < Math.round(36 * across()); i++) {
    const t = hash(i + 1201)
    const off = (hash(i + 1301) - 0.5) * (hash(i + 1401) + 0.2) * 100
    dust.push([Math.round(bx(t) - off * 0.3), Math.round(by(t) + off)])
  }
  out += `<g fill="url(#pds-band)">${band}</g><path d="${dots(dust)}" stroke="#dfe6ff" stroke-width="1.1" stroke-linecap="round" opacity="0.5"/>` + stars(70, 3.5) + moon()
  // Three ranges of hills, hazier the further off, each lit along its ridge
  // by the moon; mist lying in the valley before the nearest; pines on it.
  const far = (x: number) => 3.4 + 1.1 * Math.sin(x * 0.15 + 0.4) + 0.4 * Math.sin(x * 0.5 + 1)
  const mid = (x: number) => 2.2 + 0.9 * Math.sin(x * 0.23 + 1.3) + 0.5 * Math.sin(x * 0.61)
  const near = (x: number) => 1.1 + 0.6 * Math.sin(x * 0.37 + 4) + 0.3 * Math.sin(x * 1.1 + 2)
  out +=
    `<path d="${skyline(far)}" fill="url(#pds-far)" stroke="#6f86c9" stroke-width="1.5" stroke-opacity="0.45" opacity="0.8"/>` +
    `<path d="${skyline(mid)}" fill="url(#pds-mid)" stroke="#4e65a8" stroke-width="2" stroke-opacity="0.6"/>`
  // The farm on the middle hill: a barn, its silo, a mill with its sails furled, light in the windows.
  const farm = (x: number) => `translate(${px(sx(x))} ${px(sy(mid(x)) + 3)})`
  out +=
    `<g transform="${farm(1.6)}"><path d="M-22 0V-18L-13 -29H9L18 -18V0ZM20 0V-30Q26 -38 32 -30V0Z" fill="#111a38" stroke="#4e65a8" stroke-width="1" stroke-opacity="0.6"/><circle cx="-2" cy="-10" r="15" fill="url(#pds-lamp)"/><path d="M-6 -15h7v8h-7z" fill="#ffd98a"/></g>` +
    `<g transform="${farm(9.4)}"><path d="M-8 0L-5 -26Q0 -33 5 -26L8 0Z" fill="#111a38" stroke="#4e65a8" stroke-width="1" stroke-opacity="0.6"/><path d="M0 -25l-15 -13M0 -25l13 -15M0 -25l15 13M0 -25l-13 15" stroke="#2c3c72" stroke-width="3.4" stroke-linecap="round"/><path d="M-2 -13h4v5h-4z" fill="#ffd98a"/></g>`
  out += `<rect y="${n(sy(1.9))}" width="${VIEW_W}" height="${n(sy(0.5) - sy(1.9))}" fill="url(#pds-mist)"/>`
  let pines = ''
  for (let x = view.x0 + 0.3; x < view.x1; x += 0.7 + hash(Math.round(x * 10) + 77) * 0.9) {
    if (hash(Math.round(x * 10) + 99) < 0.3) continue
    const h = (0.45 + hash(Math.round(x * 10) + 88) * 0.45) * S
    const w = h * 0.56
    pines += `M${px(sx(x))} ${px(sy(near(x)) + 3 - h)}l${n(w * 0.32)} ${n(h * 0.45)}h${n(-w * 0.13)}l${n(w * 0.31)} ${n(h * 0.55)}h${n(-w)}l${n(w * 0.31)} ${n(-h * 0.55)}h${n(-w * 0.13)}Z`
  }
  out += `<path d="${pines}" fill="#121b37"/><path d="${skyline(near)}" fill="url(#pds-near)" stroke="#3a5088" stroke-width="2" stroke-opacity="0.7"/>`

  return (
    out +
    ground(
      'pds-soil',
      '#2a1d14',
      `<rect y="${n(top)}" width="${VIEW_W}" height="10" fill="url(#pds-turf)"/><rect y="${n(top + 9)}" width="${VIEW_W}" height="3" fill="#1b3016" opacity="0.85"/>`,
    ) +
    blades('url(#pds-blade)', '#1d3318', 11, 10) +
    flowers(['#ffd166', '#ff9ccf', '#c6b2ff'], 3.4)
  )
}

const meadowLife = () => clouds('pd-cloud') + twinkles(9, 4) + meteor() + motes(1500, 9, 0.4, 3.6, 'pds-fly', 7, 0, 7)

// ---------------------------------------------------------------------------
// The foundry: chimneys smoking over sawtooth roofs, the glow of the
// furnaces under them, wheels turning in the dark, embers going up.

/** A cogwheel's outline round 0, 0. */
function cog(r: number, teeth: number): string {
  let d = ''
  for (let i = 0; i < teeth * 4; i++) {
    const a = ((i + (i % 4 < 2 ? 0.18 : -0.18)) / (teeth * 4)) * Math.PI * 2
    const q = i % 4 < 2 ? r : r * 0.82
    d += `${i ? ' ' : 'M'}${px(Math.cos(a) * q)} ${px(Math.sin(a) * q)}`
  }

  return `${d}Z`
}

/** Where its chimneys stand: x and how high, in meters, and how thick. */
function stacks(): [number, number, number][] {
  const out: [number, number, number][] = []
  for (let x = view.x0 + 1.5, i = 0; x < view.x1; x += 4.6 + hash(i + 2100) * 3.6, i++) out.push([x, (5.4 + hash(i + 2110) * 4.2) * loom(), 0.55 + hash(i + 2120) * 0.35])

  return out
}

function foundry(): string {
  const top = sy(0)
  const up = loom()
  let out = wash('pds-fsky') + stars(26, 7, '#e8cfc8')
  // A pall of smoke lying over it all, lit from below.
  out += `<path d="${bank(2200, sy(11.4 * up), 90, 230)}" fill="#1c0f1e" opacity="0.5"/><path d="${bank(2230, sy(9.2 * up), 70, 200)}" fill="#3a1a26" opacity="0.4"/>`
  for (const [x, r] of [[0.16, 0.34], [0.52, 0.42], [0.88, 0.36]] as const) out += `<ellipse cx="${px(VIEW_W * x)}" cy="${px(top)}" rx="${px(VIEW_W * r * 0.8)}" ry="${px(Math.min(top * 0.55, 330) * (0.7 + r))}" fill="url(#pds-fglow)"/>`
  // Far off: halls with sawtooth roofs, their windows lit.
  let halls = `M-4 ${px(sy(-1))}V${px(sy(2 * up))}`
  let panes = ''
  let x = view.x0 - 1
  for (let i = 0; x < view.x1 + 1; i++) {
    const h = (2.2 + hash(i + 2300) * 1.6) * up
    const teeth = 2 + Math.floor(hash(i + 2310) * 3)
    const w = 0.95
    halls += `L${px(sx(x))} ${px(sy(h))}`
    for (let k = 0; k < teeth; k++) halls += `v${px(-0.55 * S * up)}l${px(w * S)} ${px(0.55 * S * up)}`
    for (let k = 0; k < teeth * 2; k++) if (hash(i * 9 + k + 2320) > 0.35) panes += `M${px(sx(x + 0.12 + k * w * 0.5))} ${px(sy(h - 0.35))}h9v13h-9z`
    x += teeth * w
    halls += `V${px(sy(h * 0.7))}h${px(0.5 * S)}`
    x += 0.5
  }
  out += `<path d="${halls}V${px(sy(-1))}Z" fill="url(#pds-ffar)"/><path d="${panes}" fill="#ffb454" opacity="0.75"/>`
  // The chimneys, banded, a red lamp on each.
  let shafts = ''
  let bands = ''
  const lamps: Pt[] = []
  for (const [cx, h, w] of stacks()) {
    shafts += shape([[cx - w * 0.75, 0], [cx - w * 0.5, h], [cx + w * 0.5, h], [cx + w * 0.75, 0]])
    bands += `M${px(sx(cx - w * 0.62))} ${px(sy(h) + 3)}H${px(sx(cx + w * 0.62))}M${px(sx(cx - w * 0.56))} ${px(sy(h * 0.86))}H${px(sx(cx + w * 0.56))}M${px(sx(cx - w * 0.6))} ${px(sy(h * 0.62))}H${px(sx(cx + w * 0.6))}`
    lamps.push([Math.round(sx(cx - w * 0.5)), Math.round(sy(h) + 14)])
  }
  out += `<path d="${shafts}" fill="url(#pds-fmid)" stroke="#8a3a2a" stroke-width="1.4" stroke-opacity="0.6"/><path d="${bands}" stroke="#8a4434" stroke-width="4" opacity="0.55"/><path d="${dots(lamps)}" stroke="#ff5a4a" stroke-width="4.5" stroke-linecap="round"/>`
  // Nearer: the blast furnace, its mouth white-hot, iron running from it; pipes; a crane with its hook.
  const fx = 13.4
  const f = (dx: number, y: number) => `${px(sx(fx + dx))} ${px(sy(y * up))}`
  out +=
    `<ellipse cx="${px(sx(fx))}" cy="${px(sy(1.1 * up))}" rx="${px(150 * up)}" ry="${px(95 * up)}" fill="url(#pds-fglow)"/>` +
    `<path d="M${f(-1.9, 0)} ${f(-1.6, 2.4)} ${f(-0.95, 3.3)} ${f(-0.8, 5.2)} ${f(0.8, 5.2)} ${f(0.95, 3.3)} ${f(1.6, 2.4)} ${f(1.9, 0)}Z" fill="url(#pds-fmid)" stroke="#a04a30" stroke-width="1.6" stroke-opacity="0.7"/>` +
    `<path d="M${f(-1.5, 2.6)}L${f(1.5, 2.6)}M${f(-0.9, 3.7)}L${f(0.9, 3.7)}M${f(-0.82, 4.6)}L${f(0.82, 4.6)}" stroke="#8a4434" stroke-width="4" opacity="0.6"/>` +
    `<path d="M${f(-0.55, 0.5)}V${px(sy(1.2 * up))}A${px(0.55 * S)} ${px(0.55 * S)} 0 0 1 ${f(0.55, 1.2)}V${px(sy(0.5 * up))}Z" fill="url(#pds-molten)" stroke="#2a1018" stroke-width="3"/>`
  const pipe = (pts: Pt[], w: number) => `<path d="M${at(pts)}" fill="none" stroke="#1c0e18" stroke-width="${w}" stroke-linejoin="round"/><path d="M${at(pts)}" fill="none" stroke="#7a3a30" stroke-width="${n(w * 0.22)}" stroke-linejoin="round" opacity="0.7" transform="translate(-1 ${n(-w * 0.26)})"/>`
  out += pipe([[fx + 0.8, 4.4 * up], [fx + 4.4, 4.4 * up], [fx + 4.4, 1.6 * up], [fx + 9, 1.6 * up], [fx + 9, 0]], 13) + pipe([[fx - 0.9, 3.9 * up], [fx - 3.7, 3.9 * up], [fx - 3.7, 0]], 11)
  const cx = 23.2
  let lattice = ''
  for (let k = 0; k < 9; k++) lattice += `M${px(sx(cx - 5.4 + k * 0.8))} ${px(sy(6.3 * up))}l16 -18l16 18`
  out +=
    `<g stroke="#241019" fill="none"><path d="M${at([[cx, 0], [cx, 6.9 * up]])}" stroke-width="12"/><path d="M${at([[cx - 5.6, 6.3 * up], [cx + 2.2, 6.3 * up]])}M${at([[cx - 5.6, 6.3 * up], [cx - 5.2, 6.3 * up + 0.45], [cx + 2.2, 6.3 * up + 0.45]])}" stroke-width="5"/><path d="${lattice}" stroke-width="2.4"/>` +
    `<path d="M${at([[cx - 4.4, 6.3 * up], [cx - 4.4, 5 * up]])}" stroke-width="2.4"/><path d="M${px(sx(cx - 4.4))} ${px(sy(5 * up))}v7a7 7 0 1 1 -8 6" stroke-width="4"/></g>`
  // The yard: a low wall of brick, and the iron running along it.
  const wall = (v: number) => 0.62 + 0.14 * Math.round(swell(2400, v, 2.4))
  out += `<path d="${skyline(wall, 0.6)}" fill="url(#pds-fnear)"/>`
  // The floor: plates of iron, riveted, over brick; a warning stripe along the edge.
  let seams = ''
  const rivets: Pt[] = []
  for (let v = 14; v < VIEW_W; v += 78) {
    seams += `M${v} ${n(top + 1)}v9`
    rivets.push([v - 7, top + 5.5], [v + 7, top + 5.5])
  }
  let bricks = ''
  for (let r = 0; r < 3; r++) {
    const y = top + 15 + r * 9
    bricks += `M0 ${n(y)}H${VIEW_W}`
    for (let v = r % 2 ? 11 : 0; v < VIEW_W; v += 22) bricks += `M${v} ${n(y)}v9`
  }

  return (
    out +
    `<rect y="${n(top)}" width="${VIEW_W}" height="${n(VIEW_H - top)}" fill="url(#pds-fsoil)"/><path d="${bricks}" stroke="#160a0c" stroke-width="1.6" opacity="0.8"/>` +
    `<rect y="${n(top)}" width="${VIEW_W}" height="11" fill="url(#pds-iron)"/><path d="M0 ${n(top + 0.8)}H${VIEW_W}" stroke="#c4ced9" stroke-width="1.6" opacity="0.75"/><path d="${seams}" stroke="#171b21" stroke-width="1.6"/><path d="${dots(rivets)}" stroke="#aab5c2" stroke-width="2.6" stroke-linecap="round"/>` +
    `<path d="M0 ${n(top + 12.4)}H${VIEW_W}" stroke="#e0a526" stroke-width="3"/><path d="M0 ${n(top + 12.4)}H${VIEW_W}" stroke="#1a1410" stroke-width="3" stroke-dasharray="9 9"/>`
  )
}

function foundryLife(): string {
  const up = loom()
  let out = ''
  // Smoke: puffs of it going up from each chimney, swelling and leaning with the wind.
  stacks().forEach(([x, h], i) => {
    for (let k = 0; k < 3; k++) {
      const period = tenths(8 + hash(i + 2500) * 3)
      const time = `dur="${period}s" begin="${loop(period, (k * period) / 3 + i * 1.7)}" repeatCount="indefinite"`
      out +=
        `<circle cx="${px(sx(x))}" cy="${px(sy(h) - 4)}" r="12" fill="url(#pds-smoke)" opacity="0"><animate attributeName="r" values="12;58" ${time}/><animate attributeName="opacity" values="0;0.9;0.6;0" ${time}/>` +
        `<animateTransform attributeName="transform" type="translate" values="0 0;26 -70;84 -150" ${time}/></circle>`
    }
  })
  // The furnace's breath, and two great wheels turning over the yard.
  const fire = `<animate attributeName="opacity" values="0.55;1;0.7;0.95;0.55" dur="2.3s" begin="${loop(2.3)}" repeatCount="indefinite"/>`
  out += `<ellipse cx="${px(sx(13.4))}" cy="${px(sy(0.9 * up))}" rx="70" ry="54" fill="url(#pds-fglow)">${fire}</ellipse>`
  const wheel = (x: number, y: number, r: number, teeth: number, period: number, dir: number) =>
    `<g transform="translate(${px(sx(x))} ${px(sy(y))})"><g><animateTransform attributeName="transform" type="rotate" values="0;${dir * 360}" dur="${period}s" begin="${loop(period)}" repeatCount="indefinite"/>` +
    `<path d="${cog(r, teeth)}M${px(r * 0.6)} 0A${px(r * 0.6)} ${px(r * 0.6)} 0 1 0 ${px(-r * 0.6)} 0A${px(r * 0.6)} ${px(r * 0.6)} 0 1 0 ${px(r * 0.6)} 0Z" fill-rule="evenodd" fill="#20101a"/><path d="M${px(-r * 0.7)} 0H${px(r * 0.7)}M0 ${px(-r * 0.7)}V${px(r * 0.7)}" stroke="#20101a" stroke-width="${px(r * 0.17)}"/><circle r="${px(r * 0.2)}" fill="#20101a"/></g></g>`
  out += wheel(1.4, 2.3 * up, 74 * Math.sqrt(up), 14, 24, 1) + wheel(3.9, 0.9 * up, 44 * Math.sqrt(up), 9, 15.4, -1)

  return out + motes(2600, 11, 0.3, 4, 'pds-ember', 4.4, 130, 5)
}

// ---------------------------------------------------------------------------
// The peaks: snow on everything, the northern lights over it, more snow coming.

/** A range of mountains across the picture, each with its far side in shadow and its near one lit, snow lying from its top down. */
function mountains(seed: number, gap: number, low: number, high: number, dark: string, lit: string, snow: number, white: string, blue: string): string {
  let mass = ''
  let face = ''
  let cap = ''
  let shade = ''
  let i = 0
  for (let x = view.x0 - gap * 0.4; x < view.x1 + gap; x += gap * (0.7 + 0.5 * hash(seed + i * 9)), i++) {
    const r = (k: number) => hash(seed + i * 9 + k) - 0.5
    const h = low + (high - low) * hash(seed + i * 9 + 1)
    const w = h * (0.75 + 0.3 * hash(seed + i * 9 + 2))
    // Down one side of it, from its top to its foot, not quite straight.
    const side = (dir: number, j: number): Pt[] => [0.18, 0.36, 0.52, 0.74, 1].map((t, k) => [x + dir * w * (t + r(3 + j + k) * 0.09), h * (1 - t + (k < 4 ? r(9 + j + k) * 0.05 : 0))])
    const left = side(-1, 0)
    const right = side(1, 20)
    const ridge: Pt[] = [0.2, 0.4, 0.62, 1].map((t, k) => [x + w * (0.05 + r(30 + k) * 0.13) * (k < 3 ? 1 : 0.4), h * (1 - t)])
    const peak: Pt = [x, h]
    mass += shape([...[...left].reverse(), peak, ...right])
    face += shape([peak, ...ridge, ...[...left].reverse()])
    // Snow down to a ragged line, a tongue of it in every gully.
    const k = snow
    const ragged = (dir: number): Pt[] => [
      [x + dir * w * k, h * (1 - k)],
      [x + dir * w * k * 0.76, h * (1 - k * 0.78)],
      [x + dir * w * k * 0.56, h * (1 - k * 1.16)],
      [x + dir * w * k * 0.32, h * (1 - k * 0.84)],
      [x + dir * w * k * 0.12, h * (1 - k * 1.22)],
    ]
    cap += shape([peak, left[0]!, ...(k > 0.36 ? [left[1]!] : []), ...ragged(-1), ridge[0]!])
    shade += shape([peak, right[0]!, ...(k > 0.36 ? [right[1]!] : []), ...ragged(1), ridge[0]!])
  }

  return `<path d="${mass}" fill="url(#${dark})"/><path d="${face}" fill="url(#${lit})" opacity="0.62"/><path d="${shade}" fill="${blue}"/><path d="${cap}" fill="${white}"/>`
}

/** A curtain of the northern lights: rays standing side by side on a line that waves along `y` meters up, each `tall` meters or so. */
function curtain(seed: number, y: number, tall: number, paint: string): string {
  let rays = ''
  const step = 25
  for (let k = 0; k * step < VIEW_W + 160; k++) {
    const t = k * step / 100
    const foot = y + 1.5 * Math.sin(t * 0.9 + seed) + 0.6 * Math.sin(t * 2.3 + seed * 2)
    const h = tall * (0.55 + 0.3 * Math.sin(t * 1.7 + seed) + 0.35 * hash(seed + k))
    rays += `<rect x="${px(k * step - 80)}" y="${px(sy(foot + h))}" width="${px(step * (1.5 + hash(seed + k + 50)))}" height="${px(h * S)}"/>`
  }

  return `<g fill="url(#${paint})">${rays}</g>`
}

const evergreen = (x: number, y: number, h: number) => {
  const w = h * 0.5
  const tier = (t: number, k: number) => `M${px(x)} ${px(y - h * t)}l${px(w * k)} ${px(h * 0.36)}h${px(-2 * w * k)}z`

  return { green: tier(0.62, 0.62) + tier(0.8, 0.48) + tier(1, 0.34), snow: `M${px(x)} ${px(y - h)}l${px(w * 0.24)} ${px(h * 0.25)}l${px(-w * 0.2)} ${px(-h * 0.06)}l${px(-w * 0.14)} ${px(h * 0.07)}l${px(-w * 0.16)} ${px(-h * 0.03)}zM${px(x - w * 0.12)} ${px(y - h * 0.7)}l${px(-w * 0.32)} ${px(h * 0.24)}l${px(w * 0.34)} ${px(-h * 0.08)}zM${px(x - w * 0.1)} ${px(y - h * 0.48)}l${px(-w * 0.46)} ${px(h * 0.21)}l${px(w * 0.5)} ${px(-h * 0.08)}z` }
}

function peaks(): string {
  const top = sy(0)
  const up = loom()
  let out = wash('pds-psky') + stars(80, 6) + moon(24)
  out += mountains(3100, 4.6, 4.6 * up, 7.2 * up, 'pds-pfar', 'pds-pfarl', 0.4, '#a9c6d6', '#5f8aa4')
  out += `<rect y="${n(sy(3.4 * up))}" width="${VIEW_W}" height="${n(sy(0) - sy(3.4 * up))}" fill="url(#pds-mist)" opacity="1.6"/>`
  out += mountains(3300, 5.4, 2.7 * up, 4.6 * up, 'pds-pmid', 'pds-pmidl', 0.34, '#d6e8f1', '#6d97b2')
  // Firs along the snowfield before them.
  const field = (x: number) => 0.95 + 0.4 * Math.sin(x * 0.31 + 1) + 0.22 * Math.sin(x * 0.83)
  let green = ''
  let white = ''
  for (let x = view.x0 + 0.2; x < view.x1; x += 0.5 + hash(Math.round(x * 10) + 3400) * 1.1) {
    if (hash(Math.round(x * 10) + 3410) < 0.25) continue
    const t = evergreen(sx(x), sy(field(x)) + 5, (0.75 + hash(Math.round(x * 10) + 3420) * 0.85) * S * Math.sqrt(up))
    green += t.green
    white += t.snow
  }
  out += `<path d="${green}" fill="#1f4256"/><path d="${white}" fill="#e4f2f8"/><path d="${skyline(field)}" fill="url(#pds-pnear)" stroke="#eef8fc" stroke-width="2.4"/>`
  // Deep snow, blue where it is trodden, ice in the ground under it.
  let drifts = `M-4 ${n(top + 14)}V${n(top - 1)}`
  for (let x = 0; x < VIEW_W + 40; x += 40) drifts += `q20 ${px(-7 - hash(x + 3500) * 5)} 40 0`

  return (
    out +
    ground('pds-psoil', '#a9d4e8', `<path d="${drifts}V${n(top + 14)}Z" fill="url(#pds-snow)"/><path d="M0 ${n(top + 13)}H${VIEW_W}" stroke="#2f4f64" stroke-width="2.4" opacity="0.7"/>`) +
    flowers(['#ffffff', '#c8ecff'], 2.2, 1)
  )
}

function peaksLife(): string {
  const up = loom()
  const sway = (inner: string, period: number, dx: number) =>
    `<g><animateTransform attributeName="transform" type="translate" values="0 0;${dx} 6;0 0" calcMode="spline" keySplines=".4 0 .6 1;.4 0 .6 1" dur="${period}s" begin="${loop(period)}" repeatCount="indefinite"/><animate attributeName="opacity" values="1;0.55;0.95;1" dur="${tenths(period * 0.7)}s" begin="${loop(tenths(period * 0.7), 3)}" repeatCount="indefinite"/>${inner}</g>`
  let out = sway(curtain(2, 8.8 * up, 5 * up, 'pds-aur'), 21, 34) + sway(curtain(5, 10.6 * up, 4.4 * up, 'pds-aur2'), 27, -40)
  out += twinkles(7, 7)
  // Snow: three depths of it, the nearer the bigger and the faster.
  for (let d = 0; d < 3; d++) {
    const period = [17, 11, 7.4][d]!
    let flakes = ''
    for (let half = 0; half < 2; half++) {
      const pts: Pt[] = []
      for (let i = 0; i < Math.round(13 * across()); i++) pts.push([Math.round(hash(i * 3 + d * 97 + 3700) * (VIEW_W + 60)), Math.round((hash(i * 3 + d * 97 + 3701) - half) * VIEW_H)])
      flakes += dots(pts)
    }
    out += `<path d="${flakes}" stroke="#ffffff" stroke-width="${[2, 3.2, 4.8][d]}" stroke-linecap="round" opacity="${[0.55, 0.7, 0.8][d]}"><animateTransform attributeName="transform" type="translate" values="0 0;${px(-24 - d * 12)} ${VIEW_H}" dur="${period}s" begin="${loop(period)}" repeatCount="indefinite"/></path>`
  }

  return out
}

// ---------------------------------------------------------------------------
// The garden: old walls and pillars gone under leaves, flowers as big as
// trees, light falling in through the branches.

function garden(): string {
  const top = sy(0)
  const up = loom()
  const low = (x: number) => px(sx(x))
  let out = wash('pds-gsky')
  out += `<circle cx="${px(VIEW_W * 0.66)}" cy="${px(sy(3.4 * up))}" r="${px(Math.min(380, top * 0.6))}" fill="url(#pds-gsun)"/>`
  // Woods, one behind the other, paler the further off.
  const wood = (seed: number, y: number, r: number, paint: string, trunks: string) => {
    let legs = ''
    for (let x = 0; x < VIEW_W; x += r * (1 + hash(seed + Math.round(x)) * 1.4)) legs += `M${px(x)} ${px(sy(y) + r * 0.6)}l${px((hash(seed + x) - 0.5) * 10)} ${px(sy(0) - sy(y))}`

    return `<path d="${bank(seed, sy(y), r, sy(0) - sy(y))}" fill="url(#${paint})"/><path d="${legs}" stroke="${trunks}" stroke-width="${px(r * 0.17)}" opacity="0.5"/>`
  }
  out += wood(4100, 6.2 * up, 84, 'pds-gfar', '#2a5c50')
  // A temple in ruins on the rise: pillars, some whole under what is left of the beam, some fallen short, ivy on them.
  const rise = (x: number) => 1.3 + 0.5 * Math.sin(x * 0.2 + 0.6) + 0.25 * Math.sin(x * 0.7)
  let stones = ''
  let flutes = ''
  let ivy = ''
  const pillar = (x: number, h: number, whole: boolean) => {
    const y0 = rise(x) - 0.2
    const w = 0.34
    stones += whole
      ? shape([[x - w, y0], [x - w, y0 + 0.2], [x - w * 0.8, y0 + 0.2], [x - w * 0.7, h - 0.25], [x - w, h - 0.15], [x - w, h], [x + w, h], [x + w, h - 0.15], [x + w * 0.7, h - 0.25], [x + w * 0.8, y0 + 0.2], [x + w, y0 + 0.2], [x + w, y0]])
      : shape([[x - w, y0], [x - w, y0 + 0.2], [x - w * 0.8, y0 + 0.2], [x - w * 0.72, h - 0.3], [x - w * 0.3, h], [x + w * 0.1, h - 0.35], [x + w * 0.5, h - 0.12], [x + w * 0.74, h - 0.5], [x + w * 0.8, y0 + 0.2], [x + w, y0 + 0.2], [x + w, y0]])
    for (const k of [-0.36, 0, 0.36]) flutes += `M${low(x + w * k)} ${px(sy(h - 0.55))}V${px(sy(y0 + 0.3))}`
    ivy += `M${low(x - w)} ${px(sy(y0))}q${px(w * 60)} -20 ${px(w * 50)} -46t${px(w * -34)} -40t${px(w * 36)} -34`
  }
  const H = 4.6 * up
  for (const x of [15.2, 17, 18.8, 20.6]) pillar(x, H, true)
  pillar(12.9, H * 0.62, false)
  pillar(22.8, H * 0.78, false)
  pillar(3.1, H * 0.5, false)
  stones += shape([[14.6, H], [14.6, H + 0.55], [16.2, H + 0.6], [18, H + 1.5], [19.4, H + 0.95], [20.2, H + 1.05], [21.1, H + 0.5], [21.1, H]])
  out += `<path d="${bank(4200, sy(3.9 * up), 60, sy(0) - sy(3.9 * up))}" fill="url(#pds-gfar2)"/>`
  out += `<path d="${stones}" fill="url(#pds-ruin)" stroke="#2c5a4c" stroke-width="1.6"/><path d="${flutes}" stroke="#3f6e5e" stroke-width="1.6" opacity="0.6"/><path d="M${at([[14.7, H + 0.28], [21, H + 0.24]])}" stroke="#3f6e5e" stroke-width="2" opacity="0.6"/>`
  out += `<path d="${skyline(rise)}" fill="url(#pds-gmid)"/><path d="${ivy}" stroke="#1f5a40" stroke-width="5" fill="none" stroke-linecap="round" stroke-dasharray="7 4"/>`
  // Flowers as tall as houses, nodding over the pond.
  const bloom = (x: number, h: number, c: string, dark: string, lean: number) => {
    const X = sx(x)
    const Y = sy(h)
    const k = Math.sqrt(up)

    return (
      `<path d="M${low(x - lean)} ${px(sy(0.4))}Q${low(x - lean)} ${px(sy(h * 0.7))} ${px(X)} ${px(Y)}" stroke="#1d5a42" stroke-width="${px(6 * k)}" fill="none" stroke-linecap="round"/><path d="M${low(x - lean)} ${px(sy(h * 0.42))}q-30 -26 -52 -8q22 18 52 8zq26 -30 50 -16q-18 22 -50 16z" fill="#256a4a"/>` +
      `<g transform="translate(${px(X)} ${px(Y)}) rotate(${px(lean * 24)}) scale(${n(k)})"><path d="M-6 4Q-42 -6 -36 -34Q-16 -26 -9 -12Q-14 -44 0 -52Q14 -44 9 -12Q16 -26 36 -34Q42 -6 6 4Z" fill="${c}" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/><path d="M-4 0Q-22 -10 -26 -24M4 0Q22 -10 26 -24M0 0V-38" stroke="${dark}" stroke-width="1.6" fill="none" opacity="0.6"/><path d="M-6 4Q0 10 6 4" stroke="#1d5a42" stroke-width="6" stroke-linecap="round" fill="none"/></g>`
    )
  }
  out += bloom(1.5, 3.1 * up, '#a85a8a', '#5a2a52', 0.5) + bloom(10.4, 2.5 * up, '#c08a4a', '#6a4422', -0.4) + bloom(24.7, 3.5 * up, '#8a62b0', '#46306a', -0.6) + (view.x1 > 28 ? bloom(29.4, 2.6 * up, '#a85a8a', '#5a2a52', 0.4) : '')
  const bank2 = (x: number) => 0.62 + 0.3 * Math.sin(x * 0.42 + 2) + 0.16 * Math.sin(x * 1.3)
  out += `<path d="${skyline(bank2)}" fill="url(#pds-gnear)"/>`
  let ferns = ''
  for (let x = view.x0; x < view.x1; x += 0.8 + hash(Math.round(x * 10) + 4300) * 1.2) {
    const X = sx(x)
    const Y = sy(bank2(x)) + 4
    const h = 14 + hash(Math.round(x * 10) + 4310) * 14
    for (const k of [-1, -0.5, 0, 0.5, 1]) ferns += `M${px(X)} ${px(Y)}q${px(k * h * 0.4)} ${px(-h)} ${px(k * h)} ${px(-h * (1.1 - Math.abs(k) * 0.5))}`
  }
  out += `<path d="${ferns}" stroke="#1b4a38" stroke-width="2.6" fill="none" stroke-linecap="round"/>`
  // Boughs reaching in overhead, creepers hanging from them.
  const over = bar()
  let creepers = ''
  for (let i = 0; i < Math.round(15 * across()); i++) {
    const x = hash(i + 4400) * VIEW_W
    const edge = Math.abs(x / VIEW_W - 0.5) * 2
    creepers += `M${px(x)} ${px(over)}q${px((hash(i + 4410) - 0.5) * 26)} ${px(30 + edge * 70)} ${px((hash(i + 4420) - 0.5) * 12)} ${px((50 + hash(i + 4430) * 70) * (0.4 + edge * up))}`
  }
  out += `<path d="${creepers}" stroke="#14463a" stroke-width="3" fill="none" stroke-linecap="round" stroke-dasharray="8 3"/>`
  out += `<g fill="url(#pds-leaf)">`
  const clump = (seed: number, x: number, y: number, r: number) => `<path d="${heap(seed, x, over + y, r, r * 0.62, 9)}"/>`
  out += clump(4500, 30, 6, 150) + clump(4510, 170, -26, 110) + clump(4520, VIEW_W - 40, 10, 160) + clump(4530, VIEW_W - 210, -30, 120) + clump(4540, VIEW_W * 0.45, -50, 120) + (up > 1.3 ? clump(4550, -30, 150, 120) + clump(4560, VIEW_W + 30, 170, 120) : '') + `</g>`

  return (
    out +
    ground(
      'pds-gsoil',
      '#6d6f58',
      `<rect y="${n(top)}" width="${VIEW_W}" height="10" fill="url(#pds-moss)"/><rect y="${n(top + 9)}" width="${VIEW_W}" height="3" fill="#16301a" opacity="0.85"/>`,
    ) +
    blades('#5f9a44', '#1f4020', 9, 16) +
    flowers(['#ff9ab8', '#fff0a8', '#ffffff', '#d8a0ff'], 4, 6)
  )
}

function gardenLife(): string {
  // Shafts of light through the leaves, brightening and dimming as they move over it.
  let out = ''
  for (let i = 0; i < 4; i++) {
    const x = VIEW_W * (0.12 + i * 0.24)
    const w = 46 + hash(i + 4600) * 50
    const y = sy(0.4)
    const lean = (y - bar()) * 0.34
    const period = tenths(9 + i * 2.6)
    out += `<path d="M${px(x + bar() * 0.3)} 0h${px(w * 0.6)}L${px(x + w * 1.6 - lean)} ${px(y)}h${px(-w * 1.9)}Z" fill="url(#pds-shaft)"><animate attributeName="opacity" values="0.35;1;0.35" dur="${period}s" begin="${loop(period, i * 2)}" repeatCount="indefinite"/></path>`
  }
  // Two butterflies going about over the flowers.
  for (let i = 0; i < 2; i++) {
    const period = [19, 26][i]!
    const c = ['#ffb84a', '#8ad8ff'][i]
    const x = VIEW_W * (0.3 + 0.36 * i)
    const y = sy(3.2 + i * 1.6)
    out +=
      `<g><animateTransform attributeName="transform" type="translate" values="${px(x)} ${px(y)};${px(x + 90)} ${px(y - 60)};${px(x + 170)} ${px(y + 10)};${px(x + 70)} ${px(y + 40)};${px(x - 40)} ${px(y - 20)};${px(x)} ${px(y)}" dur="${period}s" begin="${loop(period)}" repeatCount="indefinite"/>` +
      `<g><animateTransform attributeName="transform" type="scale" values="1 1;0.2 1;1 1" dur="0.36s" repeatCount="indefinite"/><path d="M0 0Q-12 -12 -11 -2Q-10 3 0 1Q-8 8 -4 9Q0 8 0 1Q0 8 4 9Q8 8 0 1Q10 3 11 -2Q12 -12 0 0Z" fill="${c}" stroke="#2a2018" stroke-width="1"/></g></g>`
  }

  return out + motes(4700, 13, 0.6, 8, 'pds-pollen', 3.6, 0, 9)
}

// ---------------------------------------------------------------------------
// Stormhold: castles on rocks that hang in the sky, chained to each other,
// the storm all round them.

/** A rock hanging in the sky at x, y (its top, meters), `w` wide: grass on it, its underside torn. */
function isle(seed: number, x: number, y: number, w: number): string {
  const h = (k: number) => hash(seed + k)
  const under: Pt[] = []
  for (let k = 0; k <= 8; k++) {
    const t = k / 8
    const deep = Math.sin(t * Math.PI) * w * 0.44 * (k % 2 ? 1.15 : 0.78)
    under.push([x + w / 2 - w * t + (h(k) - 0.5) * 0.12 * w * (k % 8 ? 1 : 0), y - 0.12 - deep])
  }

  return shape([[x - w / 2, y], [x + w / 2, y], ...under])
}

/** A keep standing on `y`: a tower each side, a hall between, notched along their tops, and where its windows are. */
function keep(x: number, y: number, k: number): { walls: string; lights: string } {
  const X = (v: number) => px(sx(x) + v * k)
  const Y = (v: number) => px(sy(y) - v * k)
  const notched = (x0: number, x1: number, h: number) => {
    let d = `M${X(x0)} ${Y(-2)}V${Y(h)}`
    const step = (x1 - x0) / 5
    for (let i = 0; i < 5; i++) d += `V${Y(h + (i % 2 ? 0 : 6))}H${X(x0 + step * (i + 1))}`

    return `${d}V${Y(-2)}Z`
  }
  const spire = (cx: number, h: number, w: number) => `M${X(cx - w)} ${Y(h)}L${X(cx)} ${Y(h + w * 3)} ${X(cx + w)} ${Y(h)}Z`

  return {
    walls: notched(-46, -26, 62) + notched(26, 44, 48) + notched(-26, 26, 30) + notched(-9, 9, 84) + spire(-36, 66, 13) + spire(0, 88, 12),
    lights: [[-36, 44], [-36, 26], [34, 32], [0, 68], [0, 50], [-14, 14], [14, 14]].map(([a, b]) => `M${X(a! - 2)} ${Y(b!)}h${px(4 * k)}v${px(8 * k)}h${px(-4 * k)}z`).join(''),
  }
}

/** Where its islands hang: x, y, how wide, how big the keep on it (0: none). */
function isles(): [number, number, number, number][] {
  const up = loom()

  return [
    [3.2, 7.4 * up, 4.6, 0.85],
    [12.4, 5.2 * up, 3, 0],
    [22.4, 8.6 * up, 6, 1.15],
    [17.2, 10.6 * up, 2.4, 0],
    ...(view.x1 > 28 ? ([[30.5, 6 * up, 3.4, 0.7]] as [number, number, number, number][]) : []),
    ...(view.x0 < -2 ? ([[-4.5, 9 * up, 3, 0]] as [number, number, number, number][]) : []),
  ]
}

function stormhold(): string {
  const top = sy(0)
  const up = loom()
  let out = wash('pds-ssky') + stars(24, 9)
  out += `<path d="${bank(5100, sy(11.2 * up), 96, 280)}" fill="url(#pds-cloud2)"/><path d="${bank(5130, sy(8.2 * up), 84, 260)}" fill="url(#pds-cloud1)"/>`
  // The islands, their chains, the keeps on them with somebody home.
  let rocks = ''
  let grass = ''
  let walls = ''
  let lights = ''
  const all = isles()
  all.forEach(([x, y, w, k], i) => {
    rocks += isle(5200 + i * 20, x, y, w)
    grass += `M${at([[x - w / 2, y], [x + w / 2, y]])}`
    if (k > 0) {
      const c = keep(x, y, k * Math.sqrt(up))
      walls += c.walls
      lights += c.lights
    }
  })
  const chain = (a: number, b: number) => {
    const [x0, y0] = all[a]!
    const [x1, y1] = all[b]!

    return `M${at([[x0, y0 - 0.4]])}Q${at([[(x0 + x1) / 2, Math.min(y0, y1) - 1.6]])} ${at([[x1, y1 - 0.4]])}`
  }
  out +=
    `<path d="${chain(0, 1)}${chain(1, 2)}${chain(3, 2)}" stroke="#2c2c4c" stroke-width="4" stroke-dasharray="7 4" stroke-linecap="round" fill="none"/>` +
    `<path d="${walls}" fill="url(#pds-keep)" stroke="#7470a0" stroke-width="1.2" stroke-opacity="0.6"/><path d="${lights}" fill="#ffd98a"/>` +
    `<path d="${rocks}" fill="url(#pds-isle)" stroke="#6a668e" stroke-width="1.4" stroke-opacity="0.5"/><path d="${grass}" stroke="#6f6a94" stroke-width="5" stroke-linecap="round"/>`
  out += `<path d="${bank(5300, sy(4.6 * up), 74, 220)}" fill="url(#pds-cloud3)" opacity="0.75"/><path d="${bank(5330, sy(3 * up), 60, 170)}" fill="url(#pds-cloud1)" opacity="0.85"/>`
  // Crags close by, bare but for a thorn tree bent by the wind.
  const crags = (x: number) => 0.9 + 0.75 * swell(5400, x, 2.3, true) + 0.3 * swell(5410, x, 0.8, true)
  out += `<path d="${skyline(crags)}" fill="#1d1c36" stroke="#5a567c" stroke-width="1.6" stroke-opacity="0.6"/>`
  const tree = (x: number, k: number) => `<path transform="translate(${px(sx(x))} ${px(sy(crags(x)) + 4)}) scale(${n(k)})" d="M0 0Q4 -22 -2 -38Q-4 -52 12 -62M-1 -34Q10 -44 26 -42M-1 -44Q-12 -54 -8 -66M5 -56Q20 -66 36 -60M12 -43Q22 -50 34 -50" stroke="#1d1c36" stroke-width="5" fill="none" stroke-linecap="round"/>`
  out += tree(2.2, 1.1 * Math.sqrt(up)) + tree(13.6, 0.8 * Math.sqrt(up)) + tree(25, 1.2 * Math.sqrt(up))
  let slabs = ''
  for (let v = 0; v < VIEW_W; v += 34) slabs += `M${v} ${n(top + 14)}l${px(8 + hash(v) * 8)} 26M${v + 12} ${n(top + 22)}h${px(10 + hash(v + 1) * 14)}`

  return (
    out +
    ground('pds-ssoil', '#77738a', `<path d="${slabs}" stroke="#12121f" stroke-width="1.6" opacity="0.6"/><rect y="${n(top)}" width="${VIEW_W}" height="10" fill="url(#pds-heath)"/><rect y="${n(top + 9)}" width="${VIEW_W}" height="3" fill="#1c1630" opacity="0.85"/>`) +
    blades('#8f62a4', '#2c1f40', 12, 9) +
    flowers(['#f0b0ff', '#ffffff'], 2.8, 8)
  )
}

function stormholdLife(): string {
  const up = loom()
  let out = ''
  // Lightning in the clouds: a flash behind them, and now and then a bolt of it to the hills.
  const flash = (x: number, y: number, r: number, period: number, shift: number) =>
    `<ellipse cx="${px(x)}" cy="${px(sy(y))}" rx="${px(r)}" ry="${px(r * 0.55)}" fill="url(#pds-flash)" opacity="0"><animate attributeName="opacity" values="0;0;0.8;0.1;0.6;0;0" keyTimes="0;0.9;0.905;0.92;0.93;0.96;1" dur="${period}s" begin="${loop(period, shift)}" repeatCount="indefinite"/></ellipse>`
  out += flash(VIEW_W * 0.3, 9.4 * up, 260, 11.3, 4) + flash(VIEW_W * 0.74, 7.6 * up, 230, 17.9, 9)
  const bx = VIEW_W * 0.52
  const y0 = sy(9 * up)
  const y1 = sy(2.6 * up)
  const step = (y1 - y0) / 6
  out += `<path d="M${px(bx)} ${px(y0)}l-14 ${px(step)}l20 ${px(step * 0.8)}l-26 ${px(step * 1.4)}l18 ${px(step * 0.9)}l-22 ${px(step * 1.2)}l10 ${px(step * 0.7)}M${px(bx - 20)} ${px(y0 + step * 3.2)}l-34 ${px(step * 1.1)}l-6 ${px(step * 0.8)}" stroke="#e6e4ff" stroke-width="3" fill="none" stroke-linejoin="round" opacity="0"><animate attributeName="opacity" values="0;0;1;0.2;0.9;0;0" keyTimes="0;0.95;0.953;0.958;0.962;0.975;1" dur="23.3s" begin="${loop(23.3, 6)}" repeatCount="indefinite"/></path>`
  // The pennants on the keeps, and rain driving across.
  for (const [x, y, , k] of isles()) {
    if (k <= 0) continue
    const q = k * Math.sqrt(up)
    out += `<g transform="translate(${px(sx(x))} ${px(sy(y) - 122 * q)}) scale(${n(q)})"><path d="M0 0V-18" stroke="#2a2a4a" stroke-width="2"/><path d="M0 -18Q8 -22 14 -17T26 -16L24 -9Q18 -10 12 -9T0 -8Z" fill="#d8506a"><animate attributeName="d" values="M0 -18Q8 -22 14 -17T26 -16L24 -9Q18 -10 12 -9T0 -8Z;M0 -18Q8 -14 14 -19T26 -20L24 -12Q18 -13 12 -10T0 -8Z;M0 -18Q8 -22 14 -17T26 -16L24 -9Q18 -10 12 -9T0 -8Z" dur="1.1s" begin="${loop(1.1, x)}" repeatCount="indefinite"/></path></g>`
  }
  for (let d = 0; d < 2; d++) {
    const period = [1.1, 0.8][d]!
    let drops = ''
    for (let half = 0; half < 2; half++) {
      for (let i = 0; i < Math.round([26, 17][d]! * across()); i++) drops += `M${px(hash(i * 3 + d * 91 + 5600) * (VIEW_W + 160))} ${px((hash(i * 3 + d * 91 + 5601) - half) * VIEW_H)}l${[-7, -11][d]} ${[22, 34][d]}`
    }
    out += `<path d="${drops}" stroke="#c8d0f4" stroke-width="${[1.2, 1.8][d]}" stroke-linecap="round" opacity="${[0.28, 0.32][d]}"><animateTransform attributeName="transform" type="translate" values="0 0;${px(-VIEW_H * 0.32)} ${VIEW_H}" dur="${period}s" begin="${loop(period)}" repeatCount="indefinite"/></path>`
  }

  return out
}

// ---------------------------------------------------------------------------
// The hollow: a cave as high as a church, crystals and mushrooms alight in
// it, glowworms on the roof of it, still water far down.

/** The roof of a cave along the picture's top: `y` meters up in the middle, coming down at its sides, hung with stone, some of it long. */
function vault(seed: number, y: number, arch: number, spikes: number, long: number): string {
  let d = `M-4 0H${VIEW_W + 4}V${px(sy(y - arch))}`
  for (let k = spikes; k >= 0; k--) {
    const t = k / spikes
    const x = t * VIEW_W
    const e = Math.abs(t * 2 - 1)
    const base = y - arch * e ** 3 + swell(seed, k, 2.2) * 0.5
    const w = VIEW_W / spikes
    const drop = long * (0.25 + hash(seed + k * 3) ** 2) * S
    d += `L${px(x + w * 0.42)} ${px(sy(base))}Q${px(x + w * 0.1)} ${px(sy(base) + drop * 0.35)} ${px(x)} ${px(sy(base) + drop)}Q${px(x - w * 0.1)} ${px(sy(base) + drop * 0.35)} ${px(x - w * 0.36)} ${px(sy(base))}`
  }

  return `${d}L-4 ${px(sy(y - arch))}Z`
}

/** A cluster of crystals growing from x, y (pixels): each a prism with a lit side and a dark one. */
function gems(seed: number, x: number, y: number, k: number, paint: string, dark: string, glow: string): string {
  let lit = ''
  let shade = ''
  for (let i = 0; i < 5; i++) {
    const a = (-0.62 + i * 0.31 + (hash(seed + i) - 0.5) * 0.16) * 1.1
    const len = (26 + hash(seed + i + 10) * 34) * (1 - Math.abs(i - 2) * 0.14) * k
    const w = (6 + hash(seed + i + 20) * 4) * k
    const p = (along: number, side: number) => `${px(x + (i - 2) * 6 * k + Math.sin(a) * along + Math.cos(a) * side)} ${px(y - Math.cos(a) * along + Math.sin(a) * side)}`
    lit += `M${p(0, -w)} ${p(len * 0.78, -w)} ${p(len, 0)} ${p(len * 0.7, w * 0.2)} ${p(0, w * 0.2)}Z`
    shade += `M${p(0, w * 0.2)} ${p(len * 0.7, w * 0.2)} ${p(len, 0)} ${p(len * 0.78, w)} ${p(0, w)}Z`
  }

  return `<circle cx="${px(x)}" cy="${px(y - 20 * k)}" r="${px(86 * k)}" fill="url(#${glow})"/><path d="${shade}" fill="${dark}"/><path d="${lit}" fill="url(#${paint})"/>`
}

function toadstool(x: number, y: number, k: number, cap: string, glow: string): string {
  return (
    `<g transform="translate(${px(x)} ${px(y)}) scale(${n(k)})"><circle cy="-34" r="60" fill="url(#${glow})"/><path d="M-5 0Q-2 -18 -4 -34H4Q2 -18 6 0Z" fill="#8f8ac0"/>` +
    `<path d="M-30 -31Q-26 -62 0 -62Q26 -62 30 -31Q0 -22 -30 -31Z" fill="${cap}"/><path d="M-30 -31Q0 -22 30 -31Q0 -36 -30 -31Z" fill="#ffffff" opacity="0.35"/><path d="M-14 -46h.01M2 -53h.01M14 -42h.01M-2 -40h.01" stroke="#ffffff" stroke-width="6" stroke-linecap="round" opacity="0.6"/></g>`
  )
}

function hollow(): string {
  const top = sy(0)
  const up = loom()
  const roof = view.y1
  let out = wash('pds-hsky')
  // Halls opening one behind the other, the furthest the palest.
  const floor = (seed: number, y: number) => (x: number) => y + 0.5 * swell(seed, x, 3.1) + 0.35 * swell(seed + 7, x, 1.1, true)
  out += `<path d="${vault(6100, roof - 2.2 * up, 4 * up, 17, 2.4 * up)}" fill="url(#pds-hfar)"/><path d="${skyline(floor(6110, 2.8 * up))}" fill="url(#pds-hfar)"/>`
  // Water lying in the furthest, holding the light.
  out += `<ellipse cx="${px(VIEW_W * 0.52)}" cy="${px(sy(2.1 * up))}" rx="${px(VIEW_W * 0.27)}" ry="${px(15 * up)}" fill="url(#pds-lake)"/><path d="M${px(VIEW_W * 0.36)} ${px(sy(2.1 * up))}h90M${px(VIEW_W * 0.55)} ${px(sy(2.1 * up) + 6)}h120M${px(VIEW_W * 0.44)} ${px(sy(2.1 * up) + 11)}h60" stroke="#b8f0ff" stroke-width="2" stroke-linecap="round" opacity="0.5"/>`
  // Pillars where roof and floor have met.
  const column = (x: number, w: number) => {
    const X = sx(x)
    const y1 = sy(roof)
    const mid = (top + y1) / 2

    return `M${px(X - w * 1.9)} ${px(y1)}Q${px(X - w * 0.7)} ${px(mid - 60)} ${px(X - w * 0.6)} ${px(mid)}T${px(X - w * 1.8)} ${px(top)}H${px(X + w * 1.8)}Q${px(X + w * 0.6)} ${px(mid + 60)} ${px(X + w * 0.6)} ${px(mid)}T${px(X + w * 1.9)} ${px(y1)}Z`
  }
  out += `<path d="${column(8.6, 34)}${column(19.4, 44)}${view.x1 > 28 ? column(30, 40) : ''}" fill="url(#pds-hmid)" stroke="#4a4490" stroke-width="1.6" stroke-opacity="0.5"/>`
  const near = floor(6210, 1.7 * up)
  out += gems(6310, sx(12.6), sy(near(12.6)) + 8, 1.15 * Math.sqrt(up), 'pds-gemb', '#1f4fa8', 'pds-hblue') + gems(6330, sx(23.4), sy(near(23.4)) + 8, 1.3 * Math.sqrt(up), 'pds-gemp', '#5a2a9c', 'pds-hpink') + gems(6350, sx(2.1), sy(near(2.1)) + 8, 1.2 * Math.sqrt(up), 'pds-gemp', '#5a2a9c', 'pds-hpink')
  out += toadstool(sx(16.2), sy(near(16.2)) + 6, 0.95 * Math.sqrt(up), '#3fb0c8', 'pds-hblue') + toadstool(sx(17.3), sy(near(17.3)) + 8, 0.6 * Math.sqrt(up), '#3fb0c8', 'pds-hblue') + toadstool(sx(4.8), sy(near(4.8)) + 6, 0.8 * Math.sqrt(up), '#b45ad0', 'pds-hpink')
  out += `<path d="${skyline(near)}" fill="url(#pds-hmid)" stroke="#5a54a8" stroke-width="1.6" stroke-opacity="0.6"/>`
  // The roof overhead, nearest and darkest, crystals grown down out of it.
  out += `<path d="${vault(6400, roof - 1.1 * up, 3.2 * up, 11, 2.6 * up)}" fill="url(#pds-hnear)" stroke="#3a3478" stroke-width="1.6" stroke-opacity="0.6"/>`
  const lip = floor(6510, 0.55)
  out += `<path d="${skyline(lip)}" fill="url(#pds-hnear)" stroke="#3f3a80" stroke-width="1.6" stroke-opacity="0.6"/>`

  return (
    out +
    ground('pds-hsoil', '#5a50a0', `<rect y="${n(top)}" width="${VIEW_W}" height="9" fill="url(#pds-glowmoss)"/><rect y="${n(top + 8)}" width="${VIEW_W}" height="3" fill="#0f1a30" opacity="0.85"/>`) +
    blades('#3fc0a4', '#12383c', 7, 13) +
    flowers(['#8affea', '#ff9af0', '#9ac8ff'], 3.4, 7)
  )
}

function hollowLife(): string {
  const up = loom()
  // Glowworms on their threads under the roof.
  let threads = ''
  const by: Pt[][] = [[], [], []]
  for (let i = 0; i < Math.round(30 * across()); i++) {
    const x = Math.round(hash(i + 6600) * VIEW_W)
    const e = Math.abs((x / VIEW_W) * 2 - 1)
    const y = Math.round(sy(view.y1 - 1.5 * up - 3 * up * e ** 3))
    const len = Math.round(20 + hash(i + 6610) * 90 * up)
    threads += `M${x} ${y}v${len}`
    by[i % 3]!.push([x, y + len])
  }
  let out = `<path d="${threads}" stroke="#8ad8ff" stroke-width="0.8" opacity="0.3"/>`
  by.forEach((pts, i) => {
    const period = tenths(3.1 + i * 1.3)
    out += `<g><animate attributeName="opacity" values="1;0.25;1" dur="${period}s" begin="${loop(period, i)}" repeatCount="indefinite"/><path d="${dots(pts)}" stroke="#4ab8ff" stroke-width="9" stroke-linecap="round" opacity="0.28"/><path d="${dots(pts)}" stroke="#c8f6ff" stroke-width="3.4" stroke-linecap="round"/></g>`
  })
  // The crystals' light coming and going; a drop falling into the water, and its ring.
  for (const [x, y, paint, period] of [[12.6, 2.4, 'pds-hblue', 5.3], [23.4, 2.4, 'pds-hpink', 6.7], [2.1, 2.4, 'pds-hpink', 7.9]] as const)
    out += `<circle cx="${px(sx(x))}" cy="${px(sy(y * up))}" r="${px(120 * Math.sqrt(up))}" fill="url(#${paint})"><animate attributeName="opacity" values="0.15;0.8;0.15" dur="${period}s" begin="${loop(period)}" repeatCount="indefinite"/></circle>`
  const dx = px(VIEW_W * 0.53)
  const water = px(sy(2.1 * up) + 5)
  const time = `dur="4.7s" begin="${loop(4.7)}" repeatCount="indefinite"`
  out +=
    `<circle cx="${dx}" r="2.4" fill="#d8f8ff" opacity="0"><animate attributeName="cy" values="${px(sy(view.y1 - 3 * up))};${water};${water}" keyTimes="0;0.2;1" calcMode="spline" keySplines="0.5 0 1 1;0 0 1 1" ${time}/><animate attributeName="opacity" values="0.9;0.9;0;0" keyTimes="0;0.2;0.21;1" ${time}/></circle>` +
    `<ellipse cx="${dx}" cy="${water}" fill="none" stroke="#d8f8ff" stroke-width="1.6" opacity="0"><animate attributeName="rx" values="2;2;52;52" keyTimes="0;0.2;0.55;1" ${time}/><animate attributeName="ry" values="0.5;0.5;9;9" keyTimes="0;0.2;0.55;1" ${time}/><animate attributeName="opacity" values="0;0.8;0;0" keyTimes="0;0.21;0.55;1" ${time}/></ellipse>`

  return out + motes(6700, 10, 0.6, 7, 'pds-hblue', 5, 0, 9)
}

// ---------------------------------------------------------------------------

const SCENES: Record<Place, () => string> = { meadow, foundry, peaks, garden, stormhold, hollow }
const LIFE: Record<Place, () => string> = { meadow: meadowLife, foundry: foundryLife, peaks: peaksLife, garden: gardenLife, stormhold: stormholdLife, hollow: hollowLife }

/** The scenes drawn already, by place and view: there is one view at a time, near enough. */
const kept = new Map<string, string>()

/** What never moves in a place, in the view being drawn: its sky, what stands under it, the ground, and the launcher's post on it. */
export function placeScene(place: Place): string {
  const key = `${place} ${view.x0} ${view.x1} ${view.y1} ${view.k}`
  let drawn = kept.get(key)
  if (!drawn) {
    drawn = SCENES[place]() + launcher() + vignette()
    if (kept.size >= 6) kept.clear()
    kept.set(key, drawn)
  }

  return drawn
}

/** What moves in it, at the clock's point. */
export function placeLife(place: Place): string {
  return LIFE[place]()
}
