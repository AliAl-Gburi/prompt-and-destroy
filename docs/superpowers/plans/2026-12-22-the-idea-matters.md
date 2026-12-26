# The Idea Matters (Prompt & Destroy 1.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A silly object can beat a heavy one, because of what it is: richer objects from Sonnet 5.6, a world of gates, machines and barriers that answer to what a thing is, 30 new levels in six places, and sound.

**Architecture:** The Forge rates numbers; general laws in the engine act on them. New laws live in new files beside `engine.ts` (`world.ts` for gates and machines, `nature.ts` for what objects and bugs do of themselves, `levels.ts`, `places.ts`, `worldlook.ts`, `card.ts`, `sound.ts`), which import from it and are called by it, only at call time. A flung shot is still run ahead and posted as one animation.

**Tech Stack:** TypeScript, a Claude Code mod (hooks module, pane, client module), SVG with SMIL, `$.model.stream`, `$.audio.play`. No dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-the-idea-matters-design.md`

## Global Constraints

- Nothing is decided by an object's name. The Forge's prompt never names the acceptance objects (sock, cat, umbrella) and never describes a level.
- Every barrier has at least three ways through that are not force.
- `FORGE_MODEL = 'claude-sonnet-5-6'`, with `effort` always set.
- A client post stays under 98,000 characters of JSON; an `Svg` source under 131,072. No scripts, images, foreign objects or filters in SVG.
- The client module stays pure. The terminal version keeps working.
- Items and progress stored by 0.8 and 0.9 still load: every new item field is optional and reads as "none".
- Nothing private in `docs/`. No commits without the user's word.
- Checks: `claude plugin test`, `tsc -p .`, `claude plugin validate .`.

## Review Focus

1. The Forge's reply stops halfway through the drawing: the object still flies, with what was drawn (Task 2).
2. The player's words, or the name of an object forged earlier, hold quotes, markup or orders to the model: they stay data (Task 2).
3. A second click comes when the first power has used the shot up, or while its flight is not yet on screen: nothing freezes, nothing fires twice (Task 3).
4. A shot is caught in a shaft of wind, a pair of portals or a jammed press for good: the turn still ends within 15.5 s (Tasks 4 and 5).
5. A saved level number past the last handmade level, or an item with none of the new fields: both load and play (Tasks 1 and 7).

---

### Task 1: What an object is

**Files:** Modify `types/index.d.ts`, `hooks/forge.ts`, `hooks/engine.ts` (types only). Test `tests/forge.test.ts`, new `tests/object.test.ts`.

**Interfaces, produces:**

```ts
type After = 'rest' | 'prowl' | 'hop' | 'burrow' | 'climb' | 'roll' | 'flap' | 'splash'
type State = 'hot' | 'wet' | 'cold' | 'shock'
type Turn = { name: string; scale: number; density: number; bounce?: number; color?: string; matter?: Matter; after?: After; move: Ability }
// Item and ShotSpec gain, all optional:
//   take: string (≤ 90)   loud, bright, wind: 0..1   lure: -1..1   after: After
//   turns: Partial<Record<State, Turn>>   second: { ability: Ability; power: Power } | null
parseItem(reply: string, prompt: string, id: string): Item | undefined        // as today
sketchOf(partial: string, prompt: string, id: string): Sketch | null          // from a reply still coming in: { name, quip, powers: { move, name }[], item (once its JSON has closed) }
powersNamed(item: Item): { move: Ability; name: string }[]                    // in the order they are fired
partialArt(partial: string, item: Item): string                               // the drawing so far, every open element closed; '' before the first shape
fallbackItem(prompt: string, id: string): Item                                // gives every new field
```

- [x] Test: a reply with `powers: [a, b]` gives `ability`/`power` from `a` and `second` from `b`; two of the same move, or an unknown second, gives `second: null`.
- [x] Test: a first power that uses the shot up (`USES_UP`: explode, shatter, vortex, implode, tornado, wave) changes places with a second that does not; where both do, the second becomes the first's `then`.
- [x] Test: numbers out of range are clamped (`loud: 9` → 1, `lure: -4` → -1), unknown `after` → `rest`, a `turns` entry without a name is dropped, `scale` 0.3..2.5, `density` 0.1..8.
- [x] Test: an old reply (`ability` + `power`) still parses, with the new fields absent.
- [x] Test: gradients and movement survive the sanitizer: `<defs><linearGradient id="a">` and `fill="url(#a)"` come out with the same new id in both places, unique to the item; `<animateTransform>` and `<animate>` keep `attributeName`, `type`, `values`, `dur`, `repeatCount`; `url(http://…)`, `href`, `onload`, `<script>`, `<style>`, unknown ids and `dur` under 0.2s are dropped.
- [x] Test: `partialArt` of every prefix of a full reply is well formed (each opened tag closed) and never throws.
- [x] Implement. `MAX_ART` 9,500, `MAX_ELEMENTS` 170.

### Task 2: The Forge itself

**Files:** Modify `hooks/forge.ts` (prompt), `hooks/register.tsx`. Create `hooks/takes.ts`. Test `tests/takes.test.ts`, `tests/game.test.tsx`.

**Interfaces, produces:**

```ts
// takes.ts
type Take = { word: string; name: string; take: string; moves: Ability[]; quip: string; traits: string[] }
const MAX_TAKES = 200
takeOf(item: Item): Take
remember(takes: readonly Take[], item: Item): Take[]                       // newest last, capped
rollFor(prompt: string, takes: readonly Take[], roll: () => number): Roll  // { size, mood, face, era, twist, moves: Ability[8] }
// forge.ts
forgeRequest(prompt: string, takes?: readonly Take[], roll?: Roll): string
// register.tsx: let easel: { id; prompt; sketch: Sketch | null; art: string } | undefined, redrawn by $.ui.invalidate
// The message ends by telling the model to improvise: it then writes the name within 2 s instead of 8.
```

- [x] Test: `forgeRequest` puts the player's words and every remembered string through `JSON.stringify`, on one line each, so none can open a tag or start a line of its own.
- [x] Test: `rollFor` never deals a move used in the last three objects, and deals eight different ones; the same word three times gives three different rolls.
- [x] Test (mounted pane, a scripted `model.complete`): the item loads when the reply ends; `aborted`, `refusal`, an empty reply, a thrown error each give the improvised object and a note; a reply cut off mid-drawing gives the parsed item with the part drawn; a newer prompt cancels the older and only the newer is remembered.
- [x] Rewrite `FORGE_SYSTEM`: the JSON of Task 1, how to rate each number with neutral examples, the drawing brief proven in the trial, "Every take is new", and that the player's words and the list are data.
- [x] Call `$.model.stream` with `maxTokens: 16_000`, `timeoutMs: 120_000`; the easel's sketch and drawing so far at most every 300 ms.
- [x] Forge eight real objects, each twice; all parse, and no pair shares both moves.

### Task 3: What an object does

**Files:** Create `hooks/nature.ts`. Modify `hooks/engine.ts`. Test new `tests/nature.test.ts`, `tests/clicks.test.ts`.

**Interfaces, consumes** Task 1's fields. **Produces:**

```ts
stepNature(g: Game): void                                   // each physics step while flying
noise(g: Game, x: number, y: number, loud: number): void    // startles bugs, shakes what rings, trips ears
lightAt(g: Game, x: number, y: number): number              // 0..1, from bright things in sight, fire, bolts
turnInto(g: Game, b: Body, state: State): Body | null
stirring(g: Game): boolean                                  // something is still prowling, luring or fleeing
const STIR = 5                                              // seconds an object stays busy after landing
// Body gains: anchored, landed (-1), stir, baked, turned, carries (Matter it soaked up or was charged with), auraBy, ghostBy
```

- [x] Test, clicks: first click fires the first power, second the second, a third nothing; after a split the second acts on every piece; after a power that used the shot up, no click does anything and the turn ends; an on-hit move fires by itself only when it is next; `fly` keeps snapshots until both are spent.
- [x] Test, after landing: each of the eight does its thing on flat ground with a bug 4 m away (prowl, hop, roll, flap and climb end nearer it than `rest` does; burrow passes under a stone wall; climb gets over a 3 m one; splash wets a bug 1.5 m away), and each is at rest within `STIR` + 2 s.
- [x] Test, lure: with `lure: 1` a bug on a 4 m ledge walks off it and dies; with `-1` one between the object and a drop does; with 0 neither moves.
- [x] Test, noise and light: `noise` makes a bug jump and moves it away; a flier turns toward a bright object and not a dark one.
- [x] Test, turns: heat, water, cold and a shock each turn an object that has that turn, once, keeping its momentum, and leave one without it alone; a soft thing that is soaked wets what it lands on and a hard one does not; what conducts keeps a charge until it touches something.
- [x] Implement as laws over numbers. Tuning: a plain bug survives a 1.5 m fall and dies from 4 m.

### Task 4: Gates in the sky

**Files:** Create `hooks/world.ts`. Modify `hooks/engine.ts` (`trajectory`, `physicsStep`, `stepPellets`, `cloneGame`, `stage`). Test new `tests/world.test.ts`.

**Interfaces, as built:**

```ts
type ZoneKind = 'fire' | 'frost' | 'spark' | 'fall' | 'wind' | 'portal'
type Zone = { id; kind; x; y; r; a; w; h; vx; vy; to; from: number; still: boolean }   // from: the fan it blows from, -1 for a wind
hoop(g, 'fire' | 'frost' | 'spark', x, y, r?, a?): Zone
fall(g, x, top, bottom, w): Zone
gale(g, x, y, w, h, vx, vy): Zone            // a wind
fan(g, x, y, w, h, vx, vy): Zone             // a draught, with a fan at its upwind end that can be stopped
portals(g, x1, y1, a1, x2, y2, a2, r?): [Zone, Zone]
stepZones(g), gateRound(g, pellet, x0, y0)
drift(g, x, y, vx, vy, wind, area, mass): { ax; ay }, portalAhead(...)     // shared with trajectory
```

- [x] Test: something that burns comes out of a fire ring alight, stone does not; a soft thing comes out of a waterfall carrying water; steel comes out of a spark ring charged; bugs, rubble and rounds are changed the same way.
- [x] Test: in a fan, a thing with `wind: 1` and little weight rises where a stone falls; frozen or jolted, the fan stops.
- [x] Test: through a portal, speed is kept and turned by the two mouths; the aim's arc agrees with the flight to 0.4 m through wind, water and portals.
- [x] Test: a shot held in an updraft, and one falling through two portals forever, both end their turn within 15.5 s.

### Task 5: Machines and doors

**Files:** Modify `hooks/world.ts`, `hooks/engine.ts`, `hooks/game.tsx` (clock). Test `tests/machines.test.ts`.

**Interfaces, as built:**

```ts
type MachineKind = 'swing' | 'saw' | 'press' | 'wheel' | 'belt' | 'fan' | 'door'
type Machine = { id; kind; body; x0; y0; x1; y1; amp; period; shift; late; jam; daze; open: number; opening: boolean }
type SensorKind = 'weight' | 'light' | 'noise' | 'spark'
type Sensor = { id; kind; x; y; body; door; need: number; on: boolean }
poseOf(m, clock): { x; y; a }                 // the one source of truth, for physics and for drawing
stepMachines(g), placeMachines(g), setClock(g, seconds), idle(g), stopped(m, body), inTheWay(g), sweeps(m, body, o)
swing(g, x, y, length, r, period?, amp?, shift?) / saw(g, x0, y0, x1, y1, r, period?, shift?) / press(g, x, top, bottom, w, h, period?, shift?)
wheel(g, x, y, r, arms?, period?, shift?) / belt(g, x, top, w, speed) / door(g, x, bottom, w, h, kind, sx, sy, { need?, way?: 'up' | 'down' })
// Game gains: clock (seconds), zones, machines, sensors, steeped. The clock is the wall's at each launch, plus what a flight takes to show.
```

- [x] Test: a press breaks a bug and a glass jar under it; something as hard as steel jams it; frost and a shock stop it; after, it goes on from where it was.
- [x] Test: each door opens to its own sense (a heavy thing on the plate and not a light one; a bright one near the lens; a loud one near the ear; a live one at the socket), stays open, and opens as well to a shock on its motor, or eaten away.
- [x] Test: `cloneGame` shares no machine; two runs from one clock agree; the turn waits for rubble in a machine's way, and ends within 15.5 s with a jammed press.

### Task 6: Barriers that act

**Files:** Modify `hooks/engine.ts` (materials, `passes`, `cull`, `around`), `hooks/world.ts`. Test `tests/barriers.test.ts`.

**Interfaces, as built:** materials `web`, `slime`, `thorn`, `crystal`, `glacier`, `field`; `barrier(g, mat, cx, bottom, w, h): Body` (`anchored`); row fields `adamant? snare? sinks? cuts? lets? strains? rings? shorts? shatters? tinder?`.

| Barrier | Holds | Gives way to |
|---|---|---|
| web | anything dull, whatever its weight | fire, an edge, acid; a ghost goes through |
| slime | any blow or blade | heat (melts), cold (then a tap shatters it); carries a shock to what is in it or against it |
| thorn | throws back what hits it, cuts up what is soft | fire, an edge, acid |
| crystal | any blow or blade | noise, sudden heat, sudden cold |
| glacier | any blow, blade or drill; slick to land on | heat, noise, acid |
| field | anything hard | water, a shock; what is soft goes through, and a ghost |

Added while building the levels, each a law like the rest:
- Cover: a blast, a rumble or a wave does not reach through rock or a standing barrier (`shields`, `between`, `around`); only `lift` does.
- A press breaks a shell once a turn, then lifts off it and leaves it be until the next; a big one that has taken its break walks home before it settles (`stir`).
- Doors slide any of four ways (`way`).

- [x] Test, for each barrier: the plain ball and a dense stone at full pull, nine aims each, never get through it; at least three probes, each differing from the ball in one listed property, do.
- [x] Test: bugs, rubble and rounds obey the same laws.

### Task 7: Six places, thirty levels

**Files:** Create `hooks/levels.ts`. Modify `hooks/engine.ts` (level table and generator move out). Test `tests/levels.test.ts`, `tests/endless.test.ts`, `tests/winnable-*.test.ts` (apart, to run side by side).

**Interfaces, as built:** `type Place = 'meadow' | 'foundry' | 'peaks' | 'garden' | 'stormhold' | 'hollow'`; `PLACES`; `type Level = { title; hint; nudge; place; shots?; build(g) }`; `LEVELS: Level[]` (30); `levelOf(n: number): Level` for any n ≥ 1, generated past 30; `Game` gains `place`, `hint` and `losses`; `boulder(g, mat, cx, bottom, r)` rolls. The hint shows in the line under the game; after a loss it is the plainer `nudge`.

Five levels a place, in the order above, a big one closing each from the second place on. The question each place asks: meadow, does it burn, cut or draw a crowd; foundry, is it loud, live or well timed; peaks, does wind carry it, is it warm or bright; garden, does it soak, melt or climb; stormhold, can it push things off an edge; hollow, does it ring, is it soft, where does it come out.

Past 30, `layout` puts a level together from pieces (cave, tower, pit, box, loft, tunnel, den, vault, hut), each shut by one lock of the place's kit (a barrier, a sense, a machine), with something in the sky and one or two bugs in the open. `sound` plays it at rest and throws away what falls, burns or stands in a machine's way.

- [x] Test, every level: it settles standing with every bug alive and nothing set going; ≤ 34 bodies; machines sweep nothing at rest.
- [x] Test, every level: a real forged object clears it within its shots, and past level 3 a stone never does (`tests/kit/panel.ts`: seven real objects and a recorded way through each level; `winnable-*.test.ts`).
- [x] Test: levels 1..200 load, the same number gives the same level.

### Task 8: How it looks

**Files:** Create `hooks/places.ts`, `hooks/worldlook.ts`. Modify `hooks/vector.ts`, `hooks/replay.ts`, `hooks/register.tsx`, `hooks/game.tsx`, `hooks/engine.ts` (terminal paint). Test `tests/look.test.ts`, `tests/game.test.tsx`.

**Interfaces, produces:** `placeScene(place: Place, v: View): string` (≤ 26,000 characters, SMIL loops); `worksMarkup(g: Game): string` (gates and machines as loops on the clock, or still where stopped); `backdrop(v, place, works)`; tokens `SCENE_MARK` and `artMark(id)` in a flight, filled in by `dress(svg, scene, arts)`; `GameMessage` frames gain `place` and `works`.

- [x] Test: every material, gate, machine and sensor has a drawing of its own in the picture and in the terminal; `poseOf` and the SMIL loop agree at eight points of the period to 0.1 m.
- [x] Test: for each level × six objects a flight posts under 98,000 characters and its dressed source is under 131,072.
- [x] Test: ids are unique in a dressed picture, and every `url(#…)` has its definition.
- [x] Screenshot each place, and compare against the look of 0.9.

### Task 9: The object card and the live drawing

**Files:** Create `hooks/card.ts`. Modify `hooks/register.tsx`. Test `tests/card.test.ts`.

**Interfaces, produces:** `cardMarkup(item: Item, opts: { next: 0 | 1 | 2; size: 'large' | 'small' }): string`; `easelMarkup(prompt: string, sketch: Item | null, art: string, shown: number): string`.

- [x] Test: the card names both powers and marks the next one; it shows only properties worth telling (over 0.35, or a lure past ±0.25), each turn, and what it does after landing; long names are cut, markup in a name is escaped.
- [x] Test (mounted pane): while forging, the easel shows and grows; the name appears before the drawing is done; when it loads, the card is small and the sling holds the object.

### Task 10: Sound

**Files:** Create `hooks/sound.ts` (makes every sound from numbers; plays nothing) and `hooks/speaker.ts` (has them played). Modify `hooks/engine.ts`, `nature.ts` and `world.ts` (what sounds, as it happens), `hooks/replay.ts`, `hooks/forge.ts` (a `voice`), `hooks/game.tsx`, `hooks/register.tsx`. Test `tests/sound.test.ts`, `tests/speaker.test.tsx`.

**Changed while building:** no recordings. A struck thing rings by its size, how hard it is and how much metal or glass it has; a flung one calls out in the voice the Forge gave it. Claude Code plays at most four clips at once for one plugin, so a flight is mixed ahead into two: its first 0.4 s at once, the rest asked for 110 ms before it is due.

**Interfaces, produces:** `Sounded = [at ms, sound, loud, x, size, hard, iron, glass]`; `Game.cues`, `cue(g, sound, x, loud, of)`; `gather(g)`, `Recording.cues`; `cuesOf(rec, skip)` (≤ 56 a flight); `clip(cues, from, place): { wav, seconds } | null`; `accompany`, `say`, `shown`, `hush`, `listen`, `rehearse`; frames gain `cues`, and the terminal's Client posts `{ type: 'sounds', place, cues }`.

- [x] Test: a crash of wood, a shattering, a blast and a win are each heard at the tick they happen; every move and every voice is heard; metal rings on and wood does not; small is high and big is low.
- [x] Test: a clip is a WAV of at most 1 MiB with no peak over 0.9; each sound comes when it should; a new flight takes over from the old one; no more than four play at once; with sound off nothing plays, and the choice is remembered; a closed pane is silent.
- [x] In the real engine, at no volume: a nine-second flight mixed and asked for within 2 ms of its time.

### Task 11: Prove it

- [x] Forge at least 13 real words with the finished prompt, the acceptance objects and a rock among them, three takes of one word. (21 of them: sock, cat, umbrella and rock three times over, and nine others once.)
- [x] Play every handmade level with every object, as a person might: each shot the best of five random aims and clicks, and the level several times over. (One round of 24 aims says what an object can do at its luckiest, not what it is worth to whoever holds it.) What an object is worth there is the share of the bugs it gets, and the share of its shots left over if it gets them all. The sock, the cat and the umbrella are each the best pick on some level; the rock on none past level 3. Where not, change the level or the law, never a rule for an object. (Played in two rounds, the second with the front-runners alone. In both, the umbrella led on 13, 22, 27 and 30, the cat on 8, 14, 24 and 29, and the sock on 25; the rock led on nothing past level 2.)
- [x] Look at every place, the card, the easel and a flight of each barrier and machine in screenshots.
- [x] README, version 1.0.0 in both manifests, full suite, type check, validate.

Laws that playing it showed were missing, or wrong, each now under test:

- What is soft and comes to lie on a bug smothers it. What is soaked keeps its water until it runs into something, and splashes the farther the more it holds.
- What draws bugs or drives them goes on doing so for four seconds from where it went.
- Frost holds a machine three times as long as anything else, and makes it brittle: a knock snaps wood off its pin, a hard one steel. A mill's sails are canvas, and burn.
- Crystal flies apart into shards that cut. A mother frozen through dies with her young.
- What goes on foot springs over walls it can reach the top of; what burrows always comes up again.
- A ghost turns solid in the first bug it meets.
- Nothing goes so fast as to be past a wall without touching it. Glue gives when it is asked to hold more than it can. A portal turns what drives a thing along with its flight.
- One throw is never in more than forty pieces, and what lies at the sling is cleared away for the next.
