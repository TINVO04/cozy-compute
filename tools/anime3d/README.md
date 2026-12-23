# Anime people, in layers

A person is a bare **body** (one per build), a **head** (face and hair) and any number of **clothes**. Nothing is
sewn to the body: every garment is its own file, cut to the same skeleton.

| Layer                            | Files in `apps/web/public/anime3d` | Made with      |
| -------------------------------- | ---------------------------------- | -------------- |
| Body, plain underwear painted on | `than-nu.vrm`, `than-nam.vrm`      | `pack.py body` |
| Face and hair                    | `dau-*.vrm`                        | `pack.py head` |
| Clothes                          | `do-*.vrm`                         | `pack.py wear` |
| Motion                           | `motion.json`                      | `motion.py`    |

## Adding clothes

1. Dress any character in VRoid Studio and export it as VRM 0.0 with the CC0 licence. Its height does not matter.
2. Cut the garment out and fit it to the body. Pieces are `Tops`, `Bottoms`, `Shoes`, `AccessoryNeck`:
   `python tools/anime3d/pack.py wear my.vrm apps/web/public/anime3d/than-nu.vrm Tops apps/web/public/anime3d/do-ao-moi.vrm`
3. List it in `ANIME_WEAR` in `apps/web/src/art/anime3d.ts` with the places it fills (`ao`, `quan`, `giay`).

The tool stretches the cloth evenly along each limb, lifts it off the skin and notes which skin it always hides.
Rebuild all clothes after changing a body, because those notes point at the body's triangles.
Skirt fronts hang from the thighs, so they lie over the lap when sitting.

## Motion

```
python generate.py --profile F01 --out <dir>/gait-nu      # in gait-motion-lab
python generate.py --profile P10 --out <dir>/gait-nam
python tools/anime3d/motion.py <library 1 .glb> <library 2 .glb> <dir>/gait <folder with bodies> <out>/motion.json
```

Walk and run differ for women and men (`walk@nu`, `walk@nam`). The women's sitting pose, knees together and hands on
the lap, is drawn in `sit_closed`.

## Sources

| What                          | Where from                                                                                                                                                                      | Licence                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Bodies, heads, sample clothes | VRoid Studio beta samples, `vroid/beta` in <https://github.com/madjin/vrm-samples>                                                                                              | CC0, stated inside each file           |
| Walk and run                  | <https://github.com/na-bey/gait-motion-lab> at `ff9599b`, profiles F01 and P10                                                                                                  | MIT, (c) 2026 Gait Motion contributors |
| Other clips                   | Quaternius, Universal Animation Library [1](https://opengameart.org/content/universal-animation-library) and [2](https://opengameart.org/content/universal-animation-library-2) | CC0                                    |

`vrm.py` refuses files that do not say CC0. The newer `AvatarSample_A` to `C` do not, so do not add them.
Needs Python 3.11 with `numpy`, `scipy`, `pillow` and `opencv-python`. Preview: `/hero-lab`.
