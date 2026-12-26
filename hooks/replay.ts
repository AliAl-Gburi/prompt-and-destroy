// A shot, run ahead: the game ticked to the end of its turn at once, each
// tick recorded for the animation (vector.ts) and, while the shot's ability
// can still fire, kept whole, so a click mid-flight picks up from the moment
// the player saw.
//
// Pure, like engine.ts and vector.ts.

import type { Hand, Sounded } from '../types'
import { cloneGame, elementCode, isRock, nextPower, tick, TICK_MS, type Body, type Cue, type Game, type Pellet } from './engine'
import { BASE_VIEW, crackLevel, eatenLevel, heading, hudMarkup, useView, wordsMarkup, type PelletTrack, type Recording, type Running, type Track, type View } from './vector'
import { stopped, type Machine } from './world'

/** The longest a turn is recorded; the engine ends one after 14 seconds anyway. */
const MAX_TICKS = 400

export type Flight = {
  /** The game as it was at each tick of the recording, while a click can still change it. */
  snaps: Game[]
  rec: Recording
}

/** To the hundredth: as near as an ear needs. */
const near = (v: number) => Math.round(v * 100) / 100

/** A sound as it is handed on: from when, in ms after `from` by the game's time. */
function sounded(c: Cue, from: number): Sounded {
  return [Math.max(0, Math.round((c.at - from) * 1000)), c.sound, near(c.loud), near(c.x), near(c.size), near(c.hard), near(c.iron), near(c.glass)]
}

/** What has sounded in `g` since this was last asked, each from when after `from` by the game's time. */
export function gather(g: Game, from = g.time): Sounded[] {
  if (g.cues.length === 0) return []
  const out = g.cues.map(c => sounded(c, from))
  g.cues = []

  return out
}

/** Runs `g` to the end of its turn, recording each tick; `g` is left there. */
export function fly(g: Game, v: View = BASE_VIEW): Flight {
  // Its words are drawn as they will show, in the picture the flight is for.
  useView(v)
  const tracks = new Map<Body, Track>()
  const rounds = new Map<Pellet, PelletTrack>()
  const seen = new WeakSet<object>()
  const shot = g.bodies.find(b => b.kind === 'shot' && g.active.has(b.id))
  const rec: Recording = {
    ticks: 0,
    tracks: [],
    pellets: [],
    sparks: [],
    effects: [],
    path: [],
    joints: [],
    hud: [],
    words: [],
    ready: [],
    look: shot ? { x: shot.x, y: shot.y } : null,
    place: g.place,
    land: g.bodies.filter(isRock),
    clock: g.clock,
    zones: g.zones.map(z => ({ zone: { ...z }, still: [] })),
    machines: [],
    sensors: g.sensors.map(o => ({ sensor: { ...o }, on: o.on ? 0 : -1 })),
    cues: [],
  }
  const began = g.time
  const running = new Map<Machine, Running>()

  const capture = (t: number) => {
    rec.cues.push(...gather(g, began))
    const alive = new Set(g.bodies)
    for (const b of g.bodies) {
      if (b.kind === 'ground') continue
      let tr = tracks.get(b)
      if (!tr) {
        tr = { body: b, born: t, died: -1, poses: [], cracked: [-1, -1], eaten: [-1, -1], flash: -1, states: [], fell: -1, lives: b.lives, broke: -1 }
        tracks.set(b, tr)
        rec.tracks.push(tr)
      }
      // (What turns round and round goes on turning the way it was, past each whole turn.)
      const before = tr.poses[tr.poses.length - 1]
      const a = b.kind === 'machine' && before !== undefined ? b.a + Math.round((before - b.a) / (2 * Math.PI)) * 2 * Math.PI : b.a
      tr.poses.push(b.x, b.y, a)
      tr.states.push(elementCode(b))
      if (tr.fell < 0 && (b.kin?.fly ?? 0) > 0 && b.lift <= 0) tr.fell = t - tr.born
      if (tr.broke < 0 && b.lives < tr.lives) tr.broke = t - tr.born
      if (b.powerAt >= 0 && tr.flash < 0) tr.flash = t
      const level = b.kind === 'block' ? crackLevel(b) : 0
      if (level >= 1 && tr.cracked[0] < 0) tr.cracked[0] = t
      if (level >= 2 && tr.cracked[1] < 0) tr.cracked[1] = t
      const eaten = b.kind === 'block' ? eatenLevel(b) : 0
      if (eaten >= 1 && tr.eaten[0] < 0) tr.eaten[0] = t
      if (eaten >= 2 && tr.eaten[1] < 0) tr.eaten[1] = t
    }
    for (const tr of rec.tracks) if (tr.died < 0 && !alive.has(tr.body)) tr.died = t
    for (const m of g.machines) {
      const b = g.bodies.find(o => o.id === m.body)
      let r = running.get(m)
      if (!r) {
        const track = b && tracks.get(b)
        if (!track) continue
        r = { machine: { ...m }, track, steady: true, opened: m.opening ? 0 : -1, stops: [] }
        running.set(m, r)
        rec.machines.push(r)
      }
      const still = stopped(m, b)
      r.stops.push(still)
      if (r.opened < 0 && m.opening) r.opened = t
      // Held up, opening, or with something at work on it, it is drawn as it was tick by tick.
      if (still || m.late !== r.machine.late || m.open !== r.machine.open || r.track.states[r.track.states.length - 1]) r.steady = false
    }
    for (const r of rec.machines) if (r.track.died >= 0) r.steady = false
    for (const o of rec.zones) o.still.push(g.zones.find(z => z.id === o.zone.id)?.still ?? false)
    for (const o of rec.sensors) if (o.on < 0 && g.sensors.find(s => s.id === o.sensor.id)?.on) o.on = t
    for (const p of g.pellets) {
      let pt = rounds.get(p)
      if (!pt) {
        pt = { src: p, round: p.round, color: p.color, born: t, died: -1, heading: heading(p.vx, p.vy), poses: [] }
        rounds.set(p, pt)
        rec.pellets.push(pt)
      }
      pt.poses.push(p.x, p.y)
    }
    const flying = new Set(g.pellets)
    for (const pt of rec.pellets) if (pt.died < 0 && !flying.has(pt.src)) pt.died = t
    for (const p of g.particles) {
      if (seen.has(p)) continue
      seen.add(p)
      rec.sparks.push({ born: t, ...p })
    }
    for (const fx of g.effects) {
      if (seen.has(fx)) continue
      seen.add(fx)
      rec.effects.push({ born: t, fx: { ...fx } })
    }
    for (const j of g.joints) {
      // (A hinge is drawn by what it joins: a rope's eye.)
      if (j.hinge || seen.has(j)) continue
      seen.add(j)
      const tr = tracks.get(j.a)
      if (tr) rec.joints.push({ born: t, track: tr, x: j.lax, y: j.lay })
    }
    for (let i = rec.path.length; i < g.path.length; i++) rec.path.push({ x: g.path[i]!.x, y: g.path[i]!.y, born: t })
    rec.hud.push(hudMarkup(g))
    rec.words.push(wordsMarkup(g))
    const ready = g.phase === 'flying' && !g.abilityUsed && g.activeAbility !== 'none'
    const glowing = ready ? g.bodies.find(b => b.kind === 'shot' && g.active.has(b.id)) : undefined
    rec.ready.push(glowing ? (tracks.get(glowing) ?? null) : null)
  }

  const snaps: Game[] = []
  capture(0)
  let t = 0
  while (g.phase === 'flying' && t < MAX_TICKS) {
    // Only a ready ability makes a later moment worth resuming from.
    if (!g.abilityUsed && g.activeAbility !== 'none') snaps.push(cloneGame(g))
    tick(g)
    t++
    capture(t)
  }
  rec.ticks = t

  return { snaps, rec }
}

/** Which power a click fires over a flight, from which moment on each (in ms of its picture, which begins `skip` ms into the first tick). */
export function nextOver({ snaps, rec }: Flight, skip: number): Hand['next'] {
  const out: Hand['next'] = []
  for (let t = 0; t <= Math.min(snaps.length, rec.ticks); t++) {
    // (Past the last moment worth resuming from there is none left to fire.)
    const next = t < snaps.length ? nextPower(snaps[t]!) : 0
    if (out.at(-1)?.[1] !== next) out.push([Math.max(0, t * TICK_MS - skip), next])
  }

  return out
}
