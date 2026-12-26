// A player of a sort: flings one object at a level, shot after shot, each time the best of a handful of tries.
import { expect } from 'claude-code/testing'

import { bugsLeft, cloneGame, dice, fire, newGame, setForge, settleNow, tick, trigger, type Game } from '../../hooks/engine'
import { setClock } from '../../hooks/world'
import type { Item } from '../../types'
import { CLEARED, PANEL, PLANS, STONE } from './panel'

/** One shot: how far the pouch is pulled, the ticks of its two clicks (-1: none), what the machines' clock says, and the dice's seed. */
export type Shot = [x: number, y: number, first: number, second: number, clock: number, seed: number]
export type Outcome = { left: number; plan: Shot[] }

function rolls(seed: number): () => number {
  let s = seed

  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}

/** How far along a level is: bugs gone first, then breaks taken off the big ones, barriers worn, doors open. */
function worth(g: Game): number {
  let v = -bugsLeft(g) * 10
  for (const b of g.bodies) {
    if (b.kind === 'bug' && !b.dead) v += Math.min(0.5, b.wear * 0.2) - (b.lives > 1 ? 5 * (b.lives - 1) : 0)
    if (b.anchored && !b.dead) v -= 3 - 2 * Math.min(1, b.decay)
  }
  for (const m of g.machines) if (m.kind === 'door' && m.open < 0.9) v -= 4

  return v
}

/** What comes of a shot of `item` from where a level stands. */
function shotFrom(at: Game, item: Item, [x, y, first, second, clock, seed]: Shot): Game {
  const g = cloneGame(at)
  if (g.machines.length > 0) setClock(g, clock)
  dice.roll = rolls(seed)
  setForge(g, { status: 'ready', item: { ...item, id: `${item.id}-${seed}` }, note: null })
  g.phase = 'aiming'
  g.aim = { x, y }
  if (!fire(g)) return at
  for (let t = 0; t < 400 && (g.phase as string) === 'flying'; t++) {
    if (t === first || t === second) trigger(g)
    tick(g)
  }

  return g
}

/** Level `n` as it stands before the first shot. */
function opened(n: number): Game {
  dice.roll = rolls(77)
  const g = newGame(n, 0)
  settleNow(g)

  return g
}

/** `f`, with the world's dice put back after it as they were. */
function apart<T>(f: () => T): T {
  const fair = dice.roll
  try {
    return f()
  } finally {
    dice.roll = fair
  }
}

/** Bugs left of level `n` after `item` has been flung as `plan` says. */
export function replay(n: number, item: Item, plan: Shot[]): number {
  return apart(() => bugsLeft(plan.reduce((g, shot) => (g.phase === 'waiting' ? shotFrom(g, item, shot) : g), opened(n))))
}

/** Level `n` played with nothing but `item`: every shot the best of `aims`, low and high, clicked early and late. It stops at the first that clears it. */
export function playOut(n: number, item: Item, aims: number): Outcome {
  return apart(() => {
    const roll = rolls(1 + n * 104_729)
    const hundredth = (v: number) => Math.round(v * 100) / 100
    const plan: Shot[] = []
    let at = opened(n)
    while (at.phase === 'waiting' && plan.length < at.maxShots) {
      let best: { g: Game; shot: Shot } | null = null
      for (let k = 0; k < aims; k++) {
        const deg = -2 + 80 * Math.pow((k + roll()) / aims, 1.4)
        const pull = 2.4 * (roll() < 0.65 ? 1 : 0.62 + 0.33 * roll())
        const first = item.ability === 'none' || roll() < 0.12 ? -1 : Math.floor(5 + 26 * roll())
        const second = first < 0 ? -1 : first + 4 + Math.floor(24 * roll() * (roll() < 0.3 ? 3 : 1))
        const shot: Shot = [hundredth(Math.cos((deg * Math.PI) / 180) * pull), hundredth(Math.sin((deg * Math.PI) / 180) * pull), first, second, hundredth(at.clock + roll() * 12), (plan.length + 1) * 100 + k]
        const g = shotFrom(at, item, shot)
        if (bugsLeft(g) === 0) return { left: 0, plan: [...plan, shot] }
        if (!best || worth(g) > worth(best.g)) best = { g, shot }
      }
      plan.push(best!.shot)
      at = best!.g
    }

    return { left: bugsLeft(at), plan }
  })
}

/**
 * A level is cleared by something the Forge really made: the way it was once,
 * or, where a law has changed since, some way or other. Past the first three,
 * flinging a stone at it clears it for nobody.
 */
export function winnable(n: number): void {
  const known = PLANS[n]
  const won = (known && replay(n, PANEL[known.who], known.shots) === 0) || CLEARED[n]!.some(name => playOut(n, PANEL[name], 14).left === 0)
  expect(won ? '' : `nobody cleared level ${n}`).toBe('')
  if (n > 3) expect(playOut(n, STONE, 5).left === 0 ? `a stone cleared level ${n}` : '').toBe('')
}
