// What things do of themselves: what a shot does once it has landed, the bugs
// it draws or drives off, the noise it makes, the light it gives, what it
// takes up and lets go of, and what the elements make of it. All of it laws
// over the Forge's numbers; nothing here asks what a thing is called.
//
// Pure, like engine.ts, which calls this every step of a turn, and which this
// calls back into.

import {
  DT,
  GRAVITY,
  LIVE,
  MATERIALS,
  WATER,
  WORLD_W,
  able,
  around,
  burst,
  call,
  clearWay,
  conductance,
  cue,
  dice,
  elementColor,
  elementParticle,
  elementSound,
  expose,
  felt,
  givesOff,
  isRock,
  isWet,
  linksOf,
  matterOf,
  parseColor,
  particle,
  puff,
  remake,
  ring,
  setBanner,
  settingsOf,
  shockFrom,
  shove,
  standing,
  touches,
  useUp,
  visible,
  wash,
  weigh,
  wrap,
  turnMove,
  type After,
  type Body,
  type Game,
  type Matter,
  type ShotSpec,
  type State,
} from './engine'
import { rowOf } from './world'

/** Seconds a thing is about after it has landed: what it does, and what it draws, is over by then. */
export const STIR = 5

/** The same of a piece or a copy of one: the smaller it is, the sooner it is done. */
export const stirOf = (b: Body) => STIR * Math.min(1, b.scale)

/**
 * How loud or how bright a thing is, or how it draws bugs, as it is now: a
 * piece or a copy the fainter the smaller it is, and what has grown the
 * stronger.
 */
function rated(b: Body, what: 'loud' | 'bright' | 'lure'): number {
  return Math.max(-1, Math.min(1, (b.spec?.[what] ?? 0) * Math.min(1.5, b.scale)))
}

/** What draws or drives bugs less than this, they do not notice. */
const DRAWS = 0.15

/** How long what draws bugs, or drives them, goes on doing so from where it went, once there is no more of it. */
const LINGER = 4

/** What is left of a thing: where, how it draws bugs or drives them, and until when. */
export type Smear = { x: number; y: number; lure: number; until: number }

/** Gone off, or burst: a smear of it on what is under it, which bugs love, or fear, as they did all of it. */
export function smear(g: Game, b: Body): void {
  const lure = rated(b, 'lure')
  if (Math.abs(lure) < DRAWS) return
  let y = b.y
  while (y > 0.3 && !g.bodies.some(o => !o.dead && o.kind !== 'shot' && o.kind !== 'bug' && touches(o, b.x, y, 0.1))) y -= 0.2
  g.smears.push({ x: b.x, y, lure, until: g.time + LINGER })
}

/** Something a body touches: what, and which way from it to the body. */
type Touch = { o: Body; nx: number; ny: number }

/** What each shot touches now, but the other shots of its own turn. */
function touchesOf(g: Game): Map<Body, Touch[]> {
  const out = new Map<Body, Touch[]>()
  const add = (b: Body, o: Body, nx: number, ny: number) => {
    if (b.kind !== 'shot' || b.dead || o.dead || (o.kind === 'shot' && g.active.has(o.id))) return
    const list = out.get(b)
    if (list) list.push({ o, nx, ny })
    else out.set(b, [{ o, nx, ny }])
  }
  for (const arb of g.arbiters.values()) {
    const c = arb.cs[0]
    if (!c) continue
    add(arb.b, arb.a, c.nx, c.ny)
    add(arb.a, arb.b, -c.nx, -c.ny)
  }

  return out
}

/** A step of what everything about does of itself. */
export function stepNature(g: Game): void {
  const met = touchesOf(g)
  let drawing = false
  for (const b of [...g.bodies]) {
    if (b.kind !== 'shot' || b.dead) continue
    if (b.turning) {
      const state = b.turning
      b.turning = ''
      if (turnInto(g, b, state)) continue
    }
    if (!b.spec || b.shard) continue
    const at = met.get(b) ?? []
    hold(g, b, at)
    if (!g.active.has(b.id)) continue
    const loud = rated(b, 'loud')
    // Heard as it strikes: by how fast it was going, not by how heavy it is.
    if (loud > 0.1 && b.hit * b.invMass > 1.5 && g.time - b.heard > 0.35) {
      b.heard = g.time
      noise(g, b.x, b.y, loud)
      call(g, b, loud)
    }
    if (b.landed < 0) {
      if (at.length === 0) continue
      land(g, b)
    }
    smother(g, b, at)
    if ((b.stir <= 0 && b.under === 0) || b.dead) continue
    b.stir = Math.max(0, b.stir - DT)
    b.rest = Math.max(0, b.rest - DT)
    if (b.under > 0) {
      // Whatever becomes of it down there, and however late it is, it comes up again.
      tunnel(g, b)
      g.astir = g.time
      continue
    }
    goAbout(g, b, b.spec.after ?? 'rest', at)
    if (Math.abs(rated(b, 'lure')) >= DRAWS) drawing = true
  }
  if (g.smears.length > 0) g.smears = g.smears.filter(s => s.until > g.time)
  drawBugs(g, drawing)
}

/** Whether something is still going about, or drawing or driving off bugs: the turn waits for it. */
export function stirring(g: Game): boolean {
  return g.time - g.astir < 0.1
}

/** It has struck something: from now on it is about, for a while. */
export function land(g: Game, b: Body): void {
  b.landed = g.time
  b.stir = stirOf(b)
  if (Math.abs(b.vx) > 0.5) b.face = b.vx < 0 ? -1 : 1
  b.pace = paced(Math.abs(b.vx))
  if (b.spec?.after === 'splash') splat(g, b)
}

// ---------------------------------------------------------------------------
// Going about

/** What moves a thing along, by what it does after it lands. */
function goAbout(g: Game, b: Body, after: After, at: Touch[]): void {
  if (after === 'rest' || after === 'splash') return
  // Frozen stiff, stuck fast, or with nothing left to go after, it stays where it is.
  if (b.frost > 0 || b.stuck) return
  const prey = preyOf(g, b)
  if (!prey && after !== 'roll') return
  const up = at.some(t => t.ny > 0.6)
  g.astir = g.time
  // (What rolls only rolls: it goes after nothing, and what it does to what is in its way, its speed does.)
  if (after === 'roll') {
    rollOn(b, up)

    return
  }
  bite(g, b, at)
  const dx = prey!.x - b.x
  const dy = prey!.y - b.y
  const dir = Math.abs(dx) < 0.05 ? b.face : Math.sign(dx)
  b.face = dir
  // On its feet, whichever way up it fell.
  b.av += (-wrap(b.a) * 60 - b.av * 12) * DT
  if (at.some(t => t.o === prey)) {
    // It has it: it holds on until it is done with it.
    b.vx += (dir * 0.6 - b.vx) * Math.min(1, 10 * DT)

    return
  }
  const near = Math.abs(dx) < b.hw + prey!.hw + 0.7
  const walls = at.filter(t => t.nx * dir < -0.6).map(t => t.o)
  const wall = walls.length > 0
  const rested = b.rest
  // What stands in its way it springs over, or up on to, if it can reach the top of it.
  const ready = up && b.rest <= 0 && after !== 'flap' && after !== 'climb'
  const ahead = !ready ? [] : wall ? walls : after === 'hop' ? before(g, b, dir) : []
  const top = Math.max(0, ...ahead.map(o => heightOf(o, b, dir, wall ? 0.36 : 0.66)))
  // (Half a pace back from it, so as not to scrape up its side.)
  if (top > (after === 'hop' ? HOPS : 0) && top < LEAP) spring(b, -dir * 0.5, Math.sqrt(2 * -GRAVITY * (top + CLEARS)))
  else if (after === 'hop') {
    if (up && b.rest <= 0) spring(b, dir * Math.min(3.4, 0.8 + Math.abs(dx) * 0.9), Math.max(4.6, reachUp(dy)))
    else if (!up && !wall && b.vy < OVER && b.vx * dir < 1.5) b.vx += (dir * 2.5 - b.vx) * 6 * DT
    if (b.rest > rested) cue(g, 'boing', b.x, 0.3, b)
  } else if (after === 'flap') {
    flap(b, dx, dy, dir, up, wall)
    if (b.rest > rested) cue(g, 'whoosh', b.x, 0.25, b)
  } else if (after === 'burrow' && at.some(t => t.o.kind === 'ground' && !isRock(t.o) && t.ny > 0.6) && Math.abs(opening(g, b, prey!.x) - prey!.x) < Math.abs(dx) - 0.3) dig(g, b)
  else {
    // On foot: what prowls, what climbs, and what burrows, until it finds earth to go down in that brings it nearer.
    if (after === 'climb' && wall) {
      // Pressed to it no harder than it takes to hold on.
      b.vy = 2.8
      b.vx = dir * 0.4
      b.noGravity = DT * 1.5

      return
    }
    // In the air it leans the way it means to go, once it is as high as it meant to get, and not against a wall, which would hold it back.
    if (up || after === 'climb' || (!wall && b.vy < OVER && b.vx * dir < 2.5)) b.vx += (dir * 2.5 - b.vx) * Math.min(1, (up ? 22 : 6) * DT)
    if (up && b.rest <= 0 && near) spring(b, dir * Math.min(4.5, 1.5 + Math.abs(dx) * 2), Math.max(2.6, reachUp(dy)))
  }
}

/** What is no higher than this, a hop takes as it goes. */
const HOPS = 0.8
/** How high a thing on foot springs. */
const LEAP = 1.9
/** How far over what it springs over it gets, and how fast it is still rising as it comes level with the top. */
const CLEARS = 0.6
const OVER = 3.2

/** How far over the feet of `b` what stands before it reaches, as high as it is within a stride: a thin wall is a wall as well. */
function heightOf(o: Body, b: Body, dir: number, stride: number): number {
  let top = 0
  // (From well within its own width on: tipped, it is not as far across at its foot.)
  for (let off = b.hw * -0.6; off < stride; off += 0.12) {
    for (let y = top + 0.1; y < LEAP + 0.25; y += 0.1) if (touches(o, b.x + dir * (b.hw + off), b.y - b.hh + y, 0.02)) top = y
  }

  return top
}

/** What stands before it, within the length of a hop. */
function before(g: Game, b: Body, dir: number): Body[] {
  const y = b.y - b.hh + 0.35

  return g.bodies.filter(o => !o.dead && o !== b && o.kind !== 'shot' && o.kind !== 'bug' && o.ghost <= 0 && [0.1, 0.35, 0.6].some(off => touches(o, b.x + dir * (b.hw + off), y, 0.05)))
}

/** The leap that reaches something `dy` over it, as far as anything leaps. */
function reachUp(dy: number): number {
  return dy > 0.3 ? Math.min(6, Math.sqrt(2 * -GRAVITY * (dy + 0.35))) : 0
}

/** Off the ground, at these speeds, and not again for a moment. */
function spring(b: Body, vx: number, vy: number): void {
  b.vx = vx
  b.vy = Math.max(b.vy, vy)
  b.rest = 0.45
}

/** How much of a bug as soft as it is a thing gets through in a second, holding on to it. */
const BITE = 0.9

/**
 * The bug it goes after: the one it would soonest be done with, by the way
 * there (those on its own level sooner than those above or below) and by
 * how long it would have to hold on to it: steel all but forever, and one
 * of the biggest that has taken its break this turn, for nothing.
 */
function preyOf(g: Game, b: Body): Body | null {
  let best: Body | null = null
  let least = Infinity
  for (const o of g.bodies) {
    if (o.kind !== 'bug' || o.dead) continue
    const way = (Math.abs(o.x - b.x) + 1.8 * Math.abs(o.y - b.y)) / 2.5
    const hold = o.guard ? Infinity : (o.strength - o.wear) / (BITE * felt(b.matter, o.matter))
    const secs = way + Math.min(4 * STIR, Math.max(0, hold))
    if (secs < least) {
      least = secs
      best = o
    }
  }

  return best
}

/** What goes about harms what lives where it touches it: the harder and keener against it, the sooner. */
function bite(g: Game, b: Body, at: Touch[]): void {
  for (const t of at) {
    if (t.o.kind !== 'bug') continue
    t.o.wear += BITE * DT * felt(b.matter, t.o.matter)
    if (dice.roll() < 0.12) burst(g, (b.x + t.o.x) / 2, (b.y + t.o.y) / 2, 2, [0xffffff, t.o.color], 3)
  }
}

/** Seconds a bug lasts with something as soft as can be lying on all of it. */
const BREATH = 1.2

/** What is soft and lies on a bug smothers it: the softer, and the more of the bug it covers, the sooner. A shell is no help, and nothing gets out from under it. */
function smother(g: Game, b: Body, at: Touch[]): void {
  const soft = b.frost > 0 ? 0 : 1 - b.matter.hard / SPONGE
  if (soft <= 0) return
  for (const { o, ny } of at) {
    const k = soft * Math.min(1, b.r / o.r)
    if (o.kind !== 'bug' || o.dead || o.guard || ny < 0.4 || k < 0.3) continue
    o.decay += (k * DT) / BREATH
    g.astir = g.time
    if (dice.roll() < 0.08) puff(g, o.x + (dice.roll() < 0.5 ? -1 : 1) * o.hw, o.y - o.hh * 0.5, 1, 0xffffff, 0.2, 0.25, 0.5)
  }
}

/** How fast a thing going at `v` rolls on: slowly enough, at the least, to nudge rather than crush. */
const paced = (v: number) => Math.min(4.2, Math.max(0.6, v))

/** On and on the way it was going, turning as it goes: the ground does not slow it, and what it runs into takes its speed from it for good. */
function rollOn(b: Body, up: boolean): void {
  if (!up) return
  const now = b.vx * b.face
  if (now > b.pace || now < b.pace - 0.25) b.pace = paced(now)
  const v = b.face * Math.max(now, b.pace)
  b.vx = v
  b.av += (-v / Math.max(0.15, b.r) - b.av) * Math.min(1, 10 * DT)
}

/** Up in flutters and across to over its prey, then down on it. */
function flap(b: Body, dx: number, dy: number, dir: number, up: boolean, walled: boolean): void {
  const over = Math.abs(dx) < 0.45
  b.vx += ((over ? 0 : dir * 2.6) - b.vx) * Math.min(1, 5 * DT)
  // Over it, it folds up and drops.
  if (over && dy < 0 && !up) return
  if (b.rest > 0) return
  const high = -dy > 1.7 && !walled
  if (!high) b.vy = Math.max(b.vy, 0) * 0.3 + (walled ? 4 : 3.1)
  b.rest = 0.32
}

// Underground.

/** Down into the earth it stands on, throwing it up. */
function dig(g: Game, b: Body): void {
  b.under = 1
  b.rest = 0
  cue(g, 'drill', b.x, 0.45, b)
  puff(g, b.x, 0.2, 5, 0x8a7a66, b.hw + 0.4, 0.4, 1.8)
}

/** How many times its own weight what burrows can heave up as it comes out. */
const HEAVES = 3

/** Whether there is rock over `x`, or anything else too heavy to heave up: no way up for `b` there. */
function capped(g: Game, b: Body, x: number): boolean {
  return x < 0.5 || x > WORLD_W - 0.5 || g.bodies.some(o => !o.dead && o !== b && o.mat !== 'ground' && o.kind !== 'bug' && o.mass > HEAVES * b.mass && touches(o, x, b.hh, b.r))
}

/** The place nearest `x` where it can come up, no rock over it; of two as near, the one on its own side. */
function opening(g: Game, b: Body, x: number): number {
  const side = b.x < x ? -1 : 1
  for (let d = 0; d < WORLD_W; d += 0.15) {
    for (const s of [side, -side]) if (!capped(g, b, x + s * d)) return x + s * d
  }

  return b.x
}

/** Along under the ground to beneath its prey, then up through what stands there. */
function tunnel(g: Game, b: Body): void {
  b.noGravity = DT * 1.5
  if (b.under === 2) {
    // Coming up: out of the ground, it is as solid as before. What lies on it there only slows it.
    b.vy = Math.max(b.vy, 3)
    if (b.y > b.hh) {
      b.under = 0
      b.rest = 0.6
    }

    return
  }
  const prey = b.stir < 0.5 ? null : preyOf(g, b)
  const deep = -b.r - 0.15
  b.vy = b.y > deep + 0.05 ? -5 : 0
  b.av *= 0.8
  b.a -= wrap(b.a) * 0.1
  // Under its bug, or as near it as the earth is open; and with its time up, wherever it can come up soonest.
  const dx = opening(g, b, prey ? prey.x : b.x) - b.x
  if (Math.abs(dx) > 0.05) b.face = Math.sign(dx)
  if (Math.abs(dx) < 0.15 && b.y <= deep + 0.1) {
    b.under = 2
    b.vx = 0
    b.vy = 8.5
    // Up it comes, earth and all.
    cue(g, 'quake', b.x, 0.5, b)
    puff(g, b.x, 0.2, 6, 0x8a7a66, b.hw * 2 + 0.6, 0.45, 2.4)
    // The earth it throws up throws what stands on it.
    for (const o of around(g, b.x, 0.2, 1.3 + b.hw, b)) {
      shove(o.b, o.ux * 0.4, 1, 5 * o.f, 5)
      if (o.b.kind !== 'shot') o.b.hit += 1.6 * o.f
    }

    return
  }
  b.vx = b.face * 3.6
  b.stir = Math.max(b.stir, 0.1)
  if (dice.roll() < 0.35) puff(g, b.x, 0.12, 1, 0x8a7a66, b.hw + 0.3, 0.28, 0.9)
}

/** Burst on what it struck: what it is, or water where that is nothing, over all near it. */
function splat(g: Game, b: Body): void {
  const own = givesOff(b)
  const gives: Matter = own || b.matter.electric >= LIVE ? b.matter : WATER
  const R = 1.4 + Math.min(1.6, b.r * 1.6)
  cue(g, elementSound(gives, 'splash'), b.x, 0.8, b)
  for (const o of around(g, b.x, b.y, R, b)) wash(g, gives, o.b, 0.5 + 0.7 * o.f)
  const c = elementColor(gives, visible(b.color))
  ring(g, b.x, b.y, R, c, 0.4)
  for (let i = 0; i < 14; i++) {
    const a = Math.PI * (0.05 + (0.9 * i) / 13)
    particle(g, elementParticle(gives), b.x, b.y, Math.cos(a) * R * 2.2, Math.sin(a) * R * 1.8 + 1, 0.55, i % 3 ? c : 0xffffff, 0.14)
  }
}

// ---------------------------------------------------------------------------
// Bugs drawn, and driven

/** How far off a thing is noticed by what it draws or scares. */
function pull(lure: number): number {
  return 3 + 5 * Math.abs(lure)
}

/** A step of the bugs answering what is about: walking to what draws them or from what scares them, and what flies, to the light. */
function drawBugs(g: Game, drawing: boolean): void {
  const about = g.bodies.filter(b => b.kind === 'shot' && !b.dead && b.spec && !b.shard && g.active.has(b.id))
  const lures: Pull[] = g.smears.map(s => ({ ...s, hw: 0.2 }))
  if (drawing) for (const b of about) if (b.stir > 0 && b.landed >= 0 && Math.abs(rated(b, 'lure')) >= DRAWS) lures.push({ x: b.x, y: b.y, lure: rated(b, 'lure'), hw: b.hw })
  const lamps = about.filter(b => rated(b, 'bright') >= 0.35 && (b.landed < 0 || b.stir > 0))
  for (const c of g.bodies) {
    if (c.kind !== 'bug' || c.dead) continue
    c.toward = null
    c.gait = Math.max(0, c.gait - 8 * DT)
    if (!able(c)) continue
    // One of the biggest that has taken its break has had enough of whatever is about: it goes back to where it lives.
    if (c.guard && c.lift <= 0) {
      const back = c.homeX - c.x
      if ((c.stir -= DT) <= 0 || Math.abs(back) < 0.15 || Math.abs(c.y - c.homeY) > 1.5) continue
      if (standing(g, c) && !upAgainst(g, c, Math.sign(back))) stride(c, Math.sign(back) * 4.5)
      g.astir = g.time
      continue
    }
    const s = strongest(lures, c)
    if (c.lift > 0) {
      const lamp = s ? null : brightest(g, lamps, c)
      const to = s ?? lamp
      if (!to) continue
      const away = s !== null && s.lure < 0
      c.toward = away ? { x: c.x + Math.sign(c.x - to.x || 1) * 3, y: c.y + 1 } : { x: to.x, y: to.y }
      if (s) feel(g, c, !away)
      if (Math.hypot(to.x - c.x, to.y - c.y) > 0.9) g.astir = g.time
      continue
    }
    if (!s) continue
    const lure = s.lure
    const dx = s.x - c.x
    feel(g, c, lure > 0)
    if (lure > 0 && Math.abs(dx) < c.hw + s.hw + 0.05) continue
    if (!standing(g, c)) {
      g.astir = g.time
      continue
    }
    const way = Math.sign(dx || 1) * Math.sign(lure)
    // Up against something, it goes no farther.
    if (upAgainst(g, c, way)) continue
    stride(c, way * (1.2 + 0.9 * Math.abs(lure)))
    g.astir = g.time
  }
}

/** What a bug feels about what it has noticed shows over its head: a heart, or a fright. */
function feel(g: Game, c: Body, loves: boolean): void {
  if (g.time - c.told < 0.45) return
  c.told = g.time
  particle(g, loves ? 'heart' : 'fright', c.x + (dice.roll() - 0.5) * 0.3, c.y + c.hh + 0.25, (dice.roll() - 0.5) * 0.5, 1, 0.9, loves ? 0xff5c8a : 0xffe066, 0.3)
}

/** Whether something is in a bug's way, going right (1) or left (-1). */
function upAgainst(g: Game, c: Body, way: number): boolean {
  for (const arb of g.arbiters.values()) {
    if (arb.a !== c && arb.b !== c) continue
    for (const at of arb.cs) if (at.nx * (arb.b === c ? 1 : -1) * way < -0.6) return true
  }

  return false
}

/** A bug on its feet walks at `v`, the bigger the slower. */
function stride(c: Body, v: number): void {
  const pace = v * Math.max(0.35, Math.min(1, 1.25 - 0.25 * c.mass))
  c.vx += (pace - c.vx) * Math.min(1, 16 * DT)
  c.gait = Math.abs(pace)
}

/** What draws or drives bugs: from where, how hard, and how wide it is. */
type Pull = { x: number; y: number; lure: number; hw: number }

/** Of what draws or drives bugs, the one that does so hardest where `c` is, if any does. */
function strongest(lures: Pull[], c: Body): Pull | null {
  let best: Pull | null = null
  let most = 0
  for (const s of lures) {
    const lure = Math.abs(s.lure)
    const f = lure * (1 - Math.hypot(s.x - c.x, s.y - c.y) / pull(lure))
    if (f > most) {
      most = f
      best = s
    }
  }

  return best
}

/** The light that draws `c`: the brightest in sight of it. */
function brightest(g: Game, lamps: Body[], c: Body): Body | null {
  let best: Body | null = null
  let most = 0.2
  for (const s of lamps) {
    const f = glow(g, s.x, s.y, rated(s, 'bright'), c.x, c.y, s)
    if (f > most) {
      most = f
      best = s
    }
  }

  return best
}

// ---------------------------------------------------------------------------
// Light and noise

/** What stops light: all that stands but what is clear, and what is in the air. */
function shades(o: Body): boolean {
  if (o.kind === 'block') return !(MATERIALS as Record<string, { clear?: boolean }>)[o.mat]?.clear

  return isRock(o) || o.kind === 'machine'
}

/** The light at x, y of something this bright at sx, sy: less with distance, and none past what stops it. */
function glow(g: Game, sx: number, sy: number, bright: number, x: number, y: number, source?: Body): number {
  const d = Math.hypot(x - sx, y - sy)
  const f = bright * (1 - d / (3 + 9 * bright))
  if (f <= 0) return 0

  return clearWay(g, sx, sy, x, y, o => o !== source && shades(o) && !touches(o, x, y, 0.05)) ? f : 0
}

/** How light it is at x, y, from 0 to 1, by what shines there: bright things, whatever burns, a bolt, a blast. */
export function lightAt(g: Game, x: number, y: number): number {
  let most = 0
  const shine = (sx: number, sy: number, bright: number, source?: Body) => {
    // (Nothing dimmer than what is there already is worth the look.)
    if (bright > most) most = Math.max(most, glow(g, sx, sy, bright, x, y, source))
  }
  for (const b of g.bodies) {
    if (b.dead) continue
    const own = b.kind === 'shot' ? rated(b, 'bright') : 0
    const bright = Math.max(own, b.fire > 0 ? 0.6 : 0, b.aura > 0 && b.auraBy ? Math.max(b.auraBy.gives.electric, b.auraBy.gives.heat) * 0.9 : 0)
    if (bright > 0.05) shine(b.x, b.y, bright, b)
  }
  for (const fx of g.effects) {
    if (fx.kind === 'bolt') shine(fx.x2 ?? fx.x, (fx.y2 ?? fx.y) + 0.2, 1)
    else if (fx.kind === 'blast' && fx.t < 0.15) shine(fx.x, fx.y, 0.9)
  }

  return Math.min(1, most)
}

/** No louder than this, a noise is a knock, and cracks nothing. */
const CLUNK = 0.35

/** How far a noise this loud carries. */
export function earshot(loud: number): number {
  return 2 + 8 * loud
}

/** The color sound is seen in, spreading. */
const SOUND = 0xffe9b8

/**
 * A noise at x, y: bugs in earshot jump, away from it, the nearer the higher;
 * and what is hard and thin, or frozen, rings with it, and cracks if it is
 * loud enough (`rings`: a blast's roar does not, having shaken it already).
 */
export function noise(g: Game, x: number, y: number, loud: number, rings = true): void {
  if (loud <= 0.02) return
  const R = earshot(loud)
  g.heard.push({ x, y, loud, at: g.time })
  // (Seen once where several sound together.)
  if (rings && !g.effects.some(e => e.color === SOUND && e.t < 0.25 && Math.hypot(e.x - x, e.y - y) < 1.5)) for (const k of [1, 0.6]) ring(g, x, y, R * 0.55 * k, SOUND, 0.3 + 0.25 * k)
  const crack = rings ? Math.max(0, loud - 0.4) / 0.6 : 0
  for (const b of g.bodies) {
    if (b.dead || b.kind === 'ground' || b.kind === 'shot') continue
    const dx = b.x - x
    const f = 1 - Math.hypot(dx, b.y - y) / R
    if (f <= 0) continue
    if (b.kind === 'bug') {
      if (!able(b)) {
        if (b.frost > 0) b.hit += 4.5 * crack * f
        continue
      }
      // Off its feet, it has nothing to jump off, unless it has wings.
      if (!b.kin?.fly && !standing(g, b)) continue
      const away = Math.sign(dx || 1)
      b.vy = Math.max(b.vy, (1 + 2.2 * loud) * Math.sqrt(f))
      b.vx = away * Math.max(away * b.vx, (0.4 + 1.6 * loud) * f)
    } else if (b.anchored) b.decay += (Math.max(0, loud - CLUNK) / (1 - CLUNK)) * f * (rowOf(b)?.rings ?? 0)
    else if (crack > 0) b.hit += 4.5 * crack * f * ringing(b)
  }
}

/** How a thing rings with a noise: what is hard and thin, and what is frozen, and nothing else. */
function ringing(b: Body): number {
  if (b.frost > 0) return 1

  return Math.min(1, Math.max(0, (b.matter.hard - 0.45) * 3)) * Math.max(0, 1 - b.strength / 6)
}

// ---------------------------------------------------------------------------
// What it takes up, and what the elements make of it

/** Below this hard, a thing soaks water up rather than shed it. */
const SPONGE = 0.35

/** How fast something soaked has to be dashed against bare ground, in m/s, for that to wring it out: what it only slides along or drops on does not. */
const DASHED = 8

/** A step of what a shot has taken up: water into what is soft, a charge into what conducts; and let go of, as it runs into something. */
function hold(g: Game, b: Body, at: Touch[]): void {
  const m = b.carries
  if (m && at.length > 0 && (m.electric > 0 || at.some(t => t.o.kind !== 'ground') || b.hit * b.invMass > DASHED)) {
    b.carries = null
    if (m.wet > 0) {
      // Wrung out over all near where it struck, the farther the more it held, it is as light as it was.
      const held = Math.sqrt(b.area * (1 - b.matter.hard))
      const reach = b.r + 0.4 + 1.3 * held
      weigh(b, 1 / soakedWeight(b))
      b.soak = 0
      cue(g, 'squelch', b.x, 0.7, b)
      for (const o of around(g, b.x, b.y, reach, b)) wash(g, { ...m, electric: 0 }, o.b, 0.3 + 0.5 * held)
      ring(g, b.x, b.y, reach, 0x9fdcff, 0.35)
      for (let i = 0; i < 8; i++) particle(g, 'spark', b.x, b.y, (dice.roll() - 0.5) * 4 * reach, 1 + dice.roll() * 3, 0.5, i % 2 ? 0x5fc8ff : 0xd8f2ff, 0.12)
    }
    if (m.electric > 0) {
      const links = linksOf(g)
      for (const t of at) if (t.o.kind !== 'ground') shockFrom(g, t.o, m.electric, 0.45, false, links)
      burst(g, b.x, b.y, 8, [0xfff27a, 0xffffff], 4)
      cue(g, 'zap', b.x, 0.7, b)
    }
  }
  const charge = b.jolted
  b.jolted = 0
  if (at.length > 0) return
  // (What is wet by nature has no room for more; what the soaking itself made wet is full of it.)
  if (b.soak > 0 && !(b.carries && b.carries.wet > 0) && b.matter.hard < SPONGE && (b.matter.wet < 0.3 || b.turned.includes('w'))) {
    b.carries = matterOf({ ...(b.carries ?? {}), wet: 1, hard: 0 })
    weigh(b, soakedWeight(b))
  }
  if (charge >= LIVE && conductance(b) >= 0.5) b.carries = matterOf({ ...(b.carries ?? { wet: 0 }), electric: Math.max(charge, b.carries?.electric ?? 0), hard: 0 })
  // Dripping, or crackling, as it goes.
  if (b.carries && dice.roll() < 0.12) {
    const wet = b.carries.wet > 0
    particle(g, 'spark', b.x + (dice.roll() - 0.5) * b.hw, b.y - b.hh * 0.5, b.vx * 0.3, wet ? -1 : dice.roll() * 2, 0.4, wet ? 0x5fc8ff : 0xfff27a, 0.09)
  }
}

/** How many times its dry weight a thing weighs, soaked: the softer, and the lighter it was, the more. */
function soakedWeight(b: Body): number {
  return 1 + (0.4 + 1.2 / (1 + (b.spec?.density ?? 1) * 2)) * (1 - b.matter.hard)
}

/** The biggest and the smallest a thing gets, in meters. */
const HUGE = 3.6
const TINY = 0.14

/**
 * What an element that has got the better of a thing makes of it, once for
 * each: another size, another weight, another stuff, by the Forge's word. It
 * goes on as it was going, faster if it is lighter now and slower if it is
 * heavier. Answers what it is now, or null if there is nothing to make.
 */
export function turnInto(g: Game, b: Body, state: State): Body | null {
  const spec = b.spec
  const turn = spec?.turns?.[state]
  if (!spec || !turn || b.dead || b.shard || b.turned.includes(state[0]!)) return null
  const longest = Math.max(spec.width, spec.height) * b.scale
  const thinnest = Math.min(spec.width, spec.height) * b.scale
  const k = Math.max(TINY / thinnest, Math.min(HUGE / longest, turn.scale))
  const now: ShotSpec = {
    ...spec,
    name: turn.name,
    density: Math.min(20, Math.max(0.03, spec.density * turn.density)),
    bounce: turn.bounce ?? spec.bounce,
    color: turn.color ?? spec.color,
    matter: turn.matter ?? spec.matter,
    after: turn.after ?? spec.after,
  }
  const wasActive = g.active.has(b.id)
  const c = remake(g, { ...b, spec: now }, b.x, b.y + (b.hh * (k - 1)) / 2, b.scale * k)
  if (!c) return null
  useUp(g, b)
  if (!wasActive) g.active.delete(c.id)
  c.matter = { ...matterOf({}), ...now.matter }
  c.bounce = now.bounce
  c.turned = b.turned + state[0]!
  c.under = b.under
  c.spent = b.spent
  if (turn.after) {
    c.stir = c.landed >= 0 ? stirOf(c) : 0
    if (turn.after === 'splash' && c.landed >= 0) splat(g, c)
  }
  const speed = Math.max(0.6, Math.min(1.6, b.mass / c.mass))
  c.vx = b.vx * speed
  c.vy = b.vy * speed
  c.av = b.av
  c.powerAt = g.frame
  const tint = visible(parseColor(now.color))
  burst(g, c.x, c.y, 14, [tint, 0xffffff], 4)
  ring(g, c.x, c.y, c.r + 0.6, tint, 0.35)
  cue(g, 'turn', c.x, 0.8, c)
  if (turn.move !== 'none') turnMove(g, c, turn.move, state[0]!)
  setBanner(g, `${turn.name}!`, 35)

  return c
}

/** Whether a thing is wet enough, or hot enough, to be told so: for the words under the game. */
export function stateWords(b: Body): string {
  if (b.frost > 0) return 'frozen'
  if (b.fire > 0) return 'alight'
  if (b.carries?.electric) return 'charged'

  return isWet(b) ? 'soaked' : ''
}
