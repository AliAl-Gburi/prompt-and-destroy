// The levels past the handmade ones, put together from the same parts, without end.
import { expect, test } from 'claude-code/testing'

import { KINS, bugsLeft, newGame, settleNow } from '../hooks/engine'
import { LEVELS, PLACES, levelOf } from '../hooks/levels'
import { keepsWell, layoutOf, opensWell, touching } from './kit/levels'

test('every one of them opens as a level must', { timeoutMs: 30_000 }, () => {
  for (let n = 31; n <= 100; n++) opensWell(n)
})

test('left alone, they stay as they are', { timeoutMs: 30_000 }, () => {
  for (let n = 31; n <= 100; n += 3) keepsWell(n)
})

test('five levels to a place, and round again; no two alike, and the same number the same level', { timeoutMs: 30_000 }, () => {
  for (let n = 1; n <= 120; n++) {
    expect(levelOf(n).place).toBe(PLACES[Math.floor((n - 1) / 5) % 6]!)
    for (const words of [levelOf(n).title, levelOf(n).hint, levelOf(n).nudge]) expect(words.length).toBeGreaterThan(3)
  }
  const seen = new Set<string>()
  for (let n = 1; n <= 120; n++) seen.add(layoutOf(n))
  expect(seen.size).toBe(120)
  for (const n of [31, 77, 120]) expect(layoutOf(n)).toBe(layoutOf(n))
  // Put together, not one of the handmade ones come round for want of better.
  for (let n = 31; n <= 120; n++) expect(LEVELS.includes(levelOf(n))).toBe(false)
  // And as far on as anyone cares to go.
  expect(newGame(9_999, 0).bodies.length).toBeGreaterThan(4)
})

test('the levels past the handmade ones house each kind by its nature, a big one every fifth', { timeoutMs: 30_000 }, () => {
  const seen = new Set<string>()
  for (let n = 31; n <= 110; n++) {
    const g = newGame(n, 0)
    settleNow(g)
    const blocks = g.bodies.filter(b => b.kind === 'block' && !b.anchored)
    expect(bugsLeft(g)).toBeLessThanOrEqual(9)
    const big = g.bodies.filter(b => b.lives > 1)
    expect(big.length).toBe(n % 5 ? 0 : 1)
    // A shot for each of its lives, one to get to it first, and two to spare.
    if (big.length) expect(g.shots).toBeGreaterThanOrEqual(big[0]!.lives + 3)
    // Of what shrugs off most blows, no more than one.
    expect(g.bodies.filter(b => b.kin && b.lives === 1 && b.strength >= 5).length).toBeLessThanOrEqual(1)
    for (const b of g.bodies) {
      if (!b.kin) continue
      seen.add(b.kin.key)
      const near = blocks.filter(o => touching(b, o))
      // What is hot by nature never touches what would burn, melt, go off or carry its heat away.
      if (b.kin.matter.heat >= 0.3) for (const o of near) expect(o.matter.burns > 0.3 || o.matter.melts > 0.5 || o.matter.conducts > 0.5 || o.matter.explodes > 0).toBe(false)
      // What flies hangs clear of everything; what leaps has open sky over it.
      if (b.kin.fly > 0) expect(g.bodies.filter(o => o !== b && o.mat !== 'ground' && touching(b, o)).length).toBe(0)
      if (b.kin.hop > 0) expect(blocks.some(o => Math.abs(o.x - b.x) < o.hw + b.hw && o.y > b.y)).toBe(false)
    }
  }
  // All of them turn up, but the young, which only ever come of their mothers.
  const young = new Set(Object.values(KINS).map(k => k.young))
  for (const key of Object.keys(KINS)) expect(`${key} ${seen.has(key)}`).toBe(`${key} ${!young.has(key)}`)
})

test('five levels of a place shut it five ways, and in another order the next time round', { timeoutMs: 30_000 }, () => {
  const ways = (from: number) => [0, 1, 2, 3, 4].map(k => levelOf(from + k).title.split(' ')[0]!)
  for (let n = 31; n <= 120; n += 5) expect(new Set(ways(n)).size).toBe(5)
  const again = PLACES.filter((_, i) => ways(31 + 5 * i).join() !== ways(61 + 5 * i).join())
  expect(again.length).toBeGreaterThan(3)
})

test('what is timed turns up past the handmade levels too, and nobody stands in its way', { timeoutMs: 30_000 }, () => {
  const seen: Record<string, number> = {}
  for (let n = 31; n <= 120; n++) {
    const g = newGame(n, 0)
    settleNow(g)
    for (const kind of new Set(g.machines.map(m => m.kind))) seen[kind] = (seen[kind] ?? 0) + 1
  }
  for (const kind of ['swing', 'saw', 'press', 'wheel', 'door']) expect(`${kind} ${(seen[kind] ?? 0) > 1}`).toBe(`${kind} true`)
})
