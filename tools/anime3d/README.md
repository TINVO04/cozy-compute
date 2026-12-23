# Anime characters

The characters are drawn by artists and moved by ready-made motion clips. Both sources are CC0: free to use, change
and sell, no credit required.

| What                                                             | Where from                                                                                                                                                                                | Licence                         |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `vita`, `victoria`, `vivi`, `shino`, `shibu`, `fumiriya`, `haru` | VRoid Studio beta samples, `vroid/beta` in <https://github.com/madjin/vrm-samples>                                                                                                        | CC0, stated inside each file    |
| Motion clips                                                     | Quaternius, Universal Animation Library [1](https://opengameart.org/content/universal-animation-library) and [2](https://opengameart.org/content/universal-animation-library-2), Standard | CC0, `License.txt` in each pack |

```
python tools/anime3d/pack.py Victoria_Rubin.vrm apps/web/public/anime3d/victoria.vrm "#e3a9c0"
python tools/anime3d/motion.py <library 1 .glb> <library 2 .glb> apps/web/public/anime3d/motion.json
```

Needs Python 3.11 with `numpy` and `pillow`.

- `pack.py` shrinks the pictures, joins the hair into a few pieces and refuses any file that does not say CC0.
  The newer `AvatarSample_A` to `C` are not CC0, so do not add them.
- Give every outfit with a skirt a shorts colour. Skirts swing when a character runs or sits.
- All of them share the VRoid skeleton, so one character can wear another's outfit: the head follows the neck of the
  body that wears the clothes. Keep swaps within the same `build`.
- To add a character, pack it, then list it in `ANIME_AVATARS` in `apps/web/src/art/anime3d.ts`.
- Preview: `/hero-lab`.
