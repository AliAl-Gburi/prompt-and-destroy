# Prompt & Destroy 1.0: the idea you type should matter

Approved 2026-12-22. This is the short design, written down as it was agreed.

## Why

Today four objects win every level and most ideas are a worse cannonball. A
sock, a cat or an umbrella is never the right answer to anything, and three
cats in a row come out the same orange cat. The fun of naming anything at all
wears off once every name plays the same.

The aim is a game where a silly object can beat a heavy one, because of what
it is.

## Goals

- Every forged object is its own: different each time, drawn like a finished
  asset, with properties that show up in play.
- Levels ask questions that weight does not answer.
- The whole game looks, moves and sounds finished.

## Non-goals

- No new bug kinds. The ones in the unreleased 0.9.0 work stay as they are.
- No level editor, no sharing of objects, no multiplayer.
- No other model. The Forge runs on Sonnet 5.6.

## What would make it a failure

- Rules about particular objects. Nothing is decided by an object's name: the
  Forge rates numbers, and general laws act on them.
- The Forge knowing the level. It never sees it, so the idea has to be the
  player's.
- A lock with one key. Every barrier has at least three ways through, and
  plain force is not one of them.
- Prettier, but laggy.

## What it does

1. **A richer Forge.** Sonnet 5.6, about 20 seconds an object, drawn live in
   front of the player. Name and powers show within the first few seconds.
2. **Every object its own.** The game remembers what has been forged, and
   rolls a mood, a size, an era and a twist for each new one.
3. **More than material.** The Forge also rates how loud and how bright a
   thing is, how much wind it catches, whether bugs chase it or flee it, what
   it does after landing, and what it turns into when heated, soaked, frozen or
   shocked.
4. **Two powers to click** instead of one.
5. **A sky full of things that change the shot:** fire rings, waterfalls,
   frost and spark rings, fans, portals.
6. **Barriers that act:** swinging weights, blades and crushers to time a shot
   against; webs, slime, thorns, crystal and force fields; gates that open to
   weight, light, noise or a spark.
7. **Levels rebuilt across six places,** each with its own scenery, machines
   and bugs. They replace the 24 levels of the 0.9.0 work.
8. **Sound,** with a switch to turn it off.

## Constraints

- A mod for Claude Code: a hooks module, a pane, and a client module that must
  stay pure. No dependencies.
- The desktop refuses a client post over 100,000 characters of JSON, and an
  `Svg` source over 131,072. It strips scripts, images and foreign objects.
- A pane redraw rebuilds everything but interactive `Svg`s that did not change.
- The game keeps working in the terminal, drawn in half blocks.
- Progress a player already has must not break the game.

## Approaches

**How long to draw.** Twenty seconds for a rich, animated drawing shown as it
is made, or a few seconds for a flat one. Picked: twenty seconds, live. It
costs roughly three cents an object instead of one.

**How objects come to behave differently.** Scripts chosen by the Forge for
each object, or numbers that general laws act on. Picked: numbers and laws.
Scripts would be funnier the first time, but two objects could not meet in a
way nobody wrote.

**What to do with the levels.** Add new pieces to the 24 there are, or rebuild.
Picked: rebuild. The old ones were laid out so that a hard throw works.

## Decided along the way

- The first click fires the first power, the second click the second.
- Machines run on a clock that keeps going while the player aims, so a shot can
  be timed against them.
- Sky gates act on whatever passes, bugs and debris too, not just the shot.
- The scenery and the object's own drawing are put into a flight after the
  post, which leaves the post for what moves.

## Left to the builder

Exact numbers, the look of each place, how many levels a place has, which
sounds, and how the card is laid out.

## Done when

- The sock, the cat and the umbrella are each the best pick on some level.
- A rock is the best pick nowhere past the first levels.
- Each barrier has three ways through that are not force, shown by a test.
- Three forges of the same word are three different things.
- The full test suite, the type check and `claude plugin validate` pass.
