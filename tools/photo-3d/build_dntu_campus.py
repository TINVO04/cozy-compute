#!/usr/bin/env python3
"""
DNTU 3D Outdoor Campus Builder (`apps/web/public/tour-dntu/manifest.json`).

Constructs the full walkable 1:1 meter (1 unit = 1 m) outdoor 3D campus of
Dong Nai Technology University (DNTU) faithful to the real aerial Flycam layout
and ground-level architecture from `360campus.dntu.edu.vn`:
  - Nguyen Khuyen St, Bus Stop #1, Ha Huy Giap Primary School & surrounding Bien Hoa context
  - Gate 1 (animated stainless-steel gates), Security Booth, "Hien tai la nguyen khi quoc gia"
    natural boulder monument, twin flagpoles, Campus Directory Board
  - Khu A Quadrangle (red-arched colonnade, vaulted walk-through archways, terracotta pitched
    roofs, central San Nhac Nuoc fountain plaza, patio umbrellas, SW parking canopies)
  - Main Axial Boulevard lined with shade trees, royal palms & campus streetlights
  - Gate 2 & Blue Acrylic Tennis Court, Paradise Swimming Pool with turquoise/green canopies
  - Innovation Park (circular radial stone fountain plaza, hexagonal gazebo, benches)
  - Twin Modern Rear Towers: Building F (mint-grey ACP + crimson 3F portal) & Building G
    (6F coral-red corrugated + dark teal roof & FITNESS canopy) + palm & vine trellis alley
  - Building B (cream + royal-blue pilasters + maroon arched gallery) & Library C
    (sky-blue reflective glass curtain wall + royal-blue cylindrical columns + curved canopy)
  - Sports Hall H (curved silver-blue barrel-vault roof, white conical tensile canopy, blue court)
  - Sports Complex E (two-tone striped soccer pitch with goals & fence + 2 basketball courts)
  - 4-story Student Dormitory (KTX) with brick-red vertical bays & terracotta roof with 3 gables

Outputs:
  - `apps/web/public/tour-dntu/*.webp` (<= 2048 px, compact total size)
  - `apps/web/public/tour-dntu/manifest.json`
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from build_dntu_interiors import build_all_dntu_interiors  # noqa: E402
from dntu_textures import UvRect, generate_all_dntu_textures  # noqa: E402

PUBLIC_DIR = REPO_ROOT / "apps" / "web" / "public" / "tour-dntu"
TEX_PREFIX = "/tour-dntu"


def tex(name: str) -> str:
    return f"{TEX_PREFIX}/{name}"


def r3(v: float) -> float:
    return round(float(v), 3)


def pt3(x: float, y: float, z: float) -> List[float]:
    return [r3(x), r3(y), r3(z)]


class CampusSceneBuilder:
    """Clean helper accumulating static meshes, cutouts, colliders & animated doors."""

    def __init__(self, atlas_uvs: Dict[str, UvRect]) -> None:
        self.uvs = atlas_uvs
        self.meshes: List[Dict[str, Any]] = []
        self.cutouts: List[Dict[str, Any]] = []
        self.colliders: List[Dict[str, Any]] = []
        self.animated_doors: List[Dict[str, Any]] = []
        self._seq = 0

    def _next_id(self, prefix: str) -> str:
        self._seq += 1
        return f"{prefix}_{self._seq}"

    def add_collider(
        self,
        cid: str,
        min_x: float,
        max_x: float,
        min_z: float,
        max_z: float,
        min_y: float = 0.0,
        max_y: float = 28.0,
    ) -> None:
        self.colliders.append(
            {
                "id": cid,
                "minX": r3(min(min_x, max_x)),
                "maxX": r3(max(min_x, max_x)),
                "minY": r3(min_y),
                "maxY": r3(max_y),
                "minZ": r3(min(min_z, max_z)),
                "maxZ": r3(max(min_z, max_z)),
            }
        )

    def add_box(
        self,
        min_x: float,
        min_y: float,
        min_z: float,
        max_x: float,
        max_y: float,
        max_z: float,
        texture: Optional[str] = None,
        *,
        color: str = "#ffffff",
        tile_size: Optional[Tuple[float, float]] = None,
        uv: Optional[UvRect] = None,
        hidden_faces: Optional[List[str]] = None,
        transparent: bool = False,
        opacity: float = 1.0,
        double_side: bool = False,
        unshaded: bool = False,
        fog: bool = True,
        mesh_id: Optional[str] = None,
    ) -> None:
        spec: Dict[str, Any] = {
            "id": mesh_id or self._next_id("box"),
            "kind": "box",
            "bounds": [r3(min_x), r3(min_y), r3(min_z), r3(max_x), r3(max_y), r3(max_z)],
        }
        if texture == "":
            spec["texture"] = ""
        elif texture is not None:
            spec["texture"] = texture
        if color != "#ffffff":
            spec["color"] = color
        if tile_size is not None:
            spec["tileSize"] = [r3(tile_size[0]), r3(tile_size[1])]
        if uv is not None:
            spec["uv"] = uv
        if hidden_faces:
            spec["hiddenFaces"] = hidden_faces
        if transparent:
            spec["transparent"] = True
            spec["opacity"] = r3(opacity)
        if double_side:
            spec["doubleSide"] = True
        if unshaded:
            spec["unshaded"] = True
        if not fog:
            spec["fog"] = False
        self.meshes.append(spec)

    def add_quad(
        self,
        tl: Tuple[float, float, float],
        tr: Tuple[float, float, float],
        br: Tuple[float, float, float],
        bl: Tuple[float, float, float],
        texture: Optional[str] = None,
        *,
        color: str = "#ffffff",
        tile_size: Optional[Tuple[float, float]] = None,
        uv: Optional[UvRect] = None,
        double_side: bool = False,
        transparent: bool = False,
        opacity: float = 1.0,
        unshaded: bool = False,
        fog: bool = True,
        outward_hint: Optional[Tuple[float, float, float]] = None,
        mesh_id: Optional[str] = None,
    ) -> None:
        """Emits a quad, automatically verifying front-face normal against `outward_hint`."""
        p_tl, p_tr, p_br, p_bl = tl, tr, br, bl
        if outward_hint is not None:
            # FloorBuilder quad winding: front normal = (BL - TL) x (TR - TL) or right-hand check
            # Specifically triangles are (TL, BL, BR) and (TL, BR, TR) -> edge1=(BL-TL), edge2=(BR-TL)
            e1 = (p_bl[0] - p_tl[0], p_bl[1] - p_tl[1], p_bl[2] - p_tl[2])
            e2 = (p_br[0] - p_tl[0], p_br[1] - p_tl[1], p_br[2] - p_tl[2])
            nx = e1[1] * e2[2] - e1[2] * e2[1]
            ny = e1[2] * e2[0] - e1[0] * e2[2]
            nz = e1[0] * e2[1] - e1[1] * e2[0]
            dot = nx * outward_hint[0] + ny * outward_hint[1] + nz * outward_hint[2]
            if dot < 0:
                p_tl, p_tr, p_br, p_bl = p_tr, p_tl, p_bl, p_br

        spec: Dict[str, Any] = {
            "id": mesh_id or self._next_id("quad"),
            "kind": "quad",
            "corners": [pt3(*p_tl), pt3(*p_tr), pt3(*p_br), pt3(*p_bl)],
        }
        if texture == "":
            spec["texture"] = ""
        elif texture is not None:
            spec["texture"] = texture
        if color != "#ffffff":
            spec["color"] = color
        if tile_size is not None:
            spec["tileSize"] = [r3(tile_size[0]), r3(tile_size[1])]
        if uv is not None:
            spec["uv"] = uv
        if double_side:
            spec["doubleSide"] = True
        if transparent:
            spec["transparent"] = True
            spec["opacity"] = r3(opacity)
        if unshaded:
            spec["unshaded"] = True
        if not fog:
            spec["fog"] = False
        self.meshes.append(spec)

    def add_cylinder(
        self,
        cx: float,
        cy: float,
        cz: float,
        r_top: float,
        r_bot: float,
        height: float,
        texture: Optional[str] = None,
        *,
        color: str = "#ffffff",
        segments: int = 12,
        tile_size: Optional[Tuple[float, float]] = None,
        repeat: Optional[Tuple[float, float]] = None,
        uv: Optional[UvRect] = None,
        double_side: bool = False,
        open_ended: bool = False,
        transparent: bool = False,
        opacity: float = 1.0,
        unshaded: bool = False,
        fog: bool = True,
        rotation: Optional[Tuple[float, float, float]] = None,
        mesh_id: Optional[str] = None,
    ) -> None:
        spec: Dict[str, Any] = {
            "id": mesh_id or self._next_id("cyl"),
            "kind": "cylinder",
            "position": pt3(cx, cy, cz),
            "radiusTop": r3(r_top),
            "radiusBottom": r3(r_bot),
            "height": r3(height),
            "radialSegments": segments,
        }
        if texture == "":
            spec["texture"] = ""
        elif texture is not None:
            spec["texture"] = texture
        if color != "#ffffff":
            spec["color"] = color
        if tile_size is not None:
            spec["tileSize"] = [r3(tile_size[0]), r3(tile_size[1])]
        if repeat is not None:
            spec["repeat"] = [r3(repeat[0]), r3(repeat[1])]
        if uv is not None:
            spec["uv"] = uv
        if double_side:
            spec["doubleSide"] = True
        if open_ended:
            spec["openEnded"] = True
        if transparent:
            spec["transparent"] = True
            spec["opacity"] = r3(opacity)
        if unshaded:
            spec["unshaded"] = True
        if not fog:
            spec["fog"] = False
        if rotation is not None:
            spec["rotation"] = [r3(rotation[0]), r3(rotation[1]), r3(rotation[2])]
        self.meshes.append(spec)

    def add_ground_rect(
        self,
        min_x: float,
        max_x: float,
        min_z: float,
        max_z: float,
        y: float,
        texture: Optional[str],
        *,
        tile_size: Optional[Tuple[float, float]] = None,
        color: str = "#ffffff",
        unshaded: bool = False,
        fog: bool = True,
        mesh_id: Optional[str] = None,
    ) -> None:
        """Horizontal upward-facing ground/court surface quad at elevation `y`."""
        self.add_quad(
            (min_x, y, min_z),
            (max_x, y, min_z),
            (max_x, y, max_z),
            (min_x, y, max_z),
            texture,
            tile_size=tile_size,
            color=color,
            unshaded=unshaded,
            fog=fog,
            outward_hint=(0.0, 1.0, 0.0),
            mesh_id=mesh_id,
        )

    def add_sign_panel(
        self,
        uv_key: str,
        cx: float,
        cy: float,
        cz: float,
        width: float,
        height: float,
        facing: str = "+z",
        *,
        unshaded: bool = True,
    ) -> None:
        """Places a crisp atlas-mapped Vietnamese signboard facing +z, -z, +x, or -x."""
        hw, hh = width * 0.5, height * 0.5
        if facing == "+z":
            tl, tr, br, bl = (cx - hw, cy + hh, cz), (cx + hw, cy + hh, cz), (cx + hw, cy - hh, cz), (cx - hw, cy - hh, cz)
            hint = (0.0, 0.0, 1.0)
        elif facing == "-z":
            tl, tr, br, bl = (cx + hw, cy + hh, cz), (cx - hw, cy + hh, cz), (cx - hw, cy - hh, cz), (cx + hw, cy - hh, cz)
            hint = (0.0, 0.0, -1.0)
        elif facing == "+x":
            tl, tr, br, bl = (cx, cy + hh, cz + hw), (cx, cy + hh, cz - hw), (cx, cy - hh, cz - hw), (cx, cy - hh, cz + hw)
            hint = (1.0, 0.0, 0.0)
        else:  # "-x"
            tl, tr, br, bl = (cx, cy + hh, cz - hw), (cx, cy + hh, cz + hw), (cx, cy - hh, cz + hw), (cx, cy - hh, cz - hw)
            hint = (-1.0, 0.0, 0.0)
        self.add_quad(
            tl,
            tr,
            br,
            bl,
            None,  # uses room atlas (`campus_atlas.webp`)
            uv=self.uvs[uv_key],
            unshaded=unshaded,
            outward_hint=hint,
            mesh_id=f"signboard_{uv_key}_{self._seq + 1}",
        )

    def add_hipped_roof(
        self,
        min_x: float,
        max_x: float,
        min_z: float,
        max_z: float,
        y_base: float,
        ridge_h: float,
        texture: str,
        *,
        overhang: float = 0.75,
        tile_size: Tuple[float, float] = (3.2, 3.2),
        color: str = "#ffffff",
    ) -> None:
        """Builds a watertight 4-slope hipped roof over [min_x..max_x, min_z..max_z] with overhangs."""
        x0, x1 = min_x - overhang, max_x + overhang
        z0, z1 = min_z - overhang, max_z + overhang
        dx, dz = x1 - x0, z1 - z0
        y_top = y_base + ridge_h

        # Underside soffit slab so eaves look solid from ground level
        self.add_box(x0, y_base - 0.14, z0, x1, y_base, z1, tex("cream_stucco.webp"), tile_size=(4, 4))

        if dx >= dz:
            inset = min(dx * 0.36, dz * 0.48)
            rx0, rx1 = x0 + inset, x1 - inset
            rz = (z0 + z1) * 0.5
            # South slope (+Z)
            self.add_quad((rx0, y_top, rz), (rx1, y_top, rz), (x1, y_base, z1), (x0, y_base, z1), texture, tile_size=tile_size, color=color, outward_hint=(0, 1, 1))
            # North slope (-Z)
            self.add_quad((rx1, y_top, rz), (rx0, y_top, rz), (x0, y_base, z0), (x1, y_base, z0), texture, tile_size=tile_size, color=color, outward_hint=(0, 1, -1))
            # West hip (-X) — collapsed top edge at (rx0, y_top, rz)
            self.add_quad((rx0, y_top, rz), (rx0, y_top, rz), (x0, y_base, z1), (x0, y_base, z0), texture, tile_size=tile_size, color=color, outward_hint=(-1, 1, 0))
            # East hip (+X)
            self.add_quad((rx1, y_top, rz), (rx1, y_top, rz), (x1, y_base, z0), (x1, y_base, z1), texture, tile_size=tile_size, color=color, outward_hint=(1, 1, 0))
            # Ridge cap beam
            self.add_box(rx0 - 0.1, y_top - 0.08, rz - 0.18, rx1 + 0.1, y_top + 0.12, rz + 0.18, tex("red_brick_arch.webp"), tile_size=(2, 2))
        else:
            inset = min(dz * 0.36, dx * 0.48)
            rz0, rz1 = z0 + inset, z1 - inset
            rx = (x0 + x1) * 0.5
            # West slope (-X)
            self.add_quad((rx, y_top, rz0), (rx, y_top, rz1), (x0, y_base, z1), (x0, y_base, z0), texture, tile_size=tile_size, color=color, outward_hint=(-1, 1, 0))
            # East slope (+X)
            self.add_quad((rx, y_top, rz1), (rx, y_top, rz0), (x1, y_base, z0), (x1, y_base, z1), texture, tile_size=tile_size, color=color, outward_hint=(1, 1, 0))
            # North hip (-Z)
            self.add_quad((rx, y_top, rz0), (rx, y_top, rz0), (x0, y_base, z0), (x1, y_base, z0), texture, tile_size=tile_size, color=color, outward_hint=(0, 1, -1))
            # South hip (+Z)
            self.add_quad((rx, y_top, rz1), (rx, y_top, rz1), (x1, y_base, z1), (x0, y_base, z1), texture, tile_size=tile_size, color=color, outward_hint=(0, 1, 1))
            self.add_box(rx - 0.18, y_top - 0.08, rz0 - 0.1, rx + 0.18, y_top + 0.12, rz1 + 0.1, tex("red_brick_arch.webp"), tile_size=(2, 2))

    def add_gable_dormer(
        self,
        cx: float,
        y_base: float,
        z_face: float,
        width: float,
        height: float,
        facing: str = "+z",
    ) -> None:
        """
        Places a 100% symmetrical, zero-distortion triangular terracotta dormer gable using a
        NON-COLLAPSED rectangular alpha cutout quad (`gable_dormer_cutout.webp`) + solid back prism.
        Eliminates WebGL affine UV pinching completely!
        """
        hw = width * 0.5
        if facing == "+z":
            corners = [
                pt3(cx - hw, y_base + height, z_face),
                pt3(cx + hw, y_base + height, z_face),
                pt3(cx + hw, y_base, z_face),
                pt3(cx - hw, y_base, z_face),
            ]
        else:
            corners = [
                pt3(cx + hw, y_base + height, z_face),
                pt3(cx - hw, y_base + height, z_face),
                pt3(cx - hw, y_base, z_face),
                pt3(cx + hw, y_base, z_face),
            ]
        self.cutouts.append(
            {
                "id": self._next_id("gable_dormer"),
                "texture": tex("gable_dormer_cutout.webp"),
                "corners": corners,
                "alphaTest": 0.45,
                "transparent": True,
                "doubleSide": True,
            }
        )

    def _add_branch_cylinder(
        self,
        x0: float,
        y0: float,
        z0: float,
        x1: float,
        y1: float,
        z1: float,
        r_bot: float,
        r_top: float,
        texture: str,
        *,
        segments: int = 6,
    ) -> None:
        """Emits a true 3D woody branch cylinder connecting (x0,y0,z0) -> (x1,y1,z1) using exact YXZ Euler angles."""
        dx, dy, dz = x1 - x0, y1 - y0, z1 - z0
        length = math.sqrt(dx * dx + dy * dy + dz * dz)
        if length < 0.05:
            return
        ux, uy, uz = dx / length, dy / length, dz / length
        pitch = math.acos(max(-1.0, min(1.0, uy)))
        yaw = math.atan2(ux, uz)
        self.add_cylinder(
            (x0 + x1) * 0.5,
            (y0 + y1) * 0.5,
            (z0 + z1) * 0.5,
            r_top,
            r_bot,
            length,
            texture,
            segments=segments,
            open_ended=True,
            rotation=(pitch, yaw, 0.0),
        )

    def _add_oriented_cutout_card(
        self,
        cx: float,
        cy: float,
        cz: float,
        right: Tuple[float, float, float],
        up: Tuple[float, float, float],
        w: float,
        h: float,
        texture: str,
        uv: UvRect,
        *,
        prefix: str = "fol_card",
        alpha_test: float = 0.42,
    ) -> None:
        """Emits a 3D oriented alpha-tested foliage card centered at (cx,cy,cz) along orthonormal (right, up)."""
        hw, hh = w * 0.5, h * 0.5
        rx, ry, rz = right
        ux, uy, uz = up
        tl = pt3(cx - hw * rx + hh * ux, cy - hw * ry + hh * uy, cz - hw * rz + hh * uz)
        tr = pt3(cx + hw * rx + hh * ux, cy + hw * ry + hh * uy, cz + hw * rz + hh * uz)
        br = pt3(cx + hw * rx - hh * ux, cy + hw * ry - hh * uy, cz + hw * rz - hh * uz)
        bl = pt3(cx - hw * rx - hh * ux, cy - hw * ry - hh * uy, cz - hw * rz - hh * uz)
        self.cutouts.append(
            {
                "id": self._next_id(prefix),
                "texture": texture,
                "corners": [tl, tr, br, bl],
                "uv": uv,
                "alphaTest": alpha_test,
                "transparent": True,
                "doubleSide": True,
            }
        )

    def _add_foliage_dome_pod(
        self,
        cx: float,
        cy: float,
        cz: float,
        rx: float,
        ry: float,
        uv: UvRect,
    ) -> None:
        """
        Tucked-in 3D rounded volumetric inner crown lobe (`foliage_core.webp`).
        Receives Three.js exterior sun/shadow vertex lighting and eliminates flat cardboard X-gaps
        while outer ragged alpha leaf clusters break up the entire silhouette into natural leaves!
        """
        t_core = tex("foliage_core.webp")
        # Lower hemisphere frustum (deep natural underside shade)
        self.add_cylinder(cx, cy - ry * 0.36, cz, rx, rx * 0.48, ry * 0.72, t_core, uv=uv, segments=8)
        # Upper hemisphere frustum (sunlit crown dome)
        self.add_cylinder(cx, cy + ry * 0.36, cz, rx * 0.44, rx, ry * 0.72, t_core, uv=uv, segments=8)

    def _add_3d_palm_frond(
        self,
        ox: float,
        oy: float,
        oz: float,
        azimuth: float,
        length: float,
        width: float,
        elev_profile: Tuple[float, float, float],
        v_band: Tuple[float, float],
        roll_rad: float = 0.38,
    ) -> None:
        """
        Builds one true 3D gracefully arching feathery palm frond from 3 chained curved quad segments
        radiating outward from the crownshaft at `azimuth`, tilted gently by `roll_rad` so it looks
        volumetric and lush from BOTH eye-level AND high aerial Flycam views!
        """
        ca, sa = math.cos(azimuth), math.sin(azimuth)
        # Radial outward unit vector & tangent perpendicular vector
        rad_x, rad_z = ca, sa
        tan_x, tan_z = -sa, ca
        t_frond = tex("palm_frond_3d.webp")
        v0, v1 = v_band

        # Compute 4 spine control points along the arching curve (root -> p1 -> p2 -> drooping tip)
        seg_lens = (length * 0.34, length * 0.34, length * 0.32)
        u_stops = (0.01, 0.34, 0.68, 0.99)
        pts: List[Tuple[float, float, float]] = [(ox, oy, oz)]
        px, py, pz = ox, oy, oz
        for sl, el in zip(seg_lens, elev_profile):
            ce, se = math.cos(el), math.sin(el)
            px += rad_x * sl * ce
            py += sl * se
            pz += rad_z * sl * ce
            pts.append((px, py, pz))

        # Emit 3 smoothly connected 3D curved blade segments with subtle lateral roll
        cr, sr = math.cos(roll_rad), math.sin(roll_rad)
        for i in range(3):
            p0 = pts[i]
            p1 = pts[i + 1]
            # Segment tangent along frond spine
            fx, fy, fz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
            fl = math.sqrt(fx * fx + fy * fy + fz * fz)
            if fl < 1e-4:
                continue
            fx, fy, fz = fx / fl, fy / fl, fz / fl
            # Local blade-up vector perpendicular to spine & tangent (roughly world +Y tilted back)
            up_x = -fy * rad_x
            up_y = math.sqrt(max(0.05, 1.0 - fy * fy))
            up_z = -fy * rad_z
            # Roll side vector slightly around spine so frond reads full 3D from both side and top!
            sx = tan_x * cr + up_x * sr
            sy = up_y * sr
            sz = tan_z * cr + up_z * sr
            hw0 = width * (0.48 if i == 0 else (0.50 if i == 1 else 0.44))
            hw1 = width * (0.50 if i == 0 else (0.44 if i == 1 else 0.28))
            # Quad corners: [TL=(u0,v0), TR=(u1,v0), BR=(u1,v1), BL=(u0,v1)]
            tl = pt3(p0[0] + sx * hw0, p0[1] + sy * hw0, p0[2] + sz * hw0)
            tr = pt3(p1[0] + sx * hw1, p1[1] + sy * hw1, p1[2] + sz * hw1)
            br = pt3(p1[0] - sx * hw1, p1[1] - sy * hw1, p1[2] - sz * hw1)
            bl = pt3(p0[0] - sx * hw0, p0[1] - sy * hw0, p0[2] - sz * hw0)
            self.cutouts.append(
                {
                    "id": self._next_id("palm_frond"),
                    "texture": t_frond,
                    "corners": [tl, tr, br, bl],
                    "uv": [u_stops[i], v0, u_stops[i + 1], v1],
                    "alphaTest": 0.38,
                    "transparent": True,
                    "doubleSide": True,
                }
            )

    def add_tree(
        self,
        x: float,
        z: float,
        kind: str = "green",
        *,
        height: float = 7.4,
        width: Optional[float] = None,
        angle: float = 0.0,
        add_trunk_collider: bool = False,
    ) -> None:
        """
        True Volumetric 3D Vietnamese Campus Tree / Royal Palm (ZERO flat 2-plane photo cutouts!):
          - `green` / `flamboyant`: Real 3D tapered wooden trunk & flared root buttress + 4 angled 3D primary
            branch limbs + 3 tucked 3D directionally-shaded foliage crown volume lobes + 14 multi-angled
            feathered 3D leaf-bough cards (sunlit top/outer + deep shaded lower/inner!).
          - `palm`: Real 3D tapered ringed palm trunk + smooth emerald crownshaft + 11 three-segment
            gracefully arching 3D feathery palm fronds in 2 staggered tiers + central young spear frond!
        """
        if kind == "palm":
            trunk_h = height * 0.72
            p_bark = tex("palm_bark.webp")
            # Flared woody root base + continuous tapered ringed trunk & green crownshaft (1 single bucket!)
            self.add_cylinder(x, 0.45, z, 0.21, 0.30, 0.90, p_bark, uv=[0.0, 0.72, 1.0, 1.0], segments=8)
            self.add_cylinder(x, 0.85 + (trunk_h - 0.85) * 0.5, z, 0.145, 0.215, trunk_h - 0.85, p_bark, uv=[0.0, 0.0, 1.0, 0.98], segments=8)
            crown_y = trunk_h - 0.08
            # Subtle central spear shoot at top of crownshaft
            self.add_cylinder(x, crown_y + 0.75, z, 0.02, 0.06, 1.5, p_bark, uv=[0.0, 0.02, 1.0, 0.16], segments=6)
            # Upper ascending sunlit tier: 5 arching feathery fronds
            for k in range(5):
                az = angle + k * (math.tau / 5.0) + 0.12 * math.sin(x + k)
                flen = height * (0.27 + 0.03 * ((k % 2) - 0.5))
                self._add_3d_palm_frond(
                    x, crown_y + 0.18, z, az, flen, 0.92,
                    elev_profile=(0.74, 0.18, -0.34),
                    v_band=(0.02, 0.48),
                    roll_rad=0.34 if k % 2 == 0 else -0.34,
                )
            # Lower sweeping shaded tier: 6 wide graceful fronds
            for k in range(6):
                az = angle + (k + 0.5) * (math.tau / 6.0)
                flen = height * (0.31 + 0.03 * ((k % 2) - 0.5))
                self._add_3d_palm_frond(
                    x, crown_y - 0.04, z, az, flen, 1.04,
                    elev_profile=(0.30, -0.26, -0.78),
                    v_band=(0.52, 0.98),
                    roll_rad=0.42 if k % 2 == 0 else -0.42,
                )
            # Soft subtle base shadow under palm
            self.add_cylinder(x, 0.032, z, 1.45, 1.45, 0.01, "", color="#41523c", segments=10, transparent=True, opacity=0.22)
            if add_trunk_collider:
                self.add_collider(self._next_id("trunk"), x - 0.35, x + 0.35, z - 0.35, z + 0.35, 0.0, 3.0)
            return

        # --- TROPICAL SHADE TREE (`green`) & WIDE-SPREADING PHƯỢNG VĨ (`flamboyant`) ---
        is_flam = kind == "flamboyant"
        spread = (width * 0.5) if width is not None else (height * (0.52 if is_flam else 0.44))
        trunk_h = height * (0.38 if is_flam else 0.41)
        crown_base_y = trunk_h + height * 0.06
        crown_center_y = height * (0.66 if is_flam else 0.68)
        crown_h = height - crown_base_y
        t_bark = tex("tree_bark.webp")
        t_fol = tex("foliage_clusters.webp")

        uv_sun = [0.01, 0.51, 0.49, 0.99] if is_flam else [0.01, 0.01, 0.49, 0.49]
        uv_shd = [0.51, 0.51, 0.99, 0.99] if is_flam else [0.51, 0.01, 0.99, 0.49]
        uv_core = [0.52, 0.02, 0.98, 0.98] if is_flam else [0.02, 0.02, 0.48, 0.98]

        # 1. Real 3D flared root buttress & tapered woody trunk (`tree_bark.webp`)
        r_trunk = max(0.18, height * 0.031)
        self.add_cylinder(x, 0.36, z, r_trunk * 1.05, r_trunk * 1.58, 0.72, t_bark, segments=7)
        self.add_cylinder(x, 0.68 + (trunk_h - 0.68) * 0.5, z, r_trunk * 0.66, r_trunk * 1.06, trunk_h - 0.68, t_bark, segments=7)

        # 2. 4 Real 3D forking woody primary branches + 1 central ascending crown leader (tucked cleanly inside crown!)
        fork_y = trunk_h - 0.25
        branch_tips: List[Tuple[float, float, float, float]] = []
        for bi in range(4):
            az = angle + bi * (math.tau / 4.0) + 0.18 * math.sin(x * 0.7 + bi)
            reach = spread * (0.42 if is_flam else 0.36)
            tip_x = x + math.cos(az) * reach
            tip_z = z + math.sin(az) * reach
            tip_y = fork_y + crown_h * (0.34 if is_flam else 0.38) + (0.20 if bi % 2 == 0 else -0.10)
            self._add_branch_cylinder(x, fork_y, z, tip_x, tip_y, tip_z, r_trunk * 0.48, r_trunk * 0.22, t_bark, segments=6)
            branch_tips.append((tip_x, tip_y, tip_z, az))
        # Central leader branch lifting into crown core
        self._add_branch_cylinder(x, fork_y, z, x + math.cos(angle) * 0.22, crown_center_y + crown_h * 0.08, z + math.sin(angle) * 0.22, r_trunk * 0.40, r_trunk * 0.16, t_bark, segments=6)

        # 3. Compact Inner 3D Sun/Shade Core tucked strictly deep inside the upper canopy (0 exposed faceted underside!)
        self._add_foliage_dome_pod(x, crown_center_y + crown_h * 0.14, z, spread * 0.40, crown_h * (0.24 if is_flam else 0.28), uv_core)

        # 4. 16 Multi-Angled Volumetric 3D Feathered Foliage Bough Cards (billowing 3D silhouette from ALL eye & Flycam angles!)
        # 4a. 3 Upright Inner Shaded Core Cards (0°, 60°, 120°) filling the heart of the branch forks with deep lush foliage!
        for ii in range(3):
            az_i = angle + ii * (math.tau / 3.0)
            ca, sa = math.cos(az_i), math.sin(az_i)
            right_v = (-sa, 0.0, ca)
            up_v = (ca * 0.08, 0.996, sa * 0.08)
            cw = spread * (1.26 if is_flam else 1.18)
            ch = crown_h * (0.86 if is_flam else 0.92)
            self._add_oriented_cutout_card(x, crown_center_y - 0.10, z, right_v, up_v, cw, ch, t_fol, uv_shd, prefix=f"tree_{kind}_core")

        # 4b. 4 Lower Shaded Branch-Tip Boughs (gently cupped 18° outward — lush leafy view looking straight at or under tree!)
        for bi, (tx_b, ty_b, tz_b, az_b) in enumerate(branch_tips):
            ca, sa = math.cos(az_b), math.sin(az_b)
            right_v = (-sa, 0.0, ca)
            tilt = 0.30
            up_v = (ca * math.sin(tilt), math.cos(tilt), sa * math.sin(tilt))
            cw = spread * (1.06 if is_flam else 0.96)
            ch = cw * (0.82 if is_flam else 0.90)
            cx_c = x + (tx_b - x) * 1.12
            cz_c = z + (tz_b - z) * 1.12
            self._add_oriented_cutout_card(cx_c, ty_b + 0.18, cz_c, right_v, up_v, cw, ch, t_fol, uv_shd, prefix=f"tree_{kind}_low")

        # 4c. 6 Mid-Perimeter Billowing Outer Boughs (sunlit on +X/+Z sun side, shaded on -X/-Z side, gently cupped 28°!)
        for mi in range(6):
            az_m = angle + (mi + 0.35) * (math.tau / 6.0)
            ca, sa = math.cos(az_m), math.sin(az_m)
            sun_dot = ca * 0.707 + sa * 0.707
            bough_uv = uv_sun if sun_dot >= -0.15 else uv_shd
            r_dist = spread * (0.52 if is_flam else 0.46)
            cy_m = crown_center_y + (0.28 if mi % 2 == 0 else -0.12)
            right_v = (-sa, 0.0, ca)
            tilt = 0.48 if is_flam else 0.40
            up_v = (ca * math.sin(tilt), math.cos(tilt), sa * math.sin(tilt))
            cw = spread * (1.10 if is_flam else 1.02)
            ch = cw * (0.84 if is_flam else 0.92)
            self._add_oriented_cutout_card(x + ca * r_dist, cy_m, z + sa * r_dist, right_v, up_v, cw, ch, t_fol, bough_uv, prefix=f"tree_{kind}_mid")

        # 4d. 3 Upper Sunlit Crown Dome Cap Boughs (gently pitched ~52° — rounded from eye level AND full from aerial Flycam!)
        for ui in range(3):
            az_u = angle + ui * (math.tau / 3.0) + 0.35
            ca, sa = math.cos(az_u), math.sin(az_u)
            r_u = spread * 0.24
            cy_u = crown_center_y + crown_h * (0.26 if is_flam else 0.30) + (0.14 if ui == 0 else -0.06)
            right_v = (-sa, 0.0, ca)
            tilt = 0.92
            up_v = (ca * math.sin(tilt), math.cos(tilt), sa * math.sin(tilt))
            cw = spread * (1.18 if is_flam else 1.08)
            ch = cw * 0.94
            self._add_oriented_cutout_card(x + ca * r_u, cy_u, z + sa * r_u, right_v, up_v, cw, ch, t_fol, uv_sun, prefix=f"tree_{kind}_top")

        # Soft contact ground shade beneath tree canopy
        sr = spread * 0.72
        self.add_cylinder(x, 0.032, z, sr, sr, 0.01, "", color="#41523c", segments=10, transparent=True, opacity=0.26)
        if add_trunk_collider:
            self.add_collider(self._next_id("trunk"), x - 0.35, x + 0.35, z - 0.35, z + 0.35, 0.0, 3.0)

    def add_shrub(self, x: float, z: float, width: float = 2.4, height: float = 1.15, rot: float = 0.0) -> None:
        """True volumetric 3D flowering campus hedge (3 staggered upright intersecting leafy mounds — ZERO sticking cap!)."""
        t_sh = tex("shrub_hedge.webp")
        for r_off, w_scale, h_scale, ox, oz in (
            (0.0, 1.0, 1.0, 0.0, 0.0),
            (1.05, 0.86, 0.94, 0.14, -0.10),
            (2.10, 0.84, 0.90, -0.14, 0.10),
        ):
            self.cutouts.append(
                {
                    "id": self._next_id("shrub"),
                    "texture": t_sh,
                    "position": pt3(x + ox, 0.0, z + oz),
                    "width": r3(width * w_scale),
                    "height": r3(height * h_scale),
                    "rotationY": r3(rot + r_off),
                    "alphaTest": 0.42,
                    "transparent": True,
                    "doubleSide": True,
                }
            )

    def add_fence_segment(
        self,
        x0: float,
        z0: float,
        x1: float,
        z1: float,
        height: float = 3.2,
        *,
        collide: bool = True,
        y_base: float = 0.0,
    ) -> None:
        dx, dz = x1 - x0, z1 - z0
        length = math.hypot(dx, dz)
        if length < 0.2:
            return
        seg_count = max(1, int(round(length / 4.0)))
        for i in range(seg_count):
            t0 = i / seg_count
            t1 = (i + 1) / seg_count
            sx0, sz0 = x0 + dx * t0, z0 + dz * t0
            sx1, sz1 = x0 + dx * t1, z0 + dz * t1
            self.cutouts.append(
                {
                    "id": self._next_id("fence"),
                    "texture": tex("chainlink_fence.webp"),
                    "corners": [
                        pt3(sx0, y_base + height, sz0),
                        pt3(sx1, y_base + height, sz1),
                        pt3(sx1, y_base, sz1),
                        pt3(sx0, y_base, sz0),
                    ],
                    "alphaTest": 0.35,
                    "transparent": True,
                    "doubleSide": True,
                }
            )
        if collide:
            pad = 0.14
            self.add_collider(
                self._next_id("fence_col"),
                min(x0, x1) - pad,
                max(x0, x1) + pad,
                min(z0, z1) - pad,
                max(z0, z1) + pad,
                y_base,
                y_base + height,
            )

    def add_lamp_post(self, x: float, z: float, height: float = 5.4) -> None:
        self.add_cylinder(x, height * 0.5, z, 0.07, 0.12, height, "", color="#4a545a", segments=8)
        self.add_box(x - 0.12, height - 0.08, z - 0.55, x + 0.12, height + 0.06, z + 0.55, "", color="#4a545a")
        self.add_box(x - 0.2, height - 0.18, z - 0.52, x + 0.2, height - 0.04, z - 0.18, "", color="#ffffff", unshaded=True, mesh_id=self._next_id("lamp"))
        self.add_box(x - 0.2, height - 0.18, z + 0.18, x + 0.2, height - 0.04, z + 0.52, "", color="#ffffff", unshaded=True, mesh_id=self._next_id("lamp"))

    def add_patio_umbrella_set(self, cx: float, cz: float, umbrella_color: str = "#ffffff", *, wood: bool = False) -> None:
        """Campus outdoor picnic bench + shade umbrella (San Nhac Nuoc & Event Stage Park)."""
        top_col = "#a8845a" if wood else "#dedbd4"
        leg_col = "#7b332d" if wood else "#4a545a"
        # Table top & legs
        self.add_box(cx - 0.85, 0.72, cz - 0.45, cx + 0.85, 0.78, cz + 0.45, "", color=top_col)
        self.add_box(cx - 0.75, 0.0, cz - 0.38, cx - 0.65, 0.72, cz + 0.38, "", color=leg_col)
        self.add_box(cx + 0.65, 0.0, cz - 0.38, cx + 0.75, 0.72, cz + 0.38, "", color=leg_col)
        # Two benches
        self.add_box(cx - 0.85, 0.42, cz - 0.92, cx + 0.85, 0.48, cz - 0.60, "", color=top_col)
        self.add_box(cx - 0.85, 0.42, cz + 0.60, cx + 0.85, 0.48, cz + 0.92, "", color=top_col)
        # Center pole & conical shade umbrella
        self.add_cylinder(cx, 1.35, cz, 0.04, 0.045, 2.7, "", color="#4a545a", segments=8)
        self.add_cylinder(
            cx,
            2.65,
            cz,
            0.06,
            1.65,
            0.55,
            None,
            uv=self.uvs["umbrella_maroon"],
            color=umbrella_color,
            segments=8,
            double_side=True,
        )
        self.add_collider(self._next_id("picnic"), cx - 0.95, cx + 0.95, cz - 0.95, cz + 0.95, 0.0, 1.0)

    def add_park_bench(self, cx: float, cz: float, facing_z: bool = True) -> None:
        if facing_z:
            self.add_box(cx - 0.9, 0.42, cz - 0.25, cx + 0.9, 0.48, cz + 0.25, "", color="#dedbd4")
            self.add_box(cx - 0.9, 0.48, cz - 0.26, cx + 0.9, 0.88, cz - 0.18, "", color="#dedbd4")
            self.add_box(cx - 0.82, 0.0, cz - 0.22, cx - 0.72, 0.42, cz + 0.22, "", color="#4a545a")
            self.add_box(cx + 0.72, 0.0, cz - 0.22, cx + 0.82, 0.42, cz + 0.22, "", color="#4a545a")
            self.add_collider(self._next_id("bench"), cx - 0.92, cx + 0.92, cz - 0.28, cz + 0.28, 0.0, 0.9)
        else:
            self.add_box(cx - 0.25, 0.42, cz - 0.9, cx + 0.25, 0.48, cz + 0.9, "", color="#dedbd4")
            self.add_box(cx - 0.26, 0.48, cz - 0.9, cx - 0.18, 0.88, cz + 0.9, "", color="#dedbd4")
            self.add_box(cx - 0.22, 0.0, cz - 0.82, cx + 0.22, 0.42, cz - 0.72, "", color="#4a545a")
            self.add_box(cx - 0.22, 0.0, cz + 0.72, cx + 0.22, 0.42, cz + 0.82, "", color="#4a545a")
            self.add_collider(self._next_id("bench"), cx - 0.28, cx + 0.28, cz - 0.92, cz + 0.92, 0.0, 0.9)


# ---------------------------------------------------------------------------
# Campus Architectural Modules
# ---------------------------------------------------------------------------
def build_sky_and_ground(b: CampusSceneBuilder) -> None:
    # 360° Bien Hoa Sky Cylinder + Seamless Zenith Cap (tall enough for Y=135 aerial Flycam shots!)
    b.add_cylinder(
        68.0,
        92.0,
        102.0,
        255.0,
        255.0,
        230.0,
        tex("sky_panorama_360.webp"),
        segments=28,
        double_side=True,
        open_ended=True,
        unshaded=True,
        fog=False,
        mesh_id="sky_panorama_dome",
    )
    b.add_quad(
        (-200.0, 205.0, -165.0),
        (335.0, 205.0, -165.0),
        (335.0, 205.0, 370.0),
        (-200.0, 205.0, 370.0),
        tex("sky_zenith.webp"),
        unshaded=True,
        fog=False,
        outward_hint=(0.0, -1.0, 0.0),
        mesh_id="sky_zenith_inner",
    )

    # Wide surrounding earth ground reaching all the way to sky dome (eliminates any aerial edge!)
    b.add_ground_rect(-220.0, 360.0, -200.0, 400.0, -0.04, tex("grass_lawn.webp"), tile_size=(16.0, 16.0))
    # Main campus grass base
    b.add_ground_rect(0.0, 136.0, 0.0, 186.0, 0.0, tex("grass_lawn.webp"), tile_size=(8.0, 8.0))

    # --- Road Network (Y = 0.016) ---
    # 1. Nguyen Khuyen Street along South front (Z: 187.5..200.5)
    b.add_ground_rect(-50.0, 195.0, 187.5, 200.5, 0.016, tex("asphalt_road.webp"), tile_size=(7.0, 7.0))
    # Front sidewalk along campus fence (Z: 184.5..187.5) & opposite sidewalk (Z: 200.5..204.2) — real pink Nguyen Khuyen bricks!
    b.add_ground_rect(-30.0, 175.0, 184.5, 187.5, 0.028, tex("sidewalk_street_pink.webp"), tile_size=(2.8, 2.8))
    b.add_ground_rect(-30.0, 175.0, 200.5, 204.2, 0.028, tex("sidewalk_street_pink.webp"), tile_size=(2.8, 2.8))
    # Concrete road curbs
    b.add_box(-30.0, 0.0, 187.32, 175.0, 0.12, 187.55, tex("sidewalk_paver.webp"), tile_size=(2.0, 2.0))
    b.add_box(-30.0, 0.0, 200.45, 175.0, 0.12, 200.68, tex("sidewalk_paver.webp"), tile_size=(2.0, 2.0))
    # Road white dashed centerline & zebra crosswalk at Gate 1 (X: 43..53)
    for dx in range(-24, 168, 9):
        if 40 <= dx <= 56:
            continue
        b.add_ground_rect(dx, dx + 4.5, 193.85, 194.15, 0.044, "", color="#ffffff", unshaded=True)
    for zx in range(43, 54, 2):
        b.add_ground_rect(zx, zx + 1.0, 188.5, 199.5, 0.044, "", color="#ffffff", unshaded=True)

    # 2. Main Axial Campus Boulevard (X: 82..98, Z: 55..185)
    b.add_ground_rect(83.0, 97.5, 55.0, 185.0, 0.018, tex("asphalt_road.webp"), tile_size=(6.5, 6.5))
    # Sidewalk strips flanking Main Boulevard
    b.add_ground_rect(80.5, 83.0, 56.0, 184.5, 0.028, tex("sidewalk_paver.webp"), tile_size=(3.0, 3.0))
    b.add_ground_rect(97.5, 100.5, 56.0, 184.5, 0.028, tex("sidewalk_paver.webp"), tile_size=(3.0, 3.0))
    # 3. Front Ceremonial Forecourt + seamless paving straight through ALL 3 Khu A Archways!
    b.add_ground_rect(14.0, 84.0, 172.0, 184.5, 0.024, tex("courtyard_cream.webp"), tile_size=(3.6, 3.6))
    b.add_ground_rect(42.0, 54.0, 162.0, 174.0, 0.028, tex("courtyard_cream.webp"), tile_size=(3.6, 3.6))
    b.add_ground_rect(43.0, 53.0, 116.5, 127.0, 0.028, tex("courtyard_cream.webp"), tile_size=(3.6, 3.6))
    b.add_ground_rect(71.0, 82.0, 140.0, 150.0, 0.028, tex("courtyard_cream.webp"), tile_size=(3.6, 3.6))
    # 4. Mid Cross-Campus Road between Khu A and Khối B/C + Nhà thi đấu H (X: 6..100, Z: 109..118)
    b.add_ground_rect(6.0, 100.5, 109.0, 118.0, 0.020, tex("sidewalk_paver.webp"), tile_size=(3.6, 3.6))
    # 5. North Cross-Campus Road between Khối B/C + H and Sports E + KTX + F/G (X: 6..132, Z: 61..71)
    b.add_ground_rect(6.0, 132.0, 61.0, 71.0, 0.020, tex("sidewalk_paver.webp"), tile_size=(3.6, 3.6))
    # 6. West Service Road beside Khu A Parking, Khối B, KTX (X: 2..14, Z: 36..182)
    b.add_ground_rect(2.0, 14.0, 36.0, 182.0, 0.018, tex("sidewalk_paver.webp"), tile_size=(4.0, 4.0))
    # 7. Seamless Paved Promenade between Khối B & Thư Viện C + Park Crosswalk linking Công Viên Sân Khấu ↔ Công Viên Sáng Tạo!
    b.add_ground_rect(41.0, 43.2, 68.0, 111.0, 0.024, tex("sidewalk_paver.webp"), tile_size=(3.2, 3.2))
    b.add_ground_rect(80.0, 102.0, 84.5, 91.5, 0.030, tex("sidewalk_paver.webp"), tile_size=(3.2, 3.2))
    # 8. Rear Plaza in front of Nhà F & Nhà G + Palm/Vine Alley between F and G (X: 88..133, Z: 14..62)
    b.add_ground_rect(87.0, 133.5, 53.0, 62.0, 0.026, tex("courtyard_cream.webp"), tile_size=(3.4, 3.4))
    b.add_ground_rect(104.0, 113.0, 12.0, 56.0, 0.026, tex("courtyard_cream.webp"), tile_size=(3.0, 3.0))

    # --- Perimeter Walls & Surrounding Bien Hoa Neighborhood ---
    # Campus perimeter wall (West X=0.4, North Z=1.5, East X=135.4)
    b.add_box(0.0, 0.0, 1.5, 0.5, 2.7, 184.5, tex("cream_stucco.webp"), tile_size=(4.0, 2.7))
    b.add_box(0.0, 0.0, 1.0, 135.5, 2.7, 1.6, tex("cream_stucco.webp"), tile_size=(4.0, 2.7))
    b.add_box(135.0, 0.0, 1.5, 135.6, 2.7, 184.5, tex("cream_stucco.webp"), tile_size=(4.0, 2.7))
    # Front campus decorative iron-on-brick perimeter fence along Z = 184.5 (leaving Gate 1 stone walls X=29.5..64.5 & Gate 2 X=85..97 open!)
    for fx0, fx1 in [(0.5, 29.6), (64.4, 85.0), (97.0, 135.0)]:
        b.add_box(fx0, 0.0, 184.2, fx1, 0.95, 184.8, tex("red_brick_arch.webp"), tile_size=(3.0, 1.5))
        b.add_fence_segment(fx0, 184.5, fx1, 184.5, height=1.55, y_base=0.95, collide=False)
        b.add_collider(f"front_fence_{int(fx0)}", fx0, fx1, 184.1, 184.9, 0.0, 3.0)
        px = fx0
        while px <= fx1 + 0.1:
            b.add_box(px - 0.25, 0.0, 184.12, px + 0.25, 2.65, 184.88, tex("cream_stucco.webp"), tile_size=(2.0, 2.0))
            b.add_box(px - 0.32, 2.65, 184.05, px + 0.32, 2.82, 184.95, tex("red_brick_arch.webp"), tile_size=(1.0, 1.0))
            px += 7.0

    # Surrounding world outer boundary colliders (keeps player safely inside campus + Nguyen Khuyen St)
    b.add_collider("bound_west", -0.5, 0.6, 0.0, 203.0)
    b.add_collider("bound_east", 134.9, 136.5, 0.0, 203.0)
    b.add_collider("bound_north", 0.0, 136.0, 0.0, 2.0)
    b.add_collider("bound_south_street", -2.0, 138.0, 201.8, 203.5)

    # Surrounding Bien Hoa urban context (real unmirrored Nguyen Khuyen St storefronts + pitched roofs!)
    b.add_box(66.0, 0.0, 206.0, 128.0, 9.2, 219.0, tex("window_gallery_cream.webp"), tile_size=(9.2, 4.6))
    b.add_hipped_roof(66.0, 128.0, 206.0, 219.0, 9.2, 2.6, tex("terracotta_roof.webp"), overhang=0.6)
    b.add_sign_panel("hahuigiap_sign", 96.0, 7.6, 205.85, 12.0, 2.4, facing="-z")

    def add_neighborhood_block(x0: float, x1: float, z0: float, z1: float, h: float, roof_tex: str) -> None:
        b.add_box(x0, 0.0, z0, x1, h, z1, tex("neighborhood_houses.webp"), tile_size=(34.0, h), hidden_faces=["py", "ny"])
        b.add_hipped_roof(x0, x1, z0, z1, h, 2.2, roof_tex, overhang=0.35, tile_size=(4.5, 4.5))

    # Across Nguyen Khuyen St shophouse blocks
    add_neighborhood_block(-18.0, 22.0, 205.5, 218.0, 10.2, tex("barrel_roof_silver.webp"))
    add_neighborhood_block(23.0, 62.0, 205.5, 218.0, 9.4, tex("terracotta_roof.webp"))
    add_neighborhood_block(130.0, 170.0, 205.5, 218.0, 9.6, tex("barrel_roof_silver.webp"))
    # West, East & North surrounding Bien Hoa residential blocks (broken into natural varied-roof clusters!)
    for idx, (bz0, bz1) in enumerate([(2.0, 44.0), (46.0, 92.0), (94.0, 138.0), (140.0, 182.0)]):
        add_neighborhood_block(-21.0, -4.0, bz0, bz1, 8.8 + (idx % 2) * 1.4, tex("terracotta_roof.webp") if idx % 2 == 0 else tex("barrel_roof_silver.webp"))
        add_neighborhood_block(140.0, 157.0, bz0, bz1, 9.0 + ((idx + 1) % 2) * 1.3, tex("barrel_roof_silver.webp") if idx % 2 == 0 else tex("terracotta_roof.webp"))
    for idx, (bx0, bx1) in enumerate([(-8.0, 36.0), (38.0, 88.0), (90.0, 144.0)]):
        add_neighborhood_block(bx0, bx1, -20.0, -4.0, 9.2 + (idx % 2) * 1.2, tex("terracotta_roof.webp") if idx == 1 else tex("barrel_roof_silver.webp"))


def build_front_gate_and_monument(b: CampusSceneBuilder) -> None:
    """
    Authentic Real-Life DNTU Gate 1 & Forecourt (matching s3_khua_zoom.png, s3_pillar_right.png, s3_tree_sky.png):
      - Open sky above wide stainless-steel sliding Gate 1 (X=41..55, Z=184.5 — ZERO toy overhead red bar!)
      - Left: Dark maroon Security Booth (`PHÒNG BẢO VỆ`) with overhanging orange-trimmed flat canopy &
        real sliding glass window, connected seamlessly to stacked beige split-stone wall (`SỨ MẠNG · DNTU`).
      - Right: Matching stacked beige split-stone wall (`HIỀN TÀI LÀ NGUYÊN KHÍ QUỐC GIA`) with flowering hedge.
      - Directly centered in front of Khu A's 5-arch pavilion (Z=176.2..177.2): iconic real photographed
        beige sandstone entrance wall (`ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI`) + 3 ceremonial flagpoles behind it!
    """
    # --- 1. LEFT WING OF GATE 1: Stacked Split-Stone Wall (`SỨ MẠNG · DNTU`) + Dark Maroon Security Booth ---
    # Split-stone feature wall with gentle stepped wave profile (X: 29.8..36.6, Z: 183.9..185.0)
    b.add_box(29.8, 0.0, 183.9, 36.6, 3.55, 185.0, tex("split_stone_wall.webp"), tile_size=(2.6, 2.6))
    b.add_box(33.2, 3.55, 183.9, 36.6, 3.92, 185.0, tex("split_stone_wall.webp"), tile_size=(2.6, 2.6))
    b.add_box(29.65, 3.52, 183.82, 33.25, 3.68, 185.08, tex("red_brick_arch.webp"), tile_size=(2.0, 1.0))
    b.add_box(33.2, 3.88, 183.82, 36.75, 4.05, 185.08, tex("red_brick_arch.webp"), tile_size=(2.0, 1.0))
    b.add_sign_panel("gate_stone_left", 33.2, 2.15, 185.05, 6.2, 2.15, facing="+z", unshaded=False)
    b.add_sign_panel("gate_stone_left", 33.2, 2.15, 183.85, 6.2, 2.15, facing="-z", unshaded=False)
    # Concrete raised planter curb + flowering green hedge directly in front of left stone wall
    b.add_box(29.8, 0.0, 185.0, 36.5, 0.42, 185.85, tex("sidewalk_paver.webp"), tile_size=(2.0, 2.0))
    for sx in (31.0, 33.2, 35.3):
        b.add_shrub(sx, 185.42, width=2.2, height=1.1, rot=0.04)
    b.add_collider("gate1_left_stone_wall", 29.7, 36.7, 183.8, 185.9, 0.0, 4.2)

    # Dark Maroon Security Booth (`PHÒNG BẢO VỆ`, X: 36.6..40.5, Z: 182.0..185.1) — exact match to s3_pillar_right.png!
    b.add_box(36.6, 0.0, 182.0, 40.5, 3.25, 185.1, "", color="#7b332d")
    # Real photographed sliding aluminum-frame glass window on front (+z) and driveway (+x)
    b.add_sign_panel("security_window", 38.55, 1.85, 185.15, 2.45, 1.5, facing="+z", unshaded=False)
    b.add_sign_panel("security_window", 40.55, 1.85, 183.55, 2.2, 1.5, facing="+x", unshaded=False)
    # Overhanging flat concrete canopy with terracotta-orange trim fascia & clean white underside
    b.add_box(36.2, 3.22, 181.6, 41.4, 3.36, 185.5, tex("cream_stucco.webp"), tile_size=(3.0, 3.0))
    b.add_box(36.15, 3.36, 181.55, 41.45, 3.92, 185.55, tex("red_brick_arch.webp"), tile_size=(2.5, 1.5))
    b.add_sign_panel("security_sign", 38.8, 3.64, 185.62, 4.1, 0.52, facing="+z")
    b.add_collider("security_booth", 36.5, 40.7, 181.9, 185.3, 0.0, 4.0)

    # --- 2. RIGHT WING OF GATE 1: Stacked Split-Stone Wall (`HIỀN TÀI LÀ NGUYÊN KHÍ QUỐC GIA`) ---
    # Exact match to s3_tree_sky.png right gate monument wall!
    b.add_box(55.4, 0.0, 183.9, 64.2, 3.55, 185.0, tex("split_stone_wall.webp"), tile_size=(2.6, 2.6))
    b.add_box(55.4, 3.55, 183.9, 59.8, 3.92, 185.0, tex("split_stone_wall.webp"), tile_size=(2.6, 2.6))
    b.add_box(55.25, 0.0, 183.82, 55.65, 4.05, 185.08, tex("red_brick_arch.webp"), tile_size=(1.5, 2.0))
    b.add_box(55.25, 3.88, 183.82, 59.85, 4.05, 185.08, tex("red_brick_arch.webp"), tile_size=(2.0, 1.0))
    b.add_box(59.8, 3.52, 183.82, 64.35, 3.68, 185.08, tex("red_brick_arch.webp"), tile_size=(2.0, 1.0))
    b.add_sign_panel("monument_stone", 59.8, 2.15, 185.05, 7.6, 2.35, facing="+z", unshaded=False)
    b.add_sign_panel("monument_stone", 59.8, 2.15, 183.85, 7.6, 2.35, facing="-z", unshaded=False)
    b.add_box(55.5, 0.0, 185.0, 64.2, 0.42, 185.85, tex("sidewalk_paver.webp"), tile_size=(2.0, 2.0))
    for sx in (57.2, 59.8, 62.5):
        b.add_shrub(sx, 185.42, width=2.4, height=1.1, rot=0.06)
    b.add_collider("gate1_right_stone_wall", 55.2, 64.4, 183.8, 185.9, 0.0, 4.2)

    # --- 3. Animated Stainless-Steel Double Gate Leaves (Open Sky Above, X: 41.0..55.0) ---
    b.animated_doors.append(
        {
            "id": "gate1_left_leaf",
            "pivot": [41.0, 0.0, 184.5],
            "closedAngle": 0.0,
            "openAngle": 1.48,
            "triggerCenter": [48.0, 0.0, 184.5],
            "triggerRadius": 8.5,
            "speedRadPerSec": 2.4,
            "meshes": [
                {"id": "g1_l_top", "kind": "box", "bounds": [41.0, 1.88, 184.42, 47.9, 1.98, 184.58], "texture": "", "color": "#dedbd4"},
                {"id": "g1_l_bot", "kind": "box", "bounds": [41.0, 0.08, 184.42, 47.9, 0.18, 184.58], "texture": "", "color": "#4a545a"},
            ],
            "cutouts": [
                {
                    "id": "g1_l_mesh",
                    "texture": tex("gate_inox_leaf.webp"),
                    "corners": [[41.0, 1.94, 184.5], [47.9, 1.94, 184.5], [47.9, 0.12, 184.5], [41.0, 0.12, 184.5]],
                    "alphaTest": 0.35,
                }
            ],
        }
    )
    b.animated_doors.append(
        {
            "id": "gate1_right_leaf",
            "pivot": [55.0, 0.0, 184.5],
            "closedAngle": 0.0,
            "openAngle": -1.48,
            "triggerCenter": [48.0, 0.0, 184.5],
            "triggerRadius": 8.5,
            "speedRadPerSec": 2.4,
            "meshes": [
                {"id": "g1_r_top", "kind": "box", "bounds": [48.1, 1.88, 184.42, 55.0, 1.98, 184.58], "texture": "", "color": "#dedbd4"},
                {"id": "g1_r_bot", "kind": "box", "bounds": [48.1, 0.08, 184.42, 55.0, 0.18, 184.58], "texture": "", "color": "#4a545a"},
            ],
            "cutouts": [
                {
                    "id": "g1_r_mesh",
                    "texture": tex("gate_inox_leaf.webp"),
                    "corners": [[48.1, 1.94, 184.5], [55.0, 1.94, 184.5], [55.0, 0.12, 184.5], [48.1, 0.12, 184.5]],
                    "alphaTest": 0.35,
                }
            ],
        }
    )

    # --- 4. ICONIC REAL PHOTOGRAPHED SANDSTONE FEATURE WALL ("ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI") ---
    # Centered right in front of Khu A's 5-arch pavilion (X: 43.4..52.6, Z: 176.2..177.2), matching s3_khua_zoom.png!
    # Wide 8m+ open paved paths on BOTH left (X: 35..43.2) & right (X: 52.8..61) flow right into Khu A's grand archway!
    b.add_box(43.2, 0.0, 176.0, 52.8, 0.32, 177.4, tex("split_stone_wall.webp"), tile_size=(2.4, 1.6))
    b.add_box(43.4, 0.32, 176.2, 52.6, 1.92, 177.2, tex("split_stone_wall.webp"), tile_size=(2.4, 2.0))
    b.add_box(43.25, 1.92, 176.1, 52.75, 2.06, 177.3, tex("cream_stucco.webp"), tile_size=(2.4, 1.0))
    b.add_sign_panel("dntu_sandstone_wall", 48.0, 1.12, 177.25, 9.0, 1.60, facing="+z", unshaded=False)
    b.add_sign_panel("dntu_sandstone_wall", 48.0, 1.12, 176.15, 9.0, 1.60, facing="-z", unshaded=False)
    b.add_collider("dntu_sandstone_feature", 43.1, 52.9, 175.9, 177.5, 0.0, 2.4)
    # Lush garden bed + manicured evergreens immediately behind the sandstone wall (matching s3_khua_zoom.png!)
    for sx in (44.4, 46.2, 48.0, 49.8, 51.6):
        b.add_shrub(sx, 175.6, width=1.9, height=1.25, rot=0.05)

    # --- 5. Three Ceremonial Flagpoles Right Behind the Sandstone Wall (matching s3_khua_zoom.png!) ---
    for fx, f_uv in [(46.3, "flag_dntu"), (48.0, "flag_vn"), (49.7, "flag_vn")]:
        b.add_cylinder(fx, 4.9, 175.15, 0.045, 0.075, 9.8, "", color="#dedbd4", segments=10)
        b.add_quad(
            (fx, 9.7, 175.15),
            (fx + 1.85, 9.55, 174.9),
            (fx + 1.85, 8.35, 174.9),
            (fx, 8.5, 175.15),
            None,
            uv=b.uvs[f_uv],
            double_side=True,
            unshaded=True,
        )

    # Campus Wayfinding Map Board ("SƠ ĐỒ KHUÔN VIÊN DNTU") at right side of forecourt (X=68.5, Z=177.8)
    b.add_box(66.5, 0.0, 177.6, 66.72, 2.9, 177.82, "", color="#4a545a")
    b.add_box(70.3, 0.0, 177.6, 70.52, 2.9, 177.82, "", color="#4a545a")
    b.add_box(66.4, 1.0, 177.56, 70.6, 3.05, 177.86, tex("red_brick_arch.webp"), tile_size=(2.0, 2.0))
    b.add_sign_panel("campus_map_board", 68.5, 2.02, 177.92, 3.85, 1.85, facing="+z")
    b.add_sign_panel("campus_map_board", 68.5, 2.02, 177.50, 3.85, 1.85, facing="-z")
    b.add_collider("campus_map_stand", 66.3, 70.7, 177.4, 178.0, 0.0, 3.1)

    # --- Bus Stop Shelter ("TUYẾN XE BUS SỐ 1") on Nguyen Khuyen Street sidewalk (X: 73..81, Z: 185.6..187.0) ---
    b.add_box(73.2, 0.0, 185.6, 80.8, 0.14, 187.0, tex("sidewalk_paver.webp"), tile_size=(2.0, 2.0))
    for bx in (73.4, 77.0, 80.6):
        b.add_cylinder(bx, 1.45, 185.75, 0.06, 0.06, 2.9, "", color="#1f4f94", segments=8)
    b.add_box(73.0, 2.85, 185.4, 81.0, 3.08, 187.2, "", color="#1f4f94")
    b.add_sign_panel("bus_stop_sign", 77.0, 2.15, 185.85, 5.8, 1.15, facing="+z")
    b.add_park_bench(77.0, 186.25, facing_z=True)

    # --- GATE 2 (East Sports / Main Boulevard Entrance: X = 86.0..96.0, Z = 184.5) ---
    for px in (85.5, 96.5):
        b.add_box(px - 0.7, 0.0, 183.8, px + 0.7, 4.8, 185.2, tex("split_stone_wall.webp"), tile_size=(2.0, 2.0))
        b.add_box(px - 0.85, 4.65, 183.65, px + 0.85, 5.0, 185.35, tex("red_brick_arch.webp"), tile_size=(2.0, 2.0))
        b.add_collider(f"gate2_pillar_{int(px)}", px - 0.75, px + 0.75, 183.7, 185.3, 0.0, 5.0)
    b.add_box(84.8, 4.5, 183.9, 97.2, 5.75, 185.1, tex("red_brick_arch.webp"), tile_size=(2.5, 2.5))
    b.add_sign_panel("the_thao_sign", 91.0, 5.12, 185.16, 10.2, 1.05, facing="+z")
    b.animated_doors.append(
        {
            "id": "gate2_left_leaf",
            "pivot": [86.3, 0.0, 184.5],
            "closedAngle": 0.0,
            "openAngle": 1.48,
            "triggerCenter": [91.0, 0.0, 184.5],
            "triggerRadius": 7.5,
            "speedRadPerSec": 2.4,
            "meshes": [{"id": "g2_l_top", "kind": "box", "bounds": [86.3, 1.85, 184.44, 90.9, 1.95, 184.56], "texture": "", "color": "#dedbd4"}],
            "cutouts": [
                {
                    "id": "g2_l_mesh",
                    "texture": tex("gate_inox_leaf.webp"),
                    "corners": [[86.3, 1.9, 184.5], [90.9, 1.9, 184.5], [90.9, 0.1, 184.5], [86.3, 0.1, 184.5]],
                    "alphaTest": 0.35,
                }
            ],
        }
    )
    b.animated_doors.append(
        {
            "id": "gate2_right_leaf",
            "pivot": [95.7, 0.0, 184.5],
            "closedAngle": 0.0,
            "openAngle": -1.48,
            "triggerCenter": [91.0, 0.0, 184.5],
            "triggerRadius": 7.5,
            "speedRadPerSec": 2.4,
            "meshes": [{"id": "g2_r_top", "kind": "box", "bounds": [91.1, 1.85, 184.44, 95.7, 1.95, 184.56], "texture": "", "color": "#dedbd4"}],
            "cutouts": [
                {
                    "id": "g2_r_mesh",
                    "texture": tex("gate_inox_leaf.webp"),
                    "corners": [[91.1, 1.9, 184.5], [95.7, 1.9, 184.5], [95.7, 0.1, 184.5], [91.1, 0.1, 184.5]],
                    "alphaTest": 0.35,
                }
            ],
        }
    )


def _add_red_arcade_colonade(
    b: CampusSceneBuilder,
    x0: float,
    x1: float,
    z_face: float,
    y_bot: float,
    y_top: float,
    *,
    bay_w: float = 4.6,
    depth: float = 0.75,
    skip_range: Optional[Tuple[float, float]] = None,
) -> None:
    """Adds iconic DNTU brick-red arched colonnade pillars + spandrel lintel along an X-axis facade."""
    z0, z1 = z_face - depth * 0.5, z_face + depth * 0.5
    # Continuous arched spandrel lintel along top of ground floor
    if skip_range:
        if x0 < skip_range[0]:
            b.add_box(x0, y_top - 0.95, z0, skip_range[0], y_top, z1, tex("red_brick_arch.webp"), tile_size=(3.0, 2.0))
        if skip_range[1] < x1:
            b.add_box(skip_range[1], y_top - 0.95, z0, x1, y_top, z1, tex("red_brick_arch.webp"), tile_size=(3.0, 2.0))
    else:
        b.add_box(x0, y_top - 0.95, z0, x1, y_top, z1, tex("red_brick_arch.webp"), tile_size=(3.0, 2.0))

    # Pillars + stepped arch haunches giving genuine semicircular silhouette
    n = max(2, int(round((x1 - x0) / bay_w)))
    step = (x1 - x0) / n
    for i in range(n + 1):
        px = x0 + i * step
        if skip_range and skip_range[0] + 0.4 < px < skip_range[1] - 0.4:
            continue
        b.add_box(px - 0.42, y_bot, z0, px + 0.42, y_top - 0.95, z1, tex("red_brick_arch.webp"), tile_size=(2.0, 2.5))
        # Cream stone capital trim
        b.add_box(px - 0.48, y_top - 1.05, z0 - 0.06, px + 0.48, y_top - 0.88, z1 + 0.06, tex("cream_stucco.webp"), tile_size=(1.5, 1.5))
        # Stepped arch haunch corners left & right of pillar
        if i < n:
            mid = px + step * 0.5
            if not (skip_range and skip_range[0] <= mid <= skip_range[1]):
                b.add_box(px + 0.42, y_top - 1.42, z0 + 0.04, px + 1.05, y_top - 0.95, z1 - 0.04, tex("red_brick_arch.webp"), tile_size=(2.0, 2.0))
                b.add_box(px + step - 1.05, y_top - 1.42, z0 + 0.04, px + step - 0.42, y_top - 0.95, z1 - 0.04, tex("red_brick_arch.webp"), tile_size=(2.0, 2.0))


def build_khu_a_and_san_nhac_nuoc(b: CampusSceneBuilder) -> None:
    """
    Khu A — Khối Phòng Lý Thuyết & Hiệu Bộ (X: 16..80, Z: 118..173):
    Iconic 3-story brick-red arched quadrangle enclosing the San Nhac Nuoc plaza,
    with open walk-through archways on South (main gate entry), North & East!
    """
    # --- Central San Nhac Nuoc Courtyard Ground & Water Fountain Pad ---
    b.add_ground_rect(23.0, 73.0, 125.0, 165.0, 0.028, tex("courtyard_cream.webp"), tile_size=(3.6, 3.6))
    # Raised rectangular emerald-slate granite water-jet fountain pad (X: 39..57, Z: 138..152)
    b.add_box(38.6, 0.0, 137.6, 57.4, 0.14, 152.4, tex("sidewalk_paver.webp"), tile_size=(2.5, 2.5))
    b.add_ground_rect(39.0, 57.0, 138.0, 152.0, 0.155, tex("water_fountain_teal.webp"), tile_size=(3.6, 3.6))
    # Subtle translucent shimmering water-jet mist rising cleanly from nozzles (realistic low opacity!)
    for jx in (42.5, 48.0, 53.5):
        for jz in (141.5, 145.0, 148.5):
            jh = 2.4 if (jx == 48.0 and jz == 145.0) else 1.5
            b.add_cylinder(jx, 0.15 + jh * 0.5, jz, 0.06, 0.14, jh, "", color="#ffffff", segments=8, transparent=True, opacity=0.26, unshaded=True)

    # Raised green turf planter islands flanking San Nhac Nuoc (West & East of fountain)
    for lx0, lx1 in [(27.0, 35.5), (60.5, 69.0)]:
        b.add_box(lx0, 0.0, 134.0, lx1, 0.28, 156.0, tex("sidewalk_paver.webp"), tile_size=(2.0, 2.0))
        b.add_ground_rect(lx0 + 0.25, lx1 - 0.25, 134.25, 155.75, 0.295, tex("grass_lawn.webp"), tile_size=(4.0, 4.0))
        b.add_collider(f"khu_a_lawn_{int(lx0)}", lx0, lx1, 134.0, 156.0, 0.0, 0.6)
    # Lush mature trees inside Khu A courtyard (matching the 2 big canopy clusters in Flycam!)
    b.add_tree(31.2, 140.0, "green", height=9.2, angle=0.3)
    b.add_tree(31.2, 151.0, "flamboyant", height=8.6, angle=1.1)
    b.add_tree(64.8, 140.0, "flamboyant", height=8.8, angle=0.7)
    b.add_tree(64.8, 151.0, "green", height=9.0, angle=2.0)

    # Maroon patio umbrellas & student picnic benches around courtyard edges
    for ux, uz in [(30.5, 160.2), (65.5, 160.2), (30.5, 130.0), (65.5, 130.0)]:
        b.add_patio_umbrella_set(ux, uz)

    # --- 1. SOUTH FRONT WING (Z: 164..173, X: 16..80) with GRAND CENTRAL ARCHWAY (X: 43..53, height 5.4m) ---
    # Left ground block (X: 16..43) & Right ground block (X: 53..80) — 1st floor brick-red arcade (Y: 0..4.4m)
    for bx0, bx1, cid in [(16.0, 43.0, "khua_s_left"), (53.0, 80.0, "khua_s_right")]:
        b.add_box(bx0, 0.0, 164.6, bx1, 4.4, 172.2, tex("cream_stucco.webp"), tile_size=(4.0, 3.6))
        b.add_box(bx0, 0.0, 164.4, bx1, 1.2, 172.4, tex("red_brick_arch.webp"), tile_size=(3.0, 2.0))
        b.add_collider(cid, bx0, bx1, 164.0, 173.0, 0.0, 12.0)
    # Iconic brick-red arched colonnade on South (+Z) and Courtyard (-Z) faces
    _add_red_arcade_colonade(b, 16.0, 80.0, 172.7, 0.0, 4.4, skip_range=(43.0, 53.0))
    _add_red_arcade_colonade(b, 24.0, 72.0, 164.3, 0.0, 4.4, skip_range=(43.0, 53.0))

    # Central Vaulted Archway framing (X: 43..53, height 5.4m clear!)
    b.add_box(42.2, 0.0, 164.0, 43.2, 5.4, 173.2, tex("red_brick_arch.webp"), tile_size=(2.5, 2.5))
    b.add_box(52.8, 0.0, 164.0, 53.8, 5.4, 173.2, tex("red_brick_arch.webp"), tile_size=(2.5, 2.5))
    # Dedicated Khu A Foyer Glass Entrance mounted cleanly on West inner wall of South Archway (X=43.26, Z=168.5)
    # Keeps central X=48 walkthrough into San Nhac Nuoc 100% open & unobstructed!
    b.add_box(43.18, 0.0, 166.65, 43.32, 3.52, 166.85, tex("cream_stucco.webp"), tile_size=(1.0, 2.0))
    b.add_box(43.18, 0.0, 170.15, 43.32, 3.52, 170.35, tex("cream_stucco.webp"), tile_size=(1.0, 2.0))
    b.add_box(43.18, 3.45, 166.60, 43.38, 3.68, 170.40, tex("cream_stucco.webp"), tile_size=(2.0, 1.0))
    b.add_box(43.20, 0.0, 166.75, 44.05, 0.06, 170.25, tex("sidewalk_paver.webp"), tile_size=(1.5, 1.5))
    b.add_sign_panel("glass_entrance", 43.26, 1.74, 168.5, 3.3, 3.35, facing="+x", unshaded=False)
    # Stepped crimson arch crown overhead at Y=4.8..5.6
    b.add_box(43.2, 4.75, 164.0, 44.8, 5.45, 173.2, tex("red_brick_arch.webp"), tile_size=(2.0, 2.0))
    b.add_box(51.2, 4.75, 164.0, 52.8, 5.45, 173.2, tex("red_brick_arch.webp"), tile_size=(2.0, 2.0))
    b.add_box(42.2, 5.35, 164.0, 53.8, 5.85, 173.2, tex("cream_stucco.webp"), tile_size=(3.0, 2.0))

    # 2nd Floor continuous real-photo colonnade gallery (Y: 4.4..8.4m) + Central Pavilion with REAL khua_front_upper!
    b.add_box(16.0, 4.4, 164.0, 80.0, 8.4, 173.0, tex("window_gallery_cream.webp"), tile_size=(9.5, 4.0))
    b.add_box(15.6, 4.25, 163.7, 80.4, 4.55, 173.3, tex("cream_stucco.webp"), tile_size=(4.0, 1.0))
    b.add_box(38.0, 8.4, 163.8, 58.0, 11.8, 173.2, tex("window_gallery_cream.webp"), tile_size=(9.5, 3.4))
    # Real photographed Khu A front upper pavilion windows with fluted white double-pilasters & dentil cornice!
    b.add_quad((38.0, 8.4, 173.12), (58.0, 8.4, 173.12), (58.0, 4.4, 173.12), (38.0, 4.4, 173.12), tex("khua_front_upper.webp"), outward_hint=(0, 0, 1))
    b.add_quad((38.0, 11.8, 173.26), (58.0, 11.8, 173.26), (58.0, 8.4, 173.26), (38.0, 8.4, 173.26), tex("khua_front_upper.webp"), outward_hint=(0, 0, 1))
    # Terracotta Pitched Roofs over South Wing + Elevated Central Pavilion with Zero-Distortion Symmetrical Dormer Gables
    b.add_hipped_roof(16.0, 38.2, 164.0, 173.0, 8.4, 2.4, tex("terracotta_roof.webp"), overhang=0.8)
    b.add_hipped_roof(57.8, 80.0, 164.0, 173.0, 8.4, 2.4, tex("terracotta_roof.webp"), overhang=0.8)
    b.add_hipped_roof(37.6, 58.4, 163.6, 173.4, 11.8, 2.9, tex("terracotta_roof.webp"), overhang=0.9)
    # 100% symmetrical non-distorted triangular terracotta gables facing Gate 1 (exact match to s3_khua_zoom.png!)
    b.add_gable_dormer(48.0, 11.85, 173.95, 9.2, 2.95, facing="+z")
    b.add_gable_dormer(27.0, 8.45, 173.65, 6.4, 2.35, facing="+z")
    b.add_gable_dormer(69.0, 8.45, 173.65, 6.4, 2.35, facing="+z")

    # --- 2. NORTH WING (Z: 118..126, X: 16..80) — 3 stories with North Walk-through Archway (X: 44..52) ---
    for bx0, bx1, cid in [(16.0, 44.0, "khua_n_left"), (52.0, 80.0, "khua_n_right")]:
        b.add_box(bx0, 0.0, 118.4, bx1, 4.2, 125.6, tex("cream_stucco.webp"), tile_size=(4.0, 3.6))
        b.add_collider(cid, bx0, bx1, 118.0, 126.0, 0.0, 12.0)
    _add_red_arcade_colonade(b, 24.0, 72.0, 125.8, 0.0, 4.2, skip_range=(44.0, 52.0))
    _add_red_arcade_colonade(b, 16.0, 80.0, 118.2, 0.0, 4.2, skip_range=(44.0, 52.0))
    b.add_box(16.0, 4.2, 118.0, 80.0, 11.4, 126.0, tex("window_gallery_cream.webp"), tile_size=(11.5, 7.2))
    b.add_hipped_roof(16.0, 80.0, 118.0, 126.0, 11.4, 2.8, tex("terracotta_roof.webp"), overhang=0.85)
    # Matching symmetrical central triangular dormer overlooking San Nhac Nuoc (exact match to s11_courtyard_1.png!)
    b.add_gable_dormer(48.0, 11.45, 126.65, 8.8, 2.75, facing="+z")

    # --- 3. WEST WING (X: 16..24, Z: 126..164) — 3 stories solid wing ---
    b.add_box(16.4, 0.0, 126.0, 23.6, 4.2, 164.0, tex("cream_stucco.webp"), tile_size=(4.0, 3.6))
    b.add_box(23.5, 3.25, 126.0, 24.2, 4.2, 164.0, tex("red_brick_arch.webp"), tile_size=(3.0, 1.5))
    for pz in range(128, 164, 5):
        b.add_box(23.4, 0.0, pz - 0.4, 24.2, 3.3, pz + 0.4, tex("red_brick_arch.webp"), tile_size=(2.0, 2.5))
    b.add_box(16.0, 4.2, 126.0, 24.0, 11.4, 164.0, tex("window_gallery_cream.webp"), tile_size=(11.5, 7.2))
    b.add_hipped_roof(16.0, 24.0, 126.0, 164.0, 11.4, 2.6, tex("terracotta_roof.webp"), overhang=0.85)
    b.add_collider("khua_west_wing", 16.0, 24.2, 126.0, 164.0, 0.0, 12.0)

    # --- 4. EAST WING (X: 72..80, Z: 126..164) — 3 stories with East Boulevard Archway (Z: 141..149) ---
    for bz0, bz1, cid in [(126.0, 141.0, "khua_e_north"), (149.0, 164.0, "khua_e_south")]:
        b.add_box(72.4, 0.0, bz0, 79.6, 4.2, bz1, tex("cream_stucco.webp"), tile_size=(4.0, 3.6))
        b.add_collider(cid, 72.0, 80.2, bz0, bz1, 0.0, 12.0)
    for pz in (128, 133, 138, 141, 149, 154, 159, 163):
        b.add_box(71.8, 0.0, pz - 0.4, 72.6, 4.2, pz + 0.4, tex("red_brick_arch.webp"), tile_size=(2.0, 2.5))
        b.add_box(79.4, 0.0, pz - 0.4, 80.2, 4.2, pz + 0.4, tex("red_brick_arch.webp"), tile_size=(2.0, 2.5))
    b.add_box(71.8, 3.3, 126.0, 72.6, 4.2, 164.0, tex("red_brick_arch.webp"), tile_size=(3.0, 1.5))
    b.add_box(79.4, 3.3, 126.0, 80.2, 4.2, 164.0, tex("red_brick_arch.webp"), tile_size=(3.0, 1.5))
    b.add_box(72.0, 4.2, 126.0, 80.0, 11.4, 164.0, tex("window_gallery_cream.webp"), tile_size=(11.5, 7.2))
    b.add_hipped_roof(72.0, 80.0, 126.0, 164.0, 11.4, 2.6, tex("terracotta_roof.webp"), overhang=0.85)

    # --- 5. SW Parking Area ("Khu Đỗ Xe") west of Khu A (X: 2.2..13.0, Z: 122..178) ---
    for cz in (156.0, 166.0, 175.0):
        b.add_quad((2.4, 3.55, cz - 4.2), (10.2, 3.05, cz - 4.2), (10.2, 3.05, cz + 4.2), (2.4, 3.55, cz + 4.2), tex("canopy_tan.webp"), tile_size=(3.0, 3.0), double_side=True)
        for px in (2.6, 10.0):
            b.add_cylinder(px, 1.65, cz - 3.9, 0.09, 0.09, 3.3, "", color="#dedbd4", segments=8)
            b.add_cylinder(px, 1.65, cz + 3.9, 0.09, 0.09, 3.3, "", color="#dedbd4", segments=8)
    b.add_quad((2.2, 3.4, 122.0), (10.6, 2.85, 122.0), (10.6, 2.85, 149.0), (2.2, 3.4, 149.0), tex("barrel_roof_silver.webp"), tile_size=(3.5, 3.5), double_side=True)
    for pz in range(123, 150, 6):
        b.add_cylinder(2.5, 1.65, pz, 0.1, 0.1, 3.3, "", color="#385f46", segments=8)
        b.add_cylinder(10.3, 1.4, pz, 0.1, 0.1, 2.8, "", color="#385f46", segments=8)


def build_east_corridor_zones(b: CampusSceneBuilder) -> None:
    """
    East Strip along Main Axial Boulevard (South -> North):
      1. Sân Tennis (X: 102..132, Z: 156..182)
      2. Hồ bơi Paradise (X: 101..132, Z: 114..152)
      3. Công viên Sáng tạo (X: 100..132, Z: 66..110)
    """
    # --- 1. SÂN TENNIS (X: 102..132, Z: 156..182) ---
    b.add_ground_rect(102.0, 132.0, 156.0, 182.0, 0.028, tex("court_sage_acrylic.webp"), tile_size=(5.0, 5.0))
    b.add_ground_rect(106.5, 127.5, 160.5, 177.5, 0.036, tex("court_blue_acrylic.webp"), tile_size=(5.0, 5.0))
    lw = 0.12
    for z_line in (160.5, 162.1, 175.9, 177.5):
        b.add_ground_rect(106.5, 127.5, z_line - lw, z_line + lw, 0.048, "", color="#ffffff", unshaded=True)
    for x_line in (106.5, 111.8, 122.2, 127.5):
        b.add_ground_rect(x_line - lw, x_line + lw, 160.5, 177.5, 0.048, "", color="#ffffff", unshaded=True)
    b.add_ground_rect(111.8, 122.2, 169.0 - lw, 169.0 + lw, 0.048, "", color="#ffffff", unshaded=True)
    b.add_cylinder(117.0, 0.56, 160.0, 0.06, 0.06, 1.12, "", color="#385f46", segments=8)
    b.add_cylinder(117.0, 0.56, 178.0, 0.06, 0.06, 1.12, "", color="#385f46", segments=8)
    b.add_box(116.95, 0.96, 160.0, 117.05, 1.05, 178.0, "", color="#ffffff", unshaded=True)
    b.add_fence_segment(117.0, 160.0, 117.0, 178.0, height=0.96, collide=True)
    b.add_fence_segment(102.0, 156.0, 132.0, 156.0, height=3.8)
    b.add_fence_segment(132.0, 156.0, 132.0, 182.0, height=3.8)
    b.add_fence_segment(102.0, 182.0, 132.0, 182.0, height=3.8)
    b.add_fence_segment(102.0, 156.0, 102.0, 166.0, height=3.8)
    b.add_fence_segment(102.0, 171.0, 102.0, 182.0, height=3.8)
    for fx, fz in [(102.4, 156.4), (131.6, 156.4), (102.4, 181.6), (131.6, 181.6)]:
        b.add_cylinder(fx, 4.5, fz, 0.09, 0.14, 9.0, "", color="#4a545a", segments=8)
        b.add_box(fx - 0.55, 8.8, fz - 0.25, fx + 0.55, 9.25, fz + 0.25, "", color="#ffffff", unshaded=True, mesh_id=b._next_id("lamp"))

    # --- 2. HỒ BƠI PARADISE (X: 101..132, Z: 114..152) ---
    b.add_ground_rect(101.0, 132.5, 114.0, 152.0, 0.030, tex("sidewalk_paver.webp"), tile_size=(3.0, 3.0))
    b.add_box(106.0, 0.0, 119.0, 128.0, 0.22, 147.0, tex("sidewalk_paver.webp"), tile_size=(2.0, 2.0))
    b.add_ground_rect(106.5, 127.5, 119.5, 146.5, 0.24, tex("pool_water_cyan.webp"), tile_size=(5.2, 5.2), unshaded=True)
    b.add_collider("pool_water_basin", 106.3, 127.7, 119.3, 146.7, 0.0, 1.5)
    for lx in (110.5, 114.8, 119.2, 123.5):
        b.add_box(lx - 0.07, 0.24, 119.8, lx + 0.07, 0.30, 146.2, "", color="#ffffff", unshaded=True)
    for sx in (108.5, 112.7, 117.0, 121.3, 125.5):
        b.add_box(sx - 0.32, 0.22, 146.6, sx + 0.32, 0.72, 147.4, "", color="#dedbd4")
        b.add_box(sx - 0.34, 0.72, 146.55, sx + 0.34, 0.80, 147.45, "", color="#1f4f94")
    # Real photographed alternating pale-cyan & lime-green translucent Paradise Pool canopies!
    canopy_bands = [
        (119.0, 126.0, tex("canopy_teal.webp")),
        (126.2, 133.2, tex("canopy_green.webp")),
        (133.4, 140.4, tex("canopy_teal.webp")),
        (140.6, 147.6, tex("canopy_green.webp")),
    ]
    for z0, z1, c_tex in canopy_bands:
        zm = (z0 + z1) * 0.5
        b.add_quad((105.0, 4.85, z0), (117.0, 5.75, z0), (117.0, 5.75, z1), (105.0, 4.85, z1), c_tex, tile_size=(3.2, 3.2), double_side=True)
        b.add_quad((117.0, 5.75, z0), (129.0, 4.85, z0), (129.0, 4.85, z1), (117.0, 5.75, z1), c_tex, tile_size=(3.2, 3.2), double_side=True)
        for px in (105.2, 128.8):
            b.add_cylinder(px, 2.45, zm, 0.11, 0.12, 4.9, "", color="#dedbd4", segments=8)
            b.add_collider(f"pool_post_{int(px)}_{int(zm)}", px - 0.2, px + 0.2, zm - 0.2, zm + 0.2, 0.0, 4.5)
    b.add_box(101.0, 0.0, 129.2, 101.5, 3.8, 129.7, "", color="#1d4b57")
    b.add_box(101.0, 0.0, 136.3, 101.5, 3.8, 136.8, "", color="#1d4b57")
    b.add_box(100.9, 3.1, 129.0, 101.6, 4.35, 137.0, "", color="#1d4b57")
    b.add_sign_panel("ho_boi_sign", 100.84, 3.72, 133.0, 7.6, 1.15, facing="-x")
    b.add_box(101.0, 0.0, 114.2, 101.4, 1.35, 129.2, tex("sidewalk_paver.webp"), tile_size=(3.0, 1.5))
    b.add_box(101.0, 0.0, 136.8, 101.4, 1.35, 151.8, tex("sidewalk_paver.webp"), tile_size=(3.0, 1.5))
    b.add_collider("pool_wall_n", 100.9, 101.5, 114.2, 129.2, 0.0, 2.0)
    b.add_collider("pool_wall_s", 100.9, 101.5, 136.8, 151.8, 0.0, 2.0)
    for pz in (120.0, 130.0, 140.0, 149.0):
        b.add_shrub(133.2, pz, width=2.6, height=1.4, rot=1.5)

    # --- 3. CÔNG VIÊN SÁNG TẠO (X: 100..132, Z: 66..110) ---
    b.add_cylinder(116.0, 0.02, 88.0, 11.2, 11.4, 0.04, tex("sidewalk_paver.webp"), repeat=(6, 6), segments=20)
    b.add_cylinder(116.0, 0.055, 88.0, 5.2, 5.3, 0.06, tex("water_fountain_teal.webp"), repeat=(3, 3), segments=18)
    b.add_cylinder(116.0, 0.25, 88.0, 1.15, 1.3, 0.35, tex("sidewalk_paver.webp"), repeat=(2, 1), segments=14)
    b.add_cylinder(116.0, 1.35, 88.0, 0.08, 0.18, 2.0, "", color="#ffffff", segments=8, transparent=True, opacity=0.26, unshaded=True)
    for k in range(4):
        ang = k * math.pi * 0.5
        b.add_cylinder(116.0 + math.cos(ang) * 2.4, 0.78, 88.0 + math.sin(ang) * 2.4, 0.06, 0.12, 1.3, "", color="#ffffff", segments=8, transparent=True, opacity=0.26, unshaded=True)
    b.add_ground_rect(100.0, 131.0, 86.2, 89.8, 0.026, tex("sidewalk_paver.webp"), tile_size=(3.0, 3.0))
    b.add_ground_rect(114.2, 117.8, 69.0, 108.0, 0.026, tex("sidewalk_paver.webp"), tile_size=(3.0, 3.0))
    # Hexagonal Open Pavilion Gazebo at NE corner of park (center 124.5, 76.5) — terracotta roof matching s9_park_sharp.png!
    gx, gz, gr = 124.5, 76.5, 3.4
    b.add_cylinder(gx, 0.12, gz, gr + 0.35, gr + 0.45, 0.24, tex("sidewalk_paver.webp"), repeat=(2, 2), segments=6)
    for k in range(6):
        ang = k * (math.tau / 6.0)
        px = gx + math.cos(ang) * (gr - 0.25)
        pz = gz + math.sin(ang) * (gr - 0.25)
        b.add_cylinder(px, 1.75, pz, 0.12, 0.14, 3.1, "", color="#4a545a", segments=8)
        b.add_collider(f"gazebo_col_{k}", px - 0.2, px + 0.2, pz - 0.2, pz + 0.2, 0.0, 3.2)
    b.add_cylinder(gx, 4.15, gz, 0.15, gr + 0.85, 1.75, tex("terracotta_roof.webp"), repeat=(4, 2), segments=6, double_side=True)
    b.add_park_bench(109.0, 82.0, facing_z=True)
    b.add_park_bench(123.0, 94.5, facing_z=True)
    b.add_park_bench(109.0, 94.5, facing_z=True)
    b.add_box(101.2, 0.0, 83.2, 101.6, 2.8, 83.6, "", color="#385f46")
    b.add_box(101.2, 0.0, 92.4, 101.6, 2.8, 92.8, "", color="#385f46")
    b.add_box(101.1, 2.55, 83.0, 101.7, 3.55, 93.0, "", color="#385f46")
    b.add_sign_panel("cong_vien_sign", 101.04, 3.05, 88.0, 8.8, 0.92, facing="-x")
    for tx, tz, kind, th in [
        (105.5, 74.0, "green", 8.5),
        (114.0, 72.5, "flamboyant", 8.2),
        (128.5, 85.0, "green", 8.8),
        (131.5, 93.0, "green", 8.2),
        (127.0, 103.5, "flamboyant", 8.0),
        (106.5, 104.5, "green", 8.4),
        (117.0, 105.5, "palm", 9.6),
    ]:
        b.add_tree(tx, tz, kind, height=th, angle=tx * 0.2)
    for sx, sz in [(105.0, 85.0), (105.0, 91.0), (112.0, 99.5), (120.5, 99.5), (121.0, 79.0), (132.5, 80.0), (132.5, 98.0)]:
        b.add_shrub(sx, sz, width=2.2, height=1.1, rot=sx * 0.3)


def build_rear_twin_towers_f_and_g(b: CampusSceneBuilder) -> None:
    """
    North-East Rear Twin Parallel Modern Towers:
      - Building F (Technology Practice Center — 4F, mint-grey ACP + bold crimson 3F portal)
      - Palm & Vine-Covered Arched Trellis Alley (X: 104.5..113.0)
      - Building G (Integrated Center — 6F coral-red corrugated + dark charcoal podium + dark teal roof & FITNESS canopy)
    """
    # --- 1. NHÀ F — KHỐI THỰC HÀNH CÔNG NGHỆ (X: 89.5..104.0, Z: 14..55, height 15.2m) ---
    b.add_box(89.5, 0.0, 14.0, 104.0, 14.8, 55.0, tex("building_f_acp.webp"), tile_size=(4.8, 4.8))
    b.add_box(91.2, 14.8, 17.5, 102.3, 16.6, 51.5, tex("building_f_acp.webp"), tile_size=(4.8, 4.8))
    b.add_box(88.8, 14.6, 13.4, 104.7, 15.25, 55.6, tex("barrel_roof_silver.webp"), tile_size=(4.0, 4.0))
    b.add_box(90.6, 16.5, 16.9, 102.9, 17.0, 52.1, tex("barrel_roof_silver.webp"), tile_size=(4.0, 4.0))
    # Real satin rose-crimson 3-story portal (s81_nha_f_front.png!)
    b.add_box(92.0, 0.0, 55.0, 93.4, 13.6, 57.4, tex("building_f_crimson.webp"), tile_size=(2.4, 4.5))
    b.add_box(100.1, 0.0, 55.0, 101.5, 13.6, 57.4, tex("building_f_crimson.webp"), tile_size=(2.4, 4.5))
    b.add_box(92.0, 12.0, 55.0, 101.5, 13.8, 57.5, tex("building_f_crimson.webp"), tile_size=(3.0, 2.0))
    b.add_box(93.4, 4.1, 55.0, 100.1, 4.45, 57.1, tex("sidewalk_paver.webp"), tile_size=(3.0, 1.0))
    b.add_box(93.4, 8.1, 55.0, 100.1, 8.45, 57.0, tex("sidewalk_paver.webp"), tile_size=(3.0, 1.0))
    b.add_sign_panel("glass_entrance", 96.75, 1.95, 55.1, 4.8, 3.8, facing="+z", unshaded=False)
    b.add_sign_panel("khu_f_sign", 96.75, 12.9, 57.58, 9.2, 1.55, facing="+z")
    b.add_collider("building_f_main", 89.4, 104.2, 13.8, 55.2, 0.0, 17.0)
    b.add_collider("building_f_portal_l", 91.9, 93.5, 55.0, 57.5, 0.0, 14.0)
    b.add_collider("building_f_portal_r", 100.0, 101.6, 55.0, 57.5, 0.0, 14.0)

    # --- 2. HẺM CỌ & GIÀN HOA GIẤY (Palm & Flowering Bougainvillea Vine Tunnel between F and G: X: 104.2..113.0) ---
    for tz in range(18, 55, 5):
        b.add_cylinder(105.0, 2.0, tz, 0.07, 0.08, 4.0, "", color="#dedbd4", segments=8)
        b.add_cylinder(112.2, 2.0, tz, 0.07, 0.08, 4.0, "", color="#dedbd4", segments=8)
        b.add_box(104.9, 3.95, tz - 0.09, 112.3, 4.12, tz + 0.09, "", color="#dedbd4")
        if tz < 52:
            # Pitched flowering bougainvillea vine arch canopy matching s39_nha_g_front.png!
            b.add_quad((105.0, 4.05, tz), (108.6, 4.95, tz), (108.6, 4.95, tz + 5.0), (105.0, 4.05, tz + 5.0), tex("bougainvillea_vine.webp"), tile_size=(3.2, 3.2), double_side=True)
            b.add_quad((108.6, 4.95, tz), (112.2, 4.05, tz), (112.2, 4.05, tz + 5.0), (108.6, 4.95, tz + 5.0), tex("bougainvillea_vine.webp"), tile_size=(3.2, 3.2), double_side=True)
    for pz in (20.5, 29.5, 38.5, 47.5, 56.5):
        b.add_tree(105.8, pz, "palm", height=9.8, angle=pz * 0.2)
        b.add_tree(111.4, pz + 2.2, "palm", height=10.2, angle=pz * 0.35)

    # --- 3. TRUNG TÂM TÍCH HỢP — NHÀ G (X: 113.2..132.5, Z: 7.5..53.5, 6 stories height 21.8m) ---
    # Real vertical charcoal-slat + white-louver podium & West alley elevation (`s39_nha_g_wall.png`)
    b.add_box(113.2, 0.0, 7.5, 132.5, 6.8, 53.5, tex("building_g_dark.webp"), tile_size=(5.0, 4.0))
    # Real corrugated ruby-coral metal upper facade (`s39_nha_g_wall.png`)
    b.add_box(113.0, 6.8, 7.3, 132.7, 20.8, 53.7, tex("building_g_coral.webp"), tile_size=(5.2, 5.2))
    # Authentic West-facing vertical louver facade overlay along the palm alley (`X=112.92`)
    b.add_quad((112.92, 20.8, 8.0), (112.92, 20.8, 46.5), (112.92, 6.8, 46.5), (112.92, 6.8, 8.0), tex("building_g_dark.webp"), tile_size=(5.0, 4.5), outward_hint=(-1, 0, 0))
    for fx in (113.0, 119.5, 126.0, 132.5):
        b.add_box(fx - 0.32, 0.0, 53.55, fx + 0.32, 21.0, 54.05, "", color="#4a545a")
    for fz in (12.0, 24.0, 36.0, 48.0):
        b.add_box(112.75, 0.0, fz - 0.32, 113.25, 21.0, fz + 0.32, "", color="#4a545a")
    b.add_box(111.8, 20.8, 6.2, 133.9, 21.85, 54.9, "", color="#1d4b57")
    b.add_box(116.0, 21.85, 11.0, 129.6, 23.1, 49.5, tex("barrel_roof_silver.webp"), tile_size=(5.0, 5.0))
    b.add_box(113.6, 4.1, 53.5, 132.1, 5.35, 57.6, "", color="#1d4b57")
    for cx in (114.6, 120.2, 125.6, 131.2):
        b.add_cylinder(cx, 2.05, 57.1, 0.18, 0.2, 4.1, "", color="#4a545a", segments=10)
        b.add_collider(f"g_canopy_col_{int(cx)}", cx - 0.25, cx + 0.25, 56.8, 57.4, 0.0, 4.2)
    b.add_sign_panel("khu_g_sign", 122.85, 4.72, 57.68, 16.4, 1.15, facing="+z")
    b.add_sign_panel("khu_g_sign", 112.72, 17.8, 30.5, 18.0, 2.2, facing="-x")
    b.add_sign_panel("glass_entrance", 122.85, 2.0, 53.62, 6.4, 3.9, facing="+z", unshaded=False)
    b.add_collider("building_g_main", 113.0, 132.8, 7.3, 53.8, 0.0, 22.0)


def build_mid_campus_b_c_and_h(b: CampusSceneBuilder) -> None:
    """
    True Real-Life Mid-Campus Layout (verified from s1_flycam_south.png, s10_stage_0/90/180/270.png & s21_opposite_lib.png):
      1. Khối B (Thực hành Kinh tế - Quản trị): Terracotta-roofed rectangular courtyard block (X: 9..41, Z: 70..107)
         with green inner atrium garden + outdoor blue court along its West side.
      2. Trung Tâm Thông Tin - Thư Viện (Khu C): Standalone powder-blue & mirror-reflective glass library hall
         (X: 43..60, Z: 70..107) with pale-mint/silver corrugated gabled roof + terracotta eave trim +
         deep cobalt cylindrical columns along BOTH South front entrance & long East park-facing elevation!
      3. Công Viên Sân Khấu Ngoài Trời (`Trung tâm Tổ chức Sự kiện & Giải trí`, X: 60.5..83.0, Z: 64..108):
         Directly East of Thư Viện C — lush green artificial-turf park with curved cream tensile stage canopy,
         wooden stage deck with red-carpet stairs, DNTU Event LED screen right in front of Nhà F, and two neat
         rows of wooden picnic tables & pastel sun umbrellas connecting seamlessly across Đại Lộ Trục Chính
         straight into Công Viên Sáng Tạo (located between Hồ Bơi Paradise & Nhà G)!
    """
    # --- 1. KHỐI B (THỰC HÀNH KINH TẾ - QUẢN TRỊ, X: 9..41, Z: 70..107) ---
    b.add_ground_rect(18.0, 32.0, 79.0, 98.0, 0.03, tex("grass_lawn.webp"), tile_size=(4.0, 4.0))
    b.add_tree(22.5, 88.5, "green", height=7.6, angle=0.4)
    b.add_tree(28.5, 88.5, "flamboyant", height=7.2, angle=1.5)

    b.add_box(9.0, 0.0, 70.0, 41.0, 11.4, 79.5, tex("window_gallery_cream.webp"), tile_size=(11.5, 7.2))
    b.add_box(9.0, 0.0, 79.5, 18.5, 11.4, 97.5, tex("window_gallery_cream.webp"), tile_size=(11.5, 7.2))
    b.add_box(31.5, 0.0, 79.5, 41.0, 11.4, 97.5, tex("window_gallery_cream.webp"), tile_size=(11.5, 7.2))
    b.add_box(9.0, 0.0, 97.5, 41.0, 11.4, 107.0, tex("window_gallery_cream.webp"), tile_size=(11.5, 7.2))
    for bx in (11.0, 16.0, 21.2, 28.8, 34.0, 39.0):
        b.add_box(bx - 0.32, 0.0, 106.9, bx + 0.32, 11.4, 107.55, tex("library_cobalt_col.webp"), tile_size=(1.0, 5.0))
    # Crisp South main glass lobby entrance + cantilevered canopy directly beneath Khối B signboard (X=25.0, Z=107.06)
    b.add_box(21.6, 3.62, 107.0, 28.4, 4.05, 109.1, "", color="#dedbd4")
    b.add_box(22.3, 0.0, 107.0, 27.7, 0.14, 108.5, tex("red_brick_arch.webp"), tile_size=(2.0, 2.0))
    b.add_sign_panel("glass_entrance", 25.0, 1.84, 107.06, 4.4, 3.48, facing="+z", unshaded=False)
    b.add_sign_panel("khoi_b_sign", 25.0, 5.2, 107.62, 8.6, 1.55, facing="+z")
    b.add_collider("khoi_b_north", 9.0, 41.0, 70.0, 79.5, 0.0, 12.0)
    b.add_collider("khoi_b_west", 9.0, 18.5, 79.5, 97.5, 0.0, 12.0)
    b.add_collider("khoi_b_east", 31.5, 41.0, 79.5, 97.5, 0.0, 12.0)
    b.add_collider("khoi_b_south", 9.0, 41.0, 97.5, 107.5, 0.0, 12.0)

    b.add_hipped_roof(9.0, 41.0, 70.0, 79.5, 11.4, 2.5, tex("terracotta_roof.webp"), overhang=0.75)
    b.add_hipped_roof(9.0, 41.0, 97.5, 107.0, 11.4, 2.5, tex("terracotta_roof.webp"), overhang=0.75)
    b.add_hipped_roof(9.0, 18.5, 79.0, 98.0, 11.4, 2.3, tex("terracotta_roof.webp"), overhang=0.7)
    b.add_hipped_roof(31.5, 41.0, 79.0, 98.0, 11.4, 2.3, tex("terracotta_roof.webp"), overhang=0.7)

    # Blue outdoor volleyball/basketball court along West side of Khối B (exact match to s1_flycam_south.png!)
    b.add_ground_rect(2.4, 8.2, 74.0, 103.0, 0.032, tex("court_blue_acrylic.webp"), tile_size=(4.0, 4.0))
    b.add_ground_rect(2.9, 7.7, 74.6, 74.75, 0.046, "", color="#ffffff", unshaded=True)
    b.add_ground_rect(2.9, 7.7, 102.2, 102.35, 0.046, "", color="#ffffff", unshaded=True)

    # Low terracotta-roofed gallery along South of Khối B
    b.add_box(11.0, 0.0, 113.4, 34.0, 3.6, 115.8, tex("red_brick_arch.webp"), tile_size=(3.2, 2.4))
    b.add_hipped_roof(11.0, 34.0, 113.4, 115.8, 3.6, 1.1, tex("terracotta_roof.webp"), overhang=0.45)
    b.add_collider("khoi_b_maroon_gallery", 11.0, 34.0, 113.4, 115.8, 0.0, 4.5)

    # --- 2. TRUNG TÂM THÔNG TIN - THƯ VIỆN (KHU C, X: 43.2..60.0, Z: 70.0..107.0) ---
    # Exact match to s1_flycam_south.png, s21_thuvien_c.png & s10_stage_180.png!
    b.add_box(43.2, 0.0, 70.0, 60.0, 9.2, 107.0, tex("library_powder_blue.webp"), tile_size=(4.5, 4.5))
    # Mirror-reflective tree glass curtain walls on BOTH South front entrance & long East park-facing elevation!
    b.add_quad((44.2, 8.6, 107.06), (59.0, 8.6, 107.06), (59.0, 0.9, 107.06), (44.2, 0.9, 107.06), tex("library_blue_glass.webp"), tile_size=(5.8, 7.7), outward_hint=(0, 0, 1))
    b.add_quad((60.06, 8.6, 105.6), (60.06, 8.6, 71.4), (60.06, 0.9, 71.4), (60.06, 0.9, 105.6), tex("library_blue_glass.webp"), tile_size=(5.8, 7.7), outward_hint=(1, 0, 0))
    # Deep cobalt cylindrical columns on split-stone plinths along South entrance (facing Khu A)
    for cx in (45.2, 49.0, 54.2, 58.0):
        b.add_cylinder(cx, 4.9, 107.6, 0.34, 0.36, 8.2, tex("library_cobalt_col.webp"), segments=12)
        b.add_box(cx - 0.48, 0.0, 107.12, cx + 0.48, 0.85, 108.08, tex("split_stone_wall.webp"), tile_size=(1.5, 1.5))
        b.add_cylinder(cx, 9.0, 107.6, 0.44, 0.40, 0.45, "", color="#dedbd4", segments=12)
    # 7 Deep cobalt cylindrical columns on split-stone plinths along long East facade overlooking Stage Park (s10_stage_180.png!)
    for cz in (72.0, 77.5, 83.0, 88.5, 94.0, 99.5, 105.0):
        b.add_cylinder(60.55, 4.9, cz, 0.34, 0.36, 8.2, tex("library_cobalt_col.webp"), segments=12)
        b.add_box(60.08, 0.0, cz - 0.48, 61.02, 0.85, cz + 0.48, tex("split_stone_wall.webp"), tile_size=(1.5, 1.5))
        b.add_cylinder(60.55, 9.0, cz, 0.44, 0.40, 0.45, "", color="#dedbd4", segments=12)
        b.add_collider(f"lib_east_col_{int(cz)}", 60.0, 61.1, cz - 0.5, cz + 0.5, 0.0, 9.5)
    # Cantilevered white front canopy facing Khu A (South) + burgundy granite steps + real gold sign!
    b.add_box(46.2, 3.6, 107.0, 57.0, 4.5, 110.4, "", color="#dedbd4")
    b.add_box(47.4, 0.0, 107.0, 55.8, 0.32, 109.6, tex("red_brick_arch.webp"), tile_size=(2.0, 2.0))
    b.add_sign_panel("thu_vien_c_sign", 51.6, 4.05, 110.46, 10.4, 0.92, facing="+z")
    b.add_sign_panel("glass_entrance", 51.6, 1.95, 107.14, 4.6, 3.3, facing="+z", unshaded=False)
    # Iconic pale-mint/silver corrugated low-pitched gabled roof with terracotta eave trim (exact match to s1_flycam_south.png!)
    b.add_hipped_roof(43.2, 60.2, 70.0, 107.0, 9.2, 2.4, tex("barrel_roof_silver.webp"), overhang=0.9, tile_size=(4.2, 4.2))
    # Subtle terracotta fascia trim along East eave matching User's Image 3!
    b.add_box(60.4, 9.05, 69.2, 61.3, 9.42, 107.8, tex("terracotta_roof.webp"), tile_size=(2.5, 1.0))
    b.add_collider("library_c_main", 43.1, 60.3, 69.9, 107.2, 0.0, 10.0)

    # --- 3. CÔNG VIÊN SÂN KHẤU NGOÀI TRỜI (`Trung tâm Tổ chức Sự kiện & Giải trí`, X: 60.5..82.8, Z: 64..108) ---
    # Directly East of Thư Viện C — lush bright-green artificial turf park stretching into Công Viên Sáng Tạo!
    b.add_ground_rect(60.5, 82.8, 64.0, 108.5, 0.032, tex("stage_park_turf.webp"), tile_size=(4.5, 4.5))
    # Raised lush green turf border bench along Library C East columns (matching s10_stage_180.png!)
    b.add_box(60.2, 0.0, 70.2, 61.8, 0.42, 106.8, tex("stage_park_turf.webp"), tile_size=(2.5, 2.5))

    # 3a. Iconic Curved Cream Tensile Arched Stage Canopy at North End (X: 63.2..80.4, Z: 65.8..76.2 — exact match to s10_stage_0.png!)
    stage_segs = 8
    sx_mid, sx_half = 71.8, 8.6
    sy_spring, s_arch_h = 2.8, 4.0
    for si in range(stage_segs):
        a0 = math.pi * (si / stage_segs)
        a1 = math.pi * ((si + 1) / stage_segs)
        x_l = sx_mid - math.cos(a0) * sx_half
        y_l = sy_spring + math.sin(a0) * s_arch_h
        x_r = sx_mid - math.cos(a1) * sx_half
        y_r = sy_spring + math.sin(a1) * s_arch_h
        am = (a0 + a1) * 0.5
        out_n = (-math.cos(am), math.sin(am), 0.0)
        b.add_quad(
            (x_l, y_l, 65.8),
            (x_r, y_r, 65.8),
            (x_r, y_r, 76.2),
            (x_l, y_l, 76.2),
            tex("canopy_tan.webp"),
            tile_size=(4.0, 4.0),
            double_side=True,
            outward_hint=out_n,
        )
    # Sleek white steel parabolic support legs anchoring the curved tensile stage canopy
    for sx in (63.4, 80.2):
        for sz in (66.2, 71.0, 75.8):
            b.add_cylinder(sx, 1.45, sz, 0.09, 0.11, 2.9, "", color="#dedbd4", segments=8)
            b.add_collider(f"stage_leg_{int(sx)}_{int(sz)}", sx - 0.2, sx + 0.2, sz - 0.2, sz + 0.2, 0.0, 3.0)

    # 3b. Raised Wooden Outdoor Stage Platform + Red-Carpeted Center Stairs + Real DNTU Event LED Screen!
    b.add_box(66.2, 0.0, 66.8, 77.4, 0.78, 71.6, "", color="#4a545a")
    b.add_box(66.1, 0.78, 66.7, 77.5, 0.90, 71.7, "", color="#a8845a")
    # 2 crisp red-carpeted center stairs facing South toward the green audience lawn (`s10_stage_0.png`!)
    b.add_box(69.6, 0.0, 71.7, 74.0, 0.34, 72.75, "", color="#7d2224")
    b.add_box(69.6, 0.34, 71.7, 74.0, 0.64, 72.25, "", color="#7d2224")
    # Real photographed DNTU Outdoor Event Stage LED Screen Backdrop (`stage_led_screen`!)
    b.add_box(68.4, 0.90, 67.1, 75.2, 4.85, 67.45, "", color="#4a545a")
    b.add_sign_panel("stage_led_screen", 71.8, 2.9, 67.50, 6.4, 3.65, facing="+z")
    b.add_collider("outdoor_stage_deck", 66.0, 77.6, 66.6, 72.4, 0.0, 1.5)

    # 3c. Two Neat Rows of Wooden Picnic Tables & Pastel Sun Umbrellas along the Green Lawn (exact match to s10_stage_180.png & User's Image 3!)
    pastel_tints = ["#f4efe2", "#e8d27c", "#ffffff", "#a3bcd4"]
    for idx, uz in enumerate((81.5, 87.5, 93.5, 99.5)):
        b.add_patio_umbrella_set(65.4, uz, umbrella_color=pastel_tints[idx % 4], wood=True)
        b.add_patio_umbrella_set(78.2, uz, umbrella_color=pastel_tints[(idx + 2) % 4], wood=True)

    # 3d. Low Park Iron Fence along East edge (X=82.8) with wide open pedestrian links directly across to Công Viên Sáng Tạo!
    for fz0, fz1 in [(65.0, 70.0), (76.0, 84.0), (92.0, 105.0)]:
        b.add_fence_segment(82.8, fz0, 82.8, fz1, height=1.35, collide=True)
    # Lush shade trees framing the transition from Stage Park into Công Viên Sáng Tạo
    for tx, tz, kind in [(81.8, 67.0, "green"), (81.8, 79.0, "flamboyant"), (81.8, 96.0, "green"), (62.8, 107.5, "green")]:
        b.add_tree(tx, tz, kind, height=8.4, angle=tz * 0.15)


def build_sports_complex_e_and_ktx(b: CampusSceneBuilder) -> None:
    """
    Rear-West Complex (Z: 6..62, X: 4..84):
      1. Sân Bóng Đá Cỏ Nhân Tạo (X: 46..84, Z: 8..58) — striped green artificial turf,
         white regulation lines, 2 goals, chain-link fence with walkable entrance, floodlights!
      2. 2 Sân Bóng Rổ / Bóng Chuyền (X: 6..42, Z: 41..60) — sage-green with terracotta keys & hoops!
      3. Ký Túc Xá Sinh Viên (KTX — 4 stories, X: 6..42, Z: 8..34) — cream + brick-red vertical
         balcony bays + terracotta hipped roof with 3 dark triangular gables!
    """
    # --- 1. SÂN BÓNG ĐÁ CỎ NHÂN TẠO (KHU E) (X: 46..84, Z: 8..58) ---
    b.add_ground_rect(46.0, 84.0, 8.0, 58.0, 0.024, tex("sidewalk_paver.webp"), tile_size=(4.0, 4.0))
    # Two-tone striped artificial turf pitch (X: 48..82 = 34m wide, Z: 10..56 = 46m long)
    b.add_ground_rect(48.0, 82.0, 10.0, 56.0, 0.034, tex("soccer_turf_striped.webp"), tile_size=(8.5, 8.5))
    # White soccer pitch markings (touchlines, goal lines, halfway line, penalty boxes, center ring)
    lw = 0.14
    for z_l in (10.2, 33.0, 55.8):
        b.add_ground_rect(48.2, 81.8, z_l - lw, z_l + lw, 0.048, "", color="#ffffff", unshaded=True)
    for x_l in (48.2, 81.8):
        b.add_ground_rect(x_l - lw, x_l + lw, 10.2, 55.8, 0.048, "", color="#ffffff", unshaded=True)
    # Penalty boxes (North & South)
    for z_box0, z_box1 in [(10.2, 17.5), (48.5, 55.8)]:
        b.add_ground_rect(57.5, 72.5, z_box0 - lw, z_box0 + lw, 0.048, "", color="#ffffff", unshaded=True)
        b.add_ground_rect(57.5, 72.5, z_box1 - lw, z_box1 + lw, 0.048, "", color="#ffffff", unshaded=True)
        b.add_ground_rect(57.5 - lw, 57.5 + lw, z_box0, z_box1, 0.048, "", color="#ffffff", unshaded=True)
        b.add_ground_rect(72.5 - lw, 72.5 + lw, z_box0, z_box1, 0.048, "", color="#ffffff", unshaded=True)
    # Center octagon/circle ring
    for k in range(16):
        a0 = k * (math.tau / 16.0)
        a1 = (k + 1) * (math.tau / 16.0)
        r_in, r_out = 4.6, 4.88
        b.add_quad(
            (65.0 + math.cos(a0) * r_out, 0.048, 33.0 + math.sin(a0) * r_out),
            (65.0 + math.cos(a1) * r_out, 0.048, 33.0 + math.sin(a1) * r_out),
            (65.0 + math.cos(a1) * r_in, 0.048, 33.0 + math.sin(a1) * r_in),
            (65.0 + math.cos(a0) * r_in, 0.048, 33.0 + math.sin(a0) * r_in),
            "",
            color="#ffffff",
            unshaded=True,
            outward_hint=(0, 1, 0),
        )
    # 2 White Tubular Steel Soccer Goals (North Z=10.2 & South Z=55.8)
    for gz, back_dir in [(10.2, -1.0), (55.8, 1.0)]:
        gx0, gx1 = 62.2, 67.8
        b.add_cylinder(gx0, 1.15, gz, 0.07, 0.07, 2.3, "", color="#ffffff", segments=8)
        b.add_cylinder(gx1, 1.15, gz, 0.07, 0.07, 2.3, "", color="#ffffff", segments=8)
        b.add_box(gx0 - 0.07, 2.25, gz - 0.07, gx1 + 0.07, 2.38, gz + 0.07, "", color="#ffffff")
        gz_back = gz + back_dir * 1.4
        b.add_box(gx0, 0.0, min(gz, gz_back), gx1, 2.3, max(gz, gz_back), "", color="#eef4f8", transparent=True, opacity=0.28, double_side=True)
        b.add_collider(f"soccer_goal_{int(gz)}", gx0 - 0.1, gx1 + 0.1, min(gz, gz_back), max(gz, gz_back), 0.0, 2.4)

    # Chain-link perimeter fence around Soccer Pitch (open 6m gate on South Z=58, X=62..68 so player can walk right onto the turf!)
    b.add_fence_segment(46.0, 8.0, 84.0, 8.0, height=4.4)
    b.add_fence_segment(46.0, 8.0, 46.0, 58.0, height=4.4)
    b.add_fence_segment(84.0, 8.0, 84.0, 58.0, height=4.4)
    b.add_fence_segment(46.0, 58.0, 62.0, 58.0, height=4.4)
    b.add_fence_segment(68.0, 58.0, 84.0, 58.0, height=4.4)
    # DNTU SPORTS banners mounted on South soccer fence
    b.add_sign_panel("sports_banner", 54.0, 1.85, 58.14, 6.2, 1.65, facing="+z")
    b.add_sign_panel("sports_banner", 76.0, 1.85, 58.14, 6.2, 1.65, facing="+z")
    # 4 Tall Soccer Floodlight Towers
    for fx, fz in [(46.5, 9.0), (83.5, 9.0), (46.5, 57.0), (83.5, 57.0)]:
        b.add_cylinder(fx, 5.5, fz, 0.11, 0.16, 11.0, "", color="#4a545a", segments=8)
        b.add_box(fx - 0.7, 10.6, fz - 0.3, fx + 0.7, 11.2, fz + 0.3, "", color="#ffffff", unshaded=True, mesh_id=b._next_id("lamp"))

    # --- 2. TWO SIDE-BY-SIDE BASKETBALL / VOLLEYBALL COURTS (X: 6..42, Z: 41..59) ---
    b.add_ground_rect(5.5, 42.5, 40.5, 59.5, 0.026, tex("court_sage_acrylic.webp"), tile_size=(5.0, 5.0))
    for cx0, cx1 in [(7.0, 22.5), (25.5, 41.0)]:
        b.add_ground_rect(cx0, cx1, 41.8, 42.0, 0.048, "", color="#ffffff", unshaded=True)
        b.add_ground_rect(cx0, cx1, 58.0, 58.2, 0.048, "", color="#ffffff", unshaded=True)
        b.add_ground_rect(cx0, cx0 + 0.2, 41.8, 58.2, 0.048, "", color="#ffffff", unshaded=True)
        b.add_ground_rect(cx1 - 0.2, cx1, 41.8, 58.2, 0.048, "", color="#ffffff", unshaded=True)
        b.add_ground_rect(cx0, cx1, 49.9, 50.1, 0.048, "", color="#ffffff", unshaded=True)
        midx = (cx0 + cx1) * 0.5
        b.add_ground_rect(midx - 2.3, midx + 2.3, 42.0, 46.2, 0.042, "", color="#b35c4b")
        b.add_ground_rect(midx - 2.3, midx + 2.3, 53.8, 58.0, 0.042, "", color="#b35c4b")
        for hz, face in [(41.4, "+z"), (58.6, "-z")]:
            b.add_cylinder(midx, 1.6, hz, 0.09, 0.11, 3.2, "", color="#1f4f94", segments=8)
            dz_arm = 0.7 if face == "+z" else -0.7
            rim_z = hz + dz_arm + (0.35 if face == "+z" else -0.35)
            b.add_box(midx - 0.08, 2.95, min(hz, hz + dz_arm), midx + 0.08, 3.12, max(hz, hz + dz_arm), "", color="#1f4f94")
            b.add_sign_panel("bball_board", midx, 3.35, hz + dz_arm + (0.06 if face == "+z" else -0.06), 1.65, 1.05, facing=face, unshaded=False)
            b.add_cylinder(midx, 3.04, rim_z, 0.25, 0.25, 0.05, "", color="#b35c4b", segments=10, open_ended=True, double_side=True)
            b.add_cylinder(midx, 2.82, rim_z, 0.23, 0.14, 0.38, "", color="#ffffff", segments=8, open_ended=True, double_side=True, transparent=True, opacity=0.65)
            b.add_collider(f"bball_pole_{int(midx)}_{int(hz)}", midx - 0.25, midx + 0.25, hz - 0.25, hz + 0.25, 0.0, 3.4)

    # --- 3. KÝ TÚC XÁ SINH VIÊN — KHỐI D (TRUE 3D ZERO-DISTORTION ARCHITECTURE, X: 6..42, Z: 10..34, height 14.4m) ---
    # Clean sunlit warm buttercream concrete main body (ZERO oblique warped photo sticker!)
    b.add_box(6.0, 0.0, 10.0, 42.0, 14.4, 34.0, tex("cream_stucco.webp"), tile_size=(4.5, 4.5))
    # Horizontal brick-red floor slab stringcourses along South elevation (floors 2, 3, 4 + roof fascia)
    for fy in (3.4, 6.9, 10.4, 13.85):
        b.add_box(5.92, fy, 33.95, 42.08, fy + 0.42, 34.18, tex("red_brick_arch.webp"), tile_size=(3.0, 1.0))

    # 3 TRUE 3D PROJECTING CURVED BRICK-RED BALCONY STACKS (centered at X = 12.0, 24.0, 36.0 — exact match to s37_ktx_front.png!)
    for rx in (12.0, 24.0, 36.0):
        # Central protruding curved semi-cylindrical brick-red tower core (floors 2..4, Y: 3.4..14.4, protruding to Z=35.45!)
        b.add_cylinder(rx, 8.9, 33.45, 2.05, 2.05, 11.0, tex("red_brick_arch.webp"), repeat=(3, 4), segments=12)
        # Crisp white horizontal concrete stripe bands wrapping each curved balcony floor!
        for wy in (3.55, 7.05, 10.55, 13.98):
            b.add_cylinder(rx, wy, 33.45, 2.11, 2.11, 0.24, "", color="#dedbd4", segments=12)
        # Ground-floor supporting brick-red structural piers below outer balcony stacks (leaving center Canteen lobby open!)
        if rx != 24.0:
            b.add_cylinder(rx, 1.7, 33.45, 2.05, 2.05, 3.4, tex("red_brick_arch.webp"), repeat=(3, 1.5), segments=12)
        # Flanking open left & right recessed balcony bays on floors 2, 3, 4 with dark doorways & crisp iron railings!
        for fy in (3.4, 6.9, 10.4):
            for bx0, bx1 in [(rx - 3.65, rx - 1.85), (rx + 1.85, rx + 3.65)]:
                # Balcony floor slab + brick-red fascia
                b.add_box(bx0, fy, 34.0, bx1, fy + 0.42, 35.12, tex("red_brick_arch.webp"), tile_size=(2.0, 1.0))
                b.add_box(bx0, fy + 0.28, 35.06, bx1, fy + 0.44, 35.16, "", color="#dedbd4")
                # Recessed dark balcony doorway shadow on cream wall
                b.add_quad(
                    (bx0 + 0.28, fy + 2.65, 34.05),
                    (bx1 - 0.28, fy + 2.65, 34.05),
                    (bx1 - 0.28, fy + 0.42, 34.05),
                    (bx0 + 0.28, fy + 0.42, 34.05),
                    "",
                    color="#4a545a",
                    outward_hint=(0, 0, 1),
                )
                # Crisp wrought-iron balcony railing cutout (`ktx_railing.webp`)!
                b.cutouts.append(
                    {
                        "id": b._next_id("ktx_rail"),
                        "texture": tex("ktx_railing.webp"),
                        "corners": [
                            pt3(bx0, fy + 1.48, 35.08),
                            pt3(bx1, fy + 1.48, 35.08),
                            pt3(bx1, fy + 0.42, 35.08),
                            pt3(bx0, fy + 0.42, 35.08),
                        ],
                        "alphaTest": 0.40,
                        "transparent": True,
                        "doubleSide": True,
                    }
                )

    # Straight, crisp twin square louvered wall vents (`ktx_louver_pair`) between balconies on floors 2, 3, 4!
    for vx in (7.15, 18.0, 30.0, 40.85):
        vw = 1.6 if vx in (7.15, 40.85) else 2.2
        for vy in (5.35, 8.85, 12.35):
            b.add_sign_panel("ktx_louver_pair", vx, vy, 34.05, vw, 1.05, facing="+z", unshaded=False)

    # Ground Canteen entrance canopy + clean unobstructed KTX Signboard!
    b.add_box(17.5, 3.3, 34.0, 30.5, 4.95, 36.8, tex("red_brick_arch.webp"), tile_size=(3.0, 1.2))
    b.add_sign_panel("ktx_sign", 24.0, 4.15, 36.86, 11.4, 1.55, facing="+z")
    b.add_sign_panel("glass_entrance", 24.0, 1.65, 34.12, 4.4, 3.2, facing="+z", unshaded=False)
    # Terracotta hipped roof + 3 100% symmetrical non-distorted triangular dormer gables!
    b.add_hipped_roof(6.0, 42.0, 10.0, 34.0, 14.4, 3.6, tex("terracotta_roof.webp"), overhang=0.85)
    for gx in (12.0, 24.0, 36.0):
        b.add_gable_dormer(gx, 14.45, 34.85, 6.8, 2.75, facing="+z")
    b.add_collider("ktx_building", 5.8, 42.2, 9.8, 35.6, 0.0, 15.0)


def build_campus_greenery_and_street_furniture(b: CampusSceneBuilder) -> None:
    """Adds lush Vietnamese university trees, royal palms, shrubs & lamp posts across boulevards."""
    for bz in range(64, 180, 14):
        if not (64 <= bz <= 112):  # keep Event Stage Park <-> Innovation Park open sightline!
            b.add_tree(81.4, bz, "green" if (bz // 14) % 2 == 0 else "flamboyant", height=8.2, angle=bz * 0.15)
        b.add_lamp_post(82.4, bz + 6.5)
        if not (128 <= bz <= 138 or 82 <= bz <= 94 or bz <= 72):
            b.add_tree(99.2, bz + 3.0, "palm" if bz > 112 else "green", height=9.2 if bz > 112 else 8.0, angle=bz * 0.25)
            if not (164 <= bz <= 174):  # keep Tennis Court entrance clear
                b.add_lamp_post(98.2, bz + 9.0)

    for tx, kind in [
        (16.0, "flamboyant"),
        (25.0, "green"),
        (66.5, "green"),
        (74.0, "flamboyant"),
        (106.0, "green"),
        (122.0, "flamboyant"),
    ]:
        b.add_tree(tx, 186.0, kind, height=8.0, angle=tx * 0.2)

    b.add_tree(21.0, 179.5, "flamboyant", height=8.4, angle=0.5)
    b.add_tree(75.0, 179.5, "green", height=8.2, angle=1.2)
    for sx in (18.0, 24.5, 58.0, 74.0):
        b.add_shrub(sx, 174.4, width=2.4, height=1.05, rot=0.05)

    for tx, tz, kind in [
        (85.5, 12.0, "green"),
        (85.5, 28.0, "green"),
        (85.5, 44.0, "flamboyant"),
        (44.2, 18.0, "green"),
        (44.2, 34.0, "green"),
        (44.2, 50.0, "flamboyant"),
        (14.0, 66.0, "green"),
        (32.0, 66.0, "flamboyant"),
        (52.0, 66.0, "green"),
        (88.0, 64.5, "palm"),
        (133.0, 58.5, "palm"),
    ]:
        b.add_tree(tx, tz, kind, height=8.6 if kind != "palm" else 9.8, angle=tx * 0.1 + tz * 0.05)


def build_manifest(
    atlas_uvs: Dict[str, UvRect],
    interior_floor_stubs: Optional[List[Dict[str, Any]]] = None,
    campus_entrance_portals: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    b = CampusSceneBuilder(atlas_uvs)
    build_sky_and_ground(b)
    build_front_gate_and_monument(b)
    build_khu_a_and_san_nhac_nuoc(b)
    build_east_corridor_zones(b)
    build_rear_twin_towers_f_and_g(b)
    build_mid_campus_b_c_and_h(b)
    build_sports_complex_e_and_ktx(b)
    build_campus_greenery_and_street_furniture(b)

    # 12 real DNTU campus zones covering the entire walkable campus footprint (`detectLocation` + `M` quick-jump!)
    # Primary shared geometry lives in the first room (`cong-chinh`); subsequent zones provide exact
    # location-badge bounds & scenic spawn viewpoints so `FloorBuilder` merges everything into minimal draw calls!
    rooms: List[Dict[str, Any]] = [
        {
            "id": "cong-chinh",
            "folderName": "mat-tien",
            "displayName": "Cổng Chính DNTU · Đường Nguyễn Khuyến",
            "bounds": {"minX": 0.0, "maxX": 84.0, "minZ": 173.0, "maxZ": 203.0, "floorY": 0.0, "ceilingY": 32.0},
            "status": "done",
            "mainPhoto": "360campus.dntu.edu.vn/mat-tien",
            "spawn": {"x": 48.0, "y": 0.0, "z": 198.2, "yaw": 0.0, "pitch": 0.05, "fov": 72},
            "atlas": tex("campus_atlas.webp"),
            "meshes": b.meshes,
            "cutouts": b.cutouts,
            "colliders": b.colliders,
        },
        {
            "id": "san-nhac-nuoc",
            "folderName": "khu-a",
            "displayName": "Khu A · Hiệu bộ & Sân Nhạc Nước",
            "bounds": {"minX": 14.0, "maxX": 82.0, "minZ": 117.0, "maxZ": 173.0, "floorY": 0.0, "ceilingY": 32.0},
            "status": "done",
            "mainPhoto": "360campus.dntu.edu.vn/khu-a",
            "spawn": {"x": 48.0, "y": 0.0, "z": 161.5, "yaw": 0.0, "pitch": 0.04, "fov": 68},
            "meshes": [],
            "cutouts": [],
            "colliders": [],
        },
        {
            "id": "khu-do-xe",
            "folderName": "tien-ich",
            "displayName": "Khu Đỗ Xe Ô Tô & Xe Máy",
            "bounds": {"minX": 0.0, "maxX": 14.0, "minZ": 117.0, "maxZ": 173.0, "floorY": 0.0, "ceilingY": 32.0},
            "status": "done",
            "mainPhoto": "360campus.dntu.edu.vn/khu-do-xe",
            "spawn": {"x": 12.2, "y": 0.0, "z": 170.0, "yaw": 0.14, "pitch": 0.02, "fov": 68},
            "meshes": [],
            "cutouts": [],
            "colliders": [],
        },
        {
            "id": "san-tennis",
            "folderName": "the-thao",
            "displayName": "Sân Tennis & Cổng 2",
            "bounds": {"minX": 84.0, "maxX": 135.5, "minZ": 154.0, "maxZ": 203.0, "floorY": 0.0, "ceilingY": 32.0},
            "status": "done",
            "mainPhoto": "360campus.dntu.edu.vn/san-tennis",
            "spawn": {"x": 96.8, "y": 0.0, "z": 168.5, "yaw": -1.52, "pitch": 0.02, "fov": 68},
            "meshes": [],
            "cutouts": [],
            "colliders": [],
        },
        {
            "id": "ho-boi-paradise",
            "folderName": "tien-ich",
            "displayName": "Hồ Bơi Paradise",
            "bounds": {"minX": 98.0, "maxX": 135.5, "minZ": 112.0, "maxZ": 154.0, "floorY": 0.0, "ceilingY": 32.0},
            "status": "done",
            "mainPhoto": "360campus.dntu.edu.vn/ho-boi",
            "spawn": {"x": 103.5, "y": 0.0, "z": 148.0, "yaw": -0.58, "pitch": 0.02, "fov": 68},
            "meshes": [],
            "cutouts": [],
            "colliders": [],
        },
        {
            "id": "dai-lo-trung-tam",
            "folderName": "truc-chinh",
            "displayName": "Đại Lộ Trục Chính DNTU",
            "bounds": {"minX": 82.0, "maxX": 98.0, "minZ": 70.0, "maxZ": 154.0, "floorY": 0.0, "ceilingY": 32.0},
            "status": "done",
            "mainPhoto": "360campus.dntu.edu.vn/dai-lo",
            "spawn": {"x": 90.2, "y": 0.0, "z": 145.0, "yaw": 0.0, "pitch": 0.04, "fov": 68},
            "meshes": [],
            "cutouts": [],
            "colliders": [],
        },
        {
            "id": "cong-vien-sang-tao",
            "folderName": "cong-vien",
            "displayName": "Công Viên Sáng Tạo",
            "bounds": {"minX": 98.0, "maxX": 135.5, "minZ": 70.0, "maxZ": 112.0, "floorY": 0.0, "ceilingY": 32.0},
            "status": "done",
            "mainPhoto": "360campus.dntu.edu.vn/cong-vien",
            "spawn": {"x": 103.0, "y": 0.0, "z": 88.0, "yaw": -1.45, "pitch": 0.03, "fov": 68},
            "meshes": [],
            "cutouts": [],
            "colliders": [],
        },
        {
            "id": "trung-tam-tich-hop-g",
            "folderName": "khu-g",
            "displayName": "Trung Tâm Tích Hợp (Khu G)",
            "bounds": {"minX": 109.0, "maxX": 135.5, "minZ": 2.0, "maxZ": 70.0, "floorY": 0.0, "ceilingY": 32.0},
            "status": "done",
            "mainPhoto": "360campus.dntu.edu.vn/khu-g",
            "spawn": {"x": 116.5, "y": 0.0, "z": 68.0, "yaw": -0.34, "pitch": 0.16, "fov": 68},
            "meshes": [],
            "cutouts": [],
            "colliders": [],
        },
        {
            "id": "nha-f-cong-nghe",
            "folderName": "khu-f",
            "displayName": "Khối Thực Hành Công Nghệ (Nhà F) & Hẻm Cọ",
            "bounds": {"minX": 85.0, "maxX": 109.0, "minZ": 2.0, "maxZ": 70.0, "floorY": 0.0, "ceilingY": 32.0},
            "status": "done",
            "mainPhoto": "360campus.dntu.edu.vn/khu-f",
            "spawn": {"x": 104.5, "y": 0.0, "z": 69.5, "yaw": 0.18, "pitch": 0.16, "fov": 70},
            "meshes": [],
            "cutouts": [],
            "colliders": [],
        },
        {
            "id": "khoi-b-thu-vien-c",
            "folderName": "khu-b-c",
            "displayName": "Khối B (Kinh tế) & Trung Tâm Thông Tin - Thư Viện (C)",
            "bounds": {"minX": 0.0, "maxX": 60.5, "minZ": 62.0, "maxZ": 117.0, "floorY": 0.0, "ceilingY": 32.0},
            "status": "done",
            "mainPhoto": "360campus.dntu.edu.vn/thu-vien-c",
            "spawn": {"x": 51.6, "y": 0.0, "z": 116.5, "yaw": 0.0, "pitch": 0.08, "fov": 68},
            "meshes": [],
            "cutouts": [],
            "colliders": [],
        },
        {
            "id": "cong-vien-san-khau",
            "folderName": "su-kien",
            "displayName": "Công Viên Sân Khấu & Tổ Chức Sự Kiện",
            "bounds": {"minX": 60.5, "maxX": 83.0, "minZ": 62.0, "maxZ": 117.0, "floorY": 0.0, "ceilingY": 32.0},
            "status": "done",
            "mainPhoto": "360campus.dntu.edu.vn/su-kien",
            "spawn": {"x": 71.8, "y": 0.0, "z": 95.0, "yaw": 0.0, "pitch": 0.06, "fov": 70},
            "meshes": [],
            "cutouts": [],
            "colliders": [],
        },
        {
            "id": "khu-the-thao-e",
            "folderName": "khu-e",
            "displayName": "Sân Bóng Đá & Bóng Rổ (Khu Liên Hợp Thể Thao E)",
            "bounds": {"minX": 43.0, "maxX": 85.0, "minZ": 2.0, "maxZ": 62.0, "floorY": 0.0, "ceilingY": 32.0},
            "status": "done",
            "mainPhoto": "360campus.dntu.edu.vn/khu-e",
            "spawn": {"x": 65.0, "y": 0.0, "z": 63.5, "yaw": 0.0, "pitch": 0.04, "fov": 68},
            "meshes": [],
            "cutouts": [],
            "colliders": [],
        },
        {
            "id": "ky-tuc-xa",
            "folderName": "ktx",
            "displayName": "Ký Túc Xá Sinh Viên (KTX) & Sân Bóng Rổ",
            "bounds": {"minX": 0.0, "maxX": 43.0, "minZ": 2.0, "maxZ": 62.0, "floorY": 0.0, "ceilingY": 32.0},
            "status": "done",
            "mainPhoto": "360campus.dntu.edu.vn/ktx",
            "spawn": {"x": 24.0, "y": 0.0, "z": 52.0, "yaw": 0.0, "pitch": 0.12, "fov": 68},
            "meshes": [],
            "cutouts": [],
            "colliders": [],
        },
    ]

    return {
        "version": 1,
        "buildingName": "Trường Đại học Công nghệ Đồng Nai (DNTU)",
        "subtitle": "Tham quan toàn cảnh khuôn viên 3D ngoài trời chuẩn bố cục thực tế (Cổng 1 → Khu A → B/C → F/G → Công viên & Khu Thể thao).",
        "menuButtonLabel": "Chọn khu vực",
        "skyColor": "#8ABFE0",
        "cameraFar": 480,
        "walkSpeed": 3.8,
        "sprintSpeed": 8.6,
        "fogColor": "#C8DCEB",
        "fogNear": 165,
        "fogFar": 395,
        "eyeHeight": 1.65,
        "playerRadius": 0.3,
        "defaultFloorId": "khuon-vien-dntu",
        "defaultRoomId": "cong-chinh",
        "floors": [
            {
                "id": "khuon-vien-dntu",
                "folderName": "khuon-vien-dntu",
                "displayName": "Toàn Cảnh Khuôn Viên DNTU",
                "groupLabel": "Khuôn Viên Ngoài Trời (13 khu)",
                "elevationY": 0.0,
                "ceilingHeight": 32.0,
                "slabThickness": 0.2,
                "skyColor": "#8ABFE0",
                "exterior": True,
                "spawn": {"x": 48.0, "y": 0.0, "z": 198.2, "yaw": 0.0, "pitch": 0.05, "fov": 72},
                "rooms": rooms,
                "stairs": [],
                "colliders": [],
                "portals": list(campus_entrance_portals or []),
                "animatedDoors": b.animated_doors,
            },
            *(interior_floor_stubs or []),
        ],
    }


def main() -> None:
    atlas_uvs = generate_all_dntu_textures(PUBLIC_DIR)
    interior_floor_stubs, campus_entrance_portals = build_all_dntu_interiors(PUBLIC_DIR)
    manifest = build_manifest(atlas_uvs, interior_floor_stubs, campus_entrance_portals)
    manifest_path = PUBLIC_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    webp_files = sorted(PUBLIC_DIR.glob("*.webp"))
    interior_files = sorted((PUBLIC_DIR / "interiors").rglob("*")) if (PUBLIC_DIR / "interiors").exists() else []
    interior_files = [p for p in interior_files if p.is_file()]
    outdoor_bytes = sum(p.stat().st_size for p in webp_files) + manifest_path.stat().st_size
    interior_bytes = sum(p.stat().st_size for p in interior_files)
    fl = manifest["floors"][0]
    r0 = fl["rooms"][0]
    print(f"Built DNTU 3D Campus + Interiors at {PUBLIC_DIR}")
    print(f"  Outdoor zones (rooms): {len(fl['rooms'])}, Entrance portals: {len(fl.get('portals', []))}")
    print(f"  Interior building stubs: {len(manifest['floors']) - 1} (total floors: {len(manifest['floors'])})")
    print(f"  Outdoor Meshes: {len(r0['meshes'])}, Cutouts: {len(r0['cutouts'])}, Colliders: {len(r0['colliders'])}, Doors: {len(fl['animatedDoors'])}")
    print(
        f"  Outdoor WebP+manifest: {outdoor_bytes / (1024 * 1024):.2f} MB (manifest={manifest_path.stat().st_size / 1024:.1f} KB) | "
        f"Interiors bundle: {interior_bytes / (1024 * 1024):.2f} MB ({len(interior_files)} files)"
    )


if __name__ == "__main__":
    main()
