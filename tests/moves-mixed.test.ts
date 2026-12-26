// Every mix of a move, what it gives off and the move after it does something no other does.
import { expect, test } from 'claude-code/testing'

import { MOVE_NAMES, matterOf, type Ability, type Matter, type Power, type ShotSpec } from '../hooks/engine'
import { thing, twins } from './kit/moves'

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
  // (A wet frost given off is what a burst of a cold, wet thing is: a dry one, which only chills, is another.)
  recipes.push(['nova', { gives: matterOf({ heat: -1 }) }], ['aura', { gives: matterOf({ acid: 1 }), reach: 3 }])
  expect(recipes.length).toBeGreaterThanOrEqual(80)

  const named = recipes.map(([move, power, matter]): [string, ShotSpec] => [
    `${move} ${JSON.stringify(power)} ${JSON.stringify(matter ?? {})}`,
    thing(move, power, { matter: matterOf({ hard: 0.5, ...matter }) }),
  ])
  expect(twins(named)).toEqual([])
})
