// Looking a level over: as it opens, and left alone.
import { expect } from 'claude-code/testing'

import { WORLD_W, bugsLeft, newGame, settleNow, tick, type Body, type Game } from '../../hooks/engine'
import { idle, sweeps } from '../../hooks/world'

/** A level as it opens, and how far anything moved while it settled. */
export function opened(n: number): { g: Game; drift: number } {
  const g = newGame(n, 0)
  const start = new Map(g.bodies.map(b => [b.id, { x: b.x, y: b.y }]))
  settleNow(g)
  let drift = 0
  for (const b of g.bodies) {
    const s = start.get(b.id)
    if (b.kind !== 'ground' && b.kind !== 'machine' && s) drift = Math.max(drift, Math.hypot(b.x - s.x, b.y - s.y))
  }

  return { g, drift }
}

/** `g` left alone for `ticks`, whatever runs in it running. */
function left(g: Game, ticks: number): Game {
  for (let i = 0; i < ticks; i++) {
    g.phase = 'settling'
    g.phaseTime = 0
    tick(g)
  }
  g.phase = 'waiting'

  return g
}

/** Level `n` opens standing still, whole, with nothing in the way of what runs and nothing set going. */
export function opensWell(n: number): void {
  const { g, drift } = opened(n)
  const says = (ok: boolean, what: string) => expect(ok ? '' : `level ${n}: ${what}`).toBe('')
  says(g.phase === 'waiting', 'has not settled')
  says(drift < 0.15, `moved ${drift.toFixed(2)} m settling`)
  says(bugsLeft(g) >= 3, 'has too few bugs')
  says(g.shots >= 3 && g.shots <= 7, `gives ${g.shots} shots`)
  says(g.bodies.length <= 34, `holds ${g.bodies.length} things`)
  for (const b of g.bodies) {
    if (b.kind === 'ground' || b.kind === 'machine') continue
    says(!b.dead && b.x - b.hw > 10 && b.x + b.hw < WORLD_W && b.y + b.hh < 9, `${b.mat} at ${b.x.toFixed(1)}, ${b.y.toFixed(1)} is out of place`)
    says(b.fire <= 0 && b.kindle <= 0 && b.fuse < 0 && b.corrode <= 0 && b.zap <= 0 && b.decay <= 0, `${b.mat} at ${b.x.toFixed(1)} is already going`)
  }
  for (const s of g.sensors) says(!s.on, 'has a door open')
  for (const m of g.machines) {
    const b = g.bodies.find(o => o.id === m.body)!
    const moves = m.kind === 'swing' || m.kind === 'saw' || m.kind === 'press' || m.kind === 'wheel'
    says(!moves || !g.bodies.some(o => o.invMass > 0 && sweeps(m, b, o)), `has something in the way of its ${m.kind}`)
  }
}

/** Left alone, level `n` stays as it is, whatever runs in it: nothing falls, freezes, burns or dies. */
export function keepsWell(n: number): void {
  const { g } = opened(n)
  const bugs = bugsLeft(g)
  const at = new Map(g.bodies.map(b => [b, { x: b.x, y: b.y }]))
  for (let i = 0; i < 20; i++) idle(g)
  left(g, 120)
  expect(bugsLeft(g)).toBe(bugs)
  for (const [b, p] of at) {
    if (b.kind === 'machine') continue
    expect(Math.hypot(b.x - p.x, b.y - p.y)).toBeLessThan(0.12)
    expect(b.fire).toBe(0)
    // (What is cold by nature freezes what it stands on, as it should.)
    if (b.kind === 'bug' && b.matter.heat > -0.3) expect(b.frost).toBe(0)
  }
}

/** What stands in level `n`, and where. */
export function layoutOf(n: number): string {
  return newGame(n, 0).bodies.map(b => `${b.kin?.key ?? b.mat}@${b.x.toFixed(2)},${b.y.toFixed(2)}`).join(' ')
}

/** Whether two bodies touch, or as near as makes no odds. */
export const touching = (a: Body, b: Body): boolean => Math.abs(a.x - b.x) < a.hw + b.hw + 0.05 && Math.abs(a.y - b.y) < a.hh + b.hh + 0.05
