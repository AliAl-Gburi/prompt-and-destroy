// The game's surface module run by hand: its frame clock, its pointer and its
// keys, and a pane that draws what it posts a little after it went; all of it
// on a clock of the test's own, which the game's wall clock goes by too.
import PromptAndDestroy from '../../hooks/game'
import { wall, type Game } from '../../hooks/engine'
import type { GameMessage, GameProps } from '../../types'

/** What was posted, when it went, and when the pane drew it (null: not yet). */
export type Post = { at: number; drawn: number | null; data: GameMessage }

type Surface = Parameters<typeof PromptAndDestroy>[1]

export function desk(over: Partial<GameProps>, { game, apply = 40 }: { game?: Game; apply?: number } = {}) {
  const real = wall.now
  let t = 1_000_000
  wall.now = () => t
  let props: GameProps = { forge: { status: 'idle' }, level: 1, best: 0, vector: true, cols: 100, rows: 28, epoch: 1, ack: 0, drawn: 0, ...over }
  let frame = () => {}
  let point = (_: unknown) => {}
  let press = (_: unknown) => {}
  let next = 0
  const posts: Post[] = []
  const element = (name: string) => (p: unknown) => ({ name, p })
  const surface = {
    elements: Object.fromEntries(['Box', 'Text', 'Button', 'Input', 'Select', 'Link', 'Code', 'Markdown'].map(n => [n, element(n)])),
    state: game ? { n: 0, game } : undefined,
    columns: props.cols,
    rows: props.rows + 1,
    beneath: [],
    isWindowFocused: true,
    isMotionReduced: false,
    every: (ms: number, fn: () => void) => {
      next = t + ms
      frame = fn

      return () => {}
    },
    onPointer: (fn: typeof point) => ((point = fn), () => {}),
    onKey: (fn: typeof press) => ((press = fn), () => {}),
    post: (data: GameMessage) => void posts.push({ at: t, drawn: null, data }),
    setState: () => {},
  } as unknown as Surface
  const draw = (now: Partial<GameProps> = {}) => {
    props = { ...props, ...now }
    PromptAndDestroy(props, surface)
  }
  /** What the pane has had time to draw is drawn, and the game told so. */
  const show = () => {
    for (const p of posts) {
      if (p.drawn !== null || p.data.type !== 'frame' || t < p.at + apply) continue
      p.drawn = t
      draw({ ack: p.data.seq, ...(p.data.anim ? { drawn: p.data.seq } : {}) })
    }
  }
  draw()

  return {
    posts,
    draw,
    /** The time by this clock, in ms. */
    now: () => t,
    /** Lets time go by while the game is at work: its clock ticks once that is over. */
    spend: (ms: number) => void (t += ms),
    key: (k: string) => press({ key: k }),
    click: (x = 60, y = 10) => {
      point({ type: 'down', x, y, button: 'left' })
      point({ type: 'up', x, y, button: 'left' })
    },
    /** So many ms go by. */
    pass: (ms: number) => {
      const end = t + ms
      while (t < end) {
        t++
        show()
        if (t < next) continue
        next = t + 40
        frame()
      }
    },
    /** Puts the real clock back. */
    done: () => void (wall.now = real),
  }
}
