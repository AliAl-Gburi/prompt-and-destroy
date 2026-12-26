// Two powers, two clicks.
import { expect, test } from 'claude-code/testing'

import { block, bug, nextPower, tick, trigger, type Ability, type Game } from '../hooks/engine'
import { fly, nextOver } from '../hooks/replay'
import { about, dropped, flung, run, seeded, shot, shots, thing, twice } from './kit/world'

const bare = () => {}
/** A bug far off, so the turn goes on. */
const far = (g: Game) => void bug(g, 24, 0)

function ticks(g: Game, n: number): Game {
  for (let i = 0; i < n; i++) tick(g)

  return g
}

test('the first click fires the first power, the second the second, a third nothing', () => {
  const g = ticks(flung(far, twice('rocket', 'dive')), 8)
  expect(g.activeAbility).toBe('rocket')
  const before = shot(g)!.vx
  expect(trigger(g)).toBe(true)
  expect(shot(g)!.vx).toBeGreaterThan(before + 3)
  expect(g.banner?.text).toBe('First rocket!')
  expect(g.activeAbility).toBe('dive')
  expect(g.abilityUsed).toBe(false)
  ticks(g, 3)
  expect(trigger(g)).toBe(true)
  expect(shot(g)!.vy).toBeLessThan(-10)
  expect(g.banner?.text).toBe('Second dive!')
  expect(g.abilityUsed).toBe(true)
  expect(trigger(g)).toBe(false)
})

test('one power, or one from before there were two, is one click', () => {
  for (const second of [undefined, null]) {
    const g = ticks(flung(far, { ...twice('rocket', 'dive'), second }), 5)
    expect(trigger(g)).toBe(true)
    expect(g.abilityUsed).toBe(true)
    expect(trigger(g)).toBe(false)
  }
})

test('which power the next click fires is told: the first, the second, none', () => {
  const g = ticks(flung(far, twice('rocket', 'dive')), 5)
  expect(nextPower(g)).toBe(1)
  trigger(g)
  expect(nextPower(g)).toBe(2)
  trigger(g)
  expect(nextPower(g)).toBe(0)
  const one = ticks(flung(far, { ...twice('rocket', 'dive'), second: null }), 5)
  expect(nextPower(one)).toBe(1)
  trigger(one)
  expect(nextPower(one)).toBe(0)
  expect(nextPower(ticks(flung(far, thing({ ability: 'none' })), 5))).toBe(0)
  // Nothing in the air, nothing to fire.
  const over = flung(far, twice('rocket', 'dive'))
  run(over)
  expect(nextPower(over)).toBe(0)
})

test('over a flight, it changes when one goes off of itself, and ends when there is none left', () => {
  // Flung at a wall, what blows up does so as it strikes: from then on a click fires the second.
  const wall = (g: Game) => {
    block(g, 'stone', 14, 0, 1, 4)
    bug(g, 24, 0)
  }
  const flight = fly(flung(wall, twice('explode', 'leap'), { x: 2.3, y: 0.6 }))
  const over = nextOver(flight, 0)
  expect(over[0]).toEqual([0, 1])
  const [at, then] = over[1]!
  expect(at).toBeGreaterThan(100)
  expect(at).toBeLessThan(flight.rec.ticks * 40)
  expect([0, 2]).toContain(then)
  // Begun part of the way into a tick, all of it is that much sooner.
  expect(nextOver(flight, 25)[1]![0]).toBe(at - 25)
  // Nothing to fire: none, all the way.
  expect(nextOver(fly(flung(far, thing({ ability: 'none' }))), 0)).toEqual([[0, 0]])
})

test('every piece the first made makes the second', () => {
  const g = ticks(flung(far, twice('split', 'dive', { count: 3 })), 6)
  trigger(g)
  expect(shots(g)).toHaveLength(3)
  ticks(g, 2)
  trigger(g)
  for (const b of shots(g)) expect(b.vy).toBeLessThan(-10)
  // And what a move that acts around it does, it does once, from the lead.
  const h = ticks(flung(far, twice('split', 'quake', { count: 4 })), 6)
  trigger(h)
  trigger(h)
  expect(h.effects.filter(fx => fx.kind === 'quake')).toHaveLength(1)
})

test('what the first set going goes on as the first had it, whatever the second is set to', () => {
  const hot = { heat: 1, burns: 0, explodes: 0, melts: 0, wet: 0, electric: 0, conducts: 0, acid: 0, dissolves: 0, hard: 0, sharp: 0, iron: 0 }
  const g = ticks(flung(far, twice('aura', 'split', { strength: 1, reach: 3, gives: hot }, { count: 2, reach: 1 })), 5)
  trigger(g)
  expect(shot(g)!.aura).toBeGreaterThan(4)
  trigger(g)
  expect(shots(g)).toHaveLength(2)
  for (const b of shots(g)) {
    expect(b.aura).toBeGreaterThan(4)
    expect(b.auraBy).toMatchObject({ reach: 3, gives: { heat: 1 } })
  }
  // Grown heavy, its pieces are heavy.
  const h = ticks(flung(far, twice('ram', 'split', { strength: 1 }, { count: 2 })), 5)
  const own = shot(h)!.mass / shot(h)!.area
  trigger(h)
  trigger(h)
  for (const b of shots(h)) expect(about(b.mass / b.area)).toBe(about(own * 9))
})

test('a shot still firing its rounds fires them all, though the second power is made meanwhile', () => {
  const g = ticks(flung(far, twice('shoot', 'leap', { round: { ...thing().power.round, count: 6, every: 0.1 } })), 5)
  trigger(g)
  let seen = 0
  const count = () => (seen = Math.max(seen, new Set([...all, ...g.pellets]).size))
  const all = new Set<object>()
  for (let i = 0; i < 40; i++) {
    tick(g)
    for (const p of g.pellets) all.add(p)
    count()
    if (i === 6) trigger(g)
  }
  expect(seen).toBe(6)
})

test('once the first has used it up there is nothing left to click, and the turn ends', () => {
  const g = ticks(flung(far, twice('vortex', 'leap')), 6)
  trigger(g)
  expect(shots(g)).toHaveLength(0)
  expect(trigger(g)).toBe(false)
  run(g)
  expect(g.phase).not.toBe('flying')
})

test('a power that goes off as it strikes does so only when it is the next', () => {
  // Second: nothing until the first has been made.
  const wall = (g: Game) => {
    far(g)
    block(g, 'stone', 12, 0, 1, 5)
  }
  const nova = (g: Game) => run(g, h => h.banner?.text === 'Second nova!')
  const never = flung(wall, twice('leap', 'nova'), { x: 2.3, y: 0.7 })
  nova(never)
  expect(never.phase).not.toBe('flying')
  const made = ticks(flung(wall, twice('glide', 'nova'), { x: 2.3, y: 0.7 }), 4)
  trigger(made)
  nova(made)
  expect(made.phase).toBe('flying')
  // First: by itself, and the second is still there to click.
  const first = flung(wall, twice('nova', 'leap'), { x: 2.3, y: 0.7 })
  run(first, h => h.banner?.text === 'First nova!')
  expect(first.activeAbility).toBe('leap')
  expect(trigger(first)).toBe(true)
  expect(shot(first)!.vy).toBeGreaterThan(5)
})

test('pieces each go off as each strikes', () => {
  // (Its one bug well away from it all, or the turn is won, and over, before the last has come down.)
  const ground = (g: Game) => {
    bug(g, 1, 0)
    for (let i = 0; i < 6; i++) block(g, 'wood', 10 + i * 1.6, 0, 0.4, 0.8)
  }
  seeded(() => {
    const g = ticks(flung(ground, twice('swarm', 'explode', { count: 6 }, {}, { matter: { explodes: 0.5 } }), { x: 1.4, y: 1.4 }), 12)
    trigger(g)
    const blasts = new Set<object>()
    run(g, h => {
      for (const fx of h.effects) if (fx.kind === 'blast') blasts.add(fx)

      return false
    })
    expect(blasts.size).toBe(6)
  })
})

test('the flight is kept to be picked up from until both are spent', () => {
  const g = flung(far, twice('rocket', 'leap'))
  const one = fly(g)
  expect(one.snaps.length).toBeGreaterThan(20)
  const at = one.snaps[10]!
  trigger(at)
  const two = fly(at)
  expect(two.snaps.length).toBeGreaterThan(10)
  const later = two.snaps[4]!
  expect(later.activeAbility).toBe('leap')
  trigger(later)
  expect(fly(later).snaps).toHaveLength(0)
  // The one it was taken from is as it was.
  expect(one.snaps[10]).toBe(at)
  expect(one.snaps[11]!.activeAbility).toBe('rocket')
})

test('any two powers, clicked soon or late, end their turn in time with nothing amiss', { timeoutMs: 50_000 }, () => {
  const moves: Ability[] = ['rocket', 'glide', 'seek', 'phase', 'grow', 'shrink', 'aura', 'split', 'swarm', 'clone', 'rain', 'teleport', 'lift', 'magnet', 'chain', 'spin', 'heavy', 'shoot']
  const after: Ability[] = ['explode', 'shatter', 'vortex', 'wave', 'nova', 'leap', 'boomerang', 'split', 'clone', 'grow', 'quake', 'drill', 'gust', 'ram', 'bounce', 'roll', 'lightning', 'tornado']
  const town = (g: Game) => {
    bug(g, 14, 0)
    block(g, 'wood', 13, 0, 0.4, 1.6)
    block(g, 'wood', 15, 0, 0.4, 1.6)
    block(g, 'stone', 14, 1.6, 2.6, 0.3)
    bug(g, 14, 1.9)
    bug(g, 24, 0)
  }
  seeded(() => {
    for (const [i, a] of moves.entries()) {
      for (const gap of [1, 14]) {
        const g = ticks(flung(town, twice(a, after[i]!), { x: 2, y: 1 }), 8 + (i % 5) * 3)
        trigger(g)
        ticks(g, gap)
        trigger(g)
        run(g)
        expect(g.phase).not.toBe('flying')
        expect(g.phaseTime).toBeLessThan(15.7)
        for (const b of g.bodies) expect(Number.isFinite(b.x + b.y + b.a + b.vx + b.vy + b.invMass)).toBe(true)
        expect(g.bodies.length).toBeLessThan(60)
      }
    }
  })
})

test('a click with nothing in the air does nothing', () => {
  const g = dropped(bare, twice('rocket', 'dive'), 15, 1)
  shot(g)!.dead = true
  expect(trigger(g)).toBe(false)
})
