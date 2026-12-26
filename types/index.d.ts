/**
 * What a click mid-air does: a move, each one general law, on the object or
 * around it. The Forge gives every object one, and may add a second for it
 * to make when it next strikes something (`Power.then`).
 */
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

/** A stock look for a round the Forge drew nothing for. */
export type Ammo = 'bullet' | 'laser' | 'water' | 'fire' | 'spike' | 'ball' | 'note' | 'star' | 'bubble' | 'gas' | 'zap'

/** Which way a `shoot` power comes out of the drawing; `around` is every way at once. */
export type Facing = 'right' | 'left' | 'up' | 'down' | 'around'

/** Where a `shoot` power fires: the object turns so its facing points there. */
export type Aim = 'target' | 'ahead' | 'back' | 'up' | 'down'

/**
 * What a thing is made of and carries, as the world's chemistry and its
 * knocks read it. Each 0 to 1, but heat -1 to 1; the Forge rates every object
 * and every round on all twelve, and the game's laws work between any two
 * that touch.
 */
export type Matter = {
  /** -1 freezing, 0 room temperature, 1 burning. */
  heat: number
  /** How readily it catches fire, and how long it burns. */
  burns: number
  /** How violently it goes off once lit or shocked. */
  explodes: number
  /** How readily heat melts it. */
  melts: number
  /** How much water it is or holds. */
  wet: number
  /** The live electricity it carries. */
  electric: number
  /** How well electricity runs through it. */
  conducts: number
  /** How strongly it eats away what it touches. */
  acid: number
  /** How readily acid eats it. */
  dissolves: number
  /** How hard it is: 0 jelly or foam, 1 diamond. A blow hurts by how much harder the striker is. */
  hard: number
  /** The edge or point it strikes with: 0 blunt, 1 a razor. A keen, hard edge cuts what is softer. */
  sharp: number
  /** How much iron or steel is in it, which magnets pull. */
  iron: number
}

/**
 * What a `shoot` power fires, as the Forge made it for the object: how it
 * flies, what it does to what it hits, and how it looks. Every number clamped.
 */
export type Round = {
  /** Its drawing pointing right, in centimeters of its box as `Item.art` is; '' for none. */
  art: string
  /** A stock look for when it has no drawing; '' for a plain shape in its color. */
  look: Ammo | ''
  /** Meters, 0.02 to 1.5. */
  width: number
  height: number
  color: string
  /** How many it fires, 1 to 30, and seconds between them (0: all at once). */
  count: number
  every: number
  /** Degrees each strays from the aim either way, 0 to 45. */
  spread: number
  /** Meters a second as it leaves, 2 to 60. */
  speed: number
  /** How hard gravity pulls it: 1 like a stone, 0 not at all, below 0 it rises. */
  gravity: number
  /** How hard it hits, 0 to 3. */
  punch: number
  /** Meters: the explosion where it hits or runs out, 0 for none, up to 4. */
  blast: number
  /** What it flies on through: nothing, glass (breaking it), or everything (harming what lives as it passes). */
  pierce: 'none' | 'glass' | 'all'
  /** How much it bounces off what it hits, 0 to 0.9. */
  bounce: number
  /** What it is: hot, cold, wet, live or corrosive, as an object's matter. */
  matter: Matter
  /** Seconds before it is gone, 0.2 to 4. */
  life: number
  /** A puff: it swells, slows and fades as it goes. */
  fade: boolean
  /** Points along its flight, tumbles, or stays as drawn. */
  turn: 'point' | 'spin' | 'upright'
  /** The color of the streak it leaves behind; '' for none. */
  trail: string
}

/**
 * The object's power: its name; how hard, how far and how many it acts, what
 * it gives off, and the move it makes next; and for `shoot`, where its
 * rounds come out, where they go, and what they are. Items forged before
 * there were settings lack them, and get each move's own.
 */
export type Power = {
  /** What the power is called on screen, such as "Blowhole Spout". */
  name: string
  /** How hard its move acts, 0 to 1. */
  strength?: number
  /** Meters its move reaches around it, 1 to 8; 0 for the move's own. */
  reach?: number
  /** How many copies, bolts or leaps, for moves that make several; 0 for the move's own. */
  count?: number
  /** What it gives off where it acts; null for what the object is made of. */
  gives?: Matter | null
  /** A second move, made when it (or each piece it became) next strikes something; 'none' for none. */
  then?: Ability
  /** What that second move is called, where the Forge gave it a name of its own. */
  thenName?: string
  /** Where the rounds come out: meters from the bounding box's center, y up. */
  from: [number, number]
  facing: Facing
  aim: Aim
  round: Round
}

/** What an object does of itself once it has landed. */
export type After = 'rest' | 'prowl' | 'hop' | 'burrow' | 'climb' | 'roll' | 'flap' | 'splash'

/** What the elements do to an object: heat it, soak it, freeze it, shock it. */
export type State = 'hot' | 'wet' | 'cold' | 'shock'

/** What one of the elements makes of an object, once, the first time it gets at it. */
export type Turn = {
  /** What it is now. */
  name: string
  /** How many times its size and its density it has become, 0.3 to 2.5 and 0.1 to 8. */
  scale: number
  density: number
  /** These as they are now, where they changed. */
  bounce?: number
  color?: string
  matter?: Matter
  after?: After
  /** A move it makes as it turns; 'none' for none. */
  move: Ability
}

/** What an object sounds like, where it has a voice of its own: heard as it is flung, and as it strikes. */
export type Voice = 'none' | 'ring' | 'honk' | 'squeak' | 'mewl' | 'quack' | 'growl' | 'roar' | 'wail' | 'whistle' | 'chatter' | 'hum' | 'jingle'

/** What an object always does, up to two per object. */
export type Trait = 'floaty' | 'fragile' | 'sticky' | 'magnetic' | 'piercing'

/** The object's collision outline. */
export type Shape = 'box' | 'circle' | 'polygon'

/** A projectile the Forge made of the player's prompt. */
export type Item = {
  id: string
  prompt: string
  name: string
  /** Meters, 0.3 to 3: the object's bounding box. */
  width: number
  height: number
  /** Relative to water, 0.05 to 15. */
  density: number
  friction: number
  bounce: number
  color: string
  shape: Shape
  /**
   * For a `polygon`: its convex outline, 3 to 8 points, counter-clockwise, in
   * meters from the bounding box's center with y up. Empty for the others.
   */
  points: [number, number][]
  ability: Ability
  power: Power
  /** What it is made of and carries. */
  matter: Matter
  traits: Trait[]
  /**
   * The object drawn as SVG elements (no `<svg>` around them) in centimeters:
   * a box from 0,0 to width*100,height*100 with y down. Sanitized; '' for none.
   */
  art: string
  quip: string
  // From here on, absent on an object forged before there was such a thing.
  /** This take on it, in a few words, so the next one is another. */
  take?: string
  /** How much noise it makes, 0 to 1, landing and going off. */
  loud?: number
  /** What kind of noise that is. */
  voice?: Voice
  /** How much light it gives, 0 to 1. */
  bright?: number
  /** How much of the wind it catches, 0 (a brick) to 1 (a sail). */
  wind?: number
  /** What bugs make of it: 1 they come running, -1 they run away. */
  lure?: number
  /** What it does once it has landed. */
  after?: After
  /** What the elements make of it. */
  turns?: Partial<Record<State, Turn>>
  /** The power the second click fires. */
  second?: { ability: Ability; power: Power } | null
}

export type Forge =
  | { status: 'idle' }
  | { status: 'forging'; id: string; prompt: string }
  | { status: 'ready'; item: Item; note: string | null }

/** The level to start at and the best score, kept across sessions. */
export type Progress = { level: number; best: number }

/**
 * What the pane hands the game's Client. `vector`: draw nothing, post SVG
 * frames. `cols` and `rows`: the region's size in cells, which on the
 * desktop the module has to draw itself (the region is as tall as what it
 * draws), and which sizes the picture the module's aim arc lies over.
 * `epoch`: new on each load of the hooks module, so a running Client posts a
 * fresh frame to a module that has none yet. `ack`: the last frame the hooks
 * module took, handed back in its answer to the post (0 in the drawing, which
 * then never changes the Client's props from frame to frame), so the Client
 * posts no faster than frames are taken.
 */
export type GameProps = {
  forge: Forge
  level: number
  best: number
  vector: boolean
  cols: number
  rows: number
  epoch: number
  ack: number
  /** The flight the pane last drew, so the Client knows when it shows. */
  drawn?: number
}

/** A finished level, tagged so a repeated post counts once. */
export type GameResult = { id: string; level: number; score: number; won: boolean }

/** Where a level is: what its sky, its ground and its rock look like. */
export type Place = 'meadow' | 'foundry' | 'peaks' | 'garden' | 'stormhold' | 'hollow'

/**
 * What the player has in hand, in the sling or in the air, by its id:
 * whether the sling has been drawn back with it, and which of its powers the
 * next click fires (0: none), from which moment on each, in ms of the
 * picture it comes with.
 */
export type Hand = { id: string; pulled: boolean; next: [at: number, power: 0 | 1 | 2][] }

/**
 * Something to be heard: from when, in ms of the picture it comes with; which
 * sound; how loud, 0 to 1; where across the world, in meters; and of what:
 * how big it is in meters, how hard, how much metal is in it, and how like
 * glass it is.
 */
export type Sounded = [at: number, sound: string, loud: number, x: number, size: number, hard: number, iron: number, glass: number]

/** What the game's Client posts to the hooks module. */
export type GameMessage =
  // On the terminal, where the game draws itself: what has just been heard, and the levels finished lately, each told of a few times over.
  | { type: 'sounds'; place: Place; cues: Sounded[]; results?: GameResult[] }
  | {
      type: 'frame'
      seq: number
      /** An animation of a whole flight (drawn where SMIL runs), or one still frame. */
      anim: boolean
      svg: string
      alt: string
      /** Where it is, whose scenery the hooks module draws. */
      place: Place
      /** What stands there and acts (gates, machines, senses, rock), to be drawn with the scenery under a still frame; '' with a flight, which has its own. */
      works: string
      hand: Hand | null
      /** What is heard over it. */
      cues?: Sounded[]
      results: GameResult[]
    }

declare module 'claude-code' {
  interface PluginState {
    'prompt-and-destroy': { forge: Shaped<Forge>; progress: Shaped<Progress>; sound: Shaped<boolean> }
  }
}
