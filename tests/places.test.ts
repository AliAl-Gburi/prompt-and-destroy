import { expect, test } from 'claude-code/testing'

import { ROCK, WORLD_H, WORLD_W, block, critter, elementCode, fewer, fire, newGame, render, sandbox, settleNow, tick, type BlockMaterial, type Game, type Run } from '../hooks/engine'
import { useClock, useView } from '../hooks/ink'
import { LEVELS, PLACES, PLACE_NAMES, levelOf, rock } from '../hooks/levels'
import { PLACE_WORDS } from '../hooks/places'
import { fly } from '../hooks/replay'
import { BASE_VIEW, SCENE_MARK, animation, backdrop, dress, pictureSize, posted, postedLength, received, vector } from '../hooks/vector'
import { barrier, belt, door, fall, fan, gale, hoop, poseOf, portals, press, saw, setClock, swing, wheel, type Barrier, type Machine } from '../hooks/world'
import { barrierLook, machineLoop, machineLook, sensorLook, zoneOver, zoneUnder } from '../hooks/worldlook'
import { whereIs } from './kit/smil'
import { flung, run, thing } from './kit/world'

/** The most characters an `Svg` may have. */
const SOURCE = 131_072

/** Every tag's attributes named once, every element closed, every paint and piece pointed at there exactly once. */
function sound(svg: string): void {
  for (const tag of svg.match(/<[a-zA-Z][^>]*>/g) ?? []) {
    const names = [...tag.matchAll(/\s([a-zA-Z:-]+)=/g)].map(m => m[1])
    if (new Set(names).size !== names.length) throw new Error(`an attribute twice in ${tag}`)
  }
  expect((svg.match(/<[a-zA-Z][^>]*>/g) ?? []).filter(t => !t.endsWith('/>')).length).toBe((svg.match(/<\/[a-zA-Z]+>/g) ?? []).length)
  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]!)
  expect(ids.length).toBe(new Set(ids).size)
  for (const m of svg.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)) expect(ids).toContain(m[1] ?? m[2])
}

test('each place is a picture of its own: whole, within its bounds, and the same at the same moment', () => {
  const seen = new Set<string>()
  for (const place of PLACES) {
    for (const v of [BASE_VIEW, pictureSize(96, 40).view, pictureSize(160, 24).view]) {
      const svg = backdrop(v, place, '', 5000)
      sound(svg)
      expect(svg.length).toBeLessThan(60_000)
      expect(backdrop(v, place, '', 5000)).toBe(svg)
      // It lives: something in it moves by the clock.
      expect(svg).toContain('repeatCount="indefinite"')
      expect(backdrop(v, place, '', 6234)).not.toBe(svg)
    }
    seen.add(backdrop(BASE_VIEW, place))
    expect(PLACE_WORDS[place].length).toBeGreaterThan(10)
  }
  expect(seen.size).toBe(6)
})

test('what stands in a level is drawn with its place, once, and none of it in the frames over it', { timeoutMs: 30_000 }, () => {
  for (let n = 1; n <= LEVELS.length + 6; n++) {
    const g = newGame(n, 0)
    settleNow(g)
    const { svg, works } = vector(g)
    const under = backdrop(BASE_VIEW, g.place, works, 7000)
    sound(under)
    sound(svg)
    expect(under.length).toBeLessThan(SOURCE / 2)
    expect(postedLength(svg) + postedLength(works)).toBeLessThan(95_000)
    // Its loops are set as it is drawn, and only then: from frame to frame it reads the same.
    expect(under).not.toMatch(/~[\d.]+,/)
    if (g.zones.length > 0 || g.machines.some(m => m.kind !== 'door')) expect(works).toMatch(/~[\d.]+,-?[\d.]+~/)
    useClock(99_000)
    for (let i = 0; i < 5; i++) tick(g)
    expect(vector(g).works).toBe(works)
    if (n > 1) expect(works.length).toBeGreaterThan(0)
  }
})

test('a machine is drawn where it is, at every moment of its round', () => {
  const near = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
  useView(BASE_VIEW)
  const check = (g: Game, m: Machine) => {
    const b = g.bodies.find(o => o.id === m.body)!
    for (const start of [0, 3.7, 1234.56]) {
      useClock(start * 1000)
      const drawn = machineLoop(m, b, '<circle id="probe"/>')
      for (let i = 0; i < 8; i++) {
        const t = (Math.abs(m.period) * i) / 8 + 0.05
        const p = poseOf(m, start + t)
        const at = whereIs(drawn, 'probe', t)
        // Within 10 cm, and a blade or a wheel turned as it is turned (a picture's angles go the other way round).
        const off = Math.hypot(at.x / 40 - p.x, BASE_VIEW.y1 - at.y / 40 - p.y)
        expect(off < 0.1 ? '' : `${m.kind} off by ${off} at ${start + t}`).toBe('')
        if (m.kind === 'wheel' || m.kind === 'swing') expect(near(-at.a, p.a)).toBeLessThan(0.1)
      }
    }
  }
  const g = sandbox(w => {
    swing(w, 12, 9, 4, 0.7, 2.6, 0.9, 0.3)
    swing(w, 12, 9, 4, 0.7, -3.1, 0.6, 0)
    saw(w, 12, 3, 16, 5, 0.6, 2.2, 0.4)
    press(w, 16, 6, 0.5, 2, 1, 3, 0.7)
    wheel(w, 18, 5, 2, 2, 4, 0.1)
    wheel(w, 18, 5, 2, 2, -5, 0.6)
  })
  for (const m of g.machines) {
    check(g, m)
    check(g, { ...m, late: 0.83 })
  }
  // And each one there is in a level.
  let found = 0
  for (let n = 1; n <= LEVELS.length; n++) {
    const level = newGame(n, 0)
    for (const m of level.machines) if (['swing', 'saw', 'press', 'wheel'].includes(m.kind)) found++, check(level, m)
  }
  expect(found).toBeGreaterThan(6)
})

const BARRIERS: Barrier[] = ['web', 'slime', 'thorn', 'crystal', 'glacier', 'field']
/** Everything that stands in the way or acts, one to a scene. */
const THINGS: Record<string, (g: Game) => void> = {
  ...Object.fromEntries(BARRIERS.map(mat => [mat, (g: Game) => void barrier(g, mat, 14, 0, 1, 4)])),
  fire: g => void hoop(g, 'fire', 14, 5),
  frost: g => void hoop(g, 'frost', 14, 5),
  spark: g => void hoop(g, 'spark', 14, 5),
  portal: g => void portals(g, 12, 5, 0, 18, 5, 0),
  fall: g => void fall(g, 14, 9, 0, 2),
  gale: g => void gale(g, 14, 5, 4, 4, 6, 0),
  fan: g => void fan(g, 14, 4, 3, 6, 0, 9),
  swing: g => void swing(g, 14, 9, 4, 0.7),
  saw: g => void saw(g, 12, 3, 16, 3, 0.6),
  press: g => void press(g, 14, 6, 0.5, 2, 1),
  wheel: g => void wheel(g, 14, 5, 2),
  belt: g => void belt(g, 14, 2, 5, 3),
  weight: g => void door(g, 16, 0, 0.5, 3, 'weight', 12, 0),
  light: g => void door(g, 16, 0, 0.5, 3, 'light', 12, 4),
  noise: g => void door(g, 16, 0, 0.5, 3, 'noise', 12, 4),
  electric: g => void door(g, 16, 0, 0.5, 3, 'spark', 12, 4),
}

const pixels = (lines: Run[][]): number[] => lines.flatMap(runs => [...runs.flatMap(r => Array<number>(r.n).fill(r.fg)), ...runs.flatMap(r => Array<number>(r.n).fill(r.bg))])
/** How many of the terminal's pixels differ. */
const apart = (a: Run[][], b: Run[][]): number => {
  const p = pixels(b)

  return pixels(a).filter((c, i) => c !== p[i]).length
}

test('every gate, machine, sense and barrier shows, in the picture and in the terminal, each its own way', () => {
  const looks = new Set<string>()
  const cells = new Set<string>()
  const bare = render(sandbox(() => {}), 100, 26)
  for (const [name, build] of Object.entries(THINGS)) {
    const g = sandbox(build)
    setClock(g, 0.4)
    const { svg, works } = vector(g)
    const all = svg + works
    sound(backdrop(BASE_VIEW, 'meadow', works))
    looks.add(all)
    const shown = render(g, 100, 26)
    expect(apart(shown, bare) >= 8 ? '' : `${name} hardly shows in the terminal`).toBe('')
    cells.add(pixels(shown).join())
    expect(all.length).toBeGreaterThan(vector(sandbox(() => {})).svg.length + 150)
  }
  expect(looks.size).toBe(Object.keys(THINGS).length)
  expect(cells.size).toBe(Object.keys(THINGS).length)
  // The pieces each has of its own, none of them empty.
  for (const mat of BARRIERS) {
    const b = sandbox(g => void barrier(g, mat, 14, 0, 1, 4)).bodies.find(o => o.mat === mat)!
    expect(barrierLook(b).length).toBeGreaterThan(barrierLook(b, true).length)
    expect(barrierLook(b, true).length).toBeGreaterThan(100)
  }
  for (const kind of ['fire', 'frost', 'spark', 'portal', 'fall'] as const) {
    const g = sandbox(THINGS[kind]!)
    // Half of it behind what goes through it, half before.
    expect(zoneUnder(g.zones[0]!, g.zones).length).toBeGreaterThan(100)
    expect(zoneOver(g.zones[0]!, g.zones).length).toBeGreaterThan(100)
  }
  for (const kind of ['swing', 'saw', 'press', 'wheel', 'belt', 'fan', 'weight'] as const) {
    const g = sandbox(THINGS[kind]!)
    const m = g.machines[0]!
    expect(machineLook(m, g.bodies.find(b => b.id === m.body)!, true).length).toBeGreaterThan(100)
  }
})

test('a sense that has felt enough looks it, and so does the wire to its door', () => {
  for (const name of ['weight', 'light', 'noise', 'electric']) {
    const g = sandbox(THINGS[name]!)
    const o = g.sensors[0]!
    expect(sensorLook(o, true)).not.toBe(sensorLook(o, false))
    const before = [vector(g).works, render(g, 100, 26)] as const
    o.on = true
    expect(vector(g).works).not.toBe(before[0])
    expect(apart(render(g, 100, 26), before[1])).toBeGreaterThan(3)
  }
})

test('rock and ground are the place’s own, in the terminal as in the picture', () => {
  const looks = PLACES.map(place => {
    const g = sandbox(w => void rock(w, 14, 0, 18, 3))
    g.place = place
    const works = vector(g).works
    expect(works.length).toBeGreaterThan(200)

    return { works, cells: pixels(render(g, 100, 26)).join() }
  })
  expect(new Set(looks.map(l => l.works)).size).toBe(6)
  expect(new Set(looks.map(l => l.cells)).size).toBe(6)
  // (Its color is for looks: every place's rock is the same rock.)
  expect(ROCK.matter.hard).toBeGreaterThan(0.8)
})

test('a flight has a mark where its place goes; put there, it is one whole picture', () => {
  for (const [n, place] of [
    [5, 'meadow'],
    [7, 'foundry'],
    [28, 'hollow'],
  ] as const) {
    const g = newGame(n, 0)
    settleNow(g)
    g.loaded = thing({ width: 0.9, height: 0.7, art: '<path d="M0 0H90V70H0Z" fill="#ff8a3d"/>' })
    g.phase = 'aiming'
    g.aim = { x: 1.9, y: 1.3 }
    fire(g)
    const { rec } = fly(g)
    expect(rec.place).toBe(place)
    const svg = animation(rec)
    expect(svg.split(SCENE_MARK).length).toBe(2)
    // Posted, its quotes are swapped, which JSON would lengthen; taken up, it is as it was drawn.
    expect(posted(svg)).not.toContain('="')
    expect(received(posted(svg))).toBe(svg)
    expect(postedLength(svg)).toBe(JSON.stringify(posted(svg)).length)
    const whole = dress(received(posted(svg)), BASE_VIEW, rec.place, 5000)
    expect(whole).not.toContain(SCENE_MARK)
    sound(whole)
    expect(whole.length).toBeLessThan(SOURCE)
    // It has what the scenery under it shows: the ground of its place.
    expect(whole).toContain('url(#pds-')
  }
  // Where the whole would be more than a picture may be, the place is there, and only what moves in it left out.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg">${SCENE_MARK}<path d="${'M1 1'.repeat(28_500)}"/></svg>`
  const kept = dress(svg, BASE_VIEW, 'garden', 5000)
  expect(kept.length).toBeLessThan(SOURCE)
  expect(kept).not.toContain('repeatCount')
  expect(kept).toContain('url(#pds-gsky)')
})

test('a level is announced with where it is and what it hints at, and comes up out of the dark', () => {
  for (const n of [1, 9, 23]) {
    const g = newGame(n, 0)
    const { hint, title, place } = levelOf(n)
    const card = vector(g).svg
    for (const words of [`Level ${n}: ${title}`, PLACE_NAMES[place].toUpperCase(), hint]) expect(card).toContain(words.replace(/&/g, '&amp;').replace(/"/g, '&quot;'))
    settleNow(g)
    expect(vector(g).svg).toContain(PLACE_NAMES[place].toUpperCase())
    // Its first moments, from the dark; then never again.
    expect(vector(g, BASE_VIEW, false, null, 100, 0).svg).toContain('values="1;1;0" keyTimes="0;0.35;1" dur="0.6s" begin="0s"')
    expect(vector(g, BASE_VIEW, false, null, 100, 200).svg).toContain('dur="0.6s" begin="-0.2s"')
    expect(vector(g, BASE_VIEW, false, null, 100, 900).svg).not.toContain('values="1;1;0"')
    // The card goes; the hint stays on in the line under the level.
    while (g.banner) tick(g)
    expect(vector(g).svg).not.toContain(PLACE_NAMES[place].toUpperCase())
    expect(vector(g).svg).toContain(hint.replace(/&/g, '&amp;').replace(/"/g, '&quot;'))
  }
})

test('what goes about on its own faces the way it goes, and under the ground only its mound shows', () => {
  const g = flung(() => {}, thing({ width: 1, height: 0.8, art: '<path d="M0 0H100V80H0Z" fill="#123456"/>', after: 'prowl' }))
  run(g, h => (h.bodies.find(b => b.kind === 'shot')?.y ?? 9) < 0.5)
  const b = g.bodies.find(o => o.kind === 'shot')!
  const as = (over: Partial<typeof b>) => {
    Object.assign(b, over)

    return { code: elementCode(b), svg: vector(g).svg, cells: render(g, 100, 26) }
  }
  const plain = as({ under: 0, face: 1 })
  const under = as({ under: 1 })
  expect(plain.svg).toMatch(/<use href="#i-/)
  expect(under.code).toContain('u')
  expect(under.svg).not.toMatch(/<use href="#i-/)
  expect(apart(plain.cells, under.cells)).toBeGreaterThan(3)
})

test('a loud, busy flight keeps its other effects whole and thins its rings evenly', () => {
  const g = newGame(1, 0)
  settleNow(g)
  g.loaded = thing()
  g.phase = 'aiming'
  g.aim = { x: 1.6, y: 1 }
  fire(g)
  const { rec } = fly(g)
  const fx = rec.effects.find(e => e.fx.kind === 'ring')?.fx ?? { kind: 'ring' as const, x: 9, y: 3, t: 0, life: 0.4, r: 1, color: 0xffffff }
  const many = { ...rec, effects: [...rec.effects.filter(e => e.fx.kind !== 'ring'), ...Array.from({ length: 400 }, (_, i) => ({ born: Math.floor((i / 400) * rec.ticks), fx: { ...fx, id: 9000 + i, color: 0x0a0b0c, x: 5 + (i % 20) } }))] }
  const drawn = animation(many as typeof rec)
  const count = drawn.split('#0a0b0c').length - 1
  expect(count).toBeGreaterThanOrEqual(60)
  expect(count).toBeLessThanOrEqual(90)
  expect(postedLength(drawn)).toBeLessThanOrEqual(95_000)
})

test('a terminal however large draws no more runs of color than it may, every row as wide as the pane', () => {
  for (const [n, cols, rows] of [
    [12, 170, 44],
    [30, 220, 60],
    [27, 60, 14],
  ] as const) {
    const g = newGame(n, 0)
    settleNow(g)
    const all = render(g, cols, rows)
    const some = fewer(all, 1100)
    expect(some.reduce((k, r) => k + r.length, 0)).toBeLessThanOrEqual(1100)
    expect(some.length).toBe(rows)
    for (const runs of some) expect(runs.reduce((k, r) => k + r.n, 0)).toBe(cols)
    // The bugs keep their eyes: what is least like what is round it goes last.
    expect(pixels(some).filter(c => c === 0xffffff).length).toBeGreaterThan(2)
  }
  const few: Run[][] = [[{ fg: 1, bg: 2, n: 3 }]]
  expect(fewer(few, 1100)).toEqual(few)
})

test('the blocks that are no barrier are drawn as they were, in the terminal and out of it', () => {
  const g = sandbox(w => {
    for (const [i, mat] of (['wood', 'stone', 'metal', 'glass'] as BlockMaterial[]).entries()) block(w, mat, 12 + i * 2.4, 0, 1.2, 1.2)
    critter(w, 'bug', 22, 0)
  })
  for (const b of g.bodies.filter(o => o.kind === 'block')) expect(barrierLook(b)).toBe('')
  expect(vector(g).svg).toContain('url(#pd-wood)')
  expect(WORLD_W / WORLD_H).toBe(2)
})
