// The most a flight ever has to draw.
import { expect, test } from 'claude-code/testing'

import { fire, matterOf, newGame, settleNow, tick, trigger, type Ability } from '../hooks/engine'
import { fly } from '../hooks/replay'
import { cuesOf } from '../hooks/sound'
import { animation, posted, vector } from '../hooks/vector'
import { thing } from './kit/moves'
import { scene } from './kit/scenes'
import { seeded } from './kit/world'

test('the busiest flights and frames fit in a post as the desktop counts it, quotes and all', { timeoutMs: 120_000 }, () => {
  // The desktop refuses a post whose JSON is over 100,000 characters. A cloud of the most violent
  // bombs, each of which goes off where it lands, burning, shocking and eating all it reaches, on
  // the levels, and the scenes, with the most standing in them.
  const worst = matterOf({ heat: 1, burns: 1, explodes: 1, electric: 0.6, acid: 0.4, hard: 0.6 })
  let biggest = 0
  for (const [level, open] of [[11, scene], [23, scene], [7, newGame], [21, newGame]] as const) {
    for (const move of ['swarm', 'rain', 'split', 'shatter', 'wave'] as Ability[]) {
      for (const [aim, click] of [[{ x: 1.9, y: 1.2 }, 6], [{ x: 1.6, y: 1.5 }, 18]] as const) {
        seeded(() => {
          const g = open(level, 0)
          settleNow(g)
          g.loaded = thing(move, { count: 12, strength: 1, then: 'explode' }, { width: 0.5, height: 1.2, matter: worst })
          g.phase = 'aiming'
          g.aim = aim
          expect(fire(g)).toBe(true)
          for (let i = 0; i < click; i++) tick(g)
          trigger(g)
          for (let i = 0; i < 6; i++) tick(g)
          const still = vector(g)
          const { rec } = fly(g)
          const flight = animation(rec)
          const hand = { id: 'mfx3k2-1f-g4k2', pulled: true, next: [[0, 1], [1234, 2], [2345, 0]] }
          const results = [{ id: 'mfx3k2-1f', level, score: 12_345, won: true }]
          for (const [svg, works, cues, anim] of [[still.svg, still.works, [], false], [flight, '', cuesOf(rec), true]] as const) {
            const post = JSON.stringify({ type: 'frame', seq: 9999, anim, svg: posted(svg), alt: 'The shot in flight.', place: g.place, works: posted(works), hand, cues, results })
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
