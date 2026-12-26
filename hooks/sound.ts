// What the game sounds like. There are no recordings: every sound is worked
// out here, from what makes it. A struck thing rings by its size, how hard it
// is, and how much metal or glass there is to it; a broken one is that, and
// its pieces; a flung one calls out in the voice the Forge gave it. What is
// heard over a flight is mixed ahead of time into one clip, as its picture is
// one animation: each sound comes as it is seen, and Claude Code plays no more
// than four clips at once.
//
// Pure: it makes clips, and plays nothing.

import type { Place, Sounded, Voice } from '../types'
import type { Recording } from './vector'

/** Samples a second: enough for all that a small speaker gives back. */
export const RATE = 24000

/** Everything there is to hear. */
export type SoundName =
  | Exclude<Voice, 'none'>
  // What happens.
  | 'fling' | 'hit' | 'break' | 'pop' | 'boom' | 'shot' | 'chirp' | 'clank' | 'squelch' | 'slice' | 'snap' | 'door' | 'ding' | 'win' | 'lose'
  // What the elements do.
  | 'fwoosh' | 'freeze' | 'splash' | 'fizz' | 'zap' | 'thunder' | 'turn'
  // What the powers do.
  | 'whoosh' | 'rocket' | 'whirl' | 'boing' | 'warp' | 'grow' | 'shrink' | 'split' | 'suck' | 'gust' | 'wave' | 'quake' | 'lift' | 'drill'
  // At the Forge, and the sling.
  | 'strike' | 'pluck' | 'named' | 'ready' | 'creak'

/** What sounds: how big it is in meters, how hard, how much metal is in it, and how like glass it is, each 0 to 1. */
export type Stuff = { size: number; hard: number; iron: number; glass: number }

const PLAIN: Stuff = { size: 1, hard: 0.5, iron: 0, glass: 0 }

// ---------------------------------------------------------------------------
// Making sound: tones, hiss, and what they are heard through

type Buf = Float32Array
/** A number, or one that changes over a sound, from 0 at its start to 1 at its end. */
type Curve = number | ((u: number) => number)
type Filter = { kind: 'low' | 'high' | 'band'; hz: Curve; q?: number; mix?: number }

const on = (c: Curve, u: number) => (typeof c === 'number' ? c : c(u))
/** Dying away from the first, to 1/e of it `k` times over. */
const dies = (k: number, a = 1) => (u: number) => a * Math.exp(-k * u)
/** Rising over the first `rise` of it, then dying away. */
const swells = (rise: number, k: number, a = 1) => (u: number) => a * (u < rise ? u / rise : Math.exp(-k * (u - rise)))
/** Rising and falling. */
const arch = (a = 1, p = 1) => (u: number) => a * Math.pow(Math.max(0, Math.sin(Math.PI * u)), p)
/** Up at once, held, and let go over the last `end` of it. */
const held = (end: number, a = 1) => (u: number) => a * Math.min(1, u / 0.04, (1 - u) / end)
/** Sliding from one pitch to another. */
const slide = (from: number, to: number) => (u: number) => from * Math.pow(to / from, u)

/** One turn of a wave, as long as this, to read tones from. */
const TURN = 2048
/** Changes are worked out once in so many samples: every two thousandths of a second. */
const BLOCK = 64

/** A wave of so many overtones, each as loud as `loud` says. */
function waveOf(n: number, loud: (k: number) => number): Buf {
  const w = new Float32Array(TURN)
  for (let k = 1; k <= n; k++) {
    const a = loud(k)
    if (a) for (let i = 0; i < TURN; i++) w[i] = w[i]! + a * Math.sin((2 * Math.PI * k * i) / TURN)
  }

  return level(w, 1)
}

/** `o` made as loud as `top` at its loudest. */
function level(o: Buf, top: number): Buf {
  let most = 0
  for (let i = 0; i < o.length; i++) {
    const v = Math.abs(o[i]!)
    if (v > most) most = v
  }
  if (most > 0) for (let i = 0; i < o.length; i++) o[i] = (o[i]! * top) / most

  return o
}

/** The waves tones are made of: bare, mellow, reedy, and like a horn. Made when first asked for. */
let waves: { sine: Buf; soft: Buf; reed: Buf; horn: Buf; hiss: Buf } | undefined
function wave() {
  if (waves) return waves
  const hiss = new Float32Array(1 << 16)
  let s = 20261222
  for (let i = 0; i < hiss.length; i++) {
    s = (s * 48271) % 2147483647
    hiss[i] = (s / 2147483647) * 2 - 1
  }

  return (waves = {
    sine: waveOf(1, () => 1),
    soft: waveOf(5, k => (k % 2 ? 1 / (k * k) : 0)),
    reed: waveOf(14, k => 1 / k),
    horn: waveOf(9, k => [0, 1, 0.8, 0.75, 0.5, 0.35, 0.2, 0.15, 0.08, 0.05][k]!),
    hiss,
  })
}

/** Dice of its own for each sound, the same every time it is made. */
type Dice = () => number
function diceOf(seed: number): Dice {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1

  return () => (s = (s * 48271) % 2147483647) / 2147483647
}

/** A filter's workings at a pitch: how much of what went in and came out makes what comes out next. */
function tuned(f: Filter, u: number): [number, number, number, number, number] {
  const w = (2 * Math.PI * Math.min(RATE * 0.45, Math.max(20, on(f.hz, u)))) / RATE
  const c = Math.cos(w)
  const a = Math.sin(w) / (2 * (f.q ?? 0.7))
  const k = 1 / (1 + a)
  if (f.kind === 'band') return [a * k, 0, -a * k, -2 * c * k, (1 - a) * k]
  const b = f.kind === 'low' ? 1 - c : 1 + c

  return [(b / 2) * k, (f.kind === 'low' ? b : -b) * k, (b / 2) * k, -2 * c * k, (1 - a) * k]
}

const work = new Float32Array(BLOCK)

/**
 * Adds a sound to `o`, from `at` seconds, `long` seconds long: a wave turning
 * `hz` times a second, or hiss; as loud as `loud` says, and let go of at the
 * end, so nothing stops with a click; and, given filters, what comes through
 * each of them.
 */
function sing(o: Buf, r: Dice, at: number, long: number, of: Buf, hz: Curve, loud: Curve, through: Filter[] = []): void {
  const from = Math.max(0, Math.round(at * RATE))
  const n = Math.min(o.length - from, Math.round(long * RATE))
  const isHiss = of === wave().hiss
  const mask = of.length - 1
  let ph = isHiss ? Math.floor(r() * of.length) : 0
  const was = through.map(() => [0, 0] as [number, number])
  let g = on(loud, 0)
  for (let b = 0; b < n; b += BLOCK) {
    const m = Math.min(BLOCK, n - b)
    const step = isHiss ? 1 : (on(hz, b / n) * TURN) / RATE
    for (let i = 0; i < m; i++) {
      work[i] = of[ph & mask]!
      ph += step
    }
    const u = (b + m) / n
    const next = on(loud, u) * Math.min(1, (1 - u) * 10)
    const dg = (next - g) / m
    const base = from + b
    if (through.length === 0) for (let i = 0; i < m; i++) o[base + i] = o[base + i]! + work[i]! * (g + dg * i)
    for (let k = 0; k < through.length; k++) {
      const f = through[k]!
      const [b0, b1, b2, a1, a2] = tuned(f, b / n)
      const mix = f.mix ?? 1
      let [z1, z2] = was[k]!
      for (let i = 0; i < m; i++) {
        const x = work[i]!
        const y = b0 * x + z1
        z1 = b1 * x - a1 * y + z2
        z2 = b2 * x - a2 * y
        o[base + i] = o[base + i]! + y * mix * (g + dg * i)
      }
      was[k] = [z1, z2]
    }
    g = next
  }
}

/** Adds a ringing note: `hz`, `loud`, and a thousandth of that `long` seconds on. */
function note(o: Buf, at: number, hz: number, loud: number, long: number): void {
  if (hz > RATE * 0.42) return
  const from = Math.max(0, Math.round(at * RATE))
  const n = Math.min(o.length - from, Math.round(long * RATE))
  const r = Math.pow(0.001, 1 / (long * RATE))
  const w = (2 * Math.PI * hz) / RATE
  const c = 2 * r * Math.cos(w)
  const d = r * r
  let y1 = (-loud * Math.sin(w)) / r
  let y2 = (-loud * Math.sin(2 * w)) / d
  for (let i = 0; i < n; i++) {
    const y = c * y1 - d * y2
    y2 = y1
    y1 = y
    o[from + i] = o[from + i]! + y
  }
}

/** Overdriven: what is loud in it is held down, so all of it is louder. */
function drive(o: Buf, k: number): void {
  for (let i = 0; i < o.length; i++) {
    const x = o[i]! * k
    o[i] = x / (1 + Math.abs(x))
  }
}

// ---------------------------------------------------------------------------
// Struck and broken: by what a thing is, and nothing else

/** How a thing's overtones lie: a bar's, which metal and glass ring with; a slab's, which the rest knock with. */
const BAR = [1, 2.756, 5.404, 8.933]
const SLAB = [1, 1.73, 2.41, 3.62]

/** The pitch it rings at: the bigger the lower, the harder the higher, glass highest of all. */
export function pitchOf(s: Stuff): number {
  return Math.min(4200, Math.max(70, (170 + 480 * s.hard * s.hard + 240 * s.iron * s.hard + 1000 * s.glass) / Math.pow(Math.max(0.1, s.size), 0.55)))
}

/** Seconds it rings on: metal long, glass some, the rest hardly. */
export function ringOf(s: Stuff): number {
  return 0.13 + 0.07 * s.hard + 0.8 * s.iron * s.hard * s.hard + 0.35 * s.glass
}

/** A blow on it: the knock, the body under it, and its ring. */
function struck(o: Buf, r: Dice, at: number, s: Stuff, a: number, few = false): void {
  const bright = Math.max(s.iron * s.hard, s.glass)
  const f = pitchOf(s) * (0.96 + 0.08 * r())
  const ring = ringOf(s)
  if (!few) {
    sing(o, r, at, 0.014 + 0.05 * (1 - s.hard), wave().hiss, 0, dies(5, a * (1 - 0.5 * bright)), [{ kind: 'low', hz: 320 + 5200 * s.hard * s.hard + 3000 * s.glass }])
    const low = Math.min(170, Math.max(46, 82 / Math.sqrt(s.size)))
    sing(o, r, at, 0.07 + 0.06 * Math.min(2, s.size), wave().sine, slide(low * 2.2, low), dies(4.5, a * 0.6 * Math.min(1, 0.3 + s.size * 0.5) * (1 - 0.6 * bright)))
  }
  const ratios = bright > 0.3 ? BAR : SLAB
  for (let k = 0; k < (few ? 2 : 4); k++) {
    const loud = a * (few ? 0.8 : 0.7) * 0.7 ** k
    const long = ring / (1 + k * (bright > 0.3 ? 0.4 : 0.9))
    note(o, at, f * ratios[k]!, loud, long)
    // Metal is never quite even: two of each, a hair apart, beat against each other.
    if (s.iron > 0.3 && !few) note(o, at, f * ratios[k]! * 1.0045, loud * 0.6, long)
  }
}

/** Seconds its breaking lasts. */
const fallOf = (s: Stuff) => 0.14 + 0.3 * Math.min(1.5, s.size) + 0.15 * s.glass

/** It breaking: the blow, the crack, its pieces coming down, and the rubble of what is heavy and dull. */
function broken(o: Buf, r: Dice, s: Stuff): void {
  struck(o, r, 0, s, 1)
  sing(o, r, 0, 0.045, wave().hiss, 0, dies(4, 1.1), [{ kind: 'band', hz: 900 + 3200 * s.hard + 1500 * s.glass, q: 0.8 }])
  const n = Math.round(6 + 7 * Math.min(1, s.size) + 8 * s.glass)
  const over = fallOf(s)
  for (let i = 0; i < n; i++) {
    const u = Math.pow(r(), 1.5)
    const piece = { ...s, size: Math.max(0.08, s.size * (0.12 + 0.24 * r())) }
    const a = (0.25 + 0.45 * r()) * (1 - 0.75 * u)
    struck(o, r, 0.015 + u * over, piece, a, true)
    // What does not ring clatters.
    if (s.glass < 0.5) sing(o, r, 0.015 + u * over, 0.02, wave().hiss, 0, dies(5, a), [{ kind: 'band', hz: 700 + 2600 * s.hard + 900 * r(), q: 1.4 }])
  }
  if (s.hard > 0.6 && s.glass < 0.5 && s.iron < 0.5) sing(o, r, 0.02, over + 0.15, wave().hiss, 0, swells(0.1, 4.5, 0.8), [{ kind: 'low', hz: slide(900, 160) }])
}

// ---------------------------------------------------------------------------
// The sounds

/** A sound: how long it is, and its making. */
type Sound = { long: number | ((s: Stuff) => number); make: (o: Buf, r: Dice, s: Stuff) => void }

const semitones = (n: number) => Math.pow(2, n / 12)
/** The notes shapes go up on the easel to: five to an octave, so any two sound well together. */
const SCALE = [0, 2, 4, 7, 9]
export const scaleStep = (k: number) => 392 * semitones(SCALE[k % 5]! + 12 * Math.floor(k / 5))

/** A plucked tine. */
function tine(o: Buf, at: number, hz: number, a: number, long = 0.4): void {
  note(o, at, hz, a, long)
  note(o, at, hz * 2.92, a * 0.22, long * 0.35)
  note(o, at, hz * 5.4, a * 0.1, long * 0.15)
}

const SOUNDS: Record<SoundName, Sound> = {
  // The band snapping back, then the air.
  fling: {
    long: 0.46,
    make: (o, r) => {
      const { reed, hiss } = wave()
      sing(o, r, 0, 0.3, reed, slide(225, 92), u => Math.exp(-5 * u) * (0.72 + 0.28 * Math.cos(u * 58)), [{ kind: 'low', hz: slide(2200, 420) }])
      sing(o, r, 0, 0.018, hiss, 0, dies(4, 0.8), [{ kind: 'band', hz: 2600, q: 0.9 }])
      sing(o, r, 0.02, 0.42, hiss, 0, arch(0.75, 1.4), [{ kind: 'band', hz: u => 480 + 1100 * Math.sin(Math.PI * u), q: 1.3 }])
    },
  },
  hit: { long: s => 0.06 + Math.max(0.2, ringOf(s)), make: (o, r, s) => struck(o, r, 0, s, 1) },
  break: { long: s => fallOf(s) + Math.max(0.2, ringOf(s)) + 0.12, make: broken },
  // A bug, squashed: a bubble going, and what was in it.
  pop: {
    long: 0.24,
    make: (o, r, s) => {
      const { sine, reed, hiss } = wave()
      const f = 290 / Math.pow(Math.max(0.2, s.size), 0.8)
      sing(o, r, 0, 0.085, sine, u => f * (1 + 2.4 * u * u), dies(2.6))
      sing(o, r, 0, 0.012, hiss, 0, dies(3, 0.9), [{ kind: 'band', hz: 1900, q: 0.7 }])
      sing(o, r, 0.012, 0.16, hiss, 0, dies(4.2, 1.5), [{ kind: 'band', hz: slide(1500, 330), q: 2.2 }])
      sing(o, r, 0.028, 0.1, reed, slide(f * 5.2, f * 2.6), arch(0.3), [{ kind: 'band', hz: 2300, q: 2 }])
    },
  },
  // The crack, the roar, the thump in the chest, and what rolls on after.
  boom: {
    long: s => 0.75 + 0.35 * Math.min(4, s.size),
    make: (o, r, s) => {
      const { sine, hiss } = wave()
      const k = Math.min(1.8, Math.max(0.35, s.size / 2.6))
      sing(o, r, 0, 0.02, hiss, 0, dies(3, 0.9), [{ kind: 'high', hz: 1600 }])
      sing(o, r, 0, 0.3 + 0.35 * k, hiss, 0, dies(5, 1.5), [{ kind: 'low', hz: slide(3600, 130), q: 0.9 }])
      sing(o, r, 0, 0.3 + 0.3 * k, sine, slide(150 / Math.sqrt(k), 38), dies(3.6, 1.5))
      sing(o, r, 0, 0.16 + 0.1 * k, sine, slide(330 / Math.sqrt(k), 90), dies(3.4, 0.9))
      sing(o, r, 0.06, 0.6 + 0.35 * Math.min(4, s.size), hiss, 0, u => 0.55 * Math.exp(-4 * u) * (0.6 + 0.4 * Math.sin(u * 47) * Math.sin(u * 23)), [{ kind: 'low', hz: slide(420, 90) }])
      drive(o, 2.2)
    },
  },
  shot: {
    long: 0.16,
    make: (o, r, s) => {
      const { soft, hiss } = wave()
      const f = 880 / Math.pow(Math.max(0.12, s.size), 0.35)
      sing(o, r, 0, 0.09, soft, slide(f * 1.5, f * 0.35), dies(3.4))
      sing(o, r, 0, 0.05, hiss, 0, dies(4, 0.8), [{ kind: 'band', hz: 1300 / Math.max(0.4, s.size), q: 0.8 }])
    },
  },
  chirp: {
    long: 0.24,
    make: (o, r, s) => {
      const f = 1500 / Math.pow(Math.max(0.3, s.size), 0.4)
      for (const at of [0, 0.095]) sing(o, r, at, 0.075, wave().sine, slide(f, f * 1.7), arch(at ? 1 : 0.8))
    },
  },
  // A blow that does nothing to it.
  clank: {
    long: 0.62,
    make: (o, r) => {
      sing(o, r, 0, 0.02, wave().hiss, 0, dies(3, 0.9), [{ kind: 'band', hz: 1700, q: 0.8 }])
      for (const [k, a, t] of [[1, 1, 0.5], [1.506, 0.6, 0.42], [2.41, 0.6, 0.34], [3.93, 0.4, 0.2], [5.2, 0.25, 0.12]] as const) note(o, 0, 262 * k, a, t)
      note(o, 0.004, 262 * 1.006, 0.6, 0.5)
    },
  },
  squelch: {
    long: 0.34,
    make: (o, r, s) => {
      const f = 1 / Math.pow(Math.max(0.3, s.size), 0.3)
      sing(o, r, 0, 0.26, wave().hiss, 0, arch(2.4, 0.8), [{ kind: 'band', hz: u => f * (300 + 1000 * Math.sin(Math.PI * Math.sqrt(u))), q: 5 }])
      sing(o, r, 0.02, 0.16, wave().sine, slide(210 * f, 95 * f), arch(0.7))
      sing(o, r, 0.2, 0.09, wave().sine, slide(330 * f, 780 * f), arch(0.45))
    },
  },
  slice: {
    long: 0.42,
    make: (o, r) => {
      sing(o, r, 0, 0.17, wave().hiss, 0, swells(0.25, 4, 1.8), [{ kind: 'band', hz: slide(2600, 7200), q: 2.4 }])
      for (const [hz, a] of [[2950, 0.3], [4430, 0.24], [6900, 0.14]] as const) note(o, 0.05, hz, a, 0.34)
    },
  },
  snap: {
    long: 0.4,
    make: (o, r) => {
      struck(o, r, 0, { size: 0.26, hard: 0.9, iron: 0.6, glass: 0 }, 1)
      struck(o, r, 0.055, { size: 0.19, hard: 0.9, iron: 0.6, glass: 0 }, 0.7)
      sing(o, r, 0, 0.2, wave().reed, slide(340, 130), dies(5, 0.7), [{ kind: 'low', hz: 1500 }])
    },
  },
  // A bolt drawn, the slab going up, and home.
  door: {
    long: 0.95,
    make: (o, r) => {
      const slab = { size: 1.5, hard: 0.85, iron: 0.45, glass: 0 }
      struck(o, r, 0, { ...slab, size: 0.5 }, 0.8)
      sing(o, r, 0.07, 0.56, wave().hiss, 0, u => 1.5 * Math.min(1, u * 8, (1 - u) * 6) * (0.55 + 0.45 * Math.sin(u * 85)), [{ kind: 'band', hz: slide(260, 420), q: 1.6 }])
      struck(o, r, 0.62, slab, 1)
    },
  },
  ding: {
    long: 0.62,
    make: o => {
      for (const [hz, a, t] of [[1318.5, 1, 0.55], [1975.5, 0.5, 0.45], [3951, 0.16, 0.2]] as const) note(o, 0, hz, a, t)
    },
  },
  win: {
    long: 1.7,
    make: (o, r) => {
      const { horn, soft } = wave()
      const run: [number, number, number][] = [[0, 0, 0.16], [0.13, 4, 0.16], [0.26, 7, 0.16], [0.4, 12, 1.1], [0.4, 7, 1.1], [0.4, 4, 1.1]]
      for (const [at, st, long] of run) {
        const f = 392 * semitones(st)
        sing(o, r, at, long, horn, u => f * (1 + 0.004 * Math.sin(u * long * 36)), u => held(0.5, 0.42)(u), [{ kind: 'low', hz: long > 0.5 ? slide(3600, 900) : 3200 }])
        sing(o, r, at, long, soft, f * 2, held(0.7, 0.14))
      }
      for (let k = 0; k < 9; k++) tine(o, 0.46 + k * 0.055, scaleStep(8 + ((k * 3) % 7)), 0.16, 0.4)
    },
  },
  lose: {
    long: 1.15,
    make: (o, r) => {
      for (const [at, st, long] of [[0, 0, 0.24], [0.25, -1, 0.24], [0.5, -2, 0.62]] as const) {
        const f = 233 * semitones(st)
        sing(o, r, at, long, wave().horn, u => f * (long > 0.5 ? (1 - 0.1 * u * u) * (1 + 0.018 * Math.sin(u * 23)) : 1), held(0.35), [{ kind: 'low', hz: u => 500 + 900 * Math.sin(Math.PI * Math.min(1, u * 1.4)) }])
      }
    },
  },

  // Catching fire, with a crackle in it.
  fwoosh: {
    long: 0.72,
    make: (o, r) => {
      const { hiss } = wave()
      sing(o, r, 0, 0.66, hiss, 0, swells(0.16, 4.2, 2), [{ kind: 'band', hz: u => 240 + 1000 * Math.exp(-7 * (u - 0.25) * (u - 0.25)), q: 0.7 }])
      sing(o, r, 0, 0.5, hiss, 0, swells(0.2, 5, 0.8), [{ kind: 'low', hz: 210 }])
      for (let k = 0; k < 11; k++) sing(o, r, 0.08 + r() * 0.58, 0.006, hiss, 0, dies(3, 0.35 + 0.5 * r()), [{ kind: 'band', hz: 1800 + 2600 * r(), q: 1 }])
    },
  },
  freeze: {
    long: 0.62,
    make: (o, r) => {
      sing(o, r, 0, 0.3, wave().hiss, 0, swells(0.3, 4, 0.5), [{ kind: 'high', hz: 5200 }])
      for (let k = 0; k < 14; k++) note(o, 0.02 * k + 0.012 * r(), 1500 * Math.pow(1.1, k) * (0.95 + 0.1 * r()), 0.5 * (0.5 + 0.5 * r()), 0.12 + 0.2 * r())
    },
  },
  splash: {
    long: 0.56,
    make: (o, r, s) => {
      const k = Math.min(1.6, Math.max(0.6, s.size))
      sing(o, r, 0, 0.34, wave().hiss, 0, swells(0.06, 5, 2), [{ kind: 'band', hz: slide(2300 / k, 700 / k), q: 0.6 }])
      for (let i = 0; i < 8; i++) {
        const f = (360 + 700 * r()) / k
        sing(o, r, 0.05 + 0.36 * r(), 0.055, wave().sine, slide(f, f * 2.1), arch(0.5 * (0.5 + 0.5 * r())))
      }
    },
  },
  fizz: {
    long: 0.55,
    make: (o, r) => sing(o, r, 0, 0.53, wave().hiss, 0, u => Math.exp(-3 * u) * (0.55 + 0.45 * Math.sin(u * 211) * Math.sin(u * 97)), [{ kind: 'high', hz: slide(2600, 5200) }]),
  },
  zap: {
    long: 0.32,
    make: (o, r) => {
      const { reed, hiss } = wave()
      let gate = 1
      sing(o, r, 0, 0.29, reed, () => 105 + 70 * r(), u => Math.exp(-2.6 * u) * (gate = r() < 0.4 ? 1.2 - gate : gate), [{ kind: 'band', hz: 2700, q: 0.6 }, { kind: 'band', hz: 900, q: 1, mix: 0.6 }])
      for (let k = 0; k < 7; k++) sing(o, r, 0.24 * r(), 0.009, hiss, 0, dies(2, 0.7 * r() + 0.3), [{ kind: 'high', hz: 2800 }])
    },
  },
  thunder: {
    long: 1.5,
    make: (o, r) => {
      const { hiss, sine } = wave()
      for (const [at, a] of [[0, 1.6], [0.028, 1], [0.07, 1.2]] as const) sing(o, r, at, 0.05, hiss, 0, dies(4, a), [{ kind: 'high', hz: 500 }])
      let swell = 1
      sing(o, r, 0.03, 1.42, hiss, 0, u => Math.exp(-3.4 * u) * 2 * (swell += (0.4 + 0.9 * r() - swell) * 0.12), [{ kind: 'low', hz: slide(1900, 85) }])
      sing(o, r, 0.02, 0.7, sine, slide(74, 36), dies(3.4, 1))
      drive(o, 1.8)
    },
  },
  // Becoming something else.
  turn: {
    long: 0.62,
    make: (o, r) => {
      for (const [at, st] of [[0, 0], [0.065, 7], [0.13, 14]] as const) {
        const f = 370 * semitones(st)
        sing(o, r, at, 0.3, wave().soft, slide(f * 0.94, f), swells(0.05, 3.6, 0.7))
        note(o, at, f * 2.756, 0.2, 0.35)
      }
      sing(o, r, 0, 0.3, wave().hiss, 0, arch(0.35), [{ kind: 'band', hz: slide(1200, 5200), q: 1.6 }])
    },
  },

  whoosh: { long: 0.46, make: (o, r) => sing(o, r, 0, 0.44, wave().hiss, 0, arch(1, 1.6), [{ kind: 'band', hz: u => 380 + 1500 * Math.sin(Math.PI * u), q: 1.4 }, { kind: 'low', hz: 260, mix: 0.5 }]) },
  rocket: {
    long: 0.95,
    make: (o, r) => {
      const { hiss, reed } = wave()
      sing(o, r, 0, 0.92, hiss, 0, swells(0.07, 3.4, 1.4), [{ kind: 'low', hz: slide(3400, 480) }, { kind: 'band', hz: slide(900, 2600), q: 1.2, mix: 0.8 }])
      sing(o, r, 0, 0.8, reed, slide(64, 118), swells(0.1, 3.4, 0.9), [{ kind: 'low', hz: 420 }])
      drive(o, 1.5)
    },
  },
  whirl: {
    long: 0.72,
    make: (o, r) => sing(o, r, 0, 0.7, wave().hiss, 0, u => 2 * Math.min(1, u * 9) * Math.exp(-2.4 * u) * (0.45 + 0.55 * Math.sin(2 * Math.PI * (6 * u + 3.5 * u * u))), [{ kind: 'band', hz: u => 720 + 460 * Math.sin(2 * Math.PI * (6 * u + 3.5 * u * u)), q: 2.4 }]),
  },
  boing: {
    long: 0.5,
    make: (o, r, s) => {
      const f = 175 / Math.pow(Math.max(0.3, s.size), 0.35)
      sing(o, r, 0, 0.47, wave().reed, u => f * (1 + 0.9 * u) * (1 + 0.32 * (1 - u) * Math.sin(2 * Math.PI * (5.5 * u + 2.5 * u * u))), dies(3.4), [{ kind: 'low', hz: slide(2400, 700) }, { kind: 'band', hz: 820, q: 2, mix: 0.5 }])
    },
  },
  // Gone here, and there again.
  warp: {
    long: 0.52,
    make: (o, r) => {
      const { sine, hiss } = wave()
      for (const k of [1, 1.012, 1.5]) sing(o, r, 0, 0.36, sine, u => k * 260 * Math.pow(7.5, u) * (1 + 0.05 * Math.sin(u * 90)), arch(0.5))
      sing(o, r, 0, 0.36, hiss, 0, u => 0.7 * u * u, [{ kind: 'band', hz: slide(700, 5200), q: 2 }])
      tine(o, 0.35, 1568, 0.6, 0.16)
    },
  },
  grow: { long: 0.6, make: (o, r) => { for (const k of [1, 1.5]) sing(o, r, 0, 0.56, wave().horn, slide(88 * k, 262 * k), swells(0.55, 5, 0.6 / k), [{ kind: 'low', hz: slide(500, 2400) }]) } },
  shrink: { long: 0.46, make: (o, r) => { for (const k of [1, 1.5]) sing(o, r, 0, 0.42, wave().soft, slide(330 * k, 1320 * k), dies(2.4, 0.6 / k)) } },
  split: { long: 0.36, make: (o, r) => { for (let k = 0; k < 4; k++) sing(o, r, k * 0.05, 0.07, wave().sine, slide(420 * semitones(k * 4), 900 * semitones(k * 4)), arch(1 - 0.12 * k)) } },
  // All drawn in, and let go.
  suck: {
    long: 0.86,
    make: (o, r) => {
      const { hiss, sine } = wave()
      sing(o, r, 0, 0.64, hiss, 0, u => 1.7 * u * u, [{ kind: 'band', hz: slide(180, 2600), q: 1.3 }])
      sing(o, r, 0, 0.64, sine, slide(48, 210), u => 0.7 * u * u)
      sing(o, r, 0.64, 0.2, sine, slide(130, 42), dies(4))
    },
  },
  gust: {
    long: 1.05,
    make: (o, r) => sing(o, r, 0, 1.03, wave().hiss, 0, u => 1.8 * Math.min(1, u * 6) * Math.exp(-2 * u) * (0.8 + 0.2 * Math.sin(u * 19)), [{ kind: 'band', hz: u => 430 + 260 * Math.sin(u * 11), q: 1 }, { kind: 'band', hz: u => 1700 + 700 * Math.sin(u * 7), q: 0.8, mix: 0.35 }]),
  },
  wave: {
    long: 0.72,
    make: (o, r) => {
      const { hiss, sine } = wave()
      sing(o, r, 0, 0.42, sine, slide(176, 38), dies(3.6, 1.2))
      sing(o, r, 0, 0.6, hiss, 0, swells(0.05, 4.4, 1.3), [{ kind: 'band', hz: slide(2800, 260), q: 0.8 }])
      for (const hz of [523, 784]) note(o, 0, hz, 0.18, 0.5)
      drive(o, 1.4)
    },
  },
  quake: {
    long: 1.15,
    make: (o, r) => {
      const { hiss, sine } = wave()
      const shake = (u: number) => 0.55 + 0.45 * Math.sin(2 * Math.PI * 10 * u)
      sing(o, r, 0, 1.05, sine, slide(92, 58), u => 1.2 * Math.exp(-2.2 * u) * shake(u))
      sing(o, r, 0, 1.05, hiss, 0, u => 2.6 * Math.min(1, u * 14) * Math.exp(-2.4 * u) * shake(u), [{ kind: 'low', hz: 420 }])
      for (let k = 0; k < 9; k++) struck(o, r, 0.12 + 0.75 * r(), { size: 0.2 + 0.25 * r(), hard: 0.8, iron: 0, glass: 0 }, 0.28, true)
      drive(o, 1.6)
    },
  },
  lift: {
    long: 0.95,
    make: (o, r) => {
      for (const k of [1, 1.5, 2.005]) sing(o, r, 0, 0.92, wave().soft, u => k * 196 * Math.pow(2, u) * (1 + 0.012 * Math.sin(u * 34)), arch(0.5 / k, 0.8))
      sing(o, r, 0, 0.92, wave().hiss, 0, arch(0.4), [{ kind: 'band', hz: slide(500, 2600), q: 1.5 }])
    },
  },
  drill: {
    long: 0.95,
    make: (o, r) => {
      const { reed, hiss } = wave()
      const bite = (u: number) => Math.min(1, u * 10, (1 - u) * 6) * (0.65 + 0.35 * Math.sin(u * 200))
      for (const k of [1, 1.017]) sing(o, r, 0, 0.92, reed, u => k * (88 + 62 * Math.min(1, u * 3)), u => 0.8 * bite(u), [{ kind: 'band', hz: 1500, q: 1 }, { kind: 'band', hz: 480, q: 1.2, mix: 0.8 }])
      sing(o, r, 0, 0.92, hiss, 0, u => 0.5 * bite(u), [{ kind: 'band', hz: 3400, q: 1 }])
    },
  },

  // Voices, each by how big the thing is.
  ring: {
    long: 0.95,
    make: (o, _, s) => {
      const f = Math.min(2300, Math.max(520, 1150 / Math.pow(s.size, 0.5)))
      for (let k = 0; k < 8; k++) for (const [m, a, t] of [[1, 0.6, 0.4], [1.52, 0.4, 0.3], [2.76, 0.3, 0.2]] as const) note(o, k * 0.062, f * m * (k % 2 ? 1.122 : 1), a, t)
    },
  },
  honk: {
    long: 0.44,
    make: (o, r, s) => {
      const f = 330 / Math.pow(Math.max(0.3, s.size), 0.7)
      const bend = (u: number) => 1 - 0.09 * Math.exp(-14 * u) - 0.05 * u * u
      for (const k of [1, 1.26]) sing(o, r, 0, 0.41, wave().reed, u => f * k * bend(u), held(0.16), [{ kind: 'band', hz: 880, q: 1.6 }, { kind: 'band', hz: 2000, q: 2, mix: 0.7 }, { kind: 'low', hz: 520, mix: 0.4 }])
    },
  },
  squeak: {
    long: 0.42,
    make: (o, r, s) => {
      const f = 1250 / Math.pow(Math.max(0.3, s.size), 0.45)
      for (const [at, k] of [[0, 1], [0.2, 0.86]] as const) sing(o, r, at, 0.15, wave().soft, u => f * k * (1 + 0.85 * Math.sin(Math.PI * Math.pow(u, 0.7))), arch(k, 0.6))
    },
  },
  // Up, open, and down again.
  mewl: {
    long: 0.62,
    make: (o, r, s) => {
      const f = 560 / Math.pow(Math.max(0.3, s.size), 0.45)
      sing(o, r, 0, 0.58, wave().reed, u => f * (0.86 + 0.42 * Math.sin(Math.PI * Math.pow(u, 0.75)) - 0.12 * u), u => Math.min(1, u * 9, (1 - u) * 3.2), [
        { kind: 'band', hz: u => 420 + 720 * Math.sin(Math.PI * Math.pow(u, 0.9)), q: 4 },
        { kind: 'band', hz: u => 2500 - 1250 * u, q: 7, mix: 0.9 },
        { kind: 'band', hz: 3500, q: 8, mix: 0.3 },
      ])
    },
  },
  quack: {
    long: 0.42,
    make: (o, r, s) => {
      const f = 250 / Math.pow(Math.max(0.3, s.size), 0.5)
      for (const [at, a] of [[0, 1], [0.2, 0.75]] as const) {
        sing(o, r, at, 0.17, wave().reed, u => f * (1.12 - 0.3 * u) * (1 + 0.05 * Math.sin(u * 60)), u => a * Math.min(1, u * 12, (1 - u) * 3), [{ kind: 'band', hz: slide(1250, 850), q: 4 }, { kind: 'band', hz: 2100, q: 6, mix: 0.8 }, { kind: 'band', hz: 3000, q: 7, mix: 0.4 }])
      }
    },
  },
  growl: {
    long: 0.75,
    make: (o, r, s) => {
      const f = 82 / Math.pow(Math.max(0.3, s.size), 0.4)
      const rough = (u: number) => Math.min(1, u * 6, (1 - u) * 4) * (0.55 + 0.45 * Math.sin(2 * Math.PI * 19 * u))
      sing(o, r, 0, 0.72, wave().reed, () => f * (0.94 + 0.12 * r()), rough, [{ kind: 'band', hz: u => 360 + 160 * Math.sin(Math.PI * u), q: 2.5 }, { kind: 'band', hz: 1050, q: 3, mix: 0.6 }, { kind: 'low', hz: 240, mix: 0.6 }])
      sing(o, r, 0, 0.72, wave().hiss, 0, u => 0.5 * rough(u), [{ kind: 'band', hz: 700, q: 1.2 }])
    },
  },
  roar: {
    long: 1.05,
    make: (o, r, s) => {
      const f = 118 / Math.pow(Math.max(0.3, s.size), 0.35)
      const breath = (u: number) => Math.min(1, u * 9) * Math.exp(-2.6 * u) * (0.78 + 0.22 * Math.sin(2 * Math.PI * 24 * u))
      sing(o, r, 0, 1, wave().reed, u => f * (1.25 - 0.6 * u) * (0.95 + 0.1 * r()), u => 1.2 * breath(u), [{ kind: 'band', hz: slide(760, 380), q: 2 }, { kind: 'band', hz: slide(1500, 900), q: 3, mix: 0.6 }, { kind: 'low', hz: 300, mix: 0.6 }])
      sing(o, r, 0, 1, wave().hiss, 0, u => 1.2 * breath(u), [{ kind: 'band', hz: slide(1000, 420), q: 0.9 }])
      drive(o, 1.6)
    },
  },
  wail: {
    long: 0.95,
    make: (o, r, s) => {
      const f = 400 / Math.pow(Math.max(0.3, s.size), 0.45)
      sing(o, r, 0, 0.92, wave().reed, u => f * (0.88 + 0.36 * Math.sin(Math.PI * Math.pow(u, 0.8))) * (1 + 0.028 * Math.min(1, u * 3) * Math.sin(u * 36)), u => Math.min(1, u * 8, (1 - u) * 3), [{ kind: 'band', hz: 800, q: 5 }, { kind: 'band', hz: 1220, q: 7, mix: 0.8 }, { kind: 'band', hz: 2800, q: 9, mix: 0.45 }])
    },
  },
  whistle: {
    long: 0.62,
    make: (o, r, s) => {
      const f = 1750 / Math.pow(Math.max(0.3, s.size), 0.4)
      const glide = (u: number) => f * (0.8 + 0.42 * Math.min(1, u * 2.2)) * (1 + 0.012 * Math.sin(u * 70))
      sing(o, r, 0, 0.58, wave().sine, glide, held(0.3))
      sing(o, r, 0, 0.58, wave().hiss, 0, held(0.3, 1.6), [{ kind: 'band', hz: glide, q: 14 }])
    },
  },
  chatter: {
    long: 0.62,
    make: (o, r, s) => {
      const k = 1 / Math.pow(Math.max(0.3, s.size), 0.35)
      for (let i = 0; i < 10; i++) {
        const f = (190 + 260 * r()) * k
        sing(o, r, i * 0.056 + 0.012 * r(), 0.042, wave().reed, slide(f * 1.15, f), arch(0.7 + 0.3 * r(), 0.6), [{ kind: 'band', hz: (600 + 900 * r()) * k, q: 3 }, { kind: 'band', hz: (1700 + 900 * r()) * k, q: 4, mix: 0.7 }])
      }
    },
  },
  hum: {
    long: 0.8,
    make: (o, r, s) => {
      const f = 116 / Math.pow(Math.max(0.3, s.size), 0.35)
      for (const k of [1, 1.006, 2.01]) sing(o, r, 0, 0.78, wave().reed, u => f * k * (1 + 0.02 * Math.sin(u * 12)), u => (Math.min(1, u * 5, (1 - u) * 3) * (0.85 + 0.15 * Math.sin(u * 60))) / k, [{ kind: 'low', hz: 900 }, { kind: 'band', hz: 1400, q: 3, mix: 0.4 }])
    },
  },
  jingle: {
    long: 0.98,
    make: (o, _, s) => {
      const f = 620 / Math.pow(Math.max(0.3, s.size), 0.35)
      for (const [k, st] of [0, 4, 7, 12, 7, 12].entries()) tine(o, k * 0.085, f * semitones(st), 0.8, 0.5)
    },
  },

  // A hammer on the anvil.
  strike: {
    long: 0.75,
    make: (o, r) => {
      struck(o, r, 0, { size: 0.42, hard: 0.95, iron: 1, glass: 0 }, 1)
      struck(o, r, 0.13, { size: 0.42, hard: 0.95, iron: 1, glass: 0 }, 0.3)
    },
  },
  // `size` is how far up the scale.
  pluck: { long: 0.42, make: (o, _, s) => tine(o, 0, scaleStep(Math.round(s.size)), 1) },
  named: { long: 0.6, make: o => { tine(o, 0, scaleStep(3), 0.8); tine(o, 0.09, scaleStep(5), 1, 0.5) } },
  ready: {
    long: 1.05,
    make: (o, r) => {
      struck(o, r, 0, { size: 0.36, hard: 0.95, iron: 1, glass: 0 }, 0.8)
      for (const [k, st] of [5, 7, 8, 10].entries()) tine(o, 0.05 + k * 0.07, scaleStep(st), 0.6, 0.6)
    },
  },
  // Rubber drawn back over wood.
  creak: {
    long: 0.34,
    make: (o, r) => {
      for (let k = 0; k < 7; k++) sing(o, r, k * 0.042 + 0.008 * r(), 0.026, wave().hiss, 0, arch(0.8 + 0.4 * r()), [{ kind: 'band', hz: 520 + 60 * k, q: 6 }])
      sing(o, r, 0, 0.32, wave().reed, slide(74, 118), arch(0.35), [{ kind: 'band', hz: slide(420, 760), q: 3 }])
    },
  },
}

/** How loud each is, in decibels under the loudest there could be, so none drowns another: a blast is louder than a blow, a blow than what is going on at the Forge. */
const LEVELS: Record<SoundName, number> = {
  fling: -20, hit: -20, break: -17, pop: -17, boom: -12, shot: -22, chirp: -21, clank: -18, squelch: -19, slice: -20, snap: -19, door: -19, ding: -20, win: -16, lose: -17,
  fwoosh: -18, freeze: -20, splash: -18, fizz: -23, zap: -20, thunder: -12, turn: -19,
  whoosh: -20, rocket: -16, whirl: -19, boing: -18, warp: -19, grow: -18, shrink: -20, split: -19, suck: -17, gust: -18, wave: -15, quake: -15, lift: -20, drill: -20,
  ring: -19, honk: -17, squeak: -19, mewl: -17, quack: -17, growl: -18, roar: -15, wail: -17, whistle: -20, chatter: -18, hum: -20, jingle: -19,
  strike: -25, pluck: -28, named: -24, ready: -21, creak: -24,
}

/** How loud `o` is to an ear, which hardly hears what is low, over the loudest tenth of a second of it. */
function loudness(o: Buf): number {
  // (Two gentle filters that let what is high through stand in for the ear.)
  const k = 1 - Math.exp((-2 * Math.PI * 250) / RATE)
  const half = RATE / 20
  let a = 0
  let b = 0
  let sum = 0
  let before = 0
  let most = 0
  for (let i = 0; i < o.length; i++) {
    a += (o[i]! - a) * k
    const x = o[i]! - a
    b += (x - b) * k
    sum += (x - b) * (x - b)
    if ((i + 1) % half === 0 || i === o.length - 1) {
      most = Math.max(most, before + sum)
      before = sum
      sum = 0
    }
  }

  return Math.sqrt(most / (2 * half))
}

/** `o` as loud to an ear as `db` says, unless its peaks would be too far past what can be played for the clip to hold them down unheard. */
function balanced(o: Buf, db: number): Buf {
  level(o, 1)
  const k = Math.min(1.6, Math.pow(10, db / 20) / Math.max(1e-6, loudness(o)))
  for (let i = 0; i < o.length; i++) o[i] = o[i]! * k

  return o
}

/** Every sound there is. */
export const SOUND_NAMES = Object.keys(SOUNDS) as SoundName[]

/** Whether there is such a sound: what is posted is not taken at its word. */
export function isSound(v: unknown): v is SoundName {
  return typeof v === 'string' && Object.hasOwn(SOUNDS, v)
}

// ---------------------------------------------------------------------------
// Each made once, and kept

/** What has been made, the longest unused first, and how many samples of it are kept. */
const shelf = new Map<string, Buf>()
const SHELF = 2_500_000

/** The sounds that come in several, so the same thing struck twice does not sound the same. */
const SEVERAL: ReadonlySet<SoundName> = new Set<SoundName>(['hit', 'break', 'pop', 'shot'])

/** What a cue sounds like, or null for what is no sound. Which of several is by where it comes from, so it is always the same one. */
export function heardAs(c: Sounded): Buf | null {
  const [, name, , x, size, hard, iron, glass] = c

  return isSound(name) ? soundOf(name, { size, hard, iron, glass }, Math.floor(Math.abs(x) * 7)) : null
}

/** A sound of `s`, near enough: `take` which of several. */
export function soundOf(name: SoundName, s: Stuff = PLAIN, take = 0): Buf {
  // As near as an ear would tell: a third of an octave in size, a fifth in hardness.
  const { long, make } = SOUNDS[name]
  // (Some are the same whatever makes them, and take no `s`.)
  const isOwn = make.length < 3
  const step = isOwn ? 0 : name === 'pluck' ? s.size : Math.round(Math.log2(Math.min(8, Math.max(0.08, s.size))) * 3)
  const like: Stuff = { size: name === 'pluck' ? s.size : Math.pow(2, step / 3), hard: Math.round(s.hard * 5) / 5, iron: Math.round(s.iron * 2) / 2, glass: Math.round(s.glass) }
  const which = SEVERAL.has(name) ? take % 3 : 0
  const isMade = name === 'hit' || name === 'break'
  const key = `${name} ${step} ${isMade ? `${like.hard} ${like.iron} ${like.glass}` : ''} ${which}`
  const kept = shelf.get(key)
  if (kept) {
    shelf.delete(key)
    shelf.set(key, kept)

    return kept
  }
  const o = new Float32Array(Math.ceil((typeof long === 'number' ? long : long(like)) * RATE))
  make(o, diceOf(which * 7919 + (step + 40) * 104729 + name.length * 31 + name.charCodeAt(0)), like)
  // Nothing ends with a click.
  const end = Math.min(o.length, 400)
  for (let i = 0; i < end; i++) o[o.length - 1 - i] = (o[o.length - 1 - i]! * i) / end
  balanced(o, LEVELS[name])
  shelf.set(key, o)
  let all = 0
  for (const b of shelf.values()) all += b.length
  for (const [k, b] of shelf) {
    if (all <= SHELF || k === key) break
    shelf.delete(k)
    all -= b.length
  }

  return o
}

// ---------------------------------------------------------------------------
// A clip of all there is to hear

/** What comes back of a sound where there are walls to send it back: how much, from how far on either side, how often over, and how dull. */
const ROOMS: Partial<Record<Place, { wet: number; ms: readonly [number, number]; again: number; dull: number }>> = {
  foundry: { wet: 0.22, ms: [31, 43], again: 0.6, dull: 0.3 },
  peaks: { wet: 0.2, ms: [310, 430], again: 0.35, dull: 0.6 },
  stormhold: { wet: 0.2, ms: [53, 79], again: 0.55, dull: 0.45 },
  hollow: { wet: 0.32, ms: [89, 127], again: 0.68, dull: 0.5 },
}

/** The most a clip may weigh for every surface to play it. */
const MOST = 1024 * 1024
/** The longest clip there is, in seconds: a whole turn, and its last sound. */
const LONGEST = 18

/** How far to either side something is heard, at `x` meters across the world: -1 left, 1 right. */
const sideOf = (x: number) => Math.max(-0.75, Math.min(0.75, (x - 14) / 15))

/** A clip ready to be played: a WAV, and how long it is. */
export type Clip = { wav: Uint8Array; seconds: number }

/**
 * One clip of all that is heard from `from` ms on: what began before that is
 * heard from where it would be by then. In two channels, for what is heard
 * left and right, unless that would be more than every surface takes. Null
 * if there is nothing to hear.
 */
export function clip(cues: readonly Sounded[], from: number, place: Place): Clip | null {
  const parts: { of: Buf; at: number; loud: number; side: number }[] = []
  let end = 0
  for (const c of cues) {
    const of = heardAs(c)
    if (!of) continue
    const at = Math.round(((c[0] - from) / 1000) * RATE)
    if (at + of.length <= 0 || at > (LONGEST - 1) * RATE) continue
    parts.push({ of, at, loud: c[2], side: sideOf(c[3]) })
    end = Math.max(end, at + of.length)
  }
  if (parts.length === 0) return null
  const room = ROOMS[place]
  const n = 2 * Math.ceil(Math.min(LONGEST * RATE, end + (room ? 0.5 : 0.05) * RATE) / 2)
  const isWide = 44 + n * 4 <= MOST
  const left = new Float32Array(n)
  const right = isWide ? new Float32Array(n) : left
  for (const { of, at, loud, side } of parts) {
    const i0 = Math.max(0, -at)
    const i1 = Math.min(of.length, n - at)
    if (!isWide) {
      for (let i = i0; i < i1; i++) left[at + i] = left[at + i]! + of[i]! * loud
      continue
    }
    const a = loud * 1.2 * Math.cos(((side + 1) * Math.PI) / 4)
    const b = loud * 1.2 * Math.sin(((side + 1) * Math.PI) / 4)
    for (let i = i0; i < i1; i++) {
      const v = of[i]!
      left[at + i] = left[at + i]! + v * a
      right[at + i] = right[at + i]! + v * b
    }
  }
  if (room) echo(left, right, isWide, room)

  return { wav: wavOf(left, right, isWide), seconds: n / RATE }
}

/** Adds what the walls send back, from one side to the other and on: worked out at half the rate, being dull anyway. */
function echo(left: Buf, right: Buf, isWide: boolean, room: NonNullable<(typeof ROOMS)[Place]>): void {
  const { wet, again, dull } = room
  const [A, B] = room.ms.map(ms => new Float32Array(Math.round((ms / 1000) * (RATE / 2)))) as [Buf, Buf]
  const na = A.length
  const nb = B.length
  const keep = (1 - dull) * again
  let a = 0
  let b = 0
  let da = 0
  let db = 0
  for (let i = 0; i + 1 < left.length; i += 2) {
    const x = isWide ? (left[i]! + right[i]!) * 0.5 : left[i]!
    const ya = A[a]!
    const yb = B[b]!
    da = da * dull + ya * keep
    db = db * dull + yb * keep
    A[a] = x + db
    B[b] = x + da
    if (++a === na) a = 0
    if (++b === nb) b = 0
    const l = ya * wet
    const r = yb * wet
    left[i] = left[i]! + l
    left[i + 1] = left[i + 1]! + l
    // (With one channel, both sides are heard in it.)
    right[i] = right[i]! + r
    right[i + 1] = right[i + 1]! + r
  }
}

/** Past this, a sample is held down, never to reach 1. */
const KNEE = 0.6
const limited = (v: number) => Math.sign(v) * (KNEE + (1 - KNEE) * Math.tanh((Math.abs(v) - KNEE) / (1 - KNEE)))

/** The samples as a WAV file, no peak over 0.9. */
function wavOf(left: Buf, right: Buf, isWide: boolean): Uint8Array {
  const channels = isWide ? 2 : 1
  const n = left.length
  const bytes = new Uint8Array(44 + n * 2 * channels)
  const v = new DataView(bytes.buffer)
  const words = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i)
  }
  words(0, 'RIFF')
  v.setUint32(4, bytes.length - 8, true)
  words(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, channels, true)
  v.setUint32(24, RATE, true)
  v.setUint32(28, RATE * 2 * channels, true)
  v.setUint16(32, 2 * channels, true)
  v.setUint16(34, 16, true)
  words(36, 'data')
  v.setUint32(40, n * 2 * channels, true)
  const out = new Int16Array(bytes.buffer, 44)
  const top = 0.9 * 32767
  for (let k = 0; k < channels; k++) {
    const from = k ? right : left
    for (let i = 0, j = k; i < n; i++, j += channels) {
      const s = from[i]!
      out[j] = (s > KNEE || s < -KNEE ? limited(s) : s) * top
    }
  }

  return bytes
}

/** A clip without its first `ms`: what is left to play when it comes that late. Null if nothing is. */
export function late(c: Clip, ms: number): Clip | null {
  const head = new DataView(c.wav.buffer, c.wav.byteOffset, 44)
  const each = head.getUint16(32, true)
  const off = Math.max(0, Math.round((ms / 1000) * RATE)) * each
  if (off === 0) return c
  if (off >= c.wav.length - 44) return null
  const wav = new Uint8Array(c.wav.length - off)
  wav.set(c.wav.subarray(0, 44))
  wav.set(c.wav.subarray(44 + off), 44)
  const v = new DataView(wav.buffer)
  v.setUint32(4, wav.length - 8, true)
  v.setUint32(40, wav.length - 44, true)

  return { wav, seconds: (wav.length - 44) / each / RATE }
}

/** Bytes as a clip is handed over. */
export function base64(bytes: Uint8Array): string {
  const own = (bytes as { toBase64?: () => string }).toBase64
  if (own) return own.call(bytes)
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))

  return btoa(s)
}

// ---------------------------------------------------------------------------
// What is heard of a flight

/** A flight has no more sounds than this. */
const MOST_CUES = 56

/** The same sound comes no oftener than so many ms: a blow nearly as it likes, what goes on longer less often, and a voice has its say first. */
function apart(name: SoundName): number {
  const { long } = SOUNDS[name]
  if (typeof long !== 'number') return 75

  return Math.max(75, long * (VOICES.has(name) ? 1000 : 250))
}

const VOICES: ReadonlySet<SoundName> = new Set<SoundName>(['ring', 'honk', 'squeak', 'mewl', 'quack', 'growl', 'roar', 'wail', 'whistle', 'chatter', 'hum', 'jingle'])

/** What of it an ear tells apart: a blow on metal from one on wood. */
const kindOf = (c: Sounded) => (c[1] === 'hit' || c[1] === 'break' ? `${c[1]} ${c[7] > 0.5 ? 'glass' : c[6] * c[5] > 0.3 ? 'metal' : c[5] > 0.55 ? 'stone' : c[5] > 0.28 ? 'wood' : 'soft'}` : c[1])

/** Of all that sounded, what is worth hearing: the loudest of what comes together, and of what comes to too much. */
export function thinned(cues: readonly Sounded[]): Sounded[] {
  const last = new Map<string, Sounded>()
  const out: Sounded[] = []
  for (const c of [...cues].sort((p, q) => p[0] - q[0])) {
    if (!isSound(c[1])) continue
    const kind = kindOf(c)
    const before = last.get(kind)
    if (before && c[0] - before[0] < apart(c[1])) {
      // Nearly together, they are one, as loud as the louder.
      if (c[2] > before[2]) before[2] = c[2]
      continue
    }
    const own = [...c] as Sounded
    last.set(kind, own)
    out.push(own)
  }
  if (out.length <= MOST_CUES) return out
  const enough = [...out].sort((p, q) => q[2] - p[2]).slice(0, MOST_CUES)

  return out.filter(c => enough.includes(c))
}

/** What is heard over a flight, by ms of its picture, which begins `skip` ms in. */
export function cuesOf(rec: Recording, skip = 0): Sounded[] {
  return thinned(rec.cues).map(c => [Math.max(0, Math.round(c[0] - skip)), ...c.slice(1)] as Sounded)
}
