# Hero 3D

Builds the new character as one skinned, animated GLB: every garment is its own mesh with a `slot`, so
outfits are swapped by showing and hiding parts, and every look shares the same skeleton and motion.

```
uv venv --python 3.11 .venv
uv pip install --python .venv numpy scikit-image pillow fast-simplification
python tools/hero3d/model.py apps/web/public/hero3d/qipao.glb
```

- `sdf.py` shapes and meshing, `model.py` the character, `face.py` the painted face, `motion.py` the clips,
  `glb.py` the file writer.
- Proportions were measured from a four-view model sheet, then turned into the game's big-head style.
- Bones rest unrotated, so a pose is a plain turn around the character's own axes.
- Preview: `/hero-lab`.
