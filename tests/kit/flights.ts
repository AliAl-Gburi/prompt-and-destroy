// A level's flights as the desktop gets them: posted, then put over the place they are in.
import { expect } from 'claude-code/testing'

import { fire, newGame, setForge, settleNow, tick, trigger } from '../../hooks/engine'
import { sanitizeArt } from '../../hooks/forge'
import { fly } from '../../hooks/replay'
import { cuesOf } from '../../hooks/sound'
import { animation, dress, pictureSize, posted, postedLength, received, vector } from '../../hooks/vector'
import { PANEL } from './panel'
import { seeded } from './world'

/** The most characters an `Svg` may have, and a post of the Client's, whole. */
const SOURCE = 131_072
const POST = 100_000

/** A drawing about as long as the Forge's are, `w` by `h` meters: gradients, outlines, things that move. */
function drawing(w: number, h: number, color: string): string {
  const [W, H] = [w * 100, h * 100]
  const at = (i: number, k: number) => ((i * 37 + k * 53) % 97) / 97
  let body = ''
  for (let i = 0; i < 34; i++) {
    const [x, y, r] = [at(i, 1) * W, at(i, 2) * H, 3 + at(i, 3) * W * 0.14]
    body += `<path d="M${x.toFixed(1)} ${y.toFixed(1)}q${r.toFixed(1)} ${(-r).toFixed(1)} ${(2 * r).toFixed(1)} 0t${r.toFixed(1)} ${(r * 0.7).toFixed(1)}z" fill="${i % 3 ? 'url(#g)' : color}" stroke="#1b1b2b" stroke-width="2"/>`
  }

  return sanitizeArt(
    `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="${color}"/></linearGradient></defs>${body}<circle cx="${W / 2}" cy="${H / 2}" r="6" fill="#fff"><animate attributeName="r" values="6;8;6" dur="1s" repeatCount="indefinite"/></circle></svg>`,
    color,
    w,
    h,
  )
}

/** Three of the panel's objects flung at level `n`, clicked twice: every flight fits a post, and dressed, a picture, each thing it points at in it once. */
export function fits(n: number): void {
  const items = Object.values(PANEL)
  const views = [pictureSize(96, 40).view, pictureSize(160, 24).view]
  for (let k = 0; k < 3; k++) {
    const base = items[(n + k * 2) % items.length]!
    const item = { ...base, art: drawing(base.width, base.height, base.color) }
    expect(item.art.length).toBeGreaterThan(2500)
    seeded(() => {
      const g = newGame(n, 0)
      settleNow(g)
      setForge(g, { status: 'ready', item, note: null })
      const view = views[k % 2]!
      const before = vector(g, view)
      const frame = JSON.stringify({ type: 'frame', seq: 999, anim: false, svg: posted(before.svg), alt: before.alt, place: g.place, works: posted(before.works), results: [] })
      expect(frame.length < POST ? '' : `level ${n}: a frame of ${frame.length}`).toBe('')
      g.phase = 'aiming'
      g.aim = k ? { x: 2.1, y: 1.1 } : { x: 1.7, y: 1.6 }
      expect(fire(g)).toBe(true)
      for (let t = 0; t < 30; t++) {
        if (t === 12 || t === 26) trigger(g)
        tick(g)
      }
      const { rec } = fly(g)
      const svg = animation(rec, view)
      const post = JSON.stringify({ type: 'frame', seq: 999, anim: true, svg: posted(svg), alt: 'The shot in flight.', place: rec.place, works: '', cues: cuesOf(rec), results: [] })
      expect(post.length < POST ? '' : `level ${n}, ${item.id}: a flight of ${post.length}`).toBe('')
      expect(postedLength(svg) <= 95_000 ? '' : `level ${n}, ${item.id}: ${postedLength(svg)} posted`).toBe('')
      const whole = dress(received(posted(svg)), view, rec.place, 5000)
      expect(whole.length <= SOURCE ? '' : `level ${n}, ${item.id}: ${whole.length} dressed`).toBe('')
      const ids = [...whole.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]!)
      const twice = ids.filter((id, i) => ids.indexOf(id) !== i)
      const lost = [...whole.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)].map(m => (m[1] ?? m[2])!).filter(id => !ids.includes(id))
      expect({ n, item: item.id, twice, lost: [...new Set(lost)] }).toEqual({ n, item: item.id, twice: [], lost: [] })
    }, n * 97 + k)
  }
}
