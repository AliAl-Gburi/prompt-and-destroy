import { expect, test } from 'claude-code/testing'

import { dice, newGame, settleNow, type Game } from '../hooks/engine'
import { received } from '../hooks/vector'
import type { GameMessage, Item } from '../types'
import { desk, type Post } from './kit/desk'
import { PANEL } from './kit/panel'
import { whereIs } from './kit/smil'

type Frame = Extract<GameMessage, { type: 'frame' }>
const picture = (p: Post) => received((p.data as Frame).svg)

/** A game on level `n`, its tower at rest. */
function settled(n: number): Game {
  const g = newGame(n, 0)
  settleNow(g)
  g.phase = 'waiting'

  return g
}

/** A ball that grows at a click, which moves it nowhere, drawn as a plain square. */
const BALL: Item = { ...PANEL.umbrella!, id: 'ball-1', width: 0.6, height: 0.6, shape: 'circle', points: [], ability: 'grow', second: null, art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#c63"/></svg>' }

/** Flings it on level 1 and clicks 300 ms on, each roll of the dice taking `cost` ms: the two flights as they were shown. */
function powered(cost: number): { first: Post; second: Post; click: number } {
  const roll = dice.roll
  const d = desk({}, { game: settled(1) })
  try {
    dice.roll = () => {
      d.spend(cost)

      return 0.37
    }
    d.draw({ forge: { status: 'ready', item: BALL, note: null } })
    d.pass(300)
    d.key('up')
    d.pass(200)
    d.key('space')
    const flights = () => d.posts.filter(p => p.data.type === 'frame' && p.data.anim)
    for (let i = 0; i < 100 && !flights()[0]?.drawn; i++) d.pass(20)
    d.pass(300)
    const click = d.now()
    d.click()
    for (let i = 0; i < 100 && !flights()[1]?.drawn; i++) d.pass(20)
    const [first, second] = flights()

    return { first: first!, second: second!, click }
  } finally {
    dice.roll = roll
    d.done()
  }
}

test('a power takes over where the shot has got to, however long its flight took to work out', { timeoutMs: 30_000 }, () => {
  for (const cost of [0, 0.4, 2]) {
    const { first, second, click } = powered(cost)
    const id = /<use href="(#i-[^"]+)"/.exec(picture(first))![1]!
    // Where the flight on screen has the shot as the new one shows and a tick before, and where the new one has it.
    const at = (second.drawn! - first.drawn!) / 1000
    const was = whereIs(picture(first), id, at).x
    const speed = was - whereIs(picture(first), id, at - 0.04).x
    const ahead = ((whereIs(picture(second), id, 0).x - was) / speed) * 40
    expect(Math.abs(ahead)).toBeLessThan(25)
    // (Nothing in the way, the click is answered in a tenth of a second or so.)
    if (cost === 0) expect(second.drawn! - click).toBeLessThan(140)
  }
})

test('on the terminal a finished level is told of with its jingle, no post on the heels of another', () => {
  for (const won of [true, false]) {
    // Its last bug gone, or its last shot with one bug left that no shot fells at once.
    const level = won ? 1 : 10
    const g = settled(level)
    if (won) g.bodies = g.bodies.filter(b => b.kind !== 'bug')
    else g.shots = 1
    const d = desk({ vector: false, level }, { game: g })
    try {
      d.draw({ forge: { status: 'ready', item: { ...BALL, density: 0.1 }, note: null } })
      d.pass(300)
      d.key('up')
      d.key('space')
      d.pass(24_000)
      const told = d.posts.map(p => p.data).filter(m => m.type === 'sounds')
      const jingle = told.filter(m => m.cues.some(c => c[1] === (won ? 'win' : 'lose')))
      expect(jingle.length).toBe(1)
      expect(jingle[0]!.results).toHaveLength(1)
      // Told of a few times over, in case one is lost on its way: always the one same end.
      const ends = told.flatMap(m => m.results ?? [])
      expect(ends.length).toBeGreaterThan(1)
      expect(new Set(ends.map(r => r.id)).size).toBe(1)
      expect(ends[0]).toMatchObject({ level, won })
      const gaps = d.posts.slice(1).map((p, i) => p.at - d.posts[i]!.at)
      expect(Math.min(...gaps)).toBeGreaterThan(99)
    } finally {
      d.done()
    }
  }
})
