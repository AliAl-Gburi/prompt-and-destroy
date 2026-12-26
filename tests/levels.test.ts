// What every level has to be: standing, quiet, whole, and somewhere of its own. (Those past the handmade ones: endless.test.ts.)
import { expect, test } from 'claude-code/testing'

import { KINS, kinWords, newGame, proceed, restart, settleNow, statusLine, tick } from '../hooks/engine'
import { LEVELS } from '../hooks/levels'
import { keepsWell, opened, opensWell } from './kit/levels'
import { bugs, dropped, run, seeded, shot, thing } from './kit/world'

test('every handmade level opens standing still, whole, and with nothing set going', { timeoutMs: 30_000 }, () => {
  expect(LEVELS).toHaveLength(30)
  LEVELS.forEach((_, i) => opensWell(i + 1))
})

test('left alone, a level stays as it is, whatever runs in it', { timeoutMs: 30_000 }, () => {
  LEVELS.forEach((_, i) => keepsWell(i + 1))
})

test('every one of them has a name and a hint of its own, and says more plainly what it wants once it has won', () => {
  expect(new Set(LEVELS.map(l => l.title)).size).toBe(30)
  expect(new Set(LEVELS.map(l => l.hint)).size).toBe(30)
  expect(new Set(LEVELS.map(l => l.nudge)).size).toBe(30)
})

test('a level hints when it opens, says more once it has been lost, and hints again when it comes round won', () => {
  const g = newGame(7, 0)
  settleNow(g)
  expect(g.hint).toBe(LEVELS[6]!.hint)
  const lose = () => {
    g.shots = 0
    g.phase = 'flying'
    g.phaseTime = 20
    tick(g)
    expect(g.phase).toBe('lost')
  }
  lose()
  proceed(g)
  settleNow(g)
  expect(g.level).toBe(7)
  expect(g.hint).toBe(LEVELS[6]!.nudge)
  // Starting it over is no loss, and forgets none.
  restart(g)
  expect(g.hint).toBe(LEVELS[6]!.nudge)
  g.phase = 'won'
  proceed(g)
  expect(g.level).toBe(8)
  expect(g.hint).toBe(LEVELS[7]!.hint)
})

test('the handmade levels bring in every kind, a few at a time, and the big ones to close a place', () => {
  const first = new Map<string, number>()
  LEVELS.forEach((_, i) => {
    for (const b of newGame(i + 1, 0).bodies) if (b.kin && !first.has(b.kin.key)) first.set(b.kin.key, i + 1)
  })
  for (const key of Object.keys(KINS)) expect(first.has(key) ? '' : key).toBe('')
  // The first place is plain bugs; each level after brings in two kinds at the most.
  const counts = new Map<number, number>()
  for (const [key, n] of first) {
    if (key !== 'bug') expect(n).toBeGreaterThan(5)
    counts.set(n, (counts.get(n) ?? 0) + 1)
  }
  for (const c of counts.values()) expect(c).toBeLessThanOrEqual(2)
  for (let n = 1; n <= 30; n++) if (newGame(n, 0).bodies.some(b => b.lives > 1)) expect(n % 5).toBe(0)
})

test('every sort of barrier, machine, door and gate has its place among the handmade levels', () => {
  const met = new Set<string>()
  LEVELS.forEach((_, i) => {
    const g = newGame(i + 1, 0)
    for (const b of g.bodies) if (b.anchored) met.add(b.mat)
    for (const m of g.machines) met.add(m.kind)
    for (const z of g.zones) met.add(z.kind)
    for (const s of g.sensors) met.add(s.kind)
  })
  for (const what of ['web', 'slime', 'thorn', 'crystal', 'glacier', 'field', 'swing', 'saw', 'press', 'wheel', 'belt', 'door', 'fan', 'fire', 'frost', 'spark', 'fall', 'wind', 'portal', 'weight', 'light', 'noise']) expect(met.has(what) ? '' : what).toBe('')
})

test('in the glasshouse, what is light and on foot goes from bed to bed; what is heavy goes no farther than the pane', () => {
  const glass = LEVELS.findIndex(l => l.title === 'The Glasshouse')
  /** What stands of the pane, how many live in the second bed, and whether what was let go at the foot of its wall, the first bed empty, got as far as that. */
  const after = (over: Parameters<typeof thing>[0]) =>
    seeded(() => {
      const g = dropped(h => LEVELS[glass]!.build(h), thing(over), 15.2, 3.4)
      for (const b of bugs(g)) if (b.x < 17) b.dead = true
      let there = false
      run(g, h => {
        there ||= (shot(h)?.x ?? 0) > 19.2

        return false
      })

      return { panes: g.bodies.filter(b => b.mat === 'glass' && !b.dead).length, left: bugs(g).filter(b => b.x > 19 && b.x < 23).length, there }
    })
  const size = { width: 0.8, height: 0.8 }
  expect(after({ ...size, after: 'prowl', density: 0.5, matter: { hard: 0.2, sharp: 0.3 } })).toEqual({ panes: 1, left: 1, there: true })
  // As light and as soft, but with no mind to go anywhere, it does no harm to any.
  expect(after({ ...size, after: 'rest', density: 0.5, matter: { hard: 0.2, sharp: 0.3 } })).toEqual({ panes: 1, left: 2, there: false })
  expect(after({ ...size, after: 'prowl', density: 6, matter: { hard: 0.9 } })).toEqual({ panes: 0, left: 2, there: false })
})

test('running out of shots says how many bugs got away', () => {
  const { g } = opened(1)
  g.shots = 0
  g.phase = 'flying'
  g.phaseTime = 20
  tick(g)
  expect(g.phase).toBe('lost')
  expect(g.banner?.text).toBe('Out of shots. 3 bugs survive... for now.')
})

test('while a level waits for a shot, the line under it hints at what it wants, and says what the kinds there are like, read from their numbers', () => {
  const waiting = (n: number) => {
    const g = newGame(n, 0)
    settleNow(g)
    g.banner = null

    return g
  }
  // Plain bugs only: how to make a shot.
  expect(statusLine(waiting(1), false).text).toContain('Forge')
  const kiln = statusLine(waiting(19), false).text
  expect(kiln).toContain(LEVELS[18]!.hint)
  expect(kiln).toContain("Cinder: hot, so it can't burn")
  // The words come of the numbers: a kind like another in all but its name reads the same, and wings make a flier.
  expect(kinWords({ ...KINS.cinder!, key: 'ember', name: 'Ember' })).toBe(kinWords(KINS.cinder!))
  expect(kinWords(KINS.bug!)).toBe('')
  expect(kinWords({ ...KINS.bug!, fly: 1 })).toContain('flies')
  // A turn on, the guide moves along to the next kinds there.
  const g = waiting(20)
  const first = statusLine(g, false).text
  g.shots--
  expect(statusLine(g, false).text).not.toBe(first)
  // In a narrow pane the hint comes first and the guide a turn later, as much of it as fits, whole clauses where it can.
  const steel = waiting(10)
  expect(statusLine(steel, true, 60).text).toBe(LEVELS[9]!.hint)
  steel.shots--
  steel.hint = ''
  const full = statusLine(steel, true).text
  for (const room of [30, 50, 70]) {
    const short = statusLine(steel, true, room).text
    expect(short.length).toBeLessThanOrEqual(room)
    expect(full.startsWith(short.replace(/…$/, ''))).toBe(true)
    if (!short.endsWith('…')) expect(full.slice(short.length).startsWith(';') || full.length === short.length).toBe(true)
  }
})
