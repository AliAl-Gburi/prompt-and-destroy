// What a click mid-air does: each move, how it is set, and what comes after it.
import { expect, test } from 'claude-code/testing'

import { MOVE_NAMES, blastHarm, blastRadius, block, bug, bugsLeft, crag, elementCode, fire, matterOf, tick, trigger, type Ability, type Body, type Game, type Power } from '../hooks/engine'
import { ABILITIES, FORGE_SYSTEM } from '../hooks/forge'
import { barrier } from '../hooks/world'
import { thing, thrown, play, shotsOf } from './kit/moves'
import { scene } from './kit/scenes'
import { dropped, seeded, shot, thing as item } from './kit/world'

test('a blast is as wide as how violently a thing goes off and how much of it there is, and far harder the wider', () => {
  const firecracker = blastRadius(0.4, 0.3 * 0.3)
  const dynamite = blastRadius(0.8, 0.3 * 0.6)
  const bomb = blastRadius(0.9, 0.7 * 0.7)
  const nuke = blastRadius(1, 2 * 0.8)
  expect(firecracker).toBeLessThan(1.5)
  expect(dynamite).toBeGreaterThan(2.5)
  expect(bomb).toBeGreaterThan(4)
  expect(nuke).toBeGreaterThan(7.5)
  // The heart of the blast: a firecracker splits wood, dynamite stone, a bomb steel.
  expect(blastHarm(firecracker)).toBeGreaterThan(3.2)
  expect(blastHarm(dynamite)).toBeGreaterThan(9)
  expect(blastHarm(bomb)).toBeGreaterThan(16)
  expect(blastHarm(nuke)).toBeGreaterThan(10 * blastHarm(firecracker))
})

test('what goes off breaks far more the more violently it goes off: a nuke clears what a firecracker scratches', { timeoutMs: 30_000 }, () => {
  // Blocks and bugs gone after one throw, against the level as it stood.
  const gone = (explodes: number, width: number, height: number) =>
    seeded(() => {
      const g = thrown(7, thing('explode', {}, { width, height, matter: matterOf({ explodes, burns: 1, hard: 0.4 }) }), 15.5)
      const blocks = (h: Game) => h.bodies.filter(b => b.kind === 'block' && !b.dead).length
      const fresh = scene(7)
      play(g)

      return { blocks: blocks(fresh) - blocks(g), bugs: bugsLeft(fresh) - bugsLeft(g) }
    })
  const firecracker = gone(0.4, 0.3, 0.3)
  const bomb = gone(0.9, 0.7, 0.7)
  const nuke = gone(1, 2, 0.8)
  expect(firecracker.blocks).toBeLessThanOrEqual(1)
  expect(bomb.blocks).toBeGreaterThan(firecracker.blocks + 2)
  expect(nuke.blocks).toBeGreaterThan(bomb.blocks)
  expect(nuke.bugs).toBeGreaterThan(firecracker.bugs)
  expect(nuke.bugs).toBeGreaterThanOrEqual(5)
})

test('the Forge is told of every move the engine makes, and reads every one', () => {
  expect([...ABILITIES].sort()).toEqual([...MOVE_NAMES].sort())
  expect(MOVE_NAMES.length).toBeGreaterThanOrEqual(36)
  for (const m of MOVE_NAMES) expect(FORGE_SYSTEM).toContain(`"${m}":`)
})

test('a power set out by the Forge acts as hard, as far and as many as it says, clamped', { timeoutMs: 30_000 }, () => {
  // Made in the open air, where nothing stands in the way of a copy.
  const pieces = (move: Ability, count: number) => seeded(() => shotsOf(thrown(5, thing(move, { count }), 9)).length)
  expect(pieces('split', 0)).toBe(3)
  expect(pieces('split', 5)).toBe(5)
  expect(pieces('split', 40)).toBe(5)
  expect(pieces('swarm', 0)).toBe(8)
  expect(pieces('swarm', 12)).toBe(12)
  expect(pieces('clone', 2)).toBe(3)
  // A stronger vortex reaches further and lasts longer.
  const vortex = (power: Partial<Power>) => seeded(() => thrown(5, thing('vortex', power)).effects.find(fx => fx.kind === 'vortex')!)
  expect(vortex({}).r).toBe(4.5)
  expect(vortex({ reach: 7 }).r).toBe(7)
  expect(vortex({ reach: 70 }).r).toBe(8)
  expect(vortex({ strength: 1 }).life).toBeGreaterThan(vortex({ strength: 0 }).life)
})

test('a move after the first comes when what it left flying next strikes something: each bomblet goes off', { timeoutMs: 30_000 }, () => {
  const blasts = (then?: Ability) =>
    seeded(() => {
      const g = thrown(5, thing('split', then ? { then } : {}, { matter: matterOf({ explodes: 0.7, hard: 0.4 }) }), 13, { x: 2.1, y: 0.9 })
      expect(shotsOf(g).every(b => b.armed === (then ?? 'none'))).toBe(true)
      let n = 0
      for (let i = 0; i < 300 && g.phase === 'flying'; i++) {
        tick(g)
        n += g.effects.filter(fx => fx.kind === 'blast' && fx.t < 0.05).length
      }

      return n
    })
  expect(blasts()).toBe(0)
  expect(blasts('explode')).toBe(3)
})

test('a move that used the shot up makes the next where its effect ends, or at once', { timeoutMs: 30_000 }, () => {
  seeded(() => {
    const g = thrown(5, thing('vortex', { then: 'explode' }, { matter: matterOf({ explodes: 0.6, hard: 0.4 }) }))
    const vortex = g.effects.find(fx => fx.kind === 'vortex')!
    expect(vortex.then).toBe('explode')
    expect(g.effects.some(fx => fx.kind === 'blast')).toBe(false)
    for (let i = 0; i < 60 && !g.effects.some(fx => fx.kind === 'blast'); i++) tick(g)
    expect(g.effects.some(fx => fx.kind === 'blast')).toBe(true)
  })
  seeded(() => {
    const g = thrown(5, thing('explode', { then: 'nova' }, { matter: matterOf({ explodes: 0.6, heat: 1, hard: 0.4 }) }))
    expect(g.effects.filter(fx => fx.kind === 'ring').length).toBeGreaterThanOrEqual(2)
  })
})

test('a bomb, a burst and a shattering thing go off by themselves on what they hit; the rest wait for a click', { timeoutMs: 30_000 }, () => {
  for (const [move, goes] of [['explode', true], ['nova', true], ['shatter', true], ['vortex', false], ['quake', false]] as const) {
    seeded(() => {
      const g = play(thrown(5, thing(move), 'never'))
      expect(g.abilityUsed).toBe(goes)
    })
  }
})

test('a shot that teleports appears over the nearest bug and drops on it', () => {
  seeded(() => {
    const g = thrown(5, thing('teleport'), 9)
    const shot = shotsOf(g)[0]!
    const bug = g.bodies.filter(b => b.kind === 'bug').sort((a, b) => Math.hypot(a.x - 9, a.y - 2) - Math.hypot(b.x - 9, b.y - 2))[0]!
    expect(Math.abs(shot.x - bug.x)).toBeLessThan(0.1)
    expect(shot.y).toBeGreaterThan(bug.y)
    expect(shot.vy).toBeLessThan(0)
  })
})

test('a blink goes only where it can see: rock and whatever else shelters hides a bug from it, wood does not', () => {
  seeded(() => {
    /** Where a thing in the air at x 11 blinks to, `wall` standing at x 14 before a bug, another far off and up in the open. */
    const to = (wall: (g: Game) => void, other = true) => {
      const g = dropped(h => {
        bug(h, 15.5, 0)
        crag(h, 21, 0, 1.4, 4)
        if (other) bug(h, 21, 4)
        wall(h)
      }, item({ ability: 'teleport' }), 11, 1.2, 8)
      trigger(g)

      return shot(g)!
    }
    const none = to(() => {})
    expect(Math.abs(none.x - 15.5)).toBeLessThan(0.1)
    expect(Math.abs(to(g => void block(g, 'wood', 14, 0, 0.4, 1.8)).x - 15.5)).toBeLessThan(0.1)
    for (const wall of [(g: Game) => void crag(g, 14, 0, 0.4, 1.8), (g: Game) => void barrier(g, 'field', 14, 0, 0.4, 1.8), (g: Game) => void barrier(g, 'crystal', 14, 0, 0.4, 1.8)]) {
      expect(Math.abs(to(wall).x - 21)).toBeLessThan(0.1)
      // With none to be seen it skips on along its flight, as far as nothing is in its way, still flying.
      const on = to(wall, false)
      expect(on.x).toBeGreaterThan(12)
      expect(on.x).toBeLessThan(13.8)
      expect(on.vx).toBeGreaterThan(6)
    }
    // (Over the top of the wall it sees down behind it.)
    const over = dropped(h => {
      bug(h, 15.5, 0)
      crag(h, 14, 0, 0.4, 2)
    }, item({ ability: 'teleport' }), 14, 4)
    trigger(over)
    expect(Math.abs(shot(over)!.x - 15.5)).toBeLessThan(0.1)
  })
})

test('a seeking shot locks on to the nearest bug it can see and flies straight at it until it strikes', { timeoutMs: 30_000 }, () => {
  for (const level of [3, 4, 5, 7]) {
    seeded(() => {
      const g = thrown(level, thing('seek'), 9)
      const shot = shotsOf(g)[0]!
      const quarry = g.bodies.find(b => b.id === shot.quarry)!
      expect(quarry.kind).toBe('bug')
      for (let i = 0; i < 6; i++) tick(g)
      // Headed at it, not falling away from it.
      const toward = ((quarry.x - shot.x) * shot.vx + (quarry.y - shot.y) * shot.vy) / (Math.hypot(quarry.x - shot.x, quarry.y - shot.y) * Math.hypot(shot.vx, shot.vy))
      expect(quarry.dead || toward > 0.9).toBe(true)
      const before = bugsLeft(g) + (quarry.dead ? 1 : 0)
      expect(bugsLeft(play(g))).toBeLessThan(before)
    })
  }
})

test('a drill bores clean through steel; a ghost passes through what stands and turns solid inside it', () => {
  seeded(() => {
    const g = thrown(6, thing('drill'), 12, { x: 2.3, y: 0.5 })
    const steel = () => g.bodies.filter(b => b.mat === 'metal' && !b.dead).length
    const before = steel()
    play(g)
    expect(steel()).toBeLessThan(before)
  })
  seeded(() => {
    const g = thrown(5, thing('phase'), 12)
    const shot = shotsOf(g)[0]!
    expect(shot.ghost).toBeGreaterThan(0)
    expect(elementCode(shot)).toContain('g')
    // While ghostly it touches nothing it passes.
    for (let i = 0; i < 10; i++) {
      tick(g)
      expect([...g.arbiters.values()].some(a => (a.a === shot || a.b === shot) && a.a.kind !== 'ground' && a.b.kind !== 'ground')).toBe(false)
    }
  })
})

test('what a shot gives off is what a burst of it does: fire lights wood, cold freezes, a discharge kills, acid eats', { timeoutMs: 30_000 }, () => {
  const near = (g: Game, f: (b: Body) => boolean) => g.bodies.filter(b => !b.dead && f(b)).length
  seeded(() => {
    const g = thrown(4, thing('nova', { reach: 5 }, { matter: matterOf({ heat: 1, hard: 0.4 }) }), 15)
    expect(near(g, b => b.fire > 0 && b.mat === 'wood')).toBeGreaterThan(0)
  })
  seeded(() => {
    const g = thrown(4, thing('nova', { reach: 5, strength: 1 }, { matter: matterOf({ heat: -1, hard: 0.4 }) }), 15)
    expect(near(g, b => b.frost > 0)).toBeGreaterThan(0)
  })
  seeded(() => {
    const g = scene(4)
    const bugs = bugsLeft(g)
    const hit = play(thrown(4, thing('nova', { reach: 5 }, { matter: matterOf({ electric: 1, hard: 0.4 }) }), 15))
    expect(bugsLeft(hit)).toBeLessThan(bugs)
  })
  seeded(() => {
    const g = thrown(4, thing('nova', { reach: 5 }, { matter: matterOf({ acid: 1, hard: 0.4 }) }), 15)
    expect(near(g, b => b.corrode > 0)).toBeGreaterThan(0)
  })
  // What it gives off can be other than what it is: a steel can of freezing foam.
  seeded(() => {
    const g = thrown(4, thing('nova', { reach: 5, strength: 1, gives: matterOf({ heat: -1, wet: 0.6 }) }, { matter: matterOf({ hard: 0.9, iron: 1 }) }), 15)
    expect(near(g, b => b.frost > 0 || b.chill > 0)).toBeGreaterThan(0)
  })
})

test('lightning strikes the first thing over the bug; a magnet yanks steel and leaves wood be', { timeoutMs: 30_000 }, () => {
  seeded(() => {
    const g = scene(5)
    const bugs = bugsLeft(g)
    const hit = thrown(5, thing('lightning', { count: 3 }), 10)
    expect(hit.effects.filter(fx => fx.kind === 'bolt').length).toBe(3)
    for (const fx of hit.effects.filter(fx => fx.kind === 'bolt')) expect(fx.y).toBeGreaterThan(fx.y2!)
    expect(bugsLeft(play(hit))).toBeLessThan(bugs)
  })
  seeded(() => {
    const g = thrown(8, thing('magnet', { reach: 8 }), 14)
    const steel = g.bodies.filter(b => b.mat === 'metal')
    const wood = g.bodies.filter(b => b.mat === 'wood')
    expect(Math.max(...steel.map(b => Math.hypot(b.vx, b.vy)))).toBeGreaterThan(3)
    expect(Math.max(...wood.map(b => Math.hypot(b.vx, b.vy)))).toBeLessThan(1)
  })
})

test('a quake, a lift, a twister and a wave hold the turn while they act, and move what they reach', { timeoutMs: 30_000 }, () => {
  for (const move of ['quake', 'lift', 'tornado', 'wave'] as Ability[]) {
    seeded(() => {
      const g = thrown(5, thing(move), 15)
      const fx = g.effects.find(e => e.kind === move)!
      expect(fx).toBeDefined()
      const start = new Map(g.bodies.map(b => [b, { x: b.x, y: b.y }]))
      for (let i = 0; i < Math.round(fx.life / 0.04) - 2; i++) {
        tick(g)
        expect(g.phase).toBe('flying')
      }
      const moved = g.bodies.filter(b => b.kind !== 'shot' && b.kind !== 'ground' && Math.hypot(b.x - start.get(b)!.x, b.y - start.get(b)!.y) > 0.3)
      expect(moved.length).toBeGreaterThan(0)
    })
  }
})
