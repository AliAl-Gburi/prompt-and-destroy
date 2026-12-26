// Every take is new. The same words come to the Forge many times, and left to
// itself it gives them the same answer: so it is told the takes there have
// been, and dice are rolled for the next one (its size, its mood, its era, a
// twist, and a hand of moves to look at first). The dice only lean on the
// object: the Forge drops what would make it unrecognizable.
//
// Pure: what is remembered is kept by register.tsx.

import type { Ability, Item, Trait } from '../types'
import { ABILITIES } from './forge'

/** An object as it is remembered: enough for the next one to be another. */
export type Take = { word: string; name: string; take: string; moves: Ability[]; quip: string; traits: Trait[] }

/** What was rolled for a take. */
export type Roll = { size: string; mood: string; face: string; era: string; twist: string; moves: Ability[] }

/** How many takes are remembered; the oldest go first. */
export const MAX_TAKES = 200
/** How many the Forge is told of: takes on the same thing, and the latest of the rest. */
const SAME = 6
const REST = 8
/** The moves of this many of the latest objects are not dealt again. */
const LATELY = 3
/** How many moves are dealt. */
const HAND = 8

const SIZES = [
  'tiny for what it is',
  'pocket-sized',
  'ordinary',
  'ordinary',
  'larger than life',
  'enormous for what it is',
  'long and thin',
  'short and fat',
  'top-heavy',
  'lopsided',
] as const
const MOODS = [
  'sleepy',
  'furious',
  'smug',
  'terrified',
  'lovesick',
  'bored stiff',
  'heroic',
  'suspicious of everyone',
  'giddy',
  'melodramatic',
  'worn out',
  'villainous',
  'painfully polite',
  'baffled',
  'showing off',
  'grumpy',
  'blissful',
  'nervous',
  'regal',
  'up to no good',
  'deadly serious',
  'homesick',
] as const
/** How the mood shows: left alone, the Forge puts a face on everything. */
const FACES = [
  'in a face',
  'in a face',
  'in its eyes alone',
  'in its posture, no face',
  'in its wear and tear, no face',
  'in what it carries or wears, no face',
  'in its shape and colors, no face',
  'in whoever is riding or hiding in it, no face of its own',
] as const
const ERAS = [
  'brand new',
  'Victorian',
  'prehistoric',
  '1950s diner',
  '1970s',
  '1980s arcade',
  'far future',
  'medieval',
  'ancient Egyptian',
  'space age',
  'art deco',
  'steam-powered',
  'army surplus',
  'baroque',
  'roaring twenties',
  "somebody's grandmother's",
  'pirate-age',
  'Wild West',
  'neon cyberpunk',
  'found in a shipwreck',
] as const
const TWISTS = [
  'made of an unexpected material',
  'has seen better days',
  "somebody's prized possession",
  'only half finished',
  'stuffed with something',
  'haunted',
  'home-made and proud of it',
  'badly overengineered',
  'a cheap knockoff',
  'patched up with tape',
  'in disguise',
  'covered in stickers',
  'just escaped from somewhere',
  'gift-wrapped',
  'wearing something',
  'carrying a passenger',
  'has a tiny door in it',
  'leaking',
  'gold-plated',
  'inflatable',
  'knitted',
  'halfway through turning into something else',
  'built for racing',
  'award-winning',
  'illegal in four countries',
  'overgrown with something',
  'has been in the freezer',
  'missing a part and coping',
  'two of them stuck together',
  'on wheels, or on legs, though it should not be',
] as const

/** One line of anything: quoted, with nothing in it that could end the line or the quotes. */
function quoted(s: string, max: number): string {
  return JSON.stringify(s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').slice(0, max))
}

/** The words of a prompt that name the thing: small words gone, each in the singular. */
function headWords(prompt: string): string[] {
  return prompt
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(w => w && !/^(?:an?|the|my|your|his|her|our|their|some|of|with|and|in|on|very|really)$/.test(w))
    .map(w => (w.length > 3 ? w.replace(/(?:(?<=[sxz]|ch|sh)es|(?<!s)s)$/, '') : w))
}

/** Whether two prompts name the same thing: the last word that names it is the same. */
export function sameKind(a: string, b: string): boolean {
  const x = headWords(a).at(-1)

  return x !== undefined && x === headWords(b).at(-1)
}

export function takeOf(item: Item): Take {
  return {
    word: item.prompt.slice(0, 80),
    name: item.name,
    take: item.take ?? '',
    moves: [item.ability, ...(item.second ? [item.second.ability] : [])].filter(m => m !== 'none'),
    quip: item.quip,
    traits: item.traits,
  }
}

/** The takes with this one added, the oldest dropped past the limit. */
export function remember(takes: readonly Take[], item: Item): Take[] {
  return [...takes, takeOf(item)].slice(-MAX_TAKES)
}

/** Whether a stored value is a list of takes as this version writes them. */
export function isTakes(v: unknown): v is Take[] {
  return (
    Array.isArray(v) &&
    v.every(t => {
      if (typeof t !== 'object' || t === null) return false
      const o = t as Record<string, unknown>
      const words = (x: unknown) => Array.isArray(x) && x.every(w => typeof w === 'string')

      return ['word', 'name', 'take', 'quip'].every(k => typeof o[k] === 'string') && words(o.moves) && words(o.traits)
    })
  )
}

function pickOf<T>(list: readonly T[], roll: () => number): T {
  return list[Math.min(list.length - 1, Math.floor(roll() * list.length))]!
}

/** What is rolled for a take on `prompt`, after those there have been. */
export function rollFor(prompt: string, takes: readonly Take[], roll: () => number = Math.random): Roll {
  const lately = new Set(takes.slice(-LATELY).flatMap(t => t.moves))
  for (const t of takes.filter(t => sameKind(t.word, prompt)).slice(-LATELY)) for (const m of t.moves) lately.add(m)
  const left = ABILITIES.filter(m => !lately.has(m))
  const moves: Ability[] = []
  while (moves.length < HAND && left.length > 0) moves.push(left.splice(Math.min(left.length - 1, Math.floor(roll() * left.length)), 1)[0]!)

  return { size: pickOf(SIZES, roll), mood: pickOf(MOODS, roll), face: pickOf(FACES, roll), era: pickOf(ERAS, roll), twist: pickOf(TWISTS, roll), moves }
}

function lineOf(t: Take): string {
  const moves = t.moves.map(m => `"${m}"`).join(' then ')

  return `- ${[quoted(t.name, 24), t.take ? quoted(t.take, 90) : '', moves, t.quip ? quoted(t.quip, 60) : ''].filter(Boolean).join('; ')}`
}

/** What the Forge is told besides the object: the takes before, and what was rolled for this one. */
export function takeNotes(prompt: string, takes: readonly Take[], roll?: Roll): string {
  const same = takes.filter(t => sameKind(t.word, prompt)).slice(-SAME)
  const rest = takes.filter(t => !same.includes(t)).slice(-REST)
  const parts: string[] = []
  if (same.length > 0) parts.push(`Takes on this very thing so far (make another altogether):\n${same.map(lineOf).join('\n')}`)
  if (rest.length > 0) parts.push(`Forged lately (other powers, other jokes, please):\n${rest.map(lineOf).join('\n')}`)
  if (roll) {
    parts.push(
      `Rolled for this take (lean on these where they fit the object, drop any that would make it unrecognizable): size: ${roll.size}; mood: ${roll.mood}, shown ${roll.face}; era: ${roll.era}; twist: ${roll.twist}\n` +
        `Moves dealt for it (look at these first): ${roll.moves.map(m => `"${m}"`).join(', ')}`,
    )
  }

  return parts.join('\n')
}
