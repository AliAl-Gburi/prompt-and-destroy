// What is played, when, and what stops it: each sound as its picture shows
// it, no more at once than Claude Code plays, and nothing with the sound off.
import type { EngineInterface, On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { RATE } from '../hooks/sound'
import { accompany, HEARD_MS, hush, listen, say, shown, watch } from '../hooks/speaker'
import type { Sounded } from '../types'

const at = (ms: number, sound: string, loud = 0.6): Sounded => [ms, sound, loud, 14, 1, 0.35, 0, 0]

type Play = { at: number; seconds: number; gain?: number; signal: AbortSignal }
/** How many plays the stand-in below has had to refuse. */
let refused = 0

/** How long a clip is, by its first few bytes. */
function secondsOf(base64: string): number {
  const head = atob(base64.slice(0, 60))
  const word = (i: number, n: number) => Array.from({ length: n }, (_, k) => head.charCodeAt(i + k) * 256 ** k).reduce((a, b) => a + b, 0)
  expect(head.slice(0, 4)).toBe('RIFF')

  return word(40, 4) / word(32, 2) / RATE
}

/** A Claude Code that plays nothing but remembers what it was asked to, and a clock wound by hand. */
function room() {
  let now = 1_000_000
  let timers: { at: number; run: () => void }[] = []
  let busy = 0
  const plays: Play[] = []
  const settle = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve()
  }
  const $ = {
    audio: {
      // As the real one does, it refuses a fifth, and takes a moment to let go of one that is stopped.
      play: async (clip: { base64: string }, o: { gain?: number; signal: AbortSignal }) => {
        if (busy >= 4) {
          refused++
          throw new Error('refused: 4 plays are going at once')
        }
        busy++
        plays.push({ at: now, seconds: secondsOf(clip.base64), gain: o.gain, signal: o.signal })
        await new Promise<void>(r => o.signal.addEventListener('abort', () => r()))
        await Promise.resolve()
        busy--
      },
    },
    clock: {
      after: (ms: number, run: () => void) => {
        const t = { at: now + ms, run }
        timers.push(t)

        return { cancel: () => void (timers = timers.filter(o => o !== t)) }
      },
      sleep: (ms: number) => new Promise<void>(run => void timers.push({ at: now + ms, run })),
    },
  } as unknown as EngineInterface
  watch.now = () => now
  listen(true)
  hush()

  return {
    $,
    plays,
    now: () => now,
    /** Those still playing. */
    going: () => plays.filter(p => !p.signal.aborted),
    /** The clock jumps, and nothing had a turn meanwhile. */
    skip: (ms: number) => void (now += ms),
    async pass(ms: number) {
      const end = now + ms
      for (await settle(); ; await settle()) {
        const next = timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0]
        if (!next) break
        timers = timers.filter(t => t !== next)
        now = Math.max(now, next.at)
        next.run()
      }
      now = end
    },
  }
}

test('a flight is heard as it is seen: its beginning at once, the rest asked for as long before as it takes to be heard', async () => {
  const r = room()
  const shows = r.now() + 50
  accompany(r.$, [at(0, 'fling'), at(1000, 'hit'), at(1700, 'pop')], 'meadow', shows)
  expect(r.plays.length).toBe(1)
  // (The fling, and not what comes a second on.)
  expect(r.plays[0]!.seconds).toBeLessThan(0.6)
  expect(r.plays[0]!.gain).toBeGreaterThan(0.2)
  expect(r.plays[0]!.gain).toBeLessThanOrEqual(1)
  await r.pass(5000)
  expect(r.plays.length).toBe(2)
  expect(r.plays[1]!.at + HEARD_MS).toBe(shows + 1000)
  expect(r.plays[1]!.seconds).toBeGreaterThan(0.7)
  expect(r.plays[1]!.seconds).toBeLessThan(1.3)
  expect(r.going()).toEqual([])
})

test('a flight that began to show later than thought is heard later', async () => {
  const r = room()
  accompany(r.$, [at(0, 'fling'), at(900, 'hit')], 'meadow', r.now() + 50)
  await r.pass(120)
  const real = r.now() + 50
  shown(real)
  await r.pass(3000)
  expect(r.plays[1]!.at + HEARD_MS).toBe(real + 900)
})

test('what comes too late is heard from where it should be by then', async () => {
  const r = room()
  accompany(r.$, [at(0, 'fling'), at(450, 'hit'), at(700, 'win')], 'meadow', r.now() + 50)
  r.skip(1000)
  await r.pass(3000)
  expect(r.plays.length).toBe(2)
  // A win lasts 1.7 s, and began a quarter of a second after the hit; near enough three quarters of a second of it are gone.
  const whole = 0.25 + 1.7 + 0.05
  expect(r.plays[1]!.seconds).toBeLessThan(whole - 0.6)
  expect(r.plays[1]!.seconds).toBeGreaterThan(whole - 0.9)
  // So late that nothing is left, nothing is.
  accompany(r.$, [at(450, 'hit')], 'meadow', r.now() + 50)
  r.skip(20_000)
  await r.pass(3000)
  expect(r.plays.length).toBe(2)
})

test('a new flight takes over: what had begun to sound is heard out, what had not never is', async () => {
  const r = room()
  accompany(r.$, [at(0, 'fling'), at(500, 'thunder'), at(4000, 'win')], 'meadow', r.now() + 50)
  await r.pass(900)
  expect(r.plays.length).toBe(2)
  const old = r.going()
  expect(old.length).toBeGreaterThan(0)
  accompany(r.$, [at(0, 'whoosh')], 'meadow', r.now() + 50)
  expect(r.plays.length).toBe(3)
  // Longer than a whoosh: the thunder rolls on in it, from where it was.
  expect(r.plays[2]!.seconds).toBeGreaterThan(0.8)
  expect(r.plays[2]!.seconds).toBeLessThan(1.3)
  // The one before goes on until this is heard, and no longer.
  expect(old.every(p => !p.signal.aborted)).toBe(true)
  await r.pass(HEARD_MS)
  expect(old.every(p => p.signal.aborted)).toBe(true)
  await r.pass(8000)
  expect(r.plays.length).toBe(3)
})

test('no more than four play at once: what is heard in passing makes way, the nearest to its end first', async () => {
  const r = room()
  say(r.$, [at(0, 'win')], 'meadow')
  say(r.$, [at(0, 'hit')], 'meadow')
  say(r.$, [at(0, 'thunder')], 'meadow')
  say(r.$, [at(0, 'boom')], 'meadow')
  expect(r.going().length).toBe(4)
  say(r.$, [at(0, 'ding')], 'meadow')
  expect(r.plays[1]!.signal.aborted).toBe(true)
  await r.pass(0)
  expect(r.plays.length).toBe(5)
  expect(r.going().length).toBe(4)
  // What goes with a picture has its turn before any of them.
  accompany(r.$, [at(0, 'fling'), at(500, 'hit')], 'meadow', r.now() + 50)
  await r.pass(450)
  expect(r.plays.length).toBe(7)
  expect(r.going().length).toBeLessThanOrEqual(4)
  expect(r.going()).toContain(r.plays[5])
  expect(r.going()).toContain(r.plays[6])
  // Many at once wait their turn, and the least of them never get it.
  for (let i = 0; i < 9; i++) say(r.$, [at(0, 'ready')], 'meadow')
  await r.pass(10)
  expect(r.going().length).toBe(4)
  expect(refused).toBe(0)
  // Each gives its place up once it is over, though its player lingers.
  await r.pass(4000)
  expect(r.going()).toEqual([])
})

test('with the sound off nothing plays, and what does stops at once', async () => {
  const r = room()
  accompany(r.$, [at(0, 'fling'), at(900, 'hit')], 'meadow', r.now() + 50)
  say(r.$, [at(0, 'ready')], 'meadow')
  listen(false)
  expect(r.going()).toEqual([])
  await r.pass(2000)
  say(r.$, [at(0, 'ready')], 'meadow')
  accompany(r.$, [at(0, 'fling'), at(900, 'hit')], 'meadow', r.now() + 50)
  await r.pass(3000)
  expect(r.plays.length).toBe(2)
  listen(true)
  say(r.$, [at(0, 'ready')], 'meadow')
  expect(r.plays.length).toBe(3)
})

test('hushed, a flight is heard no more, nor is there a sound where there is nothing to hear', async () => {
  const r = room()
  accompany(r.$, [at(0, 'fling'), at(900, 'hit')], 'meadow', r.now() + 50)
  await r.pass(200)
  hush()
  await r.pass(3000)
  expect(r.plays.length).toBe(1)
  expect(r.going()).toEqual([])
  say(r.$, [], 'meadow')
  accompany(r.$, [], 'meadow', r.now() + 50)
  await r.pass(3000)
  expect(r.plays.length).toBe(1)
})

test('a Claude Code from before there was sound is silent, and no worse for it', async () => {
  const r = room()
  const $ = { clock: r.$.clock } as unknown as EngineInterface
  say($, [at(0, 'hit')], 'meadow')
  accompany($, [at(0, 'fling'), at(900, 'hit')], 'meadow', r.now() + 50)
  await r.pass(3000)
  // One that would play it but cannot, just the same.
  const refuses = { clock: r.$.clock, audio: { play: () => Promise.reject(new Error('no player')) } } as unknown as EngineInterface
  say(refuses, [at(0, 'hit')], 'meadow')
  await r.pass(3000)
  expect(r.plays).toEqual([])
})

const PANE = {
  plugin: 'prompt-and-destroy',
  component: 'Pane',
  requestId: 'prompt-and-destroy',
  props: { title: 'Prompt & Destroy', isFocused: true, bodyColumns: 100, placement: 'inline', scroll: { offset: 0, bodyRows: 32 }, view: {} },
} as const
const USAGE = { input_tokens: 10, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
const HORN = JSON.stringify({ name: 'Bugle', quip: 'Toot.', powers: [{ move: 'nova', name: 'Blare' }, { move: 'rocket', name: 'Reveille' }], loud: 0.9, voice: 'honk', width: 1, height: 0.8, density: 3, shape: 'box', color: '#ffd166', matter: { hard: 0.8, iron: 0.5 } })

/** Lets `ms` really go by: the pane's own module goes by the wall's clock, and what sleeps in it wakes by the test's. */
async function pass(clock: { advance: (ms: number) => Promise<void> }, ms: number): Promise<void> {
  for (const end = Date.now() + ms; Date.now() < end; ) await clock.advance(5)
}

/** A command as the person types it. */
const TYPED = { origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } } as const

/** The engine beneath: what is stored, what is played, and a Forge that makes a bugle. */
function engine(on: On, saved: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>(Object.entries(saved))
  const plays: { seconds: number; gain?: number }[] = []
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)

    return { value: undefined }
  })
  on('command.register', () => ({ value: { command: 'prompt-and-destroy' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('model.complete', () => ({ value: { isAnswered: true, text: HORN, usage: USAGE } }))
  on('audio.play', (_, e) => {
    plays.push({ seconds: secondsOf((e.clip as { base64: string }).base64), gain: e.gain })

    return { value: undefined }
  })

  return { store, plays }
}

test('on the terminal the Forge is heard at work, and a flight as it goes', { timeoutMs: 20_000 }, async ($, on) => {
  const { plays } = engine(on)
  mock.clock(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.resize({ columns: 100, rows: 29, in: 'game' })
  await ui.advance(2000)
  expect(plays).toEqual([])
  await ui.input({ key: 'prompt', text: 'a bugle' })
  // The hammer as it begins, and the bugle's own voice once it is made.
  expect(plays.length).toBeGreaterThanOrEqual(2)
  expect(plays.at(-1)!.seconds).toBeGreaterThan(0.8)

  const before = plays.length
  await ui.pointer({ type: 'down', x: 50, y: 14, button: 'left' })
  await ui.pointer({ type: 'move', x: 34, y: 22, button: 'left' })
  await ui.pointer({ type: 'up', x: 34, y: 22, button: 'left' })
  await ui.advance(200)
  expect(plays.length).toBeGreaterThan(before)
  const flung = plays.length
  await ui.advance(4000)
  expect(plays.length).toBeGreaterThan(flung)
  await ui.unmount()
})

test('the switch by the Forge turns the sound off and on, the command does too, and either is remembered', { timeoutMs: 20_000 }, async ($, on) => {
  const { store, plays } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.resize({ columns: 100, rows: 26, in: 'game' })
  expect((await ui.find({ type: 'Button', key: 'sound' }))?.text).toContain('🔊')
  await ui.press({ key: 'sound' })
  expect((await ui.find({ type: 'Button', key: 'sound' }))?.text).toContain('🔇')
  expect(store.get('sound')).toBe(false)
  await ui.input({ key: 'prompt', text: 'a bugle' })
  expect(plays).toEqual([])
  await ui.press({ key: 'sound' })
  expect(store.get('sound')).toBe(true)
  // It answers, so there is no doubt that it is on.
  expect(plays.length).toBe(1)

  const say = async (args: string) => (await $.command.run({ command: 'prompt-and-destroy', args, ...TYPED })).text
  expect(await say('sound off')).toMatch(/off/)
  expect(store.get('sound')).toBe(false)
  expect((await ui.find({ type: 'Button', key: 'sound' }))?.text).toContain('🔇')
  expect(await say('sound')).toMatch(/are on/)
  expect(await say('Sound  ON')).toMatch(/are on/)
  expect(store.get('sound')).toBe(true)
  await ui.unmount()
})

test('turned off before, it is off in the next session', { timeoutMs: 20_000 }, async ($, on) => {
  const { plays } = engine(on, { sound: false })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.resize({ columns: 100, rows: 26, in: 'game' })
  expect((await ui.find({ type: 'Button', key: 'sound' }))?.text).toContain('🔇')
  await ui.input({ key: 'prompt', text: 'a bugle' })
  expect(plays).toEqual([])
  await ui.unmount()
})

test('what the game says it hears is played only if it is what there is to hear', { timeoutMs: 20_000 }, async ($, on) => {
  const { plays } = engine(on)
  const clock = mock.clock(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const heard = (cues: unknown, place = 'meadow') => ui.post({ type: 'sounds', place, cues } as never, { in: 'game' })
  const good = at(0, 'hit')
  for (const cues of ['hit', [['hit']], [[0, 'bang', 1, 1, 1, 1, 0, 0]], [[0, 'hit', 7, 1, 1, 1, 0, 0]], [[-5, 'hit', 1, 1, 1, 1, 0, 0]], [[0, 'hit', 1, null, 1, 1, 0, 0]], [[...good, 1]], Array.from({ length: 65 }, () => good)]) await heard(cues)
  await heard([good], 'the moon')
  expect(plays).toEqual([])
  await heard([good])
  expect(plays.length).toBe(1)

  // A flight's come with its frame: one clip at once, the rest in its time.
  const frame = { type: 'frame', seq: 90, anim: true, svg: '<svg><g/></svg>', alt: 'a flight', place: 'meadow', works: '', hand: null, results: [] }
  await ui.post({ ...frame, cues: [at(0, 'fling'), at(600, 'break')] }, { in: 'game' })
  expect(plays.length).toBe(2)
  await pass(clock, 300)
  expect(plays.length).toBe(2)
  await pass(clock, 500)
  expect(plays.length).toBe(3)
  // One from before there were any is a flight all the same.
  await ui.post({ ...frame, seq: 91 }, { in: 'game' })
  expect((await ui.findAll({ type: 'Svg' })).filter(s => s.props.alt === 'a flight').length).toBe(2)
  await ui.unmount()
})

test('a closed pane is silent, though the Forge works on', { timeoutMs: 20_000 }, async ($, on) => {
  const { plays } = engine(on)
  on('ui.close', () => ({ value: undefined }))
  on('store.delete', () => ({ value: undefined }))
  const clock = mock.clock(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const frame = { type: 'frame', seq: 90, anim: true, svg: '<svg><g/></svg>', alt: 'a flight', place: 'meadow', works: '', hand: null, results: [] }
  await ui.post({ ...frame, cues: [at(0, 'fling'), at(600, 'break')] }, { in: 'game' })
  expect(plays.length).toBe(1)
  await $.command.run({ command: 'prompt-and-destroy', args: 'reset', ...TYPED })
  await pass(clock, 800)
  expect(plays.length).toBe(1)
  await ui.unmount()
})
