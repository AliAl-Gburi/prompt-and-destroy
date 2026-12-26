// Every move as the desktop draws it: the second, fourth, sixth... of them.
import { test } from 'claude-code/testing'

import { MOVE_NAMES } from '../hooks/engine'
import { drawn } from './kit/moves'

test('every other move is drawn as a flight within what a post carries, well formed', { timeoutMs: 120_000 }, () => {
  drawn(MOVE_NAMES.filter((_, i) => i % 2 === 1))
})
