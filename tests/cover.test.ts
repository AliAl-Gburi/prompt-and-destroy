// Cover: what a blast cannot break keeps it, and everything else that spreads, off what is behind it.
import { expect, test } from 'claude-code/testing'

import { block, bug, crag, land, tick, trigger, type Ability, type Body, type Game } from '../hooks/engine'
import { barrier, door } from '../hooks/world'
import { bugs, dropped, powerOf, thing } from './kit/world'

/** Fires, that spread or strike round about: whatever each gives off, it gives off hard. */
const SPREADS: Ability[] = ['explode', 'shockwave', 'nova', 'gust', 'vortex', 'implode', 'tornado', 'wave', 'chain', 'aura']

/** Whether a bug at x 18 is the worse for `move` going off at x 15, with what `build` puts between them. */
function reached(move: Ability, build: (g: Game) => void): boolean {
  const g = dropped(h => void (bug(h, 25, 0), bug(h, 18, 0), build(h)), thing({ ability: move, power: powerOf({ strength: 1, reach: 6, count: 3 }), matter: { heat: 0.9, explodes: 0.8, electric: 0.8 }, width: 0.5, height: 0.5 }), 15, 0.6, 0.6)
  const b = bugs(g).find(o => o.x < 20)!
  const at = b.x
  trigger(g)
  let worst = 0
  for (let i = 0; i < 60 && g.phase === 'flying'; i++) {
    tick(g)
    // (A bang makes it jump, wherever it is: that is not being reached.)
    worst = Math.max(worst, b.dead ? 9 : 0, Math.abs(b.x - at) - 0.6, b.fire, b.warm, b.zap, b.wear)
  }

  return worst > 0.12
}

test('what spreads out from a power reaches a bug in the open, and not one behind rock', () => {
  for (const move of SPREADS) {
    expect(`${move} ${reached(move, () => {})}`).toBe(`${move} true`)
    expect(`${move} ${reached(move, g => void crag(g, 16.6, 0, 0.6, 4))}`).toBe(`${move} false`)
  }
})

test('a shut door, slime, crystal and a field are cover too; a wall of wood, a web and thorns are not', () => {
  const behind = (build: (g: Game) => void) => reached('shockwave', build)
  expect(behind(g => void door(g, 16.6, 0, 0.5, 4, 'noise', 12, 8))).toBe(false)
  for (const mat of ['slime', 'crystal', 'field', 'glacier'] as const) expect(`${mat} ${behind(g => void barrier(g, mat, 16.6, 0, 0.6, 4))}`).toBe(`${mat} false`)
  for (const mat of ['web', 'thorn'] as const) expect(`${mat} ${behind(g => void barrier(g, mat, 16.6, 0, 0.6, 4))}`).toBe(`${mat} true`)
  expect(behind(g => void block(g, 'wood', 16.6, 0, 0.3, 2.5))).toBe(true)
})

test('cover is what is in the way, not what is near: over a low wall, or from inside, all is as it was', () => {
  // Standing on the rock, or beside it, or with a wall no higher than its knees before it.
  expect(reached('shockwave', g => void crag(g, 16.6, 0, 0.6, 0.25))).toBe(true)
  expect(reached('shockwave', g => void crag(g, 19.2, 0, 0.6, 4))).toBe(true)
  expect(reached('shockwave', g => void crag(g, 16.6, 2.6, 3, 0.6))).toBe(true)
})

test('what a thing is hurts through cover no more than its powers do: a burst tank wets nothing under the rock it stood on', () => {
  const g = dropped(h => {
    bug(h, 25, 0)
    crag(h, 18, 1.2, 4, 0.4)
    bug(h, 18, 0)
    block(h, 'tank', 18, 1.6, 1, 0.8)
  }, thing({ density: 6, shape: 'circle', matter: { hard: 0.9 } }), 18, 5)
  for (let i = 0; i < 40; i++) tick(g)
  expect(g.bodies.some(b => b.mat === 'tank')).toBe(false)
  expect(bugs(g).find(b => b.x < 20)!.soak).toBe(0)
})

test('rock comes in any outline that bulges out all round, stands where it is put, and may be slippery', () => {
  const g = dropped(h => {
    bug(h, 25, 0)
    land(h, [[13, 3], [17, 1], [17, 0], [13, 0]], 0.03)
  }, thing({ width: 0.5, height: 0.5, matter: { hard: 0.6 } }), 13.8, 3.2)
  const rock = g.bodies.find(b => b.mat === 'rock')!
  // Its corners are where they were asked for.
  const at = (i: number): [number, number] => [rock.x + rock.verts[i * 2]!, rock.y + rock.verts[i * 2 + 1]!]
  const corners = Array.from({ length: rock.verts.length / 2 }, (_, i) => at(i).map(v => Math.round(v * 100) / 100 + 0).join())
  expect(corners.sort()).toEqual(['13,0', '13,3', '17,0', '17,1'])
  const b = g.bodies.find(o => o.kind === 'shot') as Body
  for (let i = 0; i < 60; i++) {
    g.phaseTime = Math.min(g.phaseTime, 0.5)
    tick(g)
  }
  // It slid down it, and off.
  expect(b.x).toBeGreaterThan(17)
})
