# Prompt & Destroy

A slingshot physics game that runs in a Claude Code pane, in the desktop app or the terminal.
Type any object (a grand piano, a jar of angry bees, your overflowing inbox) and the Forge
(Claude Sonnet 5.6) turns it into a projectile, drawing it in front of you: its size, weight
and shape, two powers that fit it, how loud and bright it is, whether bugs come to it or run
from it, what it does once it has landed, and what fire, water, frost and lightning turn it
into. Fling it at the bugs, who hide behind things that weight alone doesn't get through.

A rock is only a rock. The right silly idea beats it.

## Install

You need Claude Code 2.1.333 or later. The desktop app draws the game as pictures; the
terminal draws it in coloured cells. Each object you forge is one Claude Sonnet 5.6 call,
billed to your own Claude Code session: about 3 US cents, or about 6 for the first one after
a pause of five minutes or more.

In a terminal, run:

```
claude plugin install prompt-and-destroy --marketplace AliAl-Gburi/prompt-and-destroy
```

Then start a new session, in the terminal or in the desktop app: what is installed for one
is there in the other. In a terminal session already open,
`/plugin install prompt-and-destroy --marketplace AliAl-Gburi/prompt-and-destroy` does the same.

Or from a copy of this folder: put it at `~/.claude/skills/prompt-and-destroy/` and
start a new Claude Code session.

## Play

- `/prompt-and-destroy` opens the game; `/prompt-and-destroy reset` starts over at level 1.
- Type in the Forge field and press Enter to make your next shot. Its name and powers show
  within a few seconds, about 16 seconds in all. In the desktop app, given room, you see the
  drawing grow as it is made.
- Drag anywhere on the playfield to aim. In the terminal, let go to fling; in the desktop app
  the sling stays drawn when you let go, so you can aim on, and a click flings. Or click the
  playfield and use ↑↓ for angle, ←→ for power, space to fling.
- In the air, click (or press space) for its first power, and again for its second.
- Machines keep running while you aim, so a shot can be timed past them.
- Every level opens with a hint, and has a plainer one for whoever has lost it once. The line
  under a level says what the kinds of bug in it are like.
- `/prompt-and-destroy sound off` turns the sound off, `sound on` on again. In the desktop app
  a speaker button does too.
- Thirty handmade levels, five in each of six places, then endless generated ones made of
  the same parts, a big bug in every fifth. Progress and best score are kept.

## What stands in the way

The places are a meadow at night, a foundry, snowy peaks, an overgrown garden, castles
floating in a storm and a cave of crystals. Each has its own machines and barriers, and the
same laws act on them as on everything else, whoever sets them off: a shot, a bug or rubble.

- **In the sky**: rings of fire, frost and sparks that light, freeze or charge what flies
  through; waterfalls that soak it; winds and fans that carry off what catches them; pairs of
  portals.
- **Machines**: swinging weights, sliding blades, presses, windmills, conveyor belts. Frost
  and shocks stop them for a while, steel jams a press, and a windmill's sails burn. Frozen,
  a wooden one snaps off its pin at a knock, a steel one at a hard one. They are as hard on a
  bug in their way as on your shot.
- **Doors** that open to weight on a plate, light in an eye, noise in a horn or a spark at a
  socket.
- **Barriers** that no blow gets through, each of which gives way to at least three other
  things: webs, slime, thorns, crystal, old ice and force fields.

## Who you're up against

Past the first levels the bugs come in kinds, each a row of the same numbers everything
else is rated on, and the same laws act on them all:

- Ironbacks are steel-shelled: most knocks glance off, but acid and shocks get through,
  and magnets pull them.
- Cinders are hot by nature: they can't burn, and water or cold puts them out.
- Rimes are cold by nature: they freeze what they stand on brittle, and heat melts them.
- Gloops are jelly: they soak up knocks and split in two when smashed, unless frozen.
- Puffs float about full of something: boompuffs go off when lit, shocked or smashed;
  sourpuffs, sparkpuffs and frostpuffs burst acid, sparks and frost over what is near.
- Flutters fly a leg of their beat each turn: lead them, or wet, freeze or burn their
  wings and they drop.
- Springers are wary: one that sees a shot coming leaps clear, and lands soft.
- Broodmothers are full of grubs that get out if she is smashed; burnt, shocked, frozen
  through or eaten away, they die with her.
- The big ones, the Grandshell and the Queen, take three breaks to finish, one a turn;
  the Queen lays grubs each turn she lives.

Bugs walk after what they like and away from what scares them without looking where they are
going: under a press, over an edge, out into the open. They go on for a few seconds after it
is gone.

Levels stand on rock too (crags, slopes and ledges, which never break), with powder kegs,
tanks of water, vats of acid, frost tanks and live cells about, decks hung on ropes that
burn or snap, ice that is slippery and melts, and rubber that bounces what hits it.

## What the Forge decides

The Forge never sees the level, and nothing is decided by an object's name: it rates numbers,
and general laws act on them.

- **The take**: no two are alike. The game remembers what you have forged and rolls a size, a
  mood, an era and a twist for each new object, so three socks are three different socks.
- **Shape**: round things are circles and roll; wedges, cones and pianos get a convex
  outline that tumbles; boxy things are boxes.
- **Traits** (always on, up to two): floaty (low gravity), fragile (shatters into shards),
  sticky (glues itself to the first thing it hits), magnetic (pulls what has iron in it,
  steel above all), piercing (punches through wood, glass and bugs).
- **How it carries itself**:
  - how loud it is (noise opens doors, cracks crystal and old ice, and makes bugs jump) and
    in what voice, from a jingle to a roar;
  - how bright (light opens doors, and what flies comes to it);
  - how much wind it catches;
  - whether bugs come to it or run from it;
  - what it does once it has landed: rest, roll, hop, prowl, climb, burrow, flap or splash.
    What goes after bugs picks the one it would soonest be done with, and holds on to it.
    It springs over walls it can reach the top of; what burrows comes up under its bug, or
    as near it as the earth is open.

  A small copy of it is fainter, draws bugs less and tires sooner; one that has grown is
  louder and brighter.
- **What it turns into** when it burns, is soaked, freezes or is shocked: up to three of
  those make it something else, with its own size, weight and matter, and sometimes a move
  it makes on the spot.
- **Two powers**, one for each click (two that both use the object up go off on one, the
  second on the heels of the first). Each is one of 36 moves, every one a general law.
  - *On itself*: rocket (straight on, pushing through what it hits), dive (slam down and
    shake all round), boomerang (sweep out past the bugs, then back through them), leap,
    seek (chase the nearest bug it can see), teleport (appear over the nearest bug it can
    see and drop on it), glide, bounce (ricochet off everything), ram (many times heavier,
    charging), heavy (crushing), phase (pass through walls, then turn solid inside the
    first bug it meets), drill (bore through most things, steel too), roll, spin (grind
    away what it touches), grow, shrink (a small, dense slug), aura (burn, freeze, shock
    or eat away all within reach for a while).
  - *Into many*: split, swarm (small copies that hunt the bugs), clone (full-size copies
    beside it), rain (copies falling on the bugs from the sky), shatter (shards that cut).
  - *Around it*: explode, vortex, implode (pull everything to a point, then fling it
    out), gust, shockwave, nova (release what it gives off over all near), quake (ground
    and rock sway until towers topple), lift (everything floats up, then crashes down),
    tornado and wave (sweep along the ground), magnet (yank steel), lightning (bolts from
    the sky strike the first thing over the bugs), chain (a bolt leaping bug to bug, weaker
    with every leap).
  - *From it*: shoot what the object fires, sprays or breathes.

  The Forge sets how hard each acts, how far it reaches, how many it makes and what it gives
  off (fire, frost, water, electricity, acid, or what the object is made of). A bomb, a burst
  and a shattering thing go off by themselves when they hit; the rest wait for your click.
- **Matter**: what it is made of and carries, on twelve scales: heat (freezing to burning),
  how readily it burns, explodes and melts, how wet it is, the live electricity it carries,
  how well it conducts, how corrosive it is, how readily corrosion eats it, how hard it
  is, how sharp an edge it has, and how much iron is in it. Whatever it fires is rated
  the same way.

Its card tells all of this at a glance, and shows which power the next click fires.

## Chemistry and knocks

Everything in a level is rated on the same twelve scales: the Forge's objects and what
they fire, the blocks, and the bugs. One set of laws works between any two things that
touch, whatever they are; nothing is decided by name.

The levels are built of wood (soft, it burns and splits), stone and concrete (hard and
heavy; acid eats them, and concrete has steel bars in it), glass (it breaks at a touch)
and steel (it shrugs off blows and will not burn, but acid eats it, it carries electricity
and heat, and magnets pull it).

- A blow hurts by how much harder the striker is than what it strikes: a pillow bounces
  off concrete and still squashes a bug; an anvil cracks concrete and smashes wood.
- A hard, sharp edge cuts clean through what is softer than itself: a sword goes through
  wood and bugs, and stops at steel. Blunt, it only knocks.
- Magnets pull what has iron in it: steel above all, concrete's bars a little, wood not at all.
- Heat sets alight what burns, thaws what is frozen and dries what is wet, and melts what
  melts once past its melting point: ice at a little warmth, plastic only in a fire.
  Burning things are as hot as fire, so fire spreads to what touches them. What has burnt
  is left charred: blackened, weaker, and with nothing left to catch fire again.
- What conducts electricity carries heat too: steel heated at one end glows, burns what
  touches it, and hisses when water hits it.
- What explodes goes off a moment after it is lit, or at once when shocked. Its blast is hot,
  and as big as how violently it goes off and how much of it there is, and far harder the
  bigger: a firecracker scratches a wall, dynamite breaks stone, a big bomb steel, and the
  most violent things there are bring most of a level down.
- Cold puts fire out and freezes things, wet ones fastest. What is frozen is brittle and
  breaks at a fraction of the knock.
- Water puts fire out, soaks in (soaked things won't light), and carries electricity. What
  is soft holds it like a sponge until it runs into something, and splashes the farther the
  more it held.
- Electricity runs through whatever conducts and through wet things, jolting all it
  reaches: it kills what lives, lights what explodes, and its sparks set alight what burns.
  Only what its card calls live gives a shock; a fainter charge is static, and does nothing.
- Acid eats what dissolves, and keeps eating where it splashed. What acid or melting has
  eaten into holds less: a half-eaten steel post breaks at a knock it shrugged off whole.
- What breaks or bursts open spills what it held, hot, cold, wet, live or corrosive, on
  what is near.
- What is hot by nature can't burn, and water or cold puts it out; what is cold by nature
  freezes what it stands on. Heat hurts only past a thing's own.
- What gives soaks up a blow, unless it is frozen; what divides splits in two when smashed.
- What is soft and comes to lie on a bug smothers it, shell or no shell.

So an oil barrel left by a tower, then something hot flung at it, sets the tower alight
and blows it apart; water on the fire puts it out; a battery dropped on an iron bar
shocks the bug at the other end; acid on a steel cage eats its posts until it comes down
on the bug inside.

## How it draws and sounds

On the desktop the game is drawn as SVG (`hooks/vector.ts`): each place with its own sky,
skyline and rock (`hooks/places.ts`), blocks shaded and bevelled by their material, glossy
bugs with the moon caught in their eyes, and soft shadows where things stand. What stands in
the way shows by its look what it answers to (`hooks/worldlook.ts`). Fire glows round its
flames, a blast lights everything near it, smoke is soft at its edges and sparks burn
white-hot. Each picture defines the gradients it uses once, and no filters, so
animations stay cheap to draw. The Forge's drawing spins through the air, and the bugs
watch your shot. Each material shows its own damage: wood
splits along its grain, stone cracks, concrete cracks and spalls to its bars, glass stars,
steel dents and buckles; acid leaves pits, rusting on steel, and hot steel glows. A shot's
whole flight is worked out when it leaves the sling and played as one SMIL animation,
keyed only where the motion needs it, so even a busy flight keeps every frame, spark and
drawing.
Between shots the scene lives: bugs breathe and blink, machines run, snow falls, embers rise,
all kept in step from picture to picture. A cleared level rains confetti; bugs that got away
hop for joy.
The game's `Client` lies invisible over the picture, taking the drags, clicks and keys and
posting each frame. In the terminal the same game is drawn in half-block cells.

There are no recordings: every sound is made from numbers (`hooks/sound.ts`). A knock rings by
the size, hardness and metal of what is struck, big things low and small ones high, and each
object calls out in the voice the Forge gave it. A flight's sounds are mixed ahead, in stereo,
and played with its picture. Where Claude Code has no way to play sound, such as a terminal
on Linux or Windows, the game is silent.

If the model can't be reached, the Forge improvises from the words.
