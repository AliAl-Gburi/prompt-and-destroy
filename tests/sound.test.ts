// What is heard: each thing as it happens, by what it is made of, and all of
// a flight in one clip that any surface can play.
import { expect, test } from 'claude-code/testing'

import { block, bug, critter, matterOf, powerSounds, sandbox, tick, trigger, type Ability, type Game } from '../hooks/engine'
import { ABILITIES } from '../hooks/forge'
import { room } from '../hooks/levels'
import { fly, gather } from '../hooks/replay'
import { base64, clip, cuesOf, isSound, late, RATE, SOUND_NAMES, soundOf, thinned, type Clip, type SoundName, type Stuff } from '../hooks/sound'
import type { Place, Sounded } from '../types'
import { bugs, dropped, flung, powerOf, run, seeded, thing, twice } from './kit/world'

/** What has sounded so far, and of what. */
const names = (g: Game) => g.cues.map(c => c.sound)
const at = (ms: number, sound: SoundName, loud = 0.5, over: Partial<Stuff> & { x?: number } = {}): Sounded => {
  const { x = 14, size = 1, hard = 0.35, iron = 0, glass = 0 } = over

  return [ms, sound, loud, x, size, hard, iron, glass]
}

/** The samples of a clip, one channel after the other, each -1 to 1. */
function samples(c: Clip): { channels: number; of: number[][] } {
  const v = new DataView(c.wav.buffer, c.wav.byteOffset)
  const channels = v.getUint16(22, true)
  const n = (c.wav.length - 44) / 2 / channels

  return { channels, of: Array.from({ length: channels }, (_, k) => Array.from({ length: n }, (_, i) => v.getInt16(44 + (i * channels + k) * 2, true) / 32768)) }
}
const peak = (o: ArrayLike<number>) => {
  let most = 0
  for (let i = 0; i < o.length; i++) most = Math.max(most, Math.abs(o[i]!))

  return most
}
/** How loud it is from `from` to `to` seconds. */
const between = (o: ArrayLike<number>, from: number, to: number) => {
  let sum = 0
  const [a, b] = [Math.floor(from * RATE), Math.min(o.length, Math.floor(to * RATE))]
  for (let i = a; i < b; i++) sum += o[i]! * o[i]!

  return Math.sqrt(sum / Math.max(1, b - a))
}
/** How often it goes from under to over nothing in a second: the higher it sounds, the oftener. */
const turns = (o: ArrayLike<number>, from: number, to: number) => {
  let n = 0
  const [a, b] = [Math.floor(from * RATE), Math.min(o.length, Math.floor(to * RATE))]
  for (let i = a + 1; i < b; i++) if (o[i - 1]! < 0 && o[i]! >= 0) n++

  return n / (to - from)
}

const WOOD: Stuff = { size: 1, hard: 0.35, iron: 0, glass: 0 }
const STEEL: Stuff = { size: 1, hard: 0.9, iron: 1, glass: 0 }
const GLASS: Stuff = { size: 1, hard: 0.6, iron: 0, glass: 1 }

test('every sound there is can be made: whole, no louder than can be played, and ended without a click', { timeoutMs: 30_000 }, () => {
  expect(SOUND_NAMES.length).toBeGreaterThan(45)
  for (const name of SOUND_NAMES) {
    for (const s of [WOOD, STEEL, { size: 0.3, hard: 0.05, iron: 0, glass: 0 }]) {
      const o = soundOf(name, s)
      const long = o.length / RATE
      expect(o.every(Number.isFinite) ? '' : `${name}: not all of it is a number`).toBe('')
      expect(long > 0.05 && long < 2.5 ? '' : `${name}: ${long} s`).toBe('')
      expect(peak(o) > 0.05 && peak(o) <= 1.61 ? '' : `${name}: a peak of ${peak(o)}`).toBe('')
      expect(peak(o.subarray(o.length - 24)) < 0.06 ? '' : `${name} ends at ${peak(o.subarray(o.length - 24))}`).toBe('')
    }
  }
  expect(isSound('hit')).toBe(true)
  for (const no of ['', 'toString', 'constructor', 'bang', 7, null, undefined]) expect(isSound(no)).toBe(false)
})

test('a thing sounds of what it is made of: metal rings on, wood is short; small is high, big is low', () => {
  const [wood, steel, glass] = [WOOD, STEEL, GLASS].map(s => soundOf('hit', s)) as [Float32Array, Float32Array, Float32Array]
  // A third of a second on, the wood is long still and the steel is not.
  const left = (o: Float32Array) => between(o, 0.3, 0.4) / between(o, 0, 0.1)
  expect(left(wood)).toBeLessThan(0.02)
  expect(left(steel)).toBeGreaterThan(0.05)
  expect(left(glass)).toBeGreaterThan(left(wood))
  for (const s of [WOOD, STEEL, GLASS]) {
    const [small, big] = [soundOf('hit', { ...s, size: 0.4 }), soundOf('hit', { ...s, size: 2.4 })]
    expect(turns(small, 0.03, 0.12)).toBeGreaterThan(turns(big, 0.03, 0.12) * 1.3)
  }
  // Struck again it does not sound quite the same; the same blow always does.
  expect([...soundOf('hit', WOOD, 0).subarray(0, 400)]).not.toEqual([...soundOf('hit', WOOD, 1).subarray(0, 400)])
  expect(soundOf('hit', WOOD, 0)).toBe(soundOf('hit', WOOD, 3))
})

test('a thing calls out in its own voice as it is flung, a loud one again as it strikes, one without says nothing', () => {
  const wall = (g: Game) => void block(g, 'stone', 16, 0, 2, 6)
  const g = flung(wall, thing({ voice: 'honk', loud: 0.7 }))
  expect(names(g)).toEqual(['fling', 'honk'])
  g.cues = []
  run(g, g => names(g).includes('hit'))
  expect(names(g)).toContain('honk')

  const quiet = flung(wall, thing({ voice: 'squeak', loud: 0.1 }))
  expect(names(quiet)).toEqual(['fling', 'squeak'])
  quiet.cues = []
  run(quiet, g => names(g).includes('hit'))
  expect(names(quiet)).not.toContain('squeak')

  for (const voice of ['none', undefined] as const) expect(names(flung(wall, thing({ voice, loud: 1 })))).toEqual(['fling'])
})

/** Runs until `sound` is heard; answers the game's time then, and what it was heard of. */
function until(g: Game, sound: SoundName) {
  run(g, g => g.cues.some(c => c.sound === sound))
  const c = g.cues.find(c => c.sound === sound)
  if (!c) throw new Error(`no ${sound}`)

  return c
}

test('what happens is heard as it happens, and is of what it happens to', () => {
  // A crate smashed: wood, at the tick it breaks.
  const smash = dropped(g => void block(g, 'wood', 15, 0, 1, 1), thing({ density: 12, width: 1.4, height: 1.4, matter: { hard: 0.9, iron: 1 } }), 15, 7)
  const crate = smash.bodies.find(b => b.kind === 'block')!
  const broke = until(smash, 'break')
  expect(crate.dead).toBe(true)
  expect(smash.time - broke.at).toBeLessThan(0.041)
  expect(broke).toMatchObject({ glass: 0, iron: 0 })
  expect(Math.abs(broke.x - 15)).toBeLessThan(1)

  // A pane: glass.
  const pane = dropped(g => void block(g, 'glass', 15, 0, 1, 1), thing({ density: 6, matter: { hard: 0.8 } }), 15, 6)
  expect(until(pane, 'break').glass).toBe(1)

  // A bug: it pops.
  const squash = dropped(g => void bug(g, 15, 0), thing({ density: 8, matter: { hard: 0.8 } }), 15, 6)
  until(squash, 'pop')
  expect(bugs(squash)).toEqual([])

  // A bomb: the bigger, the louder.
  const boom = (explodes: number) => {
    const g = flung(() => {}, thing({ ability: 'explode', matter: { explodes } }))
    tick(g)
    g.cues = []
    trigger(g)

    return until(g, 'boom')
  }
  expect(boom(1).loud).toBeGreaterThan(boom(0.2).loud)

  // Won, and lost.
  const won = dropped(g => void bug(g, 15, 0), thing({ density: 8, matter: { hard: 0.8 } }), 15, 6)
  until(won, 'win')
  const lost = flung(g => void bug(g, 24, 0), thing(), { x: 0.5, y: 0.2 })
  lost.shots = 0
  until(lost, 'lose')
})

test('a move is heard as it is made, every one of them', { timeoutMs: 20_000 }, () => {
  for (const move of ABILITIES) {
    seeded(() => {
      const g = flung(g => {
        block(g, 'wood', 17, 0, 1, 3)
        bug(g, 19, 0)
      }, thing({ ability: move as Ability, power: powerOf({ strength: 0.6, reach: 3, count: 4, gives: matterOf({ heat: 0.8 }) }) }))
      run(g, g => g.time > 0.5 && g.phase === 'flying', 12)
      gather(g)
      trigger(g)
      for (let i = 0; i < 6; i++) tick(g)
      expect(g.cues.some(c => c.sound !== 'hit' && c.loud >= 0.2) ? '' : `${move} is silent`).toBe('')
    })
  }
})

test('what a thing will be heard to do is known before it is flung', () => {
  for (const move of ABILITIES) {
    const item = thing({ ability: move as Ability, power: powerOf({ gives: matterOf({ heat: 0.8 }) }) })
    const [sound] = powerSounds(item)
    expect(isSound(sound) ? '' : `${move}: ${sound}`).toBe('')
  }
  const both = twice('nova', 'dive', { gives: matterOf({ electric: 1 }) }, { then: 'explode' })
  expect(powerSounds(both)).toEqual(['zap', 'whoosh', 'boom'])
  expect(powerSounds(thing())).toEqual([])
})

test('a wary bug chirps as it leaps clear; a world at rest is silent', () => {
  const still = sandbox(g => {
    bug(g, 12, 0)
    room(g, 16, 0, 2.6, 1.6, 'wood')
  })
  expect(names(still)).toEqual([])
  for (let i = 0; i < 50; i++) tick(still)
  expect(names(still)).toEqual([])

  const g = flung(g => void critter(g, 'springer', 18, 0), thing({ density: 4 }), { x: 2.2, y: 0.7 })
  until(g, 'chirp')
  expect(bugs(g)[0]!.vy).toBeGreaterThan(1)
})

test('a flight brings what is heard over it: by its picture\'s time, in order, never much at once', () => {
  seeded(() => {
    const g = flung(
      g => {
        for (let i = 0; i < 6; i++) block(g, i % 2 ? 'glass' : 'wood', 15 + i, 0, 0.8, 2)
        bug(g, 21, 0)
      },
      thing({ density: 6, width: 1.2, height: 1.2, voice: 'ring', loud: 0.6, matter: { hard: 0.8, iron: 1 } }),
      { x: 2.2, y: 0.5 },
    )
    const { rec } = fly(g)
    // Nothing is left over to be heard again.
    expect(g.cues).toEqual([])
    const cues = cuesOf(rec)
    expect(cues.slice(0, 2).map(c => [c[0], c[1]])).toEqual([[0, 'fling'], [0, 'ring']])
    expect(cues.map(c => c[0])).toEqual([...cues.map(c => c[0])].sort((a, b) => a - b))
    expect(cues.at(-1)![0]).toBeLessThanOrEqual(rec.ticks * 40)
    expect(cues.length).toBeGreaterThan(6)
    expect(cues.length).toBeLessThanOrEqual(56)
    // Picked up a little way in, all of it comes that much sooner.
    expect(cuesOf(rec, 30).at(-1)![0]).toBe(cues.at(-1)![0] - 30)
    expect(JSON.stringify(cues).length).toBeLessThan(3500)
  })
})

test('of what comes together, one is heard, as loud as the loudest; of what is too much, the loudest', () => {
  const steel = { hard: 0.9, iron: 1 }
  const some = thinned([at(0, 'hit', 0.3), at(20, 'hit', 0.8), at(40, 'hit', 0.5, steel), at(200, 'hit', 0.4), at(210, 'pop')])
  expect(some.map(c => [c[0], c[1], c[2]])).toEqual([[0, 'hit', 0.8], [40, 'hit', 0.5], [200, 'hit', 0.4], [210, 'pop', 0.5]])
  // A voice has its say before it speaks again.
  expect(thinned([at(0, 'roar'), at(500, 'roar'), at(1200, 'roar')]).map(c => c[0])).toEqual([0, 1200])
  const many = Array.from({ length: 150 }, (_, i) => at(i * 100, 'hit', i % 3 === 0 ? 0.9 : 0.2))
  const kept = thinned(many)
  expect(kept.length).toBe(56)
  expect(kept.filter(c => c[2] === 0.9).length).toBe(50)
  expect(thinned([at(0, 'bang' as SoundName)])).toEqual([])
})

test('a clip is a WAV that any surface plays: whole, of a size to hand over, no peak over 0.9', { timeoutMs: 20_000 }, () => {
  const whole = Array.from({ length: 56 }, (_, i) => at(i * 268, (['hit', 'break', 'pop', 'boom'] as const)[i % 4]!, 1, { x: 8 + (i % 9) * 2, size: 0.5 + (i % 4) * 0.5, hard: [0.35, 0.9, 0.2][i % 3]!, iron: i % 3 === 1 ? 1 : 0 }))
  for (const [cues, place, wide] of [
    [[at(0, 'hit')], 'meadow', true],
    [[at(0, 'fling'), at(0, 'roar', 1), at(600, 'boom', 1, { size: 4 })], 'hollow', true],
    [whole, 'peaks', false],
  ] as [Sounded[], Place, boolean][]) {
    const c = clip(cues, 0, place)!
    const text = (from: number, n: number) => String.fromCharCode(...c.wav.subarray(from, from + n))
    const v = new DataView(c.wav.buffer)
    expect([text(0, 4), text(8, 8), text(36, 4)]).toEqual(['RIFF', 'WAVEfmt ', 'data'])
    expect([v.getUint32(4, true), v.getUint32(40, true)]).toEqual([c.wav.length - 8, c.wav.length - 44])
    expect([v.getUint16(20, true), v.getUint16(22, true), v.getUint32(24, true), v.getUint16(34, true)]).toEqual([1, wide ? 2 : 1, RATE, 16])
    expect(c.wav.length).toBeLessThanOrEqual(1024 * 1024)
    expect((c.wav.length - 44) / (wide ? 4 : 2) / RATE).toBe(c.seconds)
    const { of } = samples(c)
    for (const side of of) {
      expect(peak(side)).toBeLessThanOrEqual(0.9)
      expect(peak(side)).toBeGreaterThan(0.02)
      expect(peak(side.slice(-20))).toBeLessThan(0.02)
    }
  }
  expect(clip([], 0, 'meadow')).toBe(null)
  expect(clip([at(0, 'bang' as SoundName)], 0, 'meadow')).toBe(null)
})

test('each is heard when it comes, on the side it comes from; what had begun before is heard from where it would be', () => {
  const two = samples(clip([at(100, 'hit', 1, { x: 2 }), at(900, 'hit', 1, { x: 27 })], 0, 'meadow')!)
  const [left, right] = two.of as [number[], number[]]
  expect(peak(left.slice(0, 0.09 * RATE))).toBe(0)
  expect(between(left, 0.1, 0.2)).toBeGreaterThan(2 * between(right, 0.1, 0.2))
  expect(between(left, 0.4, 0.88)).toBeLessThan(0.0005)
  expect(between(right, 0.9, 1)).toBeGreaterThan(2 * between(left, 0.9, 1))

  const all = samples(clip([at(0, 'ding', 1)], 0, 'meadow')!).of[0]!
  const rest = samples(clip([at(0, 'ding', 1)], 200, 'meadow')!).of[0]!
  expect(rest.slice(0, 500)).toEqual(all.slice(0.2 * RATE, 0.2 * RATE + 500))
  // Over and done with, it is nothing.
  expect(clip([at(0, 'ding', 1)], 5000, 'meadow')).toBe(null)

  // Between walls it comes back.
  const dry = samples(clip([at(0, 'hit', 1)], 0, 'meadow')!).of[0]!
  const hall = samples(clip([at(0, 'hit', 1)], 0, 'hollow')!).of[0]!
  expect(hall.length).toBeGreaterThan(dry.length)
  expect(between(hall, 0.3, 0.5)).toBeGreaterThan(5 * between(dry, 0.3, 0.5) + 0.001)
})

test('a clip that comes late begins where it should be by then', { timeoutMs: 30_000 }, () => {
  const c = clip([at(0, 'hit'), at(500, 'win')], 0, 'meadow')!
  expect(late(c, 0)).toBe(c)
  expect(late(c, -40)).toBe(c)
  const cut = late(c, 250)!
  expect(cut.wav.length).toBe(c.wav.length - 0.25 * RATE * 4)
  expect(samples(cut).of[1]!.slice(0, 300)).toEqual(samples(c).of[1]!.slice(0.25 * RATE, 0.25 * RATE + 300))
  expect(new DataView(cut.wav.buffer).getUint32(40, true)).toBe(cut.wav.length - 44)
  expect(late(c, 60_000)).toBe(null)
  expect(atob(base64(cut.wav)).length).toBe(cut.wav.length)
  expect(atob(base64(cut.wav)).slice(0, 4)).toBe('RIFF')
})
