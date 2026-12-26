// A small reading of SMIL, for the little of it the game draws with: where an
// element of a picture is so many seconds after the picture began.

type El = { name: string; attrs: Record<string, string>; kids: El[]; up: El | null }
/** What takes a point of an element's to the picture: x' = a x + c y + e, y' = b x + d y + f. */
type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number]

function parse(markup: string): El {
  const root: El = { name: '', attrs: {}, kids: [], up: null }
  let at = root
  for (const m of markup.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    if (m[1]) {
      at = at.up!
      continue
    }
    const el: El = { name: m[2]!, attrs: Object.fromEntries([...m[3]!.matchAll(/([\w:-]+)="([^"]*)"/g)].map(a => [a[1]!, a[2]!])), kids: [], up: at }
    at.kids.push(el)
    if (!m[4]) at = el
  }

  return root
}

const numbers = (s: string) => s.trim().split(/[\s,]+/).map(Number)

/** An ease from 0 to 1 along a cubic Bézier, as `keySplines` gives it. */
function eased(spline: number[], x: number): number {
  const [x1, y1, x2, y2] = spline as [number, number, number, number]
  const along = (p: number, q: number, t: number) => 3 * p * t * (1 - t) ** 2 + 3 * q * t * t * (1 - t) + t ** 3
  let [lo, hi] = [0, 1]
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (along(x1, x2, mid) < x) lo = mid
    else hi = mid
  }

  return along(y1, y2, lo)
}

/** An animation's value `t` seconds after its picture began. */
function valueAt(a: Record<string, string>, t: number): number[] {
  const values = a.values!.split(';').map(numbers)
  const dur = parseFloat(a.dur!)
  const run = (t - parseFloat(a.begin ?? '0')) / dur
  const u = a.repeatCount === 'indefinite' ? run - Math.floor(run) : Math.min(1, Math.max(0, run))
  const times = a.keyTimes ? a.keyTimes.split(';').map(Number) : values.map((_, i) => i / (values.length - 1))
  let i = 0
  while (i < times.length - 2 && u >= times[i + 1]!) i++
  let k = (u - times[i]!) / (times[i + 1]! - times[i]!)
  if (a.calcMode === 'spline') k = eased(numbers(a.keySplines!.split(';')[i]!), k)

  return values[i]!.map((v, j) => v + (values[i + 1]![j]! - v) * k)
}

function matrixOf(type: string, v: number[]): Matrix {
  if (type === 'translate') return [1, 0, 0, 1, v[0]!, v[1] ?? 0]
  if (type === 'scale') return [v[0]!, 0, 0, v[1] ?? v[0]!, 0, 0]
  const r = (v[0]! * Math.PI) / 180
  const [c, s] = [Math.cos(r), Math.sin(r)]
  const [x, y] = [v[1] ?? 0, v[2] ?? 0]

  return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y]
}

const times = (p: Matrix, q: Matrix): Matrix => [
  p[0] * q[0] + p[2] * q[1],
  p[1] * q[0] + p[3] * q[1],
  p[0] * q[2] + p[2] * q[3],
  p[1] * q[2] + p[3] * q[3],
  p[0] * q[4] + p[2] * q[5] + p[4],
  p[1] * q[4] + p[3] * q[5] + p[5],
]

function moved(el: El, t: number): Matrix {
  const live = el.kids.find(k => k.name === 'animateTransform')
  if (live) return matrixOf(live.attrs.type!, valueAt(live.attrs, t))
  let m: Matrix = [1, 0, 0, 1, 0, 0]
  for (const p of (el.attrs.transform ?? '').matchAll(/(\w+)\(([^)]*)\)/g)) m = times(m, matrixOf(p[1]!, numbers(p[2]!)))

  return m
}

/** Where the element of this id is (or, for `#id`, what wears that), in the picture's pixels, and how far round it is turned (radians, clockwise), `t` seconds after the picture began. */
export function whereIs(markup: string, id: string, t: number): { x: number; y: number; a: number } {
  const find = (el: El): El | null | undefined => (el.attrs.id === id ? el : el.attrs.href === id ? el.up : el.kids.map(find).find(Boolean))
  let el: El | null | undefined = find(parse(markup))
  if (!el) throw new Error(`no ${id} in the picture`)
  let m: Matrix = [1, 0, 0, 1, 0, 0]
  for (; el; el = el.up) m = times(moved(el, t), m)

  return { x: m[4], y: m[5], a: Math.atan2(m[1], m[0]) }
}
