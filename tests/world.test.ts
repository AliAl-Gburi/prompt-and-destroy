// Gates in the sky: what crosses a ring, a waterfall, moving air or a portal.
import { expect, test } from 'claude-code/testing'

import { block, bug, critter, crag, matterOf, tick, trajectory, type Body, type Game, type Matter } from '../hooks/engine'
import { drift, fall, fan, gale, hoop, portals } from '../hooks/world'
import { about, bugs, dropped, flung, powerOf, run, seeded, shot, shots, thing } from './kit/world'

/** A bug far off, so the turn goes on. */
const far = (g: Game) => void bug(g, 24.5, 0)

/** Flung flat through whatever `build` hangs at x 11, y 3: the thing, some way past it. */
function through(build: (g: Game) => void, over: Parameters<typeof thing>[0]): Body {
  return seeded(() => {
    const g = flung(h => void (far(h), build(h)), thing(over), { x: 2.2, y: 0.55 })
    run(g, h => (shot(h)?.x ?? 99) > 12.5, 60)

    return shot(g)!
  })
}

test('a ring of fire lights what burns, and leaves stone be; one of frost freezes, one of sparks charges what carries it', () => {
  const ring = (kind: 'fire' | 'frost' | 'spark') => (g: Game) => void hoop(g, kind, 11, 3, 2)
  expect(through(ring('fire'), { matter: { burns: 0.8, hard: 0.2 } }).fire).toBeGreaterThan(1)
  expect(through(ring('fire'), { matter: { hard: 0.9 }, density: 2.4 }).fire).toBe(0)
  expect(through(ring('frost'), { matter: { hard: 0.3 } }).frost).toBeGreaterThan(3)
  expect(through(ring('spark'), { matter: { conducts: 1, hard: 0.9 } }).carries?.electric).toBeGreaterThan(0.5)
  expect(through(ring('spark'), { matter: { hard: 0.3 } }).carries).toBe(null)
})

test('a ring acts on what goes through it, not on what goes by', () => {
  expect(through(g => void hoop(g, 'fire', 11, 7.5, 1), { matter: { burns: 0.9 } }).fire).toBe(0)
  // One lying flat is crossed by what falls through it, not by what flies over.
  const g = dropped(h => void (far(h), hoop(h, 'fire', 14, 3, 1, Math.PI / 2)), thing({ matter: { burns: 0.9 } }), 14, 5)
  run(g, h => shot(h)!.y < 2)
  expect(shot(g)!.fire).toBeGreaterThan(0)
})

test('bugs and rubble are changed by a ring as a shot is', () => {
  const g = flung(
    h => {
      far(h)
      hoop(h, 'fire', 14, 3, 1.2, Math.PI / 2)
    },
    thing(),
    { x: 0.4, y: 0.3 },
  )
  const plank = block(g, 'wood', 13.6, 4, 0.4, 0.4)
  const b = bug(g, 14.5, 4)
  for (let i = 0; i < 16; i++) tick(g)
  expect(plank.fire).toBeGreaterThan(0)
  expect(b.fire > 0 || b.dead || b.decay > 0.2).toBe(true)
})

test('a waterfall soaks what is soft, puts fire out, takes a charge away, and bears light things down', () => {
  const water = (g: Game) => void fall(g, 11, 9, 0, 1.4)
  expect(through(water, { matter: { hard: 0.1 }, density: 0.6 }).carries?.wet).toBe(1)
  const alight = seeded(() => {
    const g = flung(h => void (far(h), water(h)), thing({ matter: { burns: 0.9 } }), { x: 2.2, y: 0.55 })
    shot(g)!.fire = 3
    run(g, h => (shot(h)?.x ?? 99) > 12.5, 60)

    return shot(g)!
  })
  expect(alight.fire).toBe(0)
  // A light thing is borne down where the water falls; a heavy one is through it before it is.
  expect(through(water, { density: 0.15, matter: { hard: 0.5 } }).x).toBeLessThan(12.5)
  expect(through(() => {}, { density: 0.15, matter: { hard: 0.5 } }).x).toBeGreaterThan(12.5)
  expect(through(water, { density: 5, matter: { hard: 0.5 } }).x).toBeGreaterThan(12.5)
})

test('moving air carries what catches it, and hardly touches a stone', () => {
  const height = (over: Parameters<typeof thing>[0]) => {
    const g = dropped(h => void (far(h), fan(h, 14, 5, 3, 10, 0, 9)), thing(over), 14, 3)
    let top = 0
    run(g, () => {
      top = Math.max(top, shot(g)?.y ?? 0)

      return false
    }, 60)

    return top
  }
  expect(height({ wind: 1, density: 0.2 })).toBeGreaterThan(6)
  expect(height({ wind: 0.05, density: 2.4 })).toBeLessThan(3.2)
  // Off to the side, still air.
  expect(drift({ zones: [] } as unknown as Game, 1, 1, 5, 0, 1, 1, 0.1)).toEqual({ ax: 0, ay: 0 })
})

test('through a portal it comes out of the other as fast as it went in, turned by the two mouths', () => {
  seeded(() => {
    // In flying right, at a mouth that faces left; out of one that faces down.
    const g = flung(h => void (far(h), portals(h, 11, 3, Math.PI, 18, 9, -Math.PI / 2, 2)), thing(), { x: 2.2, y: 0.55 })
    run(g, h => shot(h)!.x > 10.4)
    const before = Math.hypot(shot(g)!.vx, shot(g)!.vy)
    run(g, h => shot(h)!.x > 15, 20)
    const b = shot(g)!
    expect(about(b.x, 0)).toBe(18)
    expect(b.y).toBeLessThan(9.1)
    expect(b.vy).toBeLessThan(-0.85 * before)
    expect(Math.abs(b.vx)).toBeLessThan(0.35 * before)
    expect(shots(g)).toHaveLength(1)
    expect(g.active.has(b.id)).toBe(true)
  })
})

test('a bug goes through a portal too', () => {
  const g = flung(h => void (far(h), portals(h, 14, 2, Math.PI / 2, 5, 6, 0, 1.2)), thing(), { x: 0.4, y: 0.3 })
  const b = bug(g, 14, 3)
  for (let i = 0; i < 18; i++) tick(g)
  const now = bugs(g).find(o => o.x < 12)
  expect(now).toBeDefined()
  expect(now!.vx).toBeGreaterThan(1)
  expect(b.dead).toBe(true)
  expect(bugs(g)).toHaveLength(2)
})

test('the arc drawn is the way it flies, through wind and water and portals', () => {
  for (const [name, build] of [
    ['nothing', () => {}],
    ['wind', (g: Game) => void fan(g, 13, 5, 10, 10, -6, 2)],
    ['a waterfall', (g: Game) => void fall(g, 11, 10, 0, 1.2)],
    ['portals', (g: Game) => void portals(g, 11, 4, Math.PI, 16, 8, 0, 2)],
  ] as const) {
    const item = thing({ wind: 0.7, density: 0.5, matter: { hard: 0.6 } })
    const aim = { x: 1.7, y: 1 }
    const g = flung(h => void (far(h), build(h)), item, aim)
    const planned = (() => {
      const h = flung(k => void (far(k), build(k)), item, aim)
      h.phase = 'aiming'
      h.loaded = item
      h.aim = aim
      h.bodies = h.bodies.filter(b => b.kind !== 'shot')

      return trajectory(h).points
    })()
    expect(planned.length).toBeGreaterThan(15)
    for (let i = 0; i < Math.min(planned.length, 26); i++) {
      tick(g)
      const b = shot(g)!
      expect(`${name} ${i} ${Math.hypot(b.x - planned[i]!.x, b.y - planned[i]!.y) < 0.4}`).toBe(`${name} ${i} true`)
    }
  }
})

test('held up by the air, or falling through two portals for ever, a turn still ends', () => {
  seeded(() => {
    const held = dropped(h => void (far(h), fan(h, 14, 5, 6, 10, 0, 6)), thing({ wind: 1, density: 0.15 }), 14, 4)
    run(held)
    expect(held.phase).not.toBe('flying')
    expect(held.phaseTime).toBeLessThan(15.6)
    const round = dropped(h => void (far(h), portals(h, 14, 1.5, Math.PI / 2, 14, 8, -Math.PI / 2, 1)), thing(), 14, 6)
    run(round, h => shot(h)!.vy < -15, 200)
    expect(shot(round)!.y).toBeGreaterThan(0.5)
    run(round)
    expect(round.phase).not.toBe('flying')
    expect(round.phaseTime).toBeLessThan(15.6)
  })
})

test('a flier is blown about by moving air', () => {
  const at = (vx: number) => {
    const g = flung(h => void (far(h), critter(h, 'flutter', 14, 4), vx && fan(h, 14, 4, 8, 6, vx, 0)), thing(), { x: 0.4, y: 0.3 })
    for (let i = 0; i < 25; i++) tick(g)

    return bugs(g).find(b => b.lift > 0)?.x ?? 0
  }
  expect(at(8) - at(0)).toBeGreaterThan(0.5)
})

/** A round of `matter` fired flat from x 10, y 3, in the world `build` makes, `ticks` ticks on. */
function fired(build: (g: Game) => void, matter: Partial<Matter>, ticks = 8, over: { fade?: boolean; gravity?: number } = {}) {
  const g = flung(h => void (far(h), build(h)), thing({ width: 0.3, height: 0.3 }), { x: 0.4, y: 0.3 })
  const round = { ...powerOf().round!, gravity: 0, matter: matterOf(matter), life: 9, ...over }
  g.pellets.push({ round, x: 10, y: 3, vx: 15, vy: 0, age: 0, color: 0xffffff, done: false, bounces: 0 })
  for (let i = 0; i < ticks; i++) tick(g)

  return g.pellets.filter(p => !p.done)
}

test('what a thing fires goes through gates as well: hot out of fire, live out of sparks, and out of the other portal', () => {
  const [hot] = fired(g => void hoop(g, 'fire', 12, 3, 1), {})
  expect(hot!.round.matter!.heat).toBeGreaterThan(0.8)
  expect(hot!.x).toBeGreaterThan(13)
  expect(fired(g => void hoop(g, 'spark', 12, 3, 1), {})[0]!.round.matter!.electric).toBeGreaterThan(0.5)
  expect(fired(g => void hoop(g, 'fire', 12, 6, 1), {})[0]!.round.matter!.heat).toBe(0)
  const [out] = fired(g => void portals(g, 12, 3, Math.PI, 20, 9, -Math.PI / 2, 1), {})
  expect(about(out!.x, 0)).toBe(20)
  expect(out!.vy).toBeLessThan(-14)
  // Vapour is blown away; a bullet hardly.
  const blown = (fade: boolean) => fired(g => void gale(g, 13, 3, 8, 6, 0, 9), {}, 8, { fade })[0]!.y
  expect(blown(true)).toBeGreaterThan(blown(false) + 0.4)
})

test('frozen, or jolted, a fan stops, and so does its draught', () => {
  const g = flung(h => void (far(h), fan(h, 14, 5, 3, 10, 0, 9)), thing({ width: 0.3, height: 0.3 }), { x: 0.4, y: 0.3 })
  tick(g)
  const up = () => drift(g, 14, 5, 0, 0, 1, 0.36, 0.07).ay
  expect(up()).toBeGreaterThan(10)
  const motor = g.bodies.find(b => b.kind === 'machine')!
  expect(motor.y).toBeLessThan(0.5)
  motor.zap = 0.2
  tick(g)
  expect(up()).toBe(0)
  for (let i = 0; i < 75; i++) {
    g.phaseTime = Math.min(g.phaseTime, 0.5)
    tick(g)
  }
  expect(up()).toBeGreaterThan(10)
  motor.frost = 3
  tick(g)
  expect(up()).toBe(0)
})

test('rock still stops what a gate has changed', () => {
  const b = through(g => void (hoop(g, 'fire', 10, 3, 2), crag(g, 12, 0, 0.6, 9)), { matter: { burns: 0.9 } })
  expect(b.x).toBeLessThan(12)
})
