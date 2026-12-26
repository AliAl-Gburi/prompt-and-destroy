// Barriers that act: what each holds, and the ways through it, none of them force.
import { expect, test } from 'claude-code/testing'

import { block, bug, crag, critter, fire, matterOf, tick, trigger, type Body, type Game, type Matter, type ShotSpec } from '../hooks/engine'
import { noise } from '../hooks/nature'
import { barrier, type Barrier } from '../hooks/world'
import { bugs, flung, powerOf, run, seeded, shot, thing } from './kit/world'

/** A low cave whose one way in, at the left, `mat` fills, a bug just inside it (against it, where it is slime). */
function cave(mat: Barrier): (g: Game) => void {
  return g => {
    bug(g, 24.8, 0)
    crag(g, 17, 1.5, 6, 0.7)
    crag(g, 19.7, 0, 0.6, 1.5)
    barrier(g, mat, 14.6, 0, 0.9, 1.5)
    bug(g, mat === 'slime' ? 15.46 : 15.7, 0)
  }
}

/** Whether what fills the mouth is gone, or the bug in there is, once `item` has been thrown at it `throws` times along `aim`, its power fired `click` ticks on (-1: never). */
function open(mat: Barrier, item: ShotSpec, aim: { x: number; y: number }, throws = 1, click = -1): boolean {
  return seeded(() => {
    const g = flung(cave(mat), item, aim)
    for (let t = 0; t < throws; t++) {
      if (t > 0) {
        if (g.phase !== 'waiting') break
        g.loaded = { ...item, id: `${item.id}-${t}` }
        g.phase = 'aiming'
        g.aim = aim
        expect(fire(g)).toBe(true)
      }
      let i = 0
      run(g, () => {
        if (i++ === click) trigger(g)

        return false
      })
    }

    return !g.bodies.some(b => b.anchored) || !bugs(g).some(b => b.x < 20)
  })
}

/** Low, and hard: straight into the mouth of the cave. */
const IN = { x: 2.4, y: 0.1 }
const AIMS = [0.05, 0.15, 0.25, 0.35, 0.45, 0.6, 0.8, 1].map(a => ({ x: Math.cos(a) * 2.4, y: Math.sin(a) * 2.4 }))

const BALL = thing({ shape: 'circle', density: 1, matter: { hard: 0.5 } })
const STONE = thing({ shape: 'circle', width: 0.8, height: 0.8, density: 2.6, matter: { hard: 0.85 } })

test('no ball and no stone, however thrown, gets at the bug behind any of them', { timeoutMs: 60_000 }, () => {
  for (const mat of ['web', 'slime', 'thorn', 'crystal', 'glacier', 'field'] as const) {
    for (const item of [BALL, STONE]) for (const aim of [...AIMS, IN]) expect(`${mat} ${open(mat, item, aim)}`).toBe(`${mat} false`)
  }
})

/** Whether three throws, one way or another, of a ball that differs from the plain one only so get through it. */
function gets(mat: Barrier, over: Parameters<typeof thing>[0], click = -1): boolean {
  return [0.1, 0.2, 0].some(a => open(mat, thing({ shape: 'circle', density: 1, ...over, matter: { hard: 0.5, ...over?.matter } }), { x: 2.4, y: a }, 3, click))
}

const GHOST = { ability: 'phase', power: powerOf({ strength: 0.5 }) } as const

test('a web gives way to fire, to an edge, to acid, and to a ghost', { timeoutMs: 30_000 }, () => {
  expect(gets('web', { matter: { heat: 0.9 } })).toBe(true)
  expect(gets('web', { matter: { sharp: 0.9, hard: 0.6 } })).toBe(true)
  expect(gets('web', { matter: { acid: 0.9 } })).toBe(true)
  expect(gets('web', GHOST, 12)).toBe(true)
  expect(gets('web', {})).toBe(false)
})

test('slime gives way to heat, to cold and then a tap, and carries a shock to what is behind it', { timeoutMs: 30_000 }, () => {
  expect(gets('slime', { matter: { heat: 0.95 } })).toBe(true)
  expect(gets('slime', { matter: { heat: -0.95 } })).toBe(true)
  expect(gets('slime', { matter: { electric: 0.9, conducts: 0.9 } })).toBe(true)
  expect(gets('slime', { matter: { sharp: 0.9 } })).toBe(false)
})

test('thorns give way to fire, to an edge and to acid; what is soft they cut up', { timeoutMs: 30_000 }, () => {
  expect(gets('thorn', { matter: { heat: 0.95 } })).toBe(true)
  expect(gets('thorn', { matter: { sharp: 1, hard: 0.9 } })).toBe(true)
  expect(gets('thorn', { matter: { acid: 0.95 } })).toBe(true)
  expect(gets('thorn', {})).toBe(false)
  const g = flung(cave('thorn'), thing({ matter: { hard: 0.05 } }), IN)
  run(g, () => false, 40)
  expect(g.bodies.filter(b => b.kind === 'shot' && !b.dead).length).toBeGreaterThan(1)
})

test('crystal gives way to noise, to sudden heat and to sudden cold, and not to a blade', { timeoutMs: 30_000 }, () => {
  expect(gets('crystal', { loud: 1 })).toBe(true)
  expect(gets('crystal', { matter: { heat: 1 } })).toBe(true)
  expect(gets('crystal', { matter: { heat: -1 } })).toBe(true)
  expect(gets('crystal', { matter: { sharp: 1, hard: 1 } })).toBe(false)
})

test('old ice gives way to heat, to noise and to acid, and not to a blade or to cold', { timeoutMs: 30_000 }, () => {
  expect(gets('glacier', { matter: { heat: 0.9 } })).toBe(true)
  expect(gets('glacier', { loud: 0.9 })).toBe(true)
  expect(gets('glacier', { matter: { acid: 0.9 } })).toBe(true)
  expect(gets('glacier', { matter: { sharp: 1, hard: 1 } })).toBe(false)
  expect(gets('glacier', { matter: { heat: -1 } })).toBe(false)
})

test('a force field lets by what is soft, and gives way to water and to a shock', { timeoutMs: 30_000 }, () => {
  expect(gets('field', { matter: { hard: 0.1 }, density: 1.4 })).toBe(true)
  expect(gets('field', { matter: { wet: 1 } })).toBe(true)
  expect(gets('field', { matter: { electric: 0.9, conducts: 0.9 } })).toBe(true)
  expect(gets('field', GHOST, 12)).toBe(true)
  expect(gets('field', { matter: { hard: 1 } })).toBe(false)
})

/** `mat` on open ground at x 14, and the turn begun with nothing going on. */
function yard(mat: Barrier, build: (g: Game) => void = () => {}): { g: Game; b: Body } {
  let b: Body | undefined
  const g = flung(
    h => {
      bug(h, 24.8, 0)
      b = barrier(h, mat, 14, 0, 0.9, 3)
      build(h)
    },
    thing({ width: 0.3, height: 0.3 }),
    { x: 0.4, y: 0.3 },
  )

  return { g, b: b! }
}

test('bugs and rubble obey the same laws', () => {
  // A plank thrown at a web hangs in it; a bug blown on thorns dies; a bug, being soft, walks out through a field.
  const { g } = yard('web')
  const plank = block(g, 'wood', 12, 1.2, 0.5, 0.3)
  plank.vx = 14
  for (let i = 0; i < 20; i++) tick(g)
  expect(Math.abs(plank.vx)).toBeLessThan(0.3)
  expect(plank.y).toBeGreaterThan(0.9)
  const t = yard('thorn').g
  const b = bug(t, 12.4, 0.3)
  b.vx = 5
  for (let i = 0; i < 20; i++) tick(t)
  expect(b.dead).toBe(true)
  const f = yard('field').g
  const c = bug(f, 12.6, 0.4)
  c.vx = 9
  c.vy = 2
  for (let i = 0; i < 12; i++) tick(f)
  expect(c.x).toBeGreaterThan(14.6)
})

test('so do the rounds a thing fires: water shorts a field on its way through, a dull bullet it turns back, and spikes cut a web', () => {
  const fired = (mat: Barrier, matter: Partial<Matter>, rounds = 3) => {
    const { g, b } = yard(mat)
    const round = { ...powerOf().round!, gravity: 0, life: 9, matter: matterOf(matter) }
    let past = false
    for (let i = 0; i < 40; i++) {
      if (i < rounds) g.pellets.push({ round, x: 11, y: 1.5, vx: 18, vy: 0, age: 0, color: 0xffffff, done: false, bounces: 0 })
      tick(g)
      if (g.pellets.some(p => p.x > 14.6)) past = true
    }

    return { past, held: !b.dead }
  }
  expect(fired('field', { wet: 1, hard: 0 })).toEqual({ past: true, held: false })
  expect(fired('field', { hard: 0.8 })).toEqual({ past: false, held: true })
  expect(fired('web', { hard: 0.7, sharp: 0.9 }, 4)).toEqual({ past: true, held: false })
  expect(fired('web', { hard: 0.8 })).toEqual({ past: false, held: true })
  expect(fired('crystal', { hard: 1, sharp: 1 }, 6)).toEqual({ past: false, held: true })
  expect(fired('thorn', { heat: 0.9, hard: 0 }).held).toBe(false)
})

test('a barrier stands where it is put, whatever hits it, and is gone for good once it gives way', () => {
  const { g, b } = yard('crystal')
  const at = [b.x, b.y, b.a]
  const rock = block(g, 'metal', 12, 1, 0.8, 0.8)
  rock.vx = 25
  for (let i = 0; i < 25; i++) tick(g)
  expect([b.x, b.y, b.a]).toEqual(at)
  expect(b.dead).toBe(false)
  noise(g, 13, 1, 1)
  noise(g, 13, 1, 1)
  tick(g)
  expect(b.dead).toBe(true)
  expect(g.bodies.includes(b)).toBe(false)
})

test('what a web holds falls when the web goes', () => {
  const { g, b } = yard('web')
  const plank = block(g, 'stone', 12, 1.6, 0.4, 0.4)
  plank.vx = 14
  for (let i = 0; i < 20; i++) tick(g)
  const held = plank.y
  expect(held).toBeGreaterThan(1)
  b.fire = 3
  for (let i = 0; i < 45; i++) {
    g.phaseTime = Math.min(g.phaseTime, 0.5)
    tick(g)
  }
  expect(b.dead).toBe(true)
  expect(plank.y).toBeLessThan(0.5)
})

test('soaked, a soft thing shorts a field it could not have been stopped by, and a hard one that is dripping does too', () => {
  const { g, b } = yard('field')
  const s = shot(g)!
  s.x = 12.6
  s.y = 1
  s.vx = 10
  s.matter = { ...s.matter, hard: 0.6, wet: 0.9 }
  for (let i = 0; i < 12; i++) tick(g)
  expect(b.dead).toBe(true)
})

test('crystal flies apart when it cracks: its shards cut down what is near, on either side, but not through steel or rock', () => {
  seeded(() => {
    const at: Record<string, number> = {}
    const g = flung(
      h => {
        bug(h, 25, 0)
        barrier(h, 'crystal', 15, 0, 0.7, 2)
        at.before = bug(h, 13.4, 0).id
        at.behind = bug(h, 16.4, 0).id
        crag(h, 18, 0, 0.4, 1.2)
        at.hidden = bug(h, 18.8, 0).id
        at.steel = critter(h, 'ironback', 17.3, 0).id
      },
      thing({ width: 0.3, height: 0.3 }),
      { x: -0.6, y: 0.5 },
    )
    for (let i = 0; i < 4; i++) noise(g, 14.4, 1, 1)
    tick(g)
    expect(g.bodies.some(b => b.anchored && !b.dead)).toBe(false)
    for (let i = 0; i < 3; i++) tick(g)
    const lives = Object.fromEntries(Object.entries(at).map(([k, id]) => [k, g.bodies.some(b => b.id === id && !b.dead)]))
    expect(lives).toEqual({ before: false, behind: false, hidden: true, steel: true })
  })
})
