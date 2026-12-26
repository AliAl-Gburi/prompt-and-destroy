// A scene to try a law in: bare ground, what a test puts on it, and a thing to fling.
import {
  dice,
  fire,
  INERT,
  matterOf,
  sandbox,
  tick,
  type Ability,
  type Body,
  type Game,
  type Matter,
  type Power,
  type ShotSpec,
} from '../../hooks/engine'

export function powerOf(over: Partial<Power> = {}): Power {
  return {
    name: '',
    from: [0, 0],
    facing: 'right',
    aim: 'target',
    round: {
      art: '',
      look: '',
      width: 0.15,
      height: 0.15,
      color: '#ffd166',
      count: 5,
      every: 0.1,
      spread: 4,
      speed: 18,
      gravity: 0.6,
      punch: 1,
      blast: 0,
      pierce: 'none',
      bounce: 0,
      matter: INERT,
      life: 2,
      fade: false,
      turn: 'spin',
      trail: '',
    },
    ...over,
  }
}

let made = 0

/** A plain thing, half a meter and a bit across, that does nothing but what `over` says. */
export function thing(over: Omit<Partial<ShotSpec>, 'matter'> & { matter?: Partial<Matter> } = {}): ShotSpec {
  const { matter, ...rest } = over

  return {
    id: `thing-${++made}`,
    prompt: 'thing',
    name: 'Thing',
    width: 0.6,
    height: 0.6,
    density: 1,
    friction: 0.6,
    bounce: 0.1,
    color: '#8899aa',
    shape: 'box',
    points: [],
    ability: 'none',
    power: powerOf(),
    traits: [],
    art: '',
    quip: '',
    ...rest,
    matter: matterOf({ hard: 0.4, ...matter }),
  }
}

/** A thing with two powers, the settings of each given. */
export function twice(a: Ability, b: Ability, pa: Partial<Power> = {}, pb: Partial<Power> = {}, over: Parameters<typeof thing>[0] = {}): ShotSpec {
  return thing({ ability: a, power: powerOf({ name: `First ${a}`, ...pa }), second: { ability: b, power: powerOf({ name: `Second ${b}`, ...pb }) }, ...over })
}

/** Runs `f` with the world's dice loaded to fall the same way every time. */
export function seeded<T>(f: () => T, seed = 1): T {
  const fair = dice.roll
  let s = seed
  dice.roll = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
  try {
    return f()
  } finally {
    dice.roll = fair
  }
}

/** The scene `build` makes, settled, with `item` just flung along `aim`. */
export function flung(build: (g: Game) => void, item: ShotSpec, aim = { x: 1.6, y: 1 }): Game {
  const g = sandbox(build)
  g.loaded = item
  g.phase = 'aiming'
  g.aim = aim
  if (!fire(g)) throw new Error('it did not fly')

  return g
}

/** The scene `build` makes with `item` set down at x, y as though it had just been flung there, falling. */
export function dropped(build: (g: Game) => void, item: ShotSpec, x: number, y: number, vx = 0): Game {
  const g = flung(build, item)
  const b = shot(g)!
  b.x = x
  b.y = y
  b.vx = vx
  b.vy = 0

  return g
}

export function shots(g: Game): Body[] {
  return g.bodies.filter(b => b.kind === 'shot' && !b.dead)
}

export function shot(g: Game): Body | undefined {
  return shots(g)[0]
}

export function bugs(g: Game): Body[] {
  return g.bodies.filter(b => b.kind === 'bug' && !b.dead)
}

/** Ticks until `done`, or the turn is over, or `limit` ticks; answers how many. */
export function run(g: Game, done: (g: Game) => boolean = () => false, limit = 420): number {
  for (let i = 0; i < limit; i++) {
    if (g.phase !== 'flying' || done(g)) return i
    tick(g)
  }

  return limit
}

/** `n` to `places` decimals, to compare what adds up to nearly the same. */
export function about(n: number, places = 1): number {
  const k = 10 ** places

  // (Never a minus nothing.)
  return Math.round(n * k) / k + 0
}
