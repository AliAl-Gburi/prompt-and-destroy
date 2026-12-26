// Levels 16 to 22, played with objects the Forge has made. (The others: winnable-*.test.ts, apart so they run side by side.)
import { test } from 'claude-code/testing'

import { winnable } from './kit/play'

for (let n = 16; n <= 22; n++) {
  test(`level ${n} can be cleared, and not with a stone`, { timeoutMs: 60_000 }, () => winnable(n))
}
