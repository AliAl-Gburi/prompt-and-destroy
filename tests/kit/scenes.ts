// Scenes for tests that need something standing: numbered as the levels were
// that they once made, and kept as they were, whatever becomes of the levels.
import { block, bug, crag, critter, slope, sandbox, type Body, type BlockMaterial, type Game } from '../../hooks/engine'
import { heap, room } from '../../hooks/levels'

/**
 * A bunker: two thick walls, a bug sheltering between them and a heavy roof
 * across. Hard to knock down; easier to burn, shock, eat away or lob into from
 * above once the roof is off. Answers the roof's top.
 */
function bunker(g: Game, cx: number, bottom: number, w: number, h: number, roof: BlockMaterial = 'stone', wall: BlockMaterial = 'stone', who: string | null = 'bug'): number {
  block(g, wall, cx - w / 2 + 0.35, bottom, 0.7, h)
  block(g, wall, cx + w / 2 - 0.35, bottom, 0.7, h)
  if (who) critter(g, who, cx, bottom)
  block(g, roof, cx, bottom + h, w + 0.3, 0.4)

  return bottom + h + 0.4
}

/**
 * A room whose slab reaches `reach` past each post, a bug perched on either
 * end: knock one post and the slab tips both off. Answers the slab's top.
 */
function overhang(g: Game, cx: number, bottom: number, w: number, h: number, mat: BlockMaterial, reach: number, slab: BlockMaterial = mat): number {
  block(g, mat, cx - w / 2 + 0.2, bottom, 0.4, h)
  block(g, mat, cx + w / 2 - 0.2, bottom, 0.4, h)
  bug(g, cx, bottom)
  block(g, slab, cx, bottom + h, w + reach * 2, 0.3)
  const top = bottom + h + 0.3
  bug(g, cx - w / 2 - reach + 0.5, top)
  bug(g, cx + w / 2 + reach - 0.5, top)

  return top
}

const SCENES: Record<number, (g: Game) => void> = {
  // Squash the bugs.
  1: g => {
    bug(g, 16, 0)
    const top = room(g, 16, 0, 2.6, 1.6, 'wood')
    bug(g, 16, top)
  },
  // Glass houses.
  2: g => {
    bug(g, 14.5, 0)
    let top = room(g, 14.5, 0, 2.4, 1.5, 'wood')
    bug(g, 14.5, top)
    top = room(g, 14.5, top, 2.4, 1.4, 'glass')
    bug(g, 20, 0)
    top = room(g, 20, 0, 2.8, 1.8, 'glass', 'wood')
    bug(g, 20, top)
  },
  // The stone keep.
  3: g => {
    bug(g, 15, 0)
    room(g, 15, 0, 2.4, 1.4, 'stone', 'wood')
    let top = bunker(g, 19.5, 0, 3, 1.2)
    bug(g, 19.5, top)
    top = room(g, 19.5, top, 2.2, 1.3, 'wood')
    bug(g, 19.5, top)
    bug(g, 23.6, 0)
    room(g, 23.6, 0, 1.8, 1.2, 'glass')
  },
  // The timber tower.
  4: g => {
    bug(g, 14, 0)
    room(g, 14, 0, 2, 1.3, 'wood')
    let top = overhang(g, 18.5, 0, 2.6, 1.4, 'wood', 0.7)
    top = room(g, 18.5, top, 2.4, 1.3, 'wood')
    bug(g, 18.5, top)
    top = room(g, 18.5, top, 2, 1.2, 'wood', 'glass')
    bug(g, 18.5, top)
    top = bunker(g, 23.2, 0, 2.2, 1.1, 'wood')
  },
  // The citadel.
  5: g => {
    bug(g, 13.6, 0)
    let top = room(g, 13.6, 0, 1.8, 2.2, 'glass', 'wood')
    bug(g, 13.6, top)
    top = heap(g, 18, 4, 0.9, row => (row === 0 ? 'stone' : row % 2 ? 'wood' : 'glass'))
    bug(g, 18, top)
    top = bunker(g, 22.6, 0, 2.6, 1.2, 'glass')
    top = room(g, 22.6, top, 2.2, 1.2, 'wood')
    bug(g, 22.6, top)
  },
  // The steel cage.
  6: g => {
    bug(g, 14.5, 0)
    let top = room(g, 14.5, 0, 2.2, 1.3, 'wood')
    bug(g, 14.5, top)
    bug(g, 19, 0)
    top = room(g, 19, 0, 2.6, 1.5, 'metal')
    bug(g, 19, top)
    bug(g, 23.4, 0)
    room(g, 23.4, 0, 1.8, 1.2, 'glass', 'metal')
  },
  // The bunker line.
  7: g => {
    let top = bunker(g, 14.2, 0, 2.6, 1.2, 'concrete', 'concrete')
    bug(g, 14.2, top)
    top = bunker(g, 18.8, 0, 2.8, 1.3, 'metal', 'concrete')
    top = room(g, 18.8, top, 2.2, 1.2, 'wood')
    bug(g, 18.8, top)
    bug(g, 23.2, 0)
    top = room(g, 23.2, 0, 2, 1.4, 'concrete', 'wood')
    bug(g, 23.2, top)
  },
  // Iron shells.
  8: g => {
    critter(g, 'ironback', 13.4, 0)
    let top = room(g, 13.4, 0, 2.2, 1.3, 'wood')
    bug(g, 13.4, top)
    block(g, 'metal', 18.6, 0, 3.4, 0.25)
    critter(g, 'ironback', 18, 0.25)
    critter(g, 'ironback', 19.2, 0.25)
    top = room(g, 18.6, 0.25, 3.4, 1.3, 'wood')
    bug(g, 18.6, top)
    crag(g, 23.6, 0, 1.6, 1.8)
    critter(g, 'ironback', 23.6, 1.8)
  },
  // Wings.
  11: g => {
    bug(g, 13.99, 0)
    let top = room(g, 13.99, 0, 2.48, 1.14, 'wood')
    bug(g, 13.99, top)
    top = room(g, 13.99, top, 2.23, 1.52, 'metal')
    bug(g, 13.99, top)
    top = room(g, 13.99, top, 1.98, 1.31, 'concrete')
    bug(g, 13.99, top)
    bug(g, 17.46, 0)
    top = room(g, 17.46, 0, 2.46, 1.16, 'concrete')
    bug(g, 17.46, top)
    top = room(g, 17.46, top, 2.21, 1.13, 'concrete')
    bug(g, 17.46, top)
    room(g, 17.46, top, 1.96, 1.13, 'metal')
    bug(g, 21.92, 0)
    top = room(g, 21.92, 0, 2.6, 1.51, 'metal')
    bug(g, 21.92, top)
    top = room(g, 21.92, top, 2.35, 1.47, 'concrete')
    bug(g, 21.92, top)
    room(g, 21.92, top, 2.1, 1.26, 'concrete')
    critter(g, 'flutter', 12.6, 6.6, { away: 16.6 })
    critter(g, 'flutter', 23.6, 5.9, { away: 18.6 })
  },
  // Cliffside.
  23: g => {
    slope(g, 11.6, 14.6, 1.6, 'right')
    crag(g, 17.3, 0, 5.4, 1.6)
    bug(g, 16.1, 1.6)
    let top = room(g, 16.1, 1.6, 2, 1.3, 'wood')
    critter(g, 'springer', 16.1, top)
    critter(g, 'ironback', 19, 1.6)
    crag(g, 24, 0, 2.6, 3.2)
    bug(g, 23.4, 3.2)
    top = room(g, 23.4, 3.2, 1.8, 1.2, 'glass')
    critter(g, 'cinder', 24.8, 3.2)
    critter(g, 'flutter', 20.6, 5.4, { away: 23.2 })
    critter(g, 'flutter', 12.6, 3.6, { away: 15 })
  },
  // The Queen.
  24: g => {
    slope(g, 13.2, 15.4, 1, 'right')
    crag(g, 19.6, 0, 8.4, 1)
    critter(g, 'queen', 19.6, 1)
    let top = room(g, 19.6, 1, 4.4, 1.8, 'wood')
    top = room(g, 19.6, top, 2.6, 1.2, 'wood', 'stone')
    critter(g, 'grub', 19.1, top - 1.5)
    critter(g, 'grub', 20.1, top - 1.5)
    bug(g, 12, 0)
    room(g, 12, 0, 1.8, 1.2, 'glass')
    critter(g, 'flutter', 23, 4.8, { away: 25 })
  },
}

/** A game with scene `n` in it, settled, and shots enough to try things in it. */
export function scene(n: number, _best = 0): Game {
  return sandbox(SCENES[n]!, 4)
}
