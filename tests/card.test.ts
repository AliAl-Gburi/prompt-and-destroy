// The object card, and the easel an object is drawn on while the Forge makes it.
import { expect, test } from 'claude-code/testing'

import type { Item } from '../types'
import { cardAlt, cardMarkup, cardSpot, easelMarkup, factsOf, leavesIn } from '../hooks/card'
import { ABILITIES, partialArt, parseItem, powersNamed, sanitizeArt, sketchOf } from '../hooks/forge'
import { GLYPHS, MOVE_GLYPHS, MOVE_WORDS } from '../hooks/glyphs'
import { pictureSize } from '../hooks/vector'
import { PANEL, STONE } from './kit/panel'

const ART = '<svg viewBox="0 0 80 90"><defs><linearGradient id="a"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#f09a3e"/></linearGradient></defs><g transform="translate(1 1)"><path d="M10 10H60V80H10Z" fill="url(#a)"/><circle cx="30" cy="30" r="8" fill="#336699" opacity=".8"/></g><rect x="4" y="4" width="9" height="9" fill="#ff0000"/></svg>'

const dull = (over: Partial<Item> = {}): Item => ({ ...PANEL.sock, id: 'x', loud: 0.1, bright: 0.1, wind: 0.1, lure: 0.1, after: 'rest', turns: {}, traits: [], bounce: 0.2, density: 1, matter: { ...PANEL.sock.matter, heat: 0, burns: 0.3, explodes: 0, melts: 0, wet: 0, electric: 0, conducts: 0, acid: 0, hard: 0.4, sharp: 0 }, ...over })

/** Every id a picture points at, it defines, once. */
function sound(svg: string): void {
  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]!)
  expect(new Set(ids).size).toBe(ids.length)
  for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) expect(ids).toContain(m[1]!)
  expect(svg.startsWith('<svg')).toBe(true)
  // As many tags opened as closed.
  const open = (svg.match(/<[a-zA-Z][^>]*[^/]>/g) ?? []).length + (svg.match(/<[a-zA-Z]>/g) ?? []).length
  expect(open).toBe((svg.match(/<\/[a-zA-Z]+>/g) ?? []).length)
}

test('every move has a sign, and says what it does in a few plain words', () => {
  for (const a of ABILITIES) {
    if (a === 'none') continue
    expect(MOVE_GLYPHS[a].join('').length).toBeGreaterThan(10)
    expect(MOVE_WORDS[a].length).toBeGreaterThan(5)
    expect(MOVE_WORDS[a].length).toBeLessThanOrEqual(32)
  }
})

test('the card names both powers, says what each does, and which click fires it next', () => {
  const large = cardMarkup(PANEL.sock, { next: 1, size: 'large' })
  sound(large)
  for (const p of [PANEL.sock.power.name, PANEL.sock.second!.power.name]) expect(large).toContain(p)
  expect(large).toContain(MOVE_WORDS[PANEL.sock.ability])
  expect(large).toContain(MOVE_WORDS[PANEL.sock.second!.ability])
  const [first, second, spent] = ([1, 2, 0] as const).map(next => cardMarkup(PANEL.sock, { next, size: 'small' }))
  for (const svg of [first!, second!, spent!]) {
    sound(svg)
    expect(svg).toContain(PANEL.sock.power.name)
    expect(svg).toContain(PANEL.sock.second!.power.name)
  }
  // One is lit while there is one to fire; what has been fired is crossed out.
  const lit = (svg: string) => (svg.match(/data-power="next"/g) ?? []).length
  const used = (svg: string) => (svg.match(/data-power="used"/g) ?? []).length
  expect([lit(first!), used(first!)]).toEqual([1, 0])
  expect([lit(second!), used(second!)]).toEqual([1, 1])
  expect([lit(spent!), used(spent!)]).toEqual([0, 2])
})

test('two powers that both use it up go off on one click, and the card names both; of one with one power it leaves no gap', () => {
  const reply = '{"name":"Sock Blimp","powers":[{"move":"implode","name":"Drawstring Cinch"},{"move":"tornado","name":"Great Unravel"}],"width":1.8,"height":0.6}'
  const i = parseItem(reply, 'a sock', 'b')!
  expect(powersNamed(i).map(p => p.name)).toEqual(['Drawstring Cinch'])
  expect(sketchOf(reply, 'a sock', 'b')!.powers.map(p => p.name)).toEqual(['Drawstring Cinch', 'Great Unravel'])
  const large = cardMarkup(i, { next: 1, size: 'large' })
  for (const said of ['Drawstring Cinch', 'Great Unravel', MOVE_WORDS.implode, `and then ${MOVE_WORDS.tornado}`]) expect(large).toContain(said)
  const small = ([1, 0] as const).map(next => cardMarkup(i, { next, size: 'small' }))
  expect(small.map(svg => (svg.match(/data-power="next"/g) ?? []).length)).toEqual([2, 0])
  expect(small.map(svg => (svg.match(/data-power="used"/g) ?? []).length)).toEqual([0, 2])
  expect(cardAlt(i)).toContain('Great Unravel')
  // A box that waits to be filled is only for what is still being written.
  const waiting = (item: Item) => (cardMarkup(item, { next: 1, size: 'large' }).match(/repeatCount="indefinite"/g) ?? []).length
  expect(waiting({ ...PANEL.sock, second: null })).toBe(waiting(PANEL.sock))
})

test('it tells what is worth telling, and nothing of what is not', () => {
  const words = (i: Item) => factsOf(i).map(f => f.sign)
  expect(words(dull())).toEqual([])
  expect(words(dull({ loud: 0.6 }))).toEqual(['loud'])
  expect(words(dull({ bright: 0.5 }))).toEqual(['bright'])
  expect(words(dull({ wind: 0.8 }))).toEqual(['wind'])
  expect(words(dull({ lure: 0.4 }))).toEqual(['loved'])
  expect(words(dull({ lure: -0.4 }))).toEqual(['feared'])
  expect(words(dull({ after: 'prowl' }))).toEqual(['prowl'])
  expect(words(dull({ bounce: 0.7 }))).toEqual(['bouncy'])
  expect(words(dull({ density: 11 }))).toEqual(['heavy'])
  expect(words(dull({ density: 0.05 }))).toEqual(['light'])
  expect(words(dull({ matter: { ...dull().matter, heat: 0.8, sharp: 0.7 } }))).toEqual(['hot', 'sharp'])
  expect(words(dull({ traits: ['sticky'] }))).toEqual(['sticky'])
  for (const i of [...Object.values(PANEL), STONE]) for (const f of factsOf(i)) expect(Object.keys(GLYPHS)).toContain(f.sign)
  const card = cardMarkup(dull({ loud: 0.6 }), { next: 1, size: 'large' })
  expect(card).toContain('>loud<')
  expect(card).not.toContain('>bright<')
})

test('what wears the sign of a weight opens a gate that wants one', () => {
  // (The plate's own measure: nine tenths of a unit of mass.)
  expect(factsOf(dull({ width: 1, height: 1, shape: 'box', points: [], density: 0.8 })).map(f => f.sign)).toEqual([])
  expect(factsOf(dull({ width: 1, height: 1, shape: 'box', points: [], density: 0.95 })).map(f => f.sign)).toEqual(['heavy'])
})

test('it tells what the elements make of it, and what it says of itself', () => {
  const card = cardMarkup({ ...PANEL.toaster, quip: 'Toast or be toast.', take: 'a grim army toaster' }, { next: 1, size: 'large' })
  for (const s of ['Flaming Cosy', 'Soggy Sparkbox', 'Toast or be toast.', 'a grim army toaster']) expect(card).toContain(s)
  expect(cardAlt(PANEL.toaster)).toContain('Flaming Cosy')
  expect(cardAlt(PANEL.toaster)).toContain(PANEL.toaster.power.name)
})

test('what it says stays within its picture, shouted or not', () => {
  const said = (quip: string) => {
    const card = cardMarkup({ ...PANEL.toaster, quip }, { next: 1, size: 'large' })

    return [...card.matchAll(/text-anchor="middle" font-style="italic">([^<]+)</g)].map(m => m[1]!)
  }
  // (Capitals are half as wide again as small letters: this one is as long as the other, and wider.)
  expect(said('Toast or be toast, my friends.')).toHaveLength(1)
  const shouted = said('WHO PUT ME IN WITH THE PEAS?!')
  expect(shouted).toHaveLength(2)
  expect(shouted.join(' ')).toBe('“WHO PUT ME IN WITH THE PEAS?!”')
  // Two lines are as even as they can be, no word left alone on the second.
  expect(said('Lost my other half. Gained a hot tub.')).toEqual(['“Lost my other half.', 'Gained a hot tub.”'])
  for (const line of said('ABSOLUTELY EVERYTHING IS COMPLETELY FINE HERE, THANK YOU VERY MUCH INDEED')) expect(line.replace(/[^A-Z]/g, '').length * 0.68 * 9.8).toBeLessThan(170)
})

test('letters as wide as they are high are given their width', () => {
  const name = '夜空を飛ぶ巨大なグランドピアノの亡霊の物語集'
  const powers = { name, power: { ...PANEL.toaster.power, name }, second: { ...PANEL.toaster.second!, power: { ...PANEL.toaster.second!.power, name } } }
  for (const size of ['large', 'small'] as const) {
    const card = cardMarkup({ ...PANEL.toaster, ...powers, quip: name.repeat(3).slice(0, 60) }, { next: 1, size })
    const wide = Number(/viewBox="0 0 (\d+)/.exec(card)?.[1])
    const seen = [...card.matchAll(/<text x="([-\d.]+)" y="[-\d.]+" font-size="([\d.]+)"([^>]*)>([^<]*[ぁ-ん][^<]*)</g)]
    expect(seen.length).toBeGreaterThanOrEqual(size === 'large' ? 4 : 2)
    for (const [, x, high, extra, words] of seen) {
      const run = words!.length * Number(high)
      const from = extra!.includes('middle') ? Number(x) - run / 2 : Number(x)
      expect(from).toBeGreaterThanOrEqual(0)
      expect(from + run).toBeLessThanOrEqual(wide)
    }
  }
})

test('what is too long for its line is cut after a word, not in the middle of one', () => {
  const take = 'jittery 1983 arcade cabinet cat, half glitched from fur into chunky neon pixels, sweating at the seams of its screen'
  expect(cardMarkup({ ...PANEL.toaster, take }, { next: 1, size: 'large' })).toContain('into chunky neon pixels…<')
})

test('names are cut to fit, and are words and never markup', () => {
  const odd = { ...PANEL.cat, name: 'The <b>"Most" & Longest Name Of All Of Them', quip: '<script>1</script>'.repeat(6), take: '"><img>'.repeat(20), turns: { hot: { name: '<i>x</i>'.repeat(9), scale: 1, density: 1, move: 'none' as const } } }
  for (const size of ['large', 'small'] as const) {
    const card = cardMarkup(odd, { next: 1, size })
    sound(card)
    expect(card).not.toMatch(/<(b|script|img|i)>/)
    expect(card).toContain('…')
  }
  sound(easelMarkup({ prompt: '<svg onload="x">', sketch: null, art: '', ages: [], done: 0, from: 0 }))
})

test('the easel shows what is known so far: the words typed, then the name and powers, then the drawing', () => {
  const at = (over: Partial<Parameters<typeof easelMarkup>[0]>) => easelMarkup({ prompt: 'a sock', sketch: null, art: '', ages: [], done: 0, from: 0, ...over })
  const start = at({})
  expect(start).toContain('a sock')
  const named = at({ sketch: { name: 'Widowed Sock', quip: '', powers: [{ move: 'lift', name: 'Zero-G Sorrow' }], item: null } })
  expect(named).toContain('Widowed Sock')
  expect(named).toContain('Zero-G Sorrow')
  expect(named).toContain(MOVE_WORDS.lift)
  const art = sanitizeArt(ART, '#f09a3e', 0.8, 0.9)
  const drawn = at({ sketch: { name: 'Widowed Sock', quip: '', powers: [], item: { ...PANEL.sock, name: 'Widowed Sock', width: 0.8, height: 0.9 } }, art, ages: [5, 5, 5] })
  expect(drawn).toContain('#336699')
  for (const svg of [start, named, drawn]) sound(svg)
})

test('a shape just drawn is white-hot and cools to its color; one drawn before stays as it is', () => {
  const art = sanitizeArt(ART, '#f09a3e', 0.8, 0.9)
  expect(leavesIn(art)).toBe(3)
  const sketch = { name: 'Cat', quip: '', powers: [], item: { ...PANEL.cat, width: 0.8, height: 0.9 } }
  const cooling = (ages: number[]) => (easelMarkup({ prompt: 'x', sketch, art, ages, done: 0.5, from: 0.4 }).match(/attributeName="fill"/g) ?? []).length
  // (A shape filled with a gradient only fades in: a color cannot turn into one.)
  expect(cooling([9, 9, 9])).toBe(0)
  expect(cooling([9, 9, 0.1])).toBe(1)
  expect(cooling([9, 0.1, 0.1])).toBe(2)
  expect(cooling([0, 0, 0])).toBe(2)
  // It takes up its cooling where the picture before had it.
  expect(easelMarkup({ prompt: 'x', sketch, art, ages: [9, 9, 0.3], done: 0.5, from: 0.4 })).toContain('begin="-0.3s"')
  // And it keeps how see-through it is.
  expect(easelMarkup({ prompt: 'x', sketch, art, ages: [9, 0.05, 9], done: 0.5, from: 0.4 })).toMatch(/attributeName="opacity" values="0;0?\.8"/)
})

test('every picture of a reply as it comes in is whole, and none is too big to show', () => {
  const reply = `{"name":"Widowed Sock","take":"a sock in mourning","quip":"Oh, Lefty!","powers":[{"move":"lift","name":"Zero-G Sorrow","strength":0.5},{"move":"tornado","name":"Final Spin","strength":0.6}],"loud":0.05,"bright":0.4,"wind":0.55,"lure":-0.5,"after":"flap","turns":{"hot":{"name":"Blazing Widow"}},"width":0.8,"height":0.9,"density":0.2,"friction":0.8,"bounce":0.2,"color":"#8d7cf0","shape":"box","points":[],"matter":{"burns":0.8,"hard":0.05},"traits":["floaty"]}\n${ART}`
  for (let n = 0; n <= reply.length; n += 11) {
    const text = reply.slice(0, n)
    const sketch = sketchOf(text, 'a sock', 'id')
    const art = sketch?.item ? partialArt(text, sketch.item) : ''
    const svg = easelMarkup({ prompt: 'a sock', sketch, art, ages: [], done: n / reply.length, from: 0 })
    sound(svg)
    expect(svg.length).toBeLessThan(30_000)
  }
  const item = parseItem(reply, 'a sock', 'id')!
  sound(cardMarkup(item, { next: 1, size: 'large' }))
  expect(cardMarkup({ ...item, art: 'x'.repeat(9500) }, { next: 1, size: 'large' }).length).toBeLessThan(30_000)
})

test('the card has a place in every pane: clear of the bar along the top, the sling and the level, or it is not shown', () => {
  for (const [cols, rows] of [[96, 40], [118, 26], [160, 24], [60, 40], [72, 18], [200, 30], [40, 12]] as const) {
    const { W, H, view } = pictureSize(cols, rows)
    const m = W / (view.x1 - view.x0)
    const px = (x: number) => (x - view.x0) * m
    const py = (y: number) => (view.y1 - y) * m
    for (const size of ['large', 'small'] as const) {
      const at = cardSpot(W, H, view, size)
      if (!at) continue
      const [x1, y1] = [at.x + at.w, at.y + at.h]
      expect(at.x >= 0 && x1 <= W && y1 <= H).toBe(true)
      expect(at.y).toBeGreaterThan((36 * view.k * m) / 40)
      // Over the level, or left of it and over the sling with something in it.
      expect(y1 <= py(9.6) || (x1 <= px(10.4) && y1 <= py(3.8))).toBe(true)
    }
  }
  // The usual panes have room for both.
  for (const [cols, rows] of [[96, 40], [118, 26], [160, 24]] as const) {
    const { W, H, view } = pictureSize(cols, rows)
    expect(cardSpot(W, H, view, 'large')!.w).toBeGreaterThan(330)
    expect(cardSpot(W, H, view, 'small')!.w).toBeGreaterThan(200)
  }
})

test('words are cut short between letters, never through one', () => {
  // Pictures take two of the units a string is counted in: cut at an odd one, half of one is left, and no picture with that in it can be drawn.
  for (const lead of ['', 'a']) {
    const name = lead + '🎹'.repeat(40)
    const powers = { name, power: { ...PANEL.toaster.power, name }, second: { ...PANEL.toaster.second!, power: { ...PANEL.toaster.second!.power, name } } }
    for (const size of ['large', 'small'] as const) {
      const card = cardMarkup({ ...PANEL.toaster, ...powers, quip: name }, { next: 1, size })
      expect(card).toContain('🎹')
      expect(card).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/)
    }
  }
})
