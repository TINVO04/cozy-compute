# Hang Ngọc

Walk east to the end of the main town road (tile rows 10–11). The town server grants a short-lived entry ticket after validating the player's position. Each player has a room of their own: the camp at the gate, with the forge, and the expedition below it. Others of the same party may come over. The design is in [design/hang-ngoc-redesign.md](design/hang-ngoc-redesign.md).

## An expedition

- **Six regions of three floors.** The gate starts a trip in any region whose floor above has been passed. From the second region on, the traveller is given gems of the chosen element, so that a deep start is a fair one.
- **Six rooms**, the last with the region's guardian. A hunt has one of five tasks: waves, guarding a gem, breaking nests, chasing a thief, or standing in a ring until its seal opens. Every third hunt or so has a twist, written on its door: foes that hit harder for half as much essence again, faster foes for a fourth gem to choose from, or five stones full of lightning. After a room there are two or three doors: hunt, elite, ore vein, spring, trader, something unknown.
- **Gems**: 24 in six elements, three levels, five places. Three of one element are in tune and give the element's resonance; a rare weapon counts as a gem of its own element. They last until the trip ends.
- **Two kinds together**: two gems each of certain pairs open a reaction, such as fire and ice (steam blinds) or ice and thunder (lightning strikes the cold harder). There are six.
- **Things in the rooms** can be turned against those who live there: ore carts, powder kegs, spore caps, ice mirrors that throw beams back, paired rifts. Whoever charges into rock is stunned.
- **Guardians** and elites have a stand, the yellow bar under their health. Heavy blows and secret techniques wear it down; at nothing they fall and take 30% more for a while. Each guardian also has a trick that brings it down at once, written on the task card.

- **Small things** lie about in every room with foes: jars that break, a flower that heals whoever stands near, a stone full of lightning, spikes that spring on whoever is on them, friend or foe. Fire and lightning, from a gem as from a weapon, set off kegs, caps and those stones.
- **A vault** is offered on every way down: stones that sing an order, each with a note of its own, lamps that turn their neighbours, mirrors that lead a beam, plates in the floor that have to be reached before they go dark (two at once for two people), or fire that has to be carried from bowl to bowl. Solving it opens a chest with a second level gem. Nobody has to: the doors are open from the start.
- **Rooms of their own**: every region has a hall for its guardian, a quiet court for the spring, the trader and the unknown, and a vault. The eighteen floors are for fighting.
- **The guardian's entrance** takes three seconds in which nobody can hurt anybody. When it is badly hurt it strikes over the whole hall, after a warning of about three seconds that shows where nobody is hurt; its servants stand still meanwhile, and afterwards it is spent and takes more. In between it has a smaller pattern of its own. When it falls, all that served it falls with it.

| Region | Great blow     | Where to go                                        |
| ------ | -------------- | -------------------------------------------------- |
| 1      | Đại Hồng Thủy  | behind rock, or leap as the ring passes            |
| 2      | Địa Chấn       | into a green circle                                |
| 3      | Màn Bào Tử     | into a green circle, twice                         |
| 4      | Bão Tuyệt Đối  | out of its sight, behind ice or rock               |
| 5      | Dung Nham Dâng | onto an islet                                      |
| 6      | Tận Diệt       | all three: the ring, the circles, out of its sight |

| Region | Guardian                | Trick                                                                      |
| ------ | ----------------------- | -------------------------------------------------------------------------- |
| 1      | Chúa Slime Lam Ngọc     | kill the droplets before they get back to it                               |
| 2      | Cự Thạch Hộ Mỏ Cổ       | have it charge into a pillar                                               |
| 3      | Xà Mẫu Dạ Quang         | strike the mushroom that shakes                                            |
| 4      | Băng Đế Huyền Tinh      | stand behind a mirror when it aims its beam                                |
| 5      | Hỏa Ngục Thần Tượng     | wait on a stone islet while the lava rises, then strike the open core      |
| 6      | Chúa Tể Hư Không Cổ Đại | mirrors first, then obelisks to charge into, then the flood and its islets |

- **Techniques of the dojo** fall from guardians. Nobody begins with any. Up to four of those one has are taken along, on `1`–`4`; they go for the nearest foe by themselves, and one may walk while casting. A key pressed up to 0.45 s too early still counts. Each takes inner energy, 12 to 36, so that it has to be weighed against pouring out. What they do is counted in seconds of plain blows, so that every weapon has as much of them. In the ring of the dojo and in the challenge of the week everybody is lent the same.
- **Inner energy** is earned by striking and poured out at once with `L`: the secret technique of a rare weapon, or six seconds of stronger heavy blows for any other.
- **The bag** holds what is found on the way. After the guardian the lift takes it home whole, sends it up while the traveller goes on, or lets it be carried on for a bonus. A fall, or leaving in the middle of a room, loses half of every kind, rounded down; turning back between rooms loses a quarter.
- **What a day gives**: each region yields its full ore once a day, as much as its three floors always have. Later trips and the carry bonus pay in essence, which tempers weapons and cannot be sold.
- **Tempering** at the forge: +1 to +5, 4% damage each, in the cave only. It never fails. At +3 and +5 pouring out costs 90 and 80 energy instead of 100.

## Making something of oneself

- **What falls from a guardian** (`rollDrops`), for every fall and everybody for themselves, by luck alone: one time in ten the seal of one of its techniques, one time in twenty a manual, one time in a hundred thousand a soul they do not have yet (`DROPS.soul`). The guardian of the world comes once a day and has three times as much, of any technique. The account rolls, once for each fall. To try it out, start the API with `CAVE_DROP_LUCK=5`.
- **Souls** (`packages/game-data/src/souls.ts`): there are three, and whoever has found one turns into it with `V`, below ground and in the hall of the guardian, for all their inner energy. It lasts 30 seconds, longer with every foe that falls but never beyond 30 from now, and needs 40 to come back. Which one is chosen at the entrance, with the techniques. The challenge of the week lends nobody a soul.
  - To the room a soul is one more weapon, `soul_<id>`, with a school, a pace and blows of its own; what they hold themselves counts only where it is worth more than `least`. Its ultimate comes free with every change, the next takes a full bar. `V` again is a skill for the whole hall, once for every change. The room dresses them (`dress` in `cave.ts`), so nobody can look like one by asking.
  - **Seraph** strikes from afar. Its blows leave feathers in the foes (`PLUMES`, up to six in each), and the heavy blow calls all of them back through whoever they are in. It mends friends close by, flies over rock and over what lies on the ground, and whoever would fall gets up as themselves with half their health. For the hall: feathers in everybody, and fallen friends get up.
  - **Bao** is slow and hard to bring down. What its crust holds off becomes steam, and so do its blows; the heavy blow lets it all out. Below 35% health it takes a bite of itself, once for every change. For the hall: one very large bun, and nobody moves for three seconds.
  - **Dream** strikes fastest, and every light blow comes again as a shadow. Three blows in ten go right through it and put whoever struck to sleep. For the hall: everybody sleeps for six seconds (`DREAM`), and waking up costs them half of what was done to them meanwhile.
  - To look at one closely: the bench of a trial copy (`VITE_TEST_TOOLS=1`, "Thử đồ", "Hóa thân") changes the player in town, on their own screen only (`soul-trial.ts`), without an end, slowed down (`game-speed.ts`) or a picture at a time. The snowman between the restroom and the tackle shop counts what every blow is worth (`training-dummy.ts`), for all weapons and for everybody.
  - `SOUL=seraph` (or `bao`, `dream`) has the travellers of `cave-sim.ts` and `raid-sim.ts` use one.
- **Seals of techniques**: the first teaches it, each further one makes it better by 12% and sooner back by 4%, up to level five; after that it crumbles to 20 essence.
- **Manuals** are studied at the forge, for any weapon, up to five: 12% more each time for its secret technique, or for its surge (`SURGE`) where it has none: heavy blows are worth 35% more as long as all inner energy is there, `L` does nothing, and nothing is spent. From the first on a kind of gem may be chosen for the weapon, from the third on pouring out always does what that kind does, and at the fifth the weapon counts for two gems of it.

- **Forms**: each technique one has can be meant in two ways, such as a dash that is ready again after a kill, or a ring of swords that draws foes in. A form costs 40 essence once and is then changed at will. In the cave only; in the ring everybody has the plain ones.
- **The Abyss** opens when the last guardian has fallen: five depths in every region, one after the other, each keeping the rules of the one before. At the first every region is as hard as the last one and the guardian strikes its great blow three times; at the second every wave has an elite; from the third the guardian has learnt another one's great blow; at the fourth water heals half; at the fifth it rages below 35%. Ore stays what it is; essence is 40% more for each depth.
- **Seals**: a guardian beaten in the Abyss leaves its seal, which grows at the third and the fifth depth. Two are worn: health for each kill, a harder blow after a leap, venom on techniques, a blow held off now and then, techniques that come back sooner, or all of them back after pouring out.
- In the challenge of the week neither forms nor seals count.

`DEPTH=3 ARTS='{"seals":[1,5]}'` lets the bot below go down there; `NOART=1` keeps it from using techniques.

## Music

`apps/web/src/lib/tunes.ts` has the tunes as steps of a scale, one for the camp, one for each region and one for each guardian; `music.ts` plays them with the browser's own oscillators, so there are no files. Drums only come in while there is a fight. It can be turned off by itself in the menu.

## Weapons

Weapons of one price do the same damage in a second. On top of that `WEAPON_WEIGHS` says what each kind pays for its strong side and gets for its weak one: a dagger has to stand close and does 13% more, a bow stands still to aim and does 30% more, a flail takes in many and does 16% less. Weight wears down the stand of guardians: a mace 1.8 times as fast as a sword, a dagger half as fast. The forge shows it all as bars (`weaponTraits`), worked out from what the blows really do.

## The camp and the town

- **Camp fire**: one meal is cooked from the farm's store or the fish bag and eaten on the next trip. Fish that are held, kept or in the aquarium are never taken.
- **Omen**: one a day, the same for everybody, always with a good side and a bad one. **Weather** over Biên Hòa changes a little as well. Both are fixed when the trip starts.
- **Book**: gems, foes, reactions and guardians that were met. The first fall of a guardian brings a title, fame and a statue for the apartment, none of which can be bought; the full book brings a title of its own.
- **Daily quest**: "Thợ Săn Ngọc", any guardian, 25 points.

- **A miner** who is dug out in a room of the unknown sits by the camp fire until the next day. Around Christmas (10 December to 3 January) the thief wears a red hat and chests have a ribbon.

## A party of up to four

- The town's party is used. Whoever is at their own camp can be visited from the map at the forge; the host chooses the region, which everybody must have open, and all go down together. Nobody comes in half way.
- Foes live through 70% more for each further traveller but hurt no more. They go for whoever is near; the great ones turn to another every seven seconds.
- Ore, essence, gems and offers are everybody's own. Doors are chosen by vote within ten seconds; in a tie the host's word counts. At the lift each decides for themselves, within twenty seconds, or goes safely home.
- Whoever falls stays there until somebody has stood beside them for three seconds, and gets up with 40% of their health, or with 30% when the room is won. The trip is lost only when nobody stands any more.
- Whoever leaves goes to a camp of their own and the others go on. Whoever loses the line is left alone by the foes for two minutes; with nobody on the line the whole room stands still, clocks and all. Somebody who was off the line when the others went down is sent back to their own camp.
- A gem that has been won is not lost at the door: it is asked for again. In a party that goes on without waiting, the first of the gems is taken.

## The challenge of the week

One expedition, the same for everybody from Monday to Sunday in Biên Hòa: region, element, rooms, foes, things and offered gems all come from the date. It is for one alone, open after the first guardian, and against the clock, which stops when the guardian falls. Every weapon is brought to the same damage per second, tempering and meals do not count, and there are three potions for everybody. It gives no ore. The first finish of a week brings 30 essence, the very first a title, and the three fastest get theirs once the board is closed, which is at the end of Monday for whoever set out on Sunday, the next time they come by, however late.

## Keys

WASD/arrows move, `F`/Space or the mouse strikes, `K` strikes hard, `L` pours out, Shift leaps aside, `H` drinks, `E` does whatever is near. In an offer the number keys choose and Esc puts it off.

## Code

| Where                                                                                          | What                                                                                             |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `packages/game-data/src/cave-trip.ts`                                                          | regions, doors, foes and their strength, haul, bag, tempering                                    |
| `packages/game-data/src/cave-gems.ts`                                                          | elements, gems, resonance                                                                        |
| `packages/game-data/src/cave-camp.ts`                                                          | meals, omens, weather, the book, statues and titles                                              |
| `packages/game-data/src/cave-maps.ts`, `cave-puzzle.ts`, `cave-wrath.ts`                       | the rooms, the riddles, the great blows                                                          |
| `apps/realtime/src/rooms/cave-puzzle.ts`, `cave-wrath.ts`                                      | how they are played                                                                              |
| `apps/web/src/game/cave-hall.ts`                                                               | how they look, and how a guardian comes and goes                                                 |
| `packages/game-data/src/arts.ts`, `martial.ts`                                                 | techniques, their forms, the Abyss, the seals                                                    |
| `packages/game-data/src/cave-week.ts`                                                          | the challenge of the week: its key, way, levelled damage, titles                                 |
| `packages/game-data/src/cave-things.ts`                                                        | things in the rooms, the flood, how firmly the great ones stand                                  |
| `apps/realtime/src/rooms/cave-tricks.ts`                                                       | those things at work, and the tricks of the guardians                                            |
| `apps/realtime/src/rooms/cave-journey.ts`                                                      | one trip: bag, gems, doors, offers, saving and restoring                                         |
| `apps/realtime/src/rooms/cave-explorer.ts`                                                     | all that belongs to one traveller alone; the room is told as if there were one, `who` says which |
| `apps/realtime/src/rooms/cave.ts`                                                              | the room itself: tasks, foes, damage, gems at work, settling                                     |
| `apps/api/src/services/cave.ts`                                                                | the account: `bank` and `temper` in locked transactions, each request counted only once          |
| `apps/web/src/screens/panels/CaveTrip.tsx`                                                     | gems, bag, task, offers, summary, map                                                            |
| `apps/web/src/screens/panels/CaveParty.tsx`, `CaveWeek.tsx`, `apps/web/src/game/cave-mates.ts` | party box and health of the others, board and clock, the call for help                           |
| `apps/realtime/scripts/cave-sim.ts`                                                            | plays expeditions by itself, much faster than the clock, to measure balance                      |

The server decides everything: the browser only says what the player wants. A trip is written to Redis at the start of each room. After a dropped line the place is kept for two minutes; after that, or after a restart, the trip can be taken up again once, within thirty minutes, from the start of its room.

To see how a change of numbers plays:

```sh
cd apps/realtime
npx tsx scripts/cave-sim.ts 12 3:crystal 5:dagger_night
OMEN=trang_mau DISH=com_nam npx tsx scripts/cave-sim.ts 12 6:frost
```

It prints how many of the trips came home, and for each kind of room its length and the health it cost.
