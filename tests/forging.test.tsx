// The call to the Forge, through the pane: what comes back, what does not,
// and what is remembered of it.
import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import type { Take } from '../hooks/takes'
import { next } from './kit/wait'

const PANE = {
  plugin: 'prompt-and-destroy',
  component: 'Pane',
  requestId: 'prompt-and-destroy',
  props: { title: 'Prompt & Destroy', isFocused: true, bodyColumns: 100, placement: 'inline', scroll: { offset: 0, bodyRows: 32 }, view: {} },
} as const

const USAGE = { input_tokens: 10, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

function reply(name: string, over: object = {}): string {
  return (
    JSON.stringify({
      name,
      take: `a ${name} with a chipped spout, 1950s enamel`,
      quip: 'Tea is served.',
      powers: [
        { move: 'glide', name: 'Steam Drift' },
        { move: 'nova', name: 'Scald' },
      ],
      loud: 0.4,
      width: 1,
      height: 0.8,
      density: 0.9,
      color: '#3aa0ff',
      shape: 'box',
      matter: { hard: 0.6 },
      ...over,
    }) +
    '\n<svg viewBox="0 0 100 80" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="a"><stop offset="0" stop-color="#9fd0ff"/><stop offset="1" stop-color="#1b5fa8"/></linearGradient></defs><rect x="10" y="20" width="80" height="55" fill="url(#a)"/><circle cx="50" cy="14" r="8" fill="#ffd166"/></svg>'
  )
}


/** The store, and a look into it. */
function kept(on: On): Map<string, unknown> {
  const saved = new Map<string, unknown>()
  on('store.get', (_, e) => ({ value: saved.get(e.key) }))
  on('store.set', (_, e) => {
    saved.set(e.key, e.value)

    return { value: undefined }
  })

  return saved
}

type Ui = { find: (q: { type: string; text?: RegExp; in?: string }) => Promise<{ type: string } | undefined> }

const says = async (ui: Ui, text: RegExp) => (await ui.find({ type: 'Text', text }))?.type === 'Text'

test('an object goes into the sling, is remembered, and the next of its kind is asked to be another', { timeoutMs: 20_000 }, async ($, on) => {
  const store = kept(on)
  const asked: { model: string; effort?: string; prompt: string; maxTokens?: number }[] = []
  on('model.complete', (_, e) => {
    asked.push(e as unknown as (typeof asked)[number])

    return { value: { isAnswered: true, text: reply('Teapot'), usage: USAGE } }
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.resize({ columns: 100, rows: 29, in: 'game' })
  await ui.advance(2000)
  await ui.input({ key: 'prompt', text: 'a teapot' })
  expect(await says(ui, /Last forged: Teapot/)).toBe(true)
  expect(asked[0]).toMatchObject({ model: 'claude-sonnet-5-6', effort: 'low' })
  expect(asked[0]!.prompt).toContain('Rolled for this take')
  expect(asked[0]!.prompt).not.toContain('Takes on this very thing')
  const takes = store.get('takes') as Take[]
  expect(takes).toHaveLength(1)
  expect(takes[0]).toMatchObject({ word: 'a teapot', name: 'Teapot', moves: ['glide', 'nova'] })

  await ui.input({ key: 'prompt', text: 'teapot' })
  expect(asked[1]!.prompt).toContain('Takes on this very thing')
  expect(asked[1]!.prompt).toContain('chipped spout')
  expect((store.get('takes') as Take[]).length).toBe(2)
  await ui.unmount()
})

test('whatever goes wrong with the reply, there is something to fling, and it says so', { timeoutMs: 20_000 }, async ($, on) => {
  const store = kept(on)
  const answers: (() => unknown)[] = [
    () => ({ value: { isAnswered: false, reason: 'api-error', status: 529, error: 'overloaded', usage: USAGE } }),
    () => ({ value: { isAnswered: false, reason: 'empty-reply', usage: USAGE } }),
    () => ({ value: { isAnswered: false, reason: 'aborted', usage: USAGE } }),
    () => ({ value: { isAnswered: true, text: 'I would rather not make that.', usage: USAGE } }),
    () => {
      throw new Error('no such model')
    },
  ]
  let n = 0
  on('model.complete', () => answers[n++]!() as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.resize({ columns: 100, rows: 29, in: 'game' })
  await ui.advance(2000)
  for (const [i, words] of ['a red brick', 'a grey brick', 'a blue brick', 'a green brick', 'a gold brick'].entries()) {
    await ui.input({ key: 'prompt', text: words })
    expect(n).toBe(i + 1)
    expect(await says(ui, new RegExp(`Last forged: ${words}.*improvised`, 'i'))).toBe(true)
  }
  // None of those was a take of the Forge's own.
  expect(store.get('takes') ?? []).toEqual([])
  await ui.unmount()
})

test('a reply cut off in the middle of the drawing is flown as far as it was drawn', { timeoutMs: 20_000 }, async ($, on) => {
  mock.store(on)
  const whole = reply('Teapot')
  on('model.complete', () => ({ value: { isAnswered: true, text: whole.slice(0, whole.indexOf('<circle')), usage: USAGE } }))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.resize({ columns: 100, rows: 26, in: 'game' })
  await ui.advance(2000)
  await ui.input({ key: 'prompt', text: 'a teapot' })
  await ui.advance(400)
  const pictures = (await ui.findAll({ type: 'Svg' })).map(s => String(s.props.source)).join('')
  expect(pictures).toContain('#1b5fa8')
  expect(await says(ui, /Teapot/)).toBe(true)
  await ui.unmount()
})

test('a reply cut off before the object was whole is improvised, not half an object', { timeoutMs: 20_000 }, async ($, on) => {
  const store = kept(on)
  const whole = reply('Teapot')
  on('model.complete', () => ({ value: { isAnswered: true, text: whole.slice(0, whole.indexOf('"loud"')), usage: USAGE } }))
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.resize({ columns: 100, rows: 29, in: 'game' })
  await ui.advance(2000)
  await ui.input({ key: 'prompt', text: 'a brick' })
  expect(await says(ui, /Last forged: A Brick.*improvised/)).toBe(true)
  expect(store.get('takes') ?? []).toEqual([])
  await ui.unmount()
})

test('a newer prompt puts out the older one, which is neither loaded nor remembered', { timeoutMs: 20_000 }, async ($, on) => {
  const store = kept(on)
  let letGo: (() => void) | undefined
  let n = 0
  on('model.complete', async () => {
    if (n++ === 0) {
      await new Promise<void>(r => (letGo = r))

      return { value: { isAnswered: true, text: reply('Slow Teapot'), usage: USAGE } }
    }

    return { value: { isAnswered: true, text: reply('Quick Kettle'), usage: USAGE } }
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.resize({ columns: 100, rows: 29, in: 'game' })
  await ui.advance(2000)
  // (Entered together, as the first would hold the test until it is answered.)
  const first = ui.input({ key: 'prompt', text: 'a slow teapot' })
  while (!letGo) await Promise.resolve()
  await ui.input({ key: 'prompt', text: 'a quick kettle' })
  expect(await says(ui, /Last forged: Quick Kettle/)).toBe(true)
  letGo()
  await first
  expect(await says(ui, /Last forged: Quick Kettle/)).toBe(true)
  expect((store.get('takes') as Take[]).map(t => t.name)).toEqual(['Quick Kettle'])
  await ui.unmount()
})

test('the same words again while they are at work ask for nothing more', { timeoutMs: 20_000 }, async ($, on) => {
  kept(on)
  let asked = 0
  let letGo: (() => void) | undefined
  on('model.complete', async () => {
    asked++
    await new Promise<void>(r => (letGo = r))

    return { value: { isAnswered: true, text: reply('Teapot'), usage: USAGE } }
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.resize({ columns: 100, rows: 29, in: 'game' })
  await ui.advance(200)
  const first = ui.input({ key: 'prompt', text: 'a teapot' })
  while (!letGo) await Promise.resolve()
  // Enter held down, or pressed again to be sure.
  for (let i = 0; i < 5; i++) await ui.input({ key: 'prompt', text: i % 2 ? 'a teapot' : '  a  teapot ' })
  expect(asked).toBe(1)
  letGo()
  await first
  expect(await says(ui, /Last forged: Teapot/)).toBe(true)
  // Once it is made, they ask for another take of it.
  letGo = undefined
  const again = ui.input({ key: 'prompt', text: 'a teapot' })
  while (!letGo) await Promise.resolve()
  ;(letGo as () => void)()
  await again
  expect(asked).toBe(2)
  await ui.unmount()
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`what is pasted with something unseen in it is shown all the same, on the ${surface}`, { timeoutMs: 20_000 }, async ($, on) => {
    kept(on)
    on('model.complete', () => ({ value: { isAnswered: false, reason: 'api-error', status: 529, error: 'overloaded', usage: USAGE } }))
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.resize({ columns: 100, rows: 26, in: 'game' })
    await ui.advance(200)
    await ui.input({ key: 'prompt', text: 'grandma\u0092s\u001b \u009bbell\u0000' })
    await ui.advance(400)
    expect(await says(ui, /Grandma's Bell/)).toBe(true)
    await ui.unmount()
  })
}

test('a forging that a reload cut off is over: the Forge stands idle, not at work for good', { timeoutMs: 20_000 }, async ($, on) => {
  kept(on)
  on('command.register', () => ({ value: { command: 'prompt-and-destroy' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  // What stays of the module from before: only what it had told the session.
  let forge: unknown = { shape: 'forge-4', value: { status: 'forging', id: 'lost', prompt: 'a grand piano' } }
  let version = 1
  on('state.get', (_, e, next) => (e.key === 'forge' ? { value: { value: forge as never, version } } : next(e)))
  on('state.set', (_, e, next) => {
    if (e.key !== 'forge') return next(e)
    forge = e.value

    return { value: { isSet: true, version: ++version } }
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.resize({ columns: 100, rows: 26, in: 'game' })
  expect(await says(ui, /Forging "a grand piano"/)).toBe(true)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await says(ui, /Forging/)).toBe(false)
  expect(await says(ui, /The Forge is idle/)).toBe(true)
  await ui.unmount()
})

type Found = { props: Record<string, unknown> }
type Pane = { findAll: (q: { type: string }) => Promise<Found[]> }

/** The cards the desktop shows, bottom up: `sheet`, the large one of what is being or has been made; `chit`, the small one of what is in hand. */
async function cards(ui: Pane, kind: 'sheet' | 'chit'): Promise<string[]> {
  const size = kind === 'sheet' ? 'viewBox="0 0 400 250"' : 'viewBox="0 0 236 98"'

  return (await ui.findAll({ type: 'Svg' })).map(s => String(s.props.source)).filter(s => s.includes(size))
}

const lit = (card: string | undefined) => /data-power="next"[\s\S]*?font-weight="700">([^<]+)</.exec(card ?? '')?.[1]

test('a thing is drawn on its easel while it is made; its card stands until the sling is drawn back, then a small one goes with it', { timeoutMs: 20_000 }, async ($, on) => {
  mock.store(on)
  const clock = mock.clock(on)
  let letGo: (() => void) | undefined
  on('model.complete', async () => {
    await new Promise<void>(r => (letGo = r))

    return { value: { isAnswered: true, text: reply('Teapot'), usage: USAGE } }
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.resize({ columns: 100, rows: 26, in: 'game' })
  await ui.advance(200)
  expect(await cards(ui, 'sheet')).toEqual([])
  expect(await cards(ui, 'chit')).toEqual([])

  const typed = ui.input({ key: 'prompt', text: 'a chipped teapot' })
  while (!letGo) await Promise.resolve()
  // At once, before a word has come back: the easel, and what it is to be.
  const [easel, ...more] = await cards(ui, 'sheet')
  expect(more).toEqual([])
  expect(easel).toContain('On the anvil'.toUpperCase())
  expect(easel).toContain('a chipped teapot')
  letGo()
  await typed
  await ui.advance(200)
  // Made: its card goes over the easel, which stays until that has loaded.
  const made = await cards(ui, 'sheet')
  expect(made.length).toBe(2)
  for (const words of ['Teapot', 'Steam Drift', 'Scald', 'Tea is served.', '1950s enamel', '#1b5fa8']) expect(made[1]).toContain(words)
  await clock.advance(500)
  expect(await cards(ui, 'sheet')).toEqual([made[1]!])
  expect(await cards(ui, 'chit')).toEqual([])

  // Taken aim with: out of the way, and the small one up instead, its first power next.
  await ui.pointer({ type: 'down', x: 50, y: 12, button: 'left' })
  await ui.pointer({ type: 'move', x: 34, y: 17, button: 'left' })
  await ui.pointer({ type: 'up', x: 34, y: 17, button: 'left' })
  await ui.advance(200)
  expect(await cards(ui, 'sheet')).toEqual([])
  const [held] = await cards(ui, 'chit')
  expect(held).toContain('Teapot')
  expect(lit(held)).toBe('Steam Drift')

  // Flung, then clicked: the second is next, the first crossed out.
  await ui.pointer({ type: 'down', x: 34, y: 17, button: 'left' })
  await ui.pointer({ type: 'up', x: 34, y: 17, button: 'left' })
  await ui.advance(200)
  expect(lit((await cards(ui, 'chit')).at(-1))).toBe('Steam Drift')
  await ui.pointer({ type: 'down', x: 60, y: 10, button: 'left' })
  await ui.pointer({ type: 'up', x: 60, y: 10, button: 'left' })
  expect(await next(ui, async () => lit((await cards(ui, 'chit')).at(-1)), 'Steam Drift')).toBe('Scald')
  const after = (await cards(ui, 'chit')).at(-1)
  expect(after).toMatch(/data-power="used"[\s\S]*Steam Drift/)
  // The card before stays under it for as long as it takes to load, and no longer than the next.
  expect((await cards(ui, 'chit')).length).toBe(2)

  // Landed: nothing in hand, no card.
  await ui.advance(16_000)
  await clock.advance(500)
  expect(await cards(ui, 'chit')).toEqual([])
  expect(await cards(ui, 'sheet')).toEqual([])
  await ui.unmount()
})

test('one can be flung while the next is on the anvil: its small card while it is, the easel again after', { timeoutMs: 20_000 }, async ($, on) => {
  mock.store(on)
  mock.clock(on)
  let n = 0
  let letGo: (() => void) | undefined
  on('model.complete', async () => {
    if (n++ > 0) await new Promise<void>(r => (letGo = r))

    return { value: { isAnswered: true, text: reply(n > 1 ? 'Kettle' : 'Teapot'), usage: USAGE } }
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.resize({ columns: 100, rows: 26, in: 'game' })
  await ui.advance(200)
  await ui.input({ key: 'prompt', text: 'a teapot' })
  await ui.advance(200)
  const typed = ui.input({ key: 'prompt', text: 'a kettle' })
  while (!letGo) await Promise.resolve()
  expect((await cards(ui, 'sheet')).at(-1)).toContain('a kettle')
  expect(await cards(ui, 'chit')).toEqual([])
  await ui.pointer({ type: 'down', x: 50, y: 12, button: 'left' })
  await ui.pointer({ type: 'move', x: 34, y: 17, button: 'left' })
  await ui.pointer({ type: 'up', x: 34, y: 17, button: 'left' })
  await ui.advance(200)
  // In hand is the teapot still.
  expect(await cards(ui, 'sheet')).toEqual([])
  expect((await cards(ui, 'chit')).at(-1)).toContain('Teapot')
  await ui.pointer({ type: 'down', x: 34, y: 17, button: 'left' })
  await ui.pointer({ type: 'up', x: 34, y: 17, button: 'left' })
  await ui.advance(16_000)
  expect(await cards(ui, 'chit')).toEqual([])
  expect((await cards(ui, 'sheet')).at(-1)).toContain('a kettle')
  letGo()
  await typed
  await ui.advance(200)
  expect((await cards(ui, 'sheet')).at(-1)).toContain('>Kettle<')
  await ui.unmount()
})

test('a pane too narrow for the cards goes without', { timeoutMs: 20_000 }, async ($, on) => {
  mock.store(on)
  on('model.complete', () => ({ value: { isAnswered: true, text: reply('Teapot'), usage: USAGE } }))
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: 40, scroll: { offset: 0, bodyRows: 14 } }, surface: 'desktop' })
  await ui.resize({ columns: 40, rows: 10, in: 'game' })
  await ui.advance(200)
  await ui.input({ key: 'prompt', text: 'a teapot' })
  await ui.advance(200)
  expect(await cards(ui, 'sheet')).toEqual([])
  expect(await says(ui, /Teapot/)).toBe(true)
  await ui.unmount()
})

test('a still frame goes on from where it was each time the pane is drawn', { timeoutMs: 20_000 }, async ($, on) => {
  mock.store(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const marks = `<svg><circle r='3'><animate attributeName='r' values='3;4;3' dur='2s' begin='~2,0.5~' repeatCount='indefinite'/><animate attributeName='opacity' values='1;0' dur='0.4s' begin='~@${Date.now() - 5000}~' fill='freeze'/></circle></svg>`
  await ui.post({ type: 'frame', seq: 77, anim: false, svg: marks, alt: 'a frame', place: 'meadow', works: '', hand: null, results: [] }, { in: 'game' })
  const shown = (await ui.findAll({ type: 'Svg' })).map(s => String(s.props.source)).find(s => s.includes('values="3;4;3"'))!
  expect(shown).not.toContain('~')
  const [loop, once] = [...shown.matchAll(/begin="(-?[\d.]+)s"/g)].map(m => Number(m[1]))
  expect(loop).toBeLessThanOrEqual(0)
  expect(loop).toBeGreaterThan(-2)
  // Over five seconds ago, by now.
  expect(once).toBeLessThanOrEqual(-5)
  expect(once).toBeGreaterThan(-15)
  await ui.unmount()
})

test('a card is only of what is in hand, and what is in hand is only what the game can say', { timeoutMs: 20_000 }, async ($, on) => {
  mock.store(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const frame = { type: 'frame', anim: false, svg: '<svg><g/></svg>', alt: 'a frame', place: 'meadow', works: '', results: [] }
  for (const [i, hand] of [{ id: 7 }, { id: 'a', pulled: true, next: [] }, { id: 'a', pulled: true, next: [[0, 3]] }, 'teapot'].entries()) await ui.post({ ...frame, seq: 60 + i, hand: hand as never }, { in: 'game' })
  expect((await ui.findAll({ type: 'Svg' })).some(s => String(s.props.source) === '<svg><g/></svg>')).toBe(false)
  // Of a thing no one here has heard of there is nothing to tell.
  await ui.post({ ...frame, seq: 70, hand: { id: 'gone', pulled: true, next: [[0, 1]] } }, { in: 'game' })
  expect((await ui.findAll({ type: 'Svg' })).some(s => String(s.props.source) === '<svg><g/></svg>')).toBe(true)
  expect(await cards(ui, 'chit')).toEqual([])
  await ui.unmount()
})
