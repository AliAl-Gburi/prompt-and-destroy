// What the desktop is sent on levels 1 to 10. (Slow, so split.)
import { test } from 'claude-code/testing'

import { fits } from './kit/flights'

for (let n = 1; n <= 10; n++) test(`flights on level ${n} fit a post, and their pictures, however much goes on`, { timeoutMs: 60_000 }, () => fits(n))
