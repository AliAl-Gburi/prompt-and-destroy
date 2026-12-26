// Machines that run on the clock, and doors that open to what a thing is.
import { expect, test } from 'claude-code/testing'

import { DT, block, bug, cloneGame, critter, dice, fire, freeze, makeJoint, matterOf, tick, type Body, type Game } from '../hooks/engine'
import { matterWords } from '../hooks/forge'
import { fly } from '../hooks/replay'
import { belt, door, idle, poseOf, press, saw, setClock, swing, wheel, type Machine } from '../hooks/world'
import { about, bugs, dropped, flung, run, seeded, shot, shots, thing } from './kit/world'

const far = (g: Game) => void bug(g, 24.5, 0)
const bodyOf = (g: Game, m: Machine): Body => g.bodies.find(b => b.id === m.body)!

/** `build`'s world with the turn begun and nothing going on in it, for `ticks` ticks. */
function running(build: (g: Game) => void, ticks: number): Game {
  return seeded(() => {
    const g = flung(h => void (far(h), build(h)), thing({ width: 0.3, height: 0.3 }), { x: 0.4, y: 0.3 })
    for (let i = 0; i < ticks; i++) {
      // (The turn held open, however little happens.)
      g.phaseTime = Math.min(g.phaseTime, 0.5)
      tick(g)
    }

    return g
  })
}

test('a machine is where the clock says, and moves as fast as that takes', () => {
  let ms: Machine[] = []
  const g = running(h => {
    ms = [swing(h, 14, 8, 4, 0.6, 3, 0.9), saw(h, 17, 1, 17, 5, 0.6, 2.5), press(h, 20, 5, 0.1, 1.4, 1, 3)]
  }, 40)
  for (const m of g.machines) {
    const b = bodyOf(g, m)
    const at = poseOf(m, g.clock)
    expect(Math.hypot(b.x - at.x, b.y - at.y)).toBeLessThan(0.02)
    // Its speed is what the step just gone took.
    const was = poseOf(m, g.clock - DT)
    expect(Math.abs(b.vx - (at.x - was.x) / DT)).toBeLessThan(0.01)
    expect(Math.abs(b.vy - (at.y - was.y) / DT)).toBeLessThan(0.01)
  }
  expect(ms).toHaveLength(3)
  // A whole period on, it is where it was.
  for (const m of ms.slice(0, 2)) {
    const p = poseOf(m, 1.1)
    const q = poseOf(m, 1.1 + m.period)
    expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeLessThan(1e-6)
  }
})

test('a press breaks what it comes down on: a bug, a jar', () => {
  const g = running(h => {
    press(h, 14, 4.5, 0.12, 2, 1, 2.4)
    bug(h, 13.6, 0)
    block(h, 'glass', 14.5, 0, 0.5, 0.6)
  }, 90)
  expect(bugs(g).filter(b => b.x < 20)).toHaveLength(0)
  expect(g.bodies.some(b => b.mat === 'glass')).toBe(false)
})

test('something as hard as steel jams a press; it comes to no harm; something soft is squashed flat, and lives', () => {
  const lowest = (hard: number, density: number) =>
    seeded(() => {
      let m: Machine | undefined
      const g = dropped(h => void (far(h), (m = press(h, 14, 4.5, 0.12, 2, 1, 2.4))), thing({ matter: { hard }, density }), 14, 0.35)
      const id = m!.body
      // (Under the press while it waits at its top.)
      setClock(g, 24)
      let low = 99
      for (let i = 0; i < 120; i++) {
        g.phaseTime = Math.min(g.phaseTime, 0.5)
        tick(g)
        const b = g.bodies.find(o => o.id === id)!
        low = Math.min(low, b.y - b.hh)
      }

      return { low, alive: shots(g).length }
    })
  const steel = lowest(0.95, 7)
  expect(steel.low).toBeGreaterThan(0.45)
  expect(steel.alive).toBe(1)
  const sponge = lowest(0.05, 0.2)
  expect(sponge.low).toBeLessThan(0.2)
  expect(sponge.alive).toBe(1)
})

test('a press breaks the biggest once a turn, then lifts off it, however it lies; and it goes back to where it lives', { timeoutMs: 30_000 }, () => {
  for (const [at, a] of [[14, 0], [14.6, 0.8], [13.4, -0.8], [14.8, 1.6], [14, 1.6], [13.1, 1.6]] as const) {
    let boss!: Body
    const g = running(h => {
      boss = critter(h, 'grandshell', 17.6, 0)
      press(h, 14, 2.6, 0.04, 2, 2, 3)
    }, 1)
    boss.x = at
    boss.y = 0.95
    boss.a = a
    let low = 9
    let fast = 0
    for (let i = 0; i < 260; i++) {
      g.phaseTime = Math.min(g.phaseTime, 0.5)
      tick(g)
      low = Math.min(low, boss.y)
      fast = Math.max(fast, Math.abs(boss.vx))
    }
    expect(boss.lives).toBe(2)
    expect(g.bodies.includes(boss)).toBe(true)
    // It is not squeezed into the ground, nor out from under across the world.
    expect(low).toBeGreaterThan(0.2)
    expect(fast).toBeLessThan(6)
    if (Math.abs(boss.a) < 0.3) expect(Math.abs(boss.x - 17.6)).toBeLessThan(0.6)
  }
})

test('frost and a shock stop a machine, and it goes on after from where it was', () => {
  for (const stop of [(b: Body) => void (b.frost = 1), (b: Body) => void (b.zap = 0.2)]) {
    seeded(() => {
      let m: Machine | undefined
      const g = running(h => void (m = saw(h, 14, 1, 14, 5, 0.6, 2.5)), 10)
      const live = g.machines.find(x => x.id === m!.id)!
      const b = bodyOf(g, live)
      stop(b)
      tick(g)
      const y = b.y
      for (let i = 0; i < 12; i++) tick(g)
      expect(Math.abs(b.y - y)).toBeLessThan(0.01)
      expect(live.late).toBeGreaterThan(0.3)
      for (let i = 0; i < 90; i++) {
        g.phaseTime = Math.min(g.phaseTime, 0.5)
        tick(g)
      }
      const at = poseOf(live, g.clock)
      expect(Math.hypot(b.x - at.x, b.y - at.y)).toBeLessThan(0.02)
      expect(Math.abs(b.y - y)).toBeGreaterThan(0.01)
    })
  }
})

test('eaten through, a machine comes loose and falls', () => {
  let m: Machine | undefined
  const g = running(h => void (m = swing(h, 14, 8, 3, 0.6, 3, 0.8)), 5)
  const b = bodyOf(g, m!)
  b.decay = 1
  let low = 99
  for (let i = 0; i < 60; i++) {
    g.phaseTime = Math.min(g.phaseTime, 0.5)
    tick(g)
    low = Math.min(low, g.bodies.find(o => o.kind === 'block')?.y ?? 99)
  }
  expect(g.machines).toHaveLength(0)
  expect(low).toBeLessThan(1)
})

test('sails are canvas: a touch of cold stops them dead, and a touch of flame burns them off their pin', () => {
  /** What becomes of a wheel that a thing of this heat is flung into. */
  const after = (heat: number) =>
    seeded(() => {
      const g = flung(q => void (far(q), wheel(q, 12, 3, 2, 1, 2)), thing({ density: 0.6, matter: { heat } }), { x: 2.3, y: 0.55 })
      let stopped = false
      run(g, h => {
        const b = h.bodies.find(o => o.kind === 'machine')
        if (b && b.frost > 0) stopped = true

        return false
      })

      return { stopped, stands: g.machines.some(m => m.kind === 'wheel') }
    })
  expect(after(0)).toEqual({ stopped: false, stands: true })
  expect(after(-0.9)).toEqual({ stopped: true, stands: true })
  expect(after(0.8)).toEqual({ stopped: false, stands: false })
})

test('a machine frozen in one shot still stands as the next flies by; what is not one has long thawed', () => {
  seeded(() => {
    const g = flung(q => void (far(q), block(q, 'stone', 16, 0, 1, 1), wheel(q, 12, 3, 2, 1, 2)), thing({ density: 0.6, matter: { heat: -0.9 } }), { x: 2.3, y: 0.55 })
    const sails = () => g.bodies.find(o => o.kind === 'machine')!
    const stone = g.bodies.find(o => o.mat === 'stone')!
    freeze(stone, 0.9)
    // Its turn a long one, as they are where there is more to come down.
    for (let i = 0; i < 200; i++) {
      g.phaseTime = Math.min(g.phaseTime, 0.5)
      tick(g)
    }
    run(g, () => false, 1000)
    expect(g.phase).not.toBe('flying')
    const a = about(sails().a, 3)
    g.loaded = thing()
    g.phase = 'aiming'
    g.aim = { x: 1.2, y: 0.6 }
    expect(fire(g)).toBe(true)
    run(g, () => false, 50)
    expect(sails().frost).toBeGreaterThan(0)
    expect(about(sails().a, 3)).toBe(a)
    expect(stone.frost).toBe(0)
  })
})

test('frozen, a machine is brittle: a good knock snaps it off its pin, steel wanting a weightier one than wood; one that is not frozen only shrugs', () => {
  /** Whether it still stands after a thing of this weight is flung into it, frozen or not. */
  const stands = (build: (g: Game) => void, density: number, frozen: boolean) =>
    seeded(() => {
      const g = flung(q => void (far(q), build(q)), thing({ density }), { x: 2.3, y: 0.55 })
      if (frozen) freeze(g.bodies.find(o => o.kind === 'machine')!, 0.9)
      run(g, () => false, 120)

      return g.machines.length > 0
    })
  const sails = (g: Game) => void wheel(g, 12, 3, 2, 1, 2)
  const gate = (g: Game) => void door(g, 13, 0, 0.5, 6, 'noise', 13, 8)
  expect([stands(sails, 0.8, false), stands(sails, 0.8, true)]).toEqual([true, false])
  expect([stands(gate, 3, false), stands(gate, 0.8, true), stands(gate, 3, true)]).toEqual([true, true, false])
})

test('a swinging weight knocks aside what it meets', () => {
  const g = running(h => {
    swing(h, 14, 5, 4.2, 0.6, 2.4, 1.1)
    block(h, 'wood', 14.4, 0, 0.6, 0.8)
  }, 60)
  const b = g.bodies.find(o => o.mat === 'wood')
  expect(!b || Math.abs(b.x - 14.4) > 1).toBe(true)
})

test('a blade cuts up what is soft, and grinds what is not', () => {
  const met = (hard: number) =>
    seeded(() => {
      const g = dropped(h => void (far(h), saw(h, 14, 1.4, 14, 1.4, 0.8, 2)), thing({ matter: { hard } }), 14, 4)
      run(g, () => false, 40)

      return shots(g).length
    })
  expect(met(0.1)).toBeGreaterThan(1)
  expect(met(0.95)).toBe(1)
  const g = running(h => void saw(h, 14, 1, 14, 1, 0.7, 2), 3)
  bug(g, 15.05, 0)
  for (let i = 0; i < 5; i++) tick(g)
  expect(bugs(g).filter(b => b.x < 20)).toHaveLength(0)
})

test('a belt carries along what lies on it, and a wheel bats away what comes at it', () => {
  const g = running(h => {
    belt(h, 14, 0.4, 6, 2)
    block(h, 'wood', 12.4, 0.42, 0.5, 0.5)
  }, 30)
  const b = g.bodies.find(o => o.mat === 'wood')!
  expect(b.x).toBeGreaterThan(13.4)
  const h = seeded(() => {
    const k = flung(q => void (far(q), wheel(q, 12, 3, 2, 2, 3)), thing(), { x: 2.2, y: 0.55 })
    run(k, () => false, 40)

    return k
  })
  expect(shot(h)!.x).toBeLessThan(12)
})

/** Whether the door behind which a bug hides opened to `item`, let go at 12, y. */
function opened(kind: 'weight' | 'light' | 'noise' | 'spark', over: Parameters<typeof thing>[0], y = 1.5, before: (g: Game) => void = () => {}): boolean {
  return seeded(() => {
    const g = dropped(h => void (far(h), door(h, 16, 0, 0.5, 3, kind, 12, kind === 'weight' ? 0 : 1.2)), thing(over), 12, y)
    before(g)
    run(g)

    return g.machines.find(m => m.kind === 'door')!.open > 0.9
  })
}

test('each door opens to its own sense, and to nothing else, and stays open', () => {
  expect(opened('weight', { density: 4 })).toBe(true)
  expect(opened('weight', { density: 0.2 })).toBe(false)
  expect(opened('light', { bright: 0.9 })).toBe(true)
  expect(opened('light', { bright: 0 })).toBe(false)
  expect(opened('noise', { loud: 0.9 })).toBe(true)
  expect(opened('noise', { loud: 0.05 })).toBe(false)
  expect(opened('spark', { matter: { electric: 0.8, conducts: 0.8 } })).toBe(true)
  expect(opened('spark', { matter: { conducts: 0.8 } })).toBe(false)
  // What burns is light too; a bright, loud, light thing does not weigh on a plate.
  expect(opened('light', { matter: { burns: 0.9 } }, 1.5, g => void (shot(g)!.fire = 3))).toBe(true)
  expect(opened('weight', { density: 0.2, bright: 1, loud: 1 })).toBe(false)
})

test('only what the card calls live is live: a fainter charge opens nothing, stops nothing and shocks nobody', () => {
  for (const electric of [0.05, 0.15, 0.25, 0.3, 0.5, 0.9]) {
    const live = matterWords(matterOf({ electric })).includes('live')
    expect(`${electric} ${live}`).toBe(`${electric} ${electric >= 0.3}`)
    const over = { matter: { electric, conducts: 0.5, hard: 0.1 }, density: 0.3 }
    expect(`${electric} opens ${opened('spark', over)}`).toBe(`${electric} opens ${live}`)
    /** Whether anything but itself had a charge run through it, lying on `build`'s. */
    const shocks = (build: (g: Game) => void) =>
      seeded(() => {
        const g = dropped(h => void (far(h), build(h)), thing(over), 14, 1.6)
        let any = false
        run(g, h => (any ||= h.bodies.some(b => b.kind !== 'shot' && b.zap > 0)))

        return any
      })
    expect(`${electric} a shell ${shocks(h => critter(h, 'ironback', 14, 0))}`).toBe(`${electric} a shell ${live}`)
    expect(`${electric} a belt ${shocks(h => belt(h, 14, 0.5, 3, 0))}`).toBe(`${electric} a belt ${live}`)
  }
})

test('a sensor let into something that lies there feels whatever touches any of it, not only what comes by the sensor', () => {
  const opens = (into: boolean) =>
    seeded(() => {
      const live = thing({ matter: { electric: 0.8, conducts: 0.8 }, width: 0.5, height: 0.5 })
      const g = dropped(h => {
        far(h)
        const floor = block(h, 'metal', 14, 0, 8, 0.25)
        door(h, 20, 0, 0.5, 3, 'spark', 11, 0.4, into ? { through: floor } : {})
      }, live, 16.5, 1.2)
      run(g)

      return g.machines.find(m => m.kind === 'door')!.open > 0.9
    })
  expect([opens(true), opens(false)]).toEqual([true, false])
})

test('a shock on its motor opens any door; so does eating it away', () => {
  for (const kind of ['weight', 'light', 'noise', 'spark'] as const) {
    const g = running(h => void door(h, 16, 0, 0.5, 3, kind, 12, 1.2), 3)
    bodyOf(g, g.machines[0]!).zap = 0.2
    for (let i = 0; i < 40; i++) tick(g)
    expect(g.machines[0]!.open).toBe(1)
  }
  const g = running(h => void door(h, 16, 0, 0.5, 3, 'weight', 12, 0), 3)
  bodyOf(g, g.machines[0]!).decay = 1
  tick(g)
  expect(g.machines).toHaveLength(0)
})

test('a door that opens lets through what was behind it', () => {
  seeded(() => {
    const g = dropped(h => void (far(h), door(h, 16, 0, 0.5, 2.5, 'weight', 12, 0), bug(h, 18, 0)), thing({ density: 5, after: 'prowl' }), 12, 1)
    run(g)
    expect(bugs(g).filter(b => b.x < 20)).toHaveLength(0)
  })
})

test('a copy of the game shares no machine with it, and two runs from one clock agree', () => {
  const build = (h: Game) => {
    far(h)
    saw(h, 14, 1, 14, 5, 0.6, 2.5)
    door(h, 18, 0, 0.5, 3, 'weight', 12, 0)
  }
  const g = flung(build, thing(), { x: 1.6, y: 1 })
  const twin = cloneGame(g)
  for (const m of twin.machines) m.late = 99
  for (const s of twin.sensors) s.on = true
  expect(g.machines.some(m => m.late === 99)).toBe(false)
  expect(g.sensors.some(s => s.on)).toBe(false)
  const go = () =>
    seeded(() => {
      const h = flung(build, thing({ matter: { hard: 0.7 } }), { x: 1.9, y: 0.7 })
      h.clock = 1234.5
      fly(h)

      return h.bodies.map(b => `${b.x.toFixed(4)},${b.y.toFixed(4)}`).join(' ')
    })
  expect(go()).toBe(go())
  expect(typeof dice.roll()).toBe('number')
})

test('between turns the clock goes on: what runs is where it has got to, with what sticks to it, and what is stopped has stayed', () => {
  let a: Machine | undefined
  let b: Machine | undefined
  const g = running(h => {
    a = swing(h, 14, 8, 4, 0.6, 3, 0.9)
    b = saw(h, 20, 1, 20, 5, 0.6, 2.5)
  }, 10)
  const weight = bodyOf(g, a!)
  const blade = bodyOf(g, b!)
  const stuck = block(g, 'wood', weight.x, weight.y - 0.9, 0.3, 0.3)
  g.joints.push(makeJoint(stuck, weight, weight.x, weight.y - 0.6))
  blade.frost = 5
  const gap = Math.hypot(stuck.x - weight.x, stuck.y - weight.y)
  const at = blade.y
  setClock(g, g.clock + 100.7)
  const now = poseOf(a!, g.clock)
  expect(Math.hypot(weight.x - now.x, weight.y - now.y)).toBeLessThan(1e-9)
  expect(Math.abs(Math.hypot(stuck.x - weight.x, stuck.y - weight.y) - gap)).toBeLessThan(1e-9)
  expect(Math.abs(blade.y - at)).toBeLessThan(1e-9)
  // In the terminal, a tick at a time.
  g.phase = 'waiting'
  const was = g.clock
  expect(idle(g)).toBe(true)
  expect(Math.abs(g.clock - was - 0.04)).toBeLessThan(1e-9)
  g.machines = []
  expect(idle(g)).toBe(false)
})

test('a turn waits for rubble in a running machine\'s way, and ends in time when a press is jammed', () => {
  seeded(() => {
    const jammed = dropped(h => void (far(h), press(h, 14, 4.5, 0.12, 2, 1, 2.4)), thing({ matter: { hard: 0.95 }, density: 7 }), 14, 0.35)
    run(jammed)
    expect(jammed.phase).not.toBe('flying')
    expect(jammed.phaseTime).toBeLessThan(15.6)
    // Left lying under a press at its top, a jar is not left there for the next turn.
    const g = flung(h => void (far(h), press(h, 14, 4.5, 0.12, 2, 1, 4)), thing({ width: 0.3, height: 0.3 }), { x: 0.4, y: 0.3 })
    block(g, 'glass', 14, 0, 0.5, 0.5)
    run(g)
    expect(g.bodies.some(b => b.mat === 'glass')).toBe(false)
  })
})
