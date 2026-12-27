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
  List new hair in `PERSON_HAIR` in `packages/game-data/src/person.ts`. Keep the seed list and existing dye indices stable.
- To restyle a packed CC0 layer, run `python tools/anime3d/hair.py apps/web/public/anime3d [style ...]`,
  then `node tools/anime3d/thumbs.mjs <dev-url> [style ...]` with the same IDs (without the `toc-` prefix).
  Check material and joint numbers before replacing a source layer. Inspect the moving hair on both builds in four directions.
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

Only what changed is made again: one weapon takes well under a minute, everything two to three. What is finished waits in
`node_modules/.cache/anime3d`; delete that folder to make everything anew. When it moves a strike, copy `link` and `hits` of `blows.json` in milliseconds to `SWORD_PACE`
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

`arms.py` adds spear, axe, twin sabres, sword and shield, staff, bow, dagger, boomerang, flail, mace, whip and wand to the tables of `sword.py`. Their blows are whole
clips made for that kind of weapon, body and arms together; no arm is drawn on by hand. A key is (second, source, moment, more):

| In `more` | What it does                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------- |
| `far`     | How far the arms stretch, up to 1. A strike without it keeps the bent elbows of the clip                |
| `snap`    | The way to this key gathers speed, so the blow lands hard and is then held                              |
| `r`, `l`  | Leads a hand: its place from the middle of the shoulders, where the weapon points, where the elbow goes |
| `grip`    | Where the left hand is on the shaft, so a spear can slide through it                                    |
| `hit`     | Marks a strike the tool would not find by itself, such as an arrow let go                               |

Afterwards `keepout.py` moves hands, elbows and weapon by as little as it takes until nothing goes through anything: not
through the trunk, the head or the legs, not through the other arm, the shield or the ground. It takes the body as the game
shows it, dressed, with `HEAD_SIZE` and `LEG_LENGTH` of `anime3d.ts`; change those there and here together. Because the two
builds differ in arms and chest, every guard and blow is made for each of them (`iro1@nu`, `iro1@nam`). Then the tool turns the
weapon so that its edge leads the cut. `blow-body.test.ts` measures every clip again on the page's side, with the thickness
the tool leaves in `body-shape.json`.

Going places, one hand carries the weapon and the other arm swings as it did for whoever acted the steps; only the bamboo sword
is held in both. `TRACK` keeps the feet beside each other, `KNEES` the knees over
them, and `balanced` puts a foot under whoever leans too far.

`STANCES` says how far down a long handle the left hand is, less than nothing being up the shaft, in step with `handsApart` in
`anime3d.ts`, or `each` when both hands have something. A stance must show its weapon from the front and from behind too, so
let it point a little to the side. The weapons themselves are in `apps/web/src/art/arms.ts`; when an arrow lies on the string
is in `DRAWS` there.

The chain of the flail and the lash of the whip are in no clip: `apps/web/src/art/rope.ts` lets them hang from the hand by their own
weight while the pictures are drawn, and throws them outward at the `hits` of a blow. When the boomerang is out of the hand is in `FLIES` in
`arms.ts`, in step with `ACTED`.

### New cloth on an old cut

`python tools/anime3d/repaint.py apps/web/public/anime3d` paints the Christmas clothes on garments that are there already;
only the picture changes, so the fit and the note of hidden skin stay. Add a line to `PAINTS` for another one, list it in
`PERSON_WEAR` and take its picture as in step 4.

### New cuts from old ones

`python tools/anime3d/tailor.py apps/web/public/anime3d [name ...]` goes further: cloth that is painted out is not drawn, so a hoodie
without its hood and half its sleeves is a T-shirt, and a dress opened at both sides is an áo dài. It then works out again which skin the
garment hides. `EASE` says how much of the room in a wide cut is left; the tool lets the
cloth out again wherever skin, trousers or a skirt would look through. Add a line to `PAINTS` there, list it in `PERSON_WEAR` and take its picture as in step 4. Running the API's migration
puts what is `sold` into the shop.

### Studio collection

After the source garments are ready, run `python tools/anime3d/collection.py apps/web/public/anime3d`.
Optional trailing garment IDs rebuild just those items. The two jacket blocks use different ease, a wrist blend and hip-length hems.
Fitted knits share the body's weights. Their continuous hems are cut in rest-space XY on a separate alpha mask;
keep the full UV envelope inside the texture so the straps cannot repeat below the shorts. Regenerate for any new base mesh.
The áo dài is a separate top. Selecting it over a skirt, shorts or a one-piece adds ivory trousers, not a permanent set.
Use `PAIRINGS` for the simple garment combination and `VARIANTS` for named alternatives with optional shop props.
The summer and sleep cuts in `lounge.py` use rest-space texture coordinates shared with `pack.py`.
Run `collection.py` with `ao-day-no ao-day-hoa short-caro short-hoa dam-yem dam-tang dam-nhun` to rebuild them.
The two sleep sets are separates; the tiered dress adds a second mesh panel with the original skirt weights.
For the studio shelf, `capsule.py` supplies fitted tops, blouses, skirts, trousers and dresses;
`lounge.py` supplies the matching shorts. For the menswear shelf, add the garment to `JACKETS` or
`BOTTOMS` in `menswear.py` and the `menswear` group in `fashion.ts`. Build both body variants via
`collection.py`. Thumbnails use the masculine build for pieces tagged `nam`.
Register a top or dress in `STUDIO_LOOKS` with a free pairing.
`studioPieces` selects just that garment and its matching bottom, preserving footwear and props.
The studio category also lists individual pieces. Running `thumbs.mjs` with either half of a look
updates the combined `bo-<top>.webp` preview as well as the individual thumbnail.
Keep IDs and occupied slots in `wear.ts`, themes and prop prices in `accessories.ts`, filters and suggested combinations in
`apps/web/src/lib/fashion.ts`. Apply reference data via the normal migration for new shop items.
Use `thumbs.mjs <dev-url> [garment IDs]` and `node tools/props/hand-thumbs.mjs <dev-url> [sprite kinds]` for photos.
Check the live wardrobe in `/hero-lab` on both builds, moving in four directions. The photo panel locks a frame and renders
PNG tiles at the selected long-edge resolution. Enhancements operate on local contrast, not generated anatomy or textures.

### Footwear and accessories

Add shoes to `SHOES` or `SLIDES` in `footwear.py` and socks or gloves to `KNITTED`.
Run `python tools/anime3d/collection.py apps/web/public/anime3d tat-ro giay-san-dau`, then
`node tools/anime3d/thumbs.mjs <dev-url> tat-ro giay-san-dau`. Keep socks in the independent `socks` slot.
For fitted layers, `underlay` records body triangle runs **in mesh order** so the renderer can
clip socks inside footwear, and gloves under sleeves, without removing skin at a partially covered cuff.
The knitted toe cap replaces the individual toes. It uses a closed forefoot loop, transfers skinning
weights from that foot and maps the new faces to nearby original triangles for shoe occlusion.
Check the loop and regenerate both builds if the base body mesh changes.
Test both builds with shoes on, shoes off and sandals. Props in the shop use `ACCESSORY_SEEDS`;
build the meshes in `adorn.ts` or `wearables.ts` and photograph by sprite kind, not item ID.

### In-game close-ups

`dotsFor` in `apps/web/src/art/person-sheet.ts` picks the local avatar's sheet resolution by clip, zoom,
memory and graphics setting. At four or six dots per world pixel, `SheetPress` preserves antialiased
edges and the model's original shades. Pixel and close-up models have separate material caches.
The visible weapon stance (standing, walking, running or drawing the bow) uses the same detail as idle;
preloaded stances and strikes keep their smaller sheets. Large frames use one moment per GPU read.
Compare idle, walk and run with the weapon drawn and sheathed at the same zoom in Auto, High and Performance, including changes mid-stride.
Check the feet stay anchored and the world and other players retain their pixel rendering.

### Handheld accessories

Run `python tools/anime3d/handheld.py` and `pnpm exec prettier --write apps/web/src/art/handheld.json` after changing either body or a grip.
The tool uses the packed bodies and the arm solver from `motion.py`, without rebuilding combat clips. In `adorn.ts` choose
the grip in `HOLDS` and model the prop upright with its origin at the grasp (the centre for a ball, the top of the loop for a bag).
The left arm follows the stride, then gloves copy the finished pose. Weapons and tools take precedence.

## Souls

A soul is a whole figure somebody turns into, not a layer. `python tools/anime3d/soul.py <figure.vrm> apps/web/public/souls/<id>.vrm [warm]`
packs one: it refuses files that do not say CC0, shrinks the paint and adds the ink line, brown instead of blue with `warm`. How it moves is drawn from numbers in
`apps/web/src/art/soul-<id>.ts`, with what they share in `soul-kit.ts`; `souls.ts` beside them knows its size and the bones of its wings. When its blows strike is `SOUL_BLOWS` in
`packages/game-data/src/souls.ts`, for the pictures and the room alike. Its face for the menus is `souls/<id>.webp`.

## Sources

| What                                | Where from                                                                                                                                                                      | Licence                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Bodies, faces, hair, sample clothes | VRoid Studio beta samples, `vroid/beta` in <https://github.com/madjin/vrm-samples>                                                                                              | CC0, stated inside each file           |
| Walk and run                        | <https://github.com/na-bey/gait-motion-lab> at `ff9599b`, profiles F01 and P10                                                                                                  | MIT, (c) 2026 Gait Motion contributors |
| Other clips                         | Quaternius, Universal Animation Library [1](https://opengameart.org/content/universal-animation-library) and [2](https://opengameart.org/content/universal-animation-library-2) | CC0                                    |
| Weapon clips                        | KayKit Character Animations 1.1 by Kay Lousberg, <https://kaylousberg.itch.io/kaykit-character-animations>                                                                      | CC0                                    |
| Weapon clips                        | Mesh2Motion, <https://github.com/Mesh2Motion/mesh2motion-app>                                                                                                                   | CC0                                    |
| Seraph (`souls/seraph.vrm`)         | Mega Angel, 100Avatars R3 by Polygonal Mind, from <https://github.com/ToxSam/open-source-avatars>                                                                               | CC0, stated inside the file            |
| Bao (`souls/bao.vrm`)               | Bao Samurai, 100Avatars by Polygonal Mind, from the same place                                                                                                                  | CC0, stated inside the file            |
| Dream (`souls/dream.vrm`)           | Dream Fighter, 100Avatars by Polygonal Mind, from the same place                                                                                                                | CC0, stated inside the file            |

`vrm.py` refuses files that do not say CC0. The newer `AvatarSample_A` to `C` do not, so do not add them.
Needs Python 3.11 with `numpy`, `scipy`, `pillow` and `opencv-python`. Preview: `/hero-lab`.
