// What a thing does of itself: after it lands, to the bugs about it, and when an element gets at it.
import { expect, test } from 'claude-code/testing'

import { block, bug, crag, critter, fire, matterOf, tick, trigger, type After, type Body, type Game, type ShotSpec, type State, type Turn } from '../hooks/engine'
import { STIR, lightAt, noise, stirring, turnInto } from '../hooks/nature'
import { about, bugs, dropped, flung, powerOf, run, seeded, shot, shots, thing } from './kit/world'

/** A bug far off, so the turn goes on. */
const far = (g: Game) => void bug(g, 24.5, 0)

test('on foot or hopping, small or big, it gets over a wall it can reach the top of, thin or not, without scrabbling at it', () => {
  /** Seconds it takes from x 13 to be past the wall at 14. */
  const past = (after: After, size: number, high: number, wide: number) =>
    seeded(() => {
      const g = dropped(h => void (far(h), crag(h, 14 + wide / 2, 0, wide, high), bug(h, 18, 0)), thing({ after, width: size, height: size, density: 0.4 }), 13, size / 2 + 0.02)
      const ticks = run(g, h => (shot(h)?.x ?? 0) > 14 + wide + size / 2, 130)

      return ticks * 0.04
    })
  for (const size of [0.35, 0.8, 1.4]) {
    for (const high of [0.6, 1.35]) expect(past('prowl', size, high, 0.25)).toBeLessThan(2)
    expect(past('hop', size, 1.35, 0.25)).toBeLessThan(4)
  }
  expect(past('prowl', 0.8, 1.35, 1)).toBeLessThan(2.4)
  // Nor is it put off by what else is in its way there, no higher than the ground it stands on.
  const ledge = seeded(() => {
    const g = dropped(h => void (far(h), crag(h, 12, 0, 4, 1), crag(h, 17, 0, 6, 1), crag(h, 14.15, 1, 0.3, 1.2), bug(h, 18, 1)), thing({ after: 'prowl', width: 0.8, height: 0.8, density: 0.4 }), 12.6, 1.42)

    return run(g, h => (shot(h)?.x ?? 0) > 14.8, 130) * 0.04
  })
  expect(ledge).toBeLessThan(2.4)
})

/** How near the thing came to the bug at x 16 (0: it got it), let go at x 12 on bare ground. */
function nearness(after: After, over: Parameters<typeof thing>[0] = {}): { near: number; secs: number; dead: boolean } {
  return seeded(() => {
    let prey: Body | undefined
    const g = dropped(
      h => {
        far(h)
        prey = bug(h, 16, 0)
      },
      thing({ after, ...over }),
      12,
      0.6,
    )
    const id = prey!.id
    let near = Infinity
    run(g, h => {
      const b = h.bodies.find(o => o.id === id && !o.dead)
      for (const s of shots(h)) near = Math.min(near, b ? Math.abs(b.x - s.x) : 0)

      return false
    })

    return { near, secs: g.phaseTime, dead: !g.bodies.some(o => o.id === id && !o.dead) }
  })
}

test('what gets about after landing goes for the bug, and what rests stays put', () => {
  const rest = nearness('rest')
  expect(rest.near).toBeGreaterThan(3.4)
  expect(rest.dead).toBe(false)
  for (const after of ['prowl', 'hop', 'climb', 'flap'] as const) {
    const got = nearness(after)
    expect(`${after} ${got.dead}`).toBe(`${after} true`)
  }
  // What rolls goes on the way it was going, whatever is there.
  expect(nearness('roll', { shape: 'circle' }).near).toBeLessThan(1)
})

test('what rolls goes on as fast as it landed, and no faster', () => {
  const far = (g: Game) => void bug(g, 24, 0)
  const speeds = (vx: number) =>
    seeded(() => {
      const g = dropped(far, thing({ after: 'roll', shape: 'circle' }), 10, 0.6, vx)
      run(g, () => shot(g)!.landed >= 0 && g.time - shot(g)!.landed > 1.2)

      return shot(g)!.vx
    })
  expect(speeds(0)).toBeLessThan(0.7)
  expect(speeds(3)).toBeGreaterThan(1.5)
  expect(speeds(3)).toBeLessThan(3.1)
})

test('what a rolling thing runs into takes its speed from it for good', () => {
  const after = (row: number) =>
    seeded(() => {
      const g = dropped(
        h => {
          bug(h, 25, 0)
          for (let i = 0; i < row; i++) bug(h, 12 + i * 1.3, 0)
        },
        thing({ after: 'roll', shape: 'circle', density: 5, width: 0.9, height: 0.9, matter: { hard: 0.9 } }),
        10,
        0.6,
        6,
      )
      run(g, () => shot(g)!.x > 18)

      return Math.abs(shot(g)!.vx)
    })
  expect(after(0)).toBeGreaterThan(3.5)
  expect(after(2)).toBeLessThan(after(0) * 0.75)
  expect(after(4)).toBeLessThan(after(2) * 0.75)
})

test('a mother smashed, her young spring back over what broke her; burnt, they die with her', () => {
  const mother = (g: Game) => {
    critter(g, 'broodmother', 14, 0)
    bug(g, 25, 0)
  }
  for (let seed = 1; seed <= 6; seed++) {
    seeded(() => {
      const g = dropped(mother, thing({ density: 2.6, width: 1, height: 1, shape: 'circle', after: 'roll', matter: { hard: 0.75 } }), 11.5, 0.6, 10)
      run(g)
      // Behind it, and unhurt: what goes straight through her does not get them too.
      const young = bugs(g).filter(b => b.kin?.key === 'grub')
      expect(young.length).toBe(3)
      for (const b of young) expect(b.x).toBeLessThan(14)
    }, seed)
  }
  seeded(() => {
    const g = dropped(mother, thing({ matter: { heat: 1, burns: 0.6, hard: 0.1 } }), 14, 1.6)
    run(g)
    expect(bugs(g).length).toBe(1)
  })
})

test('each has done what it does, and lies still, in a few seconds', () => {
  for (const after of ['rest', 'prowl', 'hop', 'burrow', 'climb', 'roll', 'flap', 'splash'] as const) {
    seeded(() => {
      const g = dropped(far, thing({ after }), 12, 0.6)
      run(g)
      expect(g.phase).not.toBe('flying')
      expect(`${after} ${g.phaseTime < STIR + 2 + 1.5}`).toBe(`${after} true`)
      const b = shot(g)
      if (b) expect(b.y).toBeGreaterThan(0)
    })
  }
})

test('a wall stops what prowls; what burrows goes under it, what climbs over it', () => {
  const behind = (after: After) =>
    seeded(() => {
      let prey: Body | undefined
      const g = dropped(
        h => {
          far(h)
          crag(h, 14.5, 0, 0.6, 3)
          prey = bug(h, 16.5, 0)
        },
        thing({ after, width: 0.5, height: 0.4 }),
        12,
        0.4,
      )
      run(g)

      return !g.bodies.some(o => o.id === prey!.id && !o.dead)
    })
  expect(behind('prowl')).toBe(false)
  expect(behind('burrow')).toBe(true)
  expect(behind('climb')).toBe(true)
})

test('coming up from under it, a burrower throws what stands there', () => {
  seeded(() => {
    const g = dropped(
      h => {
        far(h)
        block(h, 'wood', 16, 0, 0.3, 1.2)
        block(h, 'wood', 17, 0, 0.3, 1.2)
        block(h, 'wood', 16.5, 1.2, 1.6, 0.25)
        bug(h, 16.5, 1.45)
      },
      thing({ after: 'burrow' }),
      12,
      0.6,
    )
    const roof = g.bodies.find(b => b.kind === 'block' && b.y > 1.2)!
    const y0 = roof.y
    let moved = 0
    run(g, () => {
      moved = Math.max(moved, Math.hypot(roof.x - 16.5, roof.y - y0))

      return false
    })
    expect(moved).toBeGreaterThan(0.4)
  })
})

test('what splashes wets what is near where it lands, or gives it what it is made of', () => {
  const near = (matter: ShotSpec['matter'] | undefined) =>
    seeded(() => {
      const g = dropped(h => void bug(h, 13.5, 0), thing({ after: 'splash', matter }), 12, 1.2)
      let soaked = false
      let burnt = false
      run(g, h => {
        const b = bugs(h)[0]
        soaked ||= !!b && b.soak > 0
        burnt ||= !b || b.decay > 0.15 || b.fire > 0

        return false
      })

      return { soaked, burnt }
    })
  expect(near(undefined)).toEqual({ soaked: true, burnt: false })
  expect(near(matterOf({ heat: 0.9, hard: 0.1 })).burnt).toBe(true)
})

/** A bug on a ledge 4 m up, its edge at the right, and a thing with this pull on it let go at x. */
function ledge(lure: number, x: number): { left: boolean; alive: boolean } {
  return seeded(() => {
    let b: Body | undefined
    const g = dropped(
      h => {
        far(h)
        crag(h, 14, 0, 4, 4)
        b = bug(h, 14.6, 4)
      },
      thing({ lure }),
      x,
      x > 16 ? 0.6 : 4.6,
    )
    run(g)
    const now = g.bodies.find(o => o.id === b!.id && !o.dead)

    return { left: !now || Math.abs(now.x - 14.6) > 0.8, alive: !!now }
  })
}

test('bugs come running to what draws them, off a ledge if need be, and run from what scares them', () => {
  expect(ledge(1, 18)).toEqual({ left: true, alive: false })
  expect(ledge(-1, 12.6)).toEqual({ left: true, alive: false })
  expect(ledge(0, 18)).toEqual({ left: false, alive: true })
  expect(ledge(0, 12.6)).toEqual({ left: false, alive: true })
})

test('a bug lives through a short fall and not a long one', () => {
  const fall = (h: number) =>
    seeded(() => {
      const g = flung(k => {
        far(k)
        bug(k, 15, 0)
      }, thing({ width: 0.3, height: 0.3 }), { x: 0.5, y: 0.3 })
      const b = bugs(g).find(o => o.x < 20)!
      b.y = h + b.hh
      run(g, () => false, 60)

      return !b.dead
    })
  expect(fall(1.5)).toBe(true)
  expect(fall(4)).toBe(false)
})

test('a noise makes bugs jump, away from it; the louder, the farther it carries', () => {
  const heard = (loud: number, d: number) => {
    const g = flung(h => void bug(h, 15, 0), thing(), { x: 0.5, y: 0.3 })
    const b = bugs(g)[0]!
    noise(g, 15 - d, 0.5, loud)

    return { up: b.vy, away: b.vx }
  }
  expect(heard(1, 3).up).toBeGreaterThan(1)
  expect(heard(1, 3).away).toBeGreaterThan(0.8)
  expect(about(heard(0.3, 6).up)).toBe(0)
  expect(heard(1, 6).up).toBeGreaterThan(0)
  expect(about(heard(0, 1).up)).toBe(0)
})

test('a dozen noises at once scare a bug no farther than the loudest of them, and in the air it has nothing to jump off', () => {
  const flight = (times: number, again = false) => {
    const g = flung(h => void bug(h, 15, 0), thing(), { x: 0.5, y: 0.3 })
    const b = bugs(g)[0]!
    for (let i = 0; i < times; i++) noise(g, 13, 0.5, 0.8)
    let high = 0
    for (let i = 0; i < 25; i++) {
      tick(g)
      if (again && b.y > 0.6) noise(g, 13, 0.5, 0.8)
      high = Math.max(high, b.y)
    }

    return { far: b.x, high }
  }
  const once = flight(1)
  expect(once.far).toBeGreaterThan(15.4)
  expect(flight(12).far - once.far).toBeLessThan(0.05)
  expect(flight(1, true).far - once.far).toBeLessThan(0.05)
  expect(flight(1, true).high - once.high).toBeLessThan(0.05)
})

test('a noise cracks what is hard and thin, not what is soft or thick, and what is frozen', () => {
  const g = flung(
    h => {
      far(h)
      block(h, 'glass', 14, 0, 0.3, 1.5)
      block(h, 'stone', 15, 0, 0.5, 1.5)
      block(h, 'rubber', 16, 0, 0.5, 1)
      block(h, 'stone', 17, 0, 0.5, 1.5)
    },
    thing(),
    { x: 0.5, y: 0.3 },
  )
  const [glass, stone, rubber, frozen] = g.bodies.filter(b => b.kind === 'block') as [Body, Body, Body, Body]
  frozen.frost = 5
  noise(g, 15.5, 1, 1)
  tick(g)
  expect(glass.dead).toBe(true)
  expect(frozen.dead).toBe(true)
  expect(stone.wear).toBeLessThan(1)
  expect(rubber.wear).toBe(0)
  // A murmur does not.
  const h = flung(k => void (far(k), block(k, 'glass', 14, 0, 0.3, 1.5)), thing(), { x: 0.5, y: 0.3 })
  noise(h, 13, 1, 0.3)
  tick(h)
  expect(h.bodies.some(b => b.mat === 'glass')).toBe(true)
})

test('a loud thing is heard landing, a quiet one is not', () => {
  const jumped = (loud: number) =>
    seeded(() => {
      const g = dropped(h => void bug(h, 14.5, 0), thing({ loud }), 12, 2)
      const b = bugs(g)[0]!
      let up = 0
      run(g, () => {
        up = Math.max(up, b.vy)

        return false
      })

      return up
    })
  expect(jumped(0.9)).toBeGreaterThan(0.8)
  expect(jumped(0)).toBeLessThan(0.1)
})

test('light falls off with distance, and stops at what stands in its way', () => {
  const g = dropped(
    h => {
      far(h)
      crag(h, 17, 0, 0.5, 5)
    },
    thing({ bright: 1 }),
    14,
    1,
  )
  expect(lightAt(g, 14.5, 1)).toBeGreaterThan(0.8)
  expect(lightAt(g, 11, 1)).toBeGreaterThan(0.3)
  expect(lightAt(g, 11, 1)).toBeLessThan(lightAt(g, 13, 1))
  expect(lightAt(g, 19, 1)).toBe(0)
  const dark = dropped(far, thing({ bright: 0 }), 14, 1)
  expect(lightAt(dark, 14.5, 1)).toBe(0)
  // What burns gives light too.
  shot(dark)!.fire = 2
  expect(lightAt(dark, 14.5, 1)).toBeGreaterThan(0.3)
})

test('what flies goes to a light, and not to a dark thing', () => {
  const drawn = (bright: number) =>
    seeded(() => {
      const g = dropped(
        h => {
          far(h)
          critter(h, 'flutter', 16, 3, { away: 19 })
        },
        thing({ bright }),
        12,
        0.6,
      )
      const b = bugs(g).find(o => o.lift > 0)!
      let least = Infinity
      run(g, () => {
        least = Math.min(least, Math.hypot(b.x - 12, b.y - 0.4))

        return false
      })

      return least
    })
  expect(drawn(1)).toBeLessThan(1.6)
  expect(drawn(0)).toBeGreaterThan(3.5)
})

test('dazzled, what is wary does not see it coming', () => {
  const leapt = (bright: number) =>
    seeded(() => {
      const g = dropped(
        h => {
          far(h)
          critter(h, 'springer', 16, 0)
        },
        thing({ bright }),
        12.5,
        0.8,
        9,
      )
      const b = bugs(g).find(o => o.kin?.hop)!
      run(g, () => b.startled, 30)

      return b.startled
    })
  expect(leapt(0)).toBe(true)
  expect(leapt(1)).toBe(false)
})

const pop: Turn = { name: 'Popped', scale: 1.8, density: 0.3, move: 'none', color: '#ffffff', bounce: 0.7 }

test('each element makes of a thing what it is to make of it, once, and its way is kept', () => {
  for (const state of ['hot', 'wet', 'cold', 'shock'] as const) {
    const g = flung(far, thing({ turns: { [state]: pop } }), { x: 1.6, y: 1.4 })
    for (let i = 0; i < 5; i++) tick(g)
    const was = shot(g)!
    const p = { x: was.mass * was.vx, y: was.mass * was.vy }
    const now = turnInto(g, was, state)!
    expect(now.spec?.name).toBe('Popped')
    expect(about(now.scale, 5)).toBe(1.8)
    expect(about(now.bounce, 5)).toBe(0.7)
    expect(was.dead).toBe(true)
    // Lighter, it goes on as it went, no faster than it can bear.
    expect(Math.sign(now.vx)).toBe(Math.sign(p.x))
    expect(Math.abs(now.vx)).toBeGreaterThan(Math.abs(was.vx) * 0.5)
    expect(g.banner?.text).toContain('Popped')
    expect(turnInto(g, now, state)).toBe(null)
    tick(g)
    expect(shots(g)).toHaveLength(1)
  }
})

test('the world itself turns them: fire, water, frost and a live wire', () => {
  const met = (mat: 'cell' | 'tank' | 'cryo' | 'wood', state: State, over: Parameters<typeof thing>[0] = {}) =>
    seeded(() => {
      const g = dropped(
        h => {
          far(h)
          block(h, mat, 12, 0, 1.4, 0.6)
        },
        thing({ turns: { [state]: pop }, density: 4, matter: { hard: 0.7 }, ...over }),
        12,
        1.6,
      )
      const alight = g.bodies.find(b => b.mat === 'wood')
      if (alight) alight.fire = 6
      run(g, h => shot(h)?.spec?.name === 'Popped')

      return shot(g)?.spec?.name === 'Popped'
    })
  expect(met('wood', 'hot')).toBe(true)
  expect(met('cell', 'shock', { matter: { conducts: 0.9, hard: 0.7 } })).toBe(true)
  // And not one that has no such turn in it.
  expect(met('wood', 'cold')).toBe(false)
})

test('a turn keeps the second power, makes its own move, and takes up what it does after', () => {
  const g = flung(far, thing({ ability: 'rocket', second: { ability: 'dive', power: powerOf() }, turns: { wet: { ...pop, move: 'leap', after: 'prowl' } } }), { x: 1.4, y: 0.6 })
  for (let i = 0; i < 6; i++) tick(g)
  trigger(g)
  tick(g)
  const b = turnInto(g, shot(g)!, 'wet')!
  expect(b.vy).toBeGreaterThan(4)
  expect(b.spec?.after).toBe('prowl')
  expect(g.activeAbility).toBe('dive')
  expect(trigger(g)).toBe(true)
  expect(shot(g)!.vy).toBeLessThan(-8)
})

test('a turn makes its move by its own numbers and under its own name, not by those of the power it holds', () => {
  const g = flung(far, thing({ ability: 'rain', power: { ...powerOf({ count: 9, strength: 1 }), name: 'Extra Lives' }, turns: { shock: { ...pop, move: 'rain' } } }), { x: 1.4, y: 0.6 })
  for (let i = 0; i < 6; i++) tick(g)
  turnInto(g, shot(g)!, 'shock')
  // (Five of them come down unless the Forge says otherwise, and it said nothing about this.)
  expect(shots(g)).toHaveLength(1 + 5)
  expect(g.banner?.text).toBe('Popped!')
})

test('of a thing in pieces, the first to turn makes the great moves for all of them; what a piece does of itself, each does', () => {
  /** How many shots there are, and how many of them leap, once each of five that rained down has turned. */
  const all = (move: 'rain' | 'leap') =>
    seeded(() => {
      const g = flung(far, thing({ ability: 'rain', power: powerOf({ count: 5 }), turns: { shock: { ...pop, scale: 1, move } } }), { x: 1.4, y: 0.6 })
      for (let i = 0; i < 6; i++) tick(g)
      trigger(g)
      const first = shots(g)
      expect(first).toHaveLength(6)
      for (const b of first) turnInto(g, b, 'shock')

      return { shots: shots(g).length, up: shots(g).filter(b => b.vy > 3).length }
    })
  expect(all('rain').shots).toBe(6 + 5)
  expect(all('leap')).toEqual({ shots: 6, up: 6 })
  // And in the next throw again.
  const g = flung(far, thing({ turns: { shock: { ...pop, move: 'rain' } } }), { x: 1.4, y: 0.6 })
  turnInto(g, shot(g)!, 'shock')
  expect(shots(g)).toHaveLength(6)
  g.phase = 'aiming'
  g.active.clear()
  g.loaded = { ...thing({ turns: { shock: { ...pop, move: 'rain' } } }), id: 'next' }
  g.aim = { x: 1.4, y: 0.6 }
  expect(fire(g)).toBe(true)
  const next = shots(g).find(b => g.active.has(b.id))!
  turnInto(g, next, 'shock')
  expect(shots(g).filter(b => g.active.has(b.id))).toHaveLength(6)
})

test('soaked, what is soft carries water, heavier, to what it lands on; what is hard sheds it', () => {
  const wets = (hard: number) =>
    seeded(() => {
      const g = dropped(h => void (far(h), bug(h, 12, 0)), thing({ matter: { hard }, density: 0.3, width: 0.5, height: 0.3 }), 12, 4)
      const s = shot(g)!
      const dry = s.mass
      const b = bugs(g).find(o => o.x < 20)!
      s.soak = 4
      tick(g)
      const heavier = shot(g)!.mass / dry
      let soaked = false
      run(g, () => (soaked ||= b.soak > 0), 60)

      return { heavier: heavier > 1.2, soaked }
    })
  expect(wets(0.05)).toEqual({ heavier: true, soaked: true })
  expect(wets(0.9)).toEqual({ heavier: false, soaked: false })
})

test('what it has soaked up it keeps as it slides along, and lets go of it in what it runs into', () => {
  seeded(() => {
    const g = dropped(h => void (far(h), bug(h, 16, 0)), thing({ matter: { hard: 0.1 }, density: 0.4, friction: 0, width: 0.6, height: 0.4 }), 12, 0.35, 6)
    const b = bugs(g).find(o => o.x < 20)!
    shot(g)!.soak = 4
    run(g, h => shot(h)!.x > 14.2, 80)
    expect(shot(g)!.landed).toBeGreaterThan(0)
    expect(shot(g)!.carries?.wet).toBe(1)
    expect(b.soak).toBe(0)
    run(g, () => b.soak > 0, 60)
    expect(b.soak).toBeGreaterThan(0)
    expect(shot(g)!.carries).toBe(null)
  })
})

test('what being soaked makes into something wet still brings the water it took up', () => {
  seeded(() => {
    const wet: Turn = { name: 'Sog', density: 1.5, scale: 1, move: 'none', matter: matterOf({ wet: 0.8, hard: 0.1 }) }
    const g = dropped(h => void (far(h), bug(h, 14, 0)), thing({ matter: { hard: 0.1 }, density: 0.3, width: 0.9, height: 0.6, turns: { wet } }), 12, 6)
    const b = bugs(g).find(o => o.x < 20)!
    shot(g)!.soak = 4
    turnInto(g, shot(g)!, 'wet')
    expect(shot(g)!.spec!.name).toBe('Sog')
    run(g, () => b.soak > 0, 60)
    expect(b.soak).toBeGreaterThan(0)
  })
})

test('the more it holds, the farther it splashes as it is dashed down', () => {
  const wet = (size: number) =>
    seeded(() => {
      const g = dropped(h => void (far(h), bug(h, 14.6, 0)), thing({ matter: { hard: 0.1 }, density: 0.2, width: size, height: size }), 12, 6)
      const b = bugs(g).find(o => o.x < 20)!
      shot(g)!.soak = 4
      let soaked = false
      run(g, () => (soaked ||= b.soak > 0), 60)

      return soaked
    })
  expect([wet(0.4), wet(1.4)]).toEqual([false, true])
})

test('shocked in the air, what conducts keeps the charge until it touches something', () => {
  const jolts = (conducts: number) =>
    seeded(() => {
      const g = dropped(h => void (far(h), bug(h, 12, 0)), thing({ matter: { conducts, hard: 0.6 }, density: 0.2, width: 0.4, height: 0.3 }), 12, 3)
      const s = shot(g)!
      const b = bugs(g).find(o => o.x < 20)!
      s.zap = 0.2
      s.jolted = 0.5
      tick(g)
      const kept = !!shot(g)!.carries
      let shocked = false
      run(g, () => (shocked ||= b.zap > 0 || b.dead), 60)

      return { kept, shocked }
    })
  expect(jolts(0.9)).toEqual({ kept: true, shocked: true })
  expect(jolts(0)).toEqual({ kept: false, shocked: false })
})

test('the turn waits for what is still about, and no longer', () => {
  const g = dropped(far, thing({ after: 'prowl' }), 20, 0.6)
  run(g, h => shot(h)!.landed >= 0)
  expect(stirring(g)).toBe(true)
  run(g)
  expect(stirring(g)).toBe(false)
  // And one with nothing to do holds nothing up.
  const h = dropped(far, thing(), 20, 0.6)
  run(h, k => shot(k)!.landed >= 0)
  expect(stirring(h)).toBe(false)
})

test('what prowls springs up on to a ledge it can reach the top of, and goes on along it', () => {
  /** Whether it got the bug that lives at the far end of a ledge so high. */
  const got = (high: number, after: After) =>
    seeded(() => {
      const g = dropped(
        h => {
          far(h)
          crag(h, 17, 0, 6, high)
          bug(h, 17.6, high)
        },
        thing({ after, matter: { hard: 0.3, sharp: 0.3 } }),
        12,
        0.6,
        2,
      )
      run(g, undefined, 200)

      return !bugs(g).some(b => b.x < 21)
    })
  for (const high of [0.8, 1.6]) expect(got(high, 'prowl')).toBe(true)
  expect(got(3, 'prowl')).toBe(false)
  expect(got(1.6, 'rest')).toBe(false)
})

test('it springs over a thin wall as over a thick one, whatever its size, and up a step from wherever its feet are', { timeoutMs: 30_000 }, () => {
  /** Whether it got the bug past a wall so wide and high (on it, if there is room), let go at x. */
  const got = (wide: number, high: number, x: number, size: [number, number]) =>
    seeded(() => {
      const g = dropped(
        h => {
          far(h)
          crag(h, 17 + wide / 2, 0, wide, high)
          bug(h, 18.4, wide > 2 ? high : 0)
        },
        thing({ after: 'prowl', width: size[0], height: size[1], matter: { hard: 0.3, sharp: 0.3 } }),
        x,
        0.6,
        2,
      )
      run(g, undefined, 200)

      return !bugs(g).some(b => b.x < 21)
    })
  for (const size of [[0.5, 0.45], [0.8, 0.9], [1.1, 0.8]] as [number, number][]) {
    for (const [wide, high] of [[0.25, 1.1], [0.25, 1.6], [0.6, 1.4], [4, 1.3]] as const) {
      for (const x of [13, 14.3, 15.6]) expect(`${size} over ${wide} by ${high} from ${x}: ${got(wide, high, x, size)}`).toBe(`${size} over ${wide} by ${high} from ${x}: true`)
    }
  }
})

test('what goes about holds on to what it has caught until it is done with it, and then goes on to the next', () => {
  for (const after of ['prowl', 'climb', 'hop', 'flap'] as const) {
    const g = seeded(() =>
      dropped(
        h => {
          far(h)
          bug(h, 15, 0)
          bug(h, 18, 0)
        },
        thing({ after, width: 0.8, height: 0.8, density: 0.7, matter: { hard: 0.25, sharp: 0.25 } }),
        15,
        1.7,
      ),
    )
    const first = bugs(g).find(b => b.x < 16)!.id
    /** Ticks since it first touched the bug, and how many of them it was off it. */
    let on = 0
    let off = 0
    seeded(() =>
      run(g, h => {
        const [b, s] = [h.bodies.find(o => o.id === first && !o.dead), shot(h)!]
        if (b && s.landed >= 0) {
          on++
          if (Math.hypot(b.x - s.x, b.y - s.y) > 1.05) off++
        }

        return !b
      }),
    )
    // (About a second, for something a little harder and keener than a bug.)
    expect(`${after} ${on > 10 && on < 35} ${off < 4}`).toBe(`${after} true true`)
    seeded(() => run(g))
    expect(`${after} ${bugs(g).filter(b => b.x < 20).length}`).toBe(`${after} 0`)
  }
})

test('it goes after the bug it would soonest be done with, over the back of one it cannot get through', () => {
  for (const after of ['prowl', 'climb', 'hop', 'flap'] as const) {
    seeded(() => {
      const g = dropped(
        h => {
          far(h)
          critter(h, 'ironback', 14.5, 0)
          bug(h, 17, 0)
        },
        thing({ after, width: 0.8, height: 0.7, density: 0.7, matter: { hard: 0.25, sharp: 0.25 } }),
        12.6,
        0.6,
      )
      run(g)
      expect(`${after} ${bugs(g).filter(b => b.x < 21 && b.kin?.key === 'bug').length}`).toBe(`${after} 0`)
    })
  }
})

test('a small copy of a thing is fainter than the whole of it, and one that has grown is stronger: to the eye, to the ear and to bugs', () => {
  const [small, whole, big] = [0.5, 1, 1.4].map(scale =>
    seeded(() => {
      const g = dropped(
        h => {
          far(h)
          // (Out of reach of what little half of it draws.)
          bug(h, 18, 0)
        },
        thing({ loud: 0.5, bright: 0.5, lure: 0.5, width: 0.6, height: 0.6 }),
        13,
        1.4,
      )
      const b = shot(g)!
      b.scale = scale
      const light = lightAt(g, 13, 3)
      let heard = 0
      run(
        g,
        h => {
          heard = Math.max(heard, ...h.heard.map(n => n.loud))

          return false
        },
        80,
      )

      return { light, heard, came: 18 - bugs(g).find(o => o.x < 20)!.x }
    }),
  )
  for (const k of ['light', 'heard', 'came'] as const) {
    expect(`${k} ${small![k] < whole![k] * 0.8}`).toBe(`${k} true`)
    expect(`${k} ${big![k] > whole![k] * 1.05}`).toBe(`${k} true`)
  }
})

test('the smaller the pieces it is in, the sooner each is done going about', () => {
  /** How long the longest of it goes about once it is down, in pieces as many as this. */
  const about = (count: number) =>
    seeded(() => {
      const g = flung(far, thing({ after: 'prowl', ability: count ? 'swarm' : 'none', power: powerOf({ count }) }), { x: 0.9, y: 0.5 })
      for (let i = 0; i < 6; i++) tick(g)
      if (count) trigger(g)
      let most = 0
      run(g, h => {
        for (const b of shots(h)) if (b.landed >= 0) most = Math.max(most, b.stir)

        return false
      })

      return most
    })
  expect(about(0)).toBeGreaterThan(STIR - 0.1)
  // (Eight of them are each half as big across, near enough.)
  expect(about(8)).toBeGreaterThan(STIR * 0.4)
  expect(about(8)).toBeLessThan(STIR * 0.55)
})

test('a swarm of what prowls is a pack', () => {
  seeded(() => {
    const g = flung(
      h => {
        far(h)
        bug(h, 15, 0)
        bug(h, 17, 0)
      },
      thing({ after: 'prowl', ability: 'split', power: powerOf({ count: 3 }), width: 1, height: 0.8 }),
      { x: 1, y: 1.2 },
    )
    for (let i = 0; i < 20; i++) tick(g)
    trigger(g)
    run(g)
    expect(bugs(g).filter(b => b.x < 20)).toHaveLength(0)
  })
})

test('what is soft and lies on a bug smothers it, shell or no shell; what is hard, or covers little of it, does not', () => {
  /** What becomes of a bug of this kind with a thing let down on it. */
  const under = (kind: 'bug' | 'ironback' | 'broodmother', over: Parameters<typeof thing>[0]) =>
    seeded(() => {
      let id = 0
      const g = dropped(
        h => {
          far(h)
          id = (kind === 'bug' ? bug(h, 15, 0) : critter(h, kind, 15, 0)).id
        },
        thing({ density: 0.12, bounce: 0, ...over }),
        15,
        1.9,
      )
      let said = ''
      run(g, h => {
        if (/smothered/.test(h.banner?.text ?? '')) said = 'smothered'

        return false
      })

      return `${g.bodies.some(b => b.id === id && !b.dead) ? 'lives' : 'dies'} ${said} ${bugs(g).length}`.replace(/ +/g, ' ')
    })
  const pillow = { width: 1.8, height: 1, matter: { hard: 0.05 } }
  expect(under('bug', pillow)).toBe('dies smothered 1')
  expect(under('ironback', pillow)).toBe('dies smothered 1')
  // (Her young with her: nothing gets out from under it.)
  expect(under('broodmother', pillow)).toBe('dies smothered 1')
  expect(under('ironback', { ...pillow, matter: { hard: 0.6 } })).toBe('lives 2')
  expect(under('ironback', { width: 0.25, height: 0.2, matter: { hard: 0.05 } })).toBe('lives 2')
})

test('what bugs love, or fear, they go on loving or fearing where it went, once it has burst, for a while', () => {
  /** How far a bug 4 m off has come toward where a thing went off. */
  const came = (lure: number, ability: 'tornado' | 'explode' | 'implode' = 'explode') =>
    seeded(() => {
      const g = dropped(
        h => {
          far(h)
          bug(h, 16, 0)
        },
        thing({ ability, lure, width: 0.3, height: 0.3, power: powerOf({ strength: 0, reach: 1 }), matter: { explodes: 0 } }),
        11.5,
        0.4,
      )
      trigger(g)
      expect(shots(g).length).toBe(0)
      run(g)

      return 16 - (bugs(g).find(o => o.x < 22)?.x ?? 16)
    })
  expect(came(0)).toBeLessThan(0.3)
  expect(came(0.9)).toBeGreaterThan(2)
  expect(came(-0.9)).toBeLessThan(-2)
  expect(came(0.9, 'implode')).toBeGreaterThan(2)
})

test('a bug shows what it feels: hearts over what it loves, frights over what it fears', () => {
  const shown = (lure: number) =>
    seeded(() => {
      const g = dropped(
        h => {
          far(h)
          bug(h, 16, 0)
        },
        thing({ lure }),
        12.5,
        0.6,
      )
      const kinds = new Set<string>()
      run(g, h => {
        for (const p of h.particles) if (p.kind === 'heart' || p.kind === 'fright') kinds.add(p.kind)

        return false
      })

      return [...kinds].join(' ')
    })
  expect(shown(0.8)).toBe('heart')
  expect(shown(-0.8)).toBe('fright')
  expect(shown(0)).toBe('')
})

test('bugs that run up against a wall, one behind the other, come to no harm by it', () => {
  seeded(() => {
    const g = dropped(
      h => {
        crag(h, 14, 0, 0.6, 3)
        crag(h, 10.4, 0, 0.6, 3)
        bug(h, 24.8, 0)
        for (const x of [15.4, 16.6, 17.8]) bug(h, x, 0)
      },
      thing({ lure: 1, after: 'rest' }),
      12.2,
      0.6,
    )
    run(g)
    expect(bugs(g).length).toBe(4)
    expect(Math.min(...bugs(g).map(b => b.x))).toBeLessThan(15)
  })
})
