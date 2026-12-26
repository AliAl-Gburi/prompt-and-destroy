// What a click is worth: each of these did no more than not clicking at all, once.
import { expect, test } from 'claude-code/testing'

import { block, bug, crag, critter, matterOf, tick, trajectory, trigger, type Ability, type Body, type Game } from '../hooks/engine'
import { bugs, dropped, flung, powerOf, run, seeded, shot, shots, thing } from './kit/world'

/** A bug far off, so the turn goes on. */
const far = (g: Game) => void bug(g, 25, 0)

/** A thing with one power, half set. */
const with1 = (ability: Ability, over: Parameters<typeof thing>[0] = {}) => thing({ ability, power: powerOf({ strength: 0.5 }), ...over })

const ticks = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) tick(g)
}

test('flung flat out, the lightest thing there is still crosses the field, along the arc it was shown', () => {
  for (const [density, wind] of [[0.03, 0.6], [0.08, 0.8], [0.12, 1], [1, 0.3]] as const) {
    seeded(() => {
      const it = thing({ width: 1, height: 1, density, wind, traits: ['floaty'] })
      const aim = { x: 2.1, y: 1.1 }
      const g = flung(far, it, aim)
      const from = { ...g, loaded: it, aim, bodies: g.bodies.filter(b => b.kind !== 'shot') } as Game
      const arc = trajectory(from).points
      let x = 0
      let off = 0
      run(g, h => {
        const b = shot(h)
        if (!b || b.landed >= 0 || b.x > 24) return true
        x = Math.max(x, b.x)
        if (b.x > arc[0]!.x) off = Math.max(off, Math.min(...arc.map(p => Math.hypot(p.x - b.x, p.y - b.y))))

        return false
      })
      expect(x).toBeGreaterThan(20)
      expect(off).toBeLessThan(0.5)
    })
  }
})

test('a boomerang sweeps out past the last bug ahead of it, then back of itself; with none ahead, back at once', () => {
  seeded(() => {
    const g = dropped(h => {
      far(h)
      crag(h, 15, 0, 1, 2)
      bug(h, 15, 2)
    }, with1('boomerang'), 11, 4.5, 9)
    // (The far one is out of its reach: it does not go on for ever.)
    trigger(g)
    let most = 0
    let turned = -1
    for (let i = 0; i < 40 && turned < 0; i++) {
      tick(g)
      const b = shot(g)!
      most = Math.max(most, b.x)
      expect(Math.abs(b.y - 4.5)).toBeLessThan(0.4)
      if (b.vx < -8) turned = i
    }
    expect(most).toBeGreaterThan(15.6)
    expect(most).toBeLessThan(18)
    expect(turned).toBeGreaterThan(3)
    expect(turned).toBeLessThan(25)
    ticks(g, 10)
    expect(shot(g)!.x).toBeLessThan(most - 4)
  })
  seeded(() => {
    const g = dropped(h => void bug(h, 13, 0), with1('boomerang'), 18, 4, 9)
    trigger(g)
    expect(shot(g)!.vx).toBeLessThan(-8)
  })
})

/** What is left of a row of bugs either side of where a thing comes down, none of them under it. */
function shaken(ability: Ability, density: number): number[] {
  return seeded(() => {
    const g = dropped(
      h => {
        far(h)
        for (const x of [12.7, 15.3, 20]) bug(h, x, 0)
      },
      with1(ability, { density }),
      14,
      6,
    )
    trigger(g)
    ticks(g, 60)

    return [12.7, 15.3, 20].filter(x => bugs(g).some(b => Math.abs(b.homeX - x) < 0.1))
  })
}

test('what slams down shakes all round where it lands, as wide as the blow it brings', () => {
  // A feather's thump, a thing's, a ton's.
  expect(shaken('dive', 0.02)).toHaveLength(3)
  expect(shaken('dive', 1.6)).toEqual([20])
  expect(shaken('heavy', 1.6)).toEqual([20])
  expect(shaken('none', 1.6)).toHaveLength(3)
})

test('a slam is made coming down, once, and what shelters shelters from it', () => {
  seeded(() => {
    let prey: Body | undefined
    const g = dropped(
      h => {
        far(h)
        crag(h, 15.2, 0, 0.6, 3)
        prey = bug(h, 16.2, 0)
      },
      with1('dive', { density: 4 }),
      14,
      6,
    )
    trigger(g)
    ticks(g, 60)
    expect(bugs(g).some(b => b.id === prey!.id)).toBe(true)
    expect(shot(g)!.slam).toBe(false)
  })
})

test('a swarm goes for the bugs, a few for each', () => {
  seeded(() => {
    const g = dropped(
      h => {
        far(h)
        for (const x of [13, 15.5, 18]) bug(h, x, 0)
      },
      with1('swarm', { density: 1.5, power: powerOf({ strength: 0.5, count: 9 }) }),
      11,
      5,
      9,
    )
    trigger(g)
    expect(shots(g)).toHaveLength(9)
    // Not twice as much of it as there was.
    expect(shots(g).reduce((n, b) => n + b.mass, 0)).toBeLessThan(0.36 * 1.5 * 2)
    ticks(g, 45)
    expect(bugs(g).filter(b => b.x < 22)).toHaveLength(0)
  })
})

test('a rocket pushes on through what it hits, and the lighter it is the more its push tells', () => {
  seeded(() => {
    const g = dropped(
      h => {
        far(h)
        block(h, 'wood', 14, 0, 0.4, 3)
      },
      with1('rocket', { matter: { hard: 0.6 } }),
      11,
      2,
      8,
    )
    trigger(g)
    const met = shot(g)!.vx
    ticks(g, 11)
    expect(shot(g)!.vx).toBeGreaterThan(met * 0.8)
  })
  /** The share of its speed it is back at, a fifth of a second after something took most of it. */
  const back = (density: number) =>
    seeded(() => {
      const g = dropped(far, with1('rocket', { density }), 8, 5, 8)
      trigger(g)
      const v = shot(g)!.vx
      shot(g)!.vx = v * 0.2
      ticks(g, 5)

      return shot(g)!.vx / v
    })
  expect(back(0.5)).toBeGreaterThan(0.75)
  expect(back(15)).toBeLessThan(0.35)
})

test('a quake shakes what stands on rock as it does what stands on the ground', () => {
  for (const up of [0, 3]) {
    seeded(() => {
      const g = dropped(
        h => {
          far(h)
          if (up) crag(h, 16, 0, 6, up)
          block(h, 'wood', 15.2, up, 0.3, 1.8)
          block(h, 'wood', 16.8, up, 0.3, 1.8)
          block(h, 'wood', 16, up + 1.8, 2.2, 0.3)
        },
        with1('quake', { power: powerOf({ strength: 0.8 }) }),
        12,
        up + 1,
      )
      const posts = g.bodies.filter(b => b.kind === 'block' && b.hh > b.hw)
      trigger(g)
      ticks(g, 60)
      expect(posts.filter(b => b.dead || Math.abs(b.a) > 1).length).toBeGreaterThan(0)
    })
  }
})

test('the shards of what shatters fly on the way it was going, not back off what it broke on', () => {
  seeded(() => {
    const g = dropped(
      h => {
        far(h)
        critter(h, 'ironback', 13.5, 0)
      },
      with1('shatter', { matter: matterOf({ hard: 0.7 }) }),
      11,
      1.4,
      14,
    )
    const id = shot(g)!.id
    let turned = 1
    run(g, h => {
      turned = h.bodies.find(b => b.id === id)?.vx ?? turned

      return shots(h).length > 1
    }, 20)
    expect(turned).toBeGreaterThan(0)
    const ahead = shots(g).filter(b => b.vx > 0)
    expect(ahead.length).toBeGreaterThan(shots(g).length * 0.7)
  })
})

test('a chain bolt leaps from bug to bug, weaker with every leap: hard set it kills half a long row, half set the first few, and the rest it dazes', () => {
  /** How many of eight bugs in a row are left of one bolt. */
  const left = (strength: number) =>
    seeded(() => {
      const g = dropped(h => {
        far(h)
        for (let i = 0; i < 8; i++) bug(h, 9 + i * 1.6, 0)
      }, thing({ ability: 'chain', power: powerOf({ strength, count: 8, reach: 5 }) }), 7.4, 1.2)
      trigger(g)
      ticks(g, 1)
      expect(bugs(g).filter(b => b.x < 24).every(b => b.zap > 0)).toBe(true)
      // (Struck near to far.)
      ticks(g, 5)
      const standing = bugs(g).filter(b => b.x < 24).map(b => Math.round((b.x - 9) / 1.6))
      expect(standing).toEqual([...standing].sort((a, b) => a - b))
      if (standing.length > 0) expect(standing).toEqual(Array.from({ length: standing.length }, (_, k) => 8 - standing.length + k))

      return standing.length
    })
  const [soft, half, hard] = [left(0.15), left(0.5), left(1)]
  expect(half).toBeLessThan(7)
  expect(half).toBeGreaterThan(3)
  expect(hard).toBeLessThan(half)
  expect(soft).toBeGreaterThan(half)
  expect(soft).toBeLessThan(8)
})
