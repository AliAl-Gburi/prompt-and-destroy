import { expect, test } from 'claude-code/testing'

import {
  INERT,
  MOVE_NAMES,
  blastHarm,
  blastRadius,
  bugsLeft,
  dice,
  elementCode,
  fire,
  matterOf,
  newGame,
  settleNow,
  tick,
  trigger,
  type Ability,
  type Body,
  type Game,
  type Matter,
  type Power,
  type ShotSpec,
} from '../hooks/engine'
import { ABILITIES, FORGE_SYSTEM } from '../hooks/forge'
import { fly } from '../hooks/replay'
import { animation, postedLength, vector } from '../hooks/vector'

/** A plain box of a thing with `move` for its power, as the Forge might make one. */
function thing(move: Ability, power: Partial<Power> = {}, extra: Partial<ShotSpec> = {}): ShotSpec {
  return {
    id: `${move}-${JSON.stringify(power)}-${JSON.stringify(extra.matter ?? {})}`,
    prompt: move,
    name: move,
    width: 0.7,
    height: 0.7,
    density: 1.5,
    friction: 0.5,
    bounce: 0.2,
    color: '#8899aa',
    shape: 'box',
    points: [],
    ability: move,
    power: {
      name: '',
      from: [0, 0],
      facing: 'right',
      aim: 'target',
      round: {
        art: '',
        look: '',
        width: 0.15,
        height: 0.15,
        color: '#ffd166',
        count: 5,
        every: 0.1,
        spread: 4,
        speed: 18,
        gravity: 0.6,
        punch: 1,
        blast: 0,
        pierce: 'none',
        bounce: 0,
        matter: INERT,
        life: 2,
        fade: false,
        turn: 'spin',
        trail: '',
      },
      ...power,
    },
    matter: matterOf({ hard: 0.5 }),
    traits: [],
    art: '',
    quip: '',
    ...extra,
  }
}

/** Runs `f` with the world's dice loaded to fall the same way every time. */
function seeded<T>(f: () => T, seed = 1): T {
  const fair = dice.roll
  let s = seed
  dice.roll = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
  try {
    return f()
  } finally {
    dice.roll = fair
  }
}

/** `level`, the thing flung along `aim`, its power fired once the shot is past `atX` (or `never`). */
function thrown(level: number, item: ShotSpec, atX: number | 'never' = 13, aim = { x: 1.9, y: 1.2 }): Game {
  const g = newGame(level, 0)
  settleNow(g)
  g.loaded = item
  g.phase = 'aiming'
  g.aim = aim
  expect(fire(g)).toBe(true)
  for (let i = 0; i < 90 && (g.phase as string) === 'flying' && atX !== 'never'; i++) {
    const shot = g.bodies.find(b => b.kind === 'shot' && g.active.has(b.id))
    if (shot && shot.x >= atX) break
    tick(g)
  }
  if (atX !== 'never') trigger(g)

  return g
}

/** Ticks to the end of the turn (or `limit` ticks). */
function play(g: Game, limit = 500): Game {
  for (let i = 0; i < limit && g.phase === 'flying'; i++) tick(g)

  return g
}

/** Where everything is, to a fifth of a meter, what is at work on it, and how far it is eaten away and charred. */
function scene(g: Game, kinds: string[]): string {
  return g.bodies
    .filter(b => kinds.includes(b.kind))
    .map(b => `${b.kind}${Math.round(b.x * 5)},${Math.round(b.y * 5)}${elementCode(b)}${Math.round(b.decay * 10)}${Math.round(b.char * 10)}`)
    .sort()
    .join(';')
}

/** How a turn went: where the shots flew, a look every few ticks, and how the world ended up, the score and all. */
function outcome(g: Game, limit = 300): string {
  const flight: string[] = []
  for (let i = 0; i < limit && g.phase === 'flying'; i++) {
    if (i % 6 === 0) flight.push(scene(g, ['shot']))
    tick(g)
  }

  return `${flight.join('/')}|${g.score}|${scene(g, ['block', 'bug', 'shot'])}`
}

const shotsOf = (g: Game): Body[] => g.bodies.filter(b => b.kind === 'shot' && !b.dead)

/** A flat throw into the thick of the biggest bunker line, its power fired over it. */
const LOW = { x: 2.1, y: 0.9 }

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

test('what goes off breaks far more the more violently it goes off: a nuke clears what a firecracker scratches', () => {
  // Blocks and bugs gone after one throw, against the level as it stood.
  const gone = (explodes: number, width: number, height: number) =>
    seeded(() => {
      const g = thrown(7, thing('explode', {}, { width, height, matter: matterOf({ explodes, burns: 1, hard: 0.4 }) }), 15.5)
      const blocks = (h: Game) => h.bodies.filter(b => b.kind === 'block' && !b.dead).length
      const fresh = newGame(7, 0)
      settleNow(fresh)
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

test('every move does something of its own: no two leave the world the same', { timeoutMs: 60_000 }, () => {
  const seen = new Map<string, string>()
  for (const m of [...MOVE_NAMES, 'none'] as Ability[]) {
    const end = seeded(() => outcome(thrown(11, thing(m, {}, { matter: matterOf({ hard: 0.5, heat: 0.6, iron: 0.4 }) }), 14.5, LOW)))
    expect(seen.get(end) ?? m).toBe(m)
    seen.set(end, m)
  }
})

test('eighty and more powers: moves, what they give off and the moves after them, each its own', { timeoutMs: 120_000 }, () => {
  const heat = { heat: 1, burns: 0.3, hard: 0.4 }
  const cold = { heat: -0.9, wet: 0.5, hard: 0.5 }
  const wet = { wet: 1, hard: 0.1 }
  const live = { electric: 1, conducts: 1, hard: 0.6 }
  const acid = { acid: 1, hard: 0.3 }
  type Recipe = [Ability, Partial<Power>, Partial<Matter>?]
  const recipes: Recipe[] = MOVE_NAMES.map(m => [m, {}] as Recipe)
  for (const m of [heat, cold, wet, live, acid]) recipes.push(['nova', {}, m], ['aura', {}, m])
  recipes.push(['wave', {}, heat], ['wave', {}, acid], ['wave', {}, live])
  // A power's blast is never less than a firecracker's: the more violent a thing past that, the bigger.
  recipes.push(['explode', {}, { explodes: 0.55, hard: 0.4 }], ['explode', {}, { explodes: 0.75, hard: 0.4 }], ['explode', {}, { explodes: 1, hard: 0.4 }])
  recipes.push(['explode', {}, { explodes: 0.6, ...cold }], ['explode', {}, { explodes: 0.6, ...acid }])
  for (const then of ['explode', 'nova', 'shockwave', 'quake', 'lightning'] as Ability[]) {
    for (const first of ['split', 'swarm', 'rain', 'drill', 'dive', 'seek', 'teleport', 'heavy'] as Ability[]) recipes.push([first, { then }, heat])
  }
  recipes.push(['vortex', { then: 'explode' }], ['implode', { then: 'nova' }, cold], ['lift', { then: 'shockwave' }], ['tornado', { then: 'lightning' }])
  recipes.push(['split', { count: 5 }], ['swarm', { count: 12 }], ['rain', { count: 9 }], ['clone', { count: 3 }], ['chain', { count: 8 }], ['lightning', { count: 3 }])
  recipes.push(['vortex', { strength: 1, reach: 7 }], ['shockwave', { strength: 1, reach: 6 }], ['quake', { strength: 1 }], ['gust', { strength: 1 }])
  recipes.push(['nova', { gives: matterOf({ heat: -1, wet: 0.6 }) }], ['aura', { gives: matterOf({ acid: 1 }), reach: 3 }])
  expect(recipes.length).toBeGreaterThanOrEqual(80)

  const seen = new Map<string, string>()
  for (const [move, power, matter] of recipes) {
    const name = `${move} ${JSON.stringify(power)} ${JSON.stringify(matter ?? {})}`
    const end = seeded(() => outcome(thrown(11, thing(move, power, { matter: matterOf({ hard: 0.5, ...matter }) }), 14.5, LOW)))
    expect(seen.get(end) ?? name).toBe(name)
    seen.set(end, name)
  }
  expect(seen.size).toBeGreaterThanOrEqual(80)
})

test('a power set out by the Forge acts as hard, as far and as many as it says, clamped', () => {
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

test('a move after the first comes when what it left flying next strikes something: each bomblet goes off', () => {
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

test('a move that used the shot up makes the next where its effect ends, or at once', () => {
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

test('a bomb, a burst and a shattering thing go off by themselves on what they hit; the rest wait for a click', () => {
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

test('a seeking shot locks on to the nearest bug it can see and flies straight at it until it strikes', () => {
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

test('what a shot gives off is what a burst of it does: fire lights wood, cold freezes, a discharge kills, acid eats', () => {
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
    const g = newGame(4, 0)
    settleNow(g)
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

test('lightning strikes the first thing over the bug; a magnet yanks steel and leaves wood be', () => {
  seeded(() => {
    const g = newGame(5, 0)
    settleNow(g)
    const bugs = bugsLeft(g)
    const hit = thrown(5, thing('lightning', { count: 3 }), 10)
    expect(hit.effects.filter(fx => fx.kind === 'bolt').length).toBe(3)
    for (const fx of hit.effects.filter(fx => fx.kind === 'bolt')) expect(fx.y).toBeGreaterThan(fx.y2!)
    expect(bugsLeft(play(hit))).toBeLessThan(bugs)
  })
  seeded(() => {
    const g = thrown(10, thing('magnet', { reach: 8 }), 14)
    const steel = g.bodies.filter(b => b.mat === 'metal')
    const wood = g.bodies.filter(b => b.mat === 'wood')
    expect(Math.max(...steel.map(b => Math.hypot(b.vx, b.vy)))).toBeGreaterThan(3)
    expect(Math.max(...wood.map(b => Math.hypot(b.vx, b.vy)))).toBeLessThan(1)
  })
})

test('a quake, a lift, a twister and a wave hold the turn while they act, and move what they reach', () => {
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

test('every move is drawn as a flight within what a post carries, well formed', { timeoutMs: 60_000 }, () => {
  for (const m of MOVE_NAMES) {
    seeded(() => {
      const g = thrown(11, thing(m, { count: 12 }, { matter: matterOf({ heat: 1, explodes: 0.9, electric: 1, hard: 0.5 }) }), 14)
      const svg = animation(fly(g).rec)
      expect(postedLength(svg)).toBeLessThanOrEqual(98_000)
      for (const tag of svg.match(/<[a-zA-Z][^>]*>/g) ?? []) {
        const names = [...tag.matchAll(/\s([a-zA-Z:-]+)=/g)].map(x => x[1])
        expect(new Set(names).size).toBe(names.length)
      }
      const opens = (svg.match(/<[a-zA-Z][^>]*>/g) ?? []).filter(t => !t.endsWith('/>')).length
      expect(opens).toBe((svg.match(/<\/[a-zA-Z]+>/g) ?? []).length)
    })
  }
})

test('the busiest flights and frames fit in a post as the desktop counts it, quotes and all', { timeoutMs: 120_000 }, () => {
  // The desktop refuses a post whose JSON is over 100,000 characters. A cloud of the most violent
  // bombs, each of which goes off where it lands, burning, shocking and eating all it reaches, on
  // the levels with the most standing in them.
  const worst = matterOf({ heat: 1, burns: 1, explodes: 1, electric: 0.6, acid: 0.4, hard: 0.6 })
  let biggest = 0
  for (const level of [11, 23]) {
    for (const move of ['swarm', 'rain', 'split', 'shatter', 'wave'] as Ability[]) {
      for (const [aim, click] of [[{ x: 1.9, y: 1.2 }, 6], [{ x: 1.6, y: 1.5 }, 18]] as const) {
        seeded(() => {
          const g = newGame(level, 0)
          settleNow(g)
          g.loaded = thing(move, { count: 12, strength: 1, then: 'explode' }, { width: 0.5, height: 1.2, matter: worst })
          g.phase = 'aiming'
          g.aim = aim
          expect(fire(g)).toBe(true)
          for (let i = 0; i < click; i++) tick(g)
          trigger(g)
          for (let i = 0; i < 6; i++) tick(g)
          const still = vector(g).svg
          const flight = animation(fly(g).rec)
          for (const [svg, anim] of [[still, false], [flight, true]] as const) {
            const post = JSON.stringify({ type: 'frame', seq: 99, anim, svg, alt: 'The shot in flight.', results: [] })
            biggest = Math.max(biggest, post.length)
            expect(post.length).toBeLessThanOrEqual(100_000)
          }
        }, level * 31 + click)
      }
    }
  }
  // Some came near enough to the limit to need the plainer drawing.
  expect(biggest).toBeGreaterThan(90_000)
})
