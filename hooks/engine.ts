// Prompt & Destroy: the game itself. A small rigid-body physics solver in the
// style of Box2D-lite (contact clipping, accumulated impulses, warm starting)
// for boxes, convex polygons and circles, with pin joints for sticky things;
// the rules, and a half-block pixel renderer for the terminal (vector.ts draws
// the same game as SVG for the desktop).
//
// Pure TypeScript, so the surface module (game.tsx) and the headless tests
// share it. What things do of themselves is in nature.ts, what stands in their
// way and acts in world.ts, and the levels in levels.ts, all of which this
// calls and which call back into it. World units are meters, y points up, the ground's
// top is y = 0 and the launcher stands at x = 6.

import { barrierAt, paintMound, paintOver, paintUnder, placeAt, rockOf, type Pen } from './cells'
import { PLACE_NAMES, levelOf, type Place } from './levels'
import { STIR, lightAt, noise, smear, stepNature, stirOf, stirring, type Smear } from './nature'
import type { SoundName, Stuff } from './sound'
import {
  adamant,
  breakLoose,
  cutting,
  drift,
  flyApart,
  gateRound,
  holdRound,
  inTheWay,
  letsIn,
  placeMachines,
  portalAhead,
  rowOf,
  squashes,
  stepBarriers,
  stepMachines,
  stepZones,
  strain,
  shorted,
  windOf,
  type Machine,
  type Sensor,
  type Zone,
} from './world'

/** A move a click mid-air makes: the shape of `Ability` in ../types. */
export type Ability =
  | 'none'
  // On itself.
  | 'rocket'
  | 'dive'
  | 'boomerang'
  | 'leap'
  | 'seek'
  | 'teleport'
  | 'glide'
  | 'bounce'
  | 'ram'
  | 'heavy'
  | 'phase'
  | 'drill'
  | 'roll'
  | 'spin'
  | 'grow'
  | 'shrink'
  | 'aura'
  // Into many.
  | 'split'
  | 'swarm'
  | 'clone'
  | 'rain'
  | 'shatter'
  // Around it.
  | 'explode'
  | 'vortex'
  | 'implode'
  | 'gust'
  | 'shockwave'
  | 'nova'
  | 'quake'
  | 'lift'
  | 'tornado'
  | 'wave'
  | 'magnet'
  | 'lightning'
  | 'chain'
  // From it.
  | 'shoot'

export type Trait = 'floaty' | 'fragile' | 'sticky' | 'magnetic' | 'piercing'

/** What a thing sounds like, where it has a voice: the shape of `Voice` in ../types. */
export type Voice = 'none' | 'ring' | 'honk' | 'squeak' | 'mewl' | 'quack' | 'growl' | 'roar' | 'wail' | 'whistle' | 'chatter' | 'hum' | 'jingle'

export type Ammo = 'bullet' | 'laser' | 'water' | 'fire' | 'spike' | 'ball' | 'note' | 'star' | 'bubble' | 'gas' | 'zap'

export type Facing = 'right' | 'left' | 'up' | 'down' | 'around'

export type Aim = 'target' | 'ahead' | 'back' | 'up' | 'down'

/**
 * What a thing is made of and carries, as the world's chemistry and its
 * knocks read it: the shape of `Matter` in ../types. Each 0 to 1, but heat -1
 * (freezing) to 1 (burning). Blocks, bugs, shots and rounds all have these
 * twelve, and what happens where two meet follows from them alone.
 */
export type Matter = {
  heat: number
  burns: number
  explodes: number
  melts: number
  wet: number
  electric: number
  conducts: number
  acid: number
  dissolves: number
  /** How hard it is: 0 jelly or foam, 1 diamond. */
  hard: number
  /** The edge or point it strikes with: 0 blunt, 1 a razor. */
  sharp: number
  /** How much iron or steel is in it, which magnets pull. */
  iron: number
}

/** Matter that does nothing: middling hard, blunt, no heat, nothing to burn, melt, carry, eat or pull. */
export const INERT: Matter = { heat: 0, burns: 0, explodes: 0, melts: 0, wet: 0, electric: 0, conducts: 0, acid: 0, dissolves: 0, hard: 0.5, sharp: 0, iron: 0 }

/**
 * The world's dice: where sparks fly, how a blast spins what it throws, where
 * a swarm scatters. Fair; a test may load them so a throw plays out the same
 * every time.
 */
export const dice = { roll: Math.random }

/** The time of day, in ms, that the pane's game goes by; a test may set it as it will. */
export const wall = { now: () => Date.now() }

export function matterOf(m: Partial<Matter>): Matter {
  return { ...INERT, ...m }
}

/** The shape of `Round` in ../types: what a `shoot` fires, as the Forge made it. */
export type Round = {
  art: string
  look: Ammo | ''
  width: number
  height: number
  color: string
  count: number
  every: number
  spread: number
  speed: number
  gravity: number
  punch: number
  blast: number
  pierce: 'none' | 'glass' | 'all'
  bounce: number
  /** What it is: hot, wet, live, corrosive, as a thing's own matter. */
  matter: Matter
  life: number
  fade: boolean
  turn: 'point' | 'spin' | 'upright'
  trail: string
}

/**
 * The shape of `Power` in ../types: the power's name, how hard, how far and
 * how many, what it gives off, the move it makes next when it strikes
 * something, and for a `shoot`, from where it fires what. Items forged
 * before there were settings lack them: the move's own then.
 */
export type Power = {
  name: string
  from: [number, number]
  facing: Facing
  aim: Aim
  round: Round
  then?: Ability
  strength?: number
  reach?: number
  count?: number
  gives?: Matter | null
}

/** What a thing does of itself once it has landed: the shape of `After` in ../types. */
export type After = 'rest' | 'prowl' | 'hop' | 'burrow' | 'climb' | 'roll' | 'flap' | 'splash'

/** What the elements do to a thing: heat it, soak it, freeze it, shock it. */
export type State = 'hot' | 'wet' | 'cold' | 'shock'

/** What one of them makes of it, once: the shape of `Turn` in ../types. */
export type Turn = {
  name: string
  scale: number
  density: number
  bounce?: number
  color?: string
  matter?: Matter
  after?: After
  move: Ability
}

/** What the Forge made of a prompt: the shape of `Item` in ../types. */
export type ShotSpec = {
  id: string
  prompt: string
  name: string
  width: number
  height: number
  density: number
  friction: number
  bounce: number
  color: string
  shape: 'box' | 'circle' | 'polygon'
  points: [number, number][]
  ability: Ability
  power: Power
  matter: Matter
  traits: Trait[]
  art: string
  quip: string
  // Absent on what was forged before there was such a thing.
  take?: string
  loud?: number
  voice?: Voice
  bright?: number
  wind?: number
  lure?: number
  after?: After
  turns?: Partial<Record<State, Turn>>
  /** The power the second click fires. */
  second?: { ability: Ability; power: Power } | null
}

/** The Forge's state as the pane hands it over (`Forge` in ../types). */
export type ForgeView =
  | { status: 'idle' }
  | { status: 'forging'; id: string; prompt: string }
  | { status: 'ready'; item: ShotSpec; note: string | null }

type Kind = 'ground' | 'block' | 'bug' | 'shot' | 'machine'
export type Material =
  | 'ground'
  | 'rock'
  | 'wood'
  | 'stone'
  | 'glass'
  | 'concrete'
  | 'metal'
  | 'ice'
  | 'rubber'
  | 'keg'
  | 'cell'
  | 'tank'
  | 'vat'
  | 'cryo'
  | 'rope'
  | 'web'
  | 'slime'
  | 'thorn'
  | 'crystal'
  | 'glacier'
  | 'field'
  | 'bug'
  | 'shot'

/** How a body collides: boxes keep Box2D-lite's own clipper, the rest share a general one. */
export type ShapeKind = 'box' | 'poly' | 'circle'

/** A body's outline and mass per unit density, built once from a spec or a size. */
export type ShapeInfo = {
  shape: ShapeKind
  /** Vertices counter-clockwise around the center of mass, flat [x0, y0, x1, y1, ...]. */
  verts: number[]
  /** The outward unit normal of each edge (vertex i to i + 1), flat as `verts`. */
  norms: number[]
  /** A circle's radius; 0 otherwise. */
  rad: number
  /** Half the bounding box the art is drawn in. */
  hw: number
  hh: number
  /** The farthest point from the center of mass, for the broad phase. */
  r: number
  area: number
  /** Moment of inertia about the center of mass at density 1. */
  I1: number
  /** Where the art's box center sits in the body frame. */
  artX: number
  artY: number
}

export type Body = ShapeInfo & {
  id: number
  kind: Kind
  mat: Material
  x: number
  y: number
  a: number
  vx: number
  vy: number
  av: number
  mass: number
  invMass: number
  invI: number
  friction: number
  bounce: number
  color: number
  strength: number
  /** The impact this step; a blow past `strength` breaks the body. */
  hit: number
  /** Damage that adds up: knocks, a vortex's grinding. Past `strength` breaks too. */
  wear: number
  dead: boolean
  drag: number
  noGravity: number
  gscale: number
  /** Seconds left of a fiery trail behind it. */
  trail: number
  /** A sticky shot that has already stuck. */
  stuck: boolean
  /** A piece of a shattered shot. */
  shard: boolean
  /** The art's scale against the spec's size (split pieces are smaller, grown ones bigger). */
  scale: number
  spec: ShotSpec | null
  /** A shooting shot: how many rounds it has left to fire, steps until the next, and the power it fires them by. */
  ammoLeft: number
  ammoWait: number
  gun: Power | null
  /** The tick its power went off, for the flash drawn round it then (-1: not yet). */
  powerAt: number
  /** What it is made of and carries. */
  matter: Matter
  /** Seconds of fire left on it (0: not alight). */
  fire: number
  /** Heat taken toward catching fire, to 1. */
  kindle: number
  /** Seconds it stays soaked. */
  soak: number
  /** Cold taken toward freezing, to 1. */
  chill: number
  /** Seconds it stays frozen, brittle while it is. */
  frost: number
  /** Seconds of a shock showing on it. */
  zap: number
  /** Seconds of something corrosive left eating it. */
  corrode: number
  /** Seconds until it goes off, once lit (-1: not lit). */
  fuse: number
  /** How much of it fire, melting and corrosion have eaten, 0 to 1: gone at 1. */
  decay: number
  /** How much of that fire did, 0 to 1: how blackened it looks. */
  char: number
  /** Heat it has taken in and carries, 0 to 1: what conducts warms from what is hot, and cools in time. */
  warm: number
  /** Seconds left of what a move set going on it: chasing the nearest bug, passing through what stands, boring through it, grinding it, gliding, giving off its aura. */
  seek: number
  ghost: number
  /** Seconds left of slipping past whatever is flung: young, on their way out of a mother just burst. */
  slip: number
  /** How fast it rolls on, having landed rolling. */
  pace: number
  drill: number
  grind: number
  glide: number
  aura: number
  /** Driven: the seconds left of a push along `driveA`, up to `driveV`; and whether it turns round and comes back after that. */
  drive: number
  driveA: number
  driveV: number
  returns: boolean
  /** Coming down in a slam: what it lands on, and all round that, feels it. */
  slam: boolean
  /** How a shot was going as this step began: what it brings to what it runs into. */
  cameX: number
  cameY: number
  /** What the move that set its aura going, and its ghostly passage, was set to: they go on by it, whatever its power is now. */
  auraBy: Settings | null
  ghostBy: Settings | null
  /** How many times what it is made of weighs it weighs: a ram, a soaked thing. */
  weighs: number
  /** Its power, which goes off as it strikes, has gone off. */
  spent: boolean
  /** The move it makes when it next strikes something ('none': nothing). */
  armed: Ability
  /** The bug it is chasing (-1: none). */
  quarry: number
  /** What kind of bug it is (null: not a bug). */
  kin: Kin | null
  /** The part of a blow it does not feel, 0 to 1: rubber and jelly give, a shell does not. */
  give: number
  /** What it holds inside, spilt when it breaks open (null: it spills its own matter). */
  held: Matter | null
  /** How many times over it splits in two when a blow breaks it. */
  divide: number
  /** Wings that still work (0: none, or lost for good). */
  lift: number
  /** The two ends of a flier's beat, and the height it keeps: it flies one leg a turn, toward `goalX`. */
  homeX: number
  homeY: number
  awayX: number
  goalX: number
  /** It leapt clear this turn already. */
  startled: boolean
  /** Breaks it can still take (1: the next breaks it), and whether one was taken this turn. */
  lives: number
  guard: boolean
  // What it does of itself (nature.ts).
  /** When a shot first struck something (-1: not yet), and the seconds it is still about after that. */
  landed: number
  stir: number
  /** Which way it goes about: 1 right, -1 left. */
  face: number
  /** Seconds until it can leap, or flap, again. */
  rest: number
  /** Underground (1), or on its way up out of it (2). */
  under: number
  /** How fast it is walking, on its own feet (0: it is not). */
  gait: number
  /** When it was last heard, and when it last showed what it felt. */
  heard: number
  told: number
  /** Where a flier is drawn to, or driven (null: it keeps to its beat). */
  toward: { x: number; y: number } | null
  /** The heat that has gone into it, to 1, and the strongest shock through it since it was last looked at. */
  baked: number
  jolted: number
  /** The element that has just got the better of it, and those that have already turned it, a letter each. */
  turning: State | ''
  turned: string
  /** What it has taken up, water or a charge, and holds until it touches something. */
  carries: Matter | null
  // What the world does to it (world.ts).
  /** Fixed where it stands, as the land is, but breakable: a barrier. */
  anchored: boolean
  /** The gate it last went through, and when. */
  gate: number
  gateAt: number
  /** When it was last cut in two. */
  cutAt: number
  /** How hard it is pressed, evened out over a moment, in kilograms: a plate's. */
  press: number
}

type Contact = {
  x: number
  y: number
  nx: number
  ny: number
  sep: number
  fp: number
  Pn: number
  Pt: number
  mn: number
  mt: number
  bias: number
}

/** Two bodies touching; `roll` the lever their rolling resistance acts on, `Pr` the hold it has built up against their turning. */
type Arbiter = { a: Body; b: Body; cs: Contact[]; friction: number; bounce: number; roll: number; Pr: number }

/**
 * A pin through two bodies at one point, as Box2D-lite's Joint. A sticky
 * shot's glue holds it where it touched; a `hinge` (a level's axle, a beam
 * hung from a hook) lets what it joins turn about it freely, the two passing
 * through each other where they meet, as a hinge's leaves do: pressed against
 * each other as well as pinned, they would fight, and the fight feeds itself.
 */
export type Joint = {
  a: Body
  b: Body
  hinge?: boolean
  /** Of glue: how many steps in a row it has had to hold more than it can. */
  strain?: number
  /** The pin in each body's frame. */
  lax: number
  lay: number
  lbx: number
  lby: number
  r1x: number
  r1y: number
  r2x: number
  r2y: number
  m11: number
  m12: number
  m21: number
  m22: number
  biasX: number
  biasY: number
  Px: number
  Py: number
}

/**
 * What a particle is, which sets how it moves and looks: a spark flies and
 * falls; an ember drifts up; smoke rises, slows, swells and fades; a chunk of
 * something broken tumbles, falls and settles on the ground.
 */
export type ParticleKind = 'spark' | 'ember' | 'smoke' | 'chunk' | 'heart' | 'fright'

/** `life` seconds left of `max`; `size` in meters across; `spin` radians a second (a chunk's tumble). */
export type Particle = {
  kind: ParticleKind
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  color: number
  size: number
  spin: number
}

/** How each kind moves: the share of gravity it feels (below 0 it rises) and how fast the air slows it. */
export const PARTICLE: Record<ParticleKind, { gravity: number; drag: number }> = {
  spark: { gravity: 0.6, drag: 0 },
  ember: { gravity: -0.12, drag: 1.2 },
  smoke: { gravity: -0.3, drag: 2.2 },
  chunk: { gravity: 1, drag: 0 },
  // What a bug feels about something, floating up off it.
  heart: { gravity: -0.05, drag: 0.8 },
  fright: { gravity: 0, drag: 2.5 },
}

/** `t` seconds of a particle's flight; a chunk that reaches the ground bounces a little and settles. */
export function stepParticle(p: Particle, t: number): void {
  const k = PARTICLE[p.kind]
  p.vy += GRAVITY * k.gravity * t
  const slow = 1 - Math.min(0.9, k.drag * t)
  p.vx *= slow
  p.vy *= slow
  p.x += p.vx * t
  p.y += p.vy * t
  p.life -= t
  if (p.kind === 'chunk' && p.y < p.size / 2) {
    p.y = p.size / 2
    p.vy = Math.abs(p.vy) * 0.3
    p.vx *= 0.6
    p.spin *= 0.5
  }
}

/**
 * A round a shooting shot fired: it flies, and strikes what it meets. `done`
 * once spent, where it ended, and gone at the next tick, so the tick's
 * picture shows it reach what it struck.
 */
export type Pellet = { round: Round; x: number; y: number; vx: number; vy: number; age: number; color: number; done: boolean; bounces: number; gate?: number }

/**
 * Something drawn and felt for a moment: a shockwave ring, a vortex (`spin`
 * 0 pulls straight in), a blast (a flash and a fireball of radius `r`),
 * points scored rising from where they were won (`text`), a bolt of
 * lightning to `x2`, `y2`, the ground quaking, a column lifting all in it,
 * and a twister or a wave travelling along the ground at `vx`. `power` is
 * how hard it acts, 0 to 1. One a move made may end in another: a `burst`
 * of that strength, and the move `then` from `src`, where it ends.
 */
export type Effect = {
  kind: 'ring' | 'vortex' | 'blast' | 'score' | 'bolt' | 'quake' | 'lift' | 'tornado' | 'wave'
  x: number
  y: number
  t: number
  life: number
  r: number
  color: number
  text?: string
  power?: number
  spin?: number
  vx?: number
  /** Where along the ground what sweeps along it set out: rock on its way from there is cover. */
  from?: number
  x2?: number
  y2?: number
  /** What it gives off on what it reaches (a wave's water). */
  gives?: Matter
  burst?: number
  then?: Ability
  /** What made it, as it was then: read, never changed. */
  src?: Body
}

/** The effects that go on acting for a while, and hold the turn while they do. */
const LASTING: ReadonlySet<Effect['kind']> = new Set(['vortex', 'quake', 'lift', 'tornado', 'wave'])

export type Phase = 'settling' | 'waiting' | 'aiming' | 'flying' | 'won' | 'lost'

export type GameEvent = { type: 'result'; level: number; score: number; won: boolean }

export type View = { s: number; ox: number; PW: number; PH: number }

export type Game = {
  level: number
  title: string
  /** Where the level is, and what is said of it to whoever has not lost it yet, or has. */
  place: Place
  hint: string
  /** How many times it has been lost since it was last won. */
  losses: number
  score: number
  levelStartScore: number
  best: number
  shots: number
  maxShots: number
  bodies: Body[]
  arbiters: Map<number, Arbiter>
  joints: Joint[]
  effects: Effect[]
  nextId: number
  time: number
  phase: Phase
  phaseTime: number
  calmTicks: number
  lastKill: number
  loaded: ShotSpec | null
  consumed: Set<string>
  forge: ForgeView
  abilityUsed: boolean
  activeAbility: Ability
  /** The id of what was flung last: whatever has come of it since has one no lower. */
  flung: number
  /** How many of the powers of what was flung have gone off. */
  fired: number
  /** The elements, by their first letters, whose turn something of what was flung has made a great move for. */
  turned: string
  /** Ids of the shots of the turn in flight, whose ability a click can still fire. */
  active: Set<number>
  aim: { x: number; y: number }
  /** Where the pull started; `held` once a click has the sling held for aiming by moving. */
  drag: { sx: number; sy: number; held: boolean } | null
  /**
   * Letting go of a drag holds the sling where it was pulled, for a click to
   * fling, rather than flinging. Where a surface draws nothing new while a
   * button is held (the desktop), the pull shows only once it is let go.
   */
  holdOnRelease: boolean
  /** A card beside the game tells of what is in the sling: no banner does. */
  carded: boolean
  particles: Particle[]
  /**
   * The flung shot's path, a dot every few ticks from the sling to the first
   * thing it touches, left showing until the next shot (x, y and the frame).
   */
  path: { x: number; y: number; frame: number }[]
  /** The path has met something and ends there. */
  pathDone: boolean
  /** The frame the Forge began on what it is making (-1: not at work), and the frame the last thing it made reached the pouch. */
  forgeSince: number
  /** The frame the level was won or lost (-1: still being played). */
  endedAt: number
  loadedAt: number
  /** When something was last being eaten away (burnt, melted, dissolved, jolted) fast enough to wait for. */
  eaten: number
  /** When something was last going about, or being drawn or driven. */
  astir: number
  /** The noises just made, for what listens: where, how loud, and when. */
  heard: { x: number; y: number; loud: number; at: number }[]
  /** What is left of what has gone off or burst, and draws or drives bugs still. */
  smears: Smear[]
  /** What has sounded, for the player to hear, until it is gathered up (replay.ts, or the terminal's loop). */
  cues: Cue[]
  /** What the level's machines run on, in seconds: it goes on while the player aims, as they do. */
  clock: number
  /** Rings, falling water, moving air and portals. */
  zones: Zone[]
  machines: Machine[]
  sensors: Sensor[]
  /** What is in what just now: a barrier, and what it holds or lets by. */
  steeped: [Body, Body][]
  pellets: Pellet[]
  /** Words over the sky, from one frame until another; a level's name has where it is over it, and its hint under it. */
  banner: { text: string; from: number; until: number; over?: string; under?: string } | null
  /** How many times a level has been laid out: another is another start, whatever its number. */
  laid: number
  /** The turn's last beat, when what lays lays, has come. */
  answered: boolean
  frame: number
  events: GameEvent[]
  view: View
}

export const WORLD_W = 26
export const WORLD_H = 13
export const GRAVITY = -10
const ITERATIONS = 16
export const DT = 1 / 75
export const SUBSTEPS = 3
/** Seconds per tick of the surface clock: SUBSTEPS * DT. */
export const TICK_MS = 40
export const GRACE = 1.2
/**
 * Where the launcher stands: far enough in from the picture's left edge for
 * a full pull back, and the levels' towers start at 11.5 m or further.
 */
export const LAUNCHER_X = 6
const POUCH = { x: LAUNCHER_X, y: 2.3 }
/** Where the band ties on, left and right fork tips. */
export const TIP_L = { x: LAUNCHER_X - 0.35, y: 2.5 }
export const TIP_R = { x: LAUNCHER_X + 0.35, y: 2.5 }
const MAX_PULL = 2.4
const LAUNCH_SPEED = 16.5
/** Pixels of drag for a full pull, so aiming feels the same at any size. */
const PULL_PIXELS = 22
/** A press that moves less than this before it lets go is a click. */
const CLICK_PIXELS = 2
/** Polygons keep at most this many vertices. */
const MAX_VERTS = 8

/** What each ability is called on screen, mid-air. */
export const VERB: Record<Ability, string> = {
  none: '',
  rocket: 'AFTERBURNER',
  dive: 'DIVE',
  boomerang: 'BOOMERANG',
  leap: 'LEAP',
  seek: 'SEEK',
  teleport: 'TELEPORT',
  glide: 'GLIDE',
  bounce: 'BOUNCE',
  ram: 'RAM',
  heavy: 'HEAVYWEIGHT',
  phase: 'PHASE',
  drill: 'DRILL',
  roll: 'ROLL',
  spin: 'SPIN',
  grow: 'SUPERSIZE',
  shrink: 'SHRINK',
  aura: 'AURA',
  split: 'SPLIT',
  swarm: 'SWARM',
  clone: 'CLONE',
  rain: 'RAIN DOWN',
  shatter: 'SHATTER',
  explode: 'EXPLODE',
  vortex: 'VORTEX',
  implode: 'IMPLODE',
  gust: 'GUST',
  shockwave: 'SHOCKWAVE',
  nova: 'NOVA',
  quake: 'QUAKE',
  lift: 'LIFT',
  tornado: 'TORNADO',
  wave: 'WAVE',
  magnet: 'MAGNETIZE',
  lightning: 'LIGHTNING',
  chain: 'CHAIN',
  shoot: 'FIRE',
}

/** Every move there is, in the order the Forge is told of them. */
export const MOVE_NAMES = Object.keys(VERB).filter(k => k !== 'none') as Exclude<Ability, 'none'>[]

/** What the shot's power is called: the Forge's name for it, or the ability's. */
export function powerName(spec: ShotSpec | null): string {
  if (!spec) return ''

  return spec.power?.name || VERB[spec.ability]
}

// ---------------------------------------------------------------------------
// Colors

export function parseColor(hex: string, fallback = 0xff8a3d): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())

  return m ? parseInt(m[1]!, 16) : fallback
}

export function hexColor(c: number): string {
  return '#' + (c & 0xffffff).toString(16).padStart(6, '0')
}

export function mix(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t))
  const r = ((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * k
  const g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * k
  const bl = (a & 255) + ((b & 255) - (a & 255)) * k

  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl)
}

export function shade(c: number, f: number): number {
  return f < 1 ? mix(c, 0x000000, 1 - f) : mix(c, 0xffffff, f - 1)
}

/** Lifts a color too dark to see against the night sky. */
export function visible(c: number): number {
  const lum = 0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)

  return lum < 70 ? mix(c, 0xffffff, (70 - lum) / 160 + 0.15) : c
}

/** More than any blow: what is this strong only the elements, or an edge, are the end of. */
const UNBROKEN = 1e9

/**
 * What the levels are built of. Each is rated on the same twelve numbers as
 * anything the Forge makes, so the laws treat a wall and a shot alike: wood
 * burns, splits and is soft; stone and concrete are hard and heavy, and acid
 * eats them; glass breaks at a touch; steel shrugs off blows and will not
 * burn, but acid eats it, it carries electricity and heat, and magnets pull
 * it. `chips` are the colors it breaks into, `dust` what it kicks up (-1: none).
 *
 * Some are more than a wall: ice chills what it rests on and melts in a fire;
 * rubber gives, so blows hardly hurt it, and bounces what strikes it; a keg
 * goes off when it is lit, shocked or smashed; a cell is live, and shocks all
 * it touches; a tank, a vat and a cryo tank are glass that holds water, acid
 * or frost, spilt on all near it when it breaks; rope burns at a touch.
 *
 * The last five are barriers, which stand fixed and which no blow breaks. A
 * web holds whatever flies into it, but burns, and is cut; slime holds it
 * too, and closes behind a blade, but melts, shatters once it is frozen, and
 * carries a shock to what is in it; thorns throw things back and tear what is
 * soft; crystal cracks at a noise and at sudden heat or cold; old ice, too
 * thick to break, melts, cracks at a noise and is eaten by acid; a field turns
 * back what is hard, lets by what is soft, and shorts at water or a shock.
 */
export const MATERIALS = {
  wood: {
    density: 0.6,
    friction: 0.65,
    color: 0xb47c43,
    edge: 0x6e4a26,
    strength: 3.2,
    points: 50,
    matter: matterOf({ burns: 0.6, dissolves: 0.4, hard: 0.35 }),
    chips: [0xb47c43, 0x6e4a26, 0xd09a5e],
    dust: 0x8a7a66,
  },
  stone: {
    density: 2.4,
    friction: 0.8,
    color: 0x9298a2,
    edge: 0x5a5f68,
    strength: 9,
    points: 100,
    matter: matterOf({ dissolves: 0.5, hard: 0.8 }),
    chips: [0x9298a2, 0x5a5f68, 0xaab0b9],
    dust: 0x9a9aa4,
  },
  glass: {
    density: 0.5,
    friction: 0.3,
    color: 0x9fdcf5,
    edge: 0x4f9cc0,
    strength: 1.1,
    points: 30,
    matter: matterOf({ hard: 0.6, melts: 0.2 }),
    chips: [0x9fdcf5, 0xe4f7ff],
    dust: -1,
    clear: true,
  },
  concrete: {
    density: 2.3,
    friction: 0.85,
    color: 0xb3ada2,
    edge: 0x5f5a52,
    strength: 7,
    points: 90,
    matter: matterOf({ dissolves: 0.35, hard: 0.72, iron: 0.15 }),
    chips: [0xb3ada2, 0x8c867b, 0x9a5b33],
    dust: 0xc4beb2,
  },
  metal: {
    density: 3.4,
    friction: 0.45,
    color: 0x8ea2b6,
    edge: 0x3d4a58,
    strength: 16,
    points: 120,
    matter: matterOf({ hard: 0.9, conducts: 1, dissolves: 0.85, iron: 1 }),
    chips: [0x8ea2b6, 0x3d4a58, 0xd9e2ec],
    dust: -1,
  },
  ice: {
    density: 0.92,
    friction: 0.06,
    color: 0xcdeeff,
    edge: 0x6fa8c8,
    strength: 2.6,
    points: 60,
    matter: matterOf({ heat: -0.35, melts: 1, hard: 0.55, dissolves: 0.1 }),
    chips: [0xcdeeff, 0xffffff, 0x9fd3ee],
    dust: -1,
    clear: true,
  },
  rubber: {
    density: 1.1,
    friction: 0.95,
    color: 0xd8453a,
    edge: 0x6e1c16,
    strength: 3.5,
    points: 60,
    matter: matterOf({ burns: 0.35, melts: 0.5, hard: 0.2 }),
    chips: [0xd8453a, 0x6e1c16],
    dust: -1,
    bounce: 0.6,
    give: 0.75,
  },
  keg: {
    density: 0.8,
    friction: 0.6,
    color: 0x8a5a2c,
    edge: 0x3a2412,
    strength: 2.2,
    points: 80,
    matter: matterOf({ burns: 0.9, explodes: 0.7, hard: 0.35, dissolves: 0.4 }),
    chips: [0x8a5a2c, 0x3a2412, 0xc0392b],
    dust: 0x5c5c66,
  },
  cell: {
    density: 2.5,
    friction: 0.5,
    color: 0x3d4a58,
    edge: 0x1b222b,
    strength: 12,
    points: 100,
    matter: matterOf({ electric: 0.8, conducts: 1, iron: 0.6, hard: 0.8, dissolves: 0.7 }),
    chips: [0x3d4a58, 0xd08a3a, 0xffd166],
    dust: -1,
    holds: matterOf({ acid: 0.6, electric: 0.8, hard: 0 }),
  },
  tank: {
    density: 1,
    friction: 0.3,
    color: 0x6fc4ee,
    edge: 0x1f5a78,
    strength: 1.4,
    points: 60,
    matter: matterOf({ hard: 0.6, melts: 0.2 }),
    chips: [0x9fdcf5, 0xe4f7ff],
    dust: -1,
    holds: matterOf({ wet: 1, hard: 0 }),
    clear: true,
  },
  vat: {
    density: 1,
    friction: 0.3,
    color: 0x9be564,
    edge: 0x3f7a1f,
    strength: 1.4,
    points: 60,
    matter: matterOf({ hard: 0.6, melts: 0.2 }),
    chips: [0xb6ff6a, 0xe4f7ff],
    dust: -1,
    holds: matterOf({ acid: 0.9, wet: 0.5, hard: 0 }),
    clear: true,
  },
  cryo: {
    density: 1,
    friction: 0.3,
    color: 0xdff6ff,
    edge: 0x1f5a78,
    strength: 1.4,
    points: 60,
    matter: matterOf({ hard: 0.6, melts: 0.2 }),
    chips: [0xdff6ff, 0xe4f7ff],
    dust: -1,
    holds: matterOf({ heat: -0.9, wet: 0.5, hard: 0 }),
    clear: true,
  },
  rope: {
    density: 0.5,
    friction: 0.6,
    color: 0xc9a46a,
    edge: 0x6b5330,
    strength: 2.4,
    points: 20,
    matter: matterOf({ burns: 1, dissolves: 0.7, hard: 0.2 }),
    chips: [0xc9a46a, 0x8a6d40],
    dust: 0x8a7a66,
  },
  web: {
    density: 0.05,
    friction: 0.9,
    color: 0xe8eef5,
    edge: 0xaab8c8,
    strength: UNBROKEN,
    points: 60,
    matter: matterOf({ burns: 0.9, dissolves: 0.9, hard: 0.02 }),
    chips: [0xe8eef5, 0xffffff],
    dust: -1,
    clear: true,
    snare: 60,
    cuts: 0.35,
    tinder: 8,
  },
  slime: {
    density: 1,
    friction: 0.9,
    color: 0x6fd66a,
    edge: 0x2c8a3a,
    strength: UNBROKEN,
    points: 90,
    matter: matterOf({ wet: 0.6, melts: 0.85, conducts: 0.6, dissolves: 0.1, hard: 0.02 }),
    chips: [0x6fd66a, 0xb6f5a8],
    dust: -1,
    clear: true,
    snare: 30,
    sinks: 0.7,
    shatters: 1,
    shelters: true,
  },
  thorn: {
    density: 0.4,
    friction: 0.9,
    color: 0x5b7f3a,
    edge: 0x2c4420,
    strength: UNBROKEN,
    points: 70,
    matter: matterOf({ burns: 0.9, dissolves: 0.8, hard: 0.35, sharp: 0.85 }),
    chips: [0x5b7f3a, 0x2c4420, 0xd8556a],
    dust: 0x5c6b4a,
    bounce: 0.35,
    tinder: 40,
  },
  crystal: {
    density: 2.6,
    friction: 0.3,
    color: 0xc9a6ff,
    edge: 0x6a3fc0,
    strength: UNBROKEN,
    points: 110,
    matter: matterOf({ hard: 0.95 }),
    chips: [0xc9a6ff, 0xffffff, 0x8f6be0],
    dust: -1,
    clear: true,
    adamant: true,
    rings: 1.5,
    strains: 110,
    bursts: 2.6,
    shelters: true,
  },
  glacier: {
    density: 0.92,
    friction: 0.05,
    color: 0xa8dcf2,
    edge: 0x4a8fb8,
    strength: UNBROKEN,
    points: 100,
    matter: matterOf({ melts: 1, hard: 0.7, dissolves: 0.5 }),
    chips: [0xcdeeff, 0xffffff, 0x8cc8e6],
    dust: -1,
    clear: true,
    adamant: true,
    thaws: 180,
    rings: 1,
    shelters: true,
  },
  field: {
    density: 0.05,
    friction: 0.2,
    color: 0x7fd0ff,
    edge: 0x2f7fd0,
    strength: UNBROKEN,
    points: 100,
    matter: matterOf({ conducts: 1, hard: 0.6 }),
    chips: [0x7fd0ff, 0xffffff],
    dust: -1,
    bounce: 0.5,
    clear: true,
    adamant: true,
    lets: 0.3,
    shorts: 130,
    shelters: true,
  },
} satisfies Record<string, MaterialRow>

/** A material's row: how it is built, what it is made of, how it breaks; what gives, bounces or holds says so. */
export type MaterialRow = {
  density: number
  friction: number
  color: number
  edge: number
  strength: number
  points: number
  matter: Matter
  chips: number[]
  dust: number
  bounce?: number
  give?: number
  holds?: Matter
  /** Light goes through it. */
  clear?: boolean
  /** Nothing gets through it by force, however keen its edge or fast it turns. */
  adamant?: boolean
  /** It takes in what flies into it and holds it there: how many times over a second its speed dies away. */
  snare?: number
  /** How fast what it holds sinks through it, in meters a second. */
  sinks?: number
  /** An edge this keen, going at speed, cuts it down. */
  cuts?: number
  /** What is softer than this goes through it as if it were not there. */
  lets?: number
  /** How readily heat alone eats into it; sudden heat or cold cracks it; a noise does; and water or a shock undoes it. */
  thaws?: number
  strains?: number
  rings?: number
  /** Broken, how far its shards fly, in meters, cutting what they meet. */
  bursts?: number
  shorts?: number
  /** The blow that breaks it once it is frozen. */
  shatters?: number
  /** How many times as readily it takes fire as what it is made of says: dry brush. */
  tinder?: number
  /** It keeps off what is behind it whatever spreads out from a blast or a power, as rock does. */
  shelters?: boolean
}

/**
 * A kind of bug, as numbers: its size and build, what it is made of, how much
 * worse than a block it suffers the elements, and what it can do. The laws
 * read the numbers, never the name, so a new row is a new kind, and it is
 * drawn and described from its numbers too.
 */
export type Kin = {
  /** Its row in `KINS`. */
  key: string
  /** What it is called where it is named: on a banner, in the field guide. */
  name: string
  w: number
  h: number
  /** A ball, rather than a box. */
  round: boolean
  density: number
  friction: number
  bounce: number
  strength: number
  points: number
  color: number
  edge: number
  matter: Matter
  /** How much worse than a block it suffers fire, acid, shocks and scalding. */
  frail: number
  /** The part of a blow it does not feel, 0 to 1. */
  give: number
  /** What it holds inside, spilt on all near it when it bursts (null: nothing). */
  holds: Matter | null
  /** How many times over it splits in two when a blow breaks it. */
  divide: number
  /** How fast its wings fly it (0: it has none). */
  fly: number
  /** How fast it leaps clear of a flung thing it sees about to strike it (0: it does not), and how far ahead it sees, in seconds. */
  hop: number
  wit: number
  /** It lands on its feet: the first `cushion` m/s of a landing it does not feel. */
  cushion: number
  /** Breaks it takes, one a turn, the last of which breaks it. */
  lives: number
  /** Young it lays beside it at the end of every turn. */
  lays: number
  /** Young it carries, let out when a blow bursts it (burnt, eaten or shocked, they die with it). */
  brood: number
  /** The kind its young are. */
  young: string
}

/** The landing a bug's legs take, in meters a second: a drop of a meter and a half is nothing to it, one of three is the end of it. */
const LEGS = 5.6

/** A kind's row, what it leaves out being what most bugs are. */
function kin(row: Pick<Kin, 'key' | 'name' | 'w' | 'h' | 'density' | 'strength' | 'points' | 'color' | 'edge' | 'matter'> & Partial<Kin>): Kin {
  return { round: false, friction: 0.7, bounce: 0.2, frail: 2.5, give: 0, holds: null, divide: 0, fly: 0, hop: 0, wit: 0, cushion: row.round ? 0 : LEGS, lives: 1, lays: 0, brood: 0, young: '', ...row }
}

/** A puff's thin skin, over what it holds. */
const SKIN = matterOf({ burns: 0.2, conducts: 0.3, dissolves: 1, hard: 0.05 })

/**
 * The kinds of bug. Each has a weakness the laws give it: a steel shell
 * shrugs off blows but carries a shock, and acid and magnets get at it; what
 * is hot by nature fire cannot hurt, and water or cold puts out; what is cold
 * by nature chills what it stands on brittle, and heat melts it; jelly gives,
 * and splits when it is smashed; a puff bursts, and what it holds splashes
 * all near it; wings carry a flier while they are dry, unfrozen and unburnt;
 * what is wary leaps clear of what it sees coming; a mother full of young lets
 * them out when burst; and the biggest take a break a turn before the last.
 */
export const KINS: Record<string, Kin> = {
  bug: kin({ key: 'bug', name: 'Bug', w: 0.9, h: 0.8, density: 0.7, strength: 1, points: 500, color: 0xc65bd8, edge: 0x7d2f8f, matter: matterOf({ burns: 0.5, conducts: 0.5, dissolves: 1, hard: 0.15 }) }),
  ironback: kin({ key: 'ironback', name: 'Ironback', w: 1.1, h: 0.8, density: 2, friction: 0.8, bounce: 0.1, strength: 7, points: 900, frail: 1.5, color: 0x8ea2b6, edge: 0x3d4a58, matter: matterOf({ hard: 0.9, iron: 0.9, conducts: 1, dissolves: 0.85, burns: 0.1 }) }),
  cinder: kin({ key: 'cinder', name: 'Cinder', w: 0.9, h: 0.8, density: 1.2, bounce: 0.15, strength: 3, points: 800, frail: 2, color: 0x5a2e22, edge: 0x1e0f0b, matter: matterOf({ heat: 0.75, hard: 0.5, conducts: 0.3, dissolves: 0.6 }) }),
  rime: kin({ key: 'rime', name: 'Rime', w: 0.9, h: 0.8, density: 0.9, friction: 0.15, bounce: 0.1, strength: 1.5, points: 800, frail: 2, color: 0xbfefff, edge: 0x3f7fa0, matter: matterOf({ heat: -0.7, melts: 0.9, wet: 0.3, hard: 0.5, dissolves: 0.3 }) }),
  gloop: kin({ key: 'gloop', name: 'Gloop', w: 1, h: 0.8, density: 1, friction: 0.9, bounce: 0.5, strength: 2.5, points: 600, give: 0.7, divide: 2, color: 0x7ee08a, edge: 0x2f8a4a, matter: matterOf({ wet: 0.8, hard: 0.02, dissolves: 0.4, conducts: 0.6 }) }),
  boompuff: kin({ key: 'boompuff', name: 'Boompuff', w: 1, h: 1, round: true, density: 0.25, strength: 0.6, points: 400, color: 0xff6b5a, edge: 0x8a2a1f, matter: matterOf({ explodes: 0.6, burns: 0.7, conducts: 0.3, dissolves: 1, hard: 0.05 }) }),
  sourpuff: kin({ key: 'sourpuff', name: 'Sourpuff', w: 1, h: 1, round: true, density: 0.25, strength: 0.6, points: 400, color: 0x9be564, edge: 0x3f7a1f, holds: matterOf({ acid: 0.9, wet: 0.4, hard: 0 }), matter: SKIN }),
  sparkpuff: kin({ key: 'sparkpuff', name: 'Sparkpuff', w: 1, h: 1, round: true, density: 0.25, strength: 0.6, points: 400, color: 0xfff27a, edge: 0x8a7a1a, holds: matterOf({ electric: 0.9, hard: 0 }), matter: SKIN }),
  frostpuff: kin({ key: 'frostpuff', name: 'Frostpuff', w: 1, h: 1, round: true, density: 0.25, strength: 0.6, points: 400, color: 0xd6f4ff, edge: 0x3f7fa0, holds: matterOf({ heat: -0.9, wet: 0.4, hard: 0 }), matter: SKIN }),
  flutter: kin({ key: 'flutter', name: 'Flutter', w: 0.8, h: 0.55, density: 0.35, friction: 0.5, strength: 0.8, points: 700, fly: 1.4, color: 0x3fb7a8, edge: 0x1d6b62, matter: matterOf({ burns: 0.7, conducts: 0.4, dissolves: 1, hard: 0.1 }) }),
  springer: kin({ key: 'springer', name: 'Springer', w: 0.7, h: 0.9, density: 0.6, friction: 0.8, bounce: 0.05, strength: 1, points: 700, hop: 5, wit: 0.35, cushion: 8, color: 0x9be03c, edge: 0x4a7a1a, matter: matterOf({ burns: 0.5, conducts: 0.5, dissolves: 1, hard: 0.2 }) }),
  broodmother: kin({ key: 'broodmother', name: 'Broodmother', w: 1.2, h: 0.9, density: 0.8, bounce: 0.15, strength: 2, points: 800, brood: 3, young: 'grub', color: 0xe0a030, edge: 0x7a5010, matter: matterOf({ burns: 0.6, conducts: 0.4, dissolves: 1, hard: 0.25 }) }),
  grub: kin({ key: 'grub', name: 'Grub', w: 0.5, h: 0.4, density: 0.7, friction: 0.8, bounce: 0.1, strength: 0.6, points: 150, color: 0xf3e3c0, edge: 0x9a8a60, matter: matterOf({ burns: 0.5, conducts: 0.5, dissolves: 1, hard: 0.1 }) }),
  grandshell: kin({ key: 'grandshell', name: 'Grandshell', w: 1.8, h: 1.3, density: 1.6, friction: 0.8, bounce: 0.05, strength: 5, points: 3000, frail: 1.5, lives: 3, color: 0x3a9a8a, edge: 0x1a4a42, matter: matterOf({ hard: 0.8, burns: 0.2, conducts: 0.3, dissolves: 0.7 }) }),
  queen: kin({ key: 'queen', name: 'Queen', w: 1.6, h: 1.2, density: 0.9, bounce: 0.1, strength: 3, points: 3000, frail: 2, lives: 3, lays: 2, young: 'grub', color: 0x8a4fd8, edge: 0x3e1a6e, matter: matterOf({ burns: 0.7, conducts: 0.4, dissolves: 1, hard: 0.3 }) }),
}

/** The plain bug, of the first levels: no weakness but its own softness. */
export const BUG = KINS.bug!

/** The ground's matter: packed earth, hard enough to break what falls on it. */
const EARTH = matterOf({ hard: 0.6 })

/**
 * The land where it rises out of the ground: crags, ledges and slopes of
 * rock, part of the ground as far as the laws go (it never moves, breaks,
 * burns or carries a shock), and solid to all that flies.
 */
export const ROCK = { color: 0x6f675d, edge: 0x2f2a25, friction: 0.85, matter: matterOf({ hard: 0.85 }) }

/** Whether a body is rock the level stands on, rather than the ground itself. */
export function isRock(b: Body): boolean {
  return b.mat === 'rock'
}

// ---------------------------------------------------------------------------
// Shapes

function normalsOf(verts: number[]): number[] {
  const n = verts.length / 2
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const ex = verts[2 * j]! - verts[2 * i]!
    const ey = verts[2 * j + 1]! - verts[2 * i + 1]!
    const len = Math.hypot(ex, ey) || 1
    out.push(ey / len, -ex / len)
  }

  return out
}

export function boxInfo(w: number, h: number): ShapeInfo {
  const hw = w / 2
  const hh = h / 2
  const verts = [-hw, -hh, hw, -hh, hw, hh, -hw, hh]

  return {
    shape: 'box',
    verts,
    norms: [0, -1, 1, 0, 0, 1, -1, 0],
    rad: 0,
    hw,
    hh,
    r: Math.hypot(hw, hh),
    area: w * h,
    I1: (w * h * (w * w + h * h)) / 12,
    artX: 0,
    artY: 0,
  }
}

/** The convex hull of points, counter-clockwise, flat. */
export function convexHull(pts: [number, number][]): number[] {
  const p = pts.filter(q => Number.isFinite(q[0]) && Number.isFinite(q[1])).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (p.length < 3) return []
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: [number, number][] = []
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 1e-9) lower.pop()
    lower.push(q)
  }
  const upper: [number, number][] = []
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]!
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 1e-9) upper.pop()
    upper.push(q)
  }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1))
  // Too many corners: drop the one whose loss shrinks the outline least.
  while (hull.length > MAX_VERTS) {
    let worst = 0
    let least = Infinity
    for (let i = 0; i < hull.length; i++) {
      const a = hull[(i + hull.length - 1) % hull.length]!
      const b = hull[(i + 1) % hull.length]!
      const loss = Math.abs(cross(a, hull[i]!, b))
      if (loss < least) {
        least = loss
        worst = i
      }
    }
    hull.splice(worst, 1)
  }

  return hull.length >= 3 ? hull.flat() : []
}

/** Area, centroid and inertia about the centroid of a convex polygon at density 1. */
function polyMass(v: number[]): { area: number; cx: number; cy: number; I: number } {
  const sx = v[0]!
  const sy = v[1]!
  let area = 0
  let cx = 0
  let cy = 0
  let I = 0
  for (let i = 1; i < v.length / 2 - 1; i++) {
    const e1x = v[2 * i]! - sx
    const e1y = v[2 * i + 1]! - sy
    const e2x = v[2 * i + 2]! - sx
    const e2y = v[2 * i + 3]! - sy
    const D = e1x * e2y - e1y * e2x
    const tri = 0.5 * D
    area += tri
    cx += (tri * (e1x + e2x)) / 3
    cy += (tri * (e1y + e2y)) / 3
    I += (0.25 / 3) * D * (e1x * e1x + e2x * e1x + e2x * e2x + e1y * e1y + e2y * e1y + e2y * e2y)
  }
  if (area <= 1e-9) return { area: 0, cx: sx, cy: sy, I: 0 }
  cx /= area
  cy /= area

  return { area, cx: cx + sx, cy: cy + sy, I: I - area * (cx * cx + cy * cy) }
}

/** A convex polygon from points in some frame, recentered on its centroid. */
export function polyInfo(pts: [number, number][], hw: number, hh: number, least = 0.02): ShapeInfo | null {
  const hull = convexHull(pts)
  if (hull.length < 6) return null
  const m = polyMass(hull)
  if (m.area < least) return null
  const verts: number[] = []
  let r = 0
  for (let i = 0; i < hull.length; i += 2) {
    const x = hull[i]! - m.cx
    const y = hull[i + 1]! - m.cy
    verts.push(x, y)
    r = Math.max(r, Math.hypot(x, y))
  }

  return {
    shape: 'poly',
    verts,
    norms: normalsOf(verts),
    rad: 0,
    hw,
    hh,
    r,
    area: m.area,
    I1: m.I,
    artX: -m.cx,
    artY: -m.cy,
  }
}

/** The outline a spec makes at a scale: its collision shape and where its art sits. */
export function shapeOf(spec: ShotSpec, scale = 1): ShapeInfo {
  const w = spec.width * scale
  const h = spec.height * scale
  if (spec.shape === 'circle') {
    const rad = Math.min(w, h) / 2

    return {
      shape: 'circle',
      verts: [],
      norms: [],
      rad,
      hw: w / 2,
      hh: h / 2,
      r: rad,
      area: Math.PI * rad * rad,
      I1: (Math.PI * rad * rad * rad * rad) / 2,
      artX: 0,
      artY: 0,
    }
  }
  if (spec.shape === 'polygon' && spec.points.length >= 3) {
    const poly = polyInfo(
      spec.points.map(([x, y]) => [x * scale, y * scale] as [number, number]),
      w / 2,
      h / 2,
    )
    if (poly) return poly
  }

  return boxInfo(w, h)
}

function specMass(spec: ShotSpec): number {
  return Math.max(0.005, spec.density * shapeOf(spec).area)
}

function hasTrait(b: Body, t: Trait): boolean {
  return b.spec !== null && b.spec.traits.includes(t)
}

// ---------------------------------------------------------------------------
// Bodies

export function addBody(
  g: Game,
  kind: Kind,
  mat: Material,
  x: number,
  y: number,
  info: ShapeInfo,
  density: number,
  friction: number,
  color: number,
): Body {
  const isStatic = !Number.isFinite(density)
  const mass = isStatic ? Infinity : Math.max(0.005, density * info.area)
  const I = isStatic ? Infinity : Math.max(1e-4, density * info.I1)
  const body: Body = {
    ...info,
    id: g.nextId++,
    kind,
    mat,
    x,
    y,
    a: 0,
    vx: 0,
    vy: 0,
    av: 0,
    mass,
    invMass: isStatic ? 0 : 1 / mass,
    invI: isStatic ? 0 : 1 / I,
    friction,
    bounce: 0.05,
    color,
    strength: Infinity,
    hit: 0,
    wear: 0,
    dead: false,
    drag: 0,
    noGravity: 0,
    gscale: 1,
    trail: 0,
    stuck: false,
    shard: false,
    scale: 1,
    spec: null,
    ammoLeft: 0,
    ammoWait: 0,
    gun: null,
    powerAt: -1,
    matter: INERT,
    fire: 0,
    kindle: 0,
    soak: 0,
    chill: 0,
    frost: 0,
    zap: 0,
    corrode: 0,
    fuse: -1,
    decay: 0,
    char: 0,
    warm: 0,
    seek: 0,
    ghost: 0,
    slip: 0,
    pace: 0,
    drill: 0,
    grind: 0,
    glide: 0,
    aura: 0,
    drive: 0,
    driveA: 0,
    driveV: 0,
    returns: false,
    slam: false,
    cameX: 0,
    cameY: 0,
    auraBy: null,
    ghostBy: null,
    weighs: 1,
    spent: false,
    armed: 'none',
    quarry: -1,
    kin: null,
    give: 0,
    held: null,
    divide: 0,
    lift: 0,
    homeX: x,
    homeY: y,
    awayX: x,
    goalX: x,
    startled: false,
    lives: 1,
    guard: false,
    landed: -1,
    stir: 0,
    face: 1,
    rest: 0,
    under: 0,
    gait: 0,
    heard: -1,
    told: -1,
    toward: null,
    baked: 0,
    jolted: 0,
    turning: '',
    turned: '',
    carries: null,
    anchored: false,
    gate: -1,
    gateAt: -1,
    cutAt: -1,
    press: 0,
  }
  g.bodies.push(body)

  return body
}

export function makeBody(
  g: Game,
  kind: Kind,
  mat: Material,
  x: number,
  y: number,
  w: number,
  h: number,
  density: number,
  friction: number,
  color: number,
): Body {
  return addBody(g, kind, mat, x, y, boxInfo(w, h), density, friction, color)
}

export type BlockMaterial = keyof typeof MATERIALS

/** A block of a material, its bottom edge resting at `bottom`. */
export function block(g: Game, mat: BlockMaterial, cx: number, bottom: number, w: number, h: number): Body {
  return ofStuff(g, mat, cx, bottom + h / 2, boxInfo(w, h))
}

/** A loose boulder of a material, `r` from its middle to its corners, round enough to roll. */
export function boulder(g: Game, mat: BlockMaterial, cx: number, bottom: number, r: number): Body {
  const corners: [number, number][] = Array.from({ length: 8 }, (_, i) => {
    const a = (i + 0.5) * (Math.PI / 4)

    return [Math.cos(a) * r, Math.sin(a) * r]
  })
  const flat = r * Math.cos(Math.PI / 8)

  return ofStuff(g, mat, cx, bottom + flat, polyInfo(corners, flat, flat)!)
}

/** A body of any shape made of a material. */
function ofStuff(g: Game, mat: BlockMaterial, x: number, y: number, info: ShapeInfo): Body {
  const m: MaterialRow = MATERIALS[mat]
  const b = addBody(g, 'block', mat, x, y, info, m.density, m.friction, m.color)
  b.strength = m.strength
  b.matter = m.matter
  b.bounce = m.bounce ?? b.bounce
  b.give = m.give ?? 0
  b.held = m.holds ?? null

  return b
}

/**
 * A bug of kind `key`, its feet at `bottom`, `scale` its size against its
 * kind's (a piece split off is smaller). A flier hangs there instead, and
 * flies its beat between `cx` and `away`, a leg a turn.
 */
export function critter(g: Game, key: string, cx: number, bottom: number, opts: { away?: number; scale?: number } = {}): Body {
  const k = KINS[key] ?? BUG
  const sc = opts.scale ?? 1
  const w = k.w * sc
  const h = k.h * sc
  let info = boxInfo(w, h)
  if (k.round) {
    // An octagon round its middle, as wide and tall as the kind.
    const pts: [number, number][] = []
    const out = 1 / Math.cos(Math.PI / 8)
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * (Math.PI / 4)
      pts.push([(Math.cos(a) * w * out) / 2, (Math.sin(a) * h * out) / 2])
    }
    info = polyInfo(pts, w / 2, h / 2) ?? info
  }
  const b = addBody(g, 'bug', 'bug', cx, bottom + h / 2, info, k.density, k.friction, k.color)
  b.kin = k
  b.scale = sc
  b.strength = k.strength
  b.bounce = k.bounce
  b.matter = k.matter
  b.give = k.give
  b.held = k.holds
  b.divide = k.divide
  b.lift = k.fly > 0 ? 1 : 0
  b.lives = k.lives
  b.awayX = opts.away ?? b.x

  return b
}

export function bug(g: Game, cx: number, bottom: number): Body {
  return critter(g, 'bug', cx, bottom)
}

/**
 * A crag of rock, its foot at `bottom` (on the ground, or high in the air for
 * a ledge or an island hanging there): land, never moving or breaking.
 */
export function crag(g: Game, cx: number, bottom: number, w: number, h: number): Body {
  const b = makeBody(g, 'ground', 'rock', cx, bottom + h / 2, w, h, Infinity, ROCK.friction, ROCK.color)
  b.matter = ROCK.matter

  return b
}

/**
 * A slope of rock with its foot on the ground from `x0` to `x1`, rising to
 * `h` at its `high` end: land, like a crag.
 */
export function slope(g: Game, x0: number, x1: number, h: number, high: 'left' | 'right'): Body {
  return land(g, [[x0, 0], [x1, 0], high === 'left' ? [x0, h] : [x1, h]])
}

/** Rock with these corners (bulging out all round), as slippery as `friction` says: ice over it, where that is next to nothing. */
export function land(g: Game, corners: [number, number][], friction = ROCK.friction): Body {
  const xs = corners.map(p => p[0])
  const ys = corners.map(p => p[1])
  // (As far across and up from its middle as its farthest corner: the outline is centred on its centroid.)
  let info = polyInfo(corners, 0, 0)!
  info = { ...info, hw: Math.max(Math.max(...xs) + info.artX, -info.artX - Math.min(...xs)), hh: Math.max(Math.max(...ys) + info.artY, -info.artY - Math.min(...ys)) }
  const b = addBody(g, 'ground', 'rock', -info.artX, -info.artY, info, Infinity, friction, ROCK.color)
  b.matter = ROCK.matter

  return b
}

// ---------------------------------------------------------------------------
// A game, and the level in it

/**
 * Shots a level gets when it names none: one for every three bugs' worth (a
 * kind is worth its points against a plain bug's), one for every three
 * barriers, and two to spare; or one for each life of the biggest, one to
 * clear the way to it, and two to spare.
 */
function shotsFor(g: Game): number {
  let worth = 0
  let lives = 1
  let shut = 0
  for (const b of g.bodies) {
    if (b.anchored) shut++
    if (b.kind !== 'bug' || b.dead) continue
    worth += (b.kin ?? BUG).points / BUG.points
    lives = Math.max(lives, b.lives)
  }

  return Math.min(6, Math.max(lives > 1 ? lives + 3 : 3, 2 + Math.ceil(worth / 3) + Math.floor(shut / 3)))
}

export function newGame(level: number, best: number): Game {
  const g = blankGame(best)
  loadLevel(g, Math.max(1, Math.floor(level)))

  return g
}

/** A scene of its own, outside any level: what `build` puts on bare ground, settled, with shots enough to try things in. */
export function sandbox(build: (g: Game) => void, shots = 3): Game {
  const g = blankGame(0)
  stage(g, build)
  g.shots = shots
  g.maxShots = shots
  settleNow(g)
  g.time = Math.max(g.time, GRACE + 0.01)
  g.phase = 'waiting'

  return g
}

/** A game with nothing loaded. */
export function blankGame(best: number): Game {
  return {
    level: 1,
    title: '',
    place: 'meadow',
    hint: '',
    losses: 0,
    score: 0,
    levelStartScore: 0,
    best,
    shots: 0,
    maxShots: 0,
    bodies: [],
    arbiters: new Map(),
    joints: [],
    effects: [],
    nextId: 0,
    time: 0,
    phase: 'settling',
    phaseTime: 0,
    calmTicks: 0,
    lastKill: 0,
    loaded: null,
    consumed: new Set(),
    forge: { status: 'idle' },
    abilityUsed: false,
    activeAbility: 'none',
    flung: 0,
    fired: 0,
    turned: '',
    active: new Set(),
    aim: { x: 0, y: 0 },
    drag: null,
    holdOnRelease: false,
    carded: false,
    particles: [],
    path: [],
    pathDone: true,
    forgeSince: -1,
    loadedAt: -1,
    endedAt: -1,
    eaten: -1,
    astir: -1,
    heard: [],
    smears: [],
    cues: [],
    clock: 0,
    zones: [],
    machines: [],
    sensors: [],
    steeped: [],
    pellets: [],
    banner: null,
    laid: 0,
    answered: false,
    frame: 0,
    events: [],
    view: { s: 4, ox: 0, PW: 104, PH: 52 },
  }
}

export function loadLevel(g: Game, level: number): void {
  const spec = levelOf(level)
  if (level !== g.level) g.losses = 0
  g.level = level
  g.title = spec.title
  g.place = spec.place
  g.hint = g.losses > 0 ? spec.nudge : spec.hint
  g.levelStartScore = g.score
  g.endedAt = -1
  g.bodies = []
  g.arbiters = new Map()
  g.joints = []
  g.effects = []
  g.time = 0
  g.phase = 'settling'
  g.phaseTime = 0
  g.calmTicks = 0
  g.abilityUsed = false
  g.activeAbility = 'none'
  g.active = new Set()
  g.aim = { x: 0, y: 0 }
  g.drag = null
  g.particles = []
  g.path = []
  g.pellets = []
  g.answered = false
  g.eaten = -1
  g.astir = -1
  g.heard = []
  g.smears = []
  g.cues = []
  stage(g, spec.build)
  g.shots = spec.shots ?? shotsFor(g)
  g.maxShots = g.shots
  g.laid++
  announce(g)
}

/** A level's name over the sky, with where it is and what it hints at. */
function announce(g: Game): void {
  setBanner(g, `Level ${g.level}: ${g.title}`, 90)
  g.banner = { ...g.banner!, over: PLACE_NAMES[g.place], under: g.hint }
}

/** A level's world built afresh in `g`: the ground, then what `build` puts on it, all settling. */
export function stage(g: Game, build: (g: Game) => void): void {
  g.bodies = []
  g.arbiters = new Map()
  g.joints = []
  g.effects = []
  g.particles = []
  g.pellets = []
  g.time = 0
  g.phase = 'settling'
  g.phaseTime = 0
  g.calmTicks = 0
  // (Its machines start from the same moment every time, so it settles the same way every time.)
  g.clock = 0
  g.zones = []
  g.machines = []
  g.sensors = []
  g.steeped = []
  const ground = makeBody(g, 'ground', 'ground', WORLD_W / 2, -5, 400, 10, Infinity, 0.8, 0x4a3524)
  ground.r = 400
  ground.matter = EARTH
  build(g)
}

export function bugsLeft(g: Game): number {
  let n = 0
  for (const b of g.bodies) if (b.kind === 'bug' && !b.dead) n++

  return n
}

// ---------------------------------------------------------------------------
// Collision: box against box, as Box2D-lite clips it.

type CV = { x: number; y: number; i1: number; o1: number; i2: number; o2: number }

const packFp = (v: CV) => v.i1 | (v.o1 << 4) | (v.i2 << 8) | (v.o2 << 12)

function clip(vIn: CV[], nx: number, ny: number, offset: number, edge: number): CV[] {
  const out: CV[] = []
  const v0 = vIn[0]!
  const v1 = vIn[1]!
  const d0 = nx * v0.x + ny * v0.y - offset
  const d1 = nx * v1.x + ny * v1.y - offset
  if (d0 <= 0) out.push(v0)
  if (d1 <= 0) out.push(v1)
  if (d0 * d1 < 0) {
    const t = d0 / (d0 - d1)
    const p: CV = d0 > 0 ? { ...v0, i1: edge, i2: 0 } : { ...v1, o1: edge, o2: 0 }
    p.x = v0.x + t * (v1.x - v0.x)
    p.y = v0.y + t * (v1.y - v0.y)
    out.push(p)
  }

  return out
}

function incidentEdge(
  hx: number,
  hy: number,
  px: number,
  py: number,
  c: number,
  s: number,
  nx: number,
  ny: number,
): CV[] {
  // The reference normal in the incident box's frame, flipped.
  const lx = -(c * nx + s * ny)
  const ly = -(-s * nx + c * ny)
  let v: [CV, CV]
  if (Math.abs(lx) > Math.abs(ly)) {
    v =
      lx >= 0
        ? [
            { x: hx, y: -hy, i1: 0, o1: 0, i2: 3, o2: 4 },
            { x: hx, y: hy, i1: 0, o1: 0, i2: 4, o2: 1 },
          ]
        : [
            { x: -hx, y: hy, i1: 0, o1: 0, i2: 1, o2: 2 },
            { x: -hx, y: -hy, i1: 0, o1: 0, i2: 2, o2: 3 },
          ]
  } else {
    v =
      ly >= 0
        ? [
            { x: hx, y: hy, i1: 0, o1: 0, i2: 4, o2: 1 },
            { x: -hx, y: hy, i1: 0, o1: 0, i2: 1, o2: 2 },
          ]
        : [
            { x: -hx, y: -hy, i1: 0, o1: 0, i2: 2, o2: 3 },
            { x: hx, y: -hy, i1: 0, o1: 0, i2: 3, o2: 4 },
          ]
  }
  for (const p of v) {
    const x = p.x
    p.x = px + c * x - s * p.y
    p.y = py + s * x + c * p.y
  }

  return v
}

function contact(x: number, y: number, nx: number, ny: number, sep: number, fp: number): Contact {
  return { x, y, nx, ny, sep, fp, Pn: 0, Pt: 0, mn: 0, mt: 0, bias: 0 }
}

function collideBoxes(A: Body, B: Body): Contact[] {
  const hAx = A.hw
  const hAy = A.hh
  const hBx = B.hw
  const hBy = B.hh
  const cA = Math.cos(A.a)
  const sA = Math.sin(A.a)
  const cB = Math.cos(B.a)
  const sB = Math.sin(B.a)
  const dpx = B.x - A.x
  const dpy = B.y - A.y
  const dAx = cA * dpx + sA * dpy
  const dAy = -sA * dpx + cA * dpy
  const dBx = cB * dpx + sB * dpy
  const dBy = -sB * dpx + cB * dpy
  // C = RotA^T * RotB, as absolute values.
  const a11 = Math.abs(cA * cB + sA * sB)
  const a21 = Math.abs(-sA * cB + cA * sB)
  const a12 = Math.abs(-cA * sB + sA * cB)
  const a22 = Math.abs(sA * sB + cA * cB)

  const faceAx = Math.abs(dAx) - hAx - (a11 * hBx + a12 * hBy)
  const faceAy = Math.abs(dAy) - hAy - (a21 * hBx + a22 * hBy)
  if (faceAx > 0 || faceAy > 0) return []
  const faceBx = Math.abs(dBx) - (a11 * hAx + a21 * hAy) - hBx
  const faceBy = Math.abs(dBy) - (a12 * hAx + a22 * hAy) - hBy
  if (faceBx > 0 || faceBy > 0) return []

  let axis = 0
  let sep = faceAx
  let nx = dAx > 0 ? cA : -cA
  let ny = dAx > 0 ? sA : -sA
  const relTol = 0.95
  const absTol = 0.01
  if (faceAy > relTol * sep + absTol * hAy) {
    axis = 1
    sep = faceAy
    nx = dAy > 0 ? -sA : sA
    ny = dAy > 0 ? cA : -cA
  }
  if (faceBx > relTol * sep + absTol * hBx) {
    axis = 2
    sep = faceBx
    nx = dBx > 0 ? cB : -cB
    ny = dBx > 0 ? sB : -sB
  }
  if (faceBy > relTol * sep + absTol * hBy) {
    axis = 3
    sep = faceBy
    nx = dBy > 0 ? -sB : sB
    ny = dBy > 0 ? cB : -cB
  }

  let fnx: number
  let fny: number
  let front: number
  let snx: number
  let sny: number
  let negSide: number
  let posSide: number
  let negEdge: number
  let posEdge: number
  let inc: CV[]
  if (axis === 0 || axis === 1) {
    fnx = nx
    fny = ny
    if (axis === 0) {
      front = A.x * fnx + A.y * fny + hAx
      snx = -sA
      sny = cA
      const side = A.x * snx + A.y * sny
      negSide = -side + hAy
      posSide = side + hAy
      negEdge = 3
      posEdge = 1
    } else {
      front = A.x * fnx + A.y * fny + hAy
      snx = cA
      sny = sA
      const side = A.x * snx + A.y * sny
      negSide = -side + hAx
      posSide = side + hAx
      negEdge = 2
      posEdge = 4
    }
    inc = incidentEdge(hBx, hBy, B.x, B.y, cB, sB, fnx, fny)
  } else {
    fnx = -nx
    fny = -ny
    if (axis === 2) {
      front = B.x * fnx + B.y * fny + hBx
      snx = -sB
      sny = cB
      const side = B.x * snx + B.y * sny
      negSide = -side + hBy
      posSide = side + hBy
      negEdge = 3
      posEdge = 1
    } else {
      front = B.x * fnx + B.y * fny + hBy
      snx = cB
      sny = sB
      const side = B.x * snx + B.y * sny
      negSide = -side + hBx
      posSide = side + hBx
      negEdge = 2
      posEdge = 4
    }
    inc = incidentEdge(hAx, hAy, A.x, A.y, cA, sA, fnx, fny)
  }

  const cp1 = clip(inc, -snx, -sny, negSide, negEdge)
  if (cp1.length < 2) return []
  const cp2 = clip(cp1, snx, sny, posSide, posEdge)
  if (cp2.length < 2) return []

  const out: Contact[] = []
  for (const v of cp2) {
    const s = fnx * v.x + fny * v.y - front
    if (s <= 0) {
      const fv = axis >= 2 ? { ...v, i1: v.i2, i2: v.i1, o1: v.o2, o2: v.o1 } : v
      out.push(contact(v.x - s * fnx, v.y - s * fny, nx, ny, s, packFp(fv)))
    }
  }

  return out
}

// ---------------------------------------------------------------------------
// Collision: any convex polygon (a box among them) and circles, as Box2D's
// b2CollidePolygons and b2CollidePolygonAndCircle. Normals point from A to B.

/** A body's vertex i in world space. */
function worldVert(b: Body, i: number, c: number, s: number): { x: number; y: number } {
  const vx = b.verts[2 * i]!
  const vy = b.verts[2 * i + 1]!

  return { x: b.x + c * vx - s * vy, y: b.y + s * vx + c * vy }
}

/** The edge of A that B lies farthest outside of, and how far. */
function maxSeparation(A: Body, B: Body): { sep: number; edge: number } {
  const cA = Math.cos(A.a)
  const sA = Math.sin(A.a)
  const cB = Math.cos(B.a)
  const sB = Math.sin(B.a)
  const nB = B.verts.length / 2
  const bx: number[] = []
  const by: number[] = []
  for (let j = 0; j < nB; j++) {
    const w = worldVert(B, j, cB, sB)
    const dx = w.x - A.x
    const dy = w.y - A.y
    bx.push(cA * dx + sA * dy)
    by.push(-sA * dx + cA * dy)
  }
  let best = -Infinity
  let edge = 0
  for (let i = 0; i < A.verts.length / 2; i++) {
    const nx = A.norms[2 * i]!
    const ny = A.norms[2 * i + 1]!
    const vx = A.verts[2 * i]!
    const vy = A.verts[2 * i + 1]!
    let si = Infinity
    for (let j = 0; j < nB; j++) si = Math.min(si, nx * (bx[j]! - vx) + ny * (by[j]! - vy))
    if (si > best) {
      best = si
      edge = i
    }
  }

  return { sep: best, edge }
}

type CP = { x: number; y: number; id: number }

function clipSegment(vIn: CP[], nx: number, ny: number, offset: number, id: number): CP[] {
  const out: CP[] = []
  const v0 = vIn[0]!
  const v1 = vIn[1]!
  const d0 = nx * v0.x + ny * v0.y - offset
  const d1 = nx * v1.x + ny * v1.y - offset
  if (d0 <= 0) out.push(v0)
  if (d1 <= 0) out.push(v1)
  if (d0 * d1 < 0) {
    const t = d0 / (d0 - d1)
    out.push({ x: v0.x + t * (v1.x - v0.x), y: v0.y + t * (v1.y - v0.y), id })
  }

  return out
}

function collidePolys(A: Body, B: Body): Contact[] {
  const sa = maxSeparation(A, B)
  if (sa.sep > 0) return []
  const sb = maxSeparation(B, A)
  if (sb.sep > 0) return []
  const flip = sb.sep > 0.98 * sa.sep + 0.001
  const ref = flip ? B : A
  const inc = flip ? A : B
  const edge = flip ? sb.edge : sa.edge
  const cR = Math.cos(ref.a)
  const sR = Math.sin(ref.a)
  const cI = Math.cos(inc.a)
  const sI = Math.sin(inc.a)
  const nRef = ref.verts.length / 2
  const nInc = inc.verts.length / 2

  // The incident edge: the one facing the reference edge most squarely.
  const rnx = ref.norms[2 * edge]!
  const rny = ref.norms[2 * edge + 1]!
  const wnx = cR * rnx - sR * rny
  const wny = sR * rnx + cR * rny
  let ie = 0
  let least = Infinity
  for (let k = 0; k < nInc; k++) {
    const nx = inc.norms[2 * k]!
    const ny = inc.norms[2 * k + 1]!
    const d = wnx * (cI * nx - sI * ny) + wny * (sI * nx + cI * ny)
    if (d < least) {
      least = d
      ie = k
    }
  }
  const ie2 = (ie + 1) % nInc
  const i1 = worldVert(inc, ie, cI, sI)
  const i2 = worldVert(inc, ie2, cI, sI)
  const r1 = worldVert(ref, edge, cR, sR)
  const r2 = worldVert(ref, (edge + 1) % nRef, cR, sR)
  const len = Math.hypot(r2.x - r1.x, r2.y - r1.y) || 1
  const tx = (r2.x - r1.x) / len
  const ty = (r2.y - r1.y) / len
  const nx = ty
  const ny = -tx
  const front = nx * r1.x + ny * r1.y

  const cp1 = clipSegment([{ ...i1, id: ie }, { ...i2, id: ie2 }], -tx, -ty, -(tx * r1.x + ty * r1.y), 16)
  if (cp1.length < 2) return []
  const cp2 = clipSegment(cp1, tx, ty, tx * r2.x + ty * r2.y, 17)
  if (cp2.length < 2) return []

  const out: Contact[] = []
  for (const p of cp2) {
    const s = nx * p.x + ny * p.y - front
    if (s > 0) continue
    const fp = (flip ? 1 : 0) | (edge << 1) | (ie << 5) | (p.id << 9)
    out.push(contact(p.x - s * nx, p.y - s * ny, flip ? -nx : nx, flip ? -ny : ny, s, fp))
  }

  return out
}

function collidePolyCircle(P: Body, C: Body): Contact[] {
  const c = Math.cos(P.a)
  const s = Math.sin(P.a)
  const dx = C.x - P.x
  const dy = C.y - P.y
  const lx = c * dx + s * dy
  const ly = -s * dx + c * dy
  const n = P.verts.length / 2
  let most = -Infinity
  let e = 0
  for (let i = 0; i < n; i++) {
    const d = P.norms[2 * i]! * (lx - P.verts[2 * i]!) + P.norms[2 * i + 1]! * (ly - P.verts[2 * i + 1]!)
    if (d > C.rad) return []
    if (d > most) {
      most = d
      e = i
    }
  }
  const v1x = P.verts[2 * e]!
  const v1y = P.verts[2 * e + 1]!
  const e2 = (e + 1) % n
  const v2x = P.verts[2 * e2]!
  const v2y = P.verts[2 * e2 + 1]!
  let nlx = P.norms[2 * e]!
  let nly = P.norms[2 * e + 1]!
  let px = lx - nlx * most
  let py = ly - nly * most
  let sep = most - C.rad
  let feature = e * 4
  if (most > 1e-6) {
    const u1 = (lx - v1x) * (v2x - v1x) + (ly - v1y) * (v2y - v1y)
    const u2 = (lx - v2x) * (v1x - v2x) + (ly - v2y) * (v1y - v2y)
    const corner = u1 <= 0 ? [v1x, v1y] : u2 <= 0 ? [v2x, v2y] : null
    if (corner) {
      const qx = lx - corner[0]!
      const qy = ly - corner[1]!
      const dist = Math.hypot(qx, qy)
      if (dist > C.rad) return []
      nlx = dist > 1e-9 ? qx / dist : nlx
      nly = dist > 1e-9 ? qy / dist : nly
      px = corner[0]!
      py = corner[1]!
      sep = dist - C.rad
      feature += u1 <= 0 ? 1 : 2
    }
  }
  const wx = P.x + c * px - s * py
  const wy = P.y + s * px + c * py

  return [contact(wx, wy, c * nlx - s * nly, s * nlx + c * nly, sep, feature)]
}

function collideCircles(A: Body, B: Body): Contact[] {
  const dx = B.x - A.x
  const dy = B.y - A.y
  const d = Math.hypot(dx, dy)
  if (d > A.rad + B.rad) return []
  const nx = d > 1e-9 ? dx / d : 0
  const ny = d > 1e-9 ? dy / d : 1
  const sep = d - A.rad - B.rad

  return [contact(A.x + nx * (A.rad + sep / 2), A.y + ny * (A.rad + sep / 2), nx, ny, sep, 0)]
}

export function collide(A: Body, B: Body): Contact[] {
  if (A.shape === 'box' && B.shape === 'box') return collideBoxes(A, B)
  if (A.shape === 'circle' && B.shape === 'circle') return collideCircles(A, B)
  if (B.shape === 'circle') return collidePolyCircle(A, B)
  if (A.shape === 'circle') {
    // Found from B's side, so the normal turns round to point from A to B.
    return collidePolyCircle(B, A).map(c => ({ ...c, nx: -c.nx, ny: -c.ny }))
  }

  return collidePolys(A, B)
}

// ---------------------------------------------------------------------------
// Solver

/**
 * Rolling resistance for each unit of grip and of give: the pair's friction,
 * times how soft the two are together (less hard), times this, is the share
 * of the radius their weight bears ahead of where they touch.
 */
const ROLLING = 0.25

/**
 * How round a body rolls, 0 to 1: the cosine of the angle its outline turns
 * through at its sharpest corner, the share of its turning that carries over
 * that corner. A circle has no corner and rolls on all of it; an octagon
 * carries cos 45° over each; a box turns a right angle, so tips onto a face
 * and stops.
 */
function roundness(b: Body): number {
  const n = b.norms.length / 2
  let least = 1
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    least = Math.min(least, b.norms[2 * i]! * b.norms[2 * j]! + b.norms[2 * i + 1]! * b.norms[2 * j + 1]!)
  }

  return Math.max(0, least)
}

/**
 * Rolling resistance between two bodies that touch: what rolls flattens a
 * little where it presses and dents what it rolls on, so its weight bears a
 * little ahead of where it touches, and the way on is always a slope it
 * climbs. The softer and grippier the two, the deeper the dent and the harder
 * the climb: a rubber ball soon stops on earth, a steel ball rolls on along
 * steel. Answers the lever, in meters, their weight on each other acts on
 * against their turning: that share of the radius the rounder one rolls on,
 * none for what has only sharp corners to tip over.
 */
function rollingLever(a: Body, b: Body): number {
  const give = (m: Matter) => Math.min(1, Math.max(0, 1 - m.hard))

  return ROLLING * Math.sqrt(a.friction * b.friction) * (give(a.matter) + give(b.matter)) * Math.max(a.r * roundness(a), b.r * roundness(b))
}

/** How deep two things may lie in each other unminded, in meters; and how fast, at the most, those deeper in are pushed apart. */
const SLOP = 0.01
const PARTS = 4

/**
 * How much of a push one step hands on to the next, as the speed it would
 * give the lighter of two. What nothing can part (glued to one thing and
 * pressed by another, or squeezed between a machine and a rock) would else
 * be pushed harder every step, and be shot off as soon as it was let go.
 */
const HELD = 15

/** And of what glue holds, less is handed on: it and what it is stuck against never quite agree on where it lies. */
const EASES = 0.9

function heldOver(a: Body, b: Body): number {
  return HELD * Math.min(a.mass, b.mass)
}

/** After this many steps of holding more than it can, glue gives: a thing stuck to a machine that drags it against a rock is scraped off it, and sticks to nothing more. */
const TEARS = 6

function tearOff(g: Game): void {
  g.joints = g.joints.filter(j => {
    if ((j.strain ?? 0) < TEARS) return true
    for (const b of [j.a, j.b]) {
      if (b.kind !== 'shot' || !b.spec) continue
      b.stuck = false
      b.spec = { ...b.spec, traits: b.spec.traits.filter(t => t !== 'sticky') }
      burst(g, b.x, b.y, 6, [0x9be564, 0xd4ff8a], 2.5)
    }

    return false
  })
}

/**
 * Readies the contacts for this step and answers the impact they carry: for
 * each contact closing faster than a resting one, the impulse it takes to
 * stop it (closing speed times effective mass). Resting weight counts nothing,
 * so a tower holds itself up and only a blow breaks it.
 *
 * Every arbiter is readied before any is warm started (warmStart), so the
 * closing speeds read here are the bodies' own, not a neighbour's last push.
 */
function preStep(arb: Arbiter, invDt: number): number {
  const a = arb.a
  const b = arb.b
  let impact = 0
  for (const c of arb.cs) {
    const r1x = c.x - a.x
    const r1y = c.y - a.y
    const r2x = c.x - b.x
    const r2y = c.y - b.y
    const rn1 = r1x * c.nx + r1y * c.ny
    const rn2 = r2x * c.nx + r2y * c.ny
    const kN =
      a.invMass +
      b.invMass +
      a.invI * (r1x * r1x + r1y * r1y - rn1 * rn1) +
      b.invI * (r2x * r2x + r2y * r2y - rn2 * rn2)
    c.mn = 1 / kN
    const tx = c.ny
    const ty = -c.nx
    const rt1 = r1x * tx + r1y * ty
    const rt2 = r2x * tx + r2y * ty
    const kT =
      a.invMass +
      b.invMass +
      a.invI * (r1x * r1x + r1y * r1y - rt1 * rt1) +
      b.invI * (r2x * r2x + r2y * r2y - rt2 * rt2)
    c.mt = 1 / kT
    c.bias = Math.min(PARTS, -0.2 * invDt * Math.min(0, c.sep + SLOP))

    // Restitution: a closing speed worth bouncing becomes a target speed.
    const dvx = b.vx - b.av * r2y - a.vx + a.av * r1y
    const dvy = b.vy + b.av * r2x - a.vy - a.av * r1x
    const vn = dvx * c.nx + dvy * c.ny
    if (vn < -1.5) c.bias = Math.max(c.bias, -arb.bounce * vn)
    // What lands on its feet feels nothing of the first of its landing; tumbling, it feels it all.
    const cushion = c.ny > 0.7 ? legs(b) : c.ny < -0.7 ? legs(a) : stops(b, -b.vx * c.nx) + stops(a, a.vx * c.nx)
    if (-vn - cushion > 0.8) impact += (-vn - cushion) * c.mn
  }

  return impact
}

/** The landing its legs take, if they are under it. */
function legs(b: Body): number {
  return b.kin && Math.cos(b.a) > 0.8 ? b.kin.cushion : 0
}

/** What walks stops itself at what it comes up against: how much of the speed it closes at is only its own walking. */
function stops(b: Body, closing: number): number {
  return b.gait > 0 ? Math.max(0, Math.min(b.gait, closing)) : 0
}

/** Applies last step's impulses again, so stacks start the step near rest. */
function warmStart(arb: Arbiter): void {
  const a = arb.a
  const b = arb.b
  for (const c of arb.cs) {
    const r1x = c.x - a.x
    const r1y = c.y - a.y
    const r2x = c.x - b.x
    const r2y = c.y - b.y
    const tx = c.ny
    const ty = -c.nx
    const Px = c.Pn * c.nx + c.Pt * tx
    const Py = c.Pn * c.ny + c.Pt * ty
    a.vx -= a.invMass * Px
    a.vy -= a.invMass * Py
    a.av -= a.invI * (r1x * Py - r1y * Px)
    b.vx += b.invMass * Px
    b.vy += b.invMass * Py
    b.av += b.invI * (r2x * Py - r2y * Px)
  }
  if (arb.Pr !== 0) {
    a.av -= a.invI * arb.Pr
    b.av += b.invI * arb.Pr
  }
}

function applyImpulse(arb: Arbiter): void {
  const a = arb.a
  const b = arb.b
  for (const c of arb.cs) {
    const r1x = c.x - a.x
    const r1y = c.y - a.y
    const r2x = c.x - b.x
    const r2y = c.y - b.y

    let dvx = b.vx - b.av * r2y - a.vx + a.av * r1y
    let dvy = b.vy + b.av * r2x - a.vy - a.av * r1x
    const vn = dvx * c.nx + dvy * c.ny
    let dPn = c.mn * (-vn + c.bias)
    const Pn0 = c.Pn
    c.Pn = Math.max(Pn0 + dPn, 0)
    dPn = c.Pn - Pn0
    let Px = dPn * c.nx
    let Py = dPn * c.ny
    a.vx -= a.invMass * Px
    a.vy -= a.invMass * Py
    a.av -= a.invI * (r1x * Py - r1y * Px)
    b.vx += b.invMass * Px
    b.vy += b.invMass * Py
    b.av += b.invI * (r2x * Py - r2y * Px)

    dvx = b.vx - b.av * r2y - a.vx + a.av * r1y
    dvy = b.vy + b.av * r2x - a.vy - a.av * r1x
    const tx = c.ny
    const ty = -c.nx
    const vt = dvx * tx + dvy * ty
    let dPt = c.mt * -vt
    const maxPt = arb.friction * c.Pn
    const Pt0 = c.Pt
    c.Pt = Math.max(-maxPt, Math.min(maxPt, Pt0 + dPt))
    dPt = c.Pt - Pt0
    Px = dPt * tx
    Py = dPt * ty
    a.vx -= a.invMass * Px
    a.vy -= a.invMass * Py
    a.av -= a.invI * (r1x * Py - r1y * Px)
    b.vx += b.invMass * Px
    b.vy += b.invMass * Py
    b.av += b.invI * (r2x * Py - r2y * Px)
  }

  // Rolling resistance: the weight one rests on the other with, at its lever,
  // holds back their turning against each other, as friction holds back their
  // sliding. Only that weight: the push of a blow is for the bounce and the
  // friction to answer, as only a blow breaks things.
  if (arb.roll > 0) {
    let pressed = 0
    for (const c of arb.cs) pressed += c.Pn
    const ny = arb.cs[0]!.ny
    const top = ny > 0 ? b : a
    const resting = top.invMass > 0 ? top.mass * Math.max(0, top.gscale) * Math.abs(ny) * -GRAVITY * DT : Infinity
    const max = arb.roll * Math.min(pressed, resting)
    const Pr0 = arb.Pr
    arb.Pr = Math.max(-max, Math.min(max, Pr0 - (b.av - a.av) / (a.invI + b.invI)))
    const dPr = arb.Pr - Pr0
    a.av -= a.invI * dPr
    b.av += b.invI * dPr
  }
}

/** Two bodies pinned together where they are at x, y; `a` by the point `offX`, `offY` from there, which the pin then draws to it. */
export function makeJoint(a: Body, b: Body, x: number, y: number, offX = 0, offY = 0): Joint {
  const local = (body: Body) => {
    const c = Math.cos(body.a)
    const s = Math.sin(body.a)
    const dx = x + (body === a ? offX : 0) - body.x
    const dy = y + (body === a ? offY : 0) - body.y

    return { x: c * dx + s * dy, y: -s * dx + c * dy }
  }
  const la = local(a)
  const lb = local(b)

  return {
    a,
    b,
    lax: la.x,
    lay: la.y,
    lbx: lb.x,
    lby: lb.y,
    r1x: 0,
    r1y: 0,
    r2x: 0,
    r2y: 0,
    m11: 0,
    m12: 0,
    m21: 0,
    m22: 0,
    biasX: 0,
    biasY: 0,
    Px: 0,
    Py: 0,
  }
}

/** Where a joint's pin is now, as each body carries it. */
export function jointAnchor(j: Joint): { x: number; y: number } {
  const c = Math.cos(j.a.a)
  const s = Math.sin(j.a.a)

  return { x: j.a.x + c * j.lax - s * j.lay, y: j.a.y + s * j.lax + c * j.lay }
}

function jointPreStep(j: Joint, invDt: number): void {
  const a = j.a
  const b = j.b
  const c1 = Math.cos(a.a)
  const s1 = Math.sin(a.a)
  const c2 = Math.cos(b.a)
  const s2 = Math.sin(b.a)
  j.r1x = c1 * j.lax - s1 * j.lay
  j.r1y = s1 * j.lax + c1 * j.lay
  j.r2x = c2 * j.lbx - s2 * j.lby
  j.r2y = s2 * j.lbx + c2 * j.lby
  const k11 = a.invMass + b.invMass + a.invI * j.r1y * j.r1y + b.invI * j.r2y * j.r2y
  const k12 = -a.invI * j.r1x * j.r1y - b.invI * j.r2x * j.r2y
  const k22 = a.invMass + b.invMass + a.invI * j.r1x * j.r1x + b.invI * j.r2x * j.r2x
  const det = k11 * k22 - k12 * k12
  const inv = Math.abs(det) > 1e-12 ? 1 / det : 0
  j.m11 = inv * k22
  j.m12 = -inv * k12
  j.m21 = -inv * k12
  j.m22 = inv * k11
  const dx = b.x + j.r2x - a.x - j.r1x
  const dy = b.y + j.r2y - a.y - j.r1y
  j.biasX = -0.2 * invDt * dx
  j.biasY = -0.2 * invDt * dy
  // (A hinge lets what it joins through each other, and has nothing to pull against but its load.)
  const over = Math.hypot(j.Px, j.Py) / heldOver(a, b)
  const k = j.hinge ? 1 : Math.min(EASES, 1 / (over || 1))
  j.strain = over > 1 ? (j.strain ?? 0) + 1 : 0
  j.Px *= k
  j.Py *= k
  a.vx -= a.invMass * j.Px
  a.vy -= a.invMass * j.Py
  a.av -= a.invI * (j.r1x * j.Py - j.r1y * j.Px)
  b.vx += b.invMass * j.Px
  b.vy += b.invMass * j.Py
  b.av += b.invI * (j.r2x * j.Py - j.r2y * j.Px)
}

function jointImpulse(j: Joint): void {
  const a = j.a
  const b = j.b
  const dvx = b.vx - b.av * j.r2y - a.vx + a.av * j.r1y
  const dvy = b.vy + b.av * j.r2x - a.vy - a.av * j.r1x
  const ix = j.m11 * (j.biasX - dvx) + j.m12 * (j.biasY - dvy)
  const iy = j.m21 * (j.biasX - dvx) + j.m22 * (j.biasY - dvy)
  a.vx -= a.invMass * ix
  a.vy -= a.invMass * iy
  a.av -= a.invI * (j.r1x * iy - j.r1y * ix)
  b.vx += b.invMass * ix
  b.vy += b.invMass * iy
  b.av += b.invI * (j.r2x * iy - j.r2y * ix)
  j.Px += ix
  j.Py += iy
}

/**
 * How keen and hard an edge a thing strikes with: a sword's is high, a ball's
 * none. A piercing thing's is at least a blade's.
 */
export function edgeOf(b: Body): number {
  return Math.max(b.matter.sharp * b.matter.hard, hasTrait(b, 'piercing') ? 0.9 : 0)
}

/**
 * A shot that cuts clean through what it met: its edge well harder than what
 * it struck, and going fast enough. A blade goes through wood, glass and
 * bugs; nothing short of a diamond's edge goes through stone or steel.
 */
function pierced(A: Body, B: Body): { shot: Body; victim: Body } | null {
  const pair = A.kind === 'shot' ? { shot: A, victim: B } : B.kind === 'shot' ? { shot: B, victim: A } : null
  if (!pair) return null
  const v = pair.victim
  if (v.kind !== 'bug' && v.kind !== 'block') return null
  // What has breaks to spare is struck, not cut through.
  if (v.lives > 1 || v.guard || adamant(v)) return null
  // Boring, it goes through anything else.
  if (pair.shot.drill > 0) return Math.hypot(pair.shot.vx, pair.shot.vy) > 2 ? pair : null
  if (edgeOf(pair.shot) < v.matter.hard + 0.25) return null

  return Math.hypot(pair.shot.vx, pair.shot.vy) > 4 ? pair : null
}

/** A pair one of which is passing through the other: a shot gone ghostly, and anything but the ground; or one under the ground, or on its way up out of it. */
export function passes(A: Body, B: Body): boolean {
  if (A.under > 0 || B.under > 0) {
    if (A.under === 1 || B.under === 1) return true
    const o = A.under > 0 ? B : A
    if (o.kind === 'ground') return true
  }

  if ((A.ghost > 0 && B.kind !== 'ground') || (B.ghost > 0 && A.kind !== 'ground')) return true
  if ((A.slip > 0 && B.kind === 'shot') || (B.slip > 0 && A.kind === 'shot')) return true

  return letsIn(A, B) || squashes(A, B)
}

/**
 * How much of a blow a thing of matter `b` feels from one of matter `s`: the
 * harder the striker than it, the more (a pillow hardly scratches stone, a
 * hammer cracks it, and both squash a bug), and a keen edge harder than it
 * more again (an axe splits wood, and only dents steel). Matter rated before
 * there was hardness counts as middling hard and blunt.
 */
export function felt(s: Matter, b: Matter): number {
  const sh = s.hard ?? 0.5
  const bh = b.hard ?? 0.5
  const harm = Math.min(2, Math.max(0.15, (sh + 0.25) / (bh + 0.25)))

  return harm * (1 + 3 * (s.sharp ?? 0) * Math.max(0, sh - bh))
}

/** Faster than this, in meters a step, a thing could be past another without ever having touched it. */
const SWIFT = 0.24

/** How much of its next step a thing takes: all of it, or, going fast, up to the first thing it would run into. */
function freeWay(g: Game, b: Body): number {
  const dx = b.vx * DT
  const dy = b.vy * DT
  const far = Math.hypot(dx, dy)
  if (far < SWIFT) return 1
  const met = (o: Body) => g.arbiters.has(Math.min(b.id, o.id) * 1_000_000 + Math.max(b.id, o.id))
  const ahead = g.bodies.filter(o => o !== b && !o.dead && Math.hypot(o.x - b.x, o.y - b.y) < b.r + o.r + far && !passes(b, o) && !met(o))
  if (ahead.length === 0) return 1
  const at = { ...b }
  const n = Math.ceil(far / 0.12)
  for (let i = 1; i <= n; i++) {
    at.x = b.x + (dx * i) / n
    at.y = b.y + (dy * i) / n
    if (ahead.some(o => collide(at, o).length > 0)) return i / n
  }

  return 1
}

/** A sticky shot that has not stuck yet, and what it touched. */
function stickyPair(A: Body, B: Body): { shot: Body; other: Body } | null {
  const pair = A.kind === 'shot' ? { shot: A, other: B } : B.kind === 'shot' ? { shot: B, other: A } : null
  if (!pair || pair.other.kind === 'shot' || pair.shot.stuck || !hasTrait(pair.shot, 'sticky')) return null

  return pair
}

/** Magnets tug on what has iron in it while their turn runs, the more iron the harder. */
function magnetism(g: Game): void {
  if (g.phase !== 'flying') return
  for (const m of g.bodies) {
    if (m.kind !== 'shot' || m.dead || !hasTrait(m, 'magnetic')) continue
    for (const b of g.bodies) {
      // (A machine does not budge: the magnet is what goes.)
      if (b === m || (b.invMass === 0 && b.kind !== 'machine') || b.dead || b.kind === 'shot') continue
      const pull = b.matter.iron
      if (pull < 0.05) continue
      const dx = m.x - b.x
      const dy = m.y - b.y
      const d = Math.hypot(dx, dy)
      if (d > 6 || d < 1e-3) continue
      // Falling off with distance, not its square: strong enough at a few
      // meters to beat the friction holding a steel post down.
      const f = (70 * pull) / Math.max(0.7, d)
      const dvb = Math.min(0.6, f * DT * b.invMass)
      b.vx += (dx / d) * dvb
      b.vy += (dy / d) * dvb
      const dvm = Math.min(0.3, f * DT * m.invMass)
      m.vx -= (dx / d) * dvm
      m.vy -= (dy / d) * dvm
    }
  }
}

/**
 * What lasts acts each step: a vortex drags all near into its eye, a quake
 * shakes what stands on the ground, a column lifts all in it, a twister and
 * a wave sweep along the ground. One that ends in something more makes it
 * where it ends.
 */
function stepEffects(g: Game): void {
  let ended: Effect[] | null = null
  for (const fx of g.effects) {
    fx.t += DT
    if (fx.vx) fx.x += fx.vx * DT
    if (fx.t >= fx.life) {
      if (fx.burst !== undefined || (fx.then && fx.then !== 'none')) (ended ??= []).push(fx)
      continue
    }
    if (fx.kind === 'vortex') whirl(g, fx)
    else if (fx.kind === 'quake') quaking(g, fx)
    else if (fx.kind === 'lift') lifting(g, fx)
    else if (fx.kind === 'tornado') twisting(g, fx)
    else if (fx.kind === 'wave') surging(g, fx)
  }
  if (g.effects.some(fx => fx.t >= fx.life)) g.effects = g.effects.filter(fx => fx.t < fx.life)
  for (const fx of ended ?? []) finish(g, fx)
}

/** How hard an effect acts, 1 at middling strength. */
function force(fx: Effect): number {
  return 0.5 + (fx.power ?? 0.5)
}

/**
 * A vortex drags everything near into its eye, half lifting it, whirling it
 * round and grinding what reaches the eye; one that does not spin pulls
 * straight in, harder, and does not let go until it ends.
 */
function whirl(g: Game, fx: Effect): void {
  const spin = fx.spin ?? 1
  const fade = spin > 0 ? Math.max(0, 1 - fx.t / fx.life) : 1
  const k = force(fx)
  const pull = 28 * k * (spin > 0 ? 1 : 1.8)
  for (const b of g.bodies) {
    if (b.invMass === 0 || b.dead) continue
    const dx = fx.x - b.x
    const dy = fx.y - b.y
    const d = Math.hypot(dx, dy)
    if (d > fx.r || d < 1e-3 || covered(g, fx.x, fx.y, b)) continue
    const f = (1 - d / fx.r) * fade
    const ux = dx / d
    const uy = dy / d
    b.vx += (ux * pull - uy * 14 * k * spin) * f * DT
    b.vy += (uy * pull + ux * 14 * k * spin) * f * DT - GRAVITY * 0.7 * f * DT
    b.av += 6 * spin * f * DT
    if (d < 1.4 && b.kind !== 'shot') b.wear += 0.06 * k * fade
  }
}

/** The ground quaking: swaying under what stands on it, the nearer the harder, and kicking it up five times a second. */
function quaking(g: Game, fx: Effect): void {
  const p = fx.power ?? 0.5
  const fade = 1 - fx.t / fx.life
  const sway = Math.sin(fx.t * Math.PI * 6.6) * (36 + 50 * p) * fade
  const kick = Math.floor(fx.t / 0.2) !== Math.floor((fx.t - DT) / 0.2)
  // The land all shakes, the rock with the ground.
  const onLand = new Set<Body>()
  for (const arb of g.arbiters.values()) {
    if (arb.a.kind === 'ground') onLand.add(arb.b)
    else if (arb.b.kind === 'ground') onLand.add(arb.a)
  }
  for (const b of g.bodies) {
    if (b.invMass === 0 || b.dead) continue
    const dx = Math.abs(b.x - fx.x)
    if (dx > fx.r) continue
    // Hardly less until near its edge.
    const f = 1 - (dx / fx.r) ** 2
    // What stands on the land sways with it; what stands on that is thrown off by it.
    if (onLand.has(b)) {
      b.vx += sway * f * DT
      if (kick) b.vy += (1.5 + 3 * p) * f * fade
    }
    if (b.kind === 'block') b.wear += 0.02 * (0.5 + p) * f * fade
  }
  if (kick) puff(g, fx.x + (dice.roll() - 0.5) * fx.r * 1.6, 0.2, 2, 0x8a7a66, 1.2, 0.5, 1.2)
}

/** A column lifting everything in it into the air, drifting apart and turning as it rises: it falls when the column goes. */
function lifting(g: Game, fx: Effect): void {
  const up = -GRAVITY * (1.3 + 0.6 * (fx.power ?? 0.5)) * Math.min(1, (fx.life - fx.t) / 0.25)
  for (const b of g.bodies) {
    if (b.invMass === 0 || b.dead) continue
    const reach = fx.r + b.hw * 0.5
    const dx = b.x - fx.x
    if (Math.abs(dx) > reach) continue
    const f = Math.min(1, 1.25 * (1 - Math.abs(dx) / reach))
    b.vy += up * f * DT
    b.vx += Math.sign(dx) * 0.8 * f * DT
    b.av += (b.id % 2 ? 1.5 : -1.5) * f * DT
  }
}

/** A twister sweeping along the ground: what it reaches is drawn in, carried along, whirled and lifted, and flung out at its top. */
function twisting(g: Game, fx: Effect): void {
  const p = fx.power ?? 0.5
  const top = 3.5 + 4 * p
  for (const b of g.bodies) {
    if (b.invMass === 0 || b.dead || b.y > top + 2) continue
    const dx = b.x - fx.x
    const reach = fx.r + b.hw * 0.5
    if (Math.abs(dx) > reach || covered(g, fx.from ?? fx.x, b.y, b)) continue
    const f = 1 - Math.abs(dx) / reach
    b.vx += (-Math.sign(dx) * 6 * f + ((fx.vx ?? 0) - b.vx) * 1.2 * f) * DT
    b.vy += -GRAVITY * (1.1 + 0.5 * p) * f * DT
    b.av += 10 * f * DT
    if (b.y > top) b.vx += Math.sign(dx || fx.vx || 1) * 30 * DT
    if (b.kind === 'block') b.wear += 0.01 * f
  }
  if (dice.roll() < 0.35) puff(g, fx.x + (dice.roll() - 0.5) * fx.r, 0.3 + dice.roll() * top, 1, 0xb8b0a2, 0.4, 0.5, 2)
}

/** A wave rolling along the ground: what it meets is carried off at its speed, the lighter the sooner, and soaked. */
function surging(g: Game, fx: Effect): void {
  const p = fx.power ?? 0.5
  const vx = fx.vx ?? 0
  const dir = vx < 0 ? -1 : 1
  for (const b of g.bodies) {
    if (b.invMass === 0 || b.dead) continue
    const ahead = (b.x - fx.x) * dir
    if (ahead < -0.8 || ahead > 0.4 + b.hw || b.y - b.r * 0.5 > fx.r || covered(g, fx.from ?? fx.x, b.y, b)) continue
    const density = b.mass / Math.max(0.01, b.area)
    const grip = Math.min(1, ((3 + 3 * p) * DT) / Math.max(0.5, density))
    b.vx += (vx * 1.15 - b.vx) * grip
    b.vy += 2 * (1 + p) * DT
    wash(g, fx.gives ?? WATER, b, DT)
  }
  if (dice.roll() < 0.5) particle(g, 'spark', fx.x + dir * 0.2, dice.roll() * fx.r, vx * 0.6, 2 + dice.roll() * 3, 0.4, 0xe4f6ff, 0.1)
}

/** A lasting effect at its end: the burst it ends in, and the move it was to make next, from where it ended. */
function finish(g: Game, fx: Effect): void {
  if (fx.burst !== undefined) shockwaveAt(g, fx.x, fx.y, fx.r * 0.9, fx.burst)
  if (fx.then && fx.then !== 'none' && fx.src) act(g, { ...fx.src, x: fx.x, y: Math.max(fx.y, fx.src.r), vx: 0, vy: 0, dead: true }, fx.then)
}

function physicsStep(g: Game): void {
  stepMachines(g)
  const bodies = g.bodies
  const invDt = 1 / DT
  // Pairs a hinge joins, which pass through each other.
  let hinged: Set<number> | null = null
  for (const j of g.joints) if (j.hinge) (hinged ??= new Set()).add(Math.min(j.a.id, j.b.id) * 1_000_000 + Math.max(j.a.id, j.b.id))

  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const A = bodies[i]!
      const B = bodies[j]!
      if (A.invMass === 0 && B.invMass === 0) continue
      if (A.dead || B.dead) continue
      const [b1, b2] = A.id < B.id ? [A, B] : [B, A]
      const key = b1.id * 1_000_000 + b2.id
      const dx = A.x - B.x
      const dy = A.y - B.y
      const reach = A.r + B.r
      // (The ground reaches everything: its reach is the width of the world.)
      if (dx * dx + dy * dy > reach * reach || passes(A, B) || hinged?.has(key)) {
        g.arbiters.delete(key)
        continue
      }
      const cs = collide(b1, b2)
      if (cs.length === 0) {
        g.arbiters.delete(key)
        continue
      }
      const through = g.time > GRACE ? pierced(b1, b2) : null
      if (through) {
        // Cut through, it breaks as what a blow breaks does (going off, splitting, letting out its young), as the step ends.
        through.victim.wear = Infinity
        // The stronger what it cut through, the more it slowed it; boring, it hardly slows, and throws sparks.
        const held = Number.isFinite(through.victim.strength) ? through.victim.strength : 10
        const k = through.shot.drill > 0 ? 0.97 : Math.max(0.6, Math.min(0.97, 1 - 0.04 * held))
        if (through.shot.drill > 0) burst(g, through.victim.x, through.victim.y, 5, SPARKS, 4)
        through.shot.vx *= k
        through.shot.vy *= k
        g.arbiters.delete(key)
        continue
      }
      const old = g.arbiters.get(key)
      if (old) {
        const most = heldOver(b1, b2)
        for (const c of cs) {
          const prev = old.cs.find(o => o.fp === c.fp)
          if (prev) {
            const k = Math.min(b1.stuck || b2.stuck ? EASES : 1, most / (prev.Pn || 1))
            c.Pn = prev.Pn * k
            c.Pt = prev.Pt * k
          }
        }
        old.cs = cs
      } else {
        g.arbiters.set(key, {
          a: b1,
          b: b2,
          cs,
          friction: Math.sqrt(b1.friction * b2.friction),
          bounce: Math.max(b1.bounce, b2.bounce),
          roll: rollingLever(b1, b2),
          Pr: 0,
        })
        const glue = g.time > GRACE ? stickyPair(b1, b2) : null
        if (glue) {
          const at = cs[0]!
          // Held where it would lie against it, not as deep in it as it struck: or the glue would pull it in for good as fast as it was pushed out.
          const deep = Math.max(0, -at.sep - SLOP) * (glue.shot === b1 ? 1 : -1)
          g.joints.push(makeJoint(glue.shot, glue.other, at.x, at.y, at.nx * deep, at.ny * deep))
          glue.shot.stuck = true
          burst(g, at.x, at.y, 10, [0x9be564, 0xd4ff8a, 0xffffff], 2.5)
        }
      }
    }
  }

  for (const b of bodies) {
    if (b.invMass === 0) continue
    if (b.kind === 'shot') keepMoving(g, b)
    if (b.lift > 0 && wings(g, b)) continue
    if (b.noGravity > 0) b.noGravity -= DT
    else b.vy += GRAVITY * b.gscale * DT
    if (b.drag > 0) {
      const sp = Math.hypot(b.vx, b.vy)
      const k = 1 - Math.min(0.5, b.drag * sp * DT)
      b.vx *= k
      b.vy *= k
    }
    if (g.zones.length > 0 && b.under === 0) blown(g, b)
    b.cameX = b.vx
    b.cameY = b.vy
  }
  magnetism(g)
  stepEffects(g)
  stepBarriers(g)

  const isLive = g.time > GRACE
  for (const arb of g.arbiters.values()) {
    const impact = preStep(arb, invDt)
    if (isLive && impact > 0) {
      // The same blow on both, felt by each as hard as the other is against it.
      arb.a.hit += impact * felt(arb.b.matter, arb.a.matter)
      arb.b.hit += impact * felt(arb.a.matter, arb.b.matter)
      if (impact > 1.5) knock(g, arb, impact)
      if (impact > 0.15) thud(g, arb, impact)
      // A hard landing kicks up dust where it lands.
      if (impact > 2.5 && (arb.a.kind === 'ground' || arb.b.kind === 'ground')) {
        const c = arb.cs[0]!
        puff(g, c.x, Math.max(0.1, c.y), Math.min(4, 1 + Math.round(impact / 4)), 0x8a7a66, 0.8, 0.4, 1.4)
      }
    }
    if (isLive) {
      grinding(g, arb)
      cutting(g, arb.a, arb.b, arb.cs[0]!.x, arb.cs[0]!.y)
    }
  }
  for (const arb of g.arbiters.values()) warmStart(arb)
  for (const j of g.joints) jointPreStep(j, invDt)
  if (g.joints.some(j => (j.strain ?? 0) >= TEARS)) tearOff(g)
  for (let it = 0; it < ITERATIONS; it++) {
    for (const arb of g.arbiters.values()) applyImpulse(arb)
    for (const j of g.joints) jointImpulse(j)
  }

  for (const b of bodies) {
    if (b.invMass === 0) continue
    const k = b.kind === 'shot' ? freeWay(g, b) : 1
    b.x += DT * b.vx * k
    b.y += DT * b.vy * k
    b.a += DT * b.av
  }
  placeMachines(g)
  if (g.zones.length > 0) stepZones(g)
  // What swings on a hinge loses a little of its swing to the pin, so it comes to rest.
  for (const j of g.joints) {
    if (!j.hinge) continue
    for (const b of [j.a, j.b]) {
      if (b.invMass === 0) continue
      const k = 1 - HINGE_DRAG * DT
      b.vx *= k
      b.vy *= k
      b.av *= k
    }
  }
}

/** Moving air, and falling water, on a thing. */
function blown(g: Game, b: Body): void {
  const d = drift(g, b.x, b.y, b.vx, b.vy, windOf(b), b.area, b.mass)
  b.vx += d.ax * DT
  b.vy += d.ay * DT
}

/** How much of its swing what hangs on a hinge loses a second, at each pin. */
const HINGE_DRAG = 2

/**
 * Wings, while they work, carry a flier's weight and fly it, upright, toward
 * where it is going at its own speed, and at the height it keeps; wet,
 * frozen, alight or charred, they fail, for good, and it falls. Answers
 * whether they bore it this step.
 */
function wings(g: Game, b: Body): boolean {
  if (isWet(b) || b.frost > 0 || b.fire > 0 || b.char >= 0.3) {
    b.lift = 0
    if (b.kin) setBanner(g, `The ${b.kin.name.toLowerCase()}'s wings failed!`, 30)

    return false
  }
  // Drawn or driven, it leaves its beat, and hurries.
  const to = b.toward ?? { x: b.goalX, y: b.homeY }
  const fly = (b.kin?.fly ?? 1) * (b.toward ? 1.7 : 1)
  const tvx = Math.max(-fly, Math.min(fly, (to.x - b.x) * 2))
  const tvy = Math.max(-1.5, Math.min(1.5, (to.y - b.y) * 2))
  const k = Math.min(1, 4 * DT)
  b.vx += (tvx - b.vx) * k
  b.vy += (tvy - b.vy) * k
  if (g.zones.length > 0) blown(g, b)
  b.av += (-b.a * 30 - b.av * 11) * DT

  return true
}

// ---------------------------------------------------------------------------
// Rules

export function setBanner(g: Game, text: string, ticks: number): void {
  g.banner = { text, from: g.frame, until: g.frame + ticks }
}

/** The power going off, by the Forge's name for it, or `fallback`. */
export function shout(g: Game, src: Body, fallback: string, ticks = 25): void {
  const name = src.spec?.power?.name
  setBanner(g, name ? `${name}!` : fallback, ticks)
}

/** At most this many particles at once; the oldest go first. */
const MAX_PARTICLES = 240

export function particle(g: Game, kind: ParticleKind, x: number, y: number, vx: number, vy: number, life: number, color: number, size: number, spin = 0): void {
  g.particles.push({ kind, x, y, vx, vy, life, max: life, color, size, spin })
  if (g.particles.length > MAX_PARTICLES) g.particles.splice(0, g.particles.length - MAX_PARTICLES)
}

/** Sparks flying every way from a point, a little upward. */
export function burst(g: Game, x: number, y: number, n: number, colors: number[], speed: number): void {
  for (let i = 0; i < n; i++) {
    const ang = dice.roll() * Math.PI * 2
    const sp = speed * (0.3 + dice.roll() * 0.7)
    particle(g, 'spark', x, y, Math.cos(ang) * sp, Math.sin(ang) * sp + speed * 0.3, 0.35 + dice.roll() * 0.5, colors[i % colors.length]!, 0.06 + dice.roll() * 0.06)
  }
}

/** Puffs of smoke, dust or steam over a patch `spread` meters wide, each about `size` across. */
export function puff(g: Game, x: number, y: number, n: number, color: number, spread: number, size: number, speed = 1): void {
  for (let i = 0; i < n; i++) {
    const ang = dice.roll() * Math.PI * 2
    const r = dice.roll() * spread * 0.5
    particle(
      g,
      'smoke',
      x + Math.cos(ang) * r,
      y + Math.sin(ang) * r * 0.6,
      Math.cos(ang) * speed * (0.5 + dice.roll()),
      Math.sin(ang) * speed * 0.5 + 0.4,
      0.7 + dice.roll() * 0.6,
      color,
      size * (0.7 + dice.roll() * 0.6),
    )
  }
}

/** Pieces of a broken body flying out of where it was, tumbling. */
export function debris(g: Game, b: Body, n: number, colors: number[]): void {
  const c = Math.cos(b.a)
  const s = Math.sin(b.a)
  for (let i = 0; i < n; i++) {
    const lx = (dice.roll() * 2 - 1) * b.hw * 0.8
    const ly = (dice.roll() * 2 - 1) * b.hh * 0.8
    const x = b.x + c * lx - s * ly
    const y = b.y + s * lx + c * ly
    const out = Math.hypot(x - b.x, y - b.y) || 1
    const sp = 1.5 + dice.roll() * 3
    particle(
      g,
      'chunk',
      x,
      y,
      b.vx * 0.4 + ((x - b.x) / out) * sp,
      b.vy * 0.4 + ((y - b.y) / out) * sp + 2 + dice.roll() * 2,
      0.9 + dice.roll() * 0.6,
      colors[i % colors.length]!,
      Math.min(0.32, 0.1 + dice.roll() * 0.12 + Math.min(b.hw, b.hh) * 0.15),
      (dice.roll() - 0.5) * 18,
    )
  }
}

/** A few chips knocked off a body at a point, flying back the way the blow came. */
export function chips(g: Game, x: number, y: number, n: number, colors: readonly number[]): void {
  for (let i = 0; i < n; i++) {
    const ang = Math.PI * (0.15 + dice.roll() * 0.7)
    const sp = 1.5 + dice.roll() * 2.5
    particle(g, 'chunk', x, y, Math.cos(ang) * sp * (dice.roll() < 0.5 ? -1 : 1), Math.sin(ang) * sp, 0.7 + dice.roll() * 0.4, colors[i % colors.length]!, 0.07 + dice.roll() * 0.07, (dice.roll() - 0.5) * 20)
  }
}

export const SPARKS = [0xfff3b0, 0xffd166, 0xffffff]

/**
 * What a blow looks like where it lands: steel striking something hard throws
 * sparks, and a block that felt it sheds chips of itself, and dust if it has any.
 */
function knock(g: Game, arb: Arbiter, impact: number): void {
  const { a, b } = arb
  if (a.kind === 'ground' || b.kind === 'ground') return
  const c = arb.cs[0]!
  const steel = (s: Body, o: Body) => s.matter.iron >= 0.5 && s.matter.hard >= 0.7 && o.matter.hard >= 0.6
  if (impact > 3 && (steel(a, b) || steel(b, a))) burst(g, c.x, c.y, Math.min(8, 2 + Math.round(impact / 3)), SPARKS, 3.5)
  for (const [s, v] of [
    [a, b],
    [b, a],
  ] as const) {
    if (v.kind !== 'block' || v.dead || !(v.mat in MATERIALS)) continue
    const blow = impact * felt(s.matter, v.matter)
    if (blow < v.strength * 0.3) continue
    const m = MATERIALS[v.mat as BlockMaterial]
    chips(g, c.x, c.y, Math.min(4, 1 + Math.round((blow / v.strength) * 3)), m.chips)
    if (m.dust >= 0) puff(g, c.x, c.y, 1, m.dust, 0.4, 0.3, 1)
  }
}

/**
 * Something that sounded: which sound, when by the game's time, where across
 * the world, how loud, and of what. What it all sounds like is sound.ts's
 * business; nothing that happens hangs on it, nor on dice thrown for it.
 */
export type Cue = { sound: SoundName; at: number; x: number; loud: number } & Stuff

/** No more than this wait to be gathered up. */
const MOST_CUES = 240

/** A sound: of a body, or of something so many meters big. */
export function cue(g: Game, sound: SoundName, x: number, loud: number, of: Body | number = 1): void {
  if (loud < 0.03 || g.cues.length >= MOST_CUES) return
  const s = typeof of === 'number' ? { size: of, hard: 0.5, iron: 0, glass: 0 } : stuffOf(of)
  g.cues.push({ sound, at: g.time, x, loud: Math.min(1, loud), ...s })
}

/** What there is of a body to sound: its size, how hard it is, how much metal is in it, and how like glass it is, which is hard and breaks before it bends. */
export function stuffOf(b: Body): Stuff {
  const { hard, iron } = b.matter
  const brittle = hasTrait(b, 'fragile') || rowOf(b)?.clear ? 1 : b.frost > 0 ? 0.6 : 0

  return { size: Math.sqrt(b.area), hard, iron, glass: hard > 0.45 ? brittle : 0 }
}

/** The same of a thing still in the sling. */
export function stuffIn(spec: ShotSpec): Stuff {
  const { hard, iron } = spec.matter

  return { size: Math.sqrt(shapeOf(spec).area), hard, iron, glass: hard > 0.45 && spec.traits.includes('fragile') ? 1 : 0 }
}

/** A thing with a voice of its own calling out in it. */
export function call(g: Game, b: Body, loud: number): void {
  const voice = b.spec?.voice
  if (voice && voice !== 'none' && !b.shard) cue(g, voice, b.x, loud, b)
}

/** What an element sounds like let go of: a charge snaps, heat roars, cold crackles, acid fizzes, water splashes; `plain`, if it is none of them. */
export function elementSound(m: { heat: number; wet: number; acid: number; electric?: number }, plain: SoundName): SoundName {
  if ((m.electric ?? 0) >= LIVE) return 'zap'
  if (m.heat >= 0.3) return 'fwoosh'
  if (m.heat <= -0.3) return 'freeze'
  if (m.acid >= 0.1) return 'fizz'

  return m.wet > 0.2 ? 'splash' : plain
}

/**
 * A blow as it is heard: of each of the two, as loud as it was struck, and
 * as sharp as the other is hard. A small thing going fast is heard for its
 * speed, since the eye is on it.
 */
function thud(g: Game, arb: Arbiter, impact: number): void {
  const { a, b } = arb
  for (const [s, v] of [
    [a, b],
    [b, a],
  ] as const) {
    if (v.kind === 'ground') continue
    // (Earth is soft to land on, rock is not.)
    const on = s.kind === 'ground' ? (isRock(s) ? 0.8 : 0.3) : s.matter.hard
    const hard = v.matter.hard * Math.min(1, 0.45 + 0.7 * on)
    const blow = 0.24 * Math.pow(impact, 0.55) + (v.kind === 'shot' ? 0.02 * impact * v.invMass : 0)
    const loud = blow * (0.35 + 0.65 * hard)
    if (loud < 0.08 || g.cues.length >= MOST_CUES) continue
    g.cues.push({ sound: 'hit', at: g.time, x: arb.cs[0]!.x, loud: Math.min(1, loud), ...stuffOf(v), hard })
  }
}

/** How far words put up in the world rise while they show, in meters. */
export const RISE = 1.2

/** A word put up in the world, rising from where it stands. */
export function popup(g: Game, x: number, y: number, text: string, color: number): void {
  g.effects.push({ kind: 'score', x, y, t: 0, life: 1.1, r: 0, color, text })
}

// What rises from under here stays under the line a banner stands in, and what rises from over there is over it.
const UNDER_BANNER = 7.6
const OVER_BANNER = 10.3

/** Points won by what was at `x`, `y`: put up as near it as leaves room to read them, clear of others just won and of the banner. */
function award(g: Game, x: number, y: number, text: string): void {
  const up = g.effects.filter(fx => fx.kind === 'score' && Math.abs(fx.x - x) < 0.17 * (text.length + (fx.text ?? '').length)).map(fx => fx.y + (RISE * fx.t) / fx.life)
  const inLine = (at: number) => at > UNDER_BANNER && at < OVER_BANNER
  const best = !inLine(y + 0.5) ? y + 0.5 : y - UNDER_BANNER < OVER_BANNER - y ? UNDER_BANNER : OVER_BANNER
  const free = [best, ...up.flatMap(o => [o + 0.55, o - 0.55])].filter(at => !inLine(at) && up.every(o => Math.abs(o - at) > 0.54))
  popup(g, x, free.sort((a, b) => Math.abs(a - best) - Math.abs(b - best))[0] ?? best, text, 0xffd166)
}

/** An explosion's look: a flash, a fireball of radius `R`, a shockwave, smoke left hanging and sparks. */
function fireball(g: Game, x: number, y: number, R: number): void {
  g.effects.push({ kind: 'blast', x, y, t: 0, life: 0.5, r: R, color: 0xff9f1c })
  cue(g, 'boom', x, 0.45 + 0.12 * R, R)
  ring(g, x, y, R, 0xffd8a8, 0.35)
  for (const tone of [0x3a3a46, 0x5a5a66]) puff(g, x, y, Math.min(5, Math.round(1 + R)), tone, R * 1.2, 0.3 + R * 0.1, 1.8)
  burst(g, x, y, Math.min(22, Math.round(6 + 4 * R)), [0xffe066, 0xff9f1c, 0xffffff], 4 + 2.5 * R)
}

export function ring(g: Game, x: number, y: number, r: number, color: number, life = 0.45): void {
  g.effects.push({ kind: 'ring', x, y, t: 0, life, r, color })
}

/** What a bug is worth: its kind's points, by how much of one it is (a piece split off, less). */
function pointsOf(b: Body): number {
  const k = b.kin ?? BUG
  const whole = k.round ? (Math.PI * k.w * k.h) / 4 : k.w * k.h

  return Math.max(10, Math.round((k.points * Math.min(1, b.area / whole)) / 10) * 10)
}

/** How a bug met its end, by what was at work on it then. */
function fateOf(b: Body, smashed: boolean): string {
  if (b.y < -6 || b.x < -1 || b.x > WORLD_W + 1) return 'flung away'
  if (b.held && smashed) return 'popped'
  if (b.matter.explodes >= 0.5 && smashed && !isWet(b)) return 'blew up'
  if (b.frost > 0) return 'shattered'
  if (b.fire > 0 || b.char >= CHARRED) return 'burnt up'
  if (b.zap > 0) return 'fried'
  if (b.corrode > 0) return 'dissolved'
  if (b.decay >= 1 && b.matter.heat > 0.3) return 'snuffed out'
  if (b.decay >= 1 && b.matter.heat < -0.3) return 'melted'
  if (b.decay >= 1 && !smashed) return 'smothered'

  return 'squashed'
}

/** What a barrier is called where it is named. */
const BARRIER_NAMES: Partial<Record<Material, string>> = { web: 'The web', slime: 'The slime', thorn: 'The thorns', crystal: 'The crystal', field: 'The force field' }

/** Gone: what it held spills, and a bug or block scores its points; `smashed`, broken by a blow rather than eaten away. */
export function destroy(g: Game, b: Body, smashed = true): void {
  if (b.dead) return
  b.dead = true
  spill(g, b)
  if (b.kind === 'bug') {
    const k = b.kin ?? BUG
    const pts = pointsOf(b)
    g.score += pts
    g.lastKill = g.phaseTime
    cue(g, 'pop', b.x, 0.75, b)
    burst(g, b.x, b.y, 8, [k.color, 0xffffff], 4)
    puff(g, b.x, b.y, 3, shade(k.color, 1.25), 0.6, 0.45, 1.2)
    award(g, b.x, b.y, `+${pts}`)
    // Burst by a blow, what it carried gets out; burnt, eaten or shocked, its young die with it.
    // (Frozen through, she is, young and all.)
    if (smashed && k.brood > 0 && b.frost <= 0) hatch(g, b, k.brood)
    const left = bugsLeft(g)
    setBanner(g, left > 0 ? `${k.name} ${fateOf(b, smashed)}! +${pts}  (${left} left)` : `Last ${k.name.toLowerCase()} ${fateOf(b, smashed)}!`, 40)
  } else if (b.kind === 'block' && b.mat in MATERIALS) {
    const m = MATERIALS[b.mat as BlockMaterial]
    g.score += m.points
    // Broken by a blow it is heard breaking; eaten away, or with nothing hard in it to break, going.
    if (rowOf(b)?.shorts) cue(g, 'zap', b.x, 0.9, b)
    else if (b.matter.hard < 0.1) cue(g, b.matter.wet > 0.3 ? 'squelch' : 'whoosh', b.x, 0.6, b)
    else if (smashed || b.frost > 0 || b.anchored) cue(g, 'break', b.x, 0.45 + 0.35 * Math.min(1, Math.sqrt(b.area)), b)
    else cue(g, 'fizz', b.x, 0.35, b)
    if (b.anchored) setBanner(g, `${BARRIER_NAMES[b.mat] ?? 'It'} ${b.fire > 0 || b.char >= CHARRED ? 'burnt away' : b.frost > 0 ? 'shattered' : b.matter.melts > 0.5 ? 'melted' : 'gave way'}!`, 40)
    flyApart(g, b)
    const n = Math.min(12, 3 + Math.round(b.hw * b.hh * 12))
    debris(g, b, n, b.fire > 0 ? [0x3a2a20, 0x5c5c66] : [...m.chips])
    if (b.fire > 0 || m.dust >= 0) puff(g, b.x, b.y, 2, b.fire > 0 ? 0x4a4a52 : m.dust, Math.max(b.hw, b.hh), 0.35)
    // Steel torn apart throws sparks.
    if (b.matter.iron >= 0.5) burst(g, b.x, b.y, 6, SPARKS, 3)
  } else if (b.kind === 'shot' && !b.shard && (hasTrait(b, 'fragile') || b.frost > 0)) {
    shatter(g, b)
  } else if (b.kind === 'shot' && b.decay >= 1) {
    // Burnt, melted or eaten away.
    cue(g, 'fizz', b.x, 0.5, b)
    puff(g, b.x, b.y, 4, b.fire > 0 ? 0x4a4a52 : 0xb8c0cc, b.r, 0.4)
    debris(g, b, 5, b.fire > 0 ? ASH : [b.color, shade(b.color, 0.7)])
  }
}

/** A fragile shot in pieces: one shard per slice of its outline, flying on. */
function shatter(g: Game, src: Body): void {
  smear(g, src)
  g.active.delete(src.id)
  cue(g, 'break', src.x, 0.9, src)
  const c = Math.cos(src.a)
  const s = Math.sin(src.a)
  let outline = src.verts
  if (src.shape === 'circle') {
    outline = []
    for (let i = 0; i < 6; i++) outline.push(Math.cos((i * Math.PI) / 3) * src.rad, Math.sin((i * Math.PI) / 3) * src.rad)
  }
  const n = outline.length / 2
  // (A big thing's slivers are dust; a small thing's pieces are all small.)
  const least = Math.min(0.02, src.area / (2.2 * n))
  for (let i = 0; i < n && piecesOf(g) < MOST_PIECES; i++) {
    const j = (i + 1) % n
    const tri: [number, number][] = [
      [0, 0],
      [outline[2 * i]!, outline[2 * i + 1]!],
      [outline[2 * j]!, outline[2 * j + 1]!],
    ]
    const info = polyInfo(tri, src.hw / 2, src.hh / 2, least)
    if (!info) continue
    // polyInfo recentered the slice; put its centroid back where it was.
    const wx = c * -info.artX - s * -info.artY
    const wy = s * -info.artX + c * -info.artY
    const shard = addBody(g, 'shot', 'shot', src.x + wx, src.y + wy, info, src.spec?.density ?? 1, 0.5, src.color)
    shard.a = src.a
    shard.shard = true
    shard.bounce = 0.15
    inherit(src, shard)
    const out = Math.hypot(wx, wy) || 1
    shard.vx = src.vx - src.av * wy + (wx / out) * 2.5
    shard.vy = src.vy + src.av * wx + (wy / out) * 2.5
    shard.av = src.av + (dice.roll() - 0.5) * 8
  }
  burst(g, src.x, src.y, 16, [src.color, 0xffffff, shade(src.color, 1.3)], 4)
  ring(g, src.x, src.y, 1.2, 0xffffff, 0.3)
  setBanner(g, 'Smash!', 25)
}

/**
 * What has breaks to spare takes this one and stands: it loses a life, sheds
 * what was at work on it, and takes no other break this turn. Answers
 * whether it did.
 */
export function spare(g: Game, b: Body): boolean {
  if (b.lives <= 1 && !b.guard) return false
  if (!b.guard) {
    b.lives--
    b.guard = true
    b.stir = STIR
    const name = b.kin?.name ?? 'It'
    setBanner(g, `${name} shrugs it off! ${b.lives === 1 ? 'One more' : `${b.lives} more`} to finish it`, 50)
    cue(g, 'clank', b.x, 0.9, b)
    burst(g, b.x, b.y, 12, [0xffffff, 0xffd166], 4)
    ring(g, b.x, b.y, b.r + 0.4, 0xffd166, 0.4)
  }
  b.wear = 0
  b.decay = Math.min(b.decay, 0.5)
  b.fire = 0
  b.corrode = 0
  b.frost = 0
  b.fuse = -1
  b.kindle = 0
  b.chill = 0

  return true
}

/** Seconds young take to spring clear of what burst their mother. */
const SPRING = 0.45

/** `n` young of the kind `b` carries, let out in rows as wide as it was, in the world: they spring up and back over whatever it was that broke her. */
function hatch(g: Game, b: Body, n: number): void {
  const young = b.kin && KINS[b.kin.young]
  if (!young) return
  cue(g, 'chirp', b.x, 0.6, young.w)
  const gap = young.w + 0.02
  const row = Math.max(1, Math.floor((b.hw * 2) / gap))
  const bottom = Math.max(0, b.y - b.hh)
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / row)
    const across = Math.min(row, n - r * row)
    const off = (i - r * row - (across - 1) / 2) * gap
    // The row kept whole inside the world.
    const half = ((across - 1) * gap + young.w) / 2
    const mid = Math.max(half, Math.min(WORLD_W - half, b.x))
    const c = critter(g, young.key, mid + off, bottom + r * (young.h + 0.02))
    c.vx = -Math.sign(b.vx) * Math.min(3, Math.abs(b.vx)) + off * 1.5 + (dice.roll() - 0.5)
    c.vy = 2.2 + dice.roll() * 1.2
    c.slip = SPRING
  }
}

/** Smashed, what divides splits in two, each half as big and one split nearer whole. */
function divide(g: Game, b: Body): void {
  const k = b.kin ?? BUG
  const scale = b.scale * Math.SQRT1_2
  destroy(g, b)
  // Side by side where it was, each its own half width out; where there is no room for that, one on the other.
  const w = k.w * scale
  const h = k.h * scale
  const feet = Math.max(0, b.y - h / 2)
  const out = w / 2 + 0.01
  const up = feet + h + 0.02
  const free = ([x, y]: [number, number]) => !g.bodies.some(o => !o.dead && o.kind !== 'shot' && (o.kind !== 'ground' || isRock(o)) && touches(o, x, y + h / 2, Math.min(w, h) / 2))
  const ways: [number, number][][] = [
    [[b.x - out, feet], [b.x + out, feet]],
    [[b.x - out, feet], [b.x - out, up]],
    [[b.x + out, feet], [b.x + out, up]],
    [[b.x, feet], [b.x, up]],
  ]
  const spots = ways.find(way => way.every(free)) ?? ways[0]!
  spots.forEach(([x, y], i) => {
    const side = i ? 1 : -1
    const c = critter(g, k.key, x, y, { scale })
    c.divide = b.divide - 1
    c.vx = b.vx * 0.5 + side * 1.5
    c.vy = Math.max(0, b.vy) * 0.5 + 2
    c.av = side * 2
  })
  puff(g, b.x, b.y, 4, shade(k.color, 1.2), b.hw * 2, 0.35)
  cue(g, 'squelch', b.x, 0.6, b)
  setBanner(g, `${k.name} split in two!`, 35)
}

/** The blow that snaps a machine off its pin while it is frozen: wood is soon through, steel wants something with some weight to it. */
const SNAPS = { wood: 1, steel: 6 }

function cull(g: Game): void {
  let removed = false
  // (Pieces split off this step join the bodies, and are looked at next step.)
  for (const b of [...g.bodies]) {
    if (b.kind === 'machine' && !b.dead && (b.decay >= 1 || (b.frost > 0 && b.hit > SNAPS[b.mat === 'wood' ? 'wood' : 'steel']))) {
      breakLoose(g, b)
      removed = true
    } else if ((b.invMass > 0 || b.anchored) && !b.dead) {
      // Frozen, it breaks at a fraction of the blow; part eaten away, what is left holds less.
      const strength = (b.frost > 0 ? brittle(b) : b.strength) * (1 - 0.75 * Math.min(1, b.decay))
      // What gives takes only part of a blow; frozen, nothing gives.
      const blow = b.hit * (b.frost > 0 ? 1 : 1 - b.give)
      // A knock that does not break a block still weakens it.
      if (blow > strength * 0.25 && b.kind !== 'shot') b.wear += blow * 0.3
      const broken = blow > strength || b.wear > b.strength || b.decay >= 1
      // A bug flung out of sight is flung away for good, its young with it; anything else, once far past it.
      if (b.kind === 'bug' && (b.x < -1 || b.x > WORLD_W + 1)) destroy(g, b, false)
      else if (b.x < -10 || b.x > WORLD_W + 10 || b.y < -6) {
        if (b.kind === 'bug') destroy(g, b, false)
        else b.dead = true
      } else if (broken && spare(g, b)) {
        // It took the break, and is still standing: once a turn.
      } else if (broken) {
        // Broken by a blow, rather than burnt, eaten, shocked or melted away.
        const smashed = b.decay < 1 && b.fire <= 0 && b.corrode <= 0 && b.zap <= 0
        if (smashed && b.matter.explodes >= 0.5 && !isWet(b)) detonate(g, b)
        else if (smashed && b.divide > 0 && b.frost <= 0) divide(g, b)
        else destroy(g, b, smashed)
      }
    }
    b.hit = 0
    if (b.dead) removed = true
  }
  if (removed) sweepOut(g)
}

/** The dead are gone, and what touched them or held on to them is free of them. */
function sweepOut(g: Game): void {
  g.bodies = g.bodies.filter(b => !b.dead)
  for (const [key, arb] of g.arbiters) if (arb.a.dead || arb.b.dead) g.arbiters.delete(key)
  g.joints = g.joints.filter(j => {
    if (!j.a.dead && !j.b.dead) return true
    // What it stuck to broke: a sticky shot can stick again.
    for (const b of [j.a, j.b]) if (!b.dead && b.kind === 'shot') b.stuck = false

    return false
  })
}

/** The most pieces one throw is ever in: more than that, and its flight would be too long to show. */
const MOST_PIECES = 40

/** How many pieces this throw is in, broken ones and all. */
function piecesOf(g: Game): number {
  return g.bodies.filter(b => b.kind === 'shot' && !b.dead && b.id >= g.flung).length
}

/** The shots of the turn in flight, whose ability a click can still fire. */
function shotBodies(g: Game): Body[] {
  return g.bodies.filter(b => b.kind === 'shot' && !b.dead && g.active.has(b.id))
}

function launchSpeedFactor(mass: number): number {
  return Math.max(0.8, Math.min(1.15, Math.pow(mass, -0.1)))
}

/** The most the air holds anything back, a meter: any more, and what weighs next to nothing would never reach the bugs. */
const MAX_DRAG = 0.08

/** How much the air slows a shot, a meter: more the more of it there is for its weight, and what floats more again. */
function shotDrag(w: number, h: number, mass: number, spec: ShotSpec): number {
  return Math.min(MAX_DRAG, 0.004 * Math.min(40, (w + h) / 2 / mass) * (isFloaty(spec) ? 2.5 : 1))
}

function isFloaty(spec: ShotSpec): boolean {
  return spec.traits.includes('floaty')
}

/** Where the pouch sits now: pulled back against the aim. */
export function pouchPosition(g: Game): { x: number; y: number } {
  return { x: POUCH.x - g.aim.x, y: POUCH.y - g.aim.y }
}

/** Where a shot leaves the pouch: never with its bottom in the ground. */
function launchPoint(g: Game, spec: ShotSpec): { x: number; y: number } {
  const p = pouchPosition(g)

  return { x: p.x, y: Math.max(p.y, spec.height / 2 + 0.05) }
}

function launchVelocity(g: Game, spec: ShotSpec): { vx: number; vy: number } {
  const k = (LAUNCH_SPEED * launchSpeedFactor(specMass(spec))) / MAX_PULL

  return { vx: g.aim.x * k, vy: g.aim.y * k }
}

/** Whether a world point lies within `pad` of a body's outline (corners squared off). */
export function touches(b: Body, x: number, y: number, pad: number): boolean {
  const dx = x - b.x
  const dy = y - b.y
  const reach = b.r + pad
  if (dx * dx + dy * dy > reach * reach) return false
  if (b.shape === 'circle') return true
  const c = Math.cos(b.a)
  const s = Math.sin(b.a)
  const lx = c * dx + s * dy
  const ly = -s * dx + c * dy
  for (let i = 0; i < b.verts.length; i += 2) {
    if (b.norms[i]! * (lx - b.verts[i]!) + b.norms[i + 1]! * (ly - b.verts[i + 1]!) > pad) return false
  }

  return true
}

/**
 * The whole arc the loaded shot would fly now, a point every three steps, to
 * the first thing it would hit (`hit`, null if it lands nowhere in view).
 */
export function trajectory(g: Game): { points: { x: number; y: number }[]; hit: { x: number; y: number } | null } {
  const spec = g.loaded
  if (!spec || Math.hypot(g.aim.x, g.aim.y) < 0.3) return { points: [], hit: null }
  const v = launchVelocity(g, spec)
  // From where fire() will spawn it, or a big shot's arc starts too low.
  const p = launchPoint(g, spec)
  let x = p.x
  let y = p.y
  let vx = v.vx
  let vy = v.vy
  const gscale = isFloaty(spec) ? 0.3 : 1
  const drag = shotDrag(spec.width, spec.height, specMass(spec), spec)
  // Its center meets a block about this far before its middle would.
  const pad = Math.min(spec.width, spec.height) * 0.4
  const hard = spec.matter?.hard ?? 0.5
  // (A door or a fan stands where it is; what swings, runs or turns is the player's to time.)
  const still = new Set(g.machines.filter(m => m.kind === 'swing' || m.kind === 'saw' || m.kind === 'press' || m.kind === 'wheel').map(m => m.body))
  const targets = g.bodies.filter(b => (b.kind === 'block' && !(hard < (rowOf(b)?.lets ?? 0))) || b.kind === 'bug' || isRock(b) || (b.kind === 'machine' && !still.has(b.id)))
  const points: { x: number; y: number }[] = []
  const area = shapeOf(spec).area
  const mass = specMass(spec)
  const wind = spec.wind ?? 0.3
  let out = -1
  let outAt = 0
  for (let i = 1; i <= 300; i++) {
    const sp = Math.hypot(vx, vy)
    const k = 1 - Math.min(0.5, drag * sp * DT)
    vy += GRAVITY * gscale * DT
    vx *= k
    vy *= k
    if (g.zones.length > 0) {
      const d = drift(g, x, y, vx, vy, wind, area, mass)
      vx += d.ax * DT
      vy += d.ay * DT
    }
    const x0 = x
    const y0 = y
    x += vx * DT
    y += vy * DT
    const through = g.zones.length > 0 ? portalAhead(g, x0, y0, x, y, vx, vy, i - outAt < 0.3 / DT ? out : -1) : null
    if (through) {
      ;({ x, y, vx, vy, out } = through)
      outAt = i
    }
    if (y < pad * 0.5 || targets.some(b => touches(b, x, y, pad))) return { points, hit: { x, y: Math.max(0, y) } }
    // A tall pane shows the sky well over the world's own.
    if (x > WORLD_W + 1 || x < -1 || y > WORLD_H * 4) break
    if (i % 3 === 0) points.push({ x, y })
  }

  return { points, hit: null }
}

export function spawnShot(g: Game, spec: ShotSpec, x: number, y: number, scale: number): Body {
  const color = visible(parseColor(spec.color))
  const info = shapeOf(spec, scale)
  const b = addBody(g, 'shot', 'shot', x, y, info, spec.density, spec.friction, color)
  b.bounce = spec.bounce
  b.spec = spec
  // Rated before some of the numbers were: those it lacks are the plain ones.
  b.matter = { ...INERT, ...spec.matter }
  b.scale = scale
  b.gscale = isFloaty(spec) ? 0.3 : 1
  b.drag = shotDrag(info.hw * 2, info.hh * 2, b.mass, spec)
  if (spec.traits.includes('fragile')) b.strength = Math.max(0.4, 3.5 * b.mass)
  g.active.add(b.id)

  return b
}

export function fire(g: Game): boolean {
  const spec = g.loaded
  if (g.phase !== 'aiming' || !spec) return false
  if (Math.hypot(g.aim.x, g.aim.y) < 0.3) return false
  const p = launchPoint(g, spec)
  const b = spawnShot(g, spec, p.x, p.y, 1)
  const v = launchVelocity(g, spec)
  b.vx = v.vx
  b.vy = v.vy
  g.consumed.add(spec.id)
  g.flung = b.id
  g.loaded = null
  g.path = [{ x: b.x, y: b.y, frame: g.frame }]
  g.pathDone = false
  g.shots -= 1
  g.aim = { x: 0, y: 0 }
  g.drag = null
  g.banner = null
  g.phase = 'flying'
  g.phaseTime = 0
  g.calmTicks = 0
  g.abilityUsed = spec.ability === 'none'
  g.activeAbility = spec.ability
  g.fired = 0
  g.turned = ''
  b.face = side(b)
  g.time = Math.max(g.time, GRACE + 0.01)
  // Off it goes, and lets the world know in its own voice.
  g.cues = []
  cue(g, 'fling', b.x, 0.8, b)
  call(g, b, 0.45 + 0.55 * (spec.loud ?? 0))
  g.answered = false
  for (const c of g.bodies) {
    c.startled = false
    // A flier flies the next leg of its beat: to whichever end it is farther from.
    if (c.lift > 0) c.goalX = Math.abs(c.x - c.homeX) > Math.abs(c.x - c.awayX) ? c.homeX : c.awayX
  }

  return true
}

// ---------------------------------------------------------------------------
// Powers: what a click mid-air does. Each move is one general law, acting on
// the shot or around it. The Forge picks the move that fits the object, how
// hard and how far it acts, how many it makes, what it gives off, and a
// second move for what the first left flying to make when that next strikes
// something. Nothing here asks what a thing is called.

/** A move's settings for one shot: the Forge's, or the move's own. */
export type Settings = {
  /** How hard it acts, 0 to 1: 0.5 where the Forge said nothing. */
  strength: number
  /** Meters it reaches around the shot. */
  reach: number
  /** How many it makes: copies, bolts, hops. */
  count: number
  /** What it gives off: the power's own, or what the shot is. */
  gives: Matter
}

/**
 * A move: how far it reaches and how many it makes unless the Forge says
 * (that many, and the fewest and most), whether it goes off by itself when
 * the shot first strikes something, and what it does from `src`. Made after
 * a move that used the shot up, it acts from where the shot was.
 */
type MoveRule = {
  reach: number
  count: readonly [number, number, number]
  /** What it sounds like, or 'gives': like what it gives off. Absent for what sounds of itself: a blast, a volley. */
  sound?: SoundName | 'gives'
  onHit?: boolean
  act: (g: Game, src: Body, p: Settings) => void
}

const NO_COUNT = [0, 0, 0] as const

const MOVES: Record<Ability, MoveRule> = {
  none: { reach: 0, count: NO_COUNT, act: () => {} },
  rocket: { reach: 0, count: NO_COUNT, sound: 'rocket', act: rocket },
  dive: { reach: 0, count: NO_COUNT, sound: 'whoosh', act: dive },
  boomerang: { reach: 0, count: NO_COUNT, sound: 'whirl', act: boomerang },
  leap: { reach: 0, count: NO_COUNT, sound: 'boing', act: leap },
  seek: { reach: 0, count: NO_COUNT, sound: 'rocket', act: seek },
  teleport: { reach: 0, count: NO_COUNT, sound: 'warp', act: teleport },
  glide: { reach: 0, count: NO_COUNT, sound: 'whoosh', act: glide },
  bounce: { reach: 0, count: NO_COUNT, sound: 'boing', act: springy },
  ram: { reach: 0, count: NO_COUNT, sound: 'rocket', act: ram },
  heavy: { reach: 0, count: NO_COUNT, sound: 'grow', act: heavy },
  phase: { reach: 0, count: NO_COUNT, sound: 'warp', act: phase },
  drill: { reach: 0, count: NO_COUNT, sound: 'drill', act: drill },
  roll: { reach: 0, count: NO_COUNT, sound: 'whirl', act: roll },
  spin: { reach: 0, count: NO_COUNT, sound: 'whirl', act: spin },
  grow: { reach: 0, count: NO_COUNT, sound: 'grow', act: grow },
  shrink: { reach: 0, count: NO_COUNT, sound: 'shrink', act: shrink },
  aura: { reach: 1.6, count: NO_COUNT, sound: 'gives', act: aura },
  split: { reach: 0, count: [3, 2, 5], sound: 'split', act: split },
  swarm: { reach: 0, count: [8, 4, 12], sound: 'split', act: swarm },
  clone: { reach: 0, count: [1, 1, 3], sound: 'split', act: clone },
  rain: { reach: 0, count: [5, 3, 9], sound: 'gust', act: rain },
  shatter: { reach: 0, count: NO_COUNT, onHit: true, act: shrapnel },
  explode: { reach: 0, count: NO_COUNT, onHit: true, act: explode },
  vortex: { reach: 4.5, count: NO_COUNT, sound: 'gust', act: vortex },
  implode: { reach: 4, count: NO_COUNT, sound: 'suck', act: implode },
  gust: { reach: 5, count: NO_COUNT, sound: 'gust', act: gust },
  shockwave: { reach: 3.5, count: NO_COUNT, act: shockwave },
  nova: { reach: 3.5, count: NO_COUNT, onHit: true, sound: 'gives', act: nova },
  quake: { reach: 6, count: NO_COUNT, sound: 'quake', act: quake },
  lift: { reach: 3.5, count: NO_COUNT, sound: 'lift', act: lift },
  tornado: { reach: 1.3, count: NO_COUNT, sound: 'gust', act: tornado },
  wave: { reach: 2, count: NO_COUNT, sound: 'splash', act: wave },
  magnet: { reach: 7, count: NO_COUNT, sound: 'hum', act: magnet },
  lightning: { reach: 20, count: [1, 1, 3], sound: 'thunder', act: lightning },
  chain: { reach: 5, count: [5, 2, 8], sound: 'zap', act: chain },
  shoot: { reach: 0, count: NO_COUNT, act: shoot },
}

/** Whether it struck something this step, rather than grazed it: by the blow, or for a small thing by its speed. */
function didStrike(b: Body): boolean {
  return b.hit > Math.min(0.25, 2 * b.mass)
}

/** Whether a move goes off by itself when the shot first strikes something. */
function goesOffOnHit(move: Ability): boolean {
  return MOVES[move]?.onHit === true
}

/** A move's settings for `src`: the Forge's, each kept in range, or, where it gave none (`p` null), the move's own. */
export function settingsOf(src: Body, move: Ability, p: Power | null | undefined = src.spec?.power): Settings {
  const rule = MOVES[move]
  const [count, fewest, most] = rule.count
  const s = p?.strength ?? 0.5
  const r = p?.reach ?? 0
  const n = p?.count ?? 0

  return {
    strength: Number.isFinite(s) ? Math.min(1, Math.max(0, s)) : 0.5,
    reach: r > 0 ? Math.min(8, Math.max(1, r)) : rule.reach,
    count: n > 0 ? Math.round(Math.min(most, Math.max(fewest, n))) : count,
    gives: p?.gives ? { ...INERT, ...p.gives } : src.matter,
  }
}

/** `move` from `src`, with its settings. */
export function act(g: Game, src: Body, move: Ability, p: Settings = settingsOf(src, move)): void {
  const rule = MOVES[move]
  if (!rule) return
  if (rule.sound) cue(g, rule.sound === 'gives' ? elementSound(p.gives, 'wave') : rule.sound, src.x, 0.6 + 0.4 * p.strength, src)
  const rounds = toFire(g)
  rule.act(g, src, p)
  // In more pieces than it was, each fires its share of what was left to fire.
  const all = toFire(g)
  if (move !== 'shoot' && rounds > 0 && all > rounds) for (const b of g.bodies) b.ammoLeft = Math.ceil((b.ammoLeft * rounds) / all)
}

/** The rounds still to come of a volley under way, of all that fire it. */
function toFire(g: Game): number {
  return g.bodies.reduce((sum, b) => sum + (b.dead ? 0 : b.ammoLeft), 0)
}

/** What the moves with no sound in their rule are heard by. */
const OWN_SOUNDS: Partial<Record<Ability, SoundName>> = { explode: 'boom', shatter: 'break', shockwave: 'wave', shoot: 'shot' }

/** What the powers of a thing still in the sling will sound like. */
export function powerSounds(spec: ShotSpec): SoundName[] {
  const of = (move: Ability | undefined, p: Power): SoundName | undefined => {
    const sound = move && MOVES[move]?.sound

    return sound === 'gives' ? elementSound(p.gives ?? spec.matter, 'wave') : sound || (move && OWN_SOUNDS[move])
  }
  const both = [{ ability: spec.ability, power: spec.power }, ...(spec.second ? [spec.second] : [])]

  return both.flatMap(({ ability, power }) => [of(ability, power), of(power.then, power)]).filter(s => s !== undefined)
}

/**
 * `move` from `src`, and the move after it armed on what it left flying,
 * each to make it when it next strikes something: the shot itself, or every
 * piece or copy it became. Where it left nothing flying, that comes where a
 * lasting effect it made ends, or at once, where the shot was.
 */
function power(g: Game, src: Body, move: Ability): void {
  const then = src.spec?.power?.then ?? 'none'
  const before = new Set(g.bodies)
  const made = g.effects.length
  act(g, src, move)
  if (then === 'none' || !MOVES[then]) return
  const left = g.bodies.filter(b => b.kind === 'shot' && !b.dead && (b === src || !before.has(b)))
  if (left.length > 0) {
    for (const b of left) b.armed = then

    return
  }
  const lasting = g.effects.slice(made).find(fx => LASTING.has(fx.kind))
  if (lasting) {
    lasting.then = then
    lasting.src = { ...src }
  } else act(g, src, then)
}

/** The moves every piece of a shot that is in pieces makes; the rest it makes once, from the first of them. */
const EACH: ReadonlySet<Ability> = new Set([
  'rocket', 'dive', 'boomerang', 'leap', 'seek', 'teleport', 'glide', 'bounce', 'ram', 'heavy', 'phase', 'drill', 'roll', 'spin', 'grow', 'shrink', 'aura',
  'split', 'clone', 'shatter', 'explode', 'nova', 'shoot',
])

/** Of those, the ones that make more of it: no more pieces do so than leaves this many in the air. */
const MANY: ReadonlySet<Ability> = new Set(['split', 'clone', 'shatter'])
const CROWD = 16

/** The power that is next, made by what is flying: by every piece of it, or by the first. */
function goOff(g: Game): void {
  const move = g.activeAbility
  const all = shotBodies(g).filter(b => !b.spent)
  const makers = EACH.has(move) ? all : all.slice(0, 1)
  // What is loud says so again.
  const first = makers[0]
  if (first && (first.spec?.loud ?? 0) >= 0.3) call(g, first, 0.4 + 0.5 * (first.spec?.loud ?? 0))
  for (const [i, b] of makers.entries()) {
    if (i > 0 && MANY.has(move) && shotBodies(g).length + settingsOf(b, move).count > CROWD) break
    power(g, b, move)
  }
  advance(g)
}

/**
 * The move `b` makes as an element, by its first letter, turns it into
 * something else: by the move's own numbers, not by those of the power it
 * holds. Of a thing in pieces, each makes what a piece does of itself, and
 * the first to turn makes the rest, once a throw, as a click would.
 */
export function turnMove(g: Game, b: Body, move: Ability, element: string): void {
  const p = settingsOf(b, move, null)
  if (MANY.has(move) && shotBodies(g).length + p.count > CROWD) return
  if (!EACH.has(move)) {
    if (g.turned.includes(element)) return
    g.turned += element
  }
  act(g, b, move, p)
}

/** A power made: what it left flying has the second, for the next click, or nothing more. */
function advance(g: Game): void {
  g.fired += 1
  const left = shotBodies(g)
  const next = left.find(b => b.spec?.second)?.spec?.second
  if (!next) {
    g.abilityUsed = true

    return
  }
  // One spec for all that were of one, as they were.
  const now = new Map<ShotSpec, ShotSpec>()
  for (const b of left) {
    b.spent = false
    if (!b.spec) continue
    let spec = now.get(b.spec)
    if (!spec) {
      spec = { ...b.spec, ability: next.ability, power: next.power, second: null }
      now.set(b.spec, spec)
    }
    b.spec = spec
  }
  g.activeAbility = next.ability
  g.abilityUsed = next.ability === 'none'
}

/** Which power of what is in the air a click would fire now: its first, its second, or none. */
export function nextPower(g: Game): 0 | 1 | 2 {
  if (g.phase !== 'flying' || g.abilityUsed || !shotBodies(g).some(b => !b.spent)) return 0

  return g.fired > 0 ? 2 : 1
}

/** The shot's next power, at the player's click or space. */
export function trigger(g: Game): boolean {
  if (g.phase !== 'flying' || g.abilityUsed) return false
  if (!shotBodies(g).some(b => !b.spent)) return false
  goOff(g)
  // A flash round what the power left flying, where the flight on screen hands over.
  for (const b of shotBodies(g)) b.powerAt = g.frame
  cull(g)

  return true
}

/** Where it is flying, as a unit vector and its speed: rightward when it is still. */
export function headingOf(b: Body): { ux: number; uy: number; sp: number } {
  const sp = Math.hypot(b.vx, b.vy)

  return sp > 1e-3 ? { ux: b.vx / sp, uy: b.vy / sp, sp } : { ux: 1, uy: 0, sp: 0 }
}

/** Which way it goes across: 1 right, -1 left. */
export function side(b: Body): number {
  return b.vx < 0 ? -1 : 1
}

type Near = { b: Body; d: number; ux: number; uy: number; f: number }

/** What no blast breaks keeps it off what is behind it: rock, a shut door or whatever else of steel stands still, and the barriers that shelter. */
function shields(o: Body): boolean {
  if (o.dead) return false

  return isRock(o) || (o.kind === 'machine' && o.shape !== 'circle' && o.av === 0) || (o.anchored && rowOf(o)?.shelters === true)
}

/** How far into a thing's outline a line has to go before the thing is in its way. */
const GRAZE = 0.06

/** Whether the straight line between two points goes through a body. */
function between(o: Body, x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = x1 - x0
  const dy = y1 - y0
  const k = Math.min(1, Math.max(0, ((o.x - x0) * dx + (o.y - y0) * dy) / (dx * dx + dy * dy || 1)))
  const off = Math.hypot(x0 + dx * k - o.x, y0 + dy * k - o.y)
  if (o.shape === 'circle') return off < o.rad - GRAZE
  if (off > o.r) return false
  const c = Math.cos(o.a)
  const s = Math.sin(o.a)
  const ax = c * (x0 - o.x) + s * (y0 - o.y)
  const ay = -s * (x0 - o.x) + c * (y0 - o.y)
  const bx = c * (x1 - o.x) + s * (y1 - o.y)
  const by = -s * (x1 - o.x) + c * (y1 - o.y)
  // What of the line is left inside every face in turn.
  let from = 0
  let to = 1
  for (let i = 0; i < o.verts.length; i += 2) {
    const nx = o.norms[i]!
    const ny = o.norms[i + 1]!
    const p = nx * (ax - o.verts[i]!) + ny * (ay - o.verts[i + 1]!) + GRAZE
    const q = nx * (bx - o.verts[i]!) + ny * (by - o.verts[i + 1]!) + GRAZE
    if (p > 0 && q > 0) return false
    if (p > 0) from = Math.max(from, p / (p - q))
    else if (q > 0) to = Math.min(to, p / (p - q))
    if (from >= to) return false
  }

  return true
}

/** Whether `b` has cover from what spreads out from a point: neither its middle, its top nor its near side is in the open. */
export function covered(g: Game, x: number, y: number, b: Body): boolean {
  let walls: Body[] | null = null
  for (const o of g.bodies) if (o !== b && shields(o)) (walls ??= []).push(o)
  if (!walls) return false
  const tall = Math.min(b.hh, b.r) * 0.8
  const wide = Math.min(b.hw, b.r) * 0.8
  const spots: [number, number][] = [[b.x, b.y], [b.x, b.y + tall], [b.x + Math.max(-wide, Math.min(wide, x - b.x)), b.y]]

  return spots.every(([bx, by]) => walls.some(o => between(o, x, y, bx, by)))
}

/**
 * What can move, or be broken or stopped, within `R` of a point, `skip`
 * aside, and has no cover from it (`through`: cover or no): how far, which
 * way from the point, and how near (1 at it, 0 at the edge). What stands
 * fixed is as near as its nearest part.
 */
export function around(g: Game, x: number, y: number, R: number, skip?: Body, through = false): Near[] {
  const out: Near[] = []
  for (const b of g.bodies) {
    const fixed = b.anchored || b.kind === 'machine'
    if (b === skip || (b.invMass === 0 && !fixed) || b.dead) continue
    const dx = b.x - x
    const dy = b.y - y
    const d = fixed ? Math.hypot(Math.max(0, Math.abs(dx) - b.hw), Math.max(0, Math.abs(dy) - b.hh)) : Math.hypot(dx, dy)
    const reach = R + Math.min(b.r, 1) * 0.5
    if (d > reach || (!through && covered(g, x, y, b))) continue
    out.push({ b, d, ux: d > 1e-3 ? dx / d : 0, uy: d > 1e-3 ? dy / d : 1, f: 1 - d / reach })
  }

  return out
}

/** A shove of `impulse` over its weight, at most `cap` meters a second. */
export function shove(b: Body, ux: number, uy: number, impulse: number, cap: number): void {
  const dv = Math.min(cap, impulse * b.invMass)
  b.vx += ux * dv
  b.vy += uy * dv
}

/** It weighs `k` times what it did, its shape the same. */
export function weigh(b: Body, k: number): void {
  b.weighs *= k
  b.mass *= k
  b.invMass /= k
  b.invI /= k
}

/** Out of play: what it became goes on without it. */
export function useUp(g: Game, src: Body): void {
  src.dead = true
  g.active.delete(src.id)
}

/** The shot again at `scale`, at x, y, turned and in the state it was: what it splits, swells or shrinks into. */
export function remake(g: Game, src: Body, x: number, y: number, scale: number): Body | null {
  // (It may always stand in for what it is made from.)
  if (!src.spec || piecesOf(g) - (src.dead ? 0 : 1) >= MOST_PIECES) return null
  const b = spawnShot(g, src.spec, x, y, scale)
  b.a = src.a
  inherit(src, b)
  // What a move did to it, or set going on it, it did to all of it.
  if (src.weighs !== 1) weigh(b, src.weighs)
  b.gscale = src.gscale
  if (src.drag === 0) b.drag = 0
  b.bounce = src.bounce
  b.friction = src.friction
  b.noGravity = src.noGravity
  b.trail = src.trail
  b.seek = src.seek
  b.quarry = src.quarry
  b.ghost = src.ghost
  b.ghostBy = src.ghostBy
  b.drill = src.drill
  b.grind = src.grind
  b.glide = src.glide
  b.drive = src.drive
  b.driveA = src.driveA
  b.driveV = src.driveV
  b.returns = src.returns
  b.slam = src.slam
  b.aura = src.aura
  b.auraBy = src.auraBy
  b.armed = src.armed
  b.landed = src.landed
  b.stir = Math.min(src.stir, stirOf(b))
  b.face = src.face
  b.gate = src.gate
  b.gateAt = src.gateAt
  b.cutAt = src.cutAt
  b.gun = src.gun
  b.ammoLeft = src.ammoLeft
  b.ammoWait = src.ammoWait

  return b
}

/** Whether `b` set at x, y would overlap the ground, the rock or anything standing. */
export function crowded(g: Game, b: Body, x: number, y: number): boolean {
  if (y < b.r * 0.8) return true

  return g.bodies.some(o => o !== b && !o.dead && (o.kind !== 'ground' || isRock(o)) && touches(o, x, y, b.r * 0.85))
}

/** The color of what something gives off: fire's, frost's, a spark's, acid's, water's, or `fallback` for nothing. */
export function elementColor(m: Matter, fallback: number): number {
  if (m.heat >= 0.3) return 0xff9a3a
  if (m.heat <= -0.3) return 0xbfefff
  if (m.electric >= LIVE) return 0xfff27a
  if (m.acid >= 0.1) return 0x9be564
  if (m.wet >= 0.3) return 0x5fc8ff

  return fallback
}

/** How what it gives off moves as it leaves: heat rises as embers, cold and fumes hang as mist, the rest flies as sparks. */
export function elementParticle(m: Matter): ParticleKind {
  if (m.heat >= 0.3) return 'ember'

  return m.heat <= -0.3 || m.acid >= 0.1 ? 'smoke' : 'spark'
}

// On itself.

/** The force, in newtons, of what drives a shot: a light one is soon back at speed after what it ran into, a heavy one hardly feels it. */
const DRIVE = 34

/** Driven along `angle` at `v` for a while, gravity held off, whatever it runs into. */
function drive(src: Body, angle: number, v: number, seconds: number): void {
  src.driveA = angle
  src.driveV = v
  src.drive = seconds
  src.vx = Math.cos(angle) * v
  src.vy = Math.sin(angle) * v
  src.drag = 0
}

/** A step of being driven; at the end of it, what comes back turns round. */
function driven(g: Game, b: Body): void {
  b.drive = Math.max(0, b.drive - DT)
  if (b.stuck) b.drive = 0
  const ux = Math.cos(b.driveA)
  const uy = Math.sin(b.driveA)
  const short = b.driveV - (b.vx * ux + b.vy * uy)
  const push = Math.min(Math.max(0, short), Math.min(70, DRIVE * b.invMass) * DT)
  b.vx += ux * push
  b.vy += uy * push
  b.noGravity = Math.max(b.noGravity, DT * 1.5)
  if (b.drive === 0 && b.returns && !b.stuck) {
    cue(g, 'whirl', b.x, 0.7, b)
    whip(g, b)
  }
}

/** A burst of speed in a straight line, gravity held off a moment, and a push that keeps it at it through what it hits. */
function rocket(g: Game, src: Body, p: Settings): void {
  const { ux, uy, sp } = headingOf(src)
  drive(src, Math.atan2(uy, ux), sp + 4 + 16 * p.strength, 0.7)
  src.trail = 0.7
  shout(g, src, 'Afterburner!')
}

/**
 * What comes down in a slam shakes all round where it lands, as wide and as
 * hard as the blow it brings: a feather's is a pat, a piano's a crater.
 */
function slam(g: Game, b: Body): void {
  b.slam = false
  // (Ten kilogram-meters a second: half a kilo coming down at twenty.)
  const blow = (b.mass * Math.hypot(b.cameX, b.cameY)) / 10
  const R = Math.min(3.8, 2.4 * blow ** 0.25)
  const y = b.y - b.hh * 0.8
  shockwaveAt(g, b.x, y, R, Math.min(1, 0.42 * blow ** 0.4), b)
  puff(g, b.x, Math.max(0.15, y), Math.round(2 * R), 0x8a7a66, R * 0.7, 0.5, 2.2)
}

/** Stops dead in the air and slams straight down. */
function dive(g: Game, src: Body, p: Settings): void {
  const sp = Math.hypot(src.vx, src.vy)
  src.vx *= 0.12
  src.vy = -Math.max(8 + 24 * p.strength, sp)
  src.av *= 0.2
  src.gscale = Math.max(1, src.gscale)
  src.drag = 0
  src.trail = 0.6
  src.slam = true
  shout(g, src, 'Dive!')
}

/** How long a boomerang flies on out, at the most, and how long it is driven back. */
const OUT = 0.7
const BACK = 0.55

/**
 * Sweeps on out, fast and flat, past the last bug ahead of it, then whips
 * round and sweeps back through all it passed; with none ahead of it, it
 * comes back at once.
 */
function boomerang(g: Game, src: Body, p: Settings): void {
  const way = side(src)
  const v = Math.max(7 + 8 * p.strength, Math.abs(src.vx) * 1.25)
  const ahead = g.bodies.filter(b => b.kind === 'bug' && !b.dead).map(b => (b.x - src.x) * way)
  // (What it could not get to and back from is not worth going out for.)
  const last = Math.max(0, ...ahead.filter(d => d < v * OUT))
  drive(src, way > 0 ? 0 : Math.PI, v, last > 0 ? Math.min(OUT, (last + 1.2) / v) : 0)
  src.returns = true
  src.av = -way * 18
  if (last === 0) whip(g, src)
  shout(g, src, 'Boomerang!')
}

/** Round, and back the way it came, as fast and at the height it turned. */
function whip(g: Game, b: Body): void {
  b.returns = false
  const back = Math.cos(b.driveA) > 0 ? Math.PI : 0
  drive(b, back, b.driveV, BACK)
  b.vy = 0
  b.av = back ? 18 : -18
  ring(g, b.x, b.y, 1, 0xffffff, 0.25)
}

/** Springs up high off nothing, keeping its way across, over what stands in its path, and lands with a stamp. */
function leap(g: Game, src: Body, p: Settings): void {
  src.vy = Math.max(0, src.vy) + 6 + 10 * p.strength
  src.vx = side(src) * Math.max(Math.abs(src.vx), 5)
  src.drag = 0
  src.slam = true
  ring(g, src.x, src.y - src.hh, 0.9, 0xffffff, 0.3)
  puff(g, src.x, src.y - src.hh, 3, 0xe8edf5, src.hw + 0.2, 0.35, 1.5)
  shout(g, src, 'Boing!')
}

/** Locks on to the nearest bug it can see and chases it, flying straight at it, gravity forgotten, until it strikes something. */
function seek(g: Game, src: Body, p: Settings): void {
  src.seek = 1.5 + 2 * p.strength
  src.quarry = quarryOf(g, src)?.id ?? -1
  src.drag = 0
  src.trail = src.seek
  ring(g, src.x, src.y, src.r + 0.6, 0xff5e3a, 0.3)
  shout(g, src, 'Locked on!')
}

/** Whether nothing standing lies on the straight line from `from` to `to`, but those two. */
export function inSight(g: Game, from: Body, to: Body): boolean {
  return clearWay(g, from.x, from.y, to.x, to.y, o => o !== from && o !== to && (o.kind === 'block' || o.kind === 'bug' || isRock(o)))
}

/** Whether nothing that `stops` it lies on the straight line between two points. */
export function clearWay(g: Game, x0: number, y0: number, x1: number, y1: number, stops: (o: Body) => boolean): boolean {
  const wall = g.bodies.filter(o => !o.dead && stops(o))
  if (wall.length === 0) return true
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.3)
  for (let i = 1; i < steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps
    const y = y0 + ((y1 - y0) * i) / steps
    if (wall.some(o => touches(o, x, y, 0.1))) return false
  }

  return true
}

/** The bug a chase goes for: the nearest it can see, or the nearest if it sees none. */
function quarryOf(g: Game, b: Body): Body | null {
  const bugs = g.bodies.filter(o => o.kind === 'bug' && !o.dead).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))

  return bugs.find(o => inSight(g, b, o)) ?? bugs[0] ?? null
}

/** A step of a chase: turned toward its bug at chasing speed, unfallen. */
function chase(g: Game, b: Body): void {
  let bug = g.bodies.find(o => o.id === b.quarry && !o.dead) ?? null
  if (!bug) {
    bug = quarryOf(g, b)
    b.quarry = bug ? bug.id : -1
  }
  const h = headingOf(b)
  let ux = h.ux
  let uy = h.uy
  if (bug) {
    const d = Math.hypot(bug.x - b.x, bug.y - b.y) || 1
    ux = (bug.x - b.x) / d
    uy = (bug.y - b.y) / d
  }
  const speed = Math.min(24, Math.max(13, h.sp))
  const k = Math.min(1, 6 * DT)
  b.vx += (ux * speed - b.vx) * k
  b.vy += (uy * speed - b.vy) * k
  b.noGravity = Math.max(b.noGravity, DT * 1.5)
}

/** How far a blink carries with no bug in sight, in meters. */
const BLINK = 6

/**
 * Vanishes and appears again just over the nearest bug it can see (whatever
 * shelters one from a blast hides it), or where there is room nearest over
 * it, and drops on it; with none in sight it skips on along its flight, as
 * far as its way is clear, and flies on.
 */
function teleport(g: Game, src: Body, p: Settings): void {
  let bug: Body | null = null
  let near = Infinity
  for (const o of g.bodies) {
    if (o.kind !== 'bug' || o.dead) continue
    const d = Math.hypot(o.x - src.x, o.y - src.y)
    if (d >= near || covered(g, src.x, src.y, o)) continue
    near = d
    bug = o
  }
  let { x, y } = src
  if (bug) {
    x = bug.x
    y = bug.y + bug.r + src.r + 0.1
    for (let i = 0; i < 30 && crowded(g, src, x, y); i++) y += 0.35
  } else {
    const { ux, uy } = headingOf(src)
    const walls = g.bodies.filter(shields)
    for (let d = 0.4; d <= BLINK; d += 0.4) {
      const [ax, ay] = [src.x + ux * d, src.y + uy * d]
      if (walls.some(o => between(o, src.x, src.y, ax, ay))) break
      if (!crowded(g, src, ax, ay)) [x, y] = [ax, ay]
    }
  }
  const b = remake(g, src, x, y, src.scale)
  if (!b) return
  useUp(g, src)
  b.vx = bug ? 0 : src.vx
  b.vy = bug ? -(4 + 8 * p.strength) : src.vy
  b.av = src.av * (bug ? 0.2 : 1)
  for (const at of [src, b]) {
    ring(g, at.x, at.y, at.r + 0.8, 0xc9a7ff, 0.35)
    burst(g, at.x, at.y, 10, [0xc9a7ff, 0xffffff], 3)
  }
  shout(g, src, bug || !nearestBug(g, x, y) ? 'Blink!' : 'No bug in sight!')
}

/** Levels out and glides a long way, hardly sinking, before it comes down as before. */
function glide(g: Game, src: Body, p: Settings): void {
  src.glide = 1.6 + 2.4 * p.strength
  src.gscale = 0.08
  src.vx = side(src) * Math.max(Math.abs(src.vx), 7 + 6 * p.strength)
  src.vy = 0.5
  src.drag = 0
  src.av = 0
  shout(g, src, 'Glide!')
}

/** Turns springy: slammed down, it bounces off all it meets for the rest of its flight, hardly slowing. */
function springy(g: Game, src: Body, p: Settings): void {
  src.bounce = 0.82 + 0.13 * p.strength
  src.friction = 0.05
  for (const arb of g.arbiters.values()) if (arb.a === src || arb.b === src) arb.bounce = src.bounce
  const sp = Math.hypot(src.vx, src.vy)
  src.vx = side(src) * Math.max(Math.abs(src.vx), 6)
  src.vy = -Math.max(7, sp * 0.8)
  src.drag = 0
  ring(g, src.x, src.y, src.r + 0.5, 0x7dff9b, 0.3)
  shout(g, src, 'Boing!')
}

/** Many times heavier all at once, and charging on faster: a battering ram through what stands in its way. */
function ram(g: Game, src: Body, p: Settings): void {
  weigh(src, 3 + 6 * p.strength)
  const { ux, uy, sp } = headingOf(src)
  const v = sp + 3 + 6 * p.strength
  src.vx = ux * v
  src.vy = uy * v
  src.noGravity = 0.4
  src.drag = 0
  src.trail = 0.5
  ring(g, src.x, src.y, src.r + 0.6, 0xffd166, 0.3)
  shout(g, src, 'Charge!')
}

/** Immensely heavier, dropping like a stone: it crushes what it lands on, and all round that feels it. */
function heavy(g: Game, src: Body, p: Settings): void {
  weigh(src, 6 + 14 * p.strength)
  src.gscale = 2.5
  src.vx *= 0.7
  src.vy = Math.min(src.vy, -4)
  src.drag = 0
  src.slam = true
  puff(g, src.x, src.y, 3, 0x5c5c66, src.r, 0.4, 1)
  shout(g, src, 'Heavyweight!')
}

/** Ghostly for a moment: it passes through whatever stands, then turns solid in the first bug it meets, or wherever it is, bursting apart what it is inside. */
function phase(g: Game, src: Body, p: Settings): void {
  src.ghost = 0.5 + 0.8 * p.strength
  src.ghostBy = p
  src.drag = 0
  ring(g, src.x, src.y, src.r + 0.7, 0xbfe8ff, 0.35)
  shout(g, src, 'Phase!')
}

/** A ghostly shot turning solid: what it is inside is torn and thrown off it. */
function solidify(g: Game, b: Body): void {
  const s = (b.ghostBy ?? settingsOf(b, 'phase')).strength
  for (const o of g.bodies) {
    if (o === b || o.dead || o.invMass === 0 || !touches(o, b.x, b.y, b.r * 0.6)) continue
    const dx = o.x - b.x
    const dy = o.y - b.y
    const d = Math.hypot(dx, dy) || 1
    shove(o, dx / d, dy / d, 4 + 8 * s, 14)
    if (o.kind !== 'shot') o.hit += 2 + 8 * s
  }
  ring(g, b.x, b.y, b.r + 1, 0xbfe8ff, 0.35)
  burst(g, b.x, b.y, 12, [0xbfe8ff, 0xffffff], 4)
}

/** Spins and bores straight on through anything in its way, steel and all, for a moment. */
function drill(g: Game, src: Body, p: Settings): void {
  src.drill = 0.6 + 1.2 * p.strength
  const { ux, uy, sp } = headingOf(src)
  const v = Math.max(sp, 12)
  src.vx = ux * v
  src.vy = uy * v
  src.noGravity = src.drill
  src.drag = 0
  src.av = -side(src) * 40
  shout(g, src, 'Drill!')
}

/** Set spinning hard the way it goes, gripping, so it races along the ground once it lands. */
function roll(g: Game, src: Body, p: Settings): void {
  const dir = side(src)
  src.av = -dir * (15 + 25 * p.strength)
  src.vx += dir * 2
  src.vy = Math.min(src.vy, -2)
  src.friction = 1
  shout(g, src, 'Roll out!')
}

/** Spins furiously for a while, grinding away whatever it touches, the harder it is against that the faster. */
function spin(g: Game, src: Body, p: Settings): void {
  src.grind = 1.5 + 2.5 * p.strength
  src.av = -side(src) * 45
  shout(g, src, 'Buzzsaw!')
}

/** A step of a shot grinding what it touches: that worn down, and sparks thrown. */
function grinding(g: Game, arb: Arbiter): void {
  const s = arb.a.grind > 0 ? arb.a : arb.b.grind > 0 ? arb.b : null
  if (!s) return
  const o = s === arb.a ? arb.b : arb.a
  if (o.invMass === 0 || o.dead) return
  o.wear += 0.06 * felt(s.matter, o.matter)
  if (dice.roll() < 0.25) {
    const c = arb.cs[0]!
    burst(g, c.x, c.y, 1, SPARKS, 3)
  }
}

/** A step of what a move set going on a shot: a chase, a drive, a glide, a ghostly passage, boring, grinding. */
function keepMoving(g: Game, b: Body): void {
  if (b.drive > 0) driven(g, b)
  if (b.seek > 0) {
    b.seek = Math.max(0, b.seek - DT)
    chase(g, b)
  }
  if (b.glide > 0) {
    b.glide = Math.max(0, b.glide - DT)
    b.gscale = b.glide > 0 ? 0.08 : b.spec && isFloaty(b.spec) ? 0.3 : 1
    b.av *= 0.9
  }
  if (b.ghost > 0) {
    b.ghost = Math.max(0, b.ghost - DT)
    // The first live thing it finds itself in, it is solid in.
    if (g.bodies.some(o => o.kind === 'bug' && !o.dead && touches(o, b.x, b.y, b.r * 0.4))) b.ghost = 0
    if (b.ghost === 0) solidify(g, b)
  }
  if (b.drill > 0) b.drill = Math.max(0, b.drill - DT)
  if (b.grind > 0) {
    b.grind = Math.max(0, b.grind - DT)
    // Driven: it keeps spinning as it grinds.
    b.av = (b.av < 0 ? -1 : 1) * Math.max(Math.abs(b.av), 40)
  }
}

/** Swells to nearly twice the size, and four times the weight, in mid-air. */
function grow(g: Game, src: Body, p: Settings): void {
  const spec = src.spec
  if (!spec) return
  const k = Math.min(1.5 + 0.8 * p.strength, 3.6 / (Math.max(spec.width, spec.height) * src.scale))
  if (k <= 1.05) {
    setBanner(g, 'Already huge!', 25)

    return
  }
  const b = remake(g, src, src.x, src.y + (src.hh * (k - 1)) / 2, src.scale * k)
  if (!b) return
  useUp(g, src)
  b.vx = src.vx
  b.vy = src.vy
  b.av = src.av
  burst(g, src.x, src.y, 14, [parseColor(spec.color), 0xffffff], 3)
  ring(g, src.x, src.y, Math.max(b.hw, b.hh) + 0.8, 0xffffff, 0.35)
  shout(g, src, 'Supersize!')
}

/** Shrinks to a fraction of its size and keeps all its weight, flying on faster: a small, dense slug. */
function shrink(g: Game, src: Body, p: Settings): void {
  const spec = src.spec
  if (!spec) return
  const scale = Math.max(0.12 / Math.min(spec.width, spec.height), src.scale * (0.5 - 0.25 * p.strength))
  if (scale >= src.scale * 0.95) {
    setBanner(g, 'Already tiny!', 25)

    return
  }
  const b = remake(g, src, src.x, src.y, scale)
  if (!b) return
  useUp(g, src)
  weigh(b, src.mass / b.mass)
  const { ux, uy, sp } = headingOf(src)
  const v = sp * 1.4 + 2
  b.vx = ux * v
  b.vy = uy * v
  b.av = src.av
  b.drag = 0
  burst(g, src.x, src.y, 12, [src.color, 0xffffff], 3)
  ring(g, src.x, src.y, src.r + 0.4, 0xffffff, 0.3)
  shout(g, src, 'Shrink!')
}

/** Wrapped for a while in what it gives off: alight, freezing, crackling, dripping or fuming, it does that to all within reach. */
function aura(g: Game, src: Body, p: Settings): void {
  src.aura = 2 + 3 * p.strength
  src.auraBy = p
  ring(g, src.x, src.y, p.reach, elementColor(p.gives, src.color), 0.4)
  shout(g, src, 'Aura!')
}

/** A step of an aura: what is within reach is given off on, the nearer the more, and seen streaming off it. */
function radiate(g: Game, b: Body): void {
  b.aura = Math.max(0, b.aura - DT)
  const p = b.auraBy ?? settingsOf(b, 'aura')
  for (const o of around(g, b.x, b.y, p.reach, b)) wash(g, p.gives, o.b, DT * 1.5 * (0.3 + 0.7 * o.f))
  if (dice.roll() < 0.5) {
    const ang = dice.roll() * Math.PI * 2
    const r = Math.min(b.r, 1) + 0.2
    particle(g, elementParticle(p.gives), b.x + Math.cos(ang) * r, b.y + Math.sin(ang) * r, Math.cos(ang) * 1.5, Math.sin(ang) * 1.5 + 0.5, 0.45, elementColor(p.gives, b.color), 0.12)
  }
}

// Into many.

/** Breaks into `count` smaller copies of itself, fanning out. */
function split(g: Game, src: Body, p: Settings): void {
  const spec = src.spec
  if (!spec) return
  const n = p.count
  useUp(g, src)
  const scale = Math.max(src.scale * 0.62 * Math.sqrt(3 / Math.max(3, n)), 0.25 / Math.min(spec.width, spec.height))
  const sp = Math.hypot(src.vx, src.vy)
  const base = Math.atan2(src.vy, src.vx)
  for (let i = 0; i < n; i++) {
    const turn = (i - (n - 1) / 2) * 0.22
    const ang = base + turn
    const off = turn * 4
    const b = remake(g, src, src.x - Math.sin(ang) * off, src.y + Math.cos(ang) * off, scale)
    if (!b) continue
    b.vx = Math.cos(ang) * sp
    b.vy = Math.sin(ang) * sp
  }
  burst(g, src.x, src.y, 12, [parseColor(spec.color), 0xffffff], 4)
  ring(g, src.x, src.y, 1.4, 0xffffff, 0.3)
  shout(g, src, 'Split!')
}

/** How long each of a swarm goes for its bug, and how far off it looks for one. */
const BUZZ = 1.2
const SCENT = 9

/** Bursts into many small copies of itself that fan out and go for the bugs, each for one, by turns. */
function swarm(g: Game, src: Body, p: Settings): void {
  const spec = src.spec
  if (!spec) return
  const n = p.count
  useUp(g, src)
  // Together, not twice as much of it as there was.
  const scale = Math.max(src.scale * Math.sqrt(1.8 / n), 0.18 / Math.min(spec.width, spec.height))
  const sp = Math.max(12, 1.25 * Math.hypot(src.vx, src.vy))
  const base = Math.atan2(src.vy, src.vx)
  const dist = (b: Body) => Math.hypot(b.x - src.x, b.y - src.y)
  const near = g.bodies.filter(b => b.kind === 'bug' && !b.dead && dist(b) < SCENT).sort((a, b) => dist(a) - dist(b))
  const seen = near.filter(b => inSight(g, src, b))
  const prey = seen.length > 0 ? seen : near
  for (let i = 0; i < n; i++) {
    const ang = base + (i / Math.max(1, n - 1) - 0.5) * 1.3 + (dice.roll() - 0.5) * 0.15
    const b = remake(g, src, src.x + Math.cos(ang) * 0.35, src.y + Math.sin(ang) * 0.35, scale)
    if (!b) continue
    const speed = sp * (0.85 + dice.roll() * 0.3)
    b.vx = Math.cos(ang) * speed
    b.vy = Math.sin(ang) * speed
    b.av = (dice.roll() - 0.5) * 10
    if (prey.length > 0) b.seek = BUZZ
    b.quarry = prey[i % prey.length]?.id ?? -1
  }
  burst(g, src.x, src.y, 14, [parseColor(spec.color), 0xffffff], 5)
  shout(g, src, 'Swarm!')
}

/** Copies of itself, full size, appear beside it, by turns either side of its flight, and fly on with it. */
function clone(g: Game, src: Body, p: Settings): void {
  if (!src.spec) return
  const { ux, uy } = headingOf(src)
  for (let i = 0; i < p.count; i++) {
    const k = (Math.floor(i / 2) + 1) * (i % 2 ? -1 : 1) * src.r * 2.1
    const x = src.x - uy * k
    const y = src.y + ux * k
    if (crowded(g, src, x, y)) continue
    const b = remake(g, src, x, y, src.scale)
    if (!b) continue
    b.vx = src.vx
    b.vy = src.vy
    b.av = src.av
    burst(g, x, y, 8, [src.color, 0xffffff], 3)
  }
  ring(g, src.x, src.y, src.r + 0.8, 0xffffff, 0.3)
  shout(g, src, 'Clone!')
}

/** Copies of itself rain out of the sky on the nearest bug, one after another. */
function rain(g: Game, src: Body, p: Settings): void {
  if (!src.spec) return
  const bug = nearestBug(g, src.x, src.y)
  const x0 = bug ? bug.x : src.x + side(src) * 5
  const n = p.count
  for (let i = 0; i < n; i++) {
    const x = x0 + (i - (n - 1) / 2) * 1.1 + (dice.roll() - 0.5) * 0.3
    const b = remake(g, src, x, WORLD_H + 1.5 + i * 1.4, src.scale * 0.7)
    if (!b) continue
    b.vx = 0
    b.vy = -10 - 6 * p.strength
    b.av = (dice.roll() - 0.5) * 6
  }
  shout(g, src, 'Incoming!')
}

/** Bursts into shards of itself that fly on ahead: their broken edges as keen as it is hard. */
function shrapnel(g: Game, src: Body, p: Settings): void {
  const before = g.bodies.length
  src.dead = true
  // Broken on something, on the way it was going before that turned it, skimming off what it came down on.
  const [vx, vy] = didStrike(src) ? [src.cameX, Math.max(src.cameY, src.vy)] : [src.vx, src.vy]
  shatter(g, src)
  const base = Math.atan2(vy, vx)
  const sp = Math.max(8, Math.hypot(src.vx, src.vy), Math.hypot(src.cameX, src.cameY)) * (1 + 0.4 * p.strength)
  for (const b of g.bodies.slice(before)) {
    b.matter = { ...b.matter, sharp: Math.max(b.matter.sharp, b.matter.hard) }
    const ang = base + (dice.roll() - 0.5) * 0.7
    b.vx = Math.cos(ang) * sp
    b.vy = Math.sin(ang) * sp
  }
  shout(g, src, 'Shrapnel!')
}

// Around it.

/**
 * How far a thing going off reaches: wider the more violently it goes off,
 * far wider for the most violent, and wider the more of it there is (its
 * area in square meters). A firecracker reaches about a meter, a stick of
 * dynamite three, a big bomb five; the most violent thing there is, big,
 * clears a level.
 */
export function blastRadius(explodes: number, area: number): number {
  const size = Math.sqrt(Math.max(0.01, area))

  return 1.13 * Math.sqrt(size) * Math.exp(1.875 * Math.min(1, Math.max(0, explodes)))
}

/** Blows up, as wide as how violently it goes off and how much of it there is: what it held flies as far. */
function explode(g: Game, src: Body): void {
  useUp(g, src)
  smear(g, src)
  const R = blastRadius(Math.max(0.4, src.matter.explodes), src.area)
  spill(g, src, R)
  blastAt(g, src.x, src.y, R, src)
  shout(g, src, 'KABOOM!', 30)
}

/** Becomes a whirlpool that drags everything near into its eye. */
function vortex(g: Game, src: Body, p: Settings): void {
  useUp(g, src)
  smear(g, src)
  g.effects.push({ kind: 'vortex', x: src.x, y: Math.max(1, src.y), t: 0, life: 1.2 + 1.2 * p.strength, r: p.reach, color: src.color, power: p.strength, spin: 1 })
  shout(g, src, 'Vortex!', 30)
}

/** Collapses to a point, yanking everything near straight into it, then flings it all back out. */
function implode(g: Game, src: Body, p: Settings): void {
  useUp(g, src)
  smear(g, src)
  g.effects.push({ kind: 'vortex', x: src.x, y: Math.max(1, src.y), t: 0, life: 0.55, r: p.reach, color: src.color, power: p.strength, spin: 0, burst: p.strength })
  shout(g, src, 'Implode!', 30)
}

/** A gale out of it along its flight: what is ahead within reach is blown away, the lighter the farther, and hardly hurt. */
function gust(g: Game, src: Body, p: Settings): void {
  const { ux, uy } = headingOf(src)
  for (const o of around(g, src.x, src.y, p.reach, src)) {
    const along = o.ux * ux + o.uy * uy
    if (along < 0.1 && o.d > 0.6) continue
    const k = o.f * (0.6 + 0.4 * Math.max(0, along))
    const density = o.b.mass / Math.max(0.01, o.b.area)
    const dv = Math.min(16, ((6 + 10 * p.strength) * k) / Math.max(0.4, density))
    o.b.vx += ux * dv
    o.b.vy += uy * dv + 1.5 * k
    if (o.b.kind !== 'shot') o.b.hit += 0.5 * k
  }
  for (let i = 0; i < 14; i++) {
    const s = (dice.roll() - 0.5) * 1.2
    const v = 14 + dice.roll() * 8
    particle(g, 'spark', src.x - uy * s, src.y + ux * s, ux * v + (dice.roll() - 0.5) * 2, uy * v + (dice.roll() - 0.5) * 2, 0.4, 0xe6f2ff, 0.14)
  }
  ring(g, src.x, src.y, 1.2, 0xe6f2ff, 0.3)
  shout(g, src, 'Whoosh!')
}

/** A ring of force: everything within reach battered and thrown back, the nearer the harder, and nothing burnt. */
function shockwave(g: Game, src: Body, p: Settings): void {
  shockwaveAt(g, src.x, src.y, p.reach, p.strength, src)
  shout(g, src, 'Boom!')
}

function shockwaveAt(g: Game, x: number, y: number, R: number, s: number, skip?: Body): void {
  cue(g, 'wave', x, 0.55 + 0.4 * s, R / 2)
  const harm = 1 + 9 * s
  const push = 3 + 9 * s
  for (const o of around(g, x, y, R, skip)) {
    shove(o.b, o.ux, o.uy, push * o.f, 16)
    o.b.vy += o.f
    o.b.av += (dice.roll() - 0.5) * 4 * o.f
    if (o.b.kind !== 'shot') o.b.hit += harm * o.f
  }
  ring(g, x, y, R, 0xffffff, 0.4)
  ring(g, x, y, R * 0.6, 0xbcd8ff, 0.3)
  burst(g, x, y, 10, [0xffffff, 0xbcd8ff], 5)
}

/**
 * Gives off all at once what it gives off, over everything within reach: a
 * flash of heat lights what burns, a burst of cold freezes, a splash soaks,
 * a discharge jolts, acid eats.
 */
function nova(g: Game, src: Body, p: Settings): void {
  const m = p.gives
  for (const o of around(g, src.x, src.y, p.reach, src)) {
    wash(g, m, o.b, (0.4 + 1.2 * p.strength) * (0.5 + 0.5 * o.f))
    shove(o.b, o.ux, o.uy, (1 + 3 * p.strength) * o.f, 8)
    if (o.b.kind !== 'shot') o.b.hit += 0.6 * o.f
  }
  const c = elementColor(m, src.color)
  ring(g, src.x, src.y, p.reach, c, 0.45)
  ring(g, src.x, src.y, p.reach * 0.55, 0xffffff, 0.3)
  const kind = elementParticle(m)
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2
    particle(g, kind, src.x, src.y, Math.cos(ang) * p.reach * 2.2, Math.sin(ang) * p.reach * 2.2, 0.45, c, 0.16)
  }
  shout(g, src, 'Burst!')
}

/** The ground shakes under it and around, swaying what stands there until it topples. */
function quake(g: Game, src: Body, p: Settings): void {
  g.effects.push({ kind: 'quake', x: src.x, y: 0, t: 0, life: 0.9 + 0.9 * p.strength, r: p.reach, color: 0x8a7a66, power: p.strength })
  shout(g, src, 'Quake!', 30)
}

/** Everything within reach either side of it floats up into the air, and falls when it lets go. */
function lift(g: Game, src: Body, p: Settings): void {
  g.effects.push({ kind: 'lift', x: src.x, y: 0, t: 0, life: 0.9 + 0.9 * p.strength, r: p.reach, color: 0xb9f6ff, power: p.strength })
  shout(g, src, 'Lift-off!', 30)
}

/** Becomes a twister set down on the ground under it, sweeping on the way it flew. */
function tornado(g: Game, src: Body, p: Settings): void {
  useUp(g, src)
  smear(g, src)
  g.effects.push({ kind: 'tornado', x: src.x, y: 0, t: 0, life: 1 + p.strength, r: p.reach, color: 0xcfd8e6, power: p.strength, from: src.x, vx: side(src) * (1.5 + 2 * p.strength) })
  shout(g, src, 'Twister!', 30)
}

/** Water and nothing else, for a wave of nothing in particular. */
export const WATER = matterOf({ wet: 1, hard: 0 })

/** Becomes a wave of what it gives off, water if that is nothing, rolling along the ground the way it flew. */
function wave(g: Game, src: Body, p: Settings): void {
  useUp(g, src)
  smear(g, src)
  const m = p.gives
  const gives = Math.abs(m.heat) > 0.2 || m.wet > 0.2 || m.acid > 0.05 || m.electric >= LIVE ? m : WATER
  const dir = side(src)
  g.effects.push({
    kind: 'wave',
    x: src.x - dir,
    y: 0,
    t: 0,
    life: 0.9 + 0.9 * p.strength,
    r: p.reach,
    color: elementColor(gives, 0x5fc8ff),
    power: p.strength,
    from: src.x,
    vx: dir * (4 + 3 * p.strength),
    gives,
  })
  shout(g, src, 'Wave!', 30)
}

/** Yanks everything with iron in it within reach toward itself, the more iron the harder. */
function magnet(g: Game, src: Body, p: Settings): void {
  // (Its pull goes through anything.)
  for (const o of around(g, src.x, src.y, p.reach, src, true)) {
    const iron = o.b.matter.iron
    if (iron < 0.05) continue
    const dv = Math.min(15, (6 + 14 * p.strength) * iron * (0.4 + 0.6 * o.f))
    o.b.vx -= o.ux * dv
    o.b.vy -= o.uy * dv
  }
  ring(g, src.x, src.y, p.reach, 0x7fb2ff, 0.45)
  ring(g, src.x, src.y, p.reach * 0.5, 0x7fb2ff, 0.35)
  shout(g, src, 'Magnetize!')
}

/** The first thing a bolt straight down at `x` meets, `skip` aside: what stands highest there, or the land (no body). */
function struckAt(g: Game, x: number, skip: Body): { body: Body | null; y: number } {
  for (let y = WORLD_H + 2; y > 0; y -= 0.1) {
    const b = g.bodies.find(o => o !== skip && !o.dead && (o.kind !== 'ground' || isRock(o)) && touches(o, x, y, 0.05))
    if (b) return { body: b.kind === 'ground' ? null : b, y }
  }

  return { body: null, y: 0 }
}

/**
 * Bolts out of the sky on the nearest bugs within reach, each striking the
 * first thing over its bug: its full charge runs on through whatever that
 * touches that carries it, it lights what burns, and its crack breaks what
 * is near.
 */
function lightning(g: Game, src: Body, p: Settings): void {
  const dist = (b: Body) => Math.hypot(b.x - src.x, b.y - src.y)
  const marks = g.bodies
    .filter(b => b.kind === 'bug' && !b.dead && dist(b) <= p.reach)
    .sort((a, b) => dist(a) - dist(b))
    .slice(0, p.count)
    .map(b => b.x)
  if (marks.length === 0) marks.push(src.x)
  const links = linksOf(g)
  for (const x of marks) {
    const hit = struckAt(g, x, src)
    g.effects.push({ kind: 'bolt', x: x + (dice.roll() - 0.5) * 1.5, y: WORLD_H + 3, x2: x, y2: hit.y, t: 0, life: 0.35, r: 0, color: 0xfff6b0 })
    if (hit.body) {
      shockFrom(g, hit.body, 1, 0.3 + 0.5 * p.strength, false, links)
      expose(g, hit.body, { heat: 1, wet: 0, acid: 0 }, 0.3)
    }
    for (const o of around(g, x, hit.y, 1.2, src)) {
      shove(o.b, o.ux, o.uy, (2 + 4 * p.strength) * o.f, 10)
      if (o.b.kind !== 'shot') o.b.hit += (1.5 + 5 * p.strength) * o.f
    }
    burst(g, x, hit.y, 10, [0xfff6b0, 0xffffff, 0xbfe0ff], 5)
  }
  shout(g, src, 'Thunderstrike!', 30)
}

/** What is left of a bolt's charge after each leap. */
const LEAPT = 0.8

/** A bolt leaps from it to the nearest bug or conductor within reach, then on from that to the next, `count` times, weaker with every leap. */
function chain(g: Game, src: Body, p: Settings): void {
  const links = linksOf(g)
  const struck = new Set<Body>([src])
  let from = { x: src.x, y: src.y }
  for (let i = 0; i < p.count; i++) {
    let next: Body | null = null
    let best = p.reach
    for (const b of g.bodies) {
      if (b.dead || struck.has(b) || b.kind === 'ground' || b.kind === 'shot') continue
      if (b.kind !== 'bug' && conductance(b) < CARRIES) continue
      const d = Math.hypot(b.x - from.x, b.y - from.y)
      if (d < best && !covered(g, from.x, from.y, b)) {
        best = d
        next = b
      }
    }
    if (!next) break
    struck.add(next)
    g.effects.push({ kind: 'bolt', x: from.x, y: from.y, x2: next.x, y2: next.y, t: 0, life: 0.3, r: 0, color: 0xbfe0ff })
    shockFrom(g, next, Math.max(LIVE, LEAPT ** i), 0.3 + 0.5 * p.strength, false, links)
    burst(g, next.x, next.y, 5, [0xfff6b0, 0xbfe0ff], 3)
    from = { x: next.x, y: next.y }
  }
  if (struck.size === 1) ring(g, src.x, src.y, p.reach, 0xbfe0ff, 0.35)
  shout(g, src, 'Chain lightning!', 30)
}


// ---------------------------------------------------------------------------
// Matter: the world's chemistry. Every body and every round has the same nine
// numbers (`Matter`), and the same few laws work between any two that touch,
// whatever they are: heat sets alight what burns, thaws what is frozen and
// melts what melts once past its melting point; cold puts fire out and
// freezes, wet things fastest; water puts fire out and soaks in; electricity
// runs through what conducts, wet things too, jolting what it runs through,
// and what conducts carries heat as well; acid eats what it dissolves. What
// is alight is as hot as fire, what is lit and explodes goes off, and what
// breaks open spills what it held on what is near. Nothing here asks what a
// thing is called.

const FIRE = [0xffe066, 0xff9f1c, 0xff4d2e]
const ASH = [0x5c5c66, 0x8a8a94, 0xff9f1c]
/** Seconds of exposure a round's hit counts as. */
const HIT_DOSE = 0.3
/** How fast heat builds toward catching fire, per second at full heat and full fuel. */
export const KINDLING = 3
/** What carries electricity at least this well passes a shock on. */
const CARRIES = 0.25
/** A charge at least this strong is live, and the card says so: it shocks what it touches. A fainter one is static, and does nothing. */
export const LIVE = 0.3

/** What a thing gives off to what it touches. */
type Exposure = { heat: number; wet: number; acid: number }

/** Living things suffer every element worse, each kind as much as its row says. */
function frailty(b: Body): number {
  return b.kin?.frail ?? (b.kind === 'bug' ? 2.5 : 1)
}

/** How hot it is now: alight, the hotter the more it burns; frozen, as cold as ice; else its own heat, or what it has taken in. */
export function heatOf(b: Body): number {
  if (b.fire > 0) return 0.5 + 0.5 * Math.max(b.matter.burns, b.matter.heat)
  if (b.frost > 0) return Math.min(b.matter.heat, -0.5)

  // Heat taken in counts once it is above the thing's own: what is cold by nature stays cold.
  return b.warm > Math.max(0, b.matter.heat) ? b.warm : b.matter.heat
}

/** How well heat runs into and through it: what conducts electricity well carries heat too. */
function carriesHeat(b: Body): number {
  return Math.max(0, b.matter.conducts - 0.5) * 2
}

/** Taken-in heat past this glows, and holds the turn while it cools. */
const GLOWING = 0.35
/** How fast taken-in heat leaves a thing, a second. */
const COOLING = 0.15

/** A mill's sails: canvas on a light frame, that takes heat or cold at a touch. */
const CANVAS = 40

/** How many times as fast as a solid lump a thing takes, there is so little of it: dry brush, a web, a sail. */
function thin(b: Body): number {
  return b.kind === 'machine' ? (b.mat === 'wood' ? CANVAS : 1) : (rowOf(b)?.tinder ?? 1)
}

/** What it has left to burn: what has burnt is charred, and has less. */
export function fuel(b: Body): number {
  return b.matter.burns * Math.max(0, 1 - b.decay)
}

export function isWet(b: Body): boolean {
  return b.soak > 0 || b.matter.wet >= 0.3
}

/** How well electricity runs through it now: anything wet carries it too. */
export function conductance(b: Body): number {
  return Math.max(b.matter.conducts, isWet(b) ? 0.7 : 0)
}

/** The blow that breaks it while it is frozen. */
export function brittle(b: Body): number {
  const shatters = rowOf(b)?.shatters
  if (shatters !== undefined) return shatters

  return Number.isFinite(b.strength) ? b.strength * 0.35 : Math.max(0.4, 3.5 * b.mass)
}

/** A piece of `from` (split off, grown, a shard) made of the same and in the same state. */
export function inherit(from: Body, to: Body): void {
  to.matter = from.matter
  to.fire = from.fire
  to.soak = from.soak
  to.frost = from.frost
  to.corrode = from.corrode
  to.fuse = from.fuse
  to.decay = from.decay
  to.char = from.char
  to.warm = from.warm
  to.baked = from.baked
  to.turned = from.turned
  to.carries = from.carries
}

export function givesOff(b: Body): Exposure | null {
  const e = { heat: heatOf(b), wet: b.matter.wet, acid: b.matter.acid }

  return Math.abs(e.heat) > 0.2 || e.wet > 0.2 || e.acid > 0.05 ? e : null
}

/** How fast heat goes into a thing toward turning it, per second at full heat. */
const BAKING = 3

/** The element `state` has got the better of `b`: if there is something it makes of it, and has not yet, it turns into that as the step ends. */
function turnBy(b: Body, state: State): void {
  if (b.kind === 'shot' && b.spec?.turns?.[state] && !b.turned.includes(state[0]!)) b.turning = state
}

/** `b` exposed to heat or cold, water and acid for `dose` seconds. */
export function expose(g: Game, b: Body, e: Exposure, dose: number): void {
  if (b.dead || b.kind === 'ground') return
  const m = b.matter
  const frail = frailty(b)
  if (b.anchored) strain(b, e, dose)
  if (e.wet > 0.2) {
    if (dose * e.wet > 0.02 || b.soak > 0) turnBy(b, 'wet')
    // Heard as it goes under, not all the while it is.
    if (b.soak <= 0 && b.kind !== 'block' && dose * e.wet > 0.02) cue(g, 'splash', b.x, 0.4, b)
    if (b.fire > 0) {
      b.fire = Math.max(0, b.fire - e.wet * dose * 25)
      if (b.fire === 0) {
        puff(g, b.x, b.y + b.hh, 4, 0xe8edf5, b.hw * 2, 0.4)
        cue(g, 'fizz', b.x, 0.6, b)
      }
    }
    b.kindle = 0
    // Water on something hot hisses off as steam, cooling it.
    if (b.warm > 0.2) {
      b.warm = Math.max(0, b.warm - e.wet * dose * 6)
      if (dice.roll() < 0.3) puff(g, b.x, b.y + b.hh, 1, 0xe8edf5, b.hw * 2, 0.35)
    }
    // What is hot itself turns it to steam.
    if (Math.max(m.heat, b.warm) < 0.5) b.soak = Math.max(b.soak, 2 + 4 * e.wet)
  }
  if (e.heat > 0.2) {
    const h = e.heat
    b.chill = 0
    b.baked = Math.min(1, b.baked + BAKING * Math.max(0, h - Math.max(0, m.heat)) * dose)
    if (b.baked >= 1) turnBy(b, 'hot')
    if (b.frost > 0) b.frost = Math.max(0, b.frost - h * dose * 4)
    // What carries heat takes it in, the heavier the slower, to a little short
    // of what heats it, so heat runs along a chain of such things and fades as it goes.
    const take = carriesHeat(b)
    if (take > 0 && b.warm < h * 0.95) b.warm = Math.min(h * 0.95, b.warm + (h - b.warm) * Math.min(1, (3 * take * dose) / Math.max(1, b.mass)))
    // Past its melting point it melts: the less readily it melts, the hotter it has to be.
    const over = h - (1 - m.melts)
    if (m.melts > 0 && over > 0) b.decay += 0.6 * over * dose
    if (b.soak > 0) b.soak = Math.max(0, b.soak - h * dose * 3)
    else if (!isWet(b) && b.frost <= 0 && b.fire <= 0 && fuel(b) >= 0.1) {
      b.kindle += KINDLING * h * fuel(b) * dose * thin(b)
      if (b.kindle >= 1) ignite(g, b)
    }
    // Scalded, by as much as it is hotter than the thing itself: what is hot by nature fire hardly hurts.
    if (b.kind === 'bug') b.decay += 0.25 * Math.max(0, h - Math.max(0, m.heat)) * frail * dose
  } else if (e.heat < -0.2) {
    const c = -e.heat
    b.kindle = 0
    b.warm = Math.max(0, b.warm - c * dose * 4)
    if (b.fire > 0) b.fire = Math.max(0, b.fire - c * dose * 6)
    // Cold freezes only what is warmer than it.
    if (m.heat < 0.3 && b.frost <= 0 && heatOf(b) > e.heat + 0.2) {
      b.chill += c * c * dose * (isWet(b) ? 6 : 1.5) * (b.kind === 'machine' ? thin(b) : 1)
      if (b.chill >= 1) {
        freeze(b, c)
        cue(g, 'freeze', b.x, 0.6, b)
      }
    }
  }
  if (e.acid > 0.05) b.decay += 0.35 * e.acid * m.dissolves * frail * dose
  // Quenched: water or cold on what is hot by its nature takes its heat, and what lives on that heat is hurt by it.
  const cooling = Math.max(e.wet > 0.2 ? e.wet : 0, e.heat < -0.2 ? -e.heat : 0)
  if (cooling > 0 && m.heat > 0.3) {
    if (b.kind === 'bug') b.decay += 1.25 * cooling * m.heat * frail * dose
    if (dice.roll() < 0.3) puff(g, b.x, b.y + b.hh, 1, 0xe8edf5, b.hw * 2, 0.35)
  }
}

/** Catches fire: it burns as long as it has fuel, and what explodes is lit. */
export function ignite(g: Game, b: Body): void {
  b.kindle = 0
  if (b.fire > 0 || b.dead) return
  b.fire = 1 + 3.5 * fuel(b)
  turnBy(b, 'hot')
  if (b.matter.explodes >= 0.05 && b.fuse < 0) b.fuse = 0.15 + (1 - b.matter.explodes) * 1.1
  burst(g, b.x, b.y, 6, FIRE, 2.5)
  cue(g, 'fwoosh', b.x, b.kind === 'shot' ? 0.7 : 0.45, b)
  if (b.kind === 'shot' && b.spec && !b.shard) setBanner(g, `${b.spec.name} caught fire!`, 30)
}

/** A machine takes so many times as long as anything else to thaw: its frost outlasts the shot that brought it, and holds it still for the next. */
const HOLDS_FROST = 3

export function freeze(b: Body, cold: number): void {
  b.chill = 0
  b.kindle = 0
  b.fire = 0
  b.frost = (3 + 4 * cold) * (b.kind === 'machine' ? HOLDS_FROST : 1)
  turnBy(b, 'cold')
}

/** An explosion's heat on what it reaches, `f` from 1 at its heart to 0 at its edge. */
function scorch(g: Game, b: Body, f: number): void {
  if (f > 0.2) expose(g, b, { heat: Math.min(1, 1.6 * f), wet: 0, acid: 0 }, 2 * HIT_DOSE)
}

/**
 * Broken open: what it held, hot, cold, wet, live or corrosive, splashes what
 * is within `reach` of it. What holds something (a tank, a puff) splashes it
 * farther and harder than what only spills its own matter.
 */
function spill(g: Game, b: Body, reach = 0.6): void {
  const h = b.held
  const e = h ? (Math.abs(h.heat) > 0.2 || h.wet > 0.2 || h.acid > 0.05 ? { heat: h.heat, wet: h.wet, acid: h.acid } : null) : givesOff(b)
  const live = h ? h.electric : b.matter.electric
  if (!e && live < LIVE) return
  if (h) {
    reach = Math.max(reach, 1)
    ring(g, b.x, b.y, b.r + reach, elementColor(h, 0xe4f7ff), 0.4)
  }
  const links = live >= LIVE ? linksOf(g) : null
  for (const o of g.bodies) {
    if (o === b || o.dead || o.kind === 'ground') continue
    if (Math.hypot(o.x - b.x, o.y - b.y) > b.r + o.r + reach || covered(g, b.x, b.y, o)) continue
    if (e) {
      expose(g, o, e, h ? 0.6 : 0.4)
      if (e.acid >= 0.1) o.corrode = Math.max(o.corrode, 1 + 2 * e.acid)
    }
    if (links) shockFrom(g, o, live, h ? 0.5 : 0.3, false, links)
  }
}

/** A round's matter on what it struck, or passes through, for `dose` seconds. */
export function wash(g: Game, m: Matter | undefined, b: Body, dose: number): void {
  // A round forged before there was matter is made of nothing; the land takes nothing.
  if (!m || b.dead || b.kind === 'ground') return
  if (Math.abs(m.heat) > 0.2 || m.wet > 0.2 || m.acid > 0.05) expose(g, b, m, dose)
  // Acid clings, and goes on eating.
  if (m.acid >= 0.1) b.corrode = Math.max(b.corrode, (1 + 2 * m.acid) * Math.min(1, dose / HIT_DOSE))
  if (m.electric >= LIVE) shockFrom(g, b, m.electric, dose, false, linksOf(g))
}

/** What touches what now. */
export function linksOf(g: Game): Map<Body, Body[]> {
  const links = new Map<Body, Body[]>()
  const add = (a: Body, b: Body) => {
    const list = links.get(a)
    if (list) list.push(b)
    else links.set(a, [b])
  }
  for (const arb of g.arbiters.values()) {
    if (arb.a.dead || arb.b.dead || arb.a.kind === 'ground' || arb.b.kind === 'ground') continue
    add(arb.a, arb.b)
    add(arb.b, arb.a)
  }
  for (const [v, o] of g.steeped) {
    if (v.dead || o.dead) continue
    add(v, o)
    add(o, v)
  }

  return links
}

/**
 * Electricity into `b`, at `power`, for `dose` seconds, and on through all
 * that carries it and touches. A `source` passes it on whatever it is made
 * of, and takes none itself; what is struck takes it, and passes it on only
 * if it carries it.
 */
export function shockFrom(g: Game, b: Body, power: number, dose: number, source: boolean, links: Map<Body, Body[]>): void {
  const reached = [b]
  const seen = new Set([b])
  for (let i = 0; i < reached.length; i++) {
    const x = reached[i]!
    if (!(i === 0 && source) && conductance(x) < CARRIES) continue
    for (const y of links.get(x) ?? []) {
      if (seen.has(y) || y.dead || conductance(y) < CARRIES) continue
      seen.add(y)
      reached.push(y)
    }
  }
  if (source && reached.length > 1) b.zap = Math.max(b.zap, 0.2)
  for (let i = source ? 1 : 0; i < reached.length; i++) jolt(g, reached[i]!, power, dose)
}

/** A shock through `b`: it kills what lives, sparks set alight what burns, and lights what explodes. */
export function jolt(g: Game, b: Body, power: number, dose: number): void {
  if (b.zap <= 0 && power * dose > 0.02) cue(g, 'zap', b.x, 0.3 + 0.4 * power, b)
  b.zap = Math.max(b.zap, 0.2)
  b.jolted = Math.max(b.jolted, power)
  turnBy(b, 'shock')
  if (b.anchored) shorted(b, power, dose)
  // It hurts what lives by how well it runs through it: a steel shell or a wet hide most, a dry one least.
  if (b.kind === 'bug') b.decay += 1.2 * power * frailty(b) * dose * Math.min(2, Math.max(0.4, conductance(b) / 0.5))
  if (b.matter.explodes >= 0.05 && !isWet(b)) b.fuse = b.fuse < 0 ? 0.05 : Math.min(b.fuse, 0.05)
  else if (!isWet(b) && b.fire <= 0 && fuel(b) >= 0.1) {
    b.kindle += 0.5 * KINDLING * power * fuel(b) * dose
    if (b.kindle >= 1) ignite(g, b)
  }
}

/** A lit thing that explodes going off: the harder it explodes, and the more of it there is, the wider. */
function detonate(g: Game, b: Body): void {
  const R = blastRadius(b.matter.explodes, b.area)
  b.fuse = -1
  g.active.delete(b.id)
  destroy(g, b)
  blastAt(g, b.x, b.y, R)
  if (b.kind === 'shot' && b.spec) setBanner(g, `${b.spec.name} went off!`, 35)
}

/** A step of the chemistry: what touches trades heat, water and acid; shocks run; fire, fuses, frost and acid go on. */
function stepMatter(g: Game): void {
  const before = eatenAway(g)
  for (const arb of g.arbiters.values()) {
    const { a, b } = arb
    if (a.dead || b.dead || a.kind === 'ground' || b.kind === 'ground') continue
    const fromA = givesOff(a)
    const fromB = givesOff(b)
    if (fromB) expose(g, a, fromB, DT)
    if (fromA) expose(g, b, fromA, DT)
  }
  let links: Map<Body, Body[]> | null = null
  for (const b of g.bodies) {
    if (b.dead || b.matter.electric < LIVE) continue
    links ??= linksOf(g)
    shockFrom(g, b, b.matter.electric, DT, true, links)
  }
  for (const b of g.bodies) {
    if (b.dead || b.kind === 'ground') continue
    const m = b.matter
    if (b.aura > 0) radiate(g, b)
    if (b.fire > 0) {
      b.fire = Math.max(0, b.fire - DT)
      // (Dry brush goes up in a flash.)
      const burnt = 0.45 * Math.max(0.1, m.burns) * frailty(b) * (thin(b) > 1 ? 3 : 1) * DT
      b.decay += burnt
      b.char = Math.min(1, b.char + burnt)
      // Charred, it breaks at less of a knock.
      if (Number.isFinite(b.strength)) b.wear += burnt * b.strength
      const top = b.y + Math.min(b.hh, b.r) * 0.6
      if (dice.roll() < 0.18) {
        particle(g, 'ember', b.x + (dice.roll() - 0.5) * b.hw * 1.6, top, (dice.roll() - 0.5) * 1.2, 1.5 + dice.roll() * 1.5, 0.5 + dice.roll() * 0.5, FIRE[Math.floor(dice.roll() * 3)]!, 0.06)
      }
      if (dice.roll() < 0.05) puff(g, b.x, top + 0.3, 1, 0x2e2e38, b.hw, 0.45 + Math.min(b.r, 1) * 0.3, 0.6)
    }
    if (b.fuse >= 0) {
      b.fuse -= DT
      if (b.fuse < 0) {
        detonate(g, b)
        continue
      }
    }
    if (b.corrode > 0) {
      b.corrode = Math.max(0, b.corrode - DT)
      b.decay += 0.3 * m.dissolves * frailty(b) * DT
    }
    if (b.soak > 0) b.soak = Math.max(0, b.soak - DT)
    if (b.frost > 0) b.frost = Math.max(0, b.frost - DT)
    if (b.zap > 0) b.zap = Math.max(0, b.zap - DT)
    if (b.slip > 0) b.slip = Math.max(0, b.slip - DT)
    if (b.warm > 0) b.warm = Math.max(0, b.warm - COOLING * DT)
    b.kindle = Math.max(0, b.kindle - 0.5 * DT)
    b.chill = Math.max(0, b.chill - 0.5 * DT)
  }
  if (eatenAway(g) - before > 0.05 * DT) g.eaten = g.time
}

/** How much of all there is has been eaten away; not of what can take no more this turn, which there is no waiting for. */
function eatenAway(g: Game): number {
  return g.bodies.reduce((sum, b) => sum + (b.guard ? 0 : b.decay), 0)
}

/** Burnt this much, a thing looks blackened. */
const CHARRED = 0.12

/** What goes about on its feet, or its wings, looking where it goes. */
const WALKS = new Set(['prowl', 'hop', 'burrow', 'climb', 'flap'])

/**
 * What is at work on a body, a letter each, for drawing: blackened by fire
 * (c), glowing hot (h), alight (f), lit to go off (x), soaked (w), frozen (i),
 * shocked (z), being eaten (a), passing ghostly through things (g); and of
 * what goes about by itself, that it is underground (u), or bound left (m).
 */
export function elementCode(b: Body): string {
  let s = ''
  if (b.under === 1) s += 'u'
  if (b.face < 0 && b.stir > 0 && b.landed >= 0 && WALKS.has(b.spec?.after ?? 'rest')) s += 'm'
  if (b.ghost > 0) s += 'g'
  if (b.char >= CHARRED) s += 'c'
  if (b.warm >= GLOWING && b.fire <= 0) s += 'h'
  if (b.fire > 0) s += 'f'
  if (b.fuse >= 0) s += 'x'
  if (b.soak > 0) s += 'w'
  if (b.frost > 0) s += 'i'
  if (b.zap > 0) s += 'z'
  if (b.corrode > 0) s += 'a'

  return s
}

// ---------------------------------------------------------------------------
// Shooting: a power that fires the rounds the Forge made for the object, the
// shot turned to aim. How a round flies and what it does where it hits are
// the Forge's numbers, read here as they are: nothing is decided by name.

/** Which way each facing points in the drawing, y up. */
const FACE: Record<Facing, number> = { right: 0, up: Math.PI / 2, left: Math.PI, down: -Math.PI / 2, around: 0 }

/** Steps the shot takes to turn and aim before its first round: a sixth of a second, seen. */
const WIND_UP = 12
/** How much of the turn left it makes each step. */
const TURN = 0.25
/** Rounds in one ring, fired all around at once. */
const RING = 16
/** Times a round bounces before it is spent. */
const MAX_BOUNCES = 4

/** An angle brought within ±π. */
export function wrap(a: number): number {
  return a - Math.PI * 2 * Math.round(a / (Math.PI * 2))
}

/** The low arc that sends a round at `speed` across dx, dy under its gravity; 45° when it cannot reach. */
function lob(dx: number, dy: number, speed: number, grav: number): number {
  const pull = -GRAVITY * grav
  if (pull < 2 || Math.abs(dx) < 1e-3) return Math.atan2(dy, dx)
  const v2 = speed * speed
  const disc = v2 * v2 - pull * (pull * dx * dx + 2 * dy * v2)
  if (disc < 0) return Math.atan2(1, Math.sign(dx))

  return Math.atan2(v2 - Math.sqrt(disc), pull * dx)
}

export function nearestBug(g: Game, x: number, y: number): Body | null {
  let best: Body | null = null
  let near = Infinity
  for (const b of g.bodies) {
    if (b.kind !== 'bug' || b.dead) continue
    const d = Math.hypot(b.x - x, b.y - y)
    if (d < near) {
      near = d
      best = b
    }
  }

  return best
}

/**
 * The way a round at `speed` must leave a shot moving at vx, vy for it to
 * fly along `d`: turned into the shot's drift across that line. Its speed
 * along it comes back too.
 */
function lead(d: number, speed: number, vx: number, vy: number): { ang: number; speed: number } {
  const dx = Math.cos(d)
  const dy = Math.sin(d)
  const along = vx * dx + vy * dy
  const px = vx - along * dx
  const py = vy - along * dy
  const across = Math.hypot(px, py)
  if (across >= speed * 0.95) return { ang: d, speed }
  const k = Math.sqrt(speed * speed - across * across)

  return { ang: Math.atan2(k * dy - py, k * dx - px), speed: along + k }
}

/**
 * Which way the power fires from the shot, as an angle. Rounds leave with
 * the shot's own speed added, so a whale's spout rises over it as it flies;
 * at a target, the aim allows for that, and for the drop of the arc.
 */
function aimAngle(g: Game, b: Body, r: Round, aim: Aim): number {
  const ahead = Math.hypot(b.vx, b.vy) > 1 ? Math.atan2(b.vy, b.vx) : 0
  if (aim === 'up') return Math.PI / 2
  if (aim === 'down') return -Math.PI / 2
  if (aim === 'back') return ahead + Math.PI
  if (aim === 'target') {
    const bug = nearestBug(g, b.x, b.y)
    if (bug) {
      const dx = bug.x - b.x
      const dy = bug.y - b.y
      // Twice: the arc for the speed it leaves at, then for the speed it truly flies at.
      const first = lead(lob(dx, dy, r.speed, r.gravity), r.speed, b.vx, b.vy)

      return lead(lob(dx, dy, Math.max(1, first.speed), r.gravity), r.speed, b.vx, b.vy).ang
    }
  }

  return ahead
}

/** Where the rounds come out: the point the Forge marked on the drawing, as the shot is turned now. */
export function muzzle(b: Body): { x: number; y: number } {
  const from = (b.gun ?? b.spec?.power)?.from ?? [0, 0]
  const lx = b.artX + from[0] * b.scale
  const ly = b.artY + from[1] * b.scale
  const c = Math.cos(b.a)
  const s = Math.sin(b.a)

  return { x: b.x + c * lx - s * ly, y: b.y + s * lx + c * ly }
}

/** How far a round reaches: half its longest side, a puff's more as it swells. */
export function roundRadius(r: Round, age: number): number {
  const base = Math.min(0.8, Math.max(0.04, Math.max(r.width, r.height) / 2))

  return r.fade ? base * (1 + 1.2 * Math.min(1, age / r.life)) : base
}

/**
 * What a round's punch does to what it strikes: the blow (past a body's
 * strength it breaks), the damage that stays, and the shove. Punch 1 knocks
 * out a bug or cracks glass, 2 splits a wooden plank in two, 3 smashes one.
 */
function blowOf(r: Round): { hit: number; wear: number; push: number } {
  return { hit: 1.1 * r.punch, wear: 0.5 * r.punch, push: 0.35 * Math.pow(r.punch, 1.3) }
}

/** Starts the shot firing: it turns to aim, then lets its rounds go, or rings of them all around. In pieces, each fires its share. */
function shoot(g: Game, src: Body): void {
  const p = src.spec?.power
  if (!p?.round) return
  const around = p.facing === 'around'
  const share = Math.max(1, Math.ceil(p.round.count / Math.max(1, shotBodies(g).length)))
  src.gun = p
  src.ammoLeft = around ? Math.ceil(share / RING) : share
  src.ammoWait = around ? 1 : WIND_UP
  shout(g, src, 'Fire!', 30)
}

/** A step of a shot that is firing: turned further toward its aim, and rounds out when they are due. */
function emit(g: Game, b: Body): void {
  const p = b.gun
  const r = p?.round
  if (!p || !r) {
    b.ammoLeft = 0

    return
  }
  const around = p.facing === 'around'
  if (!around) {
    b.a += wrap(aimAngle(g, b, r, p.aim) - FACE[p.facing] - b.a) * TURN
    b.av = 0
  }
  if (--b.ammoWait > 0) return
  const color = visible(parseColor(r.color, b.color))
  const gap = Math.max(1, Math.round(r.every / DT))
  if (around) {
    const rings = Math.ceil(r.count / RING)
    const n = Math.ceil(r.count / rings)
    b.ammoLeft--
    b.ammoWait = Math.max(4, gap)
    const turn = dice.roll() * Math.PI * 2
    for (let i = 0; i < n; i++) {
      const ang = turn + (i * Math.PI * 2) / n
      const out = b.r * 0.8
      addPellet(g, b, r, b.x + Math.cos(ang) * out, b.y + Math.sin(ang) * out, ang, color)
    }

    return
  }
  // The kick back: a few meters a second at most, over all it fires.
  const kick = Math.min((blowOf(r).push * 0.8) / b.mass, 6 / r.count)
  // Fired together, all of them go now.
  const now = r.every <= 0 ? b.ammoLeft : 1
  for (let i = 0; i < now; i++) {
    b.ammoLeft--
    const m = muzzle(b)
    const ang = b.a + FACE[p.facing] + (dice.roll() * 2 - 1) * ((r.spread * Math.PI) / 180)
    addPellet(g, b, r, m.x, m.y, ang, color)
    b.vx -= Math.cos(ang) * kick
    b.vy -= Math.sin(ang) * kick
  }
  b.ammoWait = gap
}

/** A round out of `from` along `ang`, carried on at the shot's own speed. */
function addPellet(g: Game, from: Body, round: Round, x: number, y: number, ang: number, color: number): void {
  const sp = round.speed * (0.92 + dice.roll() * 0.16)
  cue(g, elementSound(round.matter ?? INERT, round.fade ? 'whoosh' : 'shot'), x, 0.35 + 0.15 * round.punch, Math.max(round.width, round.height) * (1 + round.punch))
  g.pellets.push({ round, x, y, vx: from.vx + Math.cos(ang) * sp, vy: from.vy + Math.sin(ang) * sp, age: 0, color, done: false, bounces: 0 })
}

/** A puff of bits where a round ended; none for a puff of its own. */
function splash(g: Game, p: Pellet): void {
  if (p.round.fade) return
  burst(g, p.x, p.y, Math.min(4, 2 + Math.round(p.round.punch)), [p.color, 0xffffff], 2.5)
}

/**
 * An explosion of radius R: everything near shoved out and hurt, the nearer
 * the more, and far harder the wider it is. A small one breaks glass and
 * wood beside it, a middling one stone, a big one steel; the biggest break
 * all they reach but their edge.
 */
function blastAt(g: Game, x: number, y: number, R: number, skip?: Body): void {
  const harm = blastHarm(R)
  const push = 2 + 3 * R
  for (const o of around(g, x, y, R, skip)) {
    const b = o.b
    shove(b, o.ux, o.uy, push * o.f, 18 + R)
    b.vy += 1.5 * o.f
    b.av += (dice.roll() - 0.5) * 5 * o.f
    if (b.kind !== 'shot') b.hit += harm * o.f
    scorch(g, b, o.f)
  }
  fireball(g, x, y, R)
  noise(g, x, y, Math.min(0.6, R / 6), false)
}

/** The blow at the heart of a blast of radius R. */
export function blastHarm(R: number): number {
  return 1 + 2 * Math.pow(R, 1.6)
}

/** A round at its end: it goes off if it explodes, else leaves a puff. */
function spend(g: Game, p: Pellet): void {
  if (p.round.blast > 0) blastAt(g, p.x, p.y, p.round.blast)
  else splash(g, p)
  p.done = true
}

/** The outward normal of the face of `b` nearest a point. */
function faceNormal(b: Body, x: number, y: number): { nx: number; ny: number } {
  const dx = x - b.x
  const dy = y - b.y
  if (b.shape === 'circle') {
    const l = Math.hypot(dx, dy) || 1

    return { nx: dx / l, ny: dy / l }
  }
  const c = Math.cos(b.a)
  const s = Math.sin(b.a)
  const lx = c * dx + s * dy
  const ly = -s * dx + c * dy
  let best = -Infinity
  let at = 0
  for (let i = 0; i < b.verts.length; i += 2) {
    const d = b.norms[i]! * (lx - b.verts[i]!) + b.norms[i + 1]! * (ly - b.verts[i + 1]!)
    if (d > best) {
      best = d
      at = i
    }
  }
  const nx = b.norms[at]!
  const ny = b.norms[at + 1]!

  return { nx: c * nx - s * ny, ny: s * nx + c * ny }
}

/** A round meets a body: it shoves and hurts it, then goes off, bounces away, or is spent. */
function strike(g: Game, p: Pellet, b: Body): void {
  const r = p.round
  const sp = Math.hypot(p.vx, p.vy) || 1
  const blow = blowOf(r)
  const jx = (p.vx / sp) * blow.push
  const jy = (p.vy / sp) * blow.push
  b.vx += jx * b.invMass
  b.vy += jy * b.invMass
  b.av += b.invI * ((p.x - b.x) * jy - (p.y - b.y) * jx)
  // Felt as hard as the round is against it: a bullet cracks stone, a water jet only shoves it.
  const k = r.matter ? felt(r.matter, b.matter) : 1
  b.hit += blow.hit * k
  b.wear += blow.wear * k
  // Something hard striking steel throws sparks.
  if (r.punch >= 0.8 && (r.matter?.hard ?? 0.5) >= 0.7 && b.matter.iron >= 0.5) burst(g, p.x, p.y, 3, SPARKS, 3)
  cue(g, 'hit', p.x, 0.12 + 0.2 * r.punch * (r.matter?.hard ?? 0.5), b)
  wash(g, r.matter, b, HIT_DOSE)
  if (r.blast <= 0 && r.bounce > 0 && p.bounces < MAX_BOUNCES && sp * r.bounce > 2) {
    const { nx, ny } = faceNormal(b, p.x, p.y)
    const vn = p.vx * nx + p.vy * ny
    if (vn < 0) {
      p.vx -= (1 + r.bounce) * vn * nx
      p.vy -= (1 + r.bounce) * vn * ny
    }
    p.bounces++
    const rad = roundRadius(r, p.age)
    for (let i = 0; i < 8 && touches(b, p.x, p.y, rad); i++) {
      p.x += nx * rad * 0.5
      p.y += ny * rad * 0.5
    }

    return
  }
  spend(g, p)
}

/**
 * One step of every round in the air. A round that passes through everything
 * harms what it covers as it goes, a living thing most.
 */
function stepPellets(g: Game): void {
  if (g.pellets.length === 0) return
  // What is standing in the level: blocks, bugs, rock, and shots of turns gone by (this turn's own fly clear).
  const targets = g.bodies.filter(b => (b.kind !== 'ground' || isRock(b)) && !b.dead && !(b.kind === 'shot' && g.active.has(b.id)))
  for (const p of g.pellets) {
    if (p.done) continue
    const r = p.round
    p.age += DT
    p.vy += GRAVITY * r.gravity * DT
    if (r.fade) {
      p.vx *= 0.975
      p.vy *= 0.975
    }
    const rad = roundRadius(r, p.age)
    const x0 = p.x
    const y0 = p.y
    if (r.pierce === 'all') {
      p.x += p.vx * DT
      p.y += p.vy * DT
      const rate = 0.02 * (0.5 + r.punch)
      for (const b of targets) {
        if (b.dead || !touches(b, p.x, p.y, rad)) continue
        b.wear += rate * (b.kind === 'bug' ? 1 : 0.15)
        wash(g, r.matter, b, DT * 2)
      }
    } else {
      // In short hops, so a fast round cannot skip over a thin plank.
      const hops = Math.max(1, Math.ceil((Math.hypot(p.vx, p.vy) * DT) / 0.15))
      for (let h = 0; h < hops && !p.done; h++) {
        p.x += (p.vx * DT) / hops
        p.y += (p.vy * DT) / hops
        for (const b of targets) {
          if (b.dead || !touches(b, p.x, p.y, rad)) continue
          if (b.anchored && holdRound(g, b, r)) continue
          if (r.pierce === 'glass' && b.mat === 'glass') {
            destroy(g, b)
            p.vx *= 0.9
            p.vy *= 0.9
            continue
          }
          strike(g, p, b)
          break
        }
      }
      if (!p.done && p.y < rad * 0.5) {
        if (r.blast <= 0 && r.bounce > 0 && p.bounces < MAX_BOUNCES && -p.vy * r.bounce > 1.5) {
          p.y = rad * 0.5
          p.vy = -p.vy * r.bounce
          p.vx *= 0.8
          p.bounces++
        } else spend(g, p)
      }
    }
    if (!p.done && g.zones.length > 0) gateRound(g, p, x0, y0)
    // Its life run out: one that explodes goes off then.
    if (!p.done && p.age >= r.life) spend(g, p)
    if (!p.done && (p.x < -2 || p.x > WORLD_W + 2 || p.y > WORLD_H * 4)) p.done = true
  }
}


function isCalm(g: Game): boolean {
  if (g.effects.some(fx => LASTING.has(fx.kind))) return false
  // Nor while a move is still at work on a shot.
  if (g.bodies.some(b => !b.dead && (b.aura > 0 || b.ghost > 0 || b.seek > 0 || b.drive > 0 || b.drill > 0 || b.grind > 0))) return false
  if (g.pellets.length > 0 || g.bodies.some(b => b.ammoLeft > 0)) return false
  // Fire burns itself out, a lit fuse goes off, acid finishes eating, and what glows hot cools.
  if (g.bodies.some(b => !b.dead && (b.fire > 0 || b.fuse >= 0 || b.corrode > 0 || b.warm >= GLOWING))) return false
  // Nor while something touching it is eating it away, or something is going about.
  if (g.time - g.eaten < 0.1 || stirring(g)) return false
  // Nor while a door is on its way, or something lies where a machine is about to be.
  if (g.machines.some(m => m.opening && m.open < 1) || inTheWay(g)) return false
  for (const b of g.bodies) {
    if (b.invMass === 0) continue
    if (Math.hypot(b.vx, b.vy) > 0.25 || Math.abs(b.av) > 0.4) return false
  }

  return true
}

/** The longest a turn goes on, its last beat and all. */
const MAX_TURN = 15.5

/** Whether a creature can act of itself: not frozen stiff, alight, or in the grip of a shock. */
export function able(b: Body): boolean {
  return !b.dead && b.frost <= 0 && b.fire <= 0 && b.zap <= 0
}

/** Whether `b` stands on something: a contact pressing it up from below. */
export function standing(g: Game, b: Body): boolean {
  for (const arb of g.arbiters.values()) {
    if (arb.b === b && arb.cs.some(c => c.ny > 0.7)) return true
    if (arb.a === b && arb.cs.some(c => c.ny < -0.7)) return true
  }

  return false
}

/**
 * What is wary, standing and sees a flung thing about to strike it leaps
 * clear, across its path and up, once a turn: it looks `wit` seconds ahead
 * along the flung thing's fall. A thing that would pass it by, it lets pass.
 */
function startle(g: Game): void {
  for (const c of g.bodies) {
    const k = c.kin
    if (!k || k.hop <= 0 || c.startled || !able(c)) continue
    // Dazzled, it sees nothing coming.
    if (lightAt(g, c.x, c.y) > 0.5) continue
    for (const s of g.bodies) {
      if (s.kind !== 'shot' || s.dead) continue
      const sp = Math.hypot(s.vx, s.vy)
      if (sp < 5) continue
      const sr = Math.min(1, s.r)
      const reach = c.r + sr + 0.3
      let near = false
      for (let i = 1; i <= 6 && !near; i++) {
        const t = (k.wit * i) / 6
        const x = s.x + s.vx * t
        const y = s.y + s.vy * t + 0.5 * GRAVITY * s.gscale * t * t
        if (Math.hypot(x - c.x, y - c.y) < reach) near = true
      }
      if (!near || !standing(g, c) || !inSight(g, c, s)) continue
      // Whether, falling on over the next second (no lower than the ground), it would strike it where it stands.
      let strikes = false
      for (let i = 1; i <= 24 && !strikes; i++) {
        const t = i / 24
        const x = s.x + s.vx * t
        const y = Math.max(s.hh, s.y + s.vy * t + 0.5 * GRAVITY * s.gscale * t * t)
        strikes = Math.abs(x - c.x) < c.hw + sr && Math.abs(y - c.y) < c.hh + sr
      }
      if (!strikes) continue
      // Across the path, upward; along a fall from straight above, aside and up.
      let px = -s.vy / sp
      let py = s.vx / sp
      if (py < 0) {
        px = -px
        py = -py
      }
      if (py < 0.6) {
        py = 0.6
        px = (Math.sign(px) || Math.sign(c.x - s.x) || 1) * 0.8
      }
      c.vx += px * k.hop
      c.vy = py * k.hop
      c.startled = true
      popup(g, c.x, c.y + 0.7, '!', 0xffd166)
      cue(g, 'chirp', c.x, 0.55, c)
      setBanner(g, `${k.name} leapt clear!`, 30)
      break
    }
  }
}

/**
 * At a turn's end, what lays lays its young beside it, where there is room,
 * while there are few enough of them about. Answers whether any were laid.
 */
function lay(g: Game): boolean {
  let laid = false
  for (const b of [...g.bodies]) {
    const k = b.kin
    const young = k && k.lays > 0 && able(b) ? KINS[k.young] : undefined
    if (!k || !young) continue
    const alive = g.bodies.filter(o => !o.dead && o.kin === young).length
    let n = 0
    for (let i = 0; i < k.lays && alive + n < 2 * k.lays + 1; i++) {
      for (const side of i % 2 ? [-1, 1] : [1, -1]) {
        const x = b.x + side * (b.hw + young.w / 2 + 0.15)
        const y = b.y - b.hh + young.h / 2 + 0.02
        if (x - young.w / 2 < 0 || x + young.w / 2 > WORLD_W) continue
        if (g.bodies.some(o => o !== b && !o.dead && (o.kind !== 'ground' || isRock(o)) && touches(o, x, y, Math.min(young.w, young.h) / 2))) continue
        const c = critter(g, young.key, x, b.y - b.hh + 0.02)
        c.vy = 1.2
        puff(g, x, y, 2, shade(young.color, 1.2), young.w, 0.3)
        n++
        break
      }
    }
    if (n > 0) {
      laid = true
      cue(g, 'squelch', b.x, 0.6, b)
      cue(g, 'chirp', b.x, 0.5, young.w)
      setBanner(g, `The ${k.name.toLowerCase()} laid ${n === 1 ? `a ${young.name.toLowerCase()}` : `${n} ${young.name.toLowerCase()}s`}!`, 45)
    }
  }

  return laid
}

/** Where what comes from nowhere in particular is heard from. */
const LEVEL_MIDDLE = 14

function endTurn(g: Game): void {
  g.active.clear()
  // A move not made by the end of its turn is not made at all; a break taken this turn is behind it.
  for (const b of g.bodies) {
    b.armed = 'none'
    b.guard = false
    b.stir = 0
    b.toward = null
    if (b.kind !== 'shot') continue
    b.ammoLeft = 0
    b.aura = 0
    b.seek = 0
    b.drive = 0
    b.drill = 0
    b.grind = 0
    b.glide = 0
    b.trail = 0
    b.slam = false
  }
  if (bugsLeft(g) > 0 && g.shots > 0) {
    g.phase = 'waiting'

    return
  }
  g.endedAt = g.frame
  if (bugsLeft(g) === 0) {
    const bonus = g.shots * 1000
    g.score += bonus
    g.best = Math.max(g.best, g.score)
    g.phase = 'won'
    cue(g, 'win', LEVEL_MIDDLE, 1)
    setBanner(g, bonus > 0 ? `Level clear! +${bonus} for ${g.shots} unused shot${g.shots === 1 ? '' : 's'}` : 'Level clear!', 90)
    g.events.push({ type: 'result', level: g.level, score: g.score, won: true })
  } else if (g.shots <= 0) {
    g.best = Math.max(g.best, g.score)
    g.phase = 'lost'
    cue(g, 'lose', LEVEL_MIDDLE, 1)
    const left = bugsLeft(g)
    g.losses++
    setBanner(g, `Out of shots. ${left === 1 ? 'One bug survives' : `${left} bugs survive`}... for now.`, 90)
    g.events.push({ type: 'result', level: g.level, score: g.score, won: false })
  }
}

/** On to the next level after a win, or the same one again after a loss. */
export function proceed(g: Game): void {
  if (g.phase === 'won') {
    g.losses = 0
    loadLevel(g, g.level + 1)
  } else if (g.phase === 'lost') {
    g.score = g.levelStartScore
    loadLevel(g, g.level)
  }
}

export function restart(g: Game): void {
  g.score = g.levelStartScore
  loadLevel(g, g.level)
}

/** How many of what was flung are left lying, the newest, when the next is loaded. */
const LEFT_LYING = 24

/** What was dropped at the sling's foot is cleared out of the way of what goes next, and so is the oldest of a great litter. */
function clearUp(g: Game, next: ShotSpec): void {
  const lying = g.bodies.filter(b => b.kind === 'shot')
  const old = new Set(lying.slice(0, Math.max(0, lying.length - LEFT_LYING)))
  for (const b of lying) {
    const near = b.x - b.r < LAUNCHER_X + Math.max(next.width, next.height) / 2 + 0.6
    if (near) puff(g, b.x, b.y, 3, 0xcfd6e6, b.r, 0.4)
    if (near || old.has(b)) b.dead = true
  }
  sweepOut(g)
}

/** Hands the game the Forge's latest state; a fresh item goes in the pouch. */
export function setForge(g: Game, forge: ForgeView): boolean {
  // Its own clock for the Forge's work, from the moment a new making begins.
  if (forge.status !== 'forging') g.forgeSince = -1
  else if (g.forge.status !== 'forging' || g.forge.id !== forge.id || g.forgeSince < 0) g.forgeSince = g.frame
  g.forge = forge
  if (forge.status !== 'ready') return false
  const item = forge.item
  if (g.consumed.has(item.id) || g.loaded?.id === item.id) return false
  if (g.phase !== 'waiting' && g.phase !== 'aiming') return false
  g.loaded = item
  g.loadedAt = g.frame
  g.phase = 'aiming'
  clearUp(g, item)
  // (Whatever banner was up makes way: the line along the foot says how to fling it.)
  if (g.carded) g.banner = null
  else setBanner(g, `${item.name} loaded${item.quip ? `: "${item.quip}"` : ''}`, 80)

  return true
}

/** The longest path kept, in dots. */
const MAX_PATH = 150

/** A dot of the flung shot's path this tick, until it first touches anything. */
function tracePath(g: Game): void {
  if (g.pathDone) return
  const s = g.bodies.find(b => b.kind === 'shot' && !b.dead && !b.shard && g.active.has(b.id))
  const touched = s && [...g.arbiters.values()].some(a => a.a === s || a.b === s)
  if (!s || touched || g.path.length >= MAX_PATH) {
    g.pathDone = true

    return
  }
  g.path.push({ x: s.x, y: s.y, frame: g.frame })
}

/** One tick of the surface clock; answers whether anything on screen changed. */
export function tick(g: Game): boolean {
  g.frame++
  let dirty = false
  if (g.pellets.some(p => p.done)) g.pellets = g.pellets.filter(p => !p.done)
  if (g.phase === 'settling' || g.phase === 'flying') {
    for (let i = 0; i < SUBSTEPS; i++) {
      physicsStep(g)
      stepMatter(g)
      stepPellets(g)
      g.time += DT
      g.phaseTime += DT

      if (g.phase === 'flying') {
        if (i === 0) startle(g)
        for (const b of g.bodies) {
          if (b.kind !== 'shot' || b.dead || b.trail <= 0) continue
          b.trail -= DT
          particle(g, 'spark', b.x - b.vx * 0.03, b.y - b.vy * 0.03, -b.vx * 0.2 + (dice.roll() - 0.5) * 2, -b.vy * 0.2 + (dice.roll() - 0.5) * 2, 0.3, dice.roll() > 0.5 ? 0xffb347 : 0xff5e3a, 0.09)
          if (dice.roll() < 0.25) particle(g, 'smoke', b.x - b.vx * 0.05, b.y - b.vy * 0.05, -b.vx * 0.1, -b.vy * 0.1, 0.6, 0x9a9aa4, 0.3)
        }
        for (const b of g.bodies) if (b.ammoLeft > 0 && !b.dead) emit(g, b)
        // A move that goes off when the shot strikes something does so, unclicked: each piece's as it strikes.
        if (!g.abilityUsed && goesOffOnHit(g.activeAbility)) {
          const struck = shotBodies(g).filter(s => !s.spent && didStrike(s))
          for (const b of struck) {
            b.spent = true
            const before = new Set(g.bodies)
            power(g, b, g.activeAbility)
            for (const s of shotBodies(g)) if (!before.has(s)) s.spent = true
          }
          if (struck.length > 0 && shotBodies(g).every(s => s.spent)) advance(g)
        }
        // What a move left armed makes its next move as it strikes something; a chase ends there.
        for (const b of g.bodies.filter(s => s.kind === 'shot' && !s.dead && didStrike(s))) {
          b.seek = 0
          if (b.slam && b.cameY < -2) slam(g, b)
          if (b.armed === 'none') continue
          const move = b.armed
          b.armed = 'none'
          act(g, b, move)
        }
        stepNature(g)
      }
      cull(g)
    }
    if (g.phase === 'flying') tracePath(g)
    dirty = true

    if (g.phase === 'settling') {
      g.calmTicks = isCalm(g) ? g.calmTicks + 1 : 0
      if (g.phaseTime > 1.4 && (g.calmTicks > 5 || g.phaseTime > 4)) {
        // (Begun again with something in the pouch, that is still there to be flung.)
        g.phase = g.loaded ? 'aiming' : 'waiting'
        g.time = Math.max(g.time, GRACE + 0.01)
        if (g.forge.status === 'ready') setForge(g, g.forge)
      }
    } else {
      g.calmTicks = isCalm(g) ? g.calmTicks + 1 : 0
      const bugs = bugsLeft(g)
      const calm = g.phaseTime > 1 && g.calmTicks >= 20
      const over = calm || g.phaseTime > 14
      if (bugs === 0 && g.phaseTime - g.lastKill > 1.5) endTurn(g)
      else if (over && !g.answered && g.shots > 0) {
        // The turn's last beat: what lays, lays, and the turn plays on while its young settle.
        g.answered = true
        if (lay(g)) g.calmTicks = 0
        else endTurn(g)
      } else if (g.answered ? calm || g.phaseTime > MAX_TURN : over) endTurn(g)
      // endTurn may have moved the phase on.
      if ((g.phase as Phase) === 'waiting' && g.forge.status === 'ready') setForge(g, g.forge)
    }
  } else if (g.effects.length > 0 || g.pellets.length > 0) {
    g.effects = []
    g.pellets = []
    dirty = true
  }

  if (g.particles.length > 0) {
    const t = DT * SUBSTEPS
    for (const p of g.particles) stepParticle(p, t)
    g.particles = g.particles.filter(p => p.life > 0 && p.y > -1)
    dirty = true
  }
  if (g.banner && g.frame >= g.banner.until) {
    g.banner = null
    dirty = true
  }

  return dirty
}

/**
 * A copy of the game that shares nothing it could change: bodies, contacts,
 * joints, effects and particles are new objects, wired to each other as the
 * originals were. Outlines and specs never change after a body is made, so
 * they are shared. What a shot's flight is replayed from when a click comes.
 */
export function cloneGame(g: Game): Game {
  const twin = new Map<Body, Body>()
  const bodies = g.bodies.map(b => {
    const c = { ...b }
    twin.set(b, c)

    return c
  })
  const of = (b: Body) => twin.get(b) ?? { ...b }
  const arbiters = new Map<number, Arbiter>()
  for (const [key, arb] of g.arbiters) arbiters.set(key, { ...arb, a: of(arb.a), b: of(arb.b), cs: arb.cs.map(c => ({ ...c })) })

  return {
    ...g,
    bodies,
    arbiters,
    joints: g.joints.map(j => ({ ...j, a: of(j.a), b: of(j.b) })),
    effects: g.effects.map(fx => ({ ...fx })),
    particles: g.particles.map(p => ({ ...p })),
    pellets: g.pellets.map(p => ({ ...p })),
    heard: [...g.heard],
    smears: [...g.smears],
    cues: [...g.cues],
    zones: g.zones.map(z => ({ ...z })),
    machines: g.machines.map(m => ({ ...m })),
    sensors: g.sensors.map(s => ({ ...s })),
    steeped: g.steeped.map(([v, o]) => [of(v), of(o)]),
    path: [...g.path],
    consumed: new Set(g.consumed),
    active: new Set(g.active),
    aim: { ...g.aim },
    drag: g.drag && { ...g.drag },
    banner: g.banner && { ...g.banner },
    events: [...g.events],
    view: { ...g.view },
  }
}

/** Runs a level's settling at once, so it opens standing still, its title showing. */
export function settleNow(g: Game): void {
  if (g.phase !== 'settling') return
  for (let i = 0; i < 150 && g.phase === 'settling'; i++) tick(g)
  g.cues = []
  announce(g)
}

// ---------------------------------------------------------------------------
// Input

/** Pixel position in the game area (x across, y down) to world meters. */
export function toWorld(g: Game, px: number, py: number): { x: number; y: number } {
  const v = g.view

  return { x: (px - v.ox) / v.s, y: (v.PH - py) / v.s - 1 }
}

/** How far the sling is drawn back when its band starts to creak, in meters. */
const CREAKS = 0.7

/**
 * Aiming two ways. Drag and let go: the pull is the drag, released it flies.
 * Or click (a press that barely moves): the sling stays held, the pointer
 * aims as it moves with no button down, and the next click flings. Where a
 * surface holds back its drawing during a drag (the desktop does), only the
 * second way shows the arc follow the pointer.
 */
export function pointer(g: Game, type: 'down' | 'move' | 'up', px: number, py: number): boolean {
  if (type === 'down') {
    if (g.phase === 'aiming') {
      if (g.drag?.held) {
        g.drag = null
        if (!fire(g)) g.aim = { x: 0, y: 0 }

        return true
      }
      g.drag = { sx: px, sy: py, held: false }
      g.aim = { x: 0, y: 0 }
      g.banner = null

      return true
    }
    if (g.phase === 'flying') return trigger(g)
    if (g.phase === 'won' || g.phase === 'lost') {
      proceed(g)

      return true
    }
    // Nothing to fling yet: say so, so a click is never met with silence.
    if (g.phase === 'waiting') {
      const f = g.forge
      setBanner(
        g,
        f.status === 'forging'
          ? `The Forge is still making "${f.prompt}"...`
          : 'Nothing in the slingshot yet: type an object in the Forge field.',
        60,
      )

      return true
    }

    return false
  }
  if (!g.drag) return false
  const k = MAX_PULL / PULL_PIXELS
  let ax = (g.drag.sx - px) * k
  let ay = (py - g.drag.sy) * k
  const len = Math.hypot(ax, ay)
  if (len > MAX_PULL) {
    ax = (ax / len) * MAX_PULL
    ay = (ay / len) * MAX_PULL
  }
  // The band creaks as it is drawn.
  if (len >= CREAKS && Math.hypot(g.aim.x, g.aim.y) < CREAKS) cue(g, 'creak', LAUNCHER_X, 0.5)
  g.aim = { x: ax, y: ay }
  if (type === 'up' && !g.drag.held) {
    if (Math.hypot(px - g.drag.sx, py - g.drag.sy) < CLICK_PIXELS) {
      // A click: hold the sling and aim by moving.
      g.drag.held = true
      g.aim = { x: 0, y: 0 }

      return true
    }
    if (g.holdOnRelease) {
      // Let go: held where it was pulled, still aimed by moving.
      g.drag.held = true

      return true
    }
    g.drag = null
    if (!fire(g)) g.aim = { x: 0, y: 0 }
  }

  return true
}

export function key(g: Game, k: string): boolean {
  if (k === 'r') {
    restart(g)

    return true
  }
  if (k === ' ' || k === 'space' || k === 'return' || k === 'enter') {
    if (g.phase === 'aiming') {
      if (Math.hypot(g.aim.x, g.aim.y) < 0.3) setAim(g, 0.7, 0.75)

      return fire(g)
    }
    if (g.phase === 'flying') return trigger(g)
    if (g.phase === 'won' || g.phase === 'lost') {
      proceed(g)

      return true
    }

    return false
  }
  if (g.phase !== 'aiming') return false
  let len = Math.hypot(g.aim.x, g.aim.y)
  let ang = Math.atan2(g.aim.y, g.aim.x)
  if (len < 0.3) {
    len = 0.75 * MAX_PULL
    ang = 0.7
  }
  if (k === 'up') ang += 0.05
  else if (k === 'down') ang -= 0.05
  else if (k === 'right') len += 0.05 * MAX_PULL
  else if (k === 'left') len -= 0.05 * MAX_PULL
  else return false
  setAim(g, ang, len / MAX_PULL)

  return true
}

function setAim(g: Game, angle: number, power: number): void {
  const a = Math.max(-1.2, Math.min(1.5, angle))
  const p = Math.max(0.15, Math.min(1, power)) * MAX_PULL
  g.aim = { x: Math.cos(a) * p, y: Math.sin(a) * p }
}

/** Angle in degrees and power in percent of the current aim. */
export function aimReadout(g: Game): { degrees: number; power: number } {
  return {
    degrees: Math.round((Math.atan2(g.aim.y, g.aim.x) * 180) / Math.PI),
    power: Math.round((Math.hypot(g.aim.x, g.aim.y) / MAX_PULL) * 100),
  }
}

/** What a held thing is, in a word: what it has most of. */
function heldWord(m: Matter): string {
  const what: [number, string][] = [[m.acid, 'acid'], [m.electric, 'sparks'], [-m.heat, 'frost'], [m.heat, 'fire'], [m.wet, 'water']]

  return what.reduce((a, b) => (b[0] > a[0] ? b : a))[1]
}

/**
 * What a kind is like, in a few words read from its numbers, for the field
 * guide: what it shrugs off, what gets through, and what it does.
 */
export function kinWords(k: Kin): string {
  const m = k.matter
  const young = (KINS[k.young]?.name ?? 'young').toLowerCase()
  const words: string[] = []
  if (k.lives > 1) words.push(`takes ${k.lives} breaks to finish, one a turn`)
  if (k.lays > 0) words.push(`lays ${young}s each turn it lives`)
  if (m.heat >= 0.3) words.push("hot, so it can't burn; water or cold puts it out")
  if (m.heat <= -0.3) words.push('cold, freezing what it stands on; heat melts it')
  if (m.iron >= 0.5) words.push('steel-shelled, so most knocks glance off; acid and shocks get through, and magnets pull it')
  else if (m.hard >= 0.7) words.push('armored against light knocks')
  if (k.give > 0) words.push(`soft, soaking up knocks${k.divide > 0 ? ' and splitting when smashed' : ''}, unless frozen`)
  if (m.explodes >= 0.5) words.push('goes off when lit, shocked or smashed')
  if (k.holds) words.push(`full of ${heldWord(k.holds)}, to pop over the others`)
  if (k.fly > 0) words.push('flies a leg of its beat each turn; wet, frozen or burnt wings fail')
  if (k.hop > 0) words.push('wary, leaping clear of shots it sees coming')
  if (k.brood > 0) words.push(`full of ${young}s that get out if it is smashed, unless frozen`)

  return words.join('; ')
}

/** `text` in `room` characters: as many of its clauses as fit whole, or, if not even one, its words and an ellipsis. */
function fitted(text: string, room: number): string {
  if (text.length <= room) return text
  const clauses = text.split('; ')
  while (clauses.length > 1 && clauses.join('; ').length > room) clauses.pop()
  const kept = clauses.join('; ')
  if (kept.length <= room) return kept
  const cut = kept.slice(0, Math.max(0, room - 1))
  const space = cut.lastIndexOf(' ')

  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[,;:]$/, '')}…`
}

/**
 * The field guide to the kinds still about, the most worth first: as many as
 * fit in `room` characters, starting a little further along the list each turn.
 */
function fieldGuide(g: Game, room: number): string {
  const kinds: Kin[] = []
  for (const b of g.bodies) if (b.kind === 'bug' && !b.dead && b.kin && kinWords(b.kin) && !kinds.includes(b.kin)) kinds.push(b.kin)
  kinds.sort((a, b) => b.points - a.points)
  const lines: string[] = []
  for (let i = 0; i < kinds.length; i++) {
    const k = kinds[(i + (g.maxShots - g.shots)) % kinds.length]!
    const line = `${k.name}: ${kinWords(k)}`
    if (lines.length > 0 && [...lines, line].join('  ·  ').length > room) break
    lines.push(lines.length > 0 ? line : fitted(line, room))
  }

  return lines.join('  ·  ')
}

/** The line under the game: what to do, or what is going on; `room`, the most characters the field guide may take. */
export function statusLine(g: Game, keysHint: boolean, room = 150): { text: string; color: string } {
  if (g.phase === 'aiming' && g.loaded && (g.drag || aimReadout(g).power >= 12)) {
    const aim = aimReadout(g)
    const how = g.drag?.held
      ? aim.power < 12
        ? 'move away from where you clicked to pull, click to fling'
        : 'click (or space) to fling'
      : g.holdOnRelease
        ? 'let go to hold it there, then click to fling'
        : 'release (or space) to fling'

    return { text: `${g.loaded.name}  ·  angle ${aim.degrees}°  ·  power ${aim.power}%  ·  ${how}`, color: '#e6ecff' }
  }
  if (g.banner) return { text: g.banner.text, color: '#ffd166' }
  const f = g.forge
  const forging = f.status === 'forging' ? `The Forge is making "${f.prompt}"...` : ''
  switch (g.phase) {
    case 'settling':
      return { text: 'Bugs are moving in...', color: '#9aa5c4' }
    case 'waiting': {
      if (forging) return { text: forging, color: '#ff8a3d' }
      // What the level hints at, and what its bugs are like: both where there is room, else a turn of each.
      const beside = room - g.hint.length - 5
      const both = beside >= 40 ? fieldGuide(g, beside) : ''
      if (g.hint && (both || g.shots === g.maxShots)) return { text: [g.hint, both].filter(Boolean).join('  ·  '), color: '#ffe2a8' }
      const guide = fieldGuide(g, room)

      return guide ? { text: guide, color: '#c9b8ff' } : { text: g.hint || 'Name anything in the Forge field and press Enter: the Forge turns it into your next shot.', color: '#9aa5c4' }
    }
    case 'aiming': {
      const s = g.loaded
      if (!s) return { text: '', color: '#9aa5c4' }
      const extra = s.ability !== 'none' ? `  ·  click mid-air: ${powerName(s)}${s.second && s.second.ability !== 'none' ? `, then ${s.second.power?.name || VERB[s.second.ability]}` : ''}` : ''
      const traits = s.traits.length > 0 ? `  ·  ${s.traits.join(', ')}` : ''
      const keys = keysHint ? '  ·  keys: click here, ↑↓ angle, ←→ power, space' : ''

      return {
        text: `${s.name} (${s.width.toFixed(1)}×${s.height.toFixed(1)} m)${traits}${extra}  ·  ${
          g.holdOnRelease ? 'drag back (or click and move) to aim, then click to fling' : 'drag back and let go to fling, or click and move to aim'
        }${keys}`,
        color: '#e6ecff',
      }
    }
    case 'flying':
      return !g.abilityUsed && g.activeAbility !== 'none'
        ? { text: `Click or press space: ${(powerName(shotBodies(g)[0]?.spec ?? null) || VERB[g.activeAbility]).toUpperCase()}!`, color: '#ff8a3d' }
        : { text: forging || 'Wheee...', color: '#9aa5c4' }
    case 'won':
      return { text: `Level clear! Click or press space for level ${g.level + 1}.`, color: '#7ee787' }
    case 'lost':
      return { text: 'Out of shots. Click or press space to try again.', color: '#ff7b72' }
  }
}

// ---------------------------------------------------------------------------
// Rendering: a pixel buffer two pixels per terminal cell (upper and lower
// half), collapsed into runs of equal color pairs, one list per row.

export type Run = { fg: number; bg: number; n: number }

/** No more than `most` runs, where there are more: neighbors nearly of one color made one, then ones less alike, so that edges are the last to go. */
export function fewer(lines: Run[][], most: number): Run[][] {
  const apart = (a: number, b: number) => Math.max(Math.abs((a >> 16) - (b >> 16)), Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)), Math.abs((a & 255) - (b & 255)))
  let out = lines
  for (let near = 6; near < 256 && out.reduce((n, r) => n + r.length, 0) > most; near *= 1.5) {
    out = lines.map(runs => {
      const row: Run[] = []
      for (const r of runs) {
        const last = row.at(-1)
        if (last && apart(last.fg, r.fg) <= near && apart(last.bg, r.bg) <= near) last.n += r.n
        else row.push({ ...r })
      }

      return row
    })
  }

  return out
}

export function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)

  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** A place as it was last painted: the same from frame to frame, so painted once for each size of pane. */
let backdrop = { key: '', buf: new Uint32Array(0) }

export function render(g: Game, cols: number, rows: number): Run[][] {
  const PW = Math.max(1, Math.floor(cols))
  const PH = Math.max(2, Math.floor(rows) * 2)
  const s = Math.max(0.5, Math.min(PW / WORLD_W, PH / WORLD_H))
  const ox = (PW - WORLD_W * s) / 2
  g.view = { s, ox, PW, PH }
  const buf = new Uint32Array(PW * PH)

  const key = `${PW}x${PH} ${g.place}`
  if (backdrop.key !== key) {
    for (let pr = 0; pr < PH; pr++) {
      const wy = (PH - (pr + 0.5)) / s - 1
      for (let px = 0; px < PW; px++) buf[pr * PW + px] = placeAt(g.place, (px + 0.5 - ox) / s, wy, px, pr)
    }
    backdrop = { key, buf: buf.slice() }
  } else buf.set(backdrop.buf)

  const set = (px: number, pr: number, c: number) => {
    if (px >= 0 && px < PW && pr >= 0 && pr < PH) buf[pr * PW + px] = c
  }
  const toPx = (x: number, y: number) => ({ px: Math.floor(ox + x * s), pr: Math.floor(PH - (y + 1) * s) })
  const pen: Pen = {
    dot: (x, y, c, much = 1) => {
      const p = toPx(x, y)
      if (p.px >= 0 && p.px < PW && p.pr >= 0 && p.pr < PH) buf[p.pr * PW + p.px] = much < 1 ? mix(buf[p.pr * PW + p.px]!, c, much) : c
    },
    px: 1 / s,
  }
  const line = (x0: number, y0: number, x1: number, y1: number, c: number, thick = 0) => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * s * 2) + 1
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const p = toPx(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)
      set(p.px, p.pr, c)
      if (thick > 0) set(p.px + 1, p.pr, c)
    }
  }

  // The launcher: a forked post with a band.
  const wood = 0x6b4628
  line(LAUNCHER_X, 0, LAUNCHER_X, 1.4, wood, 1)
  line(LAUNCHER_X, 1.4, TIP_L.x, TIP_L.y, wood, 1)
  line(LAUNCHER_X + 0.1, 1.4, TIP_R.x, TIP_R.y, wood, 1)
  const pouch = pouchPosition(g)
  const band = 0xe8b67a
  if (g.loaded) line(TIP_L.x, TIP_L.y, pouch.x, pouch.y, band)

  // The rock first, then what machines hang from: what stands there is drawn over them.
  const rock = rockOf(g.place)
  for (const b of g.bodies) if (isRock(b)) paintRock(buf, g.view, b, rock)
  paintUnder(g, pen)
  for (const b of g.bodies) {
    if (b.kind === 'ground' || isRock(b)) continue
    if (b.under === 1) paintMound(b, pen, rock.turf)
    else paintBody(buf, g.view, b)
  }
  paintOver(g, pen)
  for (const j of g.joints) {
    const p = toPx(jointAnchor(j).x, jointAnchor(j).y)
    set(p.px, p.pr, 0x9be564)
  }

  if (g.loaded) {
    const spec = g.loaded
    paintShape(buf, g.view, pouch.x, pouch.y, 0, shapeOf(spec), visible(parseColor(spec.color)), 'shot')
    line(TIP_R.x, TIP_R.y, pouch.x, pouch.y, band)
    const arc = trajectory(g)
    for (let i = 1; i < arc.points.length; i += 2) {
      const p = toPx(arc.points[i]!.x, arc.points[i]!.y)
      set(p.px, p.pr, 0xe6ecff)
    }
    if (arc.hit) {
      const p = toPx(arc.hit.x, arc.hit.y)
      for (const [dx, dy] of [[0, 0], [-1, -1], [1, 1], [-1, 1], [1, -1]] as const) set(p.px + dx, p.pr + dy, 0xff8a3d)
    }
  } else {
    line(TIP_L.x, TIP_L.y, TIP_R.x, TIP_R.y, band)
  }

  for (const fx of g.effects) {
    if (fx.kind === 'vortex') {
      for (let i = 0; i < 24; i++) {
        const ang = i * 0.7 + fx.t * 9
        const rr = (i / 24) * fx.r * 0.8
        const p = toPx(fx.x + Math.cos(ang) * rr, fx.y + Math.sin(ang) * rr)
        set(p.px, p.pr, i % 2 ? 0xb69cff : 0xe6ecff)
      }
    } else if (fx.kind === 'bolt') line(fx.x, fx.y, fx.x2 ?? fx.x, fx.y2 ?? fx.y, 0xfff6b0)
    else if (fx.kind === 'quake') {
      for (let i = -12; i <= 12; i++) {
        const p = toPx(fx.x + (i / 12) * fx.r, 0.1)
        set(p.px, p.pr - ((i + g.frame) % 2), 0x8a7a66)
      }
    } else if (fx.kind === 'lift') {
      for (let i = 0; i < 16; i++) {
        const p = toPx(fx.x + (((i * 7) % 16) / 8 - 1) * fx.r, ((i * 0.8 + fx.t * 6) % 10) + 0.3)
        set(p.px, p.pr, 0xb9f6ff)
      }
    } else if (fx.kind === 'tornado') {
      const top = 3.5 + 4 * (fx.power ?? 0.5)
      for (let i = 0; i < 28; i++) {
        const y = (i / 28) * top
        const p = toPx(fx.x + Math.cos(i * 1.3 + fx.t * 14) * (0.25 + (y / top) * fx.r), y)
        set(p.px, p.pr, i % 2 ? 0xcfd8e6 : 0x8f98a8)
      }
    } else if (fx.kind === 'wave') {
      for (let y = 0; y < fx.r; y += 0.25) {
        const p = toPx(fx.x - Math.sign(fx.vx ?? 1) * (y / fx.r) * 0.6, y)
        set(p.px, p.pr, fx.color)
        set(p.px - Math.sign(fx.vx ?? 1), p.pr, 0x1f6fd0)
      }
    }
  }

  for (const p of g.particles) {
    const q = toPx(p.x, p.y)
    set(q.px, q.pr, p.color)
  }
  for (const p of g.pellets) {
    const q = toPx(p.x, p.y)
    set(q.px, q.pr, p.color)
    if (roundRadius(p.round, p.age) >= 0.2) set(q.px + 1, q.pr, p.color)
  }

  const out: Run[][] = []
  for (let row = 0; row < PH / 2; row++) {
    const runs: Run[] = []
    let last: Run | undefined
    for (let px = 0; px < PW; px++) {
      const fg = buf[row * 2 * PW + px]!
      const bg = buf[(row * 2 + 1) * PW + px]!
      if (last && last.fg === fg && last.bg === bg) last.n++
      else {
        last = { fg, bg, n: 1 }
        runs.push(last)
      }
    }
    out.push(runs)
  }

  return out
}

function paintBody(buf: Uint32Array, v: View, b: Body): void {
  if (b.kind === 'bug') {
    const k = b.kin ?? BUG
    paintBox(buf, v, b.x, b.y, b.a, b.hw, b.hh, tint(b, k.color), 'bug', b)

    return
  }
  paintShape(buf, v, b.x, b.y, b.a, b, tint(b, b.color), b.mat)
}

/** Rock as the terminal draws it: strata of its place's stone, turf along what faces the sky. */
function paintRock(buf: Uint32Array, v: View, b: Body, rock: { color: number; edge: number; turf: number }): void {
  const { s, ox, PW, PH } = v
  const n = b.verts.length / 2
  const px0 = Math.max(0, Math.floor(ox + (b.x - b.r) * s))
  const px1 = Math.min(PW - 1, Math.ceil(ox + (b.x + b.r) * s))
  const pr0 = Math.max(0, Math.floor(PH - (b.y + b.r + 1) * s))
  const pr1 = Math.min(PH - 1, Math.ceil(PH - (b.y - b.r + 1) * s))
  const turf = Math.max(0.22, 0.9 / s)
  for (let pr = pr0; pr <= pr1; pr++) {
    const wy = (PH - (pr + 0.5)) / s - 1
    for (let px = px0; px <= px1; px++) {
      const lx = (px + 0.5 - ox) / s - b.x
      const ly = wy - b.y
      // How far inside, and the nearest edge's normal.
      let inside = Infinity
      let up = 0
      for (let i = 0; i < n; i++) {
        const d = -(b.norms[2 * i]! * (lx - b.verts[2 * i]!) + b.norms[2 * i + 1]! * (ly - b.verts[2 * i + 1]!))
        if (d < inside) {
          inside = d
          up = b.norms[2 * i + 1]!
        }
      }
      if (inside < 0) continue
      let col = hash(px, pr) > 0.8 ? shade(rock.color, 0.82) : Math.floor((ly + b.y) * 2.2) % 3 === 0 ? shade(rock.color, 0.9) : rock.color
      if (up > 0.5 && inside < turf) col = rock.turf
      else if (inside < 0.9 / s) col = rock.edge
      buf[pr * PW + px] = col
    }
  }
}

/** A body's color with what is at work on it: fire, frost, wet, acid, a shock. */
function tint(b: Body, c: number): number {
  if (b.zap > 0) return mix(c, 0xfff36b, 0.6)
  if (b.fire > 0) return mix(c, 0xff6a2a, 0.55)
  if (b.warm >= GLOWING) return mix(c, 0xff4a12, 0.25 + 0.5 * b.warm)
  if (b.frost > 0) return mix(c, 0xdff6ff, 0.6)
  if (b.corrode > 0) return mix(c, 0x8cff3a, 0.4)
  if (b.soak > 0) return mix(c, 0x3fa7ff, 0.3)
  if (b.char >= CHARRED) return mix(c, 0x160b04, 0.2 + 0.5 * b.char)

  return c
}

/** Any outline: boxes by paintBox, polygons and circles pixel by pixel against their edges. */
function paintShape(
  buf: Uint32Array,
  v: View,
  x: number,
  y: number,
  a: number,
  info: ShapeInfo,
  color: number,
  mat: Material,
): void {
  if (info.shape === 'box') {
    paintBox(buf, v, x, y, a, info.hw, info.hh, color, mat)

    return
  }
  const { s, ox, PW, PH } = v
  const c = Math.cos(a)
  const sn = Math.sin(a)
  const reach = Math.max(info.r, 0.55 / s)
  const px0 = Math.max(0, Math.floor(ox + (x - reach) * s))
  const px1 = Math.min(PW - 1, Math.ceil(ox + (x + reach) * s))
  const pr0 = Math.max(0, Math.floor(PH - (y + reach + 1) * s))
  const pr1 = Math.min(PH - 1, Math.ceil(PH - (y - reach + 1) * s))
  const edgeW = 0.9 / s
  const bordered = info.r * s >= 2
  const edge = shade(color, 0.6)
  const n = info.verts.length / 2

  for (let pr = pr0; pr <= pr1; pr++) {
    const wy = (PH - (pr + 0.5)) / s - 1
    for (let px = px0; px <= px1; px++) {
      const wx = (px + 0.5 - ox) / s
      const dx = wx - x
      const dy = wy - y
      const lx = c * dx + sn * dy
      const ly = -sn * dx + c * dy
      // How far inside the outline the pixel is; negative is outside.
      let inside: number
      if (info.shape === 'circle') inside = Math.max(info.rad, 0.55 / s) - Math.hypot(lx, ly)
      else {
        inside = Infinity
        for (let i = 0; i < n; i++) {
          const d = -(info.norms[2 * i]! * (lx - info.verts[2 * i]!) + info.norms[2 * i + 1]! * (ly - info.verts[2 * i + 1]!))
          if (d < inside) inside = d
        }
      }
      if (inside < 0) continue
      let col = color
      if (bordered && inside < edgeW) col = edge
      // A stripe across a circle shows it rolling.
      else if (info.shape === 'circle' && Math.abs(ly) < edgeW * 0.7) col = shade(color, 0.82)
      else if (ly > info.hh * 0.35) col = shade(color, 1.15)
      buf[pr * PW + px] = col
    }
  }
}

function paintBox(
  buf: Uint32Array,
  v: View,
  x: number,
  y: number,
  a: number,
  hw0: number,
  hh0: number,
  color: number,
  mat: Material,
  /** A bug being drawn: its kind's edge, eyes and marks. */
  bug: Body | null = null,
): void {
  const { s, ox, PW, PH } = v
  // Never thinner than a pixel, so a thin post still shows.
  const hw = Math.max(hw0, 0.55 / s)
  const hh = Math.max(hh0, 0.55 / s)
  const c = Math.cos(a)
  const sn = Math.sin(a)
  const ex = Math.abs(c) * hw + Math.abs(sn) * hh
  const ey = Math.abs(sn) * hw + Math.abs(c) * hh
  const px0 = Math.max(0, Math.floor(ox + (x - ex) * s))
  const px1 = Math.min(PW - 1, Math.ceil(ox + (x + ex) * s))
  const pr0 = Math.max(0, Math.floor(PH - (y + ey + 1) * s))
  const pr1 = Math.min(PH - 1, Math.ceil(PH - (y - ey + 1) * s))
  const edgeW = 0.9 / s
  const bordered = hw * s >= 1.5 && hh * s >= 1.5
  const kin = bug?.kin ?? BUG
  const edge = mat in MATERIALS ? MATERIALS[mat as BlockMaterial].edge : mat === 'bug' ? kin.edge : shade(color, 0.6)

  for (let pr = pr0; pr <= pr1; pr++) {
    const wy = (PH - (pr + 0.5)) / s - 1
    for (let px = px0; px <= px1; px++) {
      const wx = (px + 0.5 - ox) / s
      const dx = wx - x
      const dy = wy - y
      const lx = c * dx + sn * dy
      const ly = -sn * dx + c * dy
      if (Math.abs(lx) > hw || Math.abs(ly) > hh) continue
      const barrier = barrierAt(mat, color, lx, ly, hw, hh, 1 / s)
      if (barrier === null) continue
      let col = barrier ?? color
      if (bordered && mat !== 'web' && mat !== 'field' && (hw - Math.abs(lx) < edgeW || hh - Math.abs(ly) < edgeW)) col = edge
      else if (mat === 'glass' && Math.abs(lx - ly * 0.6) < edgeW * 0.6) col = 0xe4f7ff
      else if (mat === 'wood' && hash(Math.round(lx * 3), 7) > 0.8) col = shade(color, 0.88)
      // Steel's sheen, and concrete's grit.
      else if (mat === 'metal' && Math.abs(ly - hh * 0.4) < edgeW * 0.5) col = shade(color, 1.25)
      else if (mat === 'concrete' && hash(Math.round(lx * 9), Math.round(ly * 9)) > 0.86) col = shade(color, 0.82)
      // A tank's glass over what it holds; a keg's hoops; ice's glints; a bumper's stripe; a cell's copper cap.
      else if ((mat === 'tank' || mat === 'vat' || mat === 'cryo') && ly > hh * 0.45) col = 0xc8ecfa
      else if (mat === 'tank' || mat === 'vat' || mat === 'cryo') col = mat === 'tank' ? 0x2f8fe0 : mat === 'vat' ? 0x6fd62a : 0xe8fbff
      else if (mat === 'keg' && Math.abs(Math.abs(ly) - hh * 0.6) < edgeW * 0.6) col = 0x2a2a30
      else if (mat === 'ice' && hash(Math.round(lx * 7), Math.round(ly * 7)) > 0.88) col = 0xffffff
      else if (mat === 'rubber' && Math.abs(ly) < edgeW * 0.5) col = 0xffe2dc
      else if (mat === 'cell' && ly > hh - edgeW * 1.5) col = 0xd08a3a
      else if (mat === 'shot' && ly > hh * 0.35) col = shade(color, 1.15)
      buf[pr * PW + px] = col
    }
  }

  if (mat === 'bug') {
    // Two eyes and two antennae, a pixel each, wherever the bug has rolled.
    const dot = (lx: number, ly: number, col: number) => {
      const wx = x + c * lx - sn * ly
      const wy = y + sn * lx + c * ly
      const px = Math.floor(ox + wx * s)
      const pr = Math.floor(PH - (wy + 1) * s)
      if (px >= 0 && px < PW && pr >= 0 && pr < PH) buf[pr * PW + px] = col
    }
    const eye = Math.max(hw * 0.45, 0.6 / s)
    const px = 1 / s
    // Its kind's mark at its heart: what it holds, or the glow of its heat, or frost.
    const m = kin.matter
    const heart = kin.holds ? (kin.holds.electric >= LIVE ? 0xfff36b : kin.holds.acid >= 0.1 ? 0x8cff3a : kin.holds.heat <= -0.3 ? 0xe8fbff : 0x3fa7ff) : m.heat >= 0.3 ? 0xffb347 : m.heat <= -0.3 ? 0xffffff : m.hard >= 0.7 ? shade(color, 0.6) : -1
    if (heart >= 0) dot(0, -hh * 0.35, heart)
    dot(-eye, hh * 0.3, 0xffffff)
    dot(eye, hh * 0.3, 0xffffff)
    if (kin.lays <= 0 && !kin.round && !(m.hard <= 0.05 && m.wet >= 0.3)) {
      dot(-hw * 0.6, hh + 0.6 * px, kin.edge)
      dot(hw * 0.6, hh + 0.6 * px, kin.edge)
    }
    // A lit fuse; wings beating at its sides; a crown; breaks left, in gold over its head.
    if (m.explodes >= 0.5) dot(0, hh + 0.6 * px, 0xffd166)
    if (bug && bug.lift > 0) {
      dot(-hw - 0.6 * px, hh * 0.6, 0xe6fbff)
      dot(hw + 0.6 * px, hh * 0.6, 0xe6fbff)
    }
    if (kin.lays > 0) dot(0, hh + 0.6 * px, 0xffd166)
    if (bug) for (let i = 0; i < bug.lives && bug.lives > 1; i++) dot((i - (bug.lives - 1) / 2) * 2 * px, hh + 1.8 * px, 0xffd166)
  }
}
