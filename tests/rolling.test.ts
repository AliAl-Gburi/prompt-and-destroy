import { expect, test } from 'claude-code/testing'

import { INERT, fire, matterOf, newGame, setForge, settleNow, tick, type Game, type Matter, type ShotSpec } from '../hooks/engine'

// Rolling resistance: what rolls loses speed steadily on what it rolls on,
// the more the softer and grippier the two, read from the same numbers as
// every other law, and none for a box, which tips rather than rolls.

/** A round thing as the Forge might make one: 0.8 m across, as heavy as stone, unless `extra` says otherwise. */
function ball(name: string, matter: Partial<Matter>, extra: Partial<ShotSpec> = {}): ShotSpec {
  return {
    id: name,
    prompt: name,
    name,
    width: 0.8,
    height: 0.8,
    density: 3,
    friction: 0.7,
    bounce: 0.1,
    color: '#8899aa',
    shape: 'circle',
    points: [],
    ability: 'none',
    power: {
      name: '',
      from: [0, 0],
      facing: 'around',
      aim: 'target',
      round: {
        art: '',
        look: '',
        width: 0.15,
        height: 0.15,
        color: '',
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
    },
    matter: matterOf(matter),
    traits: [],
    art: '',
    quip: '',
    ...extra,
  }
}

const BOULDER = ball('boulder', { hard: 0.75, dissolves: 0.5 })
const STEEL = ball('steel ball', { hard: 0.9, iron: 1, conducts: 1 }, { width: 0.5, height: 0.5, density: 7.8, friction: 0.4, bounce: 0.3 })
const CLAY = ball('clay ball', { hard: 0.15, wet: 0.2 }, { width: 0.5, height: 0.5, density: 1.8, friction: 0.8, bounce: 0 })
/** A regular octagon 0.8 m across its corners, a face down. */
const OCTAGON = ball(
  'stone octagon',
  { hard: 0.75 },
  { shape: 'polygon', points: [...Array(8)].map((_, i) => [0.4 * Math.cos(Math.PI / 8 + (i * Math.PI) / 4), 0.4 * Math.sin(Math.PI / 8 + (i * Math.PI) / 4)] as [number, number]) },
)
const CRATE = ball('crate', { burns: 0.7, hard: 0.35 }, { shape: 'box', density: 0.6, friction: 0.65 })

/** Open ground, a bug parked behind the sling so the turn runs until all is still. */
function field(): Game {
  const g = newGame(1, 0)
  const bug = g.bodies.find(b => b.kind === 'bug')!
  g.bodies = g.bodies.filter(b => b.kind === 'ground' || b === bug)
  g.arbiters = new Map()
  bug.x = 0.5
  bug.y = bug.hh
  settleNow(g)

  return g
}

/** `item` flung 40° up with `pull` of a full pull: how far it went on along the ground from where it first came down, and how long the turn took. */
function thrown(item: ShotSpec, pull: number): { rolled: number; turn: number } {
  const g = field()
  expect(setForge(g, { status: 'ready', item, note: null })).toBe(true)
  g.aim = { x: Math.cos(0.7) * pull * 2.4, y: Math.sin(0.7) * pull * 2.4 }
  expect(fire(g)).toBe(true)
  const shot = g.bodies.find(b => b.kind === 'shot')!
  let landed = NaN
  for (let i = 0; i < 500 && g.phase === 'flying'; i++) {
    tick(g)
    if (Number.isNaN(landed) && shot.y < shot.r + 0.05) landed = shot.x
  }
  expect(shot.dead).toBe(false)

  return { rolled: shot.x - landed, turn: g.phaseTime }
}

test('a round thing thrown softly comes to rest a few meters on, soon after it lands', () => {
  for (const pull of [0.15, 0.25]) {
    const { rolled, turn } = thrown(BOULDER, pull)
    expect(rolled).toBeLessThan(3)
    expect(turn).toBeLessThan(5)
  }
})

test('thrown hard, it still rolls a long way', () => {
  expect(thrown(BOULDER, 0.55).rolled).toBeGreaterThan(6)
})

test('the softer and grippier, the sooner it stops: steel rolls on, clay soon stops', () => {
  const steel = thrown(STEEL, 0.25).rolled
  const stone = thrown(BOULDER, 0.25).rolled
  const clay = thrown(CLAY, 0.25).rolled
  expect(steel).toBeGreaterThan(stone)
  expect(stone).toBeGreaterThan(clay)
})

test('an octagon rolls to rest as a round thing does, rather than rocking on a corner', () => {
  expect(thrown(OCTAGON, 0.4).turn).toBeLessThan(3.5)
})

test('a crate, which tips rather than rolls, stops where it lands', () => {
  expect(Math.abs(thrown(CRATE, 0.25).rolled)).toBeLessThan(0.2)
})
