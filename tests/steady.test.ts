// What must hold whatever is flung: nothing slips through a wall, flies off by itself, gets lost, or runs on into the next turn.
import { expect, test } from 'claude-code/testing'

import { bug, crag, critter, fire, key, newGame, setForge, settleNow, tick, trigger, type Ability, type Body, type Game, type ShotSpec } from '../hooks/engine'
import { LEVELS } from '../hooks/levels'
import { fly } from '../hooks/replay'
import { animation, backdrop, postedLength, received, vector } from '../hooks/vector'
import { barrier, breakLoose, door, portals } from '../hooks/world'
import { about, bugs, dropped, flung, powerOf, run, seeded, shot, shots, thing, twice } from './kit/world'

/** A bug far off, so the turn goes on. */
const far = (g: Game) => void bug(g, 24.5, 0)
const speed = (b: Body) => Math.hypot(b.vx, b.vy)
/** Loaded and flung along `aim`, as a player does it. */
function throwIt(g: Game, item: ShotSpec, aim: { x: number; y: number }): boolean {
  setForge(g, { status: 'ready', item, note: null })
  g.aim = aim

  return fire(g)
}

test('begun again with something in the pouch, a level waits with it there, to be flung', () => {
  const g = newGame(1, 0)
  settleNow(g)
  const item = thing()
  setForge(g, { status: 'ready', item, note: null })
  expect(g.phase).toBe('aiming')
  key(g, 'r')
  settleNow(g)
  expect([g.loaded?.id, g.phase]).toEqual([item.id, 'aiming'])
  g.aim = { x: 2, y: 1 }
  expect(fire(g)).toBe(true)
})

test('however fast it goes, nothing gets past what still stands in its way', { timeoutMs: 30_000 }, () => {
  const walls: Record<string, (g: Game) => void> = {
    crystal: g => void barrier(g, 'crystal', 14, 0, 0.5, 4),
    field: g => void barrier(g, 'field', 14, 0, 0.3, 4),
    door: g => void door(g, 14, 0, 0.36, 4, 'light', 20, 6),
    rock: g => void crag(g, 14, 0, 0.3, 4),
  }
  for (const [name, wall] of Object.entries(walls)) {
    for (const size of [0.2, 0.6]) {
      for (const v of [17, 26, 35, 44, 53, 62]) {
        seeded(() => {
          const g = dropped(
            h => {
              far(h)
              wall(h)
            },
            thing({ width: size, height: size, density: 2, shape: 'circle' }),
            10 + v / 100,
            1.6,
            v,
          )
          let past = 0
          run(
            g,
            h => {
              past = Math.max(past, ...shots(h).map(s => s.x))

              return false
            },
            20,
          )
          expect(`${name} ${size} ${v} ${past < 14}`).toBe(`${name} ${size} ${v} true`)
        })
      }
    }
  }
})

test('glued to what it strikes, a thing never flies off by itself', { timeoutMs: 30_000 }, () => {
  let top = 0
  for (const [level, seed] of [[5, 17], [23, 108], [6, 21], [29, 117], [20, 206], [23, 205], [13, 103], [21, 130]] as const) {
    seeded(() => {
      const g = newGame(level, 0)
      settleNow(g)
      for (let k = 0; k < 3 && g.phase !== 'won' && g.phase !== 'lost'; k++) {
        const size = 0.6 + 0.3 * k
        throwIt(g, thing({ width: size, height: size * 0.9, density: 1.2, traits: ['sticky'], shape: k % 2 ? 'circle' : 'box' }), { x: 2.2, y: 0.5 + 0.35 * k })
        run(g, h => {
          for (const b of h.bodies) if (b.invMass > 0) top = Math.max(top, speed(b))

          return false
        })
      }
    }, seed)
  }
  // (Stuck to the rim of a saw it is whirled round as fast as the saw goes, and let go of at that.)
  expect(top).toBeLessThan(40)
})

test('squeezed between a machine and a rock, or sunk into the floor, a thing comes out no faster than it is pushed', () => {
  // A door that has slid all the way into the ground, eaten through there.
  seeded(() => {
    const g = flung(
      h => {
        far(h)
        door(h, 14, 0, 0.4, 3, 'light', 20, 6)
      },
      thing({ width: 0.3, height: 0.3 }),
      { x: 0.35, y: 0 },
    )
    const m = g.machines[0]!
    m.opening = true
    run(g, () => m.open >= 1, 200)
    breakLoose(g, g.bodies.find(b => b.id === m.body)!)
    let top = 0
    run(
      g,
      h => {
        for (const b of h.bodies) if (b.kind === 'block') top = Math.max(top, speed(b))

        return false
      },
      60,
    )
    expect(top).toBeLessThan(7)
  })
})

test('what a portal turns round goes on the way it then faces, its push with it', () => {
  /** How fast it goes to the right, tick by tick, from the moment it is out of a portal that turned it round. */
  const out = (move: Ability) =>
    seeded(() => {
      const g = flung(
        h => {
          far(h)
          bug(h, 17, 0)
          // In at x 12 flying right; out at x 18 flying left.
          portals(h, 12, 2.6, Math.PI, 18, 5, Math.PI, 1.2)
        },
        thing({ ability: move, power: powerOf({ strength: 0.6 }), density: 2 }),
        { x: 2.3, y: 0.35 },
      )
      run(g, h => (shot(h)?.x ?? 0) > 9)
      trigger(g)
      run(g, h => (shot(h)?.y ?? 0) > 4)
      const vs = [shot(g)!.vx]
      for (let i = 0; i < 16; i++) {
        tick(g)
        vs.push(shot(g)!.vx)
      }

      return vs
    })
  const rocket = out('rocket')
  expect(rocket[0]!).toBeLessThan(-20)
  expect(rocket[8]!).toBeLessThan(rocket[0]! * 0.95)
  // Out, and then back the way it came.
  const boomerang = out('boomerang')
  expect(boomerang[4]!).toBeLessThan(boomerang[0]! * 0.95)
  expect(Math.max(...boomerang)).toBeGreaterThan(10)
})

test('a volley under way goes on through whatever becomes of what fires it, and is no more rounds for it', () => {
  const rounds = (second: Ability | null, count = 0) =>
    seeded(() => {
      const volley = powerOf({ aim: 'ahead', strength: 0.5, round: { ...powerOf().round!, count: 20, every: 0.1, life: 0.8 } })
      const g = flung(h => void (far(h), bug(h, 14, 0)), second ? twice('shoot', second, volley, { count, strength: 0.4 }, { width: 0.8 }) : thing({ width: 0.8, ability: 'shoot', power: volley }), { x: 0.9, y: 2.1 })
      const seen = new Set<object>()
      for (let t = 0; t < 220 && g.phase === 'flying'; t++) {
        if (t === 6 || (second && t === 14)) trigger(g)
        tick(g)
        for (const p of g.pellets) seen.add(p)
      }

      return seen.size
    })
  expect(rounds(null)).toBe(20)
  for (const second of ['grow', 'shrink', 'teleport'] as Ability[]) expect(`${second} ${rounds(second)}`).toBe(`${second} 20`)
  for (const second of ['split', 'swarm', 'clone'] as Ability[]) {
    const n = rounds(second, 4)
    expect(n).toBeGreaterThanOrEqual(20)
    expect(n).toBeLessThanOrEqual(24)
  }
})

test("a turn's end is the end of all it set going: the next one's shot flies alone", () => {
  seeded(() => {
    const g = newGame(3, 0)
    settleNow(g)
    const volley = powerOf({ aim: 'up', strength: 0.5, round: { ...powerOf().round!, count: 30, every: 0.6, speed: 4, life: 0.4, punch: 0 } })
    throwIt(g, thing({ ability: 'shoot', power: volley, density: 4 }), { x: 0.6, y: 0.4 })
    tick(g)
    trigger(g)
    run(g)
    expect(g.phase).toBe('waiting')
    tick(g)
    throwIt(g, thing(), { x: 0.6, y: 0.4 })
    let loose = 0
    run(g, h => {
      loose += h.pellets.length

      return false
    })
    expect(loose).toBe(0)
  })
})

test('copies of something big fan out, rather than blow each other apart', () => {
  seeded(() => {
    const g = flung(far, thing({ width: 2.6, height: 2.6, density: 0.6, ability: 'swarm', power: powerOf({ count: 8, strength: 0.5 }) }), { x: 1.7, y: 1.5 })
    for (let i = 0; i < 10; i++) tick(g)
    const v = speed(shot(g)!)
    trigger(g)
    let top = 0
    for (let i = 0; i < 6; i++) {
      tick(g)
      top = Math.max(top, ...shots(g).map(speed))
    }
    expect(shots(g).length).toBe(8)
    expect(top).toBeLessThan(Math.max(12, 1.25 * v) * 1.15 + 3)
  })
})

test('however small a thing is, broken it is in pieces', () => {
  for (const shape of ['circle', 'box', 'polygon'] as const) {
    for (const size of [0.3, 0.36, 0.42, 0.6, 1.2]) {
      const eight = Array.from({ length: 8 }, (_, i): [number, number] => [(size / 2) * Math.cos((i * Math.PI) / 4 + 0.4), (size / 2) * Math.sin((i * Math.PI) / 4 + 0.4)])
      const g = seeded(() => flung(far, thing({ width: size, height: size, shape, points: shape === 'polygon' ? eight : [], ability: 'shatter' }), { x: 1.6, y: 1.4 }))
      const whole = shot(g)!.area
      for (let i = 0; i < 6; i++) tick(g)
      trigger(g)
      const pieces = shots(g)
      expect(pieces.length).toBeGreaterThanOrEqual(2)
      // Together, about as much as there was.
      expect(pieces.reduce((sum, b) => sum + b.area, 0)).toBeGreaterThan(whole * 0.6)
    }
  }
})

test('what burrows always comes up again, by a rock it cannot come up through if need be, and goes on from there on foot', { timeoutMs: 30_000 }, () => {
  const ends = (build: (g: Game) => void, x: number) =>
    seeded(() => {
      const g = dropped(
        h => {
          far(h)
          build(h)
        },
        thing({ after: 'burrow', width: 0.7, height: 0.6, density: 1.2 }),
        x,
        0.35,
      )
      const before = bugs(g).length
      let dug = false
      let secs = 0
      run(g, h => {
        dug ||= (shot(h)?.under ?? 0) > 0
        secs = h.phaseTime

        return false
      })
      const b = shot(g)

      return { dug, up: !!b && b.under === 0 && b.y > 0, secs, got: before - bugs(g).length }
    })
  // Its bug on a ledge no higher than it can leap.
  const ledge = ends(h => void (crag(h, 17, 0, 3, 1.2), bug(h, 16.4, 1.2)), 12)
  expect([ledge.dug, ledge.up, ledge.got]).toEqual([true, true, 1])
  expect(ledge.secs).toBeLessThan(12)
  // On one far too high for it.
  const cliff = ends(h => void (crag(h, 17, 0, 3, 4), bug(h, 16.4, 4)), 12)
  expect([cliff.up, cliff.got]).toEqual([true, 0])
  expect(cliff.secs).toBeLessThan(12)
  // Let go of on a level's every ground, and still about as its time runs out.
  for (const level of [4, 6, 9, 10, 16, 20, 23, 28]) {
    seeded(() => {
      const g = newGame(level, 0)
      settleNow(g)
      for (const x of [2, 1.5]) {
        if (g.phase !== 'waiting') break
        throwIt(g, thing({ after: 'burrow', width: 0.7, height: 0.6, density: 1.2 }), { x, y: 0.4 })
        run(g)
        for (const b of shots(g)) expect([level, b.under, b.y > 0]).toEqual([level, 0, true])
        expect(shots(g).length).toBeGreaterThan(0)
      }
    }, level)
  }
})

test('frozen through, a mother is broken with her young in her', () => {
  const young = (frost: number) =>
    seeded(() => {
      const g = flung(h => void (critter(h, 'broodmother', 12, 0), far(h)), thing({ density: 6, matter: { hard: 0.9 } }), { x: 2.38, y: 0.2 })
      const mother = bugs(g).find(b => b.kin?.key === 'broodmother')!
      mother.frost = frost
      run(g, () => mother.dead)
      expect(mother.dead).toBe(true)
      tick(g)

      return bugs(g).filter(b => b.kin?.key === 'grub').length
    })
  expect(young(0)).toBe(3)
  expect(young(8)).toBe(0)
})

test('what is left lying at the sling is out of the way of the next', () => {
  seeded(() => {
    const g = newGame(1, 0)
    settleNow(g)
    throwIt(g, thing({ width: 2.4, height: 2.4, density: 3 }), { x: 0.5, y: 0.2 })
    run(g)
    expect(g.phase).toBe('waiting')
    expect(shot(g)!.x).toBeLessThan(8.5)
    throwIt(g, thing({ density: 2 }), { x: 2.3, y: 0.5 })
    run(g, h => shots(h).some(s => s.x > 12), 60)
    expect(shots(g).some(s => s.x > 12)).toBe(true)
  })
})

test('however its moves pile up, a thing is never in more pieces than a flight can show', { timeoutMs: 30_000 }, () => {
  seeded(() => {
    const chain = { count: 12, strength: 0.6 }
    const g = flung(far, twice('swarm', 'split', { ...chain, then: 'split' }, { ...chain, then: 'swarm' }, { width: 1, height: 1 }), { x: 1.5, y: 1.9 })
    let most = 0
    for (let t = 0; t < 160 && g.phase === 'flying'; t++) {
      if (t === 5 || t === 9) trigger(g)
      tick(g)
      most = Math.max(most, shots(g).length)
    }
    expect(most).toBeGreaterThan(12)
    expect(most).toBeLessThanOrEqual(40)
  })
})

test('every level begins and ends with all that is in it where it can be seen', { timeoutMs: 30_000 }, () => {
  for (const [i] of LEVELS.entries()) {
    const g = newGame(i + 1, 0)
    settleNow(g)
    expect(about(Math.min(...g.bodies.filter(b => b.kind === 'bug').map(b => b.y - b.hh)), 1)).toBeGreaterThanOrEqual(0)
  }
})

test('a boss that can take no more this turn is not waited for, whatever goes on eating at her', () => {
  const lasts = (kind: 'bug' | 'queen') =>
    seeded(() => {
      const g = dropped(h => void (far(h), critter(h, kind, 14, 0)), thing({ width: 1, height: 1, density: 3, matter: { heat: 1, electric: 0.9, conducts: 0.9 } }), 14, 2.4)
      run(g)

      return { secs: g.phaseTime, left: bugs(g).filter(b => b.x < 20).map(b => b.lives) }
    })
  const queen = lasts('queen')
  expect(queen.left).toEqual([2])
  expect(queen.secs).toBeLessThan(lasts('bug').secs + 6)
  expect(queen.secs).toBeLessThan(10)
})

test('every movement drawn is one a browser will play: its times run from 0 to 1, one for each value', { timeoutMs: 30_000 }, () => {
  /** What is amiss with an animation, if anything. */
  const amiss = (tag: string) => {
    const times = / keyTimes="([^"]*)"/.exec(tag)?.[1]?.split(';').map(Number)
    if (!times) return ''
    const values = / values="([^"]*)"/.exec(tag)?.[1]?.split(';') ?? []
    if (values.length !== times.length) return `${values.length} values: ${tag}`
    if (times[0] !== 0 || times.some((v, i) => !(v >= (times[i - 1] ?? 0)))) return `out of order: ${tag}`

    return times[times.length - 1] === 1 || tag.includes('"discrete"') ? '' : `cut short: ${tag}`
  }
  const wrong = new Set<string>()
  const look = (svg: string) => {
    for (const [tag] of received(svg).matchAll(/<animate[^>]*>/g)) if (amiss(tag)) wrong.add(amiss(tag))
  }
  for (let level = 1; level <= 40; level++) {
    seeded(() => {
      const g = newGame(level, 0)
      settleNow(g)
      const still = vector(g)
      look(still.svg)
      look(backdrop(undefined, g.place, still.works))
      if (level % 6) return
      throwIt(g, thing({ after: level % 12 ? 'prowl' : 'burrow', matter: { heat: 0.8 } }), { x: 1.8, y: 0.8 })
      look(animation(fly(g).rec))
    }, level)
  }
  expect([...wrong]).toEqual([])
})

test('a throw in as many pieces as can be, all of them running about, is still shown whole', { timeoutMs: 30_000 }, () => {
  let longest = 0
  for (const level of [14]) {
    for (const [first, then] of [['rain', 'rain'], ['rain', 'swarm']] as [Ability, Ability][]) {
      seeded(() => {
        const g = newGame(level, 0)
        settleNow(g)
        throwIt(g, thing({ width: 0.6, height: 0.6, density: 1, after: 'prowl', ability: first, power: powerOf({ strength: 0.6, then }) }), { x: 2.1, y: 1.1 })
        for (let i = 0; i < 26; i++) tick(g)
        trigger(g)
        longest = Math.max(longest, postedLength(animation(fly(g).rec)))
      }, 7)
    }
  }
  expect(longest).toBeGreaterThan(60_000)
  expect(longest).toBeLessThanOrEqual(95_000)
})
