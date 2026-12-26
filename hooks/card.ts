// The object card: what the Forge made, told at a glance. Large, it is the
// easel the object is drawn on, live, while the Forge is still at it: its
// name and powers first, then the drawing, shape by shape, each white-hot as
// it comes and cooling to its color. Small, it sits in a corner while the
// object is flung, and shows which power the next click fires.
//
// A card fills its box to the edges: it is drawn in a frame of its own over
// the game, and whether such a frame is see-through is not to be counted on.
// Pure, like engine.ts.

import type { After, Hand, Item, State } from '../types'
import { hexColor, parseColor, shapeOf } from './engine'
import { matterWords, powersShown, type ShownPower, type Sketch } from './forge'
import { GLYPHS, glyph, MOVE_GLYPHS, MOVE_WORDS, type GlyphName } from './glyphs'
import { DOWN, esc, FONT, hasSky, LEVEL_LEFT, LEVEL_TOP, linear, morePaints, n, radial, S, SLANT, span, stop, tinted, withPaints, type View } from './ink'
import { forgingMarkup } from './vector'

export type CardSize = 'large' | 'small'

/** What a card is drawn on, in its own units; a pane shows it larger or smaller. */
const BOX: Record<CardSize, { w: number; h: number }> = { large: { w: 400, h: 250 }, small: { w: 236, h: 98 } }

morePaints({
  // The card's steel, its edge, the heat under it at work, and the print a thing is drawn on.
  'pc-face': linear('pc-face', stop(0, '#1b2656') + stop(0.55, '#111a3f') + stop(1, '#0a0f27'), DOWN),
  'pc-edge': linear('pc-edge', stop(0, '#ffe7a3') + stop(0.35, '#ff9a3d') + stop(0.7, '#a8481a') + stop(1, '#ffb75a'), SLANT),
  'pc-ember': linear('pc-ember', stop(0, '#ff6a1a', 0) + stop(1, '#ff6a1a', 0.42), DOWN),
  'pc-print': radial('pc-print', stop(0, '#2f4d96') + stop(0.55, '#1a2d68') + stop(1, '#0c1638'), ' cy="0.45" r="0.72"'),
  'pc-gold': linear('pc-gold', stop(0, '#fff0b0') + stop(0.5, '#ffd166') + stop(1, '#f2a22e'), DOWN),
  'pc-strip': linear('pc-strip', stop(0, '#050917', 0) + stop(0.4, '#050917', 0.72) + stop(1, '#050917', 0.86), DOWN),
})

const GOLD = '#ffd166'
const DIM = '#8f9cc9'
const PALE = '#dfe6ff'

// ---------------------------------------------------------------------------
// What is worth telling

/** One thing worth knowing about an object: its sign, a word or two, and their color. */
export type Fact = { sign: GlyphName; word: string; color: string }

/** The color of each word a thing's matter is described by, and the sign it wears. */
const MATTER_SIGNS: Record<string, [GlyphName, string]> = {
  hot: ['hot', '#ff8a3d'],
  freezing: ['cold', '#9ff6ff'],
  explosive: ['explosive', '#ff5e5e'],
  flammable: ['flammable', '#ffb347'],
  melts: ['melts', '#ffd8a8'],
  wet: ['wet', '#5fb8ff'],
  live: ['live', '#fff36b'],
  conductive: ['conductive', '#c9d3e0'],
  corrosive: ['corrosive', '#8cff3a'],
  hard: ['hard', '#b8c6d8'],
  soft: ['soft', '#ffc2e0'],
  sharp: ['sharp', '#e8f0ff'],
}

/** What a thing goes on to do once it has landed. */
const AFTER_WORDS: Record<Exclude<After, 'rest'>, string> = { prowl: 'prowls', hop: 'hops on', burrow: 'burrows', climb: 'climbs', roll: 'rolls on', flap: 'flaps on', splash: 'splashes' }

const TRAIT_COLOR = '#c6a8ff'
/** As heavy as a gate's plate wants it (`NEED.weight`), and as light as what the least wind takes. */
const HEAVY = 0.9
const LIGHT = 0.06

/** What is worth telling of an object, the oddest first: only what will show in play. */
export function factsOf(i: Item): Fact[] {
  const out: Fact[] = []
  const say = (sign: GlyphName, word: string, color: string) => void out.push({ sign, word, color })
  const [loud, bright, wind, lure] = [i.loud ?? 0, i.bright ?? 0, i.wind ?? 0, i.lure ?? 0]
  if (lure >= 0.25) say('loved', lure >= 0.6 ? 'bugs love it' : 'bugs like it', '#ff8fb1')
  if (lure <= -0.25) say('feared', lure <= -0.6 ? 'bugs flee it' : 'bugs shy off', '#b6f28a')
  if (loud >= 0.35) say('loud', loud >= 0.75 ? 'deafening' : 'loud', '#ffcf7a')
  if (bright >= 0.35) say('bright', bright >= 0.75 ? 'blinding' : 'bright', '#fff0a0')
  if (wind >= 0.35) say('wind', wind >= 0.75 ? 'rides the wind' : 'catches wind', '#a8e6d8')
  const mass = shapeOf(i).area * i.density
  if (mass >= HEAVY) say('heavy', mass >= 5 ? 'very heavy' : 'heavy', '#d8c3a5')
  if (mass < LIGHT) say('light', 'featherlight', '#e6f3ff')
  if (i.after && i.after !== 'rest') say(i.after, AFTER_WORDS[i.after], '#9be8a4')
  for (const w of matterWords(i.matter)) {
    const [sign, color] = MATTER_SIGNS[w]!
    say(sign, w, color)
  }
  for (const t of i.traits) say(t, t, TRAIT_COLOR)
  if (i.bounce >= 0.5) say('bouncy', 'bouncy', TRAIT_COLOR)

  return out
}

/** The elements, in the order they are told of, each its sign and color. */
const ELEMENTS: [State, GlyphName, string, string][] = [
  ['hot', 'hot', '#ff8a3d', 'burnt'],
  ['wet', 'wet', '#5fb8ff', 'soaked'],
  ['cold', 'cold', '#9ff6ff', 'frozen'],
  ['shock', 'live', '#fff36b', 'shocked'],
]

/** What the elements make of it. */
export function turnsOf(i: Item): { sign: GlyphName; color: string; when: string; name: string }[] {
  return ELEMENTS.flatMap(([state, sign, color, when]) => {
    const t = i.turns?.[state]

    return t ? [{ sign, color, when, name: t.name }] : []
  })
}

/** What a power does, in words: for one that fires something, how many and where to. */
function deed(i: Item | null, k: number, { move, follows }: ShownPower): string {
  if (follows) return `and then ${MOVE_WORDS[move]}`
  const power = k === 0 ? i?.power : i?.second?.power
  if (move !== 'shoot' || !power) return MOVE_WORDS[move]
  const where = power.facing === 'around' ? 'every way at once' : { target: 'at the nearest bug', ahead: 'straight ahead', back: 'out behind it', up: 'up over them', down: 'down below' }[power.aim]

  return power.round.count > 1 ? `fires ${power.round.count} ${where}` : `fires ${where}`
}

/** Its powers, each by name and by what it does. */
export function deeds(i: Item): { name: string; does: string }[] {
  return powersShown(i).map((p, k) => ({ name: p.name, does: deed(i, k, p) }))
}

/** The card in words, for a reader that cannot see it. */
export function cardAlt(i: Item): string {
  const powers = deeds(i).map((p, k) => `${k ? 'then' : 'click for'} ${p.name}: ${p.does}`)
  const turns = turnsOf(i).map(t => `${t.when}, ${t.name}`)

  return [`${i.name}, ${i.width.toFixed(1)} by ${i.height.toFixed(1)} meters`, powers.join(', '), factsOf(i).map(f => f.word).join(', '), turns.join('; ')].filter(Boolean).join('. ') + '.'
}

// ---------------------------------------------------------------------------
// Words on a card

/** No longer than `most`, an ellipsis where it is cut: after a whole word, if one ends near there. */
function cut(s: string, most: number): string {
  if (s.length <= most) return s
  let kept = ''
  for (const letter of s) {
    if (kept.length + letter.length >= most) break
    kept += letter
  }
  const word = s[kept.length] === ' ' ? kept.length : kept.lastIndexOf(' ')

  return `${(word > most * 0.7 ? kept.slice(0, word) : kept).replace(/[\s,;:.-]+$/, '')}…`
}
/** The size a line is set in to stay within `width`, `size` at the most; `bold` runs a little wider. */
const fit = (s: string, size: number, width: number, bold = 1) => Math.min(size, width / Math.max(0.5, span(s) * bold))
const write = (s: string, x: number, y: number, size: number, fill: string, extra = '') => `<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}" fill="${fill}"${extra}>${esc(s)}</text>`

/** Broken between words into lines no wider than `wide` at size 1, `most` of them. */
function lines(s: string, wide: number, most: number): string[] {
  const clip = (l: string) => {
    if (span(l) <= wide) return l
    const kept = [...l]
    while (kept.length > 0 && span(kept.join('')) + 0.9 > wide) kept.pop()

    return `${kept.join('').trimEnd()}…`
  }
  const out: string[] = []
  let line = ''
  for (const w of s.split(' ')) {
    if (line && span(`${line} ${w}`) > wide) {
      out.push(line)
      line = w
    } else line = line ? `${line} ${w}` : w
  }
  if (line) out.push(line)
  if (out.length > most) return [...out.slice(0, most - 1), clip(out.slice(most - 1).join(' '))]
  if (out.length === 2) {
    // As even as two lines can be, so that no word is left alone on the second.
    const words = s.split(' ')
    const uneven = (k: number) => Math.max(span(words.slice(0, k).join(' ')), span(words.slice(k).join(' ')))
    const at = words.map((_, k) => k).slice(1).reduce((a, k) => (uneven(k) < uneven(a) ? k : a), 1)

    return [words.slice(0, at).join(' '), words.slice(at).join(' ')].map(clip)
  }

  return out.map(clip)
}

const pulse = (values: string, dur: number, begin = 0) => `<animate attributeName="opacity" values="${values}" dur="${dur}s" begin="${n(begin)}s" repeatCount="indefinite"/>`

// ---------------------------------------------------------------------------
// The drawing, as it comes

const LEAF = /<(path|rect|circle|ellipse|line|polyline|polygon)\b([^>]*?)(\/?)>/g

/** How many shapes a drawing has. */
export function leavesIn(art: string): number {
  return (art.match(LEAF) ?? []).length
}

/** How long a new shape glows, and how long it takes to show, in seconds. */
const COOL_S = 0.9
const SHOW_S = 0.25

/** A drawing whose shapes were made `ages` seconds ago, each: the newest still hot. */
function cooling(art: string, ages: readonly number[]): string {
  let i = 0

  return art.replace(LEAF, (whole, tag: string, attrs: string, shut: string) => {
    const age = ages[i++]
    if (age === undefined || age >= COOL_S) return whole
    // (One whose time has not come yet is not there until it does.)
    const begin = `begin="${Math.round(-age * 100) / 100 + 0}s"`
    const own = /(?:^|\s)opacity="([^"]+)"/.exec(attrs)?.[1] ?? '1'
    const fill = /(?:^|\s)fill="(#[\da-fA-F]{3,6})"/.exec(attrs)?.[1]
    const hot =
      (age < 0 ? `<set attributeName="visibility" to="hidden" begin="0s" dur="${Math.round(-age * 100) / 100}s"/>` : '') +
      (age < SHOW_S ? `<animate attributeName="opacity" values="0;${own}" dur="${SHOW_S}s" ${begin}/>` : '') +
      (fill ? `<animate attributeName="fill" values="#fffbe0;#ffb347;${fill}" keyTimes="0;0.4;1" dur="${COOL_S}s" ${begin}/>` : '')
    if (!hot) return whole

    return shut ? `<${tag}${attrs}>${hot}</${tag}>` : `${whole}${hot}`
  })
}

// ---------------------------------------------------------------------------
// The large card

/** Where the drawing is, and where the words beside it. */
const PRINT = { x: 10, y: 59, w: 172, h: 181 }
const SIDE = { x: 192, y: 59, w: 198 }

/** All a large card tells, as far as it is known. */
type Known = {
  over: string
  name: string
  take: string
  quip: string
  powers: Sketch['powers']
  item: Item | null
  art: string
  ages: readonly number[]
  /** How far along the Forge is, 0 to 1, and how far it was a picture ago; null once it is done. */
  done: { to: number; from: number; e: number } | null
}

/** The print: its grid, its corners, and on it the thing itself. */
function print(k: Known): string {
  const { x, y, w, h } = PRINT
  const cx = x + w / 2
  let grid = ''
  for (let gx = x + w / 10; gx < x + w - 1; gx += w / 10) grid += `M${n(gx)} ${y}v${h}`
  for (let gy = y + w / 10; gy < y + h - 1; gy += w / 10) grid += `M${x} ${n(gy)}h${w}`
  const corner = (px: number, py: number, dx: number, dy: number) => `M${px} ${py + dy * 9}V${py}H${px + dx * 9}`
  let out =
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#pc-print)"/><path d="${grid}" stroke="#9fb8ff" stroke-width="0.6" opacity="0.16"/>` +
    `<path d="${corner(x + 4, y + 4, 1, 1)}${corner(x + w - 4, y + 4, -1, 1)}${corner(x + 4, y + h - 4, 1, -1)}${corner(x + w - 4, y + h - 4, -1, -1)}" fill="none" stroke="#9fb8ff" stroke-width="1.2" opacity="0.7"/>`
  const quip = k.done ? [] : lines(k.quip, (w - 6) / 9.8, 2)
  const foot = quip.length ? 13 + quip.length * 11 : 8
  const i = k.item
  const cy = y + 8 + (h - 8 - foot) / 2
  const reach = Math.min(w / 2, cy - y)
  if (!i || (!k.art && k.done)) {
    // Nothing to see of it yet but the heat it is made in.
    return out + forgingMarkup(cx, cy, k.done?.e ?? 0)
  }
  const [W, H] = [i.width * 100, i.height * 100]
  const scale = Math.min((w - 22) / W, (h - 14 - foot) / H)
  const color = parseColor(i.color)
  if (k.done) out += `<g opacity="0.34">${forgingMarkup(cx, cy, k.done.e)}</g><circle cx="${n(cx)}" cy="${n(cy)}" r="${n(reach)}" fill="${tinted('g', 0xff8a3d)}">${pulse('1;0.55;1', 1.6, -k.done.e)}</circle>`
  else {
    let rays = ''
    for (let r = 0; r < 12; r++) {
      const [a, b] = [(r / 12) * Math.PI * 2, ((r + 0.42) / 12) * Math.PI * 2]
      rays += `M0 0L${n(Math.cos(a) * reach)} ${n(Math.sin(a) * reach)}L${n(Math.cos(b) * reach)} ${n(Math.sin(b) * reach)}Z`
    }
    out +=
      `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(reach)}" fill="${tinted('g', color)}"/><g transform="translate(${n(cx)} ${n(cy)})"><path d="${rays}" fill="${hexColor(color)}" opacity="0.2"><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="36s" repeatCount="indefinite"/></path></g>` +
      `<ellipse cx="${n(cx)}" cy="${n(cy + (H * scale) / 2 + 3)}" rx="${n(W * scale * 0.46)}" ry="5" fill="url(#pd-shadow)"/>`
  }
  const look = k.art ? cooling(k.art, k.ages) : `<rect width="${n(W)}" height="${n(H)}" rx="${n(Math.min(W, H) * (i.shape === 'circle' ? 0.5 : 0.12))}" fill="${tinted('l', color)}"/>`
  const drawn = `<g transform="translate(${n(cx)} ${n(cy)}) scale(${Math.round(scale * 1000) / 1000}) translate(${n(-W / 2)} ${n(-H / 2)})">${look}</g>`
  out += k.done ? drawn : `<g><animateTransform attributeName="transform" type="translate" values="0 0;0 -3;0 0" dur="3.4s" repeatCount="indefinite"/>${drawn}</g>`
  // (On a dark patch, as the drawing may reach that far.)
  const size = `${i.width.toFixed(1)} × ${i.height.toFixed(1)} m`
  out += `<rect x="${x + 5}" y="${y + 6}" width="${n(span(size) * 8.6 + 9)}" height="14" rx="4" fill="#0b1230" opacity="0.72"/>${write(size, x + 9, y + 16, 8.6, '#c3d1ff')}`
  if (quip.length) {
    out += `<rect x="${x}" y="${n(y + h - foot - 12)}" width="${w}" height="${n(foot + 12)}" fill="url(#pc-strip)"/>`
    quip.forEach((line, q) => (out += write(line, cx, y + h - foot + 9 + q * 11, 9.8, '#ffe9bd', ' text-anchor="middle" font-style="italic"')))
  }

  return out
}

/** One power on its plate: its sign and which click fires it, its name, and what it does. */
function plate(k: number, y: number, power: ShownPower | undefined, item: Item | null): string {
  const { x, w } = SIDE
  if (!power && item) return ''
  if (!power) return `<rect x="${x}" y="${y}" width="${w}" height="37" rx="6" fill="#26357a" opacity="0.4">${pulse('0.4;0.75;0.4', 1.4, -k * 0.3)}</rect>`
  const does = deed(item, k, power)
  const name = cut(power.name, 22)

  return (
    `<rect x="${x}" y="${y}" width="${w}" height="37" rx="6" fill="#0b1230" stroke="#3a4b96" stroke-width="1"/>` +
    `<circle cx="${x + 19}" cy="${y + 18.5}" r="13.5" fill="url(#pc-gold)" stroke="#7a4a00" stroke-width="1"/>${glyph(MOVE_GLYPHS[power.move as keyof typeof MOVE_GLYPHS], x + 19, y + 18.5, 18, '#2a1804', 2.4)}` +
    `<circle cx="${x + 30}" cy="${y + 29}" r="6" fill="#0b1230" stroke="${GOLD}" stroke-width="1"/>${write(power.follows ? '+' : String(k + 1), x + 30, y + 32, 8.4, '#ffffff', ' text-anchor="middle" font-weight="800"')}` +
    write(name, x + 41, y + 16, fit(name, 12.6, w - 48, 1.06), GOLD, ' font-weight="700"') +
    write(does, x + 41, y + 29, fit(does, 9.8, w - 48, 1.05), '#c3cdf5')
  )
}

/** The facts as chips, in rows from y down; answers where they end. */
function chips(facts: Fact[], y: number, rows: number): { out: string; end: number } {
  const { x, w } = SIDE
  let out = ''
  let [cx, row] = [x, 0]
  for (const f of facts) {
    const wide = 23 + span(f.word) * 9.4
    if (cx + wide > x + w) {
      if (++row >= rows) return { out, end: y + rows * 19 }
      cx = x
    }
    const top = y + row * 19
    out += `<rect x="${n(cx)}" y="${n(top)}" width="${n(wide)}" height="16" rx="8" fill="#0b1230" stroke="${f.color}" stroke-opacity="0.45" stroke-width="0.8"/>${glyph(GLYPHS[f.sign], cx + 9.5, top + 8, 10.5, f.color, 2.6)}${write(f.word, cx + 17, top + 11.4, 9.6, f.color)}`
    cx += wide + 4
  }

  return { out, end: facts.length ? y + (row + 1) * 19 : y }
}

/** A large card, as far as it is known. */
function sheet(k: Known): string {
  const { w, h } = BOX.large
  const { x } = SIDE
  let out = `<rect width="${w}" height="${h}" fill="url(#pc-face)"/>`
  if (k.done) out += `<rect y="${h - 90}" width="${w}" height="90" fill="url(#pc-ember)">${pulse('1;0.55;1', 1.6, -k.done.e)}</rect>`
  // Over it all: what is happening, the name, and which take on it this is.
  out += write(k.over.toUpperCase(), 12, 16, 8.4, k.done ? '#ff9a4d' : GOLD, ' font-weight="800" letter-spacing="1.6"')
  const name = cut(k.name, 26)
  out += write(name, 12, 35, fit(name, 20, w - 24, 1.08), k.done ? '#ffffff' : 'url(#pc-gold)', ' font-weight="800"')
  const take = cut(k.take, 88)
  out += write(take, 12, 49, fit(take, 9.8, w - 30), '#a9b8ea', ' font-style="italic"')
  // The rule under them fills as the work goes on.
  out += `<rect x="10" y="54" width="${w - 20}" height="1.6" fill="${k.done ? '#2b3a7d' : 'url(#pd-rule)'}"/>`
  if (k.done) {
    const [a, b] = [k.done.from, k.done.to].map(v => Math.max(0, Math.min(1, v)) * (w - 20))
    const run = (attr: string, from: number, to: number) => `<animate attributeName="${attr}" from="${n(from)}" to="${n(to)}" dur="0.45s" fill="freeze"/>`
    out += `<rect x="10" y="53.4" width="${n(b!)}" height="2.8" rx="1.4" fill="${GOLD}">${run('width', a!, b!)}</rect><circle cx="${n(10 + b!)}" cy="54.8" r="9" fill="${tinted('k', 0xffb347)}">${run('cx', 10 + a!, 10 + b!)}</circle>`
  }
  out += print(k) + plate(0, SIDE.y, k.powers[0], k.item) + plate(1, SIDE.y + 41, k.powers[1], k.item)
  const top = SIDE.y + (k.item && k.powers.length < 2 ? 44 : 85)
  if (k.item) {
    const turns = turnsOf(k.item)
    const said = chips(factsOf(k.item), top, turns.length > 2 ? 2 : 3)
    out += said.out
    let y = said.end + 11
    for (const t of turns) {
      if (y > h - 8) break
      const into = cut(t.name, 24)
      out += `${glyph(GLYPHS[t.sign], x + 7, y - 3.4, 11.5, t.color, 2.4)}${write(`${t.when}:`, x + 17, y, 9.2, DIM)}${write(into, x + 63, y, fit(into, 10.4, SIDE.w - 65, 1.05), PALE, ' font-weight="600"')}`
      y += 14
    }
  } else {
    for (const [i, wide] of [58, 74, 50, 66].entries()) out += `<rect x="${x + [0, 62, 140, 0][i]!}" y="${top + (i === 3 ? 19 : 0)}" width="${wide}" height="16" rx="8" fill="#26357a" opacity="0.35">${pulse('0.35;0.65;0.35', 1.4, -i * 0.25)}</rect>`
  }
  out += edge(w, h)
  // Just done: a flash, and a ring going out from the thing.
  if (!k.done) {
    const once = (attr: string, values: string, dur: number) => `<animate attributeName="${attr}" values="${values}" dur="${dur}s" fill="freeze"/>`
    out += `<rect width="${w}" height="${h}" fill="#fff6d8" opacity="0">${once('opacity', '0.9;0', 0.45)}</rect><circle cx="${PRINT.x + PRINT.w / 2}" cy="${PRINT.y + PRINT.h / 2}" r="20" fill="none" stroke="#ffd166" stroke-width="5" opacity="0">${once('r', '20;150', 0.7)}${once('opacity', '1;0', 0.7)}</circle>`
  }

  return svgOf('large', out)
}

const edge = (w: number, h: number) => `<rect x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" fill="none" stroke="url(#pc-edge)" stroke-width="3"/><rect x="4" y="4" width="${w - 8}" height="${h - 8}" fill="none" stroke="#ffffff" stroke-opacity="0.1"/>`

function svgOf(size: CardSize, body: string): string {
  const { w, h } = BOX[size]

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%" font-family="${FONT}">${withPaints(body)}</svg>`
}

// ---------------------------------------------------------------------------
// The small card

/** Which power the next click fires: as it is, or over the flight the card is shown with. */
type Next = 0 | 1 | 2 | Hand['next']

/** `inner`, shown from `from` until `until`, in ms of the picture's own time. */
function between(from: number, until: number, inner: string): string {
  if (from <= 0 && until === Infinity) return inner
  const set = (to: string, ms: number) => `<set attributeName="visibility" to="${to}" begin="${Math.round(ms) / 1000}s" fill="freeze"/>`

  return `<g${from > 0 ? ' visibility="hidden"' : ''}>${from > 0 ? set('visible', from) : ''}${until < Infinity ? set('hidden', until) : ''}${inner}</g>`
}

/** The thing itself and its two powers: the one the next click fires lit, what has been fired crossed out. */
function chit(i: Item, over: Hand['next']): string {
  const { w, h } = BOX.small
  const color = parseColor(i.color)
  let out = `<rect width="${w}" height="${h}" fill="url(#pc-face)"/><rect x="7" y="7" width="70" height="70" rx="5" fill="url(#pc-print)"/><circle cx="42" cy="42" r="35" fill="${tinted('g', color)}"/>`
  const [W, H] = [i.width * 100, i.height * 100]
  const k = Math.min(60 / W, 60 / H)
  out += i.art
    ? `<g transform="translate(42 42) scale(${Math.round(k * 1000) / 1000}) translate(${n(-W / 2)} ${n(-H / 2)})">${i.art}</g>`
    : `<rect x="${n(42 - (W * k) / 2)}" y="${n(42 - (H * k) / 2)}" width="${n(W * k)}" height="${n(H * k)}" rx="${i.shape === 'circle' ? 30 : 6}" fill="${tinted('l', color)}"/>`
  const name = cut(i.name, 24)
  out += write(name, 84, 21, fit(name, 13.4, w - 92, 1.08), '#ffffff', ' font-weight="800"')
  powersShown(i).forEach((p, j) => {
    // (What follows by itself stands as what it follows does.)
    const click = p.follows ? j : j + 1
    const y = 28 + j * 26
    const called = cut(p.name, 22)
    const row = (state: 'next' | 'used' | 'later') => {
      const [ink, back] = state === 'next' ? ['#2a1804', 'url(#pc-gold)'] : [GOLD, '#0b1230']

      return (
        `<g data-power="${state}"${state === 'used' ? ' opacity="0.42"' : ''}><rect x="84" y="${y}" width="${w - 92}" height="22" rx="5" fill="${back}" stroke="${state === 'next' ? '#fff3c4' : '#3a4b96'}" stroke-width="1"/>` +
        `${glyph(MOVE_GLYPHS[p.move as keyof typeof MOVE_GLYPHS], 96, y + 11, 14.5, ink, 2.5)}${write(called, 107, y + 15, fit(called, 11.2, w - 121, 1.06), ink, ' font-weight="700"')}` +
        (state === 'used' ? `<path d="M90 ${y + 11}H${w - 14}" stroke="${GOLD}" stroke-width="1.4"/>` : '') +
        (state === 'next' ? `<rect x="84" y="${y}" width="${w - 92}" height="22" rx="5" fill="none" stroke="#ffffff" stroke-width="2.4">${pulse('0.9;0;0.9', 1)}</rect>` : '') +
        '</g>'
      )
    }
    // Each way it stands, for as long as it does.
    const stands = over.map(([at, next]) => ({ at, state: next === click ? ('next' as const) : next === 0 || click < next ? ('used' as const) : ('later' as const) })).filter((s, k, all) => s.state !== all[k - 1]?.state)
    stands.forEach((s, k) => (out += between(s.at, stands[k + 1]?.at ?? Infinity, row(s.state))))
  })
  factsOf(i)
    .slice(0, 13)
    .forEach((f, j) => (out += glyph(GLYPHS[f.sign], 14 + j * 17, 87, 11.5, f.color, 2.5)))

  return svgOf('small', out + edge(w, h))
}

// ---------------------------------------------------------------------------
// What the pane shows

/** The card of an object: `next` is the power the next click fires, 0 for none left, or how that goes over a flight. */
export function cardMarkup(item: Item, { next, size }: { next: Next; size: CardSize }): string {
  if (size === 'small') return chit(item, typeof next === 'number' ? [[0, next]] : next)

  return sheet({ over: 'Fresh from the Forge', name: item.name, take: item.take ?? '', quip: item.quip ? `“${item.quip}”` : '', powers: powersShown(item), item, art: item.art, ages: [], done: null })
}

/** An object still being made, as the easel has it. */
export type EaselView = {
  prompt: string
  sketch: Sketch | null
  art: string
  /** How long ago each shape of the drawing came, in seconds; one that is yet to go up, less than nothing. */
  ages: readonly number[]
  /** How far along the Forge is, 0 to 1, and how far it was when last drawn. */
  done: number
  from: number
  /** Seconds since it began. */
  e?: number
}

export function easelMarkup({ prompt, sketch, art, ages, done, from, e = 0 }: EaselView): string {
  return sheet({
    over: sketch?.name ? `On the anvil: ${cut(prompt, 44)}` : 'On the anvil',
    name: sketch?.name ?? cut(prompt, 26),
    take: sketch?.item?.take ?? '',
    quip: '',
    powers: sketch?.powers ?? [],
    item: sketch?.item ?? null,
    art,
    ages,
    done: { to: done, from, e },
  })
}

/** Where a card goes in a picture, in pixels. */
export type Spot = { x: number; y: number; w: number; h: number }

/**
 * Where a card goes in a picture `W` by `H` pixels of `v`: under the bar
 * along the top, in the open sky over the level where the pane is tall
 * enough for that, else left of the level and over the sling; null where it
 * would be too small to read.
 */
export function cardSpot(W: number, H: number, v: View, size: CardSize): Spot | null {
  const m = W / (v.x1 - v.x0)
  const top = Math.ceil((36 * v.k * m) / S) + 8
  const { w: bw, h: bh } = BOX[size]
  const within = (w: number, h: number) => Math.floor(Math.min(w, (h * bw) / bh))
  const large = size === 'large'
  const high = hasSky(v)
  const w = high
    ? within(Math.min(W - 16, large ? 620 : Math.min(280, W * 0.34)), (v.y1 - LEVEL_TOP) * m - top)
    : within(Math.min(((large ? LEVEL_LEFT : 5.9) - v.x0) * m - 8, large ? 620 : 260), (v.y1 - 4) * m - top)
  if (w < (large ? 300 : 176)) return null

  return { x: large && high ? Math.round((W - w) / 2) : 8, y: top, w, h: Math.round((w * bh) / bw) }
}
