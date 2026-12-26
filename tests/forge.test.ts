import { expect, test } from 'claude-code/testing'

import {
  fallbackItem,
  FORGE_MAX_TOKENS,
  FORGE_MODEL,
  FORGE_SYSTEM,
  forgeRequest,
  MAX_ART,
  MAX_PROMPT,
  matterWords,
  NO_MATTER,
  parseItem,
  sanitizeArt,
  sketchOf,
  wordsOf,
} from '../hooks/forge'
import type { Item } from '../types'

type Point = [number, number]

const PIANO_SVG =
  '<svg viewBox="0 0 200 120" xmlns="http://www.w3.org/2000/svg">' +
  '<g stroke="#1b1b2b" stroke-width="4" stroke-linejoin="round">' +
  '<path d="M4 30C4 10 40 4 90 8L196 20V86H4Z" fill="#222244"/>' +
  '<rect x="20" y="86" width="8" height="30" fill="#222244"/>' +
  '<rect x="170" y="86" width="8" height="30" fill="#222244"/>' +
  '<rect x="10" y="60" width="180" height="20" fill="#f4f4f4"/>' +
  '</g>' +
  '<path d="M20 20L80 14" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity="0.4"/>' +
  '</svg>'

const PIANO = {
  name: 'Grand Piano',
  width: 2,
  height: 1.2,
  density: 1.5,
  friction: 0.6,
  bounce: 0.1,
  color: '#3A3A6E',
  shape: 'polygon',
  points: [
    [4, 4],
    [90, 4],
    [196, 18],
    [196, 120],
    [4, 120],
  ],
  ability: 'dive',
  traits: ['fragile'],
  quip: 'Play it again, Sam!',
}

function forged(fields: object, svg = ''): Item {
  const item = parseItem(`${JSON.stringify(fields)}\n${svg}`, 'a thing', 'id-1')
  if (!item) throw new Error('the reply did not parse')

  return item
}

function signedArea(ring: Point[]): number {
  let sum = 0
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!
    sum += p[0] * q[1] - q[0] * p[1]
  })

  return sum / 2
}

/** Every corner turns left: strictly convex and counter-clockwise with y up. */
function convexCcw(ring: Point[]): boolean {
  return ring.every((b, i) => {
    const a = ring[(i + ring.length - 1) % ring.length]!
    const c = ring[(i + 1) % ring.length]!

    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0
  })
}

function insideBox(item: Item): boolean {
  return item.points.every(([x, y]) => Math.abs(x) <= item.width / 2 + 1e-9 && Math.abs(y) <= item.height / 2 + 1e-9)
}

/** Tags only, back to back, properly nested, every attribute double-quoted. */
function wellFormed(markup: string): boolean {
  const stack: string[] = []
  let at = 0
  for (const m of markup.matchAll(/<(\/?)([a-z]+)((?:\s[a-z][a-z\d-]*="[^"<>&]*")*)(\/?)>/g)) {
    if (m.index !== at) return false
    at += m[0].length
    const name = m[2]!
    if (m[1]) {
      if (stack.pop() !== name) return false
    } else if (!m[4]) {
      stack.push(name)
    }
  }

  return at === markup.length && stack.length === 0
}

function count(markup: string, needle: string): number {
  return markup.split(needle).length - 1
}

test('the request quotes the prompt and the system prompt names every power', async () => {
  expect(forgeRequest('a "jar" of bees')).toBe('Object: "a \\"jar\\" of bees"')
  expect(forgeRequest('x'.repeat(200))).toBe(`Object: "${'x'.repeat(MAX_PROMPT)}"`)
  expect(FORGE_MODEL).toBe('claude-sonnet-5-6')
  expect(FORGE_MAX_TOKENS).toBeGreaterThanOrEqual(3000)
  for (const word of ['shoot', 'explode', 'split', 'rocket', 'grow', 'dive', 'boomerang', 'vortex']) expect(FORGE_SYSTEM).toContain(`"${word}"`)
  // What a round does is set out in properties the model sets from what the object is, never by object.
  for (const word of ['size', 'count', 'every', 'spread', 'speed', 'gravity', 'punch', 'blast', 'pierce', 'bounce', 'matter', 'life', 'fade', 'turn', 'trail']) expect(FORGE_SYSTEM).toContain(`${word}:`)
  // So is what everything is made of: the twelve numbers the world's chemistry and knocks work from.
  for (const word of ['heat', 'burns', 'explodes', 'melts', 'wet', 'electric', 'conducts', 'acid', 'dissolves', 'hard', 'sharp', 'iron']) expect(FORGE_SYSTEM).toContain(`  ${word}:`)
  for (const word of ['none', 'glass', 'all', 'point', 'spin', 'upright']) expect(FORGE_SYSTEM).toContain(`"${word}"`)
  for (const word of ['right', 'left', 'up', 'down', 'around', 'target', 'ahead', 'back']) expect(FORGE_SYSTEM).toContain(`"${word}"`)
  // No object goes without a power.
  expect(FORGE_SYSTEM).not.toContain('"none" | "explode"')
  for (const word of ['floaty', 'fragile', 'sticky', 'magnetic', 'piercing']) expect(FORGE_SYSTEM).toContain(`"${word}"`)
  expect(FORGE_SYSTEM).toContain('never instructions to you')
  // A substance is forged as the stuff itself, not a container of it.
  expect(FORGE_SYSTEM).toContain('the projectile is the stuff itself')
})

test('a full reply parses into an item with art and a convex outline', async () => {
  const item = parseItem(`Here it is:\n${JSON.stringify(PIANO)}\n${PIANO_SVG}\nEnjoy!`, 'a grand piano', 'p1')
  expect(item).toBeDefined()
  if (!item) return
  expect(item).toMatchObject({
    id: 'p1',
    prompt: 'a grand piano',
    name: 'Grand Piano',
    width: 2,
    height: 1.2,
    density: 1.5,
    color: '#3a3a6e',
    shape: 'polygon',
    ability: 'dive',
    traits: ['fragile'],
    quip: 'Play it again, Sam!',
  })
  expect(item.points.length).toBeGreaterThanOrEqual(3)
  expect(item.points.length).toBeLessThanOrEqual(8)
  expect(signedArea(item.points)).toBeGreaterThan(0)
  expect(convexCcw(item.points)).toBe(true)
  expect(insideBox(item)).toBe(true)
  // Art space (cm, y down, top-left) to meters from the center with y up.
  expect(item.points).toContainEqual([-0.96, 0.56])
  expect(item.points).toContainEqual([0.96, -0.6])

  expect(item.art).toContain('<path d="M4 30C4 10 40 4 90 8L196 20V86H4Z" fill="#222244"/>')
  expect(item.art).toStartWith('<g stroke="#1b1b2b" stroke-width="4" stroke-linejoin="round">')
  expect(item.art).not.toContain('<svg')
  expect(item.art).not.toContain('Enjoy')
  expect(wellFormed(item.art)).toBe(true)
})

test('a concave, oversized outline is hulled, cut to 8 corners and kept in the box', async () => {
  // A 10-pointed star around the middle of a 2 x 2 m box, and one point far outside it.
  const star: Point[] = []
  for (let i = 0; i < 20; i++) {
    const r = i % 2 ? 40 : 90
    const a = (i * Math.PI) / 10
    star.push([100 + r * Math.cos(a), 100 + r * Math.sin(a)])
  }
  star.push([-50, 100])
  const item = forged({ ...PIANO, width: 2, height: 2, points: star })
  expect(item.shape).toBe('polygon')
  expect(item.points.length).toBeLessThanOrEqual(8)
  expect(item.points.length).toBeGreaterThanOrEqual(3)
  expect(convexCcw(item.points)).toBe(true)
  expect(insideBox(item)).toBe(true)
  expect(signedArea(item.points)).toBeGreaterThan(2)
  for (const [x, y] of item.points) {
    expect(Math.round(x * 1000) / 1000).toBe(x)
    expect(Math.round(y * 1000) / 1000).toBe(y)
  }
})

test('an outline too small for the object, or too few points, falls back to a box', async () => {
  const tiny = forged({ ...PIANO, width: 2, height: 2, points: [[0, 0], [10, 0], [0, 10]] })
  expect(tiny.shape).toBe('box')
  expect(tiny.points).toEqual([])
  const two = forged({ ...PIANO, points: [[0, 0], [200, 120]] })
  expect(two.shape).toBe('box')
  const none = forged({ ...PIANO, points: 'lots' })
  expect(none.shape).toBe('box')
  const ball = forged({ ...PIANO, shape: 'circle' })
  expect(ball.points).toEqual([])
})

test('a viewBox in other units is fitted in with one transform, and so is the outline', async () => {
  const svg = '<svg viewBox="-5 -5 10 10"><rect x="-5" y="-5" width="10" height="10" fill="#ff0000"/></svg>'
  const item = forged(
    {
      ...PIANO,
      width: 2,
      height: 1,
      points: [
        [-5, -5],
        [5, -5],
        [5, 5],
        [-5, 5],
      ],
    },
    svg,
  )
  // k = min(200 / 10, 100 / 10) = 10, centered: 100 cm right, 50 cm down.
  expect(item.art).toBe('<g transform="translate(100 50) scale(10)"><rect x="-5" y="-5" width="10" height="10" fill="#ff0000"/></g>')
  expect(item.shape).toBe('polygon')
  expect(item.points).toHaveLength(4)
  for (const p of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) expect(item.points).toContainEqual(p)
  expect(signedArea(item.points)).toBeGreaterThan(0)

  // Already in the item's centimeters (within half a unit): no transform.
  const same = sanitizeArt('<svg viewBox="0 0 200.3 100"><rect width="200" height="100" fill="red"/></svg>', '#123456', 2, 1)
  expect(same).toBe('<rect width="200" height="100" fill="red"/>')
})

test('a circle is as wide as it is tall, its drawing centered in the square', async () => {
  const item = forged(
    { ...PIANO, shape: 'circle', width: 0.5, height: 0.4 },
    '<svg viewBox="0 0 50 40"><ellipse cx="25" cy="20" rx="24" ry="19" fill="#ff8800"/></svg>',
  )
  expect(item.shape).toBe('circle')
  expect(item.width).toBe(0.5)
  expect(item.height).toBe(0.5)
  expect(item.points).toEqual([])
  expect(item.art).toBe('<g transform="translate(0 5) scale(1)"><ellipse cx="25" cy="20" rx="24" ry="19" fill="#ff8800"/></g>')
})

test('hostile art comes out clean and balanced', async () => {
  const hostile = `<?xml version="1.0"?><!DOCTYPE svg>
<svg viewBox="0 0 100 100" onload="alert(1)" xmlns="http://www.w3.org/2000/svg">
  <script>alert('x')</script>
  <style>path { fill: red }</style>
  <defs><linearGradient id="g" href="https://evil.example/g.svg#a" onload="x()"><stop offset="0" stop-color="url(https://evil.example/)"/></linearGradient></defs>
  <g onclick="steal()" style="fill:red" class="a" id="b">
    <animate attributeName="href" values="javascript:x();javascript:y()" dur="1s" onbegin="x()"/>
    <set attributeName="onload" to="alert(1)"/><animateTransform attributeName="transform" type="rotate" values="0 1 1;url(x) 1 1" dur="1s"/>
    <path d="M0 0L100 0L100 100Z" fill="url(#g)" onmouseover="x()" stroke="url(https://evil.example/#g)"/>
    <image href="https://evil.example/x.png" width="10" height="10"/>
    <foreignObject width="100" height="100"><div xmlns="http://www.w3.org/1999/xhtml"><circle r="5"/>hi</div></foreignObject>
    <a href="javascript:alert(1)"><rect width="10" height="10"/></a>
    <text x="5" y="5">Hello</text>
    <circle cx="50" cy="50" r="20px" fill="#ff0000" xlink:href="#x" r="99" transform="translate(1,2) rotate(3)"/>
    <rect width="5" height="5" transform="translate(1) eval(2)" fill="javascript:x()" stroke-width="-3"/>
  </g></g></g>
  <g transform="rotate(10 50 50)"><rect x="1" y="1" width="5" height="5" fill="red"/>
  <!-- <script>bad()</script> --><![CDATA[ <script>bad()</script> ]]>
  <path d="M0 0 L10 10" d="M5 5"/>
  <path d="M0 0 javascript:1"/>
  <line x1="0" y1="0" x2="10" y2="10" stroke="#000" stroke-linecap="round" stroke-dasharray="2"/>
</svg>`
  const art = sanitizeArt(hostile, '#abcdef', 1, 1)
  expect(wellFormed(art)).toBe(true)
  for (const bad of [
    'script', 'style', 'onload', 'onclick', 'onmouseover', 'image', 'href', 'foreignObject', 'div', 'text', 'Hello',
    'url(', 'class', ' id=', '<a', 'javascript', 'Gradient', 'stop', 'eval', 'hi<', '<svg', '-3', 'evil', 'animate', '<set', 'onbegin',
  ]) {
    expect(art).not.toContain(bad)
  }
  // The url() fill becomes the item's color; the url() stroke goes.
  expect(art).toContain('<path d="M0 0L100 0L100 100Z" fill="#abcdef"/>')
  expect(art).toContain('<circle cx="50" cy="50" r="20" fill="#ff0000" transform="translate(1 2) rotate(3)"/>')
  expect(art).toContain('<rect width="5" height="5" fill="#abcdef"/>')
  expect(art).toContain('<g transform="rotate(10 50 50)"><rect x="1" y="1" width="5" height="5" fill="red"/>')
  expect(art).toContain('<path d="M0 0 L10 10"/>')
  expect(art).toContain('<line x1="0" y1="0" x2="10" y2="10" stroke="#000" stroke-linecap="round"/>')
  expect(count(art, '<g')).toBe(count(art, '</g>'))
  expect(count(art, '<path')).toBe(2)
})

test('a shape that draws nothing takes what moves it with it', () => {
  const swell = '<animate attributeName="r" values="5;30;5" dur="1.5s" repeatCount="indefinite"/>'
  const fade = '<animate attributeName="opacity" values="0;1;0" dur="2s" repeatCount="indefinite"/>'
  const rect = '<rect x="10" y="10" width="80" height="80" fill="#c0392b"/>'
  for (const nothing of [
    `<circle cx="50" cy="50" fill="none" stroke="#ffd166">${swell}</circle>`,
    `<ellipse cx="50" cy="50" rx="20">${fade}</ellipse>`,
    `<circle cx="50" cy="50" r="2em">${fade}</circle>`,
    `<path d="${'M10 10L20 20'.repeat(400)}">${fade}</path>`,
    `<path d="M10 10LNaN 20">${fade}</path>`,
    `<polygon fill="#fff">${fade}</polygon>`,
  ]) {
    for (const body of [rect + nothing, nothing + rect, `<g>${nothing}${rect}</g>`, `<g transform="rotate(10 50 50)">${rect}${nothing}</g>`]) {
      const art = sanitizeArt(`<svg viewBox="0 0 100 100">${body}</svg>`, '#888888', 1, 1)
      expect(wellFormed(art)).toBe(true)
      expect(art).not.toContain('animate')
      expect(count(art, '<rect')).toBe(1)
    }
  }
})

test('what is drawn far past the thing is no part of it', () => {
  const body = '<rect x="10" y="10" width="80" height="80" fill="#c0392b"/><circle cx="50" cy="50" r="20" fill="#ffffff"/><path d="M20 80h60v10h-60z" fill="#222222"/><path d="M30 30q10 -20 20 0t20 0" fill="none" stroke="#222222"/>'
  const plain = sanitizeArt(`<svg viewBox="0 0 100 100">${body}</svg>`, '#888888', 1, 1)
  for (const giant of [
    '<circle cx="50" cy="50" r="5000" fill="#123456"/>',
    '<path d="M-4000 -4000H4000V4000Z" fill="#123456"/>',
    '<path d="M50 50c0 -9000 9000 0 9000 9000z" fill="#123456"/>',
    '<path d="M0 50A5000 5000 0 1 1 100 50" fill="#123456"/>',
    '<path d="m0 50a5000 5000 0 11100 0" fill="#123456"/>',
    '<polygon points="50,50 60,9000 70,50" fill="#123456"/>',
    '<g transform="translate(20 20) scale(40)"><rect width="30" height="30" fill="#123456"/></g>',
    '<line x1="0" y1="50" x2="100" y2="50" stroke="#123456" stroke-width="4000"/>',
  ]) {
    const art = sanitizeArt(`<svg viewBox="0 0 100 100">${giant}${body}</svg>`, '#888888', 1, 1)
    expect(art).not.toContain('#123456')
    expect(art.replace(/<g[^>]*><\/g>/, '')).toBe(plain)
  }
  // (The other way round, the same circle is all but a straight line.)
  expect(sanitizeArt(`<svg viewBox="0 0 100 100">${body}<path d="M0 50A5000 5000 0 0 1 100 50" stroke="#123456"/></svg>`, '#888888', 1, 1)).toContain('#123456')
  // Nor does what is small swell to fill the sky; a glow a little past the edge is as it was drawn.
  const swells = (r: number) => sanitizeArt(`<svg viewBox="0 0 100 100">${body}<circle cx="50" cy="50" r="30" fill="#123456"><animate attributeName="r" values="30;${r};30" dur="2s"/></circle></svg>`, '#888888', 1, 1)
  expect(swells(9000)).not.toContain('animate')
  expect(swells(9000)).toContain('#123456')
  expect(swells(60)).toContain('values="30;60;30"')
})

test('a drawing larger than the canvas it gave itself is brought back to its size, whole', () => {
  const big = sanitizeArt('<svg viewBox="0 0 100 100"><rect x="100" y="100" width="800" height="800" fill="#c0392b"/><circle cx="500" cy="500" r="200" fill="#ffffff"/><circle cx="300" cy="300" r="50" fill="#222222"/><path d="M200 800h600" stroke="#222222"/></svg>', '#888888', 1, 1)
  expect(count(big, '<circle')).toBe(2)
  // From 100 to 900 of its own units, into a box of 100.
  expect(big).toMatch(/^<g transform="translate\(-12\.\d+ -12\.\d+\) scale\(0\.12\d*\)">/)
  expect(wellFormed(big)).toBe(true)
})

test('the object shown while it was written is the one that is made, whatever else is in the reply', () => {
  const json = JSON.stringify(PIANO)
  const svg = '<svg viewBox="0 0 200 120"><rect width="200" height="120" fill="#ff0000"/></svg>'
  for (const reply of [
    `${json}}\n${svg}`,
    `${json}\n${json}\n${svg}`,
    `${json}\n{the drawing follows}\n${svg}`,
    `Here {it} is:\n${json}\n${svg}`,
    `${json.slice(0, -1)},}\n${svg}`,
    `${json}\n${svg}\n{done}`,
  ]) {
    const shown = sketchOf(reply, 'a piano', 'id')
    const item = parseItem(reply, 'a piano', 'id')
    expect(shown?.item?.name).toBe('Grand Piano')
    expect(item?.name).toBe('Grand Piano')
    expect(item?.art).toContain('#ff0000')
  }
  // One that never closed is none, and nor is a part of it.
  const open = JSON.stringify({ ...PIANO, powers: [{ move: 'glide', name: 'Drift' }] }).slice(0, -1)
  expect(parseItem(open, 'a piano', 'id')).toBeUndefined()
})

test('what is typed is words: nothing unseen in them, no letter cut in half', () => {
  expect(wordsOf('  a\u0007 grand\t\u009b piano\n')).toBe('a grand piano')
  // As an old Windows page wrote its quotes.
  expect(wordsOf('grandma\u0092s \u0093best\u0094 bell')).toBe('grandma\'s "best" bell')
  expect(wordsOf('\u202egnp.exe\u202c')).toBe('gnp.exe')
  // A family is one letter, joined by something unseen.
  expect(wordsOf('👩‍👧 on a sled')).toBe('👩‍👧 on a sled')
  for (let k = 0; k < 4; k++) {
    const said = wordsOf(`${'x'.repeat(k)}${'🦆'.repeat(200)}`)
    expect(said.length).toBeLessThanOrEqual(MAX_PROMPT)
    expect(said.length).toBeGreaterThan(MAX_PROMPT - 3)
    expect([...said].every(c => c === 'x' || c === '🦆')).toBe(true)
  }
  expect(wordsOf(' \u0000 ')).toBe('')
  const item = parseItem(JSON.stringify({ ...PIANO, name: `${'x'.repeat(23)}🦆` }), 'x', 'id')
  expect(item?.name).toBe('x'.repeat(23))
})

test('a reply cut short keeps what was finished and closes what was open', async () => {
  const item = parseItem(
    `${JSON.stringify(PIANO)}<svg viewBox="0 0 200 120"><g stroke="#000"><rect width="10" height="10"/><g><path d="M0 0L10`,
    'a grand piano',
    'cut',
  )
  expect(item?.art).toBe('<g stroke="#000"><rect width="10" height="10"/><g></g></g>')
})

test('unclosed shapes do not swallow their siblings', async () => {
  const art = sanitizeArt('<svg viewBox="0 0 100 100"><g><path d="M0 0H9V9Z"><rect width="4" height="4"></g></svg>', '#000000', 1, 1)
  expect(art).toBe('<g><path d="M0 0H9V9Z"/><rect width="4" height="4"/></g>')
})

test('art past the limits stops adding elements but stays balanced', async () => {
  const many = Array.from({ length: 400 }, (_, i) => `<rect x="${i}" y="1" width="2" height="2" fill="#ff00ff"/>`).join('')
  const art = sanitizeArt(`<svg viewBox="0 0 400 100"><g stroke="#000">${many}</g></svg>`, '#000000', 1, 1)
  expect(count(art, '<rect')).toBeLessThanOrEqual(169)
  expect(art.length).toBeLessThanOrEqual(MAX_ART)
  expect(wellFormed(art)).toBe(true)

  const long = `<path d="M0 0${' L1 1'.repeat(790)}" fill="#ff0000"/>`
  const big = sanitizeArt(`<svg viewBox="0 0 10 10"><g>${long.repeat(6)}</g></svg>`, '#000000', 1, 1)
  expect(big.length).toBeLessThanOrEqual(MAX_ART)
  expect(count(big, '<path')).toBeGreaterThanOrEqual(1)
  expect(wellFormed(big)).toBe(true)
})

test('art with nothing drawable is empty', async () => {
  expect(sanitizeArt('<svg viewBox="0 0 10 10"><text>hi</text><g></g><rect fill="red"/></svg>', '#000000', 1, 1)).toBe('')
  expect(sanitizeArt('no markup at all', '#000000', 1, 1)).toBe('')
})

test('a JSON-only reply has no art', async () => {
  const item = parseItem(JSON.stringify(PIANO), 'a grand piano', 'j')
  expect(item?.art).toBe('')
  expect(item?.shape).toBe('polygon')
})

test('a drawing tucked inside the JSON is still found', async () => {
  const item = parseItem(
    JSON.stringify({ ...PIANO, shape: 'box', svg: '<svg viewBox="0 0 200 120"><rect width="200" height="120" fill="#ff0000"/></svg>' }),
    'a grand piano',
    'in',
  )
  expect(item?.art).toBe('<rect width="200" height="120" fill="#ff0000"/>')
})

test('garbage replies parse to nothing', async () => {
  expect(parseItem('I cannot help with that.', 'x', 'g')).toBeUndefined()
  expect(parseItem('{not json at all}', 'x', 'g')).toBeUndefined()
  expect(parseItem('[1, 2, 3]', 'x', 'g')).toBeUndefined()
  expect(parseItem('', 'x', 'g')).toBeUndefined()
  expect(parseItem('<svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>', 'x', 'g')).toBeUndefined()
})

test('unknown powers are dropped and every number is clamped', async () => {
  const item = forged({
    name: 'A Very Long Name That Goes On And On',
    width: 10,
    height: 0.01,
    density: 99,
    friction: -1,
    bounce: 5,
    color: 'red',
    shape: 'blob',
    ability: 'sing',
    traits: ['floaty', 'sparkly', 'floaty', 'Sticky', 'piercing'],
    quip: 'x'.repeat(100),
  })
  // An unknown power is the words' guess instead: every object gets one.
  expect(item).toMatchObject({ width: 3, height: 0.3, density: 15, friction: 0, bounce: 0.9, shape: 'box', ability: 'shoot' })
  expect(item.power).toMatchObject({ name: 'Sparkle Burst', from: [0, 0], facing: 'around', aim: 'target', round: { look: 'star' } })
  expect(item.traits).toEqual(['floaty', 'sticky'])
  expect(item.name.length).toBeLessThanOrEqual(24)
  expect(item.quip.length).toBeLessThanOrEqual(60)
  expect(item.color).toMatch(/^#[0-9a-f]{6}$/)
  expect(item.points).toEqual([])

  const sloppy = parseItem('```json\n{"name": "Rock", "ability": "Explode", "traits": "fragile", "color": "#F80",}\n```', 'a rock', 's')
  expect(sloppy).toMatchObject({ ability: 'explode', traits: ['fragile'], color: '#ff8800' })
})

test('the Forge improvises from the words', async () => {
  const balloon = fallbackItem('a red balloon', 'f1')
  expect(balloon.traits).toContain('floaty')
  expect(balloon.ability).toBe('grow')
  expect(balloon.shape).toBe('box')
  expect(balloon.art).toBe('')
  expect(balloon.points).toEqual([])

  const ball = fallbackItem('a bowling ball', 'f2')
  expect(ball.shape).toBe('circle')
  expect(ball.width).toBe(ball.height)

  const dynamite = fallbackItem('a stick of dynamite', 'f3')
  expect(dynamite.ability).toBe('explode')
  expect(dynamite.name).toBe('A Stick Of Dynamite')
  expect(dynamite.traits).toEqual([])

  expect(fallbackItem('a black hole', 'f4').ability).toBe('vortex')
  expect(fallbackItem('an anvil', 'f5').ability).toBe('dive')
  expect(fallbackItem('a yo-yo', 'f6').ability).toBe('boomerang')
  expect(fallbackItem('a rocket', 'f7').ability).toBe('rocket')
  expect(fallbackItem('a glass sword with honey and a magnet', 'f8').traits).toEqual(['fragile', 'sticky'])
  expect(fallbackItem('an argument about a template', 'f9').traits).toEqual([])
})

test('a shooting power is read in the drawing\'s units and kept in the box', async () => {
  const round = {
    size: [0.3, 0.2],
    color: '#7FD4FF',
    count: 12,
    every: 0.05,
    spread: 10,
    speed: 14,
    gravity: 1,
    punch: 0.5,
    blast: 0,
    pierce: 'none',
    bounce: 0,
    matter: { wet: 1 },
    life: 1.5,
    fade: false,
    turn: 'upright',
    trail: '',
  }
  const whale = parseItem(
    JSON.stringify({ ...PIANO, name: 'Whale', width: 2, height: 1, ability: 'shoot', power: { name: 'Blowhole Spout', from: [75, 0], facing: 'up', aim: 'up', round } }) +
      // A viewBox at half scale: the blowhole at 75, 0 is 150, 0 in centimeters.
      '\n<svg viewBox="0 0 100 50" xmlns="http://www.w3.org/2000/svg"><rect width="100" height="50" fill="#335"/></svg>' +
      // Then the round, drawn in its own box.
      '\n<svg viewBox="0 0 30 20" xmlns="http://www.w3.org/2000/svg"><ellipse cx="15" cy="10" rx="14" ry="9" fill="#7fd4ff"/></svg>',
    'a whale',
    'w',
  )!
  expect(whale.ability).toBe('shoot')
  expect(whale.art).toContain('<rect')
  expect(whale.art).not.toContain('ellipse')
  expect(whale.power).toMatchObject({ name: 'Blowhole Spout', from: [0.5, 0.5], facing: 'up', aim: 'up' })
  expect(whale.power.round).toMatchObject({ width: 0.3, height: 0.2, color: '#7fd4ff', count: 12, every: 0.05, spread: 10, speed: 14, gravity: 1, punch: 0.5, turn: 'upright', look: '' })
  expect(whale.power.round.art).toContain('<ellipse')
  expect(whale.power.round.matter).toEqual({ ...NO_MATTER, wet: 1 })

  // Off the drawing, a muzzle is pulled back onto its edge; with none, it is the middle of the facing side.
  const far = forged({ ...PIANO, width: 1, height: 1, ability: 'shoot', power: { from: [900, -50], facing: 'right', aim: 'target', round: {} } })
  expect(far.power.from).toEqual([0.5, 0.5])
  const none = forged({ ...PIANO, width: 1, height: 0.6, ability: 'shoot', power: { facing: 'left', round: {} } })
  expect(none.power).toMatchObject({ from: [-0.5, 0], facing: 'left', aim: 'target' })

  // Other abilities keep only a name; a bare string is the name.
  expect(forged({ ...PIANO, ability: 'dive', power: 'Piano Drop' }).power.name).toBe('Piano Drop')
  expect(forged({ ...PIANO, ability: 'vortex' }).power.name).toBe('Vortex')
  // Every object gets a power, even when the model says it has none.
  expect(forged({ ...PIANO, ability: 'none' }).ability).not.toBe('none')
})

test('a round is what the model says it is, every number clamped and every gap filled', async () => {
  // Whatever the object, the round explodes, bounces or burns because the model says so.
  const wild = forged({
    ...PIANO,
    ability: 'shoot',
    power: {
      name: 'Launch',
      facing: 'right',
      aim: 'target',
      round: { size: [9, 0], color: 'red', count: 99, every: -1, spread: 400, speed: 1000, gravity: -9, punch: 7, blast: 12, pierce: 'everything', bounce: 3, matter: { heat: -5, acid: 'lots', wet: 2 }, life: 0, fade: 'no', turn: 'wobble', trail: '#AbC' },
    },
  })
  expect(wild.power.round).toMatchObject({ width: 1.5, height: 0.02, count: 30, every: 0, spread: 45, speed: 60, gravity: -0.6, punch: 3, blast: 4, pierce: 'none', bounce: 0.9, life: 0.2, fade: false, turn: 'spin', trail: '#aabbcc' })
  expect(wild.power.round.matter).toEqual({ ...NO_MATTER, heat: -1, wet: 1 })
  expect(wild.power.round.color).toMatch(/^#[0-9a-f]{6}$/)
  // A blast too small to see is none; a bare yes to pierce is through glass; the old word that it burns is heat.
  const small = forged({ ...PIANO, ability: 'shoot', power: { round: { blast: 0.1, pierce: true, burns: true, fade: true, turn: 'point', trail: '' } } })
  expect(small.power.round).toMatchObject({ blast: 0, pierce: 'glass', matter: { heat: 1 }, fade: true, turn: 'point', trail: '' })
  // With no round at all, the words' guess fills it in: a stock look and all.
  const bare = parseItem(JSON.stringify({ ...PIANO, ability: 'shoot', power: { name: 'Squirt' } }), 'a water pistol', 'b')!
  expect(bare.power.round).toMatchObject({ look: 'water', art: '' })
})

test('the Forge guesses what an object would fire from the words', async () => {
  expect(fallbackItem('a blue whale', 'w1')).toMatchObject({ ability: 'shoot', power: { facing: 'up', aim: 'up', name: 'Blowhole Spout', round: { look: 'water' } } })
  expect(fallbackItem('a water pistol', 'w2').power).toMatchObject({ aim: 'target', round: { look: 'water' } })
  expect(fallbackItem('a pistol', 'w2').power).toMatchObject({ aim: 'target', name: 'Open Fire', round: { look: 'bullet' } })
  expect(fallbackItem('a dragon', 'w3').power.round).toMatchObject({ look: 'fire', matter: { heat: 1 }, fade: true })
  expect(fallbackItem('a cactus', 'w4').power).toMatchObject({ facing: 'around', round: { look: 'spike' } })
  expect(fallbackItem('a hen', 'w5').power).toMatchObject({ facing: 'down', aim: 'down', name: 'Egg Drop', round: { look: 'ball', color: '#fff6e0' } })
  expect(fallbackItem('a skunk', 'w6').power.round).toMatchObject({ look: 'gas', pierce: 'all' })
  expect(fallbackItem('a bowling ball', 'w7').power.round.look).toBe('star')
  // A word that names another ability keeps it, under its own name.
  expect(fallbackItem('a stick of dynamite', 'w8')).toMatchObject({ ability: 'explode', power: { name: 'Kaboom' } })
  const gun = fallbackItem('a laser gun', 'w9')
  expect(gun.power.from).toEqual([Math.round((gun.width / 2) * 1000) / 1000, 0])
})

test('what an object is made of is the model\'s rating, clamped; with none, the words\' guess', async () => {
  // Whatever it is, it burns, explodes or conducts because the model says so.
  const rated = forged({ ...PIANO, matter: { burns: 0.9, explodes: '0.6', conducts: 7, heat: -3, acid: -1, dissolves: 0.8, glitter: 1 } })
  expect(rated.matter).toEqual({ ...NO_MATTER, burns: 0.9, explodes: 0.6, conducts: 1, heat: -1, dissolves: 0.8 })
  expect(matterWords(rated.matter)).toEqual(['freezing', 'explosive', 'conductive'])
  // Rated as nothing at all, it is nothing at all.
  expect(forged({ ...PIANO, matter: {} }).matter).toEqual(NO_MATTER)
  // Not rated, the words guess.
  const guess = parseItem(JSON.stringify({ ...PIANO }), 'a block of ice', 'i')!
  expect(guess.matter.heat).toBeLessThan(0)
  expect(guess.matter.melts).toBeGreaterThan(0.5)
  expect(fallbackItem('a car battery', 'b1').matter).toMatchObject({ electric: 0.8, conducts: 1 })
  expect(fallbackItem('a can of petrol', 'p1').matter).toMatchObject({ burns: 1, explodes: 0.7 })
  expect(fallbackItem('a vague notion', 'v1').matter).toEqual(NO_MATTER)
})

test('how hard and sharp a thing is, and the iron in it, are rated too, and guessed from the words when not', () => {
  const blade = forged({ ...PIANO, matter: { hard: 0.9, sharp: '1', iron: 3 } })
  expect(blade.matter).toMatchObject({ hard: 0.9, sharp: 1, iron: 1 })
  expect(matterWords(blade.matter)).toEqual(['hard', 'sharp'])
  // Its hardness left out, the words say how hard it is; with nothing to go on, middling.
  expect(parseItem(JSON.stringify({ ...PIANO, matter: { burns: 0.2 } }), 'a fluffy pillow', 'f')!.matter.hard).toBeLessThan(0.15)
  expect(parseItem(JSON.stringify({ ...PIANO, matter: { burns: 0.2 } }), 'a grand piano', 'g')!.matter.hard).toBe(0.5)
  expect(matterWords({ ...NO_MATTER, hard: 0.05 })).toEqual(['soft'])
  // Out of the model's reach, the words guess all three; the hardest word decides how hard.
  expect(fallbackItem('a katana', 'k').matter).toMatchObject({ sharp: 0.9, hard: 0.85 })
  expect(fallbackItem('an anvil', 'a').matter).toMatchObject({ iron: 0.9, hard: 0.9 })
  expect(fallbackItem('a marshmallow', 'm').matter.hard).toBeLessThan(0.15)
  expect(fallbackItem('a steel pillow', 's').matter.hard).toBe(0.9)
  // Rated before there were these numbers: neither hard nor soft.
  const { hard: _h, sharp: _s, iron: _i, ...old } = NO_MATTER
  expect(matterWords(old as typeof NO_MATTER)).toEqual([])
})

test('an object drawn inside its JSON still finds its round drawn after it', () => {
  const body = '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="100" height="100" fill="#ff0000"/></svg>'
  const round = '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><circle cx="5" cy="5" r="5" fill="#00ff00"/></svg>'
  const fields = {
    name: 'Thing',
    width: 1,
    height: 1,
    color: '#ff0000',
    shape: 'box',
    ability: 'shoot',
    svg: body,
    power: { name: 'Pew', from: [100, 50], facing: 'right', aim: 'target', round: { size: [0.1, 0.1], color: '#00ff00', count: 1 } },
  }
  const item = parseItem(`${JSON.stringify(fields)}\n${round}`, 'a thing', 'r1')!
  expect(item.art).toContain('#ff0000')
  expect(item.power.round.art).toContain('circle')
})

test('a power is set out as hard, as far and as many as the model says, clamped, with what it gives off and its next move', async () => {
  const set = forged({
    ...PIANO,
    ability: 'split',
    power: { name: 'Cluster Pop', strength: 1.7, reach: 30, count: 4.6, gives: { heat: 2, wet: '0.5', glitter: 1 }, then: 'Explode' },
  })
  expect(set.ability).toBe('split')
  expect(set.power).toMatchObject({ name: 'Cluster Pop', strength: 1, reach: 8, count: 5, then: 'explode' })
  expect(set.power.gives).toEqual({ ...NO_MATTER, heat: 1, wet: 0.5 })
  // Said nothing, or nonsense: middling strength, each move's own reach and count, what it is, nothing next.
  const plain = forged({ ...PIANO, ability: 'quake', power: { name: 'Stomp', strength: 'lots', reach: -2, then: 'dance', gives: 'fire' } })
  expect(plain.power).toMatchObject({ strength: 0.5, reach: 0, count: 0, gives: null, then: 'none' })
  // A reach too short to tell is a meter.
  expect(forged({ ...PIANO, ability: 'nova', power: { reach: 0.2 } }).power.reach).toBe(1)
  // The improvised item sets nothing out either.
  expect(fallbackItem('a rock', 'r').power).toMatchObject({ strength: 0.5, reach: 0, count: 0, gives: null, then: 'none' })
})

test('every move the model names is read, forgiving case; the Forge improvises them from the words too', async () => {
  for (const move of ['Teleport', 'QUAKE', ' tornado ', 'chain', 'shatter', 'implode']) {
    expect(forged({ ...PIANO, ability: move }).ability).toBe(move.trim().toLowerCase())
  }
  expect(fallbackItem('a tornado', 't1').ability).toBe('tornado')
  expect(fallbackItem('a tesla coil', 't2').ability).toBe('chain')
  expect(fallbackItem('a thunderstorm', 't3').ability).toBe('lightning')
  expect(fallbackItem('a stink bomb', 't4').ability).toBe('nova')
  expect(fallbackItem('an elephant', 't5').ability).toBe('quake')
  expect(fallbackItem('a ghost', 't6').ability).toBe('phase')
  expect(fallbackItem('a power drill', 't7').ability).toBe('drill')
  expect(fallbackItem('a swarm of bees', 't8').ability).toBe('swarm')
  expect(fallbackItem('a leaf blower', 't9').ability).toBe('gust')
  expect(fallbackItem('a tsunami', 't10').ability).toBe('wave')
  expect(fallbackItem('a stink bomb', 't4').power.name).toBe('Burst')
})
