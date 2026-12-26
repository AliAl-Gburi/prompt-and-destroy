// What the Forge says an object is, beyond what it is made of: how loud and
// bright it is, how the wind and the bugs take to it, what it does once it
// has landed, what the elements make of it, its two powers, and a drawing
// with light on it and parts that move.
import { expect, test } from 'claude-code/testing'

import { fallbackItem, FORGE_MODEL, FORGE_SYSTEM, NO_MATTER, parseItem, partialArt, sanitizeArt, sketchOf } from '../hooks/forge'
import type { Item, Voice } from '../types'

const VOICES: Voice[] = ['none', 'ring', 'honk', 'squeak', 'mewl', 'quack', 'growl', 'roar', 'wail', 'whistle', 'chatter', 'hum', 'jingle']

const LAMP = {
  name: 'Lava Lamp',
  take: 'a 1970s lava lamp, chrome base, one lazy green blob',
  quip: 'Groovy.',
  width: 0.5,
  height: 1.2,
  shape: 'box',
  points: [],
  density: 1.1,
  friction: 0.5,
  bounce: 0.2,
  color: '#7bff6a',
  matter: { heat: 0.4, hard: 0.6, wet: 0.5 },
  traits: ['fragile'],
  loud: 0.1,
  voice: 'hum',
  bright: 0.7,
  wind: 0.05,
  lure: 0.6,
  after: 'roll',
  turns: {
    hot: { name: 'Boiling Lamp', scale: 1.3, density: 0.8, matter: { heat: 1 }, after: 'splash', move: 'nova' },
    cold: { name: 'Waxsicle', scale: 0.9, density: 1.4, bounce: 0.1, color: '#cfe' },
  },
  powers: [
    { move: 'grow', name: 'Slow Swell', strength: 0.6 },
    { move: 'nova', name: 'Wax Burst', strength: 0.7, reach: 3, gives: { heat: 0.8 } },
  ],
}

function forged(fields: object, svg = ''): Item {
  const item = parseItem(`${JSON.stringify(fields)}\n${svg}`, 'a thing', 'id-1')
  if (!item) throw new Error('the reply did not parse')

  return item
}

/** Every opened element closed, in order, each attribute double-quoted. */
function balanced(markup: string): boolean {
  const stack: string[] = []
  let at = 0
  for (const m of markup.matchAll(/<(\/?)([a-zA-Z]+)((?:\s[a-zA-Z][\w-]*="[^"<>&]*")*)(\/?)>/g)) {
    if (m.index !== at) return false
    at += m[0].length
    if (m[1]) {
      if (stack.pop() !== m[2]) return false
    } else if (!m[4]) stack.push(m[2]!)
  }

  return at === markup.length && stack.length === 0
}

test('the Forge runs on Sonnet 5.6, is asked for all of it, and is never told which objects or which level', () => {
  expect(FORGE_MODEL).toBe('claude-sonnet-5-6')
  for (const word of ['take', 'loud', 'voice', 'bright', 'wind', 'lure', 'after', 'turns', 'powers']) expect(FORGE_SYSTEM).toContain(`- ${word}:`)
  for (const voice of VOICES) expect(FORGE_SYSTEM).toContain(`"${voice}"`)
  for (const word of ['rest', 'prowl', 'hop', 'burrow', 'climb', 'roll', 'flap', 'splash', 'hot', 'wet', 'cold', 'shock']) expect(FORGE_SYSTEM).toContain(`"${word}"`)
  // The objects the game is judged by are never named to it, nor the levels described.
  for (const word of [/\bsocks?\b/i, /\bcats?\b/i, /\bkittens?\b/i, /\bumbrellas?\b/i, /\bportal/i, /force field/i, /\blevels?\b/i]) expect(FORGE_SYSTEM).not.toMatch(word)
})

test('an object has a take, a voice, a glow, a sail and a smell, and does something once it lands', () => {
  const lamp = forged(LAMP)
  expect(lamp).toMatchObject({ take: LAMP.take, loud: 0.1, voice: 'hum', bright: 0.7, wind: 0.05, lure: 0.6, after: 'roll' })
  // Out of range is brought in, and what is not a behaviour is none.
  expect(forged({ ...LAMP, loud: 9, bright: -2, wind: 'lots', lure: -4, after: 'explode' })).toMatchObject({ loud: 1, bright: 0, wind: 0, lure: -1, after: 'rest' })
  expect(forged({ ...LAMP, take: 'x'.repeat(300) }).take!.length).toBeLessThanOrEqual(90)
  for (const voice of VOICES) expect(forged({ ...LAMP, voice }).voice).toBe(voice)
  for (const voice of ['bark', '', 7, null, undefined, 'fling']) expect(forged({ ...LAMP, voice }).voice).toBe('none')
})

test('it has two different powers, in the order that leaves it flying for the second', () => {
  const lamp = forged(LAMP)
  expect(lamp).toMatchObject({ ability: 'grow', power: { name: 'Slow Swell', strength: 0.6 } })
  expect(lamp.second).toMatchObject({ ability: 'nova', power: { name: 'Wax Burst', reach: 3, gives: { heat: 0.8 } } })
  // The same move twice, or one there is no such move as, is no second.
  expect(forged({ ...LAMP, powers: [{ move: 'dive' }, { move: 'dive' }] }).second).toBeNull()
  expect(forged({ ...LAMP, powers: [{ move: 'dive' }, { move: 'sing' }] })).toMatchObject({ ability: 'dive', second: null })
  // A move that uses it up goes second; where both do, the second follows on from the first.
  expect(forged({ ...LAMP, powers: [{ move: 'explode', name: 'Bang' }, { move: 'glide', name: 'Drift' }] })).toMatchObject({
    ability: 'glide',
    power: { name: 'Drift' },
    second: { ability: 'explode', power: { name: 'Bang' } },
  })
  expect(forged({ ...LAMP, powers: [{ move: 'vortex' }, { move: 'explode' }] })).toMatchObject({ ability: 'vortex', power: { then: 'explode' }, second: null })
  // A round is drawn for whichever of the two shoots.
  const round = '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#00ff00"/></svg>'
  const body = '<svg viewBox="0 0 50 120"><rect width="50" height="120" fill="#ff0000"/></svg>'
  const gun = forged({ ...LAMP, powers: [{ move: 'dive' }, { move: 'shoot', name: 'Drip', facing: 'down', round: { size: [0.1, 0.1] } }] }, body + round)
  expect(gun.art).toContain('rect')
  expect(gun.second!.power.round.art).toContain('circle')
})

test('heat, water, cold and a shock each make something else of it, where the Forge says so', () => {
  const lamp = forged(LAMP)
  expect(Object.keys(lamp.turns!).sort()).toEqual(['cold', 'hot'])
  // What a turn does not say stays as it was.
  expect(lamp.turns!.hot).toMatchObject({ name: 'Boiling Lamp', scale: 1.3, density: 0.8, after: 'splash', move: 'nova', matter: { ...NO_MATTER, heat: 1, hard: 0.6, wet: 0.5 } })
  expect(lamp.turns!.cold).toMatchObject({ name: 'Waxsicle', bounce: 0.1, color: '#ccffee', move: 'none' })
  const odd = forged({ ...LAMP, turns: { hot: { scale: 2 }, wet: { name: 'Soup', scale: 99, density: 0, move: 'dance' }, dry: { name: 'Dust' }, shock: 'yes' } })
  expect(Object.keys(odd.turns!)).toEqual(['wet'])
  expect(odd.turns!.wet).toMatchObject({ name: 'Soup', scale: 2.5, density: 0.1, move: 'none' })
})

test('a reply from before any of this still makes its object, with none of it', () => {
  const old = forged({ name: 'Crate', width: 1, height: 1, density: 0.6, ability: 'dive', power: { name: 'Drop' } })
  expect(old).toMatchObject({ ability: 'dive', power: { name: 'Drop' } })
  expect(old.second ?? null).toBeNull()
  expect([old.loud ?? 0, old.bright ?? 0, old.wind ?? 0, old.lure ?? 0, old.after ?? 'rest', old.turns ?? {}]).toEqual([0, 0, 0, 0, 'rest', {}])
})

test('an improvised object has all of it too', () => {
  for (const words of ['a siren', 'a paper kite', 'a frog', 'a lantern', 'a jar of jam', 'a brick']) {
    const i = fallbackItem(words, 'f')
    expect(typeof i.loud).toBe('number')
    expect(typeof i.bright).toBe('number')
    expect(typeof i.wind).toBe('number')
    expect(typeof i.lure).toBe('number')
    expect(i.second).toBeDefined()
    expect(i.second?.ability).not.toBe(i.ability)
  }
  expect(fallbackItem('a siren', 'f')).toMatchObject({ voice: 'wail' })
  expect(fallbackItem('a brick', 'f')).toMatchObject({ voice: 'none' })
  expect(fallbackItem('a siren', 'f').loud!).toBeGreaterThan(0.6)
  expect(fallbackItem('a paper kite', 'f').wind!).toBeGreaterThan(0.6)
  expect(fallbackItem('a frog', 'f').after).toBe('hop')
  expect(fallbackItem('a lantern', 'f').bright!).toBeGreaterThan(0.5)
  expect(fallbackItem('a jar of jam', 'f').lure!).toBeGreaterThan(0.3)
  expect(fallbackItem('a brick', 'f')).toMatchObject({ loud: 0.2, bright: 0, after: 'rest' })
})

test('gradients come through under names of the drawing\'s own, wherever they are defined', () => {
  const draw = (at: 'first' | 'last') => {
    const defs = '<defs><linearGradient id="a" x1="0" y1="0" x2="100%" y2="1"><stop offset="0%" stop-color="#fff"/><stop offset="1" stop-color="#123456" stop-opacity=".5"/></linearGradient><radialGradient id="glow" cx=".4" cy=".3" r=".7" gradientTransform="rotate(10)"><stop offset="0" stop-color="red"/></radialGradient></defs>'
    const body = '<path d="M0 0H9V9Z" fill="url(#a)" stroke="url(#glow)"/><rect width="5" height="5" fill="url(#nope)"/>'

    return sanitizeArt(`<svg viewBox="0 0 100 100">${at === 'first' ? defs + body : body + defs}</svg>`, '#abcdef', 1, 1)
  }
  for (const at of ['first', 'last'] as const) {
    const art = draw(at)
    expect(balanced(art)).toBe(true)
    const id = /<linearGradient id="([\w-]+)"/.exec(art)![1]!
    const glow = /<radialGradient id="([\w-]+)"/.exec(art)![1]!
    expect(id).not.toBe('a')
    expect(id).not.toBe(glow)
    // (The game's own paints are named p…)
    expect(id.startsWith('p')).toBe(false)
    expect(art).toContain(`fill="url(#${id})" stroke="url(#${glow})"`)
    expect(art).toContain('x2="100%"')
    expect(art).toContain('<stop offset="1" stop-color="#123456" stop-opacity="0.5"/>')
    expect(art).toContain('gradientTransform="rotate(10)"')
    // One there is no such gradient as is the object's color.
    expect(art).toContain('<rect width="5" height="5" fill="#abcdef"/>')
  }
  // Another drawing's gradients have other names.
  const other = sanitizeArt('<svg viewBox="0 0 100 100"><defs><linearGradient id="a"><stop offset="0" stop-color="#000"/></linearGradient></defs><rect width="9" height="9" fill="url(#a)"/></svg>', '#abcdef', 1, 1)
  expect(/<linearGradient id="([\w-]+)"/.exec(other)![1]).not.toBe(/<linearGradient id="([\w-]+)"/.exec(draw('first'))![1])
})

test('its parts move, gently, over and over, each about itself', () => {
  const art = sanitizeArt(
    '<svg viewBox="0 0 100 100">' +
      '<g><animateTransform attributeName="transform" type="rotate" values="0 50 40;8 50 40;0 50 40" dur="1.2s" repeatCount="indefinite"/><path d="M0 0H9V9Z"/></g>' +
      '<circle cx="5" cy="5" r="3" fill="#fff"><animate attributeName="opacity" values="1;.2;1" dur="800ms" repeatCount="3"/></circle><rect width="4" height="4"/>' +
      '</svg>',
    '#abcdef',
    1,
    1,
  )
  expect(balanced(art)).toBe(true)
  expect(art).toContain('<g><animateTransform attributeName="transform" type="rotate" values="0 50 40;8 50 40;0 50 40" dur="1.2s" repeatCount="indefinite" additive="sum"/><path')
  expect(art).toContain('r="3" fill="#fff"><animate attributeName="opacity" values="1;0.2;1" dur="0.8s" repeatCount="indefinite"/></circle><rect')
  const none = (inner: string) => {
    const out = sanitizeArt(`<svg viewBox="0 0 100 100"><g>${inner}<rect width="4" height="4"/></g></svg>`, '#abcdef', 1, 1)
    expect(balanced(out)).toBe(true)
    expect(out).not.toContain('animate')
  }
  none('<animate attributeName="href" values="a;b" dur="1s"/>')
  none('<animate attributeName="opacity" values="1;0" dur="0.05s"/>')
  none('<animate attributeName="opacity" values="1;url(x)" dur="1s"/>')
  none('<animate attributeName="opacity" to="0" onbegin="x()"/>')
  none('<animateTransform attributeName="transform" type="matrix" values="1;2" dur="1s"/>')
  // Turned about nothing in particular, it would swing off the object.
  none('<animateTransform attributeName="transform" type="rotate" values="0;40;0" dur="1s"/>')
  // Loose in the picture it would move the whole of it.
  expect(sanitizeArt('<svg viewBox="0 0 10 10"><animate attributeName="opacity" values="1;0;1" dur="1s"/><rect width="4" height="4"/></svg>', '#abcdef', 1, 1)).not.toContain('animate')
  // A part flung far is held near.
  const far = sanitizeArt('<svg viewBox="0 0 100 100"><g><animateTransform attributeName="transform" type="translate" values="0 0;900 -900;0 0" dur="1s"/><rect width="4" height="4"/></g></svg>', '#abcdef', 1, 1)
  expect(far).toContain('values="0 0;25 -25;0 0"')
})

test('a reply still coming in gives its name, then its powers, then its object, then the drawing so far, always whole', () => {
  const svg =
    '<svg viewBox="0 0 50 120" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="a"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#0a0"/></linearGradient></defs>' +
    '<g stroke="#1b1b2b"><rect x="5" y="5" width="40" height="110" fill="url(#a)"/><circle cx="25" cy="40" r="9" fill="#7bff6a"><animate attributeName="r" values="9;11;9" dur="2s" repeatCount="indefinite"/></circle></g><path d="M8 8L12 60" stroke="#fff"/></svg>'
  const reply = `${JSON.stringify(LAMP)}\n${svg}`
  let named = -1
  let powered = -1
  let whole = -1
  let drawn = -1
  let most = 0
  for (let n = 0; n <= reply.length; n++) {
    const s = sketchOf(reply.slice(0, n), 'a lava lamp', 'x')
    if (named < 0 && s?.name) named = n
    if (powered < 0 && s && s.powers.length > 0) powered = n
    if (whole < 0 && s?.item) whole = n
    if (!s?.item) continue
    const art = partialArt(reply.slice(0, n), s.item)
    expect(balanced(art)).toBe(true)
    if (drawn < 0 && art) drawn = n
    // It only ever grows.
    const shapes = (art.match(/<(?:rect|circle|path)\b/g) ?? []).length
    expect(shapes).toBeGreaterThanOrEqual(most)
    most = shapes
  }
  expect(named).toBeGreaterThan(0)
  expect(named).toBeLessThan(40)
  expect(powered).toBeGreaterThan(named)
  expect(whole).toBeGreaterThan(powered)
  expect(whole).toBeLessThanOrEqual(JSON.stringify(LAMP).length)
  expect(drawn).toBeGreaterThan(whole)
  expect(most).toBe(3)
  // Cut off for good halfway through its drawing, it is still the object, as far as it was drawn.
  const cut = parseItem(reply.slice(0, reply.indexOf('<circle')), 'a lava lamp', 'c')!
  expect(cut).toMatchObject({ name: 'Lava Lamp', second: { ability: 'nova' } })
  expect(cut.art).toContain('<rect')
  expect(balanced(cut.art)).toBe(true)
})
