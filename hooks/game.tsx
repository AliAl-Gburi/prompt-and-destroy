// The game's surface module: runs inside the pane's `Client` on the drawing
// thread. It owns the game loop (the surface's frame clock), the mouse and
// keys. On the terminal it draws each frame as rows of half-block cells.
//
// On the desktop (`vector`) it draws nothing, lying invisible over the
// pane's `Svg`, and posts SVG documents to the hooks module, which shows
// them. Every post crosses to the hooks module and back before it shows, so
// a shot in flight is not posted frame by frame: it is run ahead to the end
// of its turn at once (replay.ts) and posted as one animation the surface
// plays at its own frame rate. A click mid-flight fires the ability at the
// moment its flight will first show, from the game as it will be then, and
// posts the rest: the new flight takes over where the old one is, the power
// seen from its start. Aiming, which follows the pointer, is posted frame by
// frame.

import type { ClientKeyEvent, ClientModule, ClientPointerEvent } from 'claude-code'

import type { Forge, GameProps, GameResult, Hand, Sounded } from '../types'
import {
  bugsLeft,
  fewer,
  hexColor,
  key,
  newGame,
  pointer,
  pouchPosition,
  render,
  setForge,
  settleNow,
  statusLine,
  tick,
  TICK_MS,
  trigger,
  wall,
  type Game,
} from './engine'
import { cardSpot } from './card'
import { timeless } from './ink'
import { fly, gather, nextOver, type Flight } from './replay'
import { cuesOf, thinned } from './sound'
import { idle, setClock } from './world'
import { aimCells, animation, pictureSize, posted, useClock, vector, type View } from './vector'

type Local = { n: number; game: Game }

/** A shot playing as an animation. */
type Playing = {
  /** The post that carries it, when it went, and when it began to show (null until it does). */
  seq: number
  postedAt: number
  shownAt: number | null
  ticks: number
  /** How far into the first of those it begins, in ms. */
  skip: number
  /** The game at each tick it shows, while its ability can still fire. */
  snaps: Game[]
}

/** A power's flight, worked out and waiting for the flight on screen to get to where it begins, at `from`. */
type Due = { flight: Flight; from: number }

/** One mounted instance: its game, and on the desktop what it owes the hooks module. */
type Instance = {
  game: Game
  vector: boolean
  forge: Forge
  /** A frame to post as soon as one may go. */
  pending: boolean
  playing: Playing | null
  due: Due | null
  /** Results sent with every frame for a while, as a later post can replace an undelivered one. */
  outbox: { result: GameResult; left: number }[]
  /**
   * The game's own time in ms, moved on by its frame clock: what the pacing
   * of posts and animations is measured on, as a driven clock (a test's)
   * fires without the wall clock moving.
   */
  clock: number
  /** The last frame posted and when, by the game's clock and the wall's; `ack` says which one the hooks module took. */
  sent: number
  sentAt: number
  sentWall: number
  acked: number
  /** How long a post takes to be taken, on average. */
  lag: number
  /**
   * How long a flight takes to be drawn, on average, from when it went or the
   * button last went up, whichever came later: the desktop draws nothing new
   * in the pane while a button is down over it. About 40 ms in the app.
   */
  applyLag: number
  /** And before it goes: how long the last one took to work out, by the tick, and how long to put in a picture. */
  tickCost: number
  drawCost: number
  /** When the button last went up over the game, and whether one is down. */
  upAt: number
  buttonDown: boolean
  /** A click mid-flight, waiting for the button to go up before its ability's flight is posted. */
  armed: { since: number } | null
  /** The wall clock at the last tick, to tell the time between ticks. */
  wall: number
  /** The props last drawn from, less `ack`: a change is something new to show. */
  seen: string
  /** Whether the last drawing showed the aim's arc. */
  arcShown: boolean
  /** Where the pouch was in the last aiming frame posted, and when that went. */
  lastPouch: { x: number; y: number } | null
  aimPostAt: number
  /** The last flight the pane drew, by the `drawn` prop. */
  drawn: number
  /** Which laying out of a level was last posted, and when it first was: it fades in. */
  laid: number
  laidAt: number
  /** What of the world the pane's picture shows, its shape the pane's. */
  view: View
  /** On the terminal: what has sounded and is still to be told of, each from when after the first of it, when that was, and when the last was told of. */
  heard: Sounded[]
  heardAt: number
  toldAt: number
}

/** Rows the game draws above and below the playfield. */
const HUD_TOP = 1
const HUD_BOTTOM = 1
/** Above this many color runs a frame risks the drawing's size bound. */
const MAX_RUNS = 1100
/** How many frames carry a result; and on the terminal, how many posts. */
const RESEND = 30
const RETELL = 3
/** About as many ticks as a flight lasts. */
const USUAL_TICKS = 250
/** The most of a power's beginning that may be passed over, its flight having taken longer to work out than was thought. */
const MAX_SKIP = 400
/** Frames on their way at once: enough to hide the trip, few enough not to queue. */
const IN_FLIGHT = 3
/** How long a posted frame may go unshown before it is taken as lost. */
const ACK_WAIT = 300
/** The same while the sling is drawn back, when the arc must follow the pointer. */
const DRAG_IN_FLIGHT = 4
const DRAG_ACK_WAIT = 150
/**
 * While aiming, a frame at most this often, and each one glides the sling
 * over as long from where the last one left it. A pane is drawn ten times a
 * second at most: a little slower than that, every frame is drawn, and the
 * glides join up into one smooth pull.
 */
const AIM_FRAME_MS = 120
/** An ability armed this long goes anyway, the button still down. */
const ARMED_MAX_MS = 1500
/** The terminal's sounds are told of at once, and then no oftener than this. */
const HEARD_EVERY_MS = 120

/** The game's clock now, to the millisecond: its last tick and the wall's time since. */
function nowOf(inst: Instance): number {
  return inst.clock + Math.max(0, wall.now() - inst.wall)
}

/** Takes the pane's shape: what of the world its picture shows, and whether it has room for the card of what is loaded. */
function shape(inst: Instance, props: GameProps): void {
  const { W, H, view } = pictureSize(props.cols, props.rows)
  inst.view = view
  inst.game.carded = inst.vector && cardSpot(W, H, view, 'large') !== null
}

/** What is in the sling, for the card that tells of it. */
function inSling(g: Game): Hand | null {
  if (!g.loaded) return null

  return { id: g.loaded.id, pulled: g.drag !== null || Math.hypot(g.aim.x, g.aim.y) > 0.05, next: [[0, g.loaded.ability === 'none' ? 0 : 1]] }
}

// One game per mounted instance. The instance's `state` holds it too; the
// map is the first place looked, so a game survives however state is kept.
const instances = new WeakMap<object, Instance>()
let results = 0

function start(props: GameProps, surface: Parameters<ClientModule<GameProps, Local>>[1], game?: Game): Instance {
  const inst: Instance = {
    game: game ?? newGame(props.level, props.best),
    vector: props.vector,
    view: pictureSize(props.cols, props.rows).view,
    forge: props.forge,
    pending: true,
    playing: null,
    due: null,
    outbox: [],
    // (Past all that the pane was sent of a game before this one, which it may still show.)
    sent: Math.max(props.ack, props.drawn ?? 0),
    clock: 0,
    sentAt: 0,
    sentWall: 0,
    acked: props.ack,
    lag: 80,
    applyLag: 40,
    tickCost: 0.15,
    drawCost: 15,
    upAt: -1e9,
    buttonDown: false,
    armed: null,
    wall: wall.now(),
    seen: '',
    arcShown: false,
    lastPouch: null,
    aimPostAt: -1e9,
    drawn: props.drawn ?? 0,
    laid: 0,
    laidAt: 0,
    heard: [],
    heardAt: 0,
    toldAt: -1e9,
  }
  instances.set(surface, inst)
  // The desktop draws nothing new while a button is held, so letting go of
  // a drag holds the sling where it was pulled, to show it, for a click to fling.
  inst.game.holdOnRelease = inst.vector
  shape(inst, props)
  let n = 0
  const redraw = () => {
    if (!inst.vector) {
      surface.setState({ n: ++n, game: inst.game })

      return
    }
    inst.pending = true
    // The aim's arc is drawn here, under the pointer: draw it again now,
    // and once more after it, to take it away.
    if (inst.game.phase === 'aiming' || inst.arcShown) surface.setState({ n: ++n, game: inst.game })
  }

  const post = (svg: string, alt: string, anim: boolean, hand: Hand | null, cues: Sounded[], works = '') => {
    inst.sent++
    inst.sentAt = inst.clock
    inst.sentWall = wall.now()
    surface.post({ type: 'frame', seq: inst.sent, anim, svg: posted(svg), alt, place: inst.game.place, works: posted(works), hand, cues, results: told() })
  }

  const now = () => nowOf(inst)

  /** The levels finished lately, to go with a post. */
  const told = (): GameResult[] => {
    const results = inst.outbox.map(o => o.result)
    for (const o of inst.outbox) o.left--
    inst.outbox = inst.outbox.filter(o => o.left > 0)

    return results
  }

  /** Takes note of a level just finished: whether there was one. */
  const finished = (): boolean => {
    const over = inst.game.events.splice(0)
    for (const { level, score, won } of over) inst.outbox.push({ result: { id: `${wall.now().toString(36)}-${(results++).toString(36)}`, level, score, won }, left: inst.vector ? RESEND : RETELL })

    return over.length > 0
  }

  /** Runs the shot in flight to the end of its turn. */
  const work = (): Flight => {
    const began = wall.now()
    const flight = fly(inst.game, inst.view)
    if (flight.rec.ticks > 0) inst.tickCost = (wall.now() - began) / flight.rec.ticks
    setForge(inst.game, inst.forge)

    return flight
  }

  /** Posts a flight as one animation, beginning `skip` ms in. */
  const show = (flight: Flight, skip: number) => {
    const began = wall.now()
    // Its loops (bugs breathing, clouds drifting) where the frame under it has them.
    useClock(began)
    // (What was flung is what was last used up.)
    const flown = [...inst.game.consumed].at(-1)
    post(animation(flight.rec, inst.view, skip), 'The shot in flight.', true, flown === undefined ? null : { id: flown, pulled: true, next: nextOver(flight, skip) }, cuesOf(flight.rec, skip))
    inst.drawCost = wall.now() - began
    inst.playing = { seq: inst.sent, postedAt: now(), shownAt: null, ticks: flight.rec.ticks, skip, snaps: flight.snaps }
    inst.pending = false
  }

  /** Flings what is in the sling: its whole turn, from the first. */
  const launch = () => {
    // The machines, which ran on while the sling was drawn, are where they will be when it shows.
    setClock(inst.game, (wall.now() + USUAL_TICKS * inst.tickCost + inst.drawCost + inst.applyLag) / 1000)
    show(work(), 0)
  }

  /** Whether a flight can still fire its ability. */
  const ready = ({ snaps: [g] }: { snaps: Game[] }) => !!g && g.activeAbility !== 'none' && !g.abilityUsed

  /**
   * A click or space mid-flight asks for the ability. Its flight waits for
   * `release`: the desktop draws nothing new in the pane while the button
   * is down.
   */
  const arm = (): boolean => {
    const play = inst.due?.flight ?? inst.playing
    if (!play || inst.armed || !ready(play)) return false
    inst.armed = { since: now() }

    return true
  }

  /** The tick a flight will be at, to the fraction, when a picture that goes at `t` shows. (By how long flights have taken to show, alone: the posts' round trip, `lag`, runs longer than the pane takes to draw.) */
  const tickBy = (play: Playing, t: number) => (t + inst.applyLag - (play.shownAt ?? t) + play.skip) / TICK_MS

  /**
   * Once the button is up: fires the ability at the moment its flight will
   * first show, in the game as it will be then, and works that flight out.
   * The shot is where the flight on screen has it at that moment, so the new
   * one takes over without a jump, and the power is seen from its start.
   * (Fired at the click instead, its start would go by before it showed.)
   */
  const release = () => {
    const armed = inst.armed
    const play = inst.playing
    if (!armed || inst.due || !play || play.shownAt === null) return
    const t = now()
    if (inst.buttonDown && t - armed.since < ARMED_MAX_MS) return
    inst.armed = null
    // It goes once it is worked out, for as many ticks as are left, and drawn.
    const left = Math.max(0, play.ticks - tickBy(play, t))
    const from = Math.max(0, Math.floor(tickBy(play, t + left * inst.tickCost + inst.drawCost)))
    const g = play.snaps[from]
    if (!g || g.phase !== 'flying' || g.abilityUsed || !trigger(g)) return
    inst.game = g
    inst.due = { flight: work(), from }
  }

  /**
   * Posts a power's flight so that it shows where the one on screen will have
   * got to. How long it takes to work out is only ever guessed: done late, it
   * begins as far in as it is late; done early, it waits.
   */
  const takeOver = () => {
    const { due, playing: play } = inst
    if (!due || !play) return
    const skip = (tickBy(play, now() + inst.drawCost) - due.from) * TICK_MS
    if (skip < 0) return
    inst.due = null
    show(due.flight, Math.min(MAX_SKIP, skip))
  }

  /** On the terminal, where nothing is known ahead: tells of what has just sounded, and of a level finished. All in one post, as a later one takes the place of one still on its way. */
  const tell = () => {
    for (const c of gather(inst.game)) {
      if (inst.heard.length === 0) inst.heardAt = inst.clock
      inst.heard.push([inst.clock - inst.heardAt, c[1], c[2], c[3], c[4], c[5], c[6], c[7]])
    }
    finished()
    if ((inst.heard.length === 0 && inst.outbox.length === 0) || inst.clock - inst.toldAt < HEARD_EVERY_MS) return
    surface.post({ type: 'sounds', place: inst.game.place, cues: thinned(inst.heard), results: told() })
    inst.heard = []
    inst.toldAt = inst.clock
  }

  const flush = () => {
    const g = inst.game
    if (!inst.vector) return tell()
    if (g.phase === 'settling') {
      settleNow(g)
      inst.pending = true
    }
    if (g.phase === 'flying' && !inst.playing) {
      launch()

      return
    }
    // Results wait for the animation that ends in them.
    if (inst.playing) return
    if (finished()) inst.pending = true
    if (!inst.pending) return
    const now = inst.clock
    const aiming = g.phase === 'aiming' && g.loaded !== null
    if (aiming && now - inst.aimPostAt < AIM_FRAME_MS) return
    const dragging = g.drag !== null
    if (inst.sent - inst.acked >= (dragging ? DRAG_IN_FLIGHT : IN_FLIGHT)) {
      if (now - inst.sentAt < (dragging ? DRAG_ACK_WAIT : ACK_WAIT)) return
      inst.acked = inst.sent
    }
    inst.pending = false
    useClock(wall.now())
    if (inst.laid !== g.laid) {
      inst.laid = g.laid
      inst.laidAt = now
    }
    // Its beginnings are left open for the hooks module to set each time it draws the pane, which makes the picture anew.
    const { svg, alt, works } = timeless(() => vector(g, inst.view, false, aiming ? inst.lastPouch : null, AIM_FRAME_MS, now - inst.laidAt))
    post(svg, alt, false, inSling(g), thinned(gather(g)), works)
    inst.lastPouch = aiming ? pouchPosition(g) : null
    if (aiming) inst.aimPostAt = now
    // Keep posting while a result still rides along.
    if (inst.outbox.length > 0) inst.pending = true
  }

  surface.every(TICK_MS, () => {
    const w = wall.now()
    inst.clock += Math.max(w - inst.wall, TICK_MS)
    inst.wall = w
    const now = inst.clock
    release()
    takeOver()
    const play = inst.playing
    if (play) {
      // An animation the pane never said it shows is taken as showing.
      if (play.shownAt === null && now - inst.sentAt > 1500) play.shownAt = now - inst.lag
      // The live game waits at the end of the turn until the animation reaches it.
      if (play.shownAt !== null && now - play.shownAt >= play.ticks * TICK_MS - play.skip + 250) {
        inst.playing = null
        inst.due = null
        inst.armed = null
        inst.pending = true
      }
    } else {
      const dirty = tick(inst.game)
      // (The desktop's picture moves its machines itself.)
      if ((!inst.vector && idle(inst.game)) || dirty) redraw()
    }
    flush()
  })
  surface.onPointer((ev: ClientPointerEvent) => {
    if (ev.type === 'enter') return
    if (ev.type === 'leave' || ev.type === 'up') {
      inst.buttonDown = false
      inst.upAt = now()
    }
    if (ev.type === 'leave') return
    if (ev.type === 'down' && ev.button !== undefined && ev.button !== 'left') return
    if (ev.type === 'down') inst.buttonDown = true
    if (inst.playing) {
      if (ev.type === 'down') arm()

      return
    }
    const x = ev.fine?.x ?? ev.x + 0.5
    const y = ev.fine?.y ?? ev.y + 0.5
    if (pointer(inst.game, ev.type, x, (y - (inst.vector ? 0 : HUD_TOP)) * 2)) redraw()
    flush()
  })
  surface.onKey((ev: ClientKeyEvent) => {
    if (ev.ctrl || ev.meta) return
    if (inst.playing) {
      if (ev.key === ' ' || ev.key === 'space' || ev.key === 'return') arm()

      return
    }
    if (key(inst.game, ev.key)) redraw()
    flush()
  })
  if (!inst.vector) surface.setState({ n, game: inst.game })

  return inst
}

const PromptAndDestroy: ClientModule<GameProps, Local> = (props, surface) => {
  const { Box, Text } = surface.elements
  const inst = instances.get(surface) ?? start(props, surface, surface.state?.game)
  const g = inst.game
  inst.forge = props.forge
  g.best = Math.max(g.best, props.best)
  setForge(g, props.forge)

  const cols = surface.columns
  const rows = surface.rows
  if (inst.vector) {
    // The pane's shape picks what of the world its picture shows: the same
    // pick as the hooks module's, made from the same rows and columns.
    shape(inst, props)
    // A flight's clock starts when the pane has drawn it, not when it was taken.
    if ((props.drawn ?? 0) > inst.drawn) {
      inst.drawn = props.drawn ?? 0
      const play = inst.playing
      if (play && play.shownAt === null && inst.drawn >= play.seq) {
        const t = nowOf(inst)
        play.shownAt = t
        const waited = t - Math.max(play.postedAt, inst.upAt)
        inst.applyLag = Math.min(600, inst.applyLag * 0.5 + waited * 0.5)
      }
    }
    if (props.ack > inst.acked) {
      if (props.ack === inst.sent && inst.sent > 0) inst.lag = inst.lag * 0.8 + (wall.now() - inst.sentWall) * 0.2
      inst.acked = props.ack
    }
    // Something new to show (not just a frame shown): post a fresh one.
    const f = props.forge
    const seen = `${f.status}:${f.status === 'ready' ? f.item.id : f.status === 'forging' ? f.id : ''}:${props.level}:${props.best}:${props.rows}:${props.epoch}:${cols}x${rows}`
    if (seen !== inst.seen) {
      inst.seen = seen
      inst.pending = true
    }

    // The desktop makes the region as tall as what is drawn in it, so blank
    // rows hold it open over the picture: an empty box of its own measured
    // height would start at nothing and stay one row tall. Over them, the
    // aim's arc: drawn here it follows the pointer at once, where the pane's
    // own drawing waits while a button is held or the pointer streams.
    const arc = aimCells(g, props.cols, props.rows)
    inst.arcShown = arc.length > 0

    return (
      <Box flexDirection="column" position="relative" width={cols || undefined} height={props.rows}>
        {Array.from({ length: props.rows }, () => (
          <Text> </Text>
        ))}
        {arc.map(c => (
          <Box position="absolute" top={c.row} left={c.col}>
            <Text color={c.color} bold>
              {c.text}
            </Text>
          </Box>
        ))}
      </Box>
    )
  }
  if (cols === 0 || rows === 0) return <Text dimColor>Loading Prompt & Destroy...</Text>
  if (cols < 40 || rows < 10) {
    return (
      <Text color="#ffd166" wrap="wrap">
        Prompt & Destroy needs at least 40×10 cells (it has {cols}×{rows}). Widen the pane, or run Claude Code in fullscreen.
      </Text>
    )
  }

  const lines = fewer(render(g, cols, rows - HUD_TOP - HUD_BOTTOM), MAX_RUNS)

  const bugs = bugsLeft(g)
  const used = Math.max(0, g.maxShots - g.shots)
  // (Drawn after a space, in what is left of the pane's width.)
  const st = statusLine(g, true, cols - 2)

  return (
    <Box flexDirection="column" width={cols}>
      <Text wrap="truncate-end">
        <Text bold color="#ff8a3d">
          {' PROMPT & DESTROY '}
        </Text>
        <Text dimColor>│ </Text>
        <Text>
          Level {g.level}: {g.title}{' '}
        </Text>
        <Text dimColor>│ </Text>
        <Text>Shots </Text>
        <Text color="#ffd166">{'●'.repeat(Math.max(0, g.shots)) + '○'.repeat(used)} </Text>
        <Text dimColor>│ </Text>
        <Text>Bugs </Text>
        <Text color="#d68ae6">{bugs} </Text>
        <Text dimColor>│ </Text>
        <Text>Score {g.score} </Text>
        <Text dimColor>│ Best {Math.max(g.best, g.score)}</Text>
      </Text>
      {lines.map(runs => (
        <Text wrap="truncate-end">
          {runs.map(r => (
            <Text color={hexColor(r.fg)} backgroundColor={hexColor(r.bg)}>
              {'▀'.repeat(r.n)}
            </Text>
          ))}
        </Text>
      ))}
      <Text wrap="truncate-end" color={st.color}>
        {' ' + st.text}
      </Text>
    </Box>
  )
}

export default PromptAndDestroy
