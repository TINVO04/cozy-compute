#!/usr/bin/env python3
"""
Merge floor manifest fragments (`tools/photo-3d/manifests/floor-{1,2,3,4}.json`) into
`apps/web/public/tour/manifest.json` while validating against `apps/web/src/tour/tour-types.ts`,
checking texture existence/dimensions (<= 2048px), room size budgets (< 8 MB),
UV bounds, mirrors, and floor draw-call / triangle budgets (< 100 draw calls, < 100,000 tris).
"""

from __future__ import annotations

import argparse
import json
import math
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Set, Tuple

from PIL import Image

MAX_TEXTURE_DIM = 2048
MAX_ROOM_BYTES = 8 * 1024 * 1024
MAX_FLOOR_DRAW_CALLS = 100
MAX_FLOOR_TRIANGLES = 100_000
VALID_MIRROR_SHAPES = ("rect", "arch")
MIN_MIRROR_TEXTURE_SIZE = 64
HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")


def _is_finite_number(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val)


def _validate_mirrors(
    mirrors: Any,
    scope_label: str,
    seen_mirror_ids: Set[str],
    floor_materials: Set[str],
    errors: List[str],
) -> Tuple[int, int]:
    """Validate optional `mirrors[]` (`TourMirrorSpec[]`) on a room or floor.

    Returns `(mirror_count, estimated_triangles)`.
    """
    if mirrors is None:
        return (0, 0)
    if not isinstance(mirrors, list):
        errors.append(f"{scope_label}.mirrors: must be a list")
        return (0, 0)

    count = 0
    tris = 0
    for mi, mirror in enumerate(mirrors):
        label = f"{scope_label}.mirrors[{mi}]"
        if not isinstance(mirror, dict):
            errors.append(f"{label}: must be an object")
            continue

        for req in ("id", "position", "width", "height", "rotationY"):
            if req not in mirror:
                errors.append(f"{label}: missing required field '{req}'")

        mid = mirror.get("id")
        if mid is not None:
            if not isinstance(mid, str) or not mid.strip():
                errors.append(f"{label}.id: must be a non-empty string")
            else:
                if mid in seen_mirror_ids:
                    errors.append(f"{label}: duplicate mirror id '{mid}' on floor")
                seen_mirror_ids.add(mid)

        pos = mirror.get("position")
        if pos is not None:
            if not isinstance(pos, list) or len(pos) != 3 or not all(_is_finite_number(n) for n in pos):
                errors.append(f"{label}.position: must be [x, y, z] finite numbers")

        width = mirror.get("width")
        if width is not None and (not _is_finite_number(width) or float(width) <= 0):
            errors.append(f"{label}.width: must be a positive finite number, got {width!r}")

        height = mirror.get("height")
        if height is not None and (not _is_finite_number(height) or float(height) <= 0):
            errors.append(f"{label}.height: must be a positive finite number, got {height!r}")

        rot_y = mirror.get("rotationY")
        if rot_y is not None and not _is_finite_number(rot_y):
            errors.append(f"{label}.rotationY: must be a finite number, got {rot_y!r}")

        shape = mirror.get("shape")
        if shape is None:
            shape = "rect"
        if shape not in VALID_MIRROR_SHAPES:
            errors.append(f"{label}.shape: must be one of {VALID_MIRROR_SHAPES}, got {shape!r}")
        elif (
            shape == "arch"
            and _is_finite_number(width)
            and _is_finite_number(height)
            and float(width) > 0
            and float(height) > 0
            and float(height) < float(width) * 0.5 - 1e-6
        ):
            errors.append(
                f"{label}: arch mirror height ({height}) must be >= width / 2 ({float(width) * 0.5:.3f})"
            )

        tint = mirror.get("tint")
        if tint is not None:
            if not isinstance(tint, str) or not HEX_COLOR_RE.match(tint):
                errors.append(f"{label}.tint: must be a hex color string like '#d6dfe3', got {tint!r}")

        tex_size = mirror.get("textureSize")
        if tex_size is not None:
            if (
                not isinstance(tex_size, int)
                or isinstance(tex_size, bool)
                or not (MIN_MIRROR_TEXTURE_SIZE <= tex_size <= MAX_TEXTURE_DIM)
            ):
                errors.append(
                    f"{label}.textureSize: must be an integer in "
                    f"[{MIN_MIRROR_TEXTURE_SIZE}, {MAX_TEXTURE_DIM}], got {tex_size!r}"
                )

        max_dist = mirror.get("maxDistance")
        if max_dist is not None:
            if not _is_finite_number(max_dist) or float(max_dist) <= 0:
                errors.append(f"{label}.maxDistance: must be a positive finite number, got {max_dist!r}")

        floor_materials.add(f"mirror:{scope_label}:{mid or mi}")
        tris += 34 if shape == "arch" else 2
        count += 1

    return (count, tris)


def _estimate_mesh_triangles(mesh: Dict[str, Any]) -> int:
    kind = mesh.get("kind")
    if kind == "box":
        hidden = set(mesh.get("hiddenFaces") or [])
        face_uvs = mesh.get("faceUvs") or {}
        for fk, fv in face_uvs.items():
            if fv is None:
                hidden.add(fk)
        return max(0, (6 - len(hidden))) * 2
    if kind in ("quad", "plane"):
        return 2
    if kind == "ramp":
        return 12
    if kind == "cylinder":
        segs = min(24, max(3, int(mesh.get("radialSegments", 12))))
        return segs * (2 if mesh.get("openEnded") else 4)
    if kind == "wall":
        openings = len(mesh.get("openings") or [])
        base_quads = 1 + openings * 4
        mult = 2 if mesh.get("facing") == "both" or float(mesh.get("thickness") or 0) > 0 else 1
        return base_quads * 2 * mult
    return 2


def _validate_uv(uv: Any, label: str, errors: List[str]) -> None:
    if not isinstance(uv, list) or len(uv) != 4:
        errors.append(f"{label}: uv must be [u0, v0, u1, v1]")
        return
    u0, v0, u1, v1 = uv
    if not all(isinstance(v, (int, float)) for v in uv):
        errors.append(f"{label}: uv values must be numeric")
        return
    if not (-0.001 <= u0 < u1 <= 1.001 and -0.001 <= v0 < v1 <= 1.001):
        errors.append(f"{label}: invalid uv bounds {uv}")


def _validate_texture_url(
    url: str,
    public_dir: Path,
    label: str,
    checked: Dict[str, Tuple[int, int, int]],
    errors: List[str],
) -> None:
    if not isinstance(url, str) or not url.startswith("/tour/"):
        errors.append(f"{label}: texture URL must start with '/tour/', got {url!r}")
        return
    if url in checked:
        return
    fpath = public_dir / url.lstrip("/")
    if not fpath.is_file():
        errors.append(f"{label}: missing texture file {fpath}")
        return
    nbytes = fpath.stat().st_size
    with Image.open(fpath) as im:
        w, h = im.size
    if w > MAX_TEXTURE_DIM or h > MAX_TEXTURE_DIM:
        errors.append(f"{label}: texture exceeds {MAX_TEXTURE_DIM}px ({w}x{h}) -> {url}")
    checked[url] = (w, h, nbytes)


def validate_and_merge(
    repo_root: Path,
    fragment_paths: List[Path],
    out_manifest: Path,
    allow_partial: bool = False,
    dry_run: bool = False,
) -> Dict[str, Any]:
    public_dir = repo_root / "apps" / "web" / "public"
    blueprint_path = repo_root / "tools" / "photo-3d" / "blueprint_spec.json"

    building_name = "Văn phòng VietProDev / SIED — Nhà phố 3 tầng"
    default_floor_id = "tang1"
    default_room_id = "mat-tien-cong-ty"
    sky_color: str | None = None
    if blueprint_path.is_file():
        bp = json.loads(blueprint_path.read_text(encoding="utf-8"))
        building_name = bp.get("meta", {}).get("buildingName", building_name)
        default_floor_id = bp.get("defaultFloorId", default_floor_id)
        default_room_id = bp.get("defaultRoomId", default_room_id)
        if isinstance(bp.get("skyColor"), str) and bp["skyColor"]:
            sky_color = bp["skyColor"]

    floors: List[Dict[str, Any]] = []
    errors: List[str] = []
    warnings: List[str] = []
    checked_textures: Dict[str, Tuple[int, int, int]] = {}

    for frag in fragment_paths:
        if not frag.is_file():
            if allow_partial:
                warnings.append(f"Skipping missing fragment: {frag}")
                continue
            errors.append(f"Missing required floor manifest fragment: {frag}")
            continue
        data = json.loads(frag.read_text(encoding="utf-8"))
        if isinstance(data, dict) and "floors" in data and isinstance(data["floors"], list):
            floors.extend(data["floors"])
        elif isinstance(data, dict) and "id" in data:
            floors.append(data)
        else:
            errors.append(f"Invalid floor fragment shape in {frag}")

    if not floors:
        raise RuntimeError("No floor fragments loaded; cannot build manifest.json.")

    # Sort floors cleanly by elevationY ascending (tang1=0.0, tang2=3.4, tang3=6.8, san-thuong=10.2)
    floors.sort(key=lambda fl: float(fl.get("elevationY", 0.0)))

    stats: List[Dict[str, Any]] = []
    seen_floor_ids: Set[str] = set()

    for fi, fl in enumerate(floors):
        fid = fl.get("id", f"floor-{fi}")
        if fid in seen_floor_ids:
            errors.append(f"Duplicate floor id: {fid}")
        seen_floor_ids.add(fid)

        for req in ("id", "folderName", "displayName", "elevationY", "ceilingHeight", "spawn"):
            if req not in fl:
                errors.append(f"Floor {fid}: missing required field '{req}'")

        floor_materials: Set[str] = set()
        floor_tris = 0
        floor_mirrors = 0
        seen_mirror_ids: Set[str] = set()
        room_summaries: List[Dict[str, Any]] = []

        # Collect all colliders on this floor to verify room spawns never overlap colliders
        floor_colliders: List[Tuple[str, Dict[str, Any], float, float]] = []
        fl_elev = float(fl.get("elevationY", 0.0))
        fl_ceil = fl_elev + float(fl.get("ceilingHeight", 3.2))
        for c in fl.get("colliders") or []:
            floor_colliders.append((f"floor:{c.get('id', '?')}", c, fl_elev, fl_ceil))
        for rm in fl.get("rooms") or []:
            rb = rm.get("bounds") or {}
            r_fy = float(rb.get("floorY", fl_elev))
            r_cy = float(rb.get("ceilingY", fl_ceil))
            for c in rm.get("colliders") or []:
                floor_colliders.append((f"{rm.get('id', '?')}:{c.get('id', '?')}", c, r_fy, r_cy))
        for st in fl.get("stairs") or []:
            for c in st.get("colliders") or []:
                floor_colliders.append((f"{st.get('id', '?')}:{c.get('id', '?')}", c, fl_elev, fl_ceil))

        for ri, rm in enumerate(fl.get("rooms") or []):
            rid = rm.get("id", f"room-{ri}")
            for req in ("id", "folderName", "displayName", "bounds", "status", "spawn"):
                if req not in rm:
                    errors.append(f"{fid}/{rid}: missing required field '{req}'")

            # Verify spawn sits strictly inside room bounds and clear of colliders (R=0.25)
            b = rm.get("bounds")
            sp = rm.get("spawn")
            if isinstance(b, dict) and isinstance(sp, dict):
                sx, sy, sz = float(sp.get("x", 0)), float(sp.get("y", 0)), float(sp.get("z", 0))
                if not (
                    float(b["minX"]) <= sx <= float(b["maxX"])
                    and float(b["minZ"]) <= sz <= float(b["maxZ"])
                ):
                    errors.append(
                        f"{fid}/{rid}: spawn ({sx}, {sz}) is outside room bounds "
                        f"X=[{b['minX']}..{b['maxX']}], Z=[{b['minZ']}..{b['maxZ']}]"
                    )
                p_r = 0.25
                p_min_y, p_max_y = sy + 0.05, sy + 1.7
                for cname, col, def_miny, def_maxy in floor_colliders:
                    cmin_y = float(col.get("minY", def_miny))
                    cmax_y = float(col.get("maxY", def_maxy))
                    if p_max_y <= cmin_y or p_min_y >= cmax_y:
                        continue
                    if (
                        sx + p_r > float(col["minX"])
                        and sx - p_r < float(col["maxX"])
                        and sz + p_r > float(col["minZ"])
                        and sz - p_r < float(col["maxZ"])
                    ):
                        errors.append(
                            f"{fid}/{rid}: spawn ({sx}, {sy}, {sz}) overlaps collider {cname}"
                        )

            room_urls: Set[str] = set()
            atlas = rm.get("atlas")
            if atlas:
                _validate_texture_url(atlas, public_dir, f"{fid}/{rid}.atlas", checked_textures, errors)
                room_urls.add(atlas)

            for mi, mesh in enumerate(rm.get("meshes") or []):
                floor_tris += _estimate_mesh_triangles(mesh)
                tex = mesh.get("texture") or atlas
                if tex:
                    _validate_texture_url(
                        tex, public_dir, f"{fid}/{rid}.meshes[{mi}]", checked_textures, errors
                    )
                    room_urls.add(tex)
                    mat_key = (
                        f"{tex}|{mesh.get('doubleSide', False)}|{mesh.get('transparent', False)}|"
                        f"{mesh.get('depthWrite', not mesh.get('transparent', False))}|"
                        f"{mesh.get('renderOrder', 2 if mesh.get('transparent', False) else 0)}|"
                        f"{mesh.get('opacity', 1)}|{mesh.get('color', '#ffffff')}|"
                        f"{mesh.get('repeat')}|{mesh.get('tileSize')}"
                    )
                    floor_materials.add(mat_key)
                elif mesh.get("transparent", False) and mesh.get("color"):
                    # Clear tinted architectural glass without texture (explicitly supported by FloorBuilder)
                    mat_key = (
                        f"glass|{mesh.get('doubleSide', False)}|{mesh.get('depthWrite', False)}|"
                        f"{mesh.get('renderOrder', 2)}|{mesh.get('opacity', 1)}|{mesh.get('color')}"
                    )
                    floor_materials.add(mat_key)
                else:
                    warnings.append(f"{fid}/{rid}.meshes[{mi}] has neither texture nor room atlas")
                if "uv" in mesh and mesh["uv"] is not None:
                    _validate_uv(mesh["uv"], f"{fid}/{rid}.meshes[{mi}].uv", errors)
                for fk, fuv in (mesh.get("faceUvs") or {}).items():
                    if fuv is not None:
                        _validate_uv(fuv, f"{fid}/{rid}.meshes[{mi}].faceUvs.{fk}", errors)

            for ci, cut in enumerate(rm.get("cutouts") or []):
                floor_tris += 2
                tex = cut.get("texture")
                if not tex:
                    errors.append(f"{fid}/{rid}.cutouts[{ci}]: missing texture")
                else:
                    _validate_texture_url(
                        tex, public_dir, f"{fid}/{rid}.cutouts[{ci}]", checked_textures, errors
                    )
                    room_urls.add(tex)
                    floor_materials.add(f"cutout|{tex}|{cut.get('alphaTest', 0.4)}|{cut.get('opacity', 1)}")
                if "uv" in cut and cut["uv"] is not None:
                    _validate_uv(cut["uv"], f"{fid}/{rid}.cutouts[{ci}].uv", errors)

            rm_mirrors, rm_mirror_tris = _validate_mirrors(
                rm.get("mirrors"), f"{fid}/{rid}", seen_mirror_ids, floor_materials, errors
            )
            floor_mirrors += rm_mirrors
            floor_tris += rm_mirror_tris

            room_bytes = sum(checked_textures[u][2] for u in room_urls if u in checked_textures)
            if room_bytes > MAX_ROOM_BYTES:
                errors.append(
                    f"{fid}/{rid}: room asset size {room_bytes / (1024 * 1024):.2f} MB > 8 MB limit"
                )
            room_summaries.append(
                {
                    "roomId": rid,
                    "status": rm.get("status"),
                    "textures": len(room_urls),
                    "bytes": room_bytes,
                    "kb": round(room_bytes / 1024.0, 1),
                }
            )

        for si, st in enumerate(fl.get("stairs") or []):
            sid = st.get("id", f"stair-{si}")
            st_atlas = st.get("atlas")
            if st_atlas:
                _validate_texture_url(
                    st_atlas, public_dir, f"{fid}/{sid}.atlas", checked_textures, errors
                )
            for mi, mesh in enumerate(st.get("meshes") or []):
                floor_tris += _estimate_mesh_triangles(mesh)
                tex = mesh.get("texture") or st_atlas
                if tex:
                    _validate_texture_url(
                        tex, public_dir, f"{fid}/{sid}.meshes[{mi}]", checked_textures, errors
                    )
                    mat_key = f"{tex}|{mesh.get('doubleSide', False)}|{mesh.get('transparent', False)}|{mesh.get('opacity', 1)}|{mesh.get('color', '#ffffff')}|{mesh.get('repeat')}|{mesh.get('tileSize')}"
                    floor_materials.add(mat_key)
            for ci, cut in enumerate(st.get("cutouts") or []):
                floor_tris += 2
                tex = cut.get("texture")
                if tex:
                    _validate_texture_url(
                        tex, public_dir, f"{fid}/{sid}.cutouts[{ci}]", checked_textures, errors
                    )
                    floor_materials.add(f"cutout|{tex}|{cut.get('alphaTest', 0.4)}|{cut.get('opacity', 1)}")

        # Validate optional animatedDoors (each door leaf lives in its own pivoted Group)
        for di, door in enumerate(fl.get("animatedDoors") or []):
            did = door.get("id", f"door-{di}")
            for req in ("id", "pivot", "closedAngle", "openAngle", "triggerCenter", "triggerRadius", "meshes"):
                if req not in door:
                    errors.append(f"{fid}/animatedDoors[{di}] ({did}): missing required field '{req}'")
            for vec_field in ("pivot", "triggerCenter"):
                v = door.get(vec_field)
                if not isinstance(v, list) or len(v) != 3 or not all(isinstance(n, (int, float)) for n in v):
                    errors.append(f"{fid}/animatedDoors[{di}] ({did}).{vec_field} must be [x, y, z]")
            door_atlas = door.get("atlas")
            if door_atlas:
                _validate_texture_url(
                    door_atlas, public_dir, f"{fid}/animatedDoors[{di}].atlas", checked_textures, errors
                )
            for mi, mesh in enumerate(door.get("meshes") or []):
                floor_tris += _estimate_mesh_triangles(mesh)
                tex = mesh.get("texture") or door_atlas
                if tex:
                    _validate_texture_url(
                        tex, public_dir, f"{fid}/animatedDoors[{di}].meshes[{mi}]", checked_textures, errors
                    )
                    floor_materials.add(
                        f"door:{did}|{tex}|{mesh.get('doubleSide', False)}|{mesh.get('transparent', False)}|"
                        f"{mesh.get('depthWrite', not mesh.get('transparent', False))}|"
                        f"{mesh.get('renderOrder', 2 if mesh.get('transparent', False) else 0)}|"
                        f"{mesh.get('opacity', 1)}|{mesh.get('color', '#ffffff')}"
                    )
                elif mesh.get("transparent", False) and mesh.get("color"):
                    floor_materials.add(
                        f"door:{did}|glass|{mesh.get('doubleSide', False)}|{mesh.get('depthWrite', False)}|"
                        f"{mesh.get('renderOrder', 2)}|{mesh.get('opacity', 1)}|{mesh.get('color')}"
                    )
                if "uv" in mesh and mesh["uv"] is not None:
                    _validate_uv(mesh["uv"], f"{fid}/animatedDoors[{di}].meshes[{mi}].uv", errors)
                for fk, fuv in (mesh.get("faceUvs") or {}).items():
                    if fuv is not None:
                        _validate_uv(fuv, f"{fid}/animatedDoors[{di}].meshes[{mi}].faceUvs.{fk}", errors)
            for ci, cut in enumerate(door.get("cutouts") or []):
                floor_tris += 2
                tex = cut.get("texture")
                if tex:
                    _validate_texture_url(
                        tex, public_dir, f"{fid}/animatedDoors[{di}].cutouts[{ci}]", checked_textures, errors
                    )
                    floor_materials.add(
                        f"door:{did}|cutout|{tex}|{cut.get('alphaTest', 0.4)}|{cut.get('opacity', 1)}"
                    )

        fl_mirrors, fl_mirror_tris = _validate_mirrors(
            fl.get("mirrors"), fid, seen_mirror_ids, floor_materials, errors
        )
        floor_mirrors += fl_mirrors
        floor_tris += fl_mirror_tris

        est_draws = len(floor_materials)
        if est_draws >= MAX_FLOOR_DRAW_CALLS:
            errors.append(
                f"Floor {fid}: estimated draw calls ({est_draws}) >= {MAX_FLOOR_DRAW_CALLS}"
            )
        if floor_tris >= MAX_FLOOR_TRIANGLES:
            errors.append(
                f"Floor {fid}: estimated triangles ({floor_tris}) >= {MAX_FLOOR_TRIANGLES}"
            )

        stats.append(
            {
                "floorId": fid,
                "rooms": room_summaries,
                "mirrors": floor_mirrors,
                "estimatedDrawCalls": est_draws,
                "estimatedTriangles": floor_tris,
            }
        )

    if errors:
        msg = "\n".join(f"  [ERROR] {e}" for e in errors)
        raise RuntimeError(f"Manifest validation failed ({len(errors)} error(s)):\n{msg}")

    if not any(fl["id"] == default_floor_id for fl in floors):
        default_floor_id = floors[0]["id"]
        default_room_id = (floors[0].get("rooms") or [{}])[0].get("id")

    manifest: Dict[str, Any] = {
        "version": 1,
        "buildingName": building_name,
        "eyeHeight": 1.6,
        "playerRadius": 0.25,
        "defaultFloorId": default_floor_id,
        "defaultRoomId": default_room_id,
        "floors": floors,
    }
    if sky_color:
        manifest["skyColor"] = sky_color

    if not dry_run:
        out_manifest.parent.mkdir(parents=True, exist_ok=True)
        out_manifest.write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        # Keep merged manifest compliant with repo `pnpm format:check` (Prettier)
        pnpm_bin = shutil.which("pnpm") or shutil.which("pnpm.cmd")
        if pnpm_bin:
            subprocess.run(
                [pnpm_bin, "exec", "prettier", "--write", str(out_manifest)],
                cwd=str(repo_root),
                check=False,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )

    total_tex_bytes = sum(v[2] for v in checked_textures.values())
    return {
        "manifestPath": str(out_manifest),
        "dryRun": dry_run,
        "floors": len(floors),
        "uniqueTextures": len(checked_textures),
        "totalTextureMB": round(total_tex_bytes / (1024 * 1024), 3),
        "warnings": warnings,
        "stats": stats,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Merge and validate /tour/manifest.json")
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=Path(__file__).resolve().parents[2],
        help="Workspace root directory",
    )
    parser.add_argument(
        "--allow-partial",
        action="store_true",
        help="Allow merging when not all 4 floor fragments exist yet",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate all floor fragments without writing manifest.json",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=None,
        help="Output manifest path (defaults to apps/web/public/tour/manifest.json)",
    )
    args = parser.parse_args()

    repo_root = args.repo_root.resolve()
    manifests_dir = repo_root / "tools" / "photo-3d" / "manifests"
    fragments = [
        manifests_dir / "floor-1.json",
        manifests_dir / "floor-2.json",
        manifests_dir / "floor-3.json",
        manifests_dir / "floor-4.json",
    ]
    out_path = args.out or (repo_root / "apps" / "web" / "public" / "tour" / "manifest.json")

    try:
        summary = validate_and_merge(
            repo_root,
            fragments,
            out_path,
            allow_partial=args.allow_partial,
            dry_run=args.dry_run,
        )
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
