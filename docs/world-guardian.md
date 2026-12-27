# The guardian of the world

Every evening at eight by the clock of Biên Hòa one of the six guardians of the cave wakes in its hall, another one each day. The hall opens ten minutes before; twelve minutes after waking it goes back to sleep. The way in is the gate of the cave, tab "Trùm thế giới". The town neither sees nor hears anything of it: whoever does not care for it is never bothered. Only the camp gets one line when the hall opens.

It is fought with everything one fights with below: `GuardianRoom` is a `CaveRoom`, and the page shows it as any hall of a guardian. Leaps, techniques of the dojo with their forms, inner energy and secret techniques, seals, gems, combos and critical blows all work as they do there, and so do the guardian's own steps, blows and tricks.

## What everybody brings

- Everybody may come, however far they have been in the cave. A hall holds thirty; when it is full a second one opens with a guardian of its own, and nobody is thanked twice in an evening.
- **Every weapon does the same damage in the same time**, so somebody new counts as much as anybody. Tempering counts on top, up to 20%.
- **Gems**: three of the kind of the weapon in hand, in tune from the start, and two more to be chosen before the fight.
- **Four potions** are handed out. One's own stay in the bag.

## What it does because they are many

- It has 44,000 health for one fighter, more or less by how easy it is to get at, and 80% of that more for each further one. What was struck off before somebody joined stays struck off. Its stand grows with them as well, or a dozen people would never let it get up.
- **Tụ lại**, a golden ring over one of them: whoever stands in it shares the blow. With as many as it asks for (two to six) it is hardly felt; alone it is nearly death, and nobody can leap over it.
- **Tản ra**, red rings over one of them and half as many more as stand (both of two, three of five), which go where they go: whoever is caught in somebody else's ring is hurt badly.
- **Kết giới** at 60% and 30%: two to six pillars rise, and as long as one stands the guardian takes 8% and gets its health back. When all are down it lies there for five seconds. When they are not down after 32 seconds the ward bursts over everybody. Either way what was won stays won: from then on it never gets back to more than 8% above that mark.
- **Great blows** at 75%, 50% and 25%, with one learnt from another guardian, as at the bottom of the Abyss.
- **Servants** come every 34 seconds, the first after 22.
- For **the last two minutes** it rages and bites a quarter harder.

Alone nothing asks for a second person, but it is meant for three or more.

## Falling

Whoever has fallen is helped up by somebody who stands beside them for three seconds. They get up by themselves as well, after 10, 16 and 22 seconds; after three times only others can help. When nobody stands any more, the guardian gets 6% of its health back at once, and four seconds later all of them get up. Nothing is ever lost.

## What it brings

When it falls, everybody who did at least 12% of a fair share gets 25 essence, once an evening, and the first time a title. There is no Coin in it. The stairs on the left, or the button, lead back to the camp at any time. When it is over the hall closes and shows everybody out. If the last fighter leaves, the guardian has all its strength back for whoever comes next.

## Code

| Where                                                       | What                                                                               |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `packages/game-data/src/world-boss.ts`                      | when it comes, how strong it is, the numbers of `RAID`, what is sent about it      |
| `apps/realtime/src/rooms/raid.ts`                           | the evening: marks, ward, servants, rage, who helped; knows nothing of rooms       |
| `apps/realtime/src/rooms/guardian.ts`                       | the hall: a `CaveRoom` with other rules for coming in, falling and leaving         |
| `apps/realtime/src/rooms/guardian-clock.ts`                 | which evening it is, and whether it is over                                        |
| `apps/realtime/src/rooms/cave.ts`, `seekGuardian`           | the way in from the camp                                                           |
| `apps/api/src/services/cave.ts`, action `world`             | essence and title, counted once by `world:<day>`                                   |
| `apps/web/src/game/raid-marks.ts`                           | rings, pillars and ward in the hall                                                |
| `apps/web/src/screens/panels/RaidHud.tsx`                   | the card on the right, and one short order at a time                               |
| `apps/web/src/screens/panels/CaveGate.tsx`, `WorldBossDoor` | what the gate says about it                                                        |
| `apps/realtime/scripts/raid-sim.ts`                         | holds evenings by itself, much faster than the clock, to measure how hard they are |

To try it out, start the rooms with `WORLD_BOSS_EVERY_MIN=20`: it then comes every twenty minutes, each time another one.

```sh
cd apps/realtime
SKILL=0.6 npx tsx scripts/raid-sim.ts 4 1:3 6:8
```

It prints how many of the evenings were won by so many people, how long they took, how often somebody fell and what hurt them. The people of the simulation strike more steadily than real ones, so real evenings take longer.
