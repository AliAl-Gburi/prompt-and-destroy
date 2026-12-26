import { atom, read, update } from 'claude-code'
import type { EngineInterface, ModelCompleteOptions, ModelCompleteRequest, Register } from 'claude-code'

import type { Forge, GameMessage, GameProps, GameResult, Hand, Item, Place, Progress, Sounded } from '../types'
import { cardAlt, cardMarkup, cardSpot, deeds, easelMarkup, factsOf, leavesIn, turnsOf, type Spot } from './card'
import { fallbackItem, FORGE_MAX_TOKENS, FORGE_MODEL, FORGE_SYSTEM, forgeRequest, parseItem, partialArt, powersShown, sketchOf, wordsOf, workDone, type Sketch } from './forge'
import { timed } from './ink'
import { levelOf, PLACES } from './levels'
import { PLACE_WORDS } from './places'
import { isSound, type SoundName, type Stuff } from './sound'
import { accompany, hush, listen, rehearse, say, shown } from './speaker'
import { isTakes, remember, rollFor, type Take } from './takes'
import { backdrop, CELL_H, CELL_W, dress, EMBLEM_BOX, forgeEmblem, pictureSize, received } from './vector'
import { powerSounds, stuffIn } from './engine'

const PANE = 'prompt-and-destroy'
const TITLE = 'Prompt & Destroy'
/** Rows the desktop's Forge panel may take above the game. */
const CONTROL_ROWS = 4
/**
 * The Forge panel's colors: the game's night sky, its orange, a dim blue for
 * what is said in passing, and for the slot the field sits in, the app's own
 * surface (a theme key, so light or dark it is what the field and its button
 * are drawn to stand on: on the night sky they all but vanish).
 */
const PANEL = { sky: '#0b1026', edge: '#ff8a3d', title: '#ff8a3d', dim: '#7f8bb3', slot: 'clawd_background' }
const GOLD = '#ffd166'
/** The emblem's width in pixels; its height follows its box. */
const EMBLEM_W = 50

// Change a tag when its value's fields change: an older stored value then
// reads as the initial one instead of a shape the code no longer knows.
const forgeAtom = atom({ plugin: 'prompt-and-destroy', key: 'forge' } as const, { status: 'idle' } as Forge, {
  shape: 'forge-4',
})
const progressAtom = atom(
  { plugin: 'prompt-and-destroy', key: 'progress' } as const,
  { level: 1, best: 0 } as Progress,
  { shape: 'progress-1' },
)
const soundAtom = atom({ plugin: 'prompt-and-destroy', key: 'sound' } as const, true as boolean, { shape: 'sound-1' })

// The forging in flight, so a newer prompt cancels it. A reload forgets it,
// and the newer prompt's id then wins anyway.
let inflight: AbortController | undefined
let counter = 0
/** How long the Forge may take over one object, and how often what it has so far is shown. */
const FORGE_MS = 120_000
const EASEL_MS = 400

// The object on the anvil, as far as it has come: its name and powers within
// seconds, then its drawing, shape by shape, and when each shape went up. It
// changes many times over one forging, so like the pictures below it lives
// here and redraws by invalidating.
type Easel = { id: string; prompt: string; sketch: Sketch | null; art: string; began: number; births: number[]; done: number }
let easel: Easel | undefined

// What the desktop shows, as the game's Client posted it: the latest still
// frame, and over it the flights, newest on top. They change many times a
// second, so they live here and redraw by invalidating, not in $.state.
//
// A picture shows nothing while its source loads, and a flight takes long
// enough to load to see. So a flight goes over the still frame before it, and
// a later flight over the earlier, each covering what is under it once it has
// loaded; a landed flight stays over the still frame that follows it a moment
// longer, for that frame to load beneath it.
type Shown = { seq: number; svg: string; alt: string }
// The large card: of the thing on the anvil, drawn on it as it comes, and of
// the thing once made, until the sling is drawn back with it. And the small
// one, of what is in the sling or the air, beside the game while it is played.
// Each a frame of its own too, a new picture of it over the last.
let sheet: { id: string; pictures: Shown[] } | undefined
let chits: (Shown & { key: string })[] = []
let cards = 0
/** What the Client last said is in the player's hands. */
let hand: Hand | null = null
/** What has been made, the latest last: one thing is still in the sling, or the air, while the next is forged. */
const made = new Map<string, Item>()
let still: (Shown & { place: Place; works: string }) | undefined
let flights: Shown[] = []
/** The last flight drawn. */
let begun = 0
let landing: { cancel: () => void } | undefined
const LANDING_MS = 400
// Under them all the place itself and what stands and acts in it, drawn
// again only when some of that has changed: the same source from redraw to
// redraw, so the surface leaves it as it is. The one before stays under it
// until it has loaded.
type Ground = { key: string; seq: number; svg: string; alt: string }
let grounds: Ground[] = []
/** How long a picture in a frame of its own takes to show, near enough: what runs by the clock is drawn as it will be by then. */
const SHOWS_MS = 50

/** Takes down what was shown of a game that is over: the pane was closed, and what opens next is another. */
function strike(): void {
  landing?.cancel()
  landing = undefined
  still = undefined
  hand = null
  chits = []
  flights = []
  grounds = []
}

/** Lays the ground for the pane as it is now, unless it lies there already. */
function lay(cols: number, rows: number, place: Place, works: string): void {
  const { W, H, view } = pictureSize(cols, rows)
  const key = `${W}x${H} ${place} ${works}`
  const last = grounds.at(-1)
  if (last?.key === key) return
  grounds = [...grounds.slice(-1), { key, seq: (last?.seq ?? 0) + 1, svg: backdrop(view, place, works, Date.now() + SHOWS_MS), alt: `${PLACE_WORDS[place]}, a slingshot on the left.` }]
}
/** A new picture of the large card, over the one before. */
function hold(id: string, svg: string, alt: string): void {
  sheet = { id, pictures: [...(sheet?.pictures.slice(-1) ?? []), { seq: ++cards, svg, alt }] }
}

/** Draws on the easel what has come of a thing so far; what is new to it is heard. */
function draw($: EngineInterface, mine: Easel, text: string): void {
  const now = Date.now() + SHOWS_MS
  const named = !!mine.sketch
  mine.sketch = sketchOf(text, mine.prompt, mine.id)
  if (mine.sketch?.item) mine.art = partialArt(text, mine.sketch.item)
  // Shapes that came together go up one after another, the last by when the next picture is due.
  const fresh = leavesIn(mine.art) - mine.births.length
  for (let k = 0; k < fresh; k++) mine.births.push(now + (k * EASEL_MS) / fresh)
  const from = mine.done
  mine.done = workDone(text)
  hold(
    mine.id,
    easelMarkup({ prompt: mine.prompt, sketch: mine.sketch, art: mine.art, ages: mine.births.map(b => (now - b) / 1000), done: mine.done, from, e: (now - mine.began) / 1000 }),
    `The Forge at work on ${mine.sketch?.name || mine.prompt}.`,
  )
  // Its name is struck, and its shapes are plucked one by one, higher the nearer it is to done.
  if (mine.sketch && !named) murmur($, [heard(0, 'named')])
  else if (fresh > 0) murmur($, PLUCKS.slice(0, fresh).map((up, k) => heard((k * EASEL_MS) / 3, 'pluck', 0.6 + 0.2 * (k % 2), Math.round(mine.done * 12) + up)))
}

/** Where what is heard is heard: the place last played in. */
let around: Place = 'meadow'
/** Whether the pane is up: once it is closed, the Forge works on in silence. */
let isUp = false
/** How far up the scale the shapes that come together are plucked. */
const PLUCKS = [0, 2, 1]

/** A sound of the Forge's own, at its place by the sling: of a thing so big, or of such stuff. */
const heard = (at: number, sound: SoundName, loud = 1, of: number | Stuff = 1): Sounded => {
  const { size, hard, iron, glass } = typeof of === 'number' ? { size: of, hard: 0.5, iron: 0, glass: 0 } : of

  return [Math.round(at), sound, loud, 6, size, hard, iron, glass]
}

function murmur($: EngineInterface, cues: Sounded[]): void {
  if (isUp) say($, cues, around)
}

/** What nearly every flight sounds of; or, with a thing, what one of that will. */
function likely(item?: Item): Sounded[] {
  const cues: Sounded[] = []
  const blow = (sound: SoundName, of: Stuff) => {
    // (Each has a few ways to sound, by where it is heard from.)
    for (let k = 0; k < 3; k++) cues.push([0, sound, 1, k / 7 + 0.01, of.size, of.hard, of.iron, of.glass])
  }
  if (item) {
    const of = stuffIn(item)
    for (const sound of [item.voice ?? 'none', ...powerSounds(item)]) if (sound !== 'none') cues.push(heard(0, sound, 1, of))
    blow('hit', { ...of, hard: of.hard * 0.7 })
  } else {
    cues.push(heard(0, 'fling'), heard(0, 'creak'), heard(0, 'boing'), heard(0, 'win'))
    blow('hit', { size: 0.9, hard: 0.35, iron: 0, glass: 0 })
    blow('hit', { size: 0.8, hard: 0.15, iron: 0, glass: 0 })
    blow('break', { size: 0.9, hard: 0.35, iron: 0, glass: 0 })
    blow('pop', { size: 0.8, hard: 0.15, iron: 0, glass: 0 })
  }

  return cues
}

/** Turns the sound on or off, now and from now on. */
async function setSound($: EngineInterface, isOn: boolean): Promise<void> {
  listen(isOn)
  if (isOn) murmur($, [heard(0, 'named')])
  await update($, soundAtom, () => isOn)
  await $.store.set('sound', isOn)
}

/** What the player has in hand, if it is known here. */
function inHand(f: Forge): Item | undefined {
  if (!hand) return undefined

  return made.get(hand.id) ?? (f.status === 'ready' && f.item.id === hand.id ? f.item : undefined)
}

// Results already counted: each rides on several frames.
const counted = new Set<string>()
// New on every load of this module: a changed prop makes a running Client post a fresh frame.
const EPOCH = Date.now()
// The desktop Client's props as last drawn. Which frame shows (`ack`) goes
// back with each post instead of in the drawing, so the drawing hands the
// Client the same props frame after frame: the desktop holds back a drawing
// that changes a Client's props while the pointer works over it.
let clientProps: GameProps | undefined

function isProgress(v: unknown): v is Progress {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>

  return Number.isInteger(o.level) && (o.level as number) >= 1 && typeof o.best === 'number' && Number.isFinite(o.best)
}

function isResult(v: unknown): v is GameResult {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>

  return (
    typeof o.id === 'string' &&
    Number.isInteger(o.level) &&
    (o.level as number) >= 1 &&
    typeof o.score === 'number' &&
    Number.isFinite(o.score) &&
    typeof o.won === 'boolean'
  )
}

function isHand(v: unknown): v is Hand {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>

  return (
    typeof o.id === 'string' &&
    typeof o.pulled === 'boolean' &&
    Array.isArray(o.next) &&
    o.next.length > 0 &&
    o.next.every(s => Array.isArray(s) && Number.isFinite(s[0]) && (s[1] === 0 || s[1] === 1 || s[1] === 2))
  )
}

/** The most sounds one message brings. */
const MOST_CUES = 64
const within = (v: unknown, least: number, most: number) => typeof v === 'number' && v >= least && v <= most

function isCues(v: unknown): v is Sounded[] {
  return (
    Array.isArray(v) &&
    v.length <= MOST_CUES &&
    v.every(
      c =>
        Array.isArray(c) &&
        c.length === 8 &&
        within(c[0], 0, 60_000) &&
        isSound(c[1]) &&
        within(c[2], 0, 1) &&
        within(c[3], -1000, 1000) &&
        within(c[4], 0, 100) &&
        c.slice(5).every(share => within(share, 0, 1)),
    )
  )
}

function isGameMessage(v: unknown): v is GameMessage {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>
  const isTold = (results: unknown) => Array.isArray(results) && results.every(isResult)
  if (o.type === 'sounds') return PLACES.includes(o.place as Place) && isCues(o.cues) && (o.results === undefined || isTold(o.results))

  return (
    o.type === 'frame' &&
    (o.cues === undefined || isCues(o.cues)) &&
    Number.isInteger(o.seq) &&
    typeof o.anim === 'boolean' &&
    typeof o.svg === 'string' &&
    o.svg.startsWith('<svg') &&
    typeof o.alt === 'string' &&
    PLACES.includes(o.place as Place) &&
    typeof o.works === 'string' &&
    (o.hand === undefined || o.hand === null || isHand(o.hand)) &&
    isTold(o.results)
  )
}

/** Opens the game's pane; answers why not when the surface could not show it. */
async function openPane($: EngineInterface): Promise<string | null> {
  await catchUp($)
  const opened = await $.ui.open({ id: PANE, title: TITLE, focus: true, columns: 120, rows: 36 })

  return opened.isPlaced ? null : opened.reason
}

/** The takes there have been, as remembered across sessions. */
async function takesSoFar($: EngineInterface): Promise<Take[]> {
  const saved = await $.store.get('takes')

  return isTakes(saved) ? saved : []
}

/** The reply as it is written; null on a Claude Code from before there was such a call, which only hands it over whole. */
function piecesOf($: EngineInterface, ask: ModelCompleteRequest, heed: ModelCompleteOptions) {
  try {
    return $.model.stream(ask, heed)
  } catch {
    return null
  }
}

/** Asks the model to make an object of what was typed, showing it as it comes. */
async function forge($: EngineInterface, typed: string): Promise<void> {
  const prompt = wordsOf(typed)
  // (The same words again while they are at work, as Enter held down says them, are no other wish.)
  if (!prompt || easel?.prompt === prompt) return
  inflight?.abort()
  const stop = new AbortController()
  inflight = stop
  const id = `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`
  const mine: Easel = (easel = { id, prompt, sketch: null, art: '', began: Date.now(), births: [], done: 0 })
  draw($, mine, '')
  murmur($, [heard(0, 'strike', 1, { size: 0.6, hard: 0.9, iron: 1, glass: 0 })])
  rehearse($, likely())
  await update($, forgeAtom, (): Forge => ({ status: 'forging', id, prompt }))
  try {
    await work($, mine, stop)
  } finally {
    // Whatever came of it, the anvil is free.
    if (easel === mine) easel = undefined
  }
}

/** Has an object made on the easel, unless it is stopped; puts it in the Forge. */
async function work($: EngineInterface, mine: Easel, stop: AbortController): Promise<void> {
  const { id, prompt } = mine
  let text = ''
  let trouble: string | null = null
  try {
    const takes = await takesSoFar($)
    const ask = {
      model: FORGE_MODEL,
      system: [{ text: FORGE_SYSTEM, cache: true }],
      prompt: forgeRequest(prompt, takes, rollFor(prompt, takes)),
      maxTokens: FORGE_MAX_TOKENS,
      effort: 'low',
      timeoutMs: FORGE_MS,
    } as const
    const heed = { signal: stop.signal }
    const reply = piecesOf($, ask, heed)
    let drawn = 0
    for await (const piece of reply ?? []) {
      if (stop.signal.aborted) return
      text += piece.text
      const now = Date.now()
      if (now - drawn < EASEL_MS) continue
      drawn = now
      draw($, mine, text)
      $.ui.invalidate('ui.render')
    }
    const r = await (reply ? reply.result : $.model.complete(ask, heed))
    if (r.isAnswered) text = r.text
    else trouble = r.reason === 'aborted' ? 'The Forge took too long' : `The Forge is offline (${r.reason})`
  } catch (err) {
    trouble = `The Forge is offline (${wordsOf(err instanceof Error ? err.message : '') || 'no model'})`
  }
  // A newer prompt took the anvil.
  if (stop.signal.aborted) return
  // Whatever came is used as far as it goes: an object whose drawing broke off flies half drawn.
  const own = parseItem(text, prompt, id)
  const item = own ?? fallbackItem(prompt, id)
  const note = own ? (trouble ? `${trouble}, so it flies as far as it was drawn.` : null) : `${trouble ?? 'The Forge mumbled'}, so it improvised.`
  made.set(id, item)
  for (const old of [...made.keys()].slice(0, -4)) made.delete(old)
  hold(id, cardMarkup(item, { next: 1, size: 'large' }), cardAlt(item))
  // Done, it has its say.
  murmur($, [heard(0, 'ready'), ...(item.voice && item.voice !== 'none' ? [heard(420, item.voice, 0.5 + 0.4 * (item.loud ?? 0), stuffIn(item))] : [])])
  rehearse($, likely(item))
  await update($, forgeAtom, (f): Forge => (f.status === 'forging' && f.id === id ? { status: 'ready', item, note } : f))
  if (easel === mine) easel = undefined
  // Its picture goes once the card over it has loaded.
  $.clock.after(LANDING_MS, () => {
    if (sheet?.id !== id || sheet.pictures.length < 2) return
    sheet.pictures = sheet.pictures.slice(-1)
    $.ui.invalidate('ui.render')
  })
  // Only what the Forge thought of itself is worth avoiding next time.
  if (own) await $.store.set('takes', remember(await takesSoFar($), own))
}

/** What is known of the object on the anvil: its name, then its powers. */
function easelWords(f: Forge): { name: string; powers: string[] } | null {
  const s = f.status === 'forging' && easel?.id === f.id ? easel.sketch : null

  return s ? { name: s.name, powers: s.powers.map(p => p.name) } : null
}

/** The Forge's state on the terminal, in two lines: what is made or being made and what a click does, then the rest of what its card would tell. */
function forgeLines(f: Forge): { text: string; color: string }[] {
  if (f.status === 'forging') {
    const so = easelWords(f)

    return [{ text: so ? `⚒ Forging ${[so.name, ...so.powers.map(p => `✦ ${p}`)].join(' ')}...` : `⚒ Forging "${f.prompt}"...`, color: PANEL.title }]
  }
  if (f.status !== 'ready') return [{ text: '⚒ The Forge is idle. Name an object and press Enter.', color: PANEL.dim }]
  const i = f.item
  const turns = turnsOf(i).map(t => `${t.when}: ${t.name}`)

  return [
    { text: `⚒ Last forged: ${i.name}${f.note ? ` (${f.note})` : ''}  ${deeds(i).map((d, k) => `${'①②'[k]} ${d.name}: ${d.does}`).join('  ')}`, color: GOLD },
    { text: `  ${[`${i.width.toFixed(1)}×${i.height.toFixed(1)} m`, ...factsOf(i).map(x => x.word), ...turns].join(' · ')}`, color: PANEL.dim },
  ]
}

/** The Forge's state on the desktop, a word or two at a time, each in its own color. */
function forgeParts(f: Forge): { text: string; color: string; weight?: 'semibold' }[] {
  if (f.status === 'forging') {
    const so = easelWords(f)
    if (!so) return [{ text: `Forging "${f.prompt}"...`, color: PANEL.title, weight: 'semibold' }]

    return [
      { text: 'Forging', color: PANEL.title, weight: 'semibold' },
      { text: so.name, color: '#ffffff', weight: 'semibold' },
      ...so.powers.map(p => ({ text: `✦ ${p}`, color: GOLD })),
    ]
  }
  if (f.status !== 'ready') return [{ text: 'Name anything and press Enter: it drops into the sling.', color: PANEL.dim }]
  const i = f.item
  const parts: { text: string; color: string; weight?: 'semibold' }[] = [
    { text: 'Last forged', color: PANEL.dim },
    { text: i.name, color: '#ffffff', weight: 'semibold' },
    { text: `${i.width.toFixed(1)}×${i.height.toFixed(1)} m`, color: PANEL.dim },
  ]
  for (const p of powersShown(i)) parts.push({ text: `✦ ${p.name}`, color: GOLD })
  for (const x of factsOf(i)) parts.push({ text: x.word, color: x.color })
  if (f.note) parts.push({ text: f.note, color: PANEL.dim })

  return parts
}

/** How far the player has come, as the store has it: every session of theirs keeps it there, so it may have moved on since this one last looked. */
async function catchUp($: EngineInterface): Promise<Progress> {
  const saved = await $.store.get('progress')

  return update($, progressAtom, () => (isProgress(saved) ? saved : { level: 1, best: 0 }))
}

/** Counts finished levels, each once though it is told of several times over: the saved level moves on, the best score stays. */
async function record($: EngineInterface, results: GameResult[]): Promise<void> {
  for (const r of results) {
    if (counted.has(r.id)) continue
    counted.add(r.id)
    if (counted.size > 200) counted.delete(counted.values().next().value as string)
    await catchUp($)
    const progress = await update($, progressAtom, p => ({ level: r.won ? Math.max(p.level, r.level + 1) : p.level, best: Math.max(p.best, r.score) }))
    await $.store.set('progress', progress)
    if (r.won) $.ui.toast(`Prompt & Destroy: level ${r.level} cleared, ${r.score} points`)
  }
}

export const register: Register = on => {

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'prompt-and-destroy',
      description: 'Play Prompt & Destroy: fling objects you prompt into existence at towers of bugs',
      argumentHint: '[reset | sound on | sound off]',
    })
    await catchUp($)
    // A forging a reload cut off comes to nothing: the anvil is free.
    await update($, forgeAtom, (f): Forge => (f.status === 'forging' && f.id !== easel?.id ? { status: 'idle' } : f))
    const isLoud = (await $.store.get('sound')) !== false
    listen(isLoud)
    await update($, soundAtom, () => isLoud)

    return next(e)
  })

  on('command.run', { command: 'prompt-and-destroy' }, async ($, e) => {
    const [word, how] = e.args.trim().toLowerCase().split(/\s+/)
    if (word === 'sound') {
      const isLoud = how === 'on' || (how !== 'off' && !(await read($, soundAtom)))
      await setSound($, isLoud)

      return { text: isLoud ? 'Prompt & Destroy sounds are on.' : 'Prompt & Destroy sounds are off. Turn them on again with /prompt-and-destroy sound on.' }
    }
    if (word === 'reset') {
      await update($, progressAtom, () => ({ level: 1, best: 0 }))
      await $.store.delete('progress')
      await $.ui.close({ id: PANE })

      return { text: 'Prompt & Destroy progress reset. Run /prompt-and-destroy to start again at level 1.' }
    }
    const unplaced = await openPane($)
    if (unplaced) return { text: `Prompt & Destroy is open but not shown yet: ${unplaced}` }

    return { text: 'Prompt & Destroy is open. Type an object in the Forge field and press Enter.' }
  })

  on('ui.close', async (_, e, next) => {
    if (e.id === PANE) {
      isUp = false
      hush()
      strike()
    }

    return next(e)
  }).catch((_, e, next) => next(e))

  on('ui.message', async ($, e, next) => {
    if (e.requestId !== PANE || e.element !== 'game' || !isGameMessage(e.data)) return next(e)
    const msg = e.data
    around = msg.place
    if (msg.type === 'sounds') {
      say($, msg.cues, msg.place)
      await record($, msg.results ?? [])

      return {}
    }
    const { cols, rows } = clientProps ?? { cols: 100, rows: 28 }
    hand = msg.hand ?? null
    // The large card has done its telling once the sling is drawn back with what it is of.
    if (hand?.pulled && sheet?.id === hand.id) sheet = undefined
    const held = inHand(await read($, forgeAtom))
    // (Closed while this was looked up, it has nothing more to show or to be heard.)
    if (!isUp) {
      await record($, msg.results)

      return {}
    }
    if (!hand || !held) chits = []
    else {
      const key = `${hand.id} ${msg.anim ? msg.seq : ''} ${JSON.stringify(hand.next)}`
      if (chits.at(-1)?.key !== key) chits = [...chits.slice(-1), { key, seq: ++cards, svg: cardMarkup(held, { next: hand.next, size: 'small' }), alt: cardAlt(held) }]
    }
    const picture = { seq: msg.seq, svg: received(msg.svg), alt: msg.alt }
    if (msg.anim) {
      landing?.cancel()
      landing = undefined
      accompany($, msg.cues ?? [], msg.place, Date.now() + SHOWS_MS)
      picture.svg = dress(picture.svg, pictureSize(cols, rows).view, msg.place, Date.now())
      flights = [...flights.slice(-1), picture]
    } else {
      say($, msg.cues ?? [], msg.place)
      still = { ...picture, place: msg.place, works: received(msg.works) }
      lay(cols, rows, still.place, still.works)
      if ((flights.length > 0 || grounds.length > 1) && !landing) {
        landing = $.clock.after(LANDING_MS, () => {
          flights = []
          grounds = grounds.slice(-1)
          landing = undefined
          $.ui.invalidate('ui.render')
        })
      }
    }
    $.ui.invalidate('ui.render')
    await record($, msg.results)

    return clientProps ? { props: { ...clientProps, ack: msg.seq } } : {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const forgeState = await read($, forgeAtom)
    const progress = await read($, progressAtom)
    const isLoud = await read($, soundAtom)
    isUp = true
    const placeholder = 'name anything to fling: a grand piano, a jar of bees, my inbox...'

    if (e.surface === 'desktop') {
      const { Box, Text, Input, Button, Svg, Client } = $.ui.resolve(e)
      const cols = Math.max(20, e.props.bodyColumns)
      // The surface lays the picture out in pixels and the Client in cells, so
      // a Client sized "100%" of the picture gets one row. Sized in cells, it
      // fills the pane under the Forge field instead (the field and its line
      // above take at most CONTROL_ROWS).
      const playRows = Math.max(8, e.props.scroll.bodyRows - CONTROL_ROWS)
      // Every layer the same size in pixels, given outright, so they line up,
      // and the size of those cells, so the Client's cells lie over the
      // picture where it expects them. Its shape is the pane's: a tall pane
      // shows more sky over the level, a wide one more land either side.
      const { W, H } = pictureSize(cols, playRows)
      lay(cols, playRows, still?.place ?? levelOf(progress.level).place, still?.works ?? '')
      const { view } = pictureSize(cols, playRows)
      const spots = { large: cardSpot(W, H, view, 'large'), small: cardSpot(W, H, view, 'small') }
      // A flight drawn for the first time is what its sounds are to go with.
      const top = flights.at(-1)
      if (top && top.seq !== begun) {
        begun = top.seq
        shown(Date.now() + SHOWS_MS)
      }
      // One card at a time: the large one until the sling is drawn back, then the small one.
      const small = !!hand && (hand.pulled || !sheet)
      const card = (kind: 'sheet' | 'chit', s: Shown, at: Spot) => (
        <Box key={`${kind}-${s.seq}`} position="absolute" top={at.y / CELL_H} left={at.x / CELL_W} width={Math.ceil(at.w / CELL_W)}>
          <Svg source={s.svg} alt={s.alt} width={at.w} height={at.h} isInteractive />
        </Box>
      )

      // The layers: the place and what stands in it; the still frame of what
      // is flung and struck; the large card, while a thing is made and until
      // it is aimed; the flights over it, each one SMIL animation, the place
      // and all; the small card of what is flung; and the game's Client,
      // invisible on top, taking the drags, clicks and keys and posting the
      // frames. `drawn` tells the Client when its flight is on screen, so its
      // clock starts there.
      //
      // The desktop builds the pane afresh on every redraw and keeps only
      // what it draws in a frame of its own, an interactive Svg left as it
      // was. A plain picture is a new one each time, and a flight in one
      // would start over, from the launch, whenever anything else changed:
      // a still frame landing under it, or a second flight going over it.
      // The place is in a frame too, one or another always up: with one there,
      // each flight's frame opens in a tenth of the time the first one takes.
      // A frame is only kept where it was, as deep in the pane as before: so
      // each has a box of its own, the lowest too. The still frame, made anew
      // every time, has its animations set to go on from where they were.
      return (
        <Box flexDirection="column" width={cols}>
          {/* The Forge: an anvil at work while it forges, the field in its slot, what it made last below. */}
          <Box
            key="forge"
            flexDirection="row"
            alignItems="center"
            columnGap="md"
            width={cols}
            backgroundColor={PANEL.sky}
            borderStyle="round"
            borderColor={PANEL.edge}
            paddingX="md"
            paddingY="xs"
          >
            <Svg
              source={forgeEmblem(forgeState.status === 'forging')}
              alt={forgeState.status === 'forging' ? 'The Forge at work: a hammer striking a glowing ingot.' : 'The Forge: an anvil with a glowing ingot.'}
              width={EMBLEM_W}
              height={Math.round((EMBLEM_W * EMBLEM_BOX.h) / EMBLEM_BOX.w)}
              isInteractive
            />
            <Box flexDirection="column" flexGrow={1} rowGap="xs">
              <Box flexDirection="row" alignItems="center" columnGap="md">
                <Text color={PANEL.title} weight="bold" mono>
                  THE FORGE
                </Text>
                {/* A one-line field keeps its own width, whatever its box: the slot fits round it. */}
                <Box key="slot" flexDirection="row" alignItems="center" backgroundColor={PANEL.slot} borderStyle="round" borderColor={PANEL.edge} padding="xs">
                  <Input key="prompt" placeholder={placeholder} submitLabel="⚒ forge" autoFocus onSubmit={value => void forge($, value)} />
                </Box>
                <Button key="sound" label={isLoud ? 'Sound is on: turn it off' : 'Sound is off: turn it on'} plain onPress={() => setSound($, !isLoud)}>
                  {isLoud ? '🔊' : '🔇'}
                </Button>
              </Box>
              <Text wrap="truncate-end">
                {forgeParts(forgeState).flatMap((p, k) => [
                  ...(k > 0 ? [<Text color={PANEL.dim}>{'  ·  '}</Text>] : []),
                  <Text color={p.color} weight={p.weight}>
                    {p.text}
                  </Text>,
                ])}
              </Text>
            </Box>
          </Box>
          <Box key="stage" position="relative" width={cols} height={playRows} flexDirection="column">
            {grounds.map(s => (
              <Box key={`ground-${s.seq}`} position="absolute" top={0} left={0} width={cols}>
                <Svg source={s.svg} alt={s.alt} width={W} height={H} isInteractive />
              </Box>
            ))}
            {still ? (
              <Box key="still" position="absolute" top={0} left={0} width={cols}>
                <Svg source={timed(still.svg, Date.now() + SHOWS_MS)} alt={still.alt} width={W} height={H} />
              </Box>
            ) : null}
            {sheet && spots.large && !small ? sheet.pictures.map(s => card('sheet', s, spots.large!)) : []}
            {flights.map(f => (
              <Box key={`flight-${f.seq}`} position="absolute" top={0} left={0} width={cols}>
                <Svg source={f.svg} alt={f.alt} width={W} height={H} isInteractive />
              </Box>
            ))}
            {small && spots.small ? chits.map(s => card('chit', s, spots.small!)) : []}
            <Box position="absolute" top={0} left={0} width={cols} height={playRows}>
              <Client
                key="game"
                module="./game.tsx"
                props={(clientProps = {
                  forge: forgeState,
                  level: progress.level,
                  best: progress.best,
                  vector: true,
                  cols,
                  rows: playRows,
                  epoch: EPOCH,
                  ack: 0,
                  drawn: flights.at(-1)?.seq ?? 0,
                })}
                width={cols}
                height={playRows}
              />
            </Box>
          </Box>
        </Box>
      )
    }
    if (e.surface !== 'terminal') {
      const { Text } = $.ui.resolve(e)

      return <Text>Prompt & Destroy needs the terminal or the desktop app.</Text>
    }
    const { Box, Text, Input, Client } = $.ui.resolve(e)
    const cols = Math.max(20, e.props.bodyColumns)
    // The game, the field, and what the Forge has to say: in one line where the pane is low.
    const height = Math.max(12, e.props.scroll.bodyRows)
    const said = forgeLines(forgeState).slice(0, height < 20 ? 1 : 2)
    const rows = height - (height < 20 ? 3 : 4)

    return (
      <Box flexDirection="column" width={cols}>
        <Client
          key="game"
          module="./game.tsx"
          props={{ forge: forgeState, level: progress.level, best: progress.best, vector: false, cols, rows, epoch: EPOCH, ack: 0 }}
          width={cols}
          height={rows}
        />
        <Input
          key="prompt"
          label="Forge ▸ "
          placeholder={placeholder}
          submitLabel="forge"
          autoFocus
          onSubmit={value => {
            void forge($, value)
          }}
        />
        {said.map(l => (
          <Text color={l.color} wrap="truncate-end">
            {l.text}
          </Text>
        ))}
      </Box>
    )
  })
}
