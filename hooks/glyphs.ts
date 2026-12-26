// The game's small signs: one for each move a click can make, for what is
// worth knowing about a thing, and for what the gates in the levels want, so
// that a loud thing wears the sign of the door that opens to noise. Each is
// drawn round its middle on a square of 24, in one color, in lines and solids.
//
// Pure, like engine.ts: data and the words that go with it.

import type { Ability } from '../types'

/** A sign: what of it is drawn in lines, and what is filled. */
type Glyph = readonly [line: string, solid?: string]

/** A dot, as part of a solid. */
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
/** A ring, as part of a line. */
const ring = dot
/** The same mark turned `k` times round the middle: what is drawn at angle 0, points as pairs. */
function round(k: number, mark: [number, number][], from = 0): string {
  let d = ''
  for (let i = 0; i < k; i++) {
    const a = from + (i / k) * Math.PI * 2
    d += mark.map(([x, y], j) => `${j ? 'L' : 'M'}${Math.round((x * Math.cos(a) - y * Math.sin(a)) * 10) / 10} ${Math.round((x * Math.sin(a) + y * Math.cos(a)) * 10) / 10}`).join('')
  }

  return d
}

const BOLT = 'M2 -10.5L-7 1.6H-1L-2.6 10.5L7 -2.4H1Z'
const WEIGHT: Glyph = ['M-3.4 -4.4a3.7 3.7 0 1 1 6.8 0', 'M-8.6 9L-5.8 -3.6H5.8L8.6 9Z']
const MAGNET = 'M-8 -9V1A8 8 0 0 0 8 1V-9H3V1A3 3 0 0 1 -3 1V-9ZM-8 -4.6H-3M3 -4.6H8'
const GUST = 'M-10.5 -4H3.4A3.3 3.3 0 1 0 0.4 -8.4M-10.5 1H7A3.4 3.4 0 1 1 3.8 5.6M-7.6 6H-1.4A2.6 2.6 0 1 1 -3.8 9.6'
const FLAME = 'M0.6 -10.5C2 -6 8 -3 7.4 3.4C7 8 3.6 10.4 0 10.4C-4 10.4 -7.6 7.6 -7.4 3C-7.2 -0.4 -4.4 -2 -4 -5C-2.4 -4 -1.6 -2.6 -1.6 -1C0.6 -3.4 1.4 -7 0.6 -10.5Z'
const DROP = 'M0 -10.4C3.4 -5 7.4 -1 7.4 3.2A7.4 7.4 0 0 1 -7.4 3.2C-7.4 -1 -3.4 -5 0 -10.4Z'
const BURST = 'M0 -10.8L2.7 -4.6L8.8 -7.4L6 -1.3L10.8 2L4.8 3.6L5 9.8L0 5.9L-5 9.8L-4.8 3.6L-10.8 2L-6 -1.3L-8.8 -7.4L-2.7 -4.6Z'
const ROLL = `M-6.4 5.4A8 8 0 1 1 6 4.4M6.8 -1V4.8H1M-10.5 10.4H10.5`

/** What each move does, for the one about to click: a few plain words, whatever the Forge has named it. */
export const MOVE_WORDS: Record<Ability, string> = {
  none: '',
  rocket: 'bursts ahead, dead straight',
  dive: 'stops dead, then slams down',
  boomerang: 'sweeps out, then back',
  leap: 'springs up high and over',
  seek: 'locks on to the nearest bug',
  teleport: 'vanishes, and drops on a bug',
  glide: 'flattens out and sails on',
  bounce: 'ricochets off everything',
  ram: 'turns heavy and charges on',
  heavy: 'drops like a ton',
  phase: 'passes through what stands',
  drill: 'bores through anything',
  roll: 'races along the ground',
  spin: 'grinds away what it touches',
  grow: 'swells to twice its size',
  shrink: 'small, dense and faster',
  aura: 'gives it off to all it nears',
  split: 'breaks into smaller ones',
  swarm: 'small ones that hunt the bugs',
  clone: 'more of it, just as big',
  rain: 'more of it, out of the sky',
  shatter: 'bursts into sharp shards',
  explode: 'blows up',
  vortex: 'drags all near into its eye',
  implode: 'pulls all in, flings it out',
  gust: 'blows away all ahead of it',
  shockwave: 'batters all round it',
  nova: 'lets it all out at once',
  quake: 'shakes the ground under them',
  lift: 'floats all near, then drops it',
  tornado: 'a twister along the ground',
  wave: 'rolls over them as a wave',
  magnet: 'yanks iron toward it',
  lightning: 'bolts from the sky on bugs',
  chain: 'a bolt leaping bug to bug',
  shoot: 'fires what it has in it',
}

/** The sign of each move. */
export const MOVE_GLYPHS: Record<Exclude<Ability, 'none'>, Glyph> = {
  rocket: ['M7.6 -7.6C2.6 -7.6 -2 -4 -4.6 0.6L-0.6 4.6C4 2 7.6 -2.6 7.6 -7.6ZM-4.4 0.4L-9 0.8L-5.4 -4.2L-1.8 -3.8M0.4 4.4L-0.8 9L4.2 5.4L3.8 1.8', `${dot(3, -3, 1.7)}M-5.8 3L-9.6 9.6L-3 5.8Z`],
  dive: ['M0 -10V4M-6.4 -2L0 4.6L6.4 -2M-10 10H10'],
  boomerang: ['M-9.4 -6.4H3A6.2 6.2 0 0 1 3 6H-8M-3.6 1.4L-8.4 6L-3.6 10.6'],
  leap: ['M-9.6 6.4C-7.4 -4.6 -2 -8 6.4 -6.6M1.4 -10.6L7.2 -6.4L2.6 -1M-10.4 10.4H10.4'],
  seek: [`${ring(0, 0, 6.6)}M0 -10.8V-4M0 10.8V4M-10.8 0H-4M10.8 0H4`, dot(0, 0, 1.7)],
  teleport: ['M-7 -9.4A3 9.4 0 1 0 -6.9 -9.4M7 -9.4A3 9.4 0 1 1 6.9 -9.4', `${dot(-2.2, 0, 1.2)}${dot(0.8, 0, 1.2)}`],
  glide: ['M-10.4 -0.4L10.4 -8.6L3.4 9L-1 2.6ZM-1 2.6L10.4 -8.6M-1 2.6V8.4L1.4 5.8'],
  bounce: ['M-10.4 -6L-5.6 8L-1 -4L3.4 8L6.6 -1.4M-10.4 10.6H10.4', dot(7.6, -6.4, 2.9)],
  ram: ['M-10 -3.6H-0.6V-8L6.6 0L-0.6 8V3.6H-10ZM10.2 -9.6V9.6'],
  heavy: WEIGHT,
  phase: ['M-7.4 9.6V-2.4A7.4 7.4 0 0 1 7.4 -2.4V9.6L4.9 6.8L2.5 9.6L0 6.8L-2.5 9.6L-4.9 6.8Z', `${dot(-2.8, -2, 1.5)}${dot(2.8, -2, 1.5)}`],
  drill: ['M-10.2 -5H-4V5H-10.2ZM-4 -5.4L10.6 0L-4 5.4ZM-0.4 -4V4M3.4 -2.6V2.6'],
  roll: [ROLL],
  spin: ['M-8.6 -1.6A8.8 8.8 0 0 1 7.4 -4.6M8.2 -10V-4.2H2.4M8.6 1.6A8.8 8.8 0 0 1 -7.4 4.6M-8.2 10V4.2H-2.4'],
  grow: [`${round(4, [[4.6, 4.6], [9.6, 9.6]])}M9.8 5V9.8H5M-5 9.8H-9.8V5M-9.8 -5V-9.8H-5M5 -9.8H9.8V-5`, 'M-2.4 -2.4H2.4V2.4H-2.4Z'],
  shrink: [`${round(4, [[4.2, 4.2], [10, 10]])}M8.6 3.8H3.8V8.6M-3.8 8.6V3.8H-8.6M-8.6 -3.8H-3.8V-8.6M3.8 -8.6V-3.8H8.6`],
  aura: [`${round(8, [[6.2, -1.4], [6.4, 0], [6.2, 1.4]])}${round(12, [[10, -1.5], [10.2, 0], [10, 1.5]])}`, dot(0, 0, 3.2)],
  split: ['M-10.4 0H-3.6L5.4 -7M-3.6 0H6.6M-3.6 0L5.4 7', `${dot(7.4, -7.8, 2.5)}${dot(8.4, 0, 2.5)}${dot(7.4, 7.8, 2.5)}`],
  swarm: ['M-10.6 0H-6.6M-9.6 -5.6L-6 -4M-9.6 5.6L-6 4', [[-2.6, 0], [-1.6, -5], [-1.6, 5], [3.4, -2.8], [3.6, 3], [3.4, -8.2], [3.4, 8.4], [8.6, -5.6], [9, 0], [8.6, 5.8]].map(([x, y]) => dot(x!, y!, 1.7)).join('')],
  clone: ['M-9.6 -4.4H3.6V9.4H-9.6ZM-4.4 -4.6V-9.4H9.4V4.4H3.8'],
  rain: ['M-7 -10.4V-1.6M-10 -4.4L-7 -1.4L-4 -4.4M7 -10.4V-1.6M4 -4.4L7 -1.4L10 -4.4M0 -6V4M-3 1.2L0 4.2L3 1.2M-10.4 10.2H10.4'],
  shatter: ['', 'M-2.4 -2.8L-9.6 -9.4L-5.4 -0.8ZM0.6 -4L3.4 -11L5.6 -3ZM4 0L11 1.6L3.8 4.4ZM1.6 4.2L4 11L-2.4 5.4ZM-4.2 2.4L-10.8 6.6L-4 6.4Z'],
  explode: [BURST, dot(0, 0, 2.4)],
  vortex: ['M-1.6 0.6A2.4 2.4 0 1 1 1.6 2.6A5.4 5.4 0 1 1 5 -3.4A8.8 8.8 0 0 1 -2.4 9.8A10.6 10.6 0 0 1 -9.6 -4.8'],
  implode: ['M-10.8 0H-4.6M-7 -2.8L-4.2 0L-7 2.8M10.8 0H4.6M7 -2.8L4.2 0L7 2.8M0 -10.8V-4.6M-2.8 -7L0 -4.2L2.8 -7M0 10.8V4.6M-2.8 7L0 4.2L2.8 7', dot(0, 0, 1.9)],
  gust: [GUST],
  shockwave: ['M-4.2 -5A6.6 6.6 0 0 0 -4.2 5M4.2 -5A6.6 6.6 0 0 1 4.2 5M-7.6 -8.4A11.4 11.4 0 0 0 -7.6 8.4M7.6 -8.4A11.4 11.4 0 0 1 7.6 8.4', dot(0, 0, 2.6)],
  nova: [round(8, [[6.4, 0], [10.6, 0]]), dot(0, 0, 3.6)],
  quake: ['M-10.8 0.6H-6.4L-4 -5.6L-0.4 8L3.4 -9L6 0.6H10.8'],
  lift: ['M-5.6 -10H5.6V-2H-5.6ZM-6 10V3.4M-8.6 5.8L-6 3.2L-3.4 5.8M6 10V3.4M3.4 5.8L6 3.2L8.6 5.8'],
  tornado: ['M-9.6 -9H9.6M-7.6 -4.6H7M-4.6 -0.2H5.6M-2 4.2H4.4M0.4 8.8H2.6'],
  wave: ['M-10.6 8.6C-10.6 -2.8 -4 -9.8 5.4 -7.6C1.6 -6.6 0.4 -2.8 2.6 0.2C4.6 2.8 8 3 10.6 1.6M-10.6 8.6H10.6'],
  magnet: [MAGNET],
  lightning: ['', BOLT],
  chain: ['M-7.4 6L-2.6 -3L1.8 3.4L7.4 -6', `${dot(-8.6, 7.6, 2.4)}${dot(8.6, -7.6, 2.4)}`],
  shoot: ['M-10.4 -5.6H-6.4M-10.4 0H-5M-10.4 5.6H-6.4', 'M-3.8 -8H1.6Q5 -7.4 6 -5.6Q5 -3.8 1.6 -3.2H-3.8ZM-1.8 -2.4H5Q9.4 -1.8 10.6 0Q9.4 1.8 5 2.4H-1.8ZM-3.8 3.2H1.6Q5 3.8 6 5.6Q5 7.4 1.6 8H-3.8Z'],
}

/** What else is worth a sign: what a thing is and does, and what the elements are. */
export const GLYPHS = {
  heavy: WEIGHT,
  light: ['M-8.6 9.6L1 -1M-6 3.4C-8.4 -4 0 -10.4 9.4 -10C9.8 -0.6 3.4 7.8 -4 5.4M-1 0.8V-4M1.6 -1.6L6 -1.8'],
  loud: ['M4.8 -4Q7 0 4.8 4M8 -7Q11.6 0 8 7', 'M-9.6 -3.2H-5L1.4 -8.4V8.4L-5 3.2H-9.6Z'],
  bright: [round(8, [[7.4, 0], [10.6, 0]]), dot(0, 0, 4.4)],
  wind: [GUST],
  loved: ['', 'M0 9.6C-12 1.6 -10.4 -8 -4.8 -8.2C-2.2 -8.2 -0.6 -6.6 0 -4.8C0.6 -6.6 2.2 -8.2 4.8 -8.2C10.4 -8 12 1.6 0 9.6Z'],
  feared: [`${ring(0, 0, 9.4)}M-4.6 5.4Q-2.4 2.6 0 4.4Q2.4 6 4.6 3.4`, `${dot(-3.6, -2.2, 2)}${dot(3.6, -2.2, 2)}`],
  prowl: ['', `${dot(-7.8, -1.6, 2.3)}${dot(-3, -6.6, 2.5)}${dot(3, -6.6, 2.5)}${dot(7.8, -1.6, 2.3)}M0 -2.4C4 -2.4 6.6 3.4 5.8 6.4C5 9.4 2 8 0 8C-2 8 -5 9.4 -5.8 6.4C-6.6 3.4 -4 -2.4 0 -2.4Z`],
  hop: ['M-10.4 8C-8 -8 -4 -8 -2 8M-2 8C0 -2 3 -2 4.6 8M4.6 8C5.8 2.6 7.6 2.6 8.8 8'],
  burrow: ['M-10.6 -3.4H-7V1.4A7 7 0 0 0 7 1.4V-8M3 -4.6L7 -8.8L11 -4.6'],
  climb: ['M8 10.4V-10.4M-1.6 9V-6.4M-6 -2L-1.6 -6.8L2.8 -2'],
  roll: [ROLL],
  flap: ['M-10.6 -3.6C-7 -9 -2 -7.4 0 -1C2 -7.4 7 -9 10.6 -3.6M-6.6 6.6C-4.4 3 -1.4 4 0 8C1.4 4 4.4 3 6.6 6.6'],
  splash: ['M-10.4 9H10.4M-8.6 3.4L-6 5.6M8.6 3.4L6 5.6', 'M0 -8.6C2.4 -4.8 5 -2 5 0.8A5 5 0 0 1 -5 0.8C-5 -2 -2.4 -4.8 0 -8.6Z'],
  hot: ['', FLAME],
  cold: [`${round(6, [[0, 0], [10.4, 0]])}${round(6, [[9, -3.2], [6, 0], [9, 3.2]])}`],
  explosive: ['M3.4 -4.6Q4.4 -9.4 8.6 -8.6M9.8 -11L10 -10.8', dot(-1.8, 2.4, 7.4)],
  flammable: [FLAME],
  melts: ['M-9 -8.6H9V-1Q9 4 6.4 4Q4 4 4 0.6Q3 -1.4 1.6 0.6V6.4Q1.6 10 -1.2 10Q-4 10 -4 6.4V1.6Q-5 -0.4 -6.2 1.4Q-9 2 -9 -2Z'],
  wet: ['', DROP],
  live: ['', BOLT],
  conductive: ['M-4 -10V-4.6M4 -10V-4.6M0 6.2V10.6', 'M-7.6 -4.6H7.6V-0.6A7.6 7.6 0 0 1 -7.6 -0.6Z'],
  corrosive: ['M-3.6 -10H3.6M-2.4 -10V-3.6L-8.8 7Q-9.6 10 -6.8 10H6.8Q9.6 10 8.8 7L2.4 -3.6V-10', 'M-5 3.2H5L7.4 7.8Q7 8.8 6 8.8H-6Q-7 8.8 -7.4 7.8Z'],
  hard: ['M-5.6 -8H5.6L10 -2.4L0 9.6L-10 -2.4ZM-10 -2.4H10M-3.6 -2.4L0 9M3.6 -2.4L0 9M-3.6 -2.4L0 -8L3.6 -2.4'],
  soft: ['M-8 -6.6Q0 -4.4 8 -6.6Q11.4 -6.4 9.4 -3Q8 0 9.4 3Q11.4 6.4 8 6.6Q0 4.4 -8 6.6Q-11.4 6.4 -9.4 3Q-8 0 -9.4 -3Q-11.4 -6.4 -8 -6.6Z'],
  sharp: ['M-10 10L-5.6 5.6M-8.8 2.4L-2.4 8.8', 'M-5.4 2.6L6.4 -9.2L10.2 -10.2L9.2 -6.4L-2.6 5.4Z'],
  floaty: ['M0 4.6C-5.4 1.6 -7 -2 -6.6 -4.8A6.7 6.7 0 0 1 6.6 -4.8C7 -2 5.4 1.6 0 4.6ZM0 4.6C-2.4 7 2.4 8 0 11M-3.4 -5.4Q-3 -8 -0.6 -8.4'],
  fragile: ['M-6.6 -10H6.6Q6.6 0.6 0 1.6Q-6.6 0.6 -6.6 -10ZM0 1.6V9.6M-5 10H5M1.4 -10L-1.4 -6.4L1.6 -4L-0.4 -1'],
  sticky: ['M-10 -9H10M-7 -9C-6.4 -2 -4.4 -2 -4 4M7 -9C6.4 -2 4.4 -2 4 4M-10.4 8.8Q-4 8.8 -4 4M10.4 8.8Q4 8.8 4 4M-1 -9Q0 -4 1 -9'],
  magnetic: [MAGNET],
  piercing: ['M-10 10L8.6 -8.6M1.6 -9.6H9.6V-1.6M-6.8 1.6L-1.6 6.8'],
  bouncy: ['M-6.4 -10H6.4M-6 -7L6 -3.6L-6 -0.2L6 3.2L-6 6.6M-6.4 10H6.4'],
} satisfies Record<string, Glyph>

export type GlyphName = keyof typeof GLYPHS

/** A sign as markup in one color, `size` across, its middle at x, y. */
export function glyph(g: Glyph, x: number, y: number, size: number, color: string, weight = 2): string {
  const k = Math.round((size / 24) * 1000) / 1000
  const [line, solid] = g

  return `<g transform="translate(${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}) scale(${k})">${line ? `<path d="${line}" fill="none" stroke="${color}" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round"/>` : ''}${solid ? `<path d="${solid}" fill="${color}"/>` : ''}</g>`
}
