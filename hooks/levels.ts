// The levels: thirty made by hand, five in each of six places, and past them
// as many more as anyone plays, put together from the same parts.
//
// Each level asks something of what is flung at it that its weight does not
// answer: whether it burns, how loud it is, what it does once it has landed.
// The bugs that matter are where no blow reaches, behind rock or whatever
// else only gives way to what a thing is; the rest stand in the open, so no
// throw is quite wasted.
//
// Pure, like engine.ts, which it builds with and which calls it: neither may
// read the other while it loads.

import {
  BUG,
  KINS,
  MATERIALS,
  ROCK,
  WORLD_W,
  blankGame,
  block,
  boulder,
  bug,
  bugsLeft,
  crag,
  critter,
  land,
  makeJoint,
  settleNow,
  stage,
  type BlockMaterial,
  type Body,
  type Game,
  type Kin,
  type Material,
  type MaterialRow,
} from './engine'
import { barrier, belt, door, fall, fan, gale, hoop, portals, press, saw, sweeps, swing, wheel, type Barrier, type SensorKind } from './world'
import type { Place } from '../types'

export type { Place }

/**
 * A level: its name; a hint, for the first look at it, and plainer words for
 * whoever has lost it once; its place; its shots (by default enough for the
 * bugs it holds); and how it is built.
 */
export type Level = { title: string; hint: string; nudge: string; place: Place; shots?: number; build: (g: Game) => void }

/** The places in the order they are come to, five levels in each. */
export const PLACES: readonly Place[] = ['meadow', 'foundry', 'peaks', 'garden', 'stormhold', 'hollow']
/** What each is called. */
export const PLACE_NAMES: Record<Place, string> = { meadow: 'The Meadow', foundry: 'The Foundry', peaks: 'The Peaks', garden: 'The Garden', stormhold: 'Stormhold', hollow: 'The Hollow' }

/** Rock from one corner to the other. */
export function rock(g: Game, x0: number, y0: number, x1: number, y1: number): Body {
  return crag(g, (x0 + x1) / 2, y0, x1 - x0, y1 - y0)
}

/** How slippery ice over rock is. */
const SLICK = 0.03

/** Two posts and a slab across them; answers the slab's top. */
export function room(
  g: Game,
  cx: number,
  bottom: number,
  w: number,
  h: number,
  mat: BlockMaterial,
  slab: BlockMaterial = mat,
): number {
  block(g, mat, cx - w / 2 + 0.2, bottom, 0.4, h)
  block(g, mat, cx + w / 2 - 0.2, bottom, 0.4, h)
  block(g, slab, cx, bottom + h, w, 0.3)

  return bottom + h + 0.3
}

/** A hinge pin through `a` and `b` at a point: each turns about it freely. */
function pin(g: Game, a: Body, b: Body, x: number, y: number): void {
  const j = makeJoint(a, b, x, y)
  j.hinge = true
  g.joints.push(j)
}

/** A rope `drop` long hung from `from` (rock, or anything) at `x`, pinned just inside its underside at `under`. */
function rope(g: Game, from: Body, x: number, under: number, drop: number): Body {
  const r = block(g, 'rope', x, under - drop, 0.12, drop)
  pin(g, from, r, x, under - 0.05)

  return r
}

/**
 * A deck hung on two ropes from `from`, whose underside is at `under`, the
 * ropes at `x0` and `x1`, `drop` long: burn or cut a rope and it swings, both
 * and it falls. Answers the deck's top.
 */
function cage(g: Game, from: Body, under: number, x0: number, x1: number, drop: number, w: number, deck: BlockMaterial = 'wood'): number {
  const top = under - drop
  const plat = block(g, deck, (x0 + x1) / 2, top - 0.25, w, 0.25)
  for (const x of [x0, x1]) {
    const r = rope(g, from, x, under, drop)
    pin(g, r, plat, x, top - 0.12)
  }

  return top
}

/** A heap of square blocks, `rows` high, each row one block narrower, from `bottom`; answers its top. */
export function heap(g: Game, cx: number, rows: number, size: number, matOf: (row: number) => BlockMaterial, bottom = 0): number {
  for (let row = 0; row < rows; row++) {
    const n = rows - row
    for (let i = 0; i < n; i++) block(g, matOf(row), cx - ((n - 1) * size) / 2 + i * size, bottom + row * size, size, size)
  }

  return bottom + rows * size
}


export const LEVELS: Level[] = [
  // -------------------------------------------------------------------------
  // The meadow: does it burn, does it cut, does it draw a crowd?
  {
    title: 'First Flight',
    hint: 'Name anything in the Forge field, press Enter, and fling it at them.',
    nudge: 'Anything heavy brings a wooden hut down.',
    place: 'meadow',
    shots: 3,
    build: g => {
      bug(g, 16, 0)
      const top = room(g, 16, 0, 2.6, 1.6, 'wood')
      bug(g, 16, top)
      block(g, 'wood', 20.6, 0, 1.1, 0.9)
      bug(g, 20.6, 0.9)
    },
  },
  {
    // What burns comes out of the ring burning; the barn is all timber, and a fence runs from it to the shed, where the powder is.
    title: 'Ring of Fire',
    hint: 'Whatever burns, burns better on the way in.',
    nudge: 'Send something that catches fire through the ring. The fence will carry it on.',
    place: 'meadow',
    shots: 3,
    build: g => {
      hoop(g, 'fire', 11.6, 3.1, 1.5)
      bug(g, 16.9, 0)
      let top = room(g, 16.9, 0, 3.2, 1.4, 'wood')
      bug(g, 16.4, top)
      top = room(g, 16.9, top, 2.8, 1.3, 'wood')
      bug(g, 16.9, top)
      block(g, 'wood', 20.15, 0, 3.2, 0.5)
      room(g, 23.1, 0, 2.6, 1.4, 'wood')
      block(g, 'keg', 22.55, 0, 0.6, 0.7)
      bug(g, 23.4, 0)
    },
  },
  {
    // A web holds whatever flies into it, whatever it weighs, and burns like nothing else: and they hang in it, a long way up.
    title: 'Cobwebs',
    hint: 'Weight gets stuck. What does not?',
    nudge: 'Webs burn at a touch, and anything keen cuts them. Then it is a long way down.',
    place: 'meadow',
    shots: 4,
    build: g => {
      land(g, [[14, 0], [16.2, 0], [15.7, 3.9], [14.9, 3.9]])
      land(g, [[21.6, 0], [24, 0], [23.6, 4], [23, 8], [22, 8]])
      barrier(g, 'web', 18.7, 3.7, 6.2, 2.9)
      bug(g, 17, 4.5)
      bug(g, 18.4, 5.3)
      bug(g, 19.6, 4.3)
      bug(g, 20.8, 5.1)
      block(g, 'wood', 12.4, 0, 0.9, 0.9)
      bug(g, 12.4, 0.9)
    },
  },
  {
    // Two dens in a cliff, each under a brow that lets no blow in: but what lives there can be drawn out, and it is a long step down.
    title: 'Bug Crossing',
    hint: 'They will come if you bring something they like.',
    nudge: 'Leave something they love at the foot of the cliff. They never look down.',
    place: 'meadow',
    shots: 4,
    build: g => {
      land(g, [[18, 0], [25.6, 0], [25.6, 2.9], [18.5, 2.9]])
      land(g, [[18.9, 3.85], [25.6, 3.85], [25.6, 5.1], [19.2, 5.1]])
      land(g, [[19.5, 6.05], [25.6, 6.05], [24.6, 7.8], [20.6, 7.6]])
      rock(g, 23, 2.9, 25.6, 3.85)
      rock(g, 23, 5.1, 25.6, 6.05)
      bug(g, 20, 2.9)
      bug(g, 21.3, 2.9)
      bug(g, 20.4, 5.1)
      bug(g, 21.7, 5.1)
      bug(g, 14.6, 0)
    },
  },
  {
    // An arch with the sails going round in it, blowing a gale out of it, and the loft behind them: what is light the wind turns back, and what is heavy the sails; stopped, or burnt, they do neither.
    title: 'The Old Mill',
    hint: 'Wait for a gap. Or make one.',
    nudge: 'Sails are wood, and burn. Frozen, they snap off at a knock. No sails, no wind.',
    place: 'meadow',
    shots: 5,
    build: g => {
      land(g, [[13.2, 0], [25.8, 0], [25, 1.5], [15.4, 1.5]])
      land(g, [[19.4, 1.5], [25, 1.5], [24.6, 3.6], [19.8, 3.6]])
      rock(g, 23.8, 3.6, 24.6, 5.3)
      rock(g, 19.4, 5.3, 24.6, 7.2)
      land(g, [[14.2, 7.2], [25, 7.2], [23.4, 8.7], [15.6, 8.6]])
      bug(g, 20.8, 3.6)
      bug(g, 21.9, 3.6)
      bug(g, 23, 3.6)
      const sails = wheel(g, 16.9, 4.6, 2.4, 2, -1.6)
      gale(g, 15.8, 4.4, 7, 5.4, -13, 0).from = sails.id
      bug(g, 12, 0)
    },
  },
  // -------------------------------------------------------------------------
  // The foundry: is it loud, is it live, is it well timed?
  {
    // A tunnel with a press over it, and past that a step up to where they live: nothing rolls or falls in there, but what hops or climbs gets up, and what they like brings them down off it, under the press.
    title: 'Press Time',
    hint: 'Mind your head. Or let them not mind theirs.',
    nudge: 'What they like, left this side of the press, brings them under it.',
    place: 'foundry',
    shots: 4,
    build: g => {
      rock(g, 12.4, 0, 13, 0.6)
      rock(g, 13, 1.9, 16.4, 3)
      rock(g, 18.2, 0, 25.2, 0.8)
      rock(g, 18.2, 2.6, 25.2, 3.4)
      rock(g, 24.6, 0.8, 25.2, 2.6)
      press(g, 17.3, 1.9, 0.04, 1.6, 1.8, 1.7)
      bug(g, 19.4, 0.8)
      bug(g, 20.6, 0.8)
      bug(g, 21.8, 0.8)
      bug(g, 21, 3.4)
      block(g, 'metal', 23.4, 3.4, 1, 0.9)
    },
  },
  {
    // The door has ears; and in front of it the clock's own pendulum goes to and fro, whoever is standing there.
    title: 'Clock In',
    hint: 'This door has ears.',
    nudge: 'Something loud, set off near the horn, opens it. Then mind the pendulum.',
    place: 'foundry',
    shots: 4,
    build: g => {
      rock(g, 17.4, 2.7, 25.2, 3.5)
      rock(g, 24.6, 0, 25.2, 2.7)
      rock(g, 17.4, 3.5, 18.4, 7.4)
      land(g, [[14, 7.4], [18.9, 7.4], [18.4, 8.2], [14, 7.9]])
      swing(g, 14.6, 7.4, 6.2, 0.6, 3.6, 0.34)
      door(g, 17.7, 0, 0.5, 2.7, 'noise', 17.2, 5.6, { need: 0.5 })
      bug(g, 19.4, 0)
      bug(g, 20.7, 0)
      bug(g, 22, 0)
      block(g, 'keg', 23.2, 0, 0.6, 0.7)
      bug(g, 11.2, 0)
    },
  },
  {
    // One steel floor under all of them, out through the wall to where it can be got at.
    title: 'Live Wires',
    hint: 'They are all standing on the same floor.',
    nudge: 'What conducts comes out of the ring live. Touch the steel with it.',
    place: 'foundry',
    shots: 4,
    build: g => {
      hoop(g, 'spark', 11.2, 2.8, 1.4)
      const floor = block(g, 'metal', 18.4, 0, 9.4, 0.25)
      rock(g, 17.2, 2.2, 24.2, 3.1)
      rock(g, 23.3, 0, 24.2, 2.2)
      door(g, 17.5, 0.28, 0.45, 1.92, 'spark', 14.9, 0.42, { way: 'up', through: floor })
      bug(g, 18.9, 0.25)
      bug(g, 20.2, 0.25)
      bug(g, 21.5, 0.25)
      bug(g, 19.4, 3.1)
      critter(g, 'sparkpuff', 22.4, 3.1)
    },
  },
  {
    // Whatever lands on the belts is brought to them, at a walk: it is what it does there that counts.
    title: 'Conveyor',
    hint: 'It delivers. What will you send?',
    nudge: 'A blow is no use by the time it gets there. Something hot is, or a power kept for the end of the line.',
    place: 'foundry',
    shots: 4,
    build: g => {
      belt(g, 16.6, 6.6, 6.4, 3)
      belt(g, 20, 4.4, 5.2, -3)
      rock(g, 22.9, 4, 23.7, 8.9)
      belt(g, 18.4, 1.9, 5.8, 1.1)
      rock(g, 14.4, 0, 15.2, 4.9)
      rock(g, 21.3, 0, 25.2, 1.75)
      rock(g, 19.5, 3.4, 25.2, 4)
      rock(g, 24.6, 1.75, 25.2, 3.4)
      bug(g, 22.2, 1.75)
      bug(g, 23.2, 1.75)
      bug(g, 24.1, 1.75)
      critter(g, 'boompuff', 12.6, 0)
    },
  },
  {
    // The first of the big ones, in a corner no throw gets to, beside a press that does not care whom it flattens. A belt runs under the press and on past it, with whatever comes down there: it has to come out after it by itself.
    title: 'The Foreman',
    hint: 'Too thick-shelled for you. Not for its own machines.',
    nudge: 'Something it likes, dropped past the press, draws it out under it. So does a good fright. A break a turn, three times.',
    place: 'foundry',
    shots: 6,
    build: g => {
      rock(g, 14, 0, 14.8, 2.8)
      rock(g, 14, 2.8, 18.4, 3.8)
      rock(g, 14.8, 0, 18.2, 0.36)
      belt(g, 19.7, 0.36, 3, 3)
      rock(g, 21.2, 0, 24, 0.36)
      press(g, 19.5, 2.8, 0.4, 2, 2.2, 2)
      rock(g, 24, 0, 25.2, 8.6)
      block(g, 'keg', 15.3, 0.36, 0.7, 0.9)
      critter(g, 'grandshell', 17.2, 0.36)
      bug(g, 15.2, 3.8)
      bug(g, 16.8, 3.8)
      bug(g, 23.4, 0.36)
    },
  },
  // -------------------------------------------------------------------------
  // The peaks: does the wind carry it, is it warm, is it bright?
  {
    // Old ice stops the mouth of the cave, too thick to break.
    title: 'Thick Ice',
    hint: 'You will not break it. Has it ever been warm?',
    nudge: 'Heat eats into old ice; so does a loud enough noise.',
    place: 'peaks',
    shots: 4,
    build: g => {
      land(g, [[14.6, 2], [24.6, 2], [24.6, 3], [15.4, 3]])
      land(g, [[18.2, 3], [24.6, 3], [24, 4.4], [19, 4.4]])
      rock(g, 24, 0, 24.6, 2)
      barrier(g, 'glacier', 15.7, 0, 1.2, 2)
      bug(g, 18, 0)
      critter(g, 'rime', 19.6, 0)
      bug(g, 21.4, 0)
      bug(g, 21.4, 4.4)
      room(g, 21.4, 4.4, 2.2, 1.3, 'ice')
      critter(g, 'rime', 16.8, 3)
    },
  },
  {
    // The way up is a shaft with a fan under it, and on along a gallery: light things ride all the way to the plate at its end, which is what they are all standing over nothing by.
    title: 'Updraft',
    hint: 'What goes up is what weighs nothing.',
    nudge: 'Something light that catches the wind rides up the shaft and along to the plate. It takes hardly any weight.',
    place: 'peaks',
    shots: 3,
    build: g => {
      rock(g, 14.4, 2.4, 15.6, 7)
      rock(g, 18.6, 0, 19.3, 4.6)
      rock(g, 22.7, 0, 25.2, 5)
      land(g, [[14.4, 7], [25.2, 7.9], [23.4, 8.9], [15.6, 8.4]])
      rock(g, 24.6, 5, 25.2, 7.85)
      gale(g, 14.2, 1.2, 3.6, 2.4, 5, 0)
      fan(g, 17.1, 3.5, 2.9, 7, 0, 13)
      gale(g, 19.1, 6.2, 7, 2.4, 7, 0)
      door(g, 21, 4.15, 3.4, 0.45, 'weight', 23.85, 5, { way: 'right', need: 0.03 })
      bug(g, 19.9, 4.6)
      bug(g, 21, 4.6)
      bug(g, 22.1, 4.6)
    },
  },
  {
    // The hatch over the pit has an eye.
    title: 'Snowblind',
    hint: 'This one has an eye.',
    nudge: 'Something bright, or burning, in sight of the eye opens the hatch.',
    place: 'peaks',
    shots: 4,
    build: g => {
      land(g, [[13.6, 0], [16.8, 0], [16.8, 3.2], [15, 3.2]])
      rock(g, 20.4, 0, 25.4, 3.2)
      door(g, 18.6, 2.75, 3.6, 0.45, 'light', 22, 4.2, { way: 'right' })
      bug(g, 17.5, 0)
      bug(g, 18.6, 0)
      bug(g, 19.7, 0)
      critter(g, 'springer', 16, 3.2)
      block(g, 'ice', 24.4, 3.2, 1.3, 0.8)
      critter(g, 'frostpuff', 24.4, 4)
    },
  },
  {
    // Boulders over the valley, held by one block of old ice.
    title: 'Avalanche',
    hint: 'Shhh. Or not.',
    nudge: 'Crack or melt the ice that holds the boulders.',
    place: 'peaks',
    shots: 3,
    build: g => {
      land(g, [[18.6, 0], [25.8, 0], [25.8, 5.2]], SLICK)
      land(g, [[20.2, 5.4], [25.8, 7.6], [25.8, 8.6], [20.2, 6.4]])
      barrier(g, 'glacier', 21.4, 1.85, 0.6, 1.6)
      for (const [x, y] of [[22.36, 2.83], [23.43, 3.59], [24.48, 4.35]] as const) boulder(g, 'stone', x, y, 0.7)
      rock(g, 11.6, 0, 12.3, 2.3)
      land(g, [[11.6, 2.3], [17, 2.3], [16.4, 3.2], [12.4, 3.2]])
      bug(g, 13.3, 0)
      bug(g, 14.6, 0)
      bug(g, 15.9, 0)
      critter(g, 'springer', 14.4, 3.2)
    },
  },
  {
    // Mothers full of young: smashed, they let them out; burnt, eaten, shocked or frozen through, they do not.
    title: 'The Broodcave',
    hint: 'Break one, and you will have three.',
    nudge: 'Burn, shock or dissolve the mothers, and their young go with them.',
    place: 'peaks',
    shots: 5,
    build: g => {
      hoop(g, 'frost', 11.4, 3.4, 1.2)
      land(g, [[15.6, 2.3], [25.2, 2.3], [23.6, 3.8], [17.6, 3.4]])
      rock(g, 24.4, 0, 25.2, 2.3)
      critter(g, 'broodmother', 17.6, 0)
      critter(g, 'broodmother', 20, 0)
      critter(g, 'broodmother', 22.4, 0)
      critter(g, 'rime', 13.4, 0)
      critter(g, 'flutter', 19, 5.6, { away: 23.6 })
    },
  },
  // -------------------------------------------------------------------------
  // The garden: does it soak, does it melt, does it climb?
  {
    // One wall of it, and behind it a steel floor that they are all standing on.
    title: 'Slimewall',
    hint: 'Swallows anything. Digests nothing hot.',
    nudge: 'Melt it, or freeze it and knock. A shock runs right through it, and on along the steel.',
    place: 'garden',
    shots: 5,
    build: g => {
      land(g, [[14.8, 4.6], [24, 4.6], [22.6, 5.9], [16, 5.7]])
      rock(g, 16.7, 2.3, 23.4, 2.8)
      rock(g, 23.4, 0, 24, 4.6)
      barrier(g, 'slime', 16, 0, 1.2, 4.6)
      block(g, 'metal', 19.95, 0, 6.7, 0.25)
      bug(g, 17.6, 0.25)
      critter(g, 'gloop', 19.2, 0.25)
      bug(g, 20.9, 0.25)
      bug(g, 19.4, 2.8)
    },
  },
  {
    // Two beds under one roof with a wall to each, too high to hop, and a pane from the one to the other: what is on foot gets over, and what is light and soft gets across.
    title: 'The Glasshouse',
    hint: 'People in glass houses should walk softly.',
    nudge: 'Whatever goes about on foot gets over the walls, from bed to bed. The glass between them bears only what is light.',
    place: 'garden',
    shots: 5,
    build: g => {
      const floor = 2.2
      const wall = floor + 1.35
      const roof = wall + 1.35
      rock(g, 11.1, 0, 12.4, 1.1)
      rock(g, 12.4, 0, 14.2, floor)
      rock(g, 14.2, 0, 16.4, floor)
      rock(g, 16.15, floor, 16.4, wall)
      rock(g, 16.4, floor - 0.6, 16.6, floor - 0.2)
      rock(g, 18.8, floor - 0.6, 19, floor - 0.2)
      block(g, 'glass', 17.7, floor - 0.2, 2.56, 0.2)
      rock(g, 19, 0, 22.4, floor)
      rock(g, 19, floor, 19.25, wall)
      rock(g, 22.4, 0, 23.1, roof)
      land(g, [[14.8, roof], [23.1, roof], [22.4, roof + 0.8], [15.6, roof + 0.8]])
      critter(g, 'springer', 13.2, floor)
      bug(g, 15.3, floor)
      bug(g, 20.2, floor)
      bug(g, 21.5, floor)
    },
  },
  {
    // A tower of timber grown over on the side that shows, floor upon floor, and a ring to light it by.
    title: 'Sleeping Beetles',
    hint: 'A hundred years of thorns, and very dry they are.',
    nudge: 'Dry thorns go up like paper, and the timber behind them after. The ring is there to help.',
    place: 'garden',
    shots: 3,
    build: g => {
      hoop(g, 'fire', 11.4, 3.3, 1.3)
      rock(g, 21.4, 0, 22.1, 6.3)
      land(g, [[16, 6.3], [22.6, 6.3], [19.2, 8.6]])
      for (const y of [0, 2.1, 4.2]) barrier(g, 'thorn', 16.6, y, 0.9, 2.1)
      let top = 0
      for (const xs of [[18.3, 20], [19.1], [18.3, 20]]) {
        for (const x of xs) bug(g, x, top)
        if (top < 4) top = room(g, 19.2, top, 4.2, 1.8, 'wood')
      }
      critter(g, 'sourpuff', 13.4, 0)
    },
  },
  {
    // Coals in a pit at the foot of a waterfall's chute: what soaks is borne down, slides in among them with the water, and lets go of it there.
    title: 'Waterfall Walk',
    hint: 'Bring something that can hold its drink.',
    nudge: 'Soft things soak the waterfall up, and wring it out in what they run into: the bigger, the farther.',
    place: 'garden',
    shots: 4,
    build: g => {
      fall(g, 13.2, 9.4, 0, 1.7)
      land(g, [[12, 0], [16.4, 0], [14, 1.3], [12, 2.6]], SLICK)
      land(g, [[15.6, 2.5], [22.6, 2.5], [21.4, 3.9], [16.6, 3.6]])
      rock(g, 21, 0, 22, 2.5)
      for (const x of [17.2, 18.3, 19.4, 20.4]) critter(g, 'cinder', x, 0)
    },
  },
  {
    // A bowl of steel with a lid of slime, and slime down one side of it all the way to the bottom, where she sits.
    title: "The Queen's Pond",
    hint: 'She has all day, and lays two an hour.',
    nudge: 'Slime carries a shock wherever it goes, and this goes down to the steel she sits on. Or drop in something that stays, and bites.',
    place: 'garden',
    shots: 6,
    build: g => {
      land(g, [[11.6, 0], [16.6, 0], [16.6, 3.1], [15.8, 3.1]])
      land(g, [[22.6, 0], [25.4, 0], [25.4, 7.4], [24.4, 7.4], [22.6, 3.2]])
      block(g, 'metal', 19.6, 0, 5.9, 0.25)
      barrier(g, 'slime', 17, 0.25, 0.7, 2.05)
      barrier(g, 'slime', 19.6, 2.3, 6, 0.9)
      critter(g, 'queen', 20, 0.25)
      critter(g, 'grub', 18.4, 0.25)
      critter(g, 'grub', 21.7, 0.25)
      critter(g, 'flutter', 13.2, 5.6, { away: 17.6 })
    },
  },
  // -------------------------------------------------------------------------
  // Stormhold: can it push something off an edge?
  {
    // Cages hung under islands in the sky.
    title: 'Sky Hook',
    hint: 'It is a long way down, and only a rope says no.',
    nudge: 'Ropes burn, and anything keen parts them.',
    place: 'stormhold',
    shots: 4,
    build: g => {
      const isle = land(g, [[12.6, 6.6], [21, 6.6], [20, 7.6], [14, 7.6]])
      const top = cage(g, isle, 6.6, 15.6, 19.8, 2.2, 5)
      swing(g, 13.2, 6.6, 2.7, 0.5, 2.8, 0.6)
      critter(g, 'ironback', 16.6, top)
      critter(g, 'ironback', 18.8, top)
      bug(g, 17.7, top)
      bug(g, 17.5, 7.6)
      land(g, [[22.4, 3.4], [25.6, 3.4], [25, 4.4], [22.8, 4.4]])
      bug(g, 24, 4.4)
      room(g, 24, 4.4, 1.9, 1.2, 'wood')
      bug(g, 24, 5.9)
    },
  },
  {
    // A wind that goes round and round: over the roof, down behind it, and along the hall under it toward a drop.
    title: 'Crosswind',
    hint: 'What goes around comes around.',
    nudge: 'Something broad and light goes where the wind goes: over the roof, down behind, and along the hall with all before it.',
    place: 'stormhold',
    shots: 3,
    build: g => {
      land(g, [[12.8, 0], [15, 0], [15, 5], [14, 5]])
      rock(g, 15, 4.4, 21.4, 5)
      rock(g, 16.8, 0, 25.2, 2.7)
      rock(g, 16.8, 2.7, 17.05, 2.9)
      rock(g, 25.2, 0, 26, 8.8)
      gale(g, 18.4, 6.4, 7, 2.6, 9, 0)
      gale(g, 23.4, 5.4, 3.4, 4.6, 0, -8)
      gale(g, 20.4, 3.35, 10.8, 2.7, -11, 0)
      bug(g, 17.8, 2.7)
      bug(g, 19, 2.7)
      bug(g, 20.2, 2.7)
      bug(g, 14.6, 5)
    },
  },
  {
    // An arrow slit, and nothing bigger than an arrow gets in; past a blade, at that.
    title: 'The Keyhole',
    hint: 'Think small. Then count to two.',
    nudge: 'The slit is three hands high. Something small slips by the blade, and if it goes about on foot it does the rest inside.',
    place: 'stormhold',
    shots: 4,
    build: g => {
      rock(g, 15, 0, 24.4, 1.6)
      rock(g, 15, 2.45, 17.2, 5.4)
      rock(g, 17.2, 4.2, 24.4, 5.4)
      rock(g, 23.8, 1.6, 24.4, 4.2)
      saw(g, 14.2, 2, 14.2, 4.6, 0.55, 2.4)
      bug(g, 18.3, 1.6)
      const top = room(g, 20.6, 1.6, 2.2, 1.3, 'wood')
      bug(g, 20.6, 1.6)
      bug(g, 20.6, top)
      bug(g, 22.8, 1.6)
      bug(g, 16, 5.4)
    },
  },
  {
    // The plate wants something heavy, and the field behind the door wants something soft.
    title: 'Weighbridge',
    hint: 'First something heavy. Then something that is not.',
    nudge: 'Load the plate to open the gate; behind it, only what is soft goes through the field.',
    place: 'stormhold',
    shots: 5,
    build: g => {
      land(g, [[12, 0], [16.8, 0], [16.8, 1], [13.6, 1]])
      rock(g, 16.8, 3, 23.8, 3.8)
      rock(g, 23.2, 0, 23.8, 3)
      door(g, 17.1, 0, 0.5, 3, 'weight', 16.1, 1, { need: 1.1 })
      barrier(g, 'field', 18.5, 0, 0.5, 3)
      bug(g, 19.8, 0)
      bug(g, 21.1, 0)
      bug(g, 22.4, 0)
      bug(g, 20.6, 3.8)
    },
  },
  {
    // Her nest hangs over nothing, with the wind at its back.
    title: 'Storm Queen',
    hint: 'She rules the air. Mind who owns the edge.',
    nudge: 'What frightens her drives her over the edge, once a turn. Each time she flies back up.',
    place: 'stormhold',
    shots: 6,
    build: g => {
      land(g, [[16, 3], [23.6, 3], [22.6, 4.2], [16.8, 4.2]])
      land(g, [[16.4, 6.8], [23, 6.8], [21.6, 8], [17.6, 8]])
      rock(g, 16.8, 4.2, 17.4, 6.8)
      swing(g, 22.7, 6.8, 2, 0.45, 2.4, 0.55)
      critter(g, 'queen', 19.8, 4.2)
      hoop(g, 'spark', 11.6, 4.2, 1.2)
      critter(g, 'flutter', 13.4, 6.4, { away: 17 })
      critter(g, 'ironback', 19.8, 8)
      bug(g, 19.8, 0)
      room(g, 19.8, 0, 2.4, 1.4, 'wood')
    },
  },
  // -------------------------------------------------------------------------
  // The hollow: does it ring, is it soft, where does it come out?
  {
    // Three panes of crystal, one over the other, and a ledge behind each.
    title: 'Echo Chamber',
    hint: 'Crystal sings. Then it does not.',
    nudge: 'A loud enough noise cracks crystal; so does sudden heat or cold.',
    place: 'hollow',
    shots: 4,
    build: g => {
      land(g, [[15, 6], [25.4, 6], [23.4, 7.8], [18, 7.6]])
      rock(g, 24.7, 0, 25.4, 6)
      for (const y of [0, 2, 4]) barrier(g, 'crystal', 16.2, y, 0.7, 2)
      rock(g, 20.4, 0, 24.7, 2.2)
      rock(g, 22.8, 2.2, 24.7, 3.8)
      bug(g, 18, 0)
      bug(g, 19.4, 0)
      bug(g, 21.6, 2.2)
      critter(g, 'ironback', 23.8, 3.8)
      critter(g, 'springer', 20.6, 7.7)
    },
  },
  {
    // A box of nothing but force, out in the open for all to see; and not everyone in it is as soft as what gets in.
    title: 'Soft Power',
    hint: 'The harder you try, the farther it throws you.',
    nudge: 'What is soft walks through the field. Water or a shock puts it out.',
    place: 'hollow',
    shots: 4,
    build: g => {
      land(g, [[15, 0], [24, 0], [23, 1.3], [16.2, 1.3]])
      barrier(g, 'field', 16.7, 1.3, 0.5, 2.6)
      barrier(g, 'field', 22.5, 1.3, 0.5, 2.6)
      barrier(g, 'field', 19.6, 3.9, 6.3, 0.5)
      critter(g, 'ironback', 18, 1.3)
      bug(g, 19.6, 1.3)
      critter(g, 'broodmother', 21.2, 1.3)
      block(g, 'stone', 13.2, 0, 1, 1.4)
      bug(g, 13.2, 1.4)
      critter(g, 'ironback', 25.1, 0)
    },
  },
  {
    // Two ways in, crossed: the high mouth leads low, the low one high; and neither hall lets just anything along it.
    title: 'Through the Looking Glass',
    hint: 'The shortest way in starts somewhere else.',
    nudge: 'The low mouth comes out upstairs, before a web; the high one downstairs, before slime. Fire goes through both, and so does a shock.',
    place: 'hollow',
    shots: 5,
    build: g => {
      rock(g, 16.2, 0, 17, 5.8)
      land(g, [[16.2, 5.8], [25.4, 5.8], [23.6, 7.2], [17.6, 6.8]])
      rock(g, 24.7, 0, 25.4, 5.8)
      rock(g, 17, 2.7, 24.7, 3.2)
      portals(g, 12, 2.6, Math.PI, 17.9, 4.5, 0, 1.05)
      portals(g, 12.6, 6.4, Math.PI, 23.8, 1.35, Math.PI, 1.05)
      barrier(g, 'web', 19.7, 3.2, 0.9, 2.6)
      bug(g, 21.4, 3.2)
      bug(g, 23.2, 3.2)
      barrier(g, 'slime', 21.4, 0, 1, 2.7)
      bug(g, 20, 0)
      bug(g, 18.2, 0)
      critter(g, 'springer', 20.8, 7)
    },
  },
  {
    // What flies comes to the light, through whatever is in the way.
    title: 'Lights Out',
    hint: 'Leave a light on for them.',
    nudge: 'Something bright brings the flutters out past the blade, and opens the eye.',
    place: 'hollow',
    shots: 5,
    build: g => {
      rock(g, 17, 3.2, 25.4, 4)
      rock(g, 24.6, 4, 25.4, 7)
      land(g, [[17.6, 6.6], [25.4, 7], [25.4, 8.4], [18.6, 7.8]])
      saw(g, 17.6, 4.7, 17.6, 6, 0.55, 1.6)
      critter(g, 'flutter', 21, 4.9, { away: 23.6 })
      critter(g, 'flutter', 23.6, 5.6, { away: 21 })
      door(g, 17.3, 0, 0.5, 3.2, 'light', 15.4, 2.2)
      rock(g, 24.8, 0, 25.4, 3.2)
      bug(g, 19.4, 0)
      bug(g, 21, 0)
      bug(g, 22.6, 0)
      bug(g, 21, 8.05)
    },
  },
  {
    // Three ways in to her, and each asks for something else.
    title: 'The Heart of the Hive',
    hint: 'Everything you know. All at once.',
    nudge: 'Field, slime, crystal: each way in gives to something. She gives to all of it, a break a turn.',
    place: 'hollow',
    shots: 7,
    build: g => {
      land(g, [[14.6, 0], [25.4, 0], [24.2, 2.2], [16, 2.2]])
      land(g, [[15.6, 4.6], [18.8, 4.6], [18.8, 5.6], [17, 5.6]])
      land(g, [[20.8, 4.6], [24.6, 4.6], [23.4, 5.6], [20.8, 5.6]])
      barrier(g, 'field', 16.7, 2.2, 0.5, 2.4)
      barrier(g, 'crystal', 19.8, 4.8, 2, 0.6)
      barrier(g, 'slime', 23.5, 2.2, 0.9, 2.4)
      critter(g, 'queen', 20.2, 2.2)
      critter(g, 'broodmother', 18, 2.2)
      critter(g, 'grub', 22.2, 2.2)
      critter(g, 'grandshell', 22, 5.6)
      hoop(g, 'fire', 11.4, 5.2, 1.2)
      critter(g, 'flutter', 13.6, 6.6, { away: 18 })
    },
  },
]

// ---------------------------------------------------------------------------
// Past the handmade ones

/** What shuts a way in: something that gives to what a thing is, a door with a sense of its own, or a machine to be timed. */
type Lock = Barrier | SensorKind | 'press' | 'wheel' | 'saw' | 'ropes' | 'wind'

/** What a level of a place is put together from: what it is built of, what shuts its halls, what hangs in its sky, who lives there (each kind with its weight), and what stands about. */
type Kit = { mats: BlockMaterial[]; locks: Lock[]; sky: ('fire' | 'frost' | 'spark' | 'fall' | 'wind' | 'back' | 'swing')[]; kinds: Record<string, number>; props: BlockMaterial[]; big: 'grandshell' | 'queen' }

const KITS: Record<Place, Kit> = {
  meadow: { mats: ['wood', 'wood', 'glass'], locks: ['web', 'thorn', 'wheel', 'ropes', 'weight'], sky: ['fire', 'fire', 'wind'], kinds: { springer: 2, flutter: 2, boompuff: 1, broodmother: 1 }, props: ['keg'], big: 'queen' },
  foundry: { mats: ['metal', 'concrete', 'wood'], locks: ['press', 'noise', 'spark', 'saw', 'weight'], sky: ['spark', 'fire', 'swing', 'swing'], kinds: { ironback: 3, sparkpuff: 1, sourpuff: 1, cinder: 2 }, props: ['keg', 'tank'], big: 'grandshell' },
  peaks: { mats: ['ice', 'stone', 'wood'], locks: ['glacier', 'light', 'noise', 'wind', 'ropes'], sky: ['frost', 'fire', 'back'], kinds: { rime: 3, springer: 2, frostpuff: 1, broodmother: 1 }, props: ['cryo'], big: 'grandshell' },
  garden: { mats: ['wood', 'glass', 'rubber'], locks: ['slime', 'thorn', 'web', 'wheel', 'light'], sky: ['fall', 'fire', 'fall'], kinds: { gloop: 3, flutter: 2, sourpuff: 1, broodmother: 1, cinder: 2 }, props: ['vat'], big: 'queen' },
  stormhold: { mats: ['stone', 'metal', 'wood'], locks: ['weight', 'ropes', 'wind', 'spark', 'saw', 'field'], sky: ['spark', 'back', 'swing', 'swing'], kinds: { ironback: 2, flutter: 2, springer: 1, sparkpuff: 1 }, props: ['keg'], big: 'queen' },
  hollow: { mats: ['stone', 'glass', 'concrete'], locks: ['crystal', 'field', 'light', 'slime', 'saw'], sky: ['fire', 'frost', 'spark', 'swing'], kinds: { ironback: 1, gloop: 1, rime: 1, broodmother: 1, springer: 1, flutter: 1, frostpuff: 1 }, props: ['vat', 'cryo'], big: 'grandshell' },
}

/** What each lock is called by, and what is said of it, before and after it has won once. */
const SAID: Record<Lock, { name: string; hint: string; nudge: string }> = {
  web: { name: 'Cobweb', hint: 'Weight gets stuck. What does not?', nudge: 'Webs burn at a touch, and anything keen cuts them.' },
  slime: { name: 'Slimy', hint: 'Swallows anything. Digests nothing hot.', nudge: 'Melt it, or freeze it and knock. A shock runs right through it.' },
  thorn: { name: 'Thorny', hint: 'It bites. It is also very dry.', nudge: 'Dry thorns go up like paper.' },
  crystal: { name: 'Crystal', hint: 'Go on, sing to it.', nudge: 'A loud enough noise cracks crystal; so does sudden heat or cold.' },
  glacier: { name: 'Frozen', hint: 'Older than you, and harder. Not warmer.', nudge: 'Heat eats into old ice; so does a loud enough noise.' },
  field: { name: 'Humming', hint: 'Push, and it pushes back.', nudge: 'What is soft walks through the field. Water or a shock puts it out.' },
  weight: { name: 'Heavy', hint: 'There is a plate. It is waiting for lunch.', nudge: 'Load the plate with something heavy to open the gate.' },
  light: { name: 'Blinking', hint: 'It keeps an eye out for you.', nudge: 'Something bright, or burning, in sight of the eye opens it.' },
  noise: { name: 'Listening', hint: 'It is all ears.', nudge: 'Something loud, set off near the horn, opens it.' },
  spark: { name: 'Unplugged', hint: 'Somebody forgot to plug it in.', nudge: 'A shock at the socket opens it.' },
  press: { name: 'Flattened', hint: 'Mind your head. Or let them not mind theirs.', nudge: 'What they like, left this side of the press, brings them under it.' },
  wheel: { name: 'Creaking', hint: 'Wait for a gap. Or make one.', nudge: 'Sails are wood, and burn. Frozen, they snap off at a knock. No sails, no wind.' },
  saw: { name: 'Sawtooth', hint: 'It has a rhythm. Learn it, or stop it.', nudge: 'Time it, freeze it, or shock it: a stopped blade cuts nothing.' },
  ropes: { name: 'Hanging', hint: 'It is a long way down, and only a rope says no.', nudge: 'Ropes burn, and anything keen parts them.' },
  wind: { name: 'Windy', hint: 'What goes around comes around.', nudge: 'Something broad and light goes where the wind goes: over the roof, down behind, and along the hall with all before it.' },
}

/** Where a tenant could live: its feet at (`x`, `y`) with `h` up to spare, or the open sky (0), standing on `on`. */
type Slot = { x: number; y: number; h: number; on: Material }

/**
 * Whether a kind can live in a slot, read from its numbers: where it fits,
 * never on what its own heat would set going (what burns, melts or goes off)
 * or carry off glowing (what conducts); what leaps and what bursts under open
 * sky, what carries young under a roof, and what flies nowhere on its feet.
 */
function fits(k: Kin, s: Slot): boolean {
  if (k.fly > 0 || (s.h > 0 && k.h + 0.08 > s.h)) return false
  const under = s.on in MATERIALS ? MATERIALS[s.on as BlockMaterial].matter : ROCK.matter
  if (k.matter.heat >= 0.3 && (under.burns > 0.3 || under.melts > 0.5 || under.explodes > 0 || under.conducts > 0.5)) return false
  // What is wet freezes on what is cold, unless it is as cold itself.
  if (under.heat <= -0.3 && k.matter.wet >= 0.3 && k.matter.heat > under.heat + 0.2) return false
  if ((k.hop > 0 || k.holds || k.matter.explodes >= 0.5) && s.h > 0) return false

  return !((k.brood > 0 || k.lays > 0) && s.h === 0)
}

/** A run of numbers in [0, 1) from a seed, the same each time. */
function rng(seed: number): () => number {
  let x = seed >>> 0 || 1

  return () => {
    x = (x ^ (x << 13)) >>> 0
    x = (x ^ (x >>> 17)) >>> 0
    x = (x ^ (x << 5)) >>> 0

    return x / 4294967296
  }
}

/** A bug's worth in a level's reckoning: its kind's points against a plain bug's. */
const worth = (k: Kin): number => k.points / BUG.points

/** A level being put together: its dice, its place's kit, one of the biggest still to house (or none), and how much more may move in. */
type Site = { g: Game; rnd: () => number; pick: <T>(xs: readonly T[]) => T; kit: Kit; big: Kin | null; budget: number }

/** A kind stronger than this shrugs off most blows. */
const TOUGH = 5

/** Somebody moves in: the big one first, where it has the room; then one of the place's kinds that can live there, or a plain bug. */
function dweller(s: Site, slot: Slot, wide = 1.2): void {
  if (s.budget < 1) return
  let kind = BUG
  if (s.big && wide >= s.big.w + 0.4 && (slot.h === 0 || s.big.h + 0.1 < slot.h)) {
    kind = s.big
    s.big = null
  } else {
    // (Of what shrugs off most blows, one a level: it takes something of its own to be rid of.)
    const tough = s.g.bodies.some(b => b.kin && b.kin.lives === 1 && b.kin.strength >= TOUGH)
    const can = Object.entries(s.kit.kinds).filter(([key]) => fits(KINS[key]!, slot) && KINS[key]!.w <= wide && worth(KINS[key]!) <= s.budget && !(tough && KINS[key]!.strength >= TOUGH))
    let r = s.rnd() * (can.reduce((n, [, w]) => n + w, 0) + 3)
    kind = KINS[can.find(([, w]) => (r -= w) <= 0)?.[0] ?? 'bug']!
    s.budget -= worth(kind)
  }
  critter(s.g, kind.key, slot.x, slot.y)
}

/** A row of them from x0 to x1 on `y`, `n` at the most. */
function row(s: Site, x0: number, x1: number, y: number, h: number, on: Material, n: number): void {
  const gap = 1.35 + s.rnd() * 0.25
  // (The big one takes two places.)
  let x = x0 + (s.big ? 0.45 : 0)
  for (let i = 0; i < n && x <= x1; i++) {
    const big = s.big
    dweller(s, { x, y, h, on }, big ? 2.4 : 1.2)
    x += gap + (big ? 0.5 : 0)
  }
}

/** How thick each barrier stands. */
const THICK: Record<Barrier, number> = { web: 0.9, slime: 1.1, thorn: 0.9, crystal: 0.7, glacier: 1.1, field: 0.5 }

const isBarrier = (lock: Lock): lock is Barrier => lock in THICK
const isSense = (lock: Lock): lock is SensorKind => lock === 'weight' || lock === 'light' || lock === 'noise' || lock === 'spark'

/** Shuts a way in at the ground, `h` high, whose left side is at `x`: with a barrier, or a door whose sense is out in front of it. Answers how far in it reaches. */
function shut(s: Site, lock: Barrier | SensorKind, x: number, h: number): number {
  if (isBarrier(lock)) {
    barrier(s.g, lock, x + THICK[lock] / 2, 0, THICK[lock], h)

    return THICK[lock]
  }
  const at = { weight: [x - 2.6, 0], light: [x - 1.6, h * 0.6], noise: [x - 0.1, h + 1.7], spark: [x - 2.2, 0.25] }[lock]
  door(s.g, x + 0.25, 0, 0.5, h, lock, at[0]!, at[1]!)

  return 0.5
}

/** A long cave under rock, shut at its mouth, and further on, behind a second lock, a second room; somebody may live on the roof. */
function cave(s: Site, x: number, locks: (Barrier | SensorKind)[]): void {
  const h = 2 + s.rnd() * 0.4
  const w = 7.6 + s.rnd() * 0.8 + (locks.length - 1) * 0.8
  const roof = h + 1 + s.rnd() * 0.4
  land(s.g, [[x, h], [x + w, h], [x + w - 1.2, roof], [x + 1.4, roof]])
  rock(s.g, x + w - 0.6, 0, x + w, h)
  let from = x + 0.5
  const each = (w - 1.4) / locks.length
  for (const lock of locks) {
    const to = from + each
    const deep = shut(s, lock, from, h)
    row(s, from + deep + 0.95, to - 0.7, 0, h, 'ground', locks.length > 1 ? 2 : 3)
    from = to
  }
  if (s.rnd() < 0.5) dweller(s, { x: x + w * 0.5, y: roof, h: 0, on: 'rock' })
  else hut(s, x + w * 0.5, roof, 'rock')
}

/** A tower of floors, one side of it all lock. */
function tower(s: Site, x: number, lock: Barrier): void {
  const n = 2 + Math.floor(s.rnd() * 2)
  const f = 2.1
  const w = 5.2
  const t = THICK[lock]
  rock(s.g, x + w, 0, x + w + 0.7, n * f)
  land(s.g, [[x - 0.4, n * f], [x + w + 1.1, n * f], [x + w * 0.55, n * f + 1.2 + s.rnd()]])
  for (let i = 0; i < n; i++) {
    if (i > 0) rock(s.g, x + t + 0.05, i * f - 0.3, x + w, i * f)
    barrier(s.g, lock, x + t / 2, i * f, t, f)
    row(s, x + t + 0.95, x + w - 0.7, i * f, f - 0.3, i ? 'rock' : 'ground', s.rnd() < 0.5 ? 1 : 2)
  }
}

/** A pit between two shoulders of rock with a lid over it: a barrier, or a hatch that slides aside. */
function pit(s: Site, x: number, lock: Barrier | SensorKind): void {
  const h = 2.9 + s.rnd() * 0.5
  const sense = isSense(lock)
  const w = sense ? 3.5 : 4 + s.rnd()
  const from = x + 2
  land(s.g, [[x, 0], [from, 0], [from, h], [x + 1, h]])
  rock(s.g, from + w, 0, from + w + (sense ? 3.8 : 2), h)
  if (isBarrier(lock)) barrier(s.g, lock, from + w / 2, h - 0.75, w, 0.75)
  else door(s.g, from + w / 2, h - 0.45, w, 0.45, lock, from + w + 0.7, h + (lock === 'weight' ? 0 : 1), { way: 'right' })
  row(s, from + 0.7, from + w - 0.6, 0, h - 0.75, 'ground', 3)
  dweller(s, { x: from + w + (sense ? 2.6 : 1), y: h, h: 0, on: 'rock' })
}

/** A box made of nothing but the lock, on a plinth, for all to see into. */
function box(s: Site, x: number, lock: Barrier): void {
  const t = THICK[lock]
  const w = 5 + s.rnd()
  const top = 1 + s.rnd() * 0.6
  const h = 2.2
  land(s.g, [[x, 0], [x + w + 3, 0], [x + w + 2.2, top], [x + 0.8, top]])
  barrier(s.g, lock, x + 1.2 + t / 2, top, t, h)
  barrier(s.g, lock, x + 1.2 + w - t / 2, top, t, h)
  barrier(s.g, lock, x + 1.2 + w / 2, top + h, w, t)
  row(s, x + 1.2 + t + 0.75, x + 1.2 + w - t - 0.6, top, h, 'rock', 3)
}

/** A mill: a hall up on rock behind sails that blow whatever comes by back out again, as long as they turn. */
function mill(s: Site, x: number): void {
  const y = 3.1 + s.rnd() * 0.6
  const top = y + 3.5
  land(s.g, [[x - 0.4, 0], [x + 12, 0], [x + 11.3, 1.5], [x + 1.8, 1.5]])
  land(s.g, [[x + 5.8, 1.5], [x + 11.4, 1.5], [x + 11, y], [x + 6.2, y]])
  rock(s.g, x + 10.5, y, x + 11, y + 1.7)
  rock(s.g, x + 5.8, y + 1.7, x + 11, top)
  land(s.g, [[x + 0.6, top], [x + 11.4, top], [x + 9.8, top + 1.5], [x + 2, top + 1.4]])
  row(s, x + 6.85, x + 10, y, 1.7, 'rock', 3)
  const sails = wheel(s.g, x + 3.3, y + 1, 2.4, s.rnd() < 0.5 ? 2 : 3, -1.6 - s.rnd() * 0.6)
  gale(s.g, x + 2.2, y + 0.8, 7, 5.4, -13, 0).from = sails.id
  dweller(s, { x: x - 1.3, y: 0, h: 0, on: 'ground' })
}

/** A loft up on rock, open on this side behind a blade that will not keep still. */
function loft(s: Site, x: number): void {
  const y = 2.8 + s.rnd() * 1
  const from = x + 2.2
  land(s.g, [[from, 0], [from + 4.2, 0], [from + 3.8, y], [from + 0.4, y]])
  rock(s.g, from + 0.4, y, from + 0.7, y + 0.5)
  rock(s.g, from + 3.3, y, from + 3.8, y + 1.8)
  land(s.g, [[from, y + 1.8], [from + 4.2, y + 1.8], [from + 2.1, y + 3.2]])
  row(s, from + 1.35, from + 2.8, y, 1.8, 'rock', 2)
  saw(s.g, from - 0.75, y - 0.4, from - 0.75, y + 2.4, 0.6, 1.8 + s.rnd())
  dweller(s, { x: x + 0.6, y: 0, h: 0, on: 'ground' })
}

/** A tunnel `w` long with presses in its roof, open at this end; what stands on it stands past the last of them. */
function tunnel(s: Site, x: number, n: number, w: number): void {
  const h = 1.9
  const roof = 2.9
  const step = n > 1 ? 3.6 : 0
  rock(s.g, x, h, x + 1.6, roof)
  for (let i = 0; i < n; i++) {
    const at = x + 2.5 + i * step
    press(s.g, at, h, 0.04, 1.6, 1.8, 2.6 + s.rnd() * 0.8, i * 0.5)
    rock(s.g, at + 0.9, h, i < n - 1 ? at + step - 0.9 : x + w, roof)
    if (i < n - 1) dweller(s, { x: at + step / 2, y: 0, h, on: 'ground' })
  }
  rock(s.g, x + w - 0.6, 0, x + w, h)
  row(s, x + 4 + (n - 1) * step, x + w - 1.3, 0, h, 'ground', 3)
  hut(s, x + w - 2.1, roof, 'rock')
}

/** A deck hung on ropes under an island in the sky. */
function hanging(s: Site, x: number): void {
  const y = 5.8 + s.rnd() * 1
  const w = 5.6 + s.rnd()
  const isle = land(s.g, [[x, y], [x + w, y], [x + w - 0.9, y + 1], [x + 0.9, y + 1]])
  const top = cage(s.g, isle, y, x + 0.9, x + w - 0.9, 2.1, w - 1)
  row(s, x + 1.6, x + w - 1.5, top, 2, 'wood', 3)
  dweller(s, { x: x + w / 2, y: y + 1, h: 0, on: 'rock' })
}

/** A hall behind a cliff with a wind that goes round and round it: over the roof, down behind, and along it toward a drop. */
function den(s: Site, x: number): void {
  const y = 2.6 + s.rnd() * 0.4
  const top = y + 2.3
  land(s.g, [[x - 0.8, 0], [x + 1.4, 0], [x + 1.4, top], [x + 0.4, top]])
  rock(s.g, x + 1.4, top - 0.6, x + 7.6, top)
  rock(s.g, x + 3.1, 0, x + 11.1, y)
  rock(s.g, x + 3.1, y, x + 3.35, y + 0.2)
  rock(s.g, x + 11.1, 0, x + 11.8, 8.6)
  gale(s.g, x + 4.8, top + 1.4, 7, 2.6, 9, 0)
  gale(s.g, x + 9.4, top + 0.4, 3.3, 4.6, 0, -8)
  gale(s.g, x + 6.5, y + 0.65, 10.4, 2.7, -11, 0)
  row(s, x + 4.1, x + 6.9, y, 1.7, 'rock', 3)
  dweller(s, { x: x + 0.95, y: top, h: 0, on: 'rock' })
}

/** A hall with no way in but a mouth in the sky, and the lock across it inside. */
function vault(s: Site, x: number, lock: Barrier): void {
  const h = 2.9 + s.rnd() * 0.5
  rock(s.g, x, 0, x + 0.8, h)
  land(s.g, [[x, h], [x + 9, h], [x + 7.6, h + 1.2], [x + 1.4, h + 1.2]])
  rock(s.g, x + 8.3, 0, x + 9, h)
  portals(s.g, x - 3.6, 3 + s.rnd() * 3, Math.PI, x + 7.5, 1.35, Math.PI, 1.05)
  barrier(s.g, lock, x + 5.2, 0, THICK[lock], h)
  row(s, x + 1.6, x + 4, 0, h, 'ground', 3)
  dweller(s, { x: x + 4.4, y: h + 1.2, h: 0, on: 'rock' })
}

/** Something light to knock down, with somebody in it or on it. */
function hut(s: Site, x: number, y: number, on: Material): void {
  const mat = s.pick(s.kit.mats)
  const w = 2 + s.rnd() * 0.4
  const h = 1.2 + s.rnd() * 0.3
  if (s.rnd() < 0.6) dweller(s, { x, y, h, on })
  const top = room(s.g, x, y, w, h, mat)
  if (s.rnd() < 0.6) dweller(s, { x, y: top, h: 0, on: mat })
  else block(s.g, s.pick(s.kit.mats), x, top, 0.9, 0.7)
}

/** What stands beside the main piece, some three meters of it: a hut, a cairn, a perch, or a web strung between two posts. */
function aside(s: Site, x: number): void {
  const what = s.pick(['hut', 'hut', 'cairn', 'perch', 'posts'])
  if (what === 'hut') hut(s, x, 0, 'ground')
  else if (what === 'cairn') {
    const mats = [0, 1, 2].map(() => s.pick(s.kit.mats))
    dweller(s, { x, y: heap(s.g, x, 3, 0.8, i => mats[i]!), h: 0, on: mats[2]! })
  } else if (what === 'perch') {
    const y = 1.2 + s.rnd() * 1.8
    land(s.g, [[x - 0.9, 0], [x + 0.9, 0], [x + 0.6, y], [x - 0.6, y]])
    dweller(s, { x, y, h: 0, on: 'rock' })
  } else {
    const y = 1.6 + s.rnd() * 1.6
    rock(s.g, x - 1.3, 0, x - 0.9, y + 2)
    rock(s.g, x + 0.9, 0, x + 1.3, y + 2)
    barrier(s.g, 'web', x, y, 1.8, 1.6)
    critter(s.g, 'bug', x, y + 0.4)
    s.budget--
  }
}

/** The pieces a lock can go into, how wide each is, and what they are called. */
function pieceFor(s: Site, lock: Lock, hard: number): { wide: number; nouns: string[]; build: (x: number) => void } {
  if (lock === 'press') {
    const n = s.rnd() < 0.4 + hard * 0.2 ? 2 : 1
    const wide = n > 1 ? 11 : 9.2

    return { wide, nouns: ['Tunnel', 'Cutting'], build: x => tunnel(s, x, n, wide) }
  }
  if (lock === 'wheel') return { wide: 12.4, nouns: ['Mill', 'Sails'], build: x => mill(s, x) }
  if (lock === 'saw') return { wide: 6.6, nouns: ['Loft', 'Lookout'], build: x => loft(s, x) }
  if (lock === 'ropes') return { wide: 6.6, nouns: ['Gardens', 'Garret'], build: x => hanging(s, x) }
  if (lock === 'wind') return { wide: 11.9, nouns: ['Den', 'Cliff'], build: x => den(s, x) }
  const inner = s.kit.locks.filter(isBarrier)
  // (Past a gate that weight alone opens there is always a second lock, or a rock would do for it all.)
  const second = lock === 'weight' ? s.pick(inner.length ? inner : (['web', 'field'] as const)) : hard > 0 && inner.length > 0 && s.rnd() < 0.35 * hard ? s.pick(inner) : null
  const caved = { wide: 9.2, nouns: ['Cave', 'Cellar', 'Burrow', 'Hall'], build: (x: number) => cave(s, x, second && second !== lock ? [lock, second] : [lock]) }
  const pitted = { wide: isSense(lock) ? 9.4 : 9, nouns: ['Pit', 'Well'], build: (x: number) => pit(s, x, lock) }
  if (isSense(lock)) return s.rnd() < 0.6 ? caved : pitted
  const r = s.rnd()
  if (r < 0.3) return caved
  if (r < 0.55) return { wide: 6.4, nouns: ['Tower', 'Keep'], build: x => tower(s, x, lock) }
  if (r < 0.75 && lock !== 'thorn') return pitted
  if (r < 0.88 && (lock === 'field' || lock === 'crystal' || lock === 'glacier')) return { wide: 9, nouns: ['Box', 'Cabinet'], build: x => box(s, x, lock) }

  return { wide: 9, nouns: ['Vault', 'Looking Glass'], build: x => vault(s, x, lock) }
}

/** What hangs in the sky on the way there. */
function overhead(s: Site): void {
  const y = 2.8 + s.rnd() * 2.4
  const what = s.pick(s.kit.sky)
  if (what === 'fall') fall(s.g, 11.4, 9.4, 0, 1.5)
  else if (what === 'wind') gale(s.g, 11.6, 5.2, 3.6, 7.6, 5 + s.rnd() * 4, 0)
  else if (what === 'back') gale(s.g, 11.6, 6, 3.6, 7, -4 - s.rnd() * 3, 0)
  else if (what === 'swing') {
    // A weight on a chain, from a rock of its own.
    land(s.g, [[10.7, 7.3], [12.7, 7.3], [12.2, 8.1], [11.1, 8.1]])
    swing(s.g, 11.7, 7.3, 2.8 + s.rnd() * 0.9, 0.6, 2.4 + s.rnd() * 0.8, 0.75)
  }
  else hoop(s.g, what, 11.2, y, 1.2)
}

/** The lock of a level of `place`: each it has once before any comes round again, and in another order the next time the place does. */
function lockOf(level: number, place: Place): Lock {
  const locks = [...KITS[place].locks]
  const rnd = rng(((PLACES.indexOf(place) + 1) * 7919 + Math.floor((level - 1) / (5 * PLACES.length)) * 104729) >>> 0)
  for (let i = locks.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[locks[i], locks[j]] = [locks[j]!, locks[i]!]
  }

  return locks[((level - 1) % 5) % locks.length]!
}

/**
 * A level of `place` put together from `seed` round one `lock`: something in
 * the sky, a piece with the lock in it, and something lighter beside it if
 * there is room, more of them in it the further on, and every fifth a big one.
 * Answers what is said of it.
 */
function layout(g: Game, level: number, place: Place, seed: number, lock: Lock): Pick<Level, 'title' | 'hint' | 'nudge'> {
  const rnd = rng(seed)
  const kit = KITS[place]
  const hard = Math.min(3, (level - LEVELS.length) / 20)
  const s: Site = { g, rnd, pick: xs => xs[Math.floor(rnd() * xs.length)]!, kit, big: level % 5 ? null : KINS[kit.big]!, budget: 5.5 + hard * 1.5 + rnd() * 1.5 }
  const piece = pieceFor(s, lock, hard)
  // The piece stands where throws come down, what is beside it wherever there is room left.
  const x0 = 13.6 + rnd() * Math.min(2, Math.max(0, WORLD_W - 0.6 - 13.6 - piece.wide))
  piece.build(x0)
  // (A vault's own mouth hangs in the sky already.)
  const mouth = g.zones.some(z => z.kind === 'portal')
  if (!mouth && rnd() < 0.75) overhead(s)
  if (WORLD_W - 0.5 - (x0 + piece.wide) > 2.9) aside(s, x0 + piece.wide + 0.4 + 1.3)
  else if (x0 > 14.2) {
    const mat = s.pick(kit.mats)
    const y = 0.8 + rnd() * 0.8
    block(g, mat, 12.7, 0, 1.1, y)
    dweller(s, { x: 12.7, y, h: 0, on: mat })
  }
  if (kit.kinds.flutter && s.budget >= worth(KINS.flutter!) && rnd() < 0.6) {
    // Clear over whatever stands under its beat, if there is sky enough left.
    const from = 13 + rnd()
    const to = 16.5 + rnd() * 2
    const top = Math.max(4, ...g.bodies.filter(b => b.mat !== 'ground' && b.x + b.hw > from - 0.6 && b.x - b.hw < to + 0.6).map(b => b.y + b.hh))
    if (top < 7.4) critter(g, 'flutter', from, top + 0.5 + rnd() * 0.7, { away: to })
  }
  const prop = s.pick(kit.props)
  if (rnd() < 0.5) block(g, prop, 11.4, 0, MATERIALS[prop].matter.explodes > 0 ? 0.7 : 1.1, 0.9)

  return { title: `${SAID[lock].name} ${s.pick(piece.nouns)}`, hint: SAID[lock].hint, nudge: SAID[lock].nudge }
}

/** The most a level holds, so that its turns stay quick to play out and to draw. */
const CROWD = 34

/**
 * Whether a laid-out level opens as one must: settled with nothing moving
 * far, everyone alive, all inside the world, and nothing set going (alight,
 * lit, shocked, eaten, warmed past its own heat, or a creature frozen).
 */
function sound(g: Game): boolean {
  const start = new Map(g.bodies.map(b => [b, { x: b.x, y: b.y }]))
  const bugs = bugsLeft(g)
  settleNow(g)
  if (g.phase !== 'waiting' || bugs < (g.bodies.some(b => b.lives > 1) ? 3 : 4) || bugsLeft(g) !== bugs || g.bodies.length > CROWD) return false
  // Nothing that runs may have anyone in its way, wherever it has got to.
  for (const m of g.machines) {
    const b = g.bodies.find(o => o.id === m.body)
    if (b && (m.kind === 'swing' || m.kind === 'saw' || m.kind === 'press' || m.kind === 'wheel') && g.bodies.some(o => o.invMass > 0 && sweeps(m, b, o))) return false
  }
  for (const b of g.bodies) {
    if (b.kind === 'ground') continue
    const s = start.get(b)
    // (What runs is where its round has it by now.)
    if (!s || b.dead || (b.kind !== 'machine' && Math.hypot(b.x - s.x, b.y - s.y) > 0.12)) return false
    if (b.x - b.hw <= 10 || b.x + b.hw >= WORLD_W || b.y + b.hh >= 9) return false
    if (b.fire > 0 || b.kindle > 0 || b.fuse >= 0 || b.corrode > 0 || b.zap > 0 || b.decay > 0) return false
    if (b.warm > Math.max(0, b.matter.heat) + 0.3) return false
    // (What is cold by nature freezes what it stands on; never a neighbor, nor does one freeze where it stands.)
    if (b.kind === 'bug' && (b.frost > 0 || b.chill > 0) && b.matter.heat > -0.3) return false
  }

  return true
}

/** The levels put together so far: each is laid out, and tried, once. */
const MADE = new Map<number, Level>()

/**
 * A level past the handmade ones: laid out from a seed of its number, and
 * tried before it is played; a layout that would not open as a level must is
 * laid out again from the next seed. Should none of them do, one of the
 * handmade ones of its place comes round again.
 */
function generated(level: number): Level {
  const made = MADE.get(level)
  if (made) return made
  const place = PLACES[Math.floor((level - 1) / 5) % PLACES.length]!
  let spec: Level | null = null
  for (let k = 0; k < 24 && !spec; k++) {
    const seed = ((level + 7919 * k) * 2654435761) >>> 0 || 1
    // (A lock that will not go in however it is tried makes way for another.)
    const lock = k < 16 ? lockOf(level, place) : KITS[place].locks[k % KITS[place].locks.length]!
    const probe = blankGame(0)
    let said = { title: '', hint: '', nudge: '' }
    stage(probe, g => void (said = layout(g, level, place, seed, lock)))
    if (sound(probe)) spec = { ...said, place, build: g => void layout(g, level, place, seed, lock) }
  }
  spec ??= LEVELS[(level - 1) % LEVELS.length]!
  MADE.set(level, spec)

  return spec
}

/** The level numbered `level`, from 1 on, without end. */
export function levelOf(level: number): Level {
  return LEVELS[level - 1] ?? generated(level)
}
