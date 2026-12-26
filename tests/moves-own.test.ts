// Every move does something no other does.
import { expect, test } from 'claude-code/testing'

import { MOVE_NAMES, matterOf, type Ability } from '../hooks/engine'
import { thing, twins } from './kit/moves'

test('every move does something of its own: no two leave the world the same', { timeoutMs: 60_000 }, () => {
  const all = [...MOVE_NAMES, 'none'] as Ability[]
  expect(twins(all.map(m => [m, thing(m, {}, { matter: matterOf({ hard: 0.5, heat: 0.6, iron: 0.4 }) })]))).toEqual([])
})
