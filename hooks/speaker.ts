// Has what sound.ts makes played. Claude Code takes a moment to begin a clip
// and plays no more than four at once for one plugin, so what goes with a
// picture comes as two: its beginning at once, and the rest, mixed while that
// is heard, asked for so much sooner that each sound comes as it is seen.

import type { EngineInterface } from 'claude-code'

import type { Place, Sounded } from '../types'
import { base64, clip, heardAs, late, type Clip } from './sound'

/** The wall's clock, which sounds and pictures both go by. A test winds it itself. */
export const watch = { now: () => Date.now() }

/** From asking for a clip to hearing it, in ms, as measured on a Mac. */
export const HEARD_MS = 110
/** How many clips Claude Code plays at once. */
const SLOTS = 4
/** How loud it all is, beside whatever else a computer plays. */
const GAIN = 0.65
/** How much of a flight is mixed at once; and how soon the rest is begun on, the pane being drawn in between. */
const HEAD_MS = 400
const REST_MS = 80
/** How long making sounds may go on before others have a turn. */
const TURN_MS = 20
/** No sound lasts longer than this. */
const LASTS_MS = 2500

/** A clip being played, how much it matters, and until when it is heard, by the wall's clock. */
type Going = { stop: AbortController; rank: number; until: number }
/** What is heard over a picture that began to show at `shows`, by the wall's clock, and the clips that carry it. */
type Score = { cues: Sounded[]; place: Place; shows: number; clips: Going[] }

const PICTURE = 2
const PASSING = 1

let isOn = true
let going: Going[] = []
let score: Score | null = null
/** The plays Claude Code has not let go of yet, ended ones too: each settles once it has. */
const busy = new Set<Promise<void>>()

function end(p: Going): void {
  p.stop.abort()
  going = going.filter(o => o !== p)
}

/** Ends all there is to hear. */
export function hush(): void {
  for (const p of [...going]) end(p)
  score = null
}

/** Sound on, or off, from now. */
export function listen(on: boolean): void {
  isOn = on
  if (!on) hush()
}

const moved = (c: Sounded, at: number): Sounded => [at, c[1], c[2], c[3], c[4], c[5], c[6], c[7]]

/** Has a clip played; where there are too many, what matters least makes way, the nearest to its end first. */
function play($: EngineInterface, c: Clip | null, rank: number): Going | null {
  if (!isOn || !c) return null
  if (going.length >= SLOTS) {
    const least = going.reduce((p, q) => (q.rank < p.rank || (q.rank === p.rank && q.until < p.until) ? q : p))
    if (least.rank > rank) return null
    end(least)
  }
  // Its player lingers a while after the last of it, and would keep the next from its turn: so it is ended then.
  const lasts = HEARD_MS + c.seconds * 1000 + 60
  const p: Going = { stop: new AbortController(), rank, until: watch.now() + lasts }
  going.push(p)
  const over = () => end(p)
  ask($, c, p.stop.signal).then(over, over)
  $.clock.after(lasts, over)

  return p
}

/** Asks for a clip to be played as soon as there is room for it: at once, but for the moment it takes one just ended to go. */
async function ask($: EngineInterface, c: Clip, signal: AbortSignal): Promise<void> {
  while (busy.size >= SLOTS) await Promise.race(busy)
  if (signal.aborted) return
  // (A Claude Code from before there was sound throws here, and one with nothing to play it on refuses: the game is as it was.)
  const gone: Promise<void> = $.audio.play({ base64: base64(c.wav), mime: 'audio/wav' }, { gain: GAIN, signal }).then(unheard, unheard)
  busy.add(gone)
  await gone
  busy.delete(gone)
}

/** Something heard in passing, at once: it gives way to what goes with a picture. */
export function say($: EngineInterface, cues: readonly Sounded[], place: Place): void {
  if (isOn && cues.length > 0) play($, clip(cues, 0, place), PASSING)
}

/**
 * What is heard over a picture that begins to show at `shows`, by the wall's
 * clock. It takes over from the one before: what had begun to sound in that
 * is heard out, and what had not yet never happened.
 */
export function accompany($: EngineInterface, cues: readonly Sounded[], place: Place, shows: number): void {
  const old = score
  const begun = old ? old.cues.map(c => moved(c, c[0] + old.shows - shows)).filter(c => c[0] < 0 && c[0] > -LASTS_MS) : []
  const mine: Score = { cues: [...begun, ...cues], place, shows, clips: [] }
  score = mine
  if (!isOn) return
  const soon = mine.cues.filter(c => c[0] < HEAD_MS)
  // (Made first, which may take a moment.)
  soon.forEach(heardAs)
  // What is asked for now is heard from this moment of the picture on; what was due before it comes with it.
  const from = watch.now() + HEARD_MS - shows
  const head = soon.map(c => (c[0] >= 0 && c[0] < from ? moved(c, from) : c))
  const first = play($, clip(head, from, place), PICTURE)
  if (first) mine.clips.push(first)
  // The one before is heard until this is.
  if (old) {
    $.clock.after(HEARD_MS, () => {
      for (const p of old.clips) end(p)
    })
  }
  $.clock.after(REST_MS, () => void rest($, mine).catch(unheard))
}

/** What goes wrong with a sound (this module unloaded in the middle of it, say) is only a sound not heard. */
const unheard = () => {}

/** The picture began to show at this moment after all: what of it is still to be asked for goes by that. */
export function shown(at: number): void {
  if (score) score.shows = at
}

/** The rest of what is heard over a picture, asked for in time for its first sound. */
async function rest($: EngineInterface, mine: Score): Promise<void> {
  const isWanted = () => score === mine && isOn
  const cues = mine.cues.filter(c => c[0] >= HEAD_MS)
  const from = cues[0]?.[0]
  if (from === undefined || !(await prepare($, cues, isWanted))) return
  const all = clip(cues, from, mine.place)
  // (Asked again each time: when the picture shows may be known better by then.)
  const due = () => mine.shows + from - HEARD_MS - watch.now()
  while (due() > 0) await $.clock.sleep(due())
  if (!isWanted() || !all) return
  const p = play($, late(all, -due()), PICTURE)
  if (p) mine.clips.push(p)
}

/** Makes sounds there will be a use for, while there is time. */
export function rehearse($: EngineInterface, cues: readonly Sounded[]): void {
  prepare($, cues, () => isOn).catch(unheard)
}

/** Makes sounds ahead of when they are wanted, giving others a turn now and then; answers whether they still are. */
async function prepare($: EngineInterface, cues: readonly Sounded[], isWanted: () => boolean): Promise<boolean> {
  let began = watch.now()
  for (const c of cues) {
    if (!isWanted()) return false
    heardAs(c)
    if (watch.now() - began < TURN_MS) continue
    await $.clock.sleep(1)
    began = watch.now()
  }

  return isWanted()
}
