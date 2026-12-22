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
- Measure first: widths come from the front and back views, depths from the side views, row by row. Overlay the
  model on the sheet from all four sides after every change; the outline should stay within 1 to 3 sheet pixels.
- Motion follows pixelfx: a pose places hands and feet, bones keep their length, and elbows and knees are solved.
  Planted feet do not slide, the chest turns against the hips, and hair and skirt lag behind.
- Trousers are `sheer`: the shader shows the leg where the sight line passes through it.
- Preview: `/hero-lab`.
