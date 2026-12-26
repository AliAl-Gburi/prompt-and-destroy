// Levels 1 to 8, played with objects the Forge has made. (The others: winnable-*.test.ts, apart so they run side by side.)
import { test } from 'claude-code/testing'

import { winnable } from './kit/play'

for (let n = 1; n <= 8; n++) {
  test(`level ${n} can be cleared, and not with a stone`, { timeoutMs: 60_000 }, () => winnable(n))
}
