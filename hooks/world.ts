// What stands in a thing's way, or along it, and acts: gates in the sky that
// change what goes through them, machines that run on the clock, doors that
// open to what a thing is, and barriers that hold all but what has what it
// takes. All of it acts by the same numbers the rest of the world goes by, on
// bugs and rubble as on a shot; nothing here asks what a thing is called.
//
// Pure, like engine.ts, which calls this every step, and which this calls
// back into: neither may read the other while it loads.

import {
  DT,
  GRAVITY,
  MATERIALS,
  SPARKS,
  SUBSTEPS,
  addBody,
  boxInfo,
  burst,
  collide,
  covered,
  cue,
  dice,
  edgeOf,
  expose,
  felt,
  givesOff,
  linksOf,
  makeBody,
  matterOf,
  particle,
  puff,
  remake,
  ring,
  setBanner,
  shockFrom,
  touches,
  useUp,
  wash,
  type Body,
  type Game,
  type MaterialRow,
  type Matter,
  type Pellet,
  type Round,
  type ShapeInfo,
} from './engine'
import { lightAt } from './nature'

// ---------------------------------------------------------------------------
// Gates in the sky

export type ZoneKind = 'fire' | 'frost' | 'spark' | 'fall' | 'wind' | 'portal'

/**
 * A place in the air that acts on what goes through it. A ring (fire, frost,
 * sparks, or a portal's mouth) stands at x, y, `r` from its middle to its
 * rim, facing along `a`: 0 is one flown through left to right. Falling water
 * and moving air fill a box `w` by `h` round x, y, and move at vx, vy. A
 * portal's mouth leads to the zone `to`. A draught comes from the machine
 * `from` (-1: from nowhere, a wind), and is still while that is stopped.
 */
export type Zone = { id: number; kind: ZoneKind; x: number; y: number; r: number; a: number; w: number; h: number; vx: number; vy: number; to: number; from: number; still: boolean }

function zone(g: Game, z: Partial<Zone> & Pick<Zone, 'kind' | 'x' | 'y'>): Zone {
  const made: Zone = { r: 0, a: 0, w: 0, h: 0, vx: 0, vy: 0, to: -1, from: -1, still: false, ...z, id: g.nextId++ }
  g.zones.push(made)

  return made
}

/** A ring that sets alight, freezes or charges what goes through it. */
export function hoop(g: Game, kind: 'fire' | 'frost' | 'spark', x: number, y: number, r = 1.1, a = 0): Zone {
  return zone(g, { kind, x, y, r, a })
}

/** Water falling from `top` to `bottom` in a sheet `w` wide. */
export function fall(g: Game, x: number, top: number, bottom: number, w: number): Zone {
  return zone(g, { kind: 'fall', x, y: (top + bottom) / 2, w, h: top - bottom, vy: -9 })
}

/** Air moving at vx, vy in a box round x, y, from nowhere in particular: a wind. */
export function gale(g: Game, x: number, y: number, w: number, h: number, vx: number, vy: number): Zone {
  return zone(g, { kind: 'wind', x, y, w, h, vx, vy })
}

/** How thick a fan is, from its back to its front. */
const FAN = 0.4

/** A fan blowing at vx, vy (one of them 0) through a box round x, y, itself at the box's upwind end: stopped, its draught drops. */
export function fan(g: Game, x: number, y: number, w: number, h: number, vx: number, vy: number): Zone {
  const up = vy !== 0
  const m = machine(g, 'fan', up ? boxInfo(w, FAN) : boxInfo(FAN, h), STEEL, {
    x0: up ? x : x - (Math.sign(vx) * (w - FAN)) / 2,
    y0: up ? y - (Math.sign(vy) * (h - FAN)) / 2 : y,
    amp: up ? vy : vx,
  })

  return zone(g, { kind: 'wind', x, y, w, h, vx, vy, from: m.id })
}

/**
 * Two mouths, each facing along its angle: what goes into one, against the
 * way it faces, comes out of the other the way that one faces, as fast as it
 * went in; and what goes in at the back of one comes out at the other's back.
 */
export function portals(g: Game, x1: number, y1: number, a1: number, x2: number, y2: number, a2: number, r = 1.1): [Zone, Zone] {
  const one = zone(g, { kind: 'portal', x: x1, y: y1, r, a: a1 })
  const two = zone(g, { kind: 'portal', x: x2, y: y2, r, a: a2, to: one.id })
  one.to = two.id

  return [one, two]
}

/** How much of the wind a thing catches: the Forge's word for a shot; a flier's wings, most of it; anything else, a little. */
export function windOf(b: Body): number {
  if (b.kind === 'shot') return b.spec?.wind ?? 0.3
  if (b.kind === 'bug') return b.lift > 0 ? 0.9 : 0.3

  return 0.2
}

/** How far into a box of moving air or water a point is: 0 outside it, 1 half a meter in. */
function within(z: Zone, x: number, y: number): number {
  const dx = z.w / 2 - Math.abs(x - z.x)
  const dy = z.h / 2 - Math.abs(y - z.y)

  return dx <= 0 || dy <= 0 ? 0 : Math.min(1, Math.min(dx, dy) / 0.5)
}

/**
 * How moving air and falling water push a thing at x, y moving at vx, vy:
 * toward their own speed, the sooner the more of the wind it catches and the
 * lighter it is for its size. The one law for the flight and the arc drawn.
 */
export function drift(g: Game, x: number, y: number, vx: number, vy: number, wind: number, area: number, mass: number): { ax: number; ay: number } {
  let ax = 0
  let ay = 0
  for (const z of g.zones) {
    if (z.still || (z.kind !== 'wind' && z.kind !== 'fall')) continue
    const f = within(z, x, y)
    if (f <= 0) continue
    // Water is so much thicker than air that it hardly matters what catches it.
    const grip = (z.kind === 'fall' ? 3 : 0.9 * wind) * (area / mass) * f
    const k = (1 - Math.exp(-grip * DT)) / DT
    ax += (z.vx - vx) * k
    ay += (z.vy - vy) * k
  }

  return { ax, ay }
}

/** Where on a ring the way from one point to another crosses it: how far from its middle, along it; null if it does not. */
function crossing(z: Zone, x0: number, y0: number, x1: number, y1: number): number | null {
  const nx = Math.cos(z.a)
  const ny = Math.sin(z.a)
  const d0 = (x0 - z.x) * nx + (y0 - z.y) * ny
  const d1 = (x1 - z.x) * nx + (y1 - z.y) * ny
  if (d0 * d1 > 0 || d0 === d1) return null
  const s = d0 / (d0 - d1)
  const off = -(x0 + (x1 - x0) * s - z.x) * ny + (y0 + (y1 - y0) * s - z.y) * nx

  return Math.abs(off) <= z.r + 0.1 ? off : null
}

type Passage = { x: number; y: number; vx: number; vy: number; turn: number }

/** Where a thing that crosses a portal's mouth `off` from its middle comes out, and how it is turned. */
function passage(z: Zone, out: Zone, off: number, vx: number, vy: number): Passage {
  const turn = out.a - z.a + Math.PI
  const c = Math.cos(turn)
  const s = Math.sin(turn)
  const ux = c * vx - s * vy
  const uy = s * vx + c * vy
  const sp = Math.hypot(ux, uy) || 1
  // Nearer one rim going in, it is nearer the same rim coming out; and a hair past the mouth, not in it.
  const along = -off * (out.r / z.r)

  return { x: out.x - Math.sin(out.a) * along + (ux / sp) * 0.05, y: out.y + Math.cos(out.a) * along + (uy / sp) * 0.05, vx: ux, vy: uy, turn }
}

/** Where a portal between two points takes what goes from one to the other, for the arc drawn; `last` the mouth it has just come out of. */
export function portalAhead(g: Game, x0: number, y0: number, x1: number, y1: number, vx: number, vy: number, last: number): (Passage & { out: number }) | null {
  for (const z of g.zones) {
    if (z.kind !== 'portal' || z.id === last) continue
    const off = crossing(z, x0, y0, x1, y1)
    const out = off === null ? undefined : g.zones.find(o => o.id === z.to)
    if (off !== null && out) return { ...passage(z, out, off, vx, vy), out: out.id }
  }

  return null
}

/** The same body, from here on another: what is drawn of it ends here, and begins again where it is now. */
function renew(g: Game, b: Body, over: Partial<Body>): Body {
  const c: Body = { ...b, ...over, id: g.nextId++ }
  g.bodies[g.bodies.indexOf(b)] = c
  if (g.active.delete(b.id)) g.active.add(c.id)
  for (const [key, arb] of g.arbiters) if (arb.a === b || arb.b === b) g.arbiters.delete(key)
  b.dead = true

  return c
}

/** Seconds before a ring acts on the same thing again: once each time it goes through. */
const ONCE = 0.3
const GATE_COLORS: Partial<Record<ZoneKind, number>> = { fire: 0xff9a3a, frost: 0xbfefff, spark: 0xfff27a }
/** The pairs of mouths in a level, each pair in a color of its own: what goes in at one comes out where that color is. */
const PORTAL_COLORS = [0x5fa8ff, 0xffa24a, 0xc58aff, 0x6fe08a] as const

/** The color of a mouth among a level's zones: its pair's. */
export function mouthColor(zones: Zone[], z: Zone): number {
  const first = Math.min(z.id, z.to)

  return PORTAL_COLORS[zones.filter(o => o.kind === 'portal' && o.id < o.to && o.id < first).length % PORTAL_COLORS.length]!
}

/** A step of the gates: what crossed a ring since the last step, and what stands in falling water. */
export function stepZones(g: Game): void {
  for (const z of g.zones) {
    if (z.kind === 'wind') continue
    for (const b of [...g.bodies]) {
      if (b.dead || b.kind === 'ground' || b.under > 0) continue
      if (z.kind === 'fall') {
        if (within(z, b.x, b.y) > 0) drench(g, b)
        continue
      }
      if (b.invMass === 0 || (b.gate === z.id && g.time - b.gateAt < ONCE)) continue
      const off = crossing(z, b.x - b.vx * DT, b.y - b.vy * DT, b.x, b.y)
      if (off === null) continue
      if (z.kind === 'portal') carryOver(g, z, b, off)
      else changed(g, z, b)
    }
  }
}

/** Into one mouth of a portal, and out of the other. */
function carryOver(g: Game, z: Zone, b: Body, off: number): void {
  const out = g.zones.find(o => o.id === z.to)
  // What is pinned to something stays with it.
  if (!out || g.joints.some(j => j.a === b || j.b === b)) return
  const p = passage(z, out, off, b.vx, b.vy)
  // (What pushes it along is turned with it.)
  renew(g, b, { x: p.x, y: p.y, vx: p.vx, vy: p.vy, a: b.a + p.turn, driveA: b.driveA + p.turn, face: Math.sign(p.vx) || b.face, gate: out.id, gateAt: g.time })
  opened(g, z, b.x, b.y)
  opened(g, out, p.x, p.y)
}

/** A portal's mouth lighting up as something goes through it at x, y. */
function opened(g: Game, z: Zone, x: number, y: number): void {
  cue(g, 'warp', x, 0.7)
  ring(g, z.x, z.y, z.r * 0.8, mouthColor(g.zones, z), 0.3)
  burst(g, x, y, 5, [mouthColor(g.zones, z), 0xffffff], 3)
}

/** A ring's element on what went through it. */
function changed(g: Game, z: Zone, b: Body): void {
  b.gate = z.id
  b.gateAt = g.time
  if (z.kind === 'fire') expose(g, b, { heat: 1, wet: 0, acid: 0 }, 0.7)
  else if (z.kind === 'frost') expose(g, b, { heat: -1, wet: 0, acid: 0 }, 0.8)
  else shockFrom(g, b, 0.9, 0.35, false, linksOf(g))
  const c = GATE_COLORS[z.kind]!
  cue(g, z.kind === 'fire' ? 'fwoosh' : z.kind === 'frost' ? 'freeze' : 'zap', z.x, 0.75, b)
  ring(g, z.x, z.y, z.r + 0.35, c, 0.35)
  burst(g, b.x, b.y, 10, [c, 0xffffff], 4)
}

/** A step under falling water: soaked, put out, its charge run off. */
function drench(g: Game, b: Body): void {
  expose(g, b, { heat: 0, wet: 1, acid: 0 }, DT * 4)
  if (b.carries && b.carries.electric > 0) b.carries = b.carries.wet > 0 ? { ...b.carries, electric: 0 } : null
  if (dice.roll() < 0.25) particle(g, 'spark', b.x + (dice.roll() - 0.5) * b.hw * 2, b.y + b.hh, (dice.roll() - 0.5) * 4, 1.5 + dice.roll() * 2, 0.4, 0xd8f2ff, 0.1)
}

// Rounds, which go through gates and barriers as whatever they are made of does.

/** A round as a ring makes it: what it was, and hot, cold or live as well. One for all alike, so they are drawn alike. */
const CHANGED = new WeakMap<Round, Partial<Record<ZoneKind, Round>>>()

function changedRound(r: Round, kind: ZoneKind): Round {
  const all = CHANGED.get(r) ?? {}
  CHANGED.set(r, all)
  const m = r.matter ?? matterOf({})
  const matter = kind === 'fire' ? { ...m, heat: Math.max(0.9, m.heat) } : kind === 'frost' ? { ...m, heat: Math.min(-0.9, m.heat) } : { ...m, electric: Math.max(0.8, m.electric) }

  return (all[kind] ??= { ...r, matter })
}

/** A step of a round among the gates, having come from x0, y0. */
export function gateRound(g: Game, p: Pellet, x0: number, y0: number): void {
  for (const z of g.zones) {
    if (z.kind === 'wind' || z.kind === 'fall') {
      const f = z.still ? 0 : within(z, p.x, p.y)
      if (f <= 0) continue
      // Vapour goes where the air goes; the rest hardly.
      const k = 1 - Math.exp(-(p.round.fade ? 5 : z.kind === 'fall' ? 1.5 : 0.3) * f * DT)
      p.vx += (z.vx - p.vx) * k
      p.vy += (z.vy - p.vy) * k
      continue
    }
    if (p.gate === z.id) continue
    const off = crossing(z, x0, y0, p.x, p.y)
    if (off === null) continue
    if (z.kind !== 'portal') {
      const c = GATE_COLORS[z.kind]!
      Object.assign(p, { done: true })
      g.pellets.push({ ...p, round: changedRound(p.round, z.kind), color: c, done: false, gate: z.id })
      burst(g, p.x, p.y, 2, [c, 0xffffff], 3)

      return
    }
    const out = g.zones.find(o => o.id === z.to)
    if (!out) continue
    const at = passage(z, out, off, p.vx, p.vy)
    p.done = true
    g.pellets.push({ ...p, x: at.x, y: at.y, vx: at.vx, vy: at.vy, done: false, gate: out.id })

    return
  }
}

/** A round at a barrier: whether it goes on through it, having done to it what what it is made of does. */
export function holdRound(g: Game, b: Body, r: Round): boolean {
  const row = rowOf(b)
  if (!row) return false
  const m = r.matter ?? matterOf({})
  if (row.cuts !== undefined && m.sharp * m.hard >= row.cuts) b.wear += b.strength * 0.4
  if (row.lets === undefined || m.hard >= row.lets) return false
  wash(g, m, b, DT * 2)

  return true
}

// ---------------------------------------------------------------------------
// Machines

export type MachineKind = 'swing' | 'saw' | 'press' | 'wheel' | 'belt' | 'fan' | 'door'

/**
 * A machine: a body nothing moves but itself, along a way of its own, over
 * and over, by the clock. A `swing` hangs from x0, y0 on an arm x1 long and
 * swings `amp` either way; a `saw` runs between its two points; a `press`
 * waits at y0, slams down to y1 and rises; a `wheel`'s bar turns about its
 * middle, `amp` ahead of the first; a `belt` carries what lies on it along at
 * `amp`; a `fan` blows at `amp`; a `door` slides off by x1, y1 as it opens.
 * `late` is how long it has stood stopped in all, `jam` and `daze` how much
 * longer it will.
 */
export type Machine = {
  id: number
  kind: MachineKind
  body: number
  x0: number
  y0: number
  x1: number
  y1: number
  amp: number
  period: number
  shift: number
  late: number
  jam: number
  daze: number
  /** A door: how far open it is, 0 to 1, and whether it is opening. */
  open: number
  opening: boolean
}

/** When in its round a press starts down, is down, starts up, and is up. */
export const PRESS = [0.5, 0.58, 0.7, 1] as const
/** How many times a blade turns in a second. */
export const BLADE_SPIN = 3
/** Seconds a door takes to open. */
const OPENS = 0.7

type Pose = { x: number; y: number; a: number }

/** Where a machine is at a moment: the one word on it, for what it strikes and for how it is drawn. */
export function poseOf(m: Machine, clock: number): Pose {
  const t = (clock - m.late) / m.period + m.shift
  const u = t - Math.floor(t)
  if (m.kind === 'swing') {
    const a = m.amp * Math.sin(2 * Math.PI * u)

    return { x: m.x0 + Math.sin(a) * m.x1, y: m.y0 - Math.cos(a) * m.x1, a }
  }
  if (m.kind === 'saw') {
    const k = (1 - Math.cos(2 * Math.PI * u)) / 2
    const spin = BLADE_SPIN * (clock - m.late)

    return { x: m.x0 + (m.x1 - m.x0) * k, y: m.y0 + (m.y1 - m.y0) * k, a: -2 * Math.PI * (spin - Math.floor(spin)) }
  }
  if (m.kind === 'press') {
    const [go, down, up] = PRESS
    const k = u < go ? 0 : u < down ? (u - go) / (down - go) : u < up ? 1 : (1 - u) / (1 - up)

    return { x: m.x0, y: m.y0 + (m.y1 - m.y0) * k, a: 0 }
  }
  if (m.kind === 'wheel') return { x: m.x0, y: m.y0, a: 2 * Math.PI * u + m.amp }
  if (m.kind === 'door') return { x: m.x0 + m.x1 * m.open, y: m.y0 + m.y1 * m.open, a: 0 }

  return { x: m.x0, y: m.y0, a: 0 }
}

/** Steel, and a steel blade. (Spelled out: the table of materials is not there to read while this loads.) */
const STEEL: Matter = { heat: 0, burns: 0, explodes: 0, melts: 0, wet: 0, electric: 0, conducts: 1, acid: 0, dissolves: 0.85, hard: 0.9, sharp: 0, iron: 1 }
const BLADE: Matter = { ...STEEL, sharp: 1 }
const TIMBER: Matter = { ...STEEL, burns: 0.6, conducts: 0, dissolves: 0.4, hard: 0.55, iron: 0 }

function roundInfo(rad: number): ShapeInfo {
  return { shape: 'circle', verts: [], norms: [], rad, hw: rad, hh: rad, r: rad, area: Math.PI * rad * rad, I1: (Math.PI * rad ** 4) / 2, artX: 0, artY: 0 }
}

function machine(g: Game, kind: MachineKind, info: ShapeInfo, matter: Matter, way: Pick<Machine, 'x0' | 'y0'> & Partial<Machine>): Machine {
  const m: Machine = { id: g.nextId++, kind, body: -1, x1: 0, y1: 0, amp: 0, period: 1, shift: 0, late: 0, jam: 0, daze: 0, open: 0, opening: false, ...way }
  const at = poseOf(m, g.clock)
  const b = addBody(g, 'machine', matter === TIMBER ? 'wood' : 'metal', at.x, at.y, info, Infinity, 0.5, matter === TIMBER ? 0x9a6a3a : 0x8ea2b6)
  b.a = at.a
  b.matter = matter
  m.body = b.id
  g.machines.push(m)

  return m
}

/** A weight of radius `r` swinging on an arm `length` long from x, y, `amp` radians either way. */
export function swing(g: Game, x: number, y: number, length: number, r: number, period = 2.6, amp = 0.9, shift = 0): Machine {
  return machine(g, 'swing', roundInfo(r), STEEL, { x0: x, y0: y, x1: length, amp, period, shift })
}

/** A blade of radius `r` running from one point to another and back. */
export function saw(g: Game, x0: number, y0: number, x1: number, y1: number, r: number, period = 2.6, shift = 0): Machine {
  return machine(g, 'saw', roundInfo(r), BLADE, { x0, y0, x1, y1, period, shift })
}

/** A block w by h that waits with its underside at `top`, slams down to `bottom`, and rises. */
export function press(g: Game, x: number, top: number, bottom: number, w: number, h: number, period = 3, shift = 0): Machine {
  return machine(g, 'press', boxInfo(w, h), STEEL, { x0: x, y0: top + h / 2, y1: bottom + h / 2, period, shift })
}

/** A wheel of `arms` wooden bars, each reaching `r` both ways, turning about x, y once in `period` (clockwise below 0). Answers its first bar. */
export function wheel(g: Game, x: number, y: number, r: number, arms = 2, period = 4, shift = 0): Machine {
  const all = Array.from({ length: arms }, (_, i) => machine(g, 'wheel', boxInfo(r * 2, 0.24), TIMBER, { x0: x, y0: y, amp: (Math.PI * i) / arms, period, shift }))

  return all[0]!
}

/** A belt w wide with its top at `top`, carrying what lies on it along at `speed`. */
export function belt(g: Game, x: number, top: number, w: number, speed: number): Machine {
  const m = machine(g, 'belt', boxInfo(w, 0.36), { ...STEEL, hard: 0.5 }, { x0: x, y0: top - 0.18, amp: speed })
  bodyOf(g, m)!.friction = 1

  return m
}

function bodyOf(g: Game, m: Machine): Body | undefined {
  return g.bodies.find(b => b.id === m.body)
}

/** What a door listens with: a plate that is trodden on, an eye for light, an ear, a socket for a live thing. */
export type SensorKind = 'weight' | 'light' | 'noise' | 'spark'

/** A sense at x, y (`body`: what it is, where it is something to touch), the door it opens, and how much of what it feels it takes. */
export type Sensor = { id: number; kind: SensorKind; x: number; y: number; body: number; door: number; need: number; on: boolean }

/** How much each sense takes to open its door, where a level does not say: kilograms, light, noise, a shock. */
const NEED: Record<SensorKind, number> = { weight: 0.9, light: 0.35, noise: 0.3, spark: 0.1 }

/** Which way a door slides as it opens. */
const WAYS = { down: [0, -0.96], up: [0, 0.96], left: [-0.96, 0], right: [0.96, 0] } as const

/** A door w by h standing at x on `bottom`, which a sense at sx, sy opens, for good: sliding down into the ground, or another way. `through`: what the sense is let into, and feels all of. */
export function door(g: Game, x: number, bottom: number, w: number, h: number, kind: SensorKind, sx: number, sy: number, opts: { need?: number; way?: keyof typeof WAYS; through?: Body } = {}): Machine {
  const [dx, dy] = WAYS[opts.way ?? 'down']
  const m = machine(g, 'door', boxInfo(w, h), STEEL, { x0: x, y0: bottom + h / 2, x1: w * dx, y1: h * dy })
  let body = opts.through?.id ?? -1
  if (!opts.through && (kind === 'weight' || kind === 'spark')) {
    const b = kind === 'weight' ? makeBody(g, 'machine', 'metal', sx, sy + 0.07, 1.3, 0.14, Infinity, 0.7, 0x8ea2b6) : makeBody(g, 'machine', 'metal', sx, sy, 0.5, 0.5, Infinity, 0.7, 0x8ea2b6)
    b.matter = STEEL
    body = b.id
  }
  g.sensors.push({ id: g.nextId++, kind, x: sx, y: sy, body, door: m.id, need: opts.need ?? NEED[kind], on: false })

  return m
}

/** How hard a thing has to be to jam a press: steel is. */
const JAMS = 0.85
/** Seconds a shock stops a machine. */
const DAZE = 2.4

/** Whether a machine is standing still for now: frozen, jammed or dazed. */
export function stopped(m: Machine, b: Body | undefined): boolean {
  return (b?.frost ?? 0) > 0 || m.jam > 0 || m.daze > 0
}

/** Before a step is worked out: the clock moves on, and every machine is set moving as fast as it is about to. */
export function stepMachines(g: Game): void {
  g.clock += DT
  for (const m of [...g.machines]) {
    const b = bodyOf(g, m)
    if (!b) {
      g.machines = g.machines.filter(o => o !== m)
      continue
    }
    if (b.zap > 0) {
      if (m.kind === 'door') openUp(g, m, b)
      else if (m.daze <= 0) {
        m.daze = DAZE
        burst(g, b.x, b.y, 8, SPARKS, 4)
      }
    }
    const now = poseOf(m, g.clock - DT)
    const open = m.open
    if (m.opening && b.frost <= 0) m.open = Math.min(1, m.open + DT / OPENS)
    let next = poseOf(m, g.clock)
    const under = m.kind === 'press' && next.y < now.y ? beneath(g, b, now, next) : null
    if (under?.guard) {
      liftOff(g, m, now)
      next = poseOf(m, g.clock)
    }
    m.jam = under && !under.guard ? 0.2 : Math.max(0, m.jam - DT)
    if (stopped(m, b)) {
      m.late += DT
      m.daze = Math.max(0, m.daze - DT)
      if (m.kind !== 'door') m.open = open
      b.vx = 0
      b.vy = 0
      b.av = 0
      continue
    }
    b.vx = m.kind === 'belt' ? m.amp : (next.x - now.x) / DT
    b.vy = (next.y - now.y) / DT
    let turn = next.a - now.a
    // (Round past a whole turn, it goes on the way it was going.)
    if (Math.abs(turn) > Math.PI) turn -= Math.sign(turn) * 2 * Math.PI
    b.av = turn / DT
  }
  for (const z of g.zones) {
    if (z.from < 0) continue
    const m = g.machines.find(o => o.id === z.from)
    z.still = !m || stopped(m, bodyOf(g, m))
  }
  stepSensors(g)
}

/** After it: every machine where the clock has it. */
export function placeMachines(g: Game): void {
  for (const m of g.machines) {
    const b = bodyOf(g, m)
    if (!b) continue
    const at = poseOf(m, g.clock)
    b.x = at.x
    b.y = at.y
    b.a = at.a
  }
}

/** The clock put on to `clock`: what runs is where it is by then, taking along what sticks to it; what is stopped stays where it is. */
export function setClock(g: Game, clock: number): void {
  const on = clock - g.clock
  g.clock = clock
  for (const m of g.machines) {
    const b = bodyOf(g, m)
    if (!b) continue
    if (stopped(m, b)) m.late += on
    const at = poseOf(m, clock)
    const turn = at.a - b.a
    const c = Math.cos(turn)
    const s = Math.sin(turn)
    for (const j of g.joints) {
      const o = j.a === b ? j.b : j.b === b ? j.a : null
      if (!o || o.invMass === 0) continue
      const dx = o.x - b.x
      const dy = o.y - b.y
      o.x = at.x + c * dx - s * dy
      o.y = at.y + s * dx + c * dy
      o.a += turn
    }
    b.x = at.x
    b.y = at.y
    b.a = at.a
  }
}

/** Between turns the machines run on: a tick of that, where nothing else keeps their time. Answers whether there are any. */
export function idle(g: Game): boolean {
  if (g.machines.length === 0 || g.phase === 'flying' || g.phase === 'settling') return false
  setClock(g, g.clock + DT * SUBSTEPS)

  return true
}

/** What stops a press coming down, with nowhere to go under it: something as hard as steel, or a shell that has taken its break this turn. */
function beneath(g: Game, b: Body, now: Pose, next: Pose): Body | null {
  const under = next.y - b.hh

  return (
    g.bodies.find(o => {
      if (o === b || o.dead || o.invMass === 0 || o.ghost > 0 || o.under > 0) return false
      if (!o.guard && (o.matter.hard < JAMS || Math.abs(o.vy) >= 3)) return false
      // (As wide and tall as it is the way it lies.)
      const c = Math.abs(Math.cos(o.a))
      const s = Math.abs(Math.sin(o.a))
      const wide = o.shape === 'circle' ? o.rad : c * o.hw + s * o.hh
      const tall = o.shape === 'circle' ? o.rad : c * o.hh + s * o.hw

      return Math.abs(o.x - now.x) < b.hw + wide * (o.guard ? 1 : 0.7) && o.y + tall > under - 0.03 && o.y < now.y
    }) ?? null
  )
}

/** A press goes back up from where it is, as it would have from the bottom of its stroke. */
function liftOff(g: Game, m: Machine, now: Pose): void {
  const t = (g.clock - DT - m.late) / m.period + m.shift
  const down = (now.y - m.y0) / (m.y1 - m.y0 || 1)
  m.late -= (1 - down * (1 - PRESS[2]) - (t - Math.floor(t))) * m.period
}

/** Whether one of a pair is a press coming down on a shot softer than steel: it squashes that flat, and does it no harm. */
export function squashes(A: Body, B: Body): boolean {
  if (A.kind !== 'machine' && B.kind !== 'machine') return false
  const [m, o] = A.kind === 'machine' ? [A, B] : [B, A]

  return o.kind === 'shot' && m.vy < -1 && m.shape !== 'circle' && m.av === 0 && o.matter.hard < JAMS && o.y < m.y
}

function openUp(g: Game, m: Machine, b: Body): void {
  if (m.opening) return
  m.opening = true
  cue(g, 'door', b.x, 0.9, b)
  setBanner(g, 'A door opens!', 35)
  puff(g, b.x, b.y - b.hh + 0.1, 4, 0x8a7a66, b.hw * 2 + 0.4, 0.35)
}

/** Seconds a plate evens what presses it out over: a light thing's landing does not pass for a heavy one's weight. */
const PLATE = 0.25

/** What each sense feels now: enough of it opens its door, for good. */
function stepSensors(g: Game): void {
  for (const s of g.sensors) {
    if (s.on || sensed(g, s) < s.need) continue
    s.on = true
    cue(g, 'ding', s.x, 0.9)
    ring(g, s.x, s.y, 0.9, 0x9dff9d, 0.4)
    const m = g.machines.find(o => o.id === s.door)
    const b = m && bodyOf(g, m)
    if (m && b) openUp(g, m, b)
  }
  if (g.heard.length > 0) g.heard = g.heard.filter(h => g.time - h.at < 0.05)
}

function sensed(g: Game, s: Sensor): number {
  if (s.kind === 'light') return lightAt(g, s.x, s.y)
  if (s.kind === 'noise') return g.heard.reduce((most, h) => Math.max(most, h.loud * (1 - Math.hypot(h.x - s.x, h.y - s.y) / (2 + 8 * h.loud))), 0)
  const b = g.bodies.find(o => o.id === s.body)
  if (!b) return 0
  if (s.kind === 'spark') return b.zap
  // All the weight that rests on it, whatever rests on what.
  let push = 0
  for (const arb of g.arbiters.values()) if (arb.a === b || arb.b === b) for (const c of arb.cs) push += c.Pn * Math.abs(c.ny)
  b.press += (push / (-GRAVITY * DT) - b.press) * (DT / PLATE)

  return b.press
}

/** A machine eaten or burnt through comes off what held it: from now on it is a lump like any other. */
export function breakLoose(g: Game, b: Body): void {
  const m = g.machines.find(o => o.body === b.id)
  g.machines = g.machines.filter(o => o !== m)
  g.sensors = g.sensors.filter(o => o.body !== b.id)
  const wood = b.mat === 'wood'
  const density = wood ? 0.6 : 3.4
  renew(g, b, {
    kind: 'block',
    mass: density * b.area,
    invMass: 1 / (density * b.area),
    invI: 1 / (density * b.I1),
    // (A solid lump, that takes its own fall.)
    strength: wood ? MATERIALS.wood.strength : 60,
    decay: 0.4,
    corrode: 0,
    fire: 0,
  })
  cue(g, 'snap', b.x, 0.9, b)
  burst(g, b.x, b.y, 10, SPARKS, 4)
  setBanner(g, 'It broke loose!', 35)
}

/** Whether something lies where a running machine is about to be: the turn waits while it is cleared out of the way. */
export function inTheWay(g: Game): boolean {
  return g.machines.some(m => {
    if (m.kind === 'belt' || m.kind === 'door' || m.kind === 'fan') return false
    const b = bodyOf(g, m)
    if (!b || stopped(m, b)) return false

    return g.bodies.some(o => o.invMass > 0 && !o.dead && sweeps(m, b, o))
  })
}

/** Whether `o` lies in the way a machine goes. */
export function sweeps(m: Machine, b: Body, o: Body): boolean {
  const reach = Math.min(o.hw, o.hh)
  if (m.kind === 'press') {
    // (What it squashes flat, and what would jam it, may lie there.)
    if (o.kind === 'shot' || o.matter.hard >= JAMS) return false

    return Math.abs(o.x - m.x0) < b.hw + reach && o.y < m.y0 && o.y + reach > m.y1 - b.hh + 0.05
  }
  const dx = o.x - m.x0
  const dy = o.y - m.y0
  if (m.kind === 'swing') return Math.abs(Math.hypot(dx, dy) - m.x1) < b.rad + reach * 0.9 && Math.abs(Math.atan2(dx, -dy)) < m.amp + (b.rad * 0.6) / m.x1
  if (m.kind === 'wheel') return Math.hypot(dx, dy) < b.hw + reach * 0.8
  const wx = m.x1 - m.x0
  const wy = m.y1 - m.y0
  const k = Math.min(1, Math.max(0, (dx * wx + dy * wy) / (wx * wx + wy * wy || 1)))

  return Math.hypot(dx - wx * k, dy - wy * k) < b.rad + reach * 0.9
}

/** What a turning blade, and thorns, do to what they touch: wear down what stands, and cut up a shot that is soft. */
export function cutting(g: Game, a: Body, b: Body, x: number, y: number): void {
  const blade = a.kind === 'machine' || a.anchored ? a : b.kind === 'machine' || b.anchored ? b : null
  if (!blade || blade.matter.sharp < 0.5 || blade.frost > 0) return
  const o = blade === a ? b : a
  if (o.dead || o.invMass === 0) return
  // (A saw that has stopped turning does not cut.)
  const turning = blade.kind === 'machine'
  if (turning && blade.av === 0) return
  if (o.kind !== 'shot') o.wear += (turning ? 14 : 5) * DT * felt(blade.matter, o.matter)
  else if (o.matter.hard < 0.35 && !o.shard) slice(g, o)
  if (turning && dice.roll() < 0.4) burst(g, x, y, 2, o.matter.hard > 0.5 ? SPARKS : [o.color, 0xffffff], 4)
}

/** A soft thing cut in two, the pieces thrown apart; too small to cut again, it is left be. */
function slice(g: Game, b: Body): void {
  if (!b.spec || g.time - b.cutAt < 0.35 || Math.min(b.hw, b.hh) < 0.13 || g.active.size > 9) return
  const wasActive = g.active.has(b.id)
  useUp(g, b)
  cue(g, 'slice', b.x, 0.9, b)
  const ang = Math.atan2(b.vy, b.vx) + Math.PI / 2
  for (const side of [1, -1]) {
    const c = remake(g, b, b.x + Math.cos(ang) * side * b.hw * 0.5, b.y + Math.sin(ang) * side * b.hh * 0.5, b.scale * 0.72)
    if (!c) continue
    if (!wasActive) g.active.delete(c.id)
    c.vx = b.vx * 0.6 + Math.cos(ang) * side * 2.5
    c.vy = b.vy * 0.6 + Math.sin(ang) * side * 2.5
    c.av = side * 6
    c.cutAt = g.time
    c.spent = b.spent
  }
  burst(g, b.x, b.y, 10, [b.color, 0xffffff], 4)
  setBanner(g, 'Sliced!', 25)
}

// ---------------------------------------------------------------------------
// Barriers

export type Barrier = 'web' | 'slime' | 'thorn' | 'crystal' | 'glacier' | 'field'

/** A barrier w by h, fixed where it stands with its foot at `bottom`: nothing moves it, and only what it gives way to is the end of it. */
export function barrier(g: Game, mat: Barrier, cx: number, bottom: number, w: number, h: number): Body {
  const row: MaterialRow = MATERIALS[mat]
  const b = makeBody(g, 'block', mat, cx, bottom + h / 2, w, h, Infinity, row.friction, row.color)
  b.strength = row.strength
  b.matter = row.matter
  b.bounce = row.bounce ?? b.bounce
  b.anchored = true

  return b
}

/** The row of a block's material, if it has one. */
export function rowOf(b: Body): MaterialRow | null {
  return b.kind === 'block' ? ((MATERIALS as Record<string, MaterialRow>)[b.mat] ?? null) : null
}

/** Whether nothing gets through a thing by force, however keen or fast. */
export function adamant(b: Body): boolean {
  return b.anchored && rowOf(b)?.adamant === true
}

/** Whether one of a pair is a barrier the other goes into: one that holds what is in it, or lets by what is soft. */
export function letsIn(A: Body, B: Body): boolean {
  if (!A.anchored && !B.anchored) return false
  const [v, o] = A.anchored ? [A, B] : [B, A]
  const row = rowOf(v)
  if (!row) return false
  // Frozen, it is as solid as anything, but for what was in it when it froze.
  if (row.snare) return v.frost <= 0 || touches(v, o.x, o.y, 0)

  return row.lets !== undefined && o.frost <= 0 && o.matter.hard < row.lets
}

/**
 * A step of the barriers that things go into: what is in one is held in it,
 * whatever its weight, unless it has an edge to cut a way with; and the two
 * trade what they give off, as things that touch do.
 */
export function stepBarriers(g: Game): void {
  if (g.steeped.length > 0) g.steeped = []
  for (const v of g.bodies) {
    if (!v.anchored || v.dead) continue
    // (Shoved, it does not budge.)
    v.vx = 0
    v.vy = 0
    v.av = 0
    const row = rowOf(v)
    if (!row || (!row.snare && row.lets === undefined)) continue
    for (const o of g.bodies) {
      if (o.invMass === 0 || o.dead || o.ghost > 0 || o.under > 0) continue
      const reach = v.r + o.r
      const dx = o.x - v.x
      const dy = o.y - v.y
      if (dx * dx + dy * dy > reach * reach || !letsIn(v, o) || collide(v, o).length === 0) continue
      g.steeped.push([v, o])
      trade(g, v, o)
      if (row.snare) snared(g, v, o, row)
    }
  }
}

/** A step of a thing in what holds it. */
function snared(g: Game, v: Body, o: Body, row: MaterialRow): void {
  const sp = Math.hypot(o.vx, o.vy)
  if (o.drill > 0) return
  if (row.cuts !== undefined && sp > 2 && edgeOf(o) >= row.cuts) {
    v.wear = Infinity
    cue(g, 'slice', o.x, 0.8, o)

    return
  }
  const k = 1 - Math.exp(-(row.snare ?? 0) * DT)
  o.vx -= o.vx * k
  o.vy -= (o.vy + (row.sinks ?? 0)) * k
  o.av -= o.av * k
  o.noGravity = Math.max(o.noGravity, DT * 1.5)
  if (o.kind === 'shot' && sp > 4) {
    o.hit = Math.max(o.hit, 0.3)
    // Something wet takes it with a squelch, something stretchy with a twang.
    cue(g, v.matter.wet > 0.3 ? 'squelch' : 'boing', o.x, 0.6, o)
    burst(g, o.x, o.y, 3, [v.color, 0xffffff], 3)
  }
}

/** What two things, one in the other, give each other: more than by touching, being all round each other. */
function trade(g: Game, v: Body, o: Body): void {
  const fromO = givesOff(o)
  if (fromO) expose(g, v, fromO, DT * 2)
  const fromV = givesOff(v)
  if (fromV) expose(g, o, fromV, DT)
  if (!o.carries) return
  // What it had taken up, it lets go of in here.
  if (o.carries.wet > 0) expose(g, v, { heat: 0, wet: 1, acid: 0 }, DT * 4)
  if (o.carries.electric > 0) {
    shockFrom(g, v, o.carries.electric, 0.45, false, linksOf(g))
    o.carries = o.carries.wet > 0 ? { ...o.carries, electric: 0 } : null
  }
}

/** What an exposure does to a barrier beyond what it does to anything: heat eats into one that thaws, heat or cold that comes on at once cracks one that strains, water undoes one that shorts, and acid clings, and goes on eating. */
export function strain(b: Body, e: { heat: number; wet: number; acid: number }, dose: number): void {
  const row = rowOf(b)
  if (!row) return
  if (e.acid > 0.2 && b.matter.dissolves > 0.3) b.corrode = Math.max(b.corrode, 1.5 + 3.5 * e.acid)
  if (row.thaws) b.decay += row.thaws * Math.max(0, e.heat - 0.3) * dose
  if (row.strains) b.decay += row.strains * Math.max(0, Math.abs(e.heat) - 0.3) * dose
  if (row.shorts && e.wet > 0.2) b.decay += row.shorts * e.wet * dose
}

/** Broken, what is strung as tight as crystal flies apart: its pieces, all edges, cut what is near on either side and has no cover. */
export function flyApart(g: Game, b: Body): void {
  const far = rowOf(b)?.bursts
  if (!far) return
  const keen: Matter = { ...b.matter, sharp: 0.9 }
  for (const o of g.bodies) {
    if (o === b || o.dead || o.kind === 'shot' || o.invMass === 0) continue
    // From the nearest there was of it.
    const x = Math.max(b.x - b.hw, Math.min(b.x + b.hw, o.x))
    const y = Math.max(b.y - b.hh, Math.min(b.y + b.hh, o.y))
    const d = Math.hypot(o.x - x, o.y - y)
    if (d < far && !covered(g, x, y, o)) o.wear += 2.2 * (1 - d / far) * felt(keen, o.matter)
  }
  for (let i = 0; i < 18; i++) {
    const way = i % 2 ? 1 : -1
    particle(g, 'chunk', b.x + way * b.hw, b.y + (dice.roll() - 0.5) * b.hh * 2, way * (3 + dice.roll() * 6), dice.roll() * 4 - 1, 0.7, i % 3 ? b.color : 0xffffff, 0.1 + dice.roll() * 0.12, (dice.roll() - 0.5) * 24)
  }
  ring(g, b.x, b.y, far, 0xffffff, 0.3)
}

/** A shock through a barrier: the end of one that shorts. */
export function shorted(b: Body, power: number, dose: number): void {
  b.decay += (rowOf(b)?.shorts ?? 0) * power * dose
}
