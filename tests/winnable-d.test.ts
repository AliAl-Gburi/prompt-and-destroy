// Levels 23 to 30, played with objects the Forge has made. (The others: winnable-*.test.ts, apart so they run side by side.)
import { test } from 'claude-code/testing'

import { winnable } from './kit/play'

for (let n = 23; n <= 30; n++) {
  test(`level ${n} can be cleared, and not with a stone`, { timeoutMs: 60_000 }, () => winnable(n))
}
