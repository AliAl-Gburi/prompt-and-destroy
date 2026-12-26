// Throws to compare moves by: the same thing, the same throw, another power.
import { expect } from 'claude-code/testing'

import {
  INERT,
  elementCode,
  fire,
  matterOf,
  tick,
  trigger,
  type Ability,
  type Body,
  type Game,
  type Power,
  type ShotSpec,
} from '../../hooks/engine'
import { fly } from '../../hooks/replay'
import { animation, postedLength } from '../../hooks/vector'
import { scene as standing } from './scenes'
import { seeded } from './world'

/** A plain box of a thing with `move` for its power, as the Forge might make one. */
export function thing(move: Ability, power: Partial<Power> = {}, extra: Partial<ShotSpec> = {}): ShotSpec {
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

/** Scene `level`, the thing flung along `aim`, its power fired once the shot is past `atX` (or `never`). */
export function thrown(level: number, item: ShotSpec, atX: number | 'never' = 13, aim = { x: 1.9, y: 1.2 }): Game {
  const g = standing(level)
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
export function play(g: Game, limit = 500): Game {
  for (let i = 0; i < limit && g.phase === 'flying'; i++) tick(g)

  return g
}

/** Where everything is, to a fifth of a meter, what is at work on it, and how far it is eaten away and charred. */
export function scene(g: Game, kinds: string[]): string {
  return g.bodies
    .filter(b => kinds.includes(b.kind))
    .map(b => `${b.kind}${Math.round(b.x * 5)},${Math.round(b.y * 5)}${elementCode(b)}${Math.round(b.decay * 10)}${Math.round(b.char * 10)}`)
    .sort()
    .join(';')
}

/** How a turn went: where the shots flew, a look every few ticks, and how the world ended up, the score and all. */
export function outcome(g: Game, limit = 300): string {
  const flight: string[] = []
  for (let i = 0; i < limit && g.phase === 'flying'; i++) {
    if (i % 6 === 0) flight.push(scene(g, ['shot']))
    tick(g)
  }

  return `${flight.join('/')}|${g.score}|${scene(g, ['block', 'bug', 'shot'])}`
}

export const shotsOf = (g: Game): Body[] => g.bodies.filter(b => b.kind === 'shot' && !b.dead)

/** A flat throw, its power fired over what it flies into. */
export const LOW = { x: 2.1, y: 0.9 }

/**
 * Which of `items` leave the world the same, thrown twice into the iron
 * shells' steel, wood and rock, their power fired over the plate: two moves
 * are the same only if they do both times. (So only those the first throw
 * does not tell apart are thrown again.)
 */
export function twins(items: [name: string, item: ShotSpec][]): string[][] {
  const by = (group: [string, ShotSpec][], aim: { x: number; y: number }) => {
    const ends = new Map<string, [string, ShotSpec][]>()
    for (const it of group) {
      const end = seeded(() => outcome(thrown(8, it[1], 15.5, aim)))
      ends.set(end, [...(ends.get(end) ?? []), it])
    }

    return [...ends.values()].filter(same => same.length > 1)
  }

  return by(items, LOW).flatMap(same => by(same, { x: 2.2, y: 0.7 })).map(same => same.map(it => it[0]))
}

/** Every move of `moves` flown and drawn, on a crowded level: within what a post carries, and well formed. */
export function drawn(moves: readonly Ability[]): void {
  for (const m of moves) {
    seeded(() => {
      const g = thrown(11, thing(m, { count: 12 }, { matter: matterOf({ heat: 1, explodes: 0.9, electric: 1, hard: 0.5 }) }), 14)
      const svg = animation(fly(g).rec)
      expect(postedLength(svg)).toBeLessThanOrEqual(95_000)
      for (const tag of svg.match(/<[a-zA-Z][^>]*>/g) ?? []) {
        const names = [...tag.matchAll(/\s([a-zA-Z:-]+)=/g)].map(x => x[1])
        expect(new Set(names).size).toBe(names.length)
      }
      const opens = (svg.match(/<[a-zA-Z][^>]*>/g) ?? []).filter(t => !t.endsWith('/>')).length
      expect(opens).toBe((svg.match(/<\/[a-zA-Z]+>/g) ?? []).length)
    })
  }
}
