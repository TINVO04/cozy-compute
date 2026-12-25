# Anime people, in layers

There are two bodies, one woman and one man. Everything else is a choice on top: hairstyle, hair, eye and skin colour,
the shape of the face, and any number of clothes. Nothing is sewn to the body.

| Layer                            | Files in `apps/web/public/anime3d` | Made with      |
| -------------------------------- | ---------------------------------- | -------------- |
| Body, plain underwear painted on | `than-nu.vrm`, `than-nam.vrm`      | `pack.py body` |
| Face                             | `mat-nu.vrm`, `mat-nam.vrm`        | `pack.py face` |
| Hair, fits both builds           | `toc-*.vrm`                        | `pack.py hair` |
| Clothes                          | `do-*.vrm`                         | `pack.py wear` |
| Motion                           | `motion.json`                      | `motion.py`    |

## Face and hair

- `pack.py face` stores where the eyes, nose, mouth and chin are; `shapeFace` in `anime3d.ts` moves the face around
  those points. Add a slider there and in `FACE_SLIDERS`.
- `pack.py hair` stores the skull the hair was combed on, and the page stretches it to the skull that wears it.
  List new hair in `ANIME_HAIR`.
- The male sample wears socks, so `pack.py body` takes a second file to borrow bare feet from.

## Adding clothes

1. Dress any character in VRoid Studio and export it as VRM 0.0 with the CC0 licence. Its height does not matter.
2. Cut the garment out and fit it to both bodies, since everyone may wear everything. Pieces are `Tops`, `Bottoms`,
   `Shoes`, `AccessoryNeck`:
   `python tools/anime3d/pack.py wear my.vrm apps/web/public/anime3d/than-nu.vrm Tops apps/web/public/anime3d/do-ao-moi@nu.vrm`
   and the same with `than-nam.vrm` and `do-ao-moi@nam.vrm`.
   Shoes are stretched to the foot that goes into them. To work out again which skin a finished garment hides, run
   `pack.py hide do-ao-moi@nu.vrm than-nu.vrm`; add `closed` for a shoe with a closed tip, so no toe looks out of it.
3. List it in `PERSON_WEAR` in `packages/game-data/src/wear.ts` with the places it fills (`ao`, `quan`, `giay`), and with
   `sold` if it has a price.
4. Take its picture for the wardrobe: `node tools/anime3d/thumbs.mjs <address of a running dev server>`.

The tool stretches the cloth evenly along each limb, lifts it off the skin and notes which skin it always hides.
Rebuild all clothes after changing a body, because those notes point at the body's triangles.
Skirt fronts hang from the thighs, so they lie over the lap when sitting. The body under a skirt is left out, so no
pose ever shows the underwear.

## Motion

```
python generate.py --profile F01 --out <dir>/gait-nu      # in gait-motion-lab
python generate.py --profile P10 --out <dir>/gait-nam
node tools/anime3d/unpack.mjs <Mesh2Motion .glb files> <plain>      # it packs its clips, Python reads plain ones
python tools/anime3d/motion.py <library 1 .glb> <library 2 .glb> <KayKit folder> <plain> <dir>/gait <folder with bodies> \
  apps/web/public/anime3d/motion.json apps/web/src/art/blows.json
```

This takes about a minute. When it moves a strike, copy `link` and `hits` of `blows.json` in milliseconds to `SWORD_PACE`
and `SWORD_LANDS` in `packages/game-data/src/sword-hits.ts`: the room counts damage with them, and a test compares.

Walk and run differ for women and men (`walk@nu`, `walk@nam`). The women's sitting pose, knees together and hands on
the lap, is drawn in `sit_closed`. Standing (`idle_pose`) and the men's cross-legged seat (`crossed_pose`) are drawn
too. So is everything with a rod (`fish_*`), the bare-handed guard (`fists`), paddling and steering a boat (`row`,
`steer`). How far the rod bends in
each clip is set by `rodBend` in `apps/web/src/art/person-sheet.ts`.

### Swords

Only the bamboo sword is drawn. Every other blow is acted: `ACTED` in `sword.py` cuts pieces out of the libraries' sword
clips, speeds them up, mirrors them (`~`) and joins them. Heavy blades are held in both hands (`STANCES`); the left hand
is put on the grip afterwards, and once more by `bothHands` in `anime3d.ts` for the arms of whoever is moving. `closed` in
`motion.py` bends the fingers round a handle; `palm` there and `grips.hand` in `anime3d.ts` must name the same spot. A blow of a chain starts in the very pose the one before it had at its `link`, so a combo
never passes through the guard. `blows.json` tells the game how long each blow takes, when the next may take over and
which moments are worth a picture; prettier formats it. `packages/game-data/src/sword-styles.ts` says which sword does what.

`BUILT` holds moments with acted legs under a drawn chest and arms, such as the lunge of a thrust. `STANDS` plants
their hips and feet when the acted legs face another way than the chest. A chest never turns more than `WAIST` on its hips:
beyond that the hips come along and the feet pivot, and a test holds every blow to it. `GAITS` says how every
sword walks and runs, for men and for women: which acted legs, how wide, low and long the step is, how the chest leans and
answers it, and where the blade is carried. Its seconds are repeated in `STEPS` in `person-sheet.ts`; a test compares them.

### Other weapons

`arms.py` adds spear, axe, twin sabres, sword and shield, staff and bow to the tables of `sword.py`. Their blows are whole
clips made for that kind of weapon, body and arms together; no arm is drawn on by hand. A key is (second, source, moment, more):

| In `more` | What it does                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------- |
| `far`     | How far the arms stretch, up to 1. A strike without it keeps the bent elbows of the clip                |
| `snap`    | The way to this key gathers speed, so the blow lands hard and is then held                              |
| `r`, `l`  | Leads a hand: its place from the middle of the shoulders, where the weapon points, where the elbow goes |
| `grip`    | Where the left hand is on the shaft, so a spear can slide through it                                    |
| `hit`     | Marks a strike the tool would not find by itself, such as an arrow let go                               |

Afterwards the tool pushes the weapon out of head, chest, hips and legs (`WEAPONS` says how long and thick each one is) and
turns it so that its edge leads the cut. `blow-body.test.ts` holds every blow, stance and gait to that: nothing goes through
the body, and the arms do stretch.

`STANCES` says how far down a long handle the left hand is, less than nothing being up the shaft, in step with `handsApart` in
`anime3d.ts`, or `each` when both hands have something. A stance must show its weapon from the front and from behind too, so
let it point a little to the side. The weapons themselves are in `apps/web/src/art/arms.ts`; when an arrow lies on the string
is in `DRAWS` there.

### New cloth on an old cut

`python tools/anime3d/repaint.py apps/web/public/anime3d` paints the Christmas clothes on garments that are there already;
only the picture changes, so the fit and the note of hidden skin stay. Add a line to `PAINTS` for another one, list it in
`PERSON_WEAR` and take its picture as in step 4.

## Sources

| What                                | Where from                                                                                                                                                                      | Licence                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Bodies, faces, hair, sample clothes | VRoid Studio beta samples, `vroid/beta` in <https://github.com/madjin/vrm-samples>                                                                                              | CC0, stated inside each file           |
| Walk and run                        | <https://github.com/na-bey/gait-motion-lab> at `ff9599b`, profiles F01 and P10                                                                                                  | MIT, (c) 2026 Gait Motion contributors |
| Other clips                         | Quaternius, Universal Animation Library [1](https://opengameart.org/content/universal-animation-library) and [2](https://opengameart.org/content/universal-animation-library-2) | CC0                                    |
| Weapon clips                        | KayKit Character Animations 1.1 by Kay Lousberg, <https://kaylousberg.itch.io/kaykit-character-animations>                                                                      | CC0                                    |
| Weapon clips                        | Mesh2Motion, <https://github.com/Mesh2Motion/mesh2motion-app>                                                                                                                   | CC0                                    |

`vrm.py` refuses files that do not say CC0. The newer `AvatarSample_A` to `C` do not, so do not add them.
Needs Python 3.11 with `numpy`, `scipy`, `pillow` and `opencv-python`. Preview: `/hero-lab`.
