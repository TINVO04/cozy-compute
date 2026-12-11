#!/usr/bin/env python3
"""
Reusable 3D Architectural & Furniture Builder Kit for DNTU Building Interiors.

Generates ultra-lightweight, zero-Z-fighting, shared-material-bucketed Three.js
floor chunks (`TourFloorChunkPayload`) and manifest stubs (`TourFloorSpec`) matching
`apps/web/src/tour/tour-types.ts` and `FloorBuilder.ts`.

Coordinate system (right-handed Y-up, 1 unit = 1 meter):
  - X: West (-X) -> East (+X)
  - Y: Up (+Y)
  - Z: North (-Z) -> South (+Z)
  - Camera yaw: 0 looks toward -Z, pi looks toward +Z, -pi/2 looks toward +X, +pi/2 looks toward -X.
"""

from __future__ import annotations

import json
import math
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple, Union

UvRect = List[float]
Num = Union[int, float]
Vec3Tuple = Tuple[float, float, float]


def SHARED_TEX(name: str) -> str:
    """Returns URL path to a shared interior seamless texture."""
    return f"/tour-dntu/interiors/shared/{name}"


def ATLAS_TEX(name: str) -> str:
    """Returns URL path to a building-specific interior WebP atlas."""
    return f"/tour-dntu/interiors/{name}"


# Shared seamless interior textures (total <= 220 KB across all 6 buildings)
TEX_FLOOR_GRANITE = SHARED_TEX("floor_granite_cream.webp")
TEX_FLOOR_WOOD = SHARED_TEX("floor_wood_oak.webp")
TEX_WALL_PLASTER = SHARED_TEX("wall_plaster_bright.webp")
TEX_CEILING_ACOUSTIC = SHARED_TEX("ceiling_acoustic.webp")
TEX_WOOD_FURNITURE = SHARED_TEX("wood_furniture.webp")
TEX_METAL_DARK = SHARED_TEX("metal_dark_frame.webp")
TEX_FOLIAGE_CLUSTERS = "/tour-dntu/foliage_clusters.webp"
UV_INDOOR_LEAF: UvRect = [0.02, 0.02, 0.48, 0.48]

# Curated shared color palette — keeping distinct bucket tints minimal preserves
# ultra-low draw calls (~16-32 per building vs 55 max budget).
COL_WHITE = "#ffffff"
COL_LINEN = "#f6f4ee"        # Mattresses, pillows, banquet tablecloths, bright panels
COL_WARM_TRIM = "#e6dfd2"    # Warm ivory soffits, cabinets, light trim
COL_WOOD_DARK = "#8f6d50"    # Walnut contrast wood on counters/headboards/podiums
COL_METAL_SILVER = "#c4cbd2" # Brushed aluminum frames, 3D printer gantries, handrails
COL_CRIMSON = "#9e252e"      # Auditorium crimson seats, DNTU architectural accents
COL_NAVY = "#1d3d6f"         # Chair upholstery, hotel runner, institutional navy trim
COL_TEAL = "#256660"         # Fitness / lab / hospitality accent
COL_FOLIAGE = "#3e7346"      # Potted indoor plants
COL_TERRACOTTA = "#9c563a"   # Ceramic planters & warm pottery accents
COL_GLASS_TINT = "#bfe2f6"   # Translucent interior architectural glass
COL_SCREEN_GLOW = "#9ed8ff"  # Soft emissive console/lamp accents


def n3(v: float) -> Num:
    """Rounds to 3 decimal places and uses int when exact to keep chunk JSON compact."""
    r = round(float(v), 3)
    ri = int(round(r))
    if abs(r - ri) < 1e-4:
        return ri
    return r


def pt3(x: float, y: float, z: float) -> List[Num]:
    return [n3(x), n3(y), n3(z)]


def make_spawn(
    x: float,
    y: float,
    z: float,
    yaw: float,
    pitch: float = 0.0,
    fov: Optional[float] = None,
) -> Dict[str, Any]:
    spec: Dict[str, Any] = {
        "x": n3(x),
        "y": n3(y),
        "z": n3(z),
        "yaw": n3(yaw),
        "pitch": n3(pitch),
    }
    if fov is not None:
        spec["fov"] = n3(fov)
    return spec


def make_campus_entrance_portal(
    portal_id: str,
    label: str,
    min_x: float,
    max_x: float,
    min_z: float,
    max_z: float,
    target_floor_id: str,
    target_spawn: Dict[str, Any],
    *,
    target_room_id: Optional[str] = None,
    prompt_text: Optional[str] = None,
    prefetch_radius: float = 10.0,
    min_y: float = 0.0,
    max_y: float = 3.2,
) -> Dict[str, Any]:
    """Builds a standard outdoor campus interactive entrance portal (`interactionMode: 'interact'`)."""
    portal: Dict[str, Any] = {
        "id": portal_id,
        "label": label,
        "interactionMode": "interact",
        "promptText": prompt_text or f"Bước vào {label}",
        "prefetchRadius": n3(prefetch_radius),
        "triggerBounds": {
            "id": f"tb_{portal_id}",
            "minX": n3(min(min_x, max_x)),
            "maxX": n3(max(min_x, max_x)),
            "minY": n3(min_y),
            "maxY": n3(max_y),
            "minZ": n3(min(min_z, max_z)),
            "maxZ": n3(max(min_z, max_z)),
        },
        "targetFloorId": target_floor_id,
        "targetSpawn": target_spawn,
    }
    if target_room_id:
        portal["targetRoomId"] = target_room_id
    return portal


def _norm_wall_side(side: str) -> str:
    s = side.strip().lower()
    mapping = {
        "north": "north",
        "-z": "north",
        "nz": "north",
        "south": "south",
        "+z": "south",
        "pz": "south",
        "west": "west",
        "-x": "west",
        "nx": "west",
        "east": "east",
        "+x": "east",
        "px": "east",
    }
    if s not in mapping:
        raise ValueError(f"Unknown wall side: {side!r}")
    return mapping[s]


class InteriorChunkBuilder:
    """
    Accumulates rooms, static 3D architectural/furniture meshes, colliders, stairs,
    mirrors, and portals for ONE DNTU building interior chunk.

    Every shared texture automatically uses consistent tile mode so `FloorBuilder.ts`
    merges dozens of desks/chairs/bookshelves into ~16-32 total draw calls!
    """

    def __init__(
        self,
        floor_id: str,
        folder_name: str,
        display_name: str,
        atlas_filename: str,
        atlas_uvs: Dict[str, UvRect],
        *,
        group_label: str = "Nội Thất Từng Tòa Nhà",
        walk_speed: float = 1.85,
        sprint_speed: float = 3.4,
        camera_far: float = 60.0,
        elevation_y: float = 0.0,
        ceiling_height: float = 4.2,
        sky_color: str = "#dce4ee",
    ) -> None:
        self.floor_id = floor_id
        self.folder_name = folder_name
        self.display_name = display_name
        self.atlas_filename = atlas_filename
        self.atlas_url = ATLAS_TEX(atlas_filename)
        self.uvs = atlas_uvs
        self.group_label = group_label
        self.walk_speed = walk_speed
        self.sprint_speed = sprint_speed
        self.camera_far = camera_far
        self.elevation_y = elevation_y
        self.ceiling_height = ceiling_height
        self.sky_color = sky_color

        self.rooms: List[Dict[str, Any]] = []
        self._rooms_by_id: Dict[str, Dict[str, Any]] = {}
        self._active_room: Optional[Dict[str, Any]] = None
        self._staging_meshes: List[Dict[str, Any]] = []
        self._staging_cutouts: List[Dict[str, Any]] = []

        self.stairs: List[Dict[str, Any]] = []
        self.colliders: List[Dict[str, Any]] = []
        self.portals: List[Dict[str, Any]] = []
        self.animated_doors: List[Dict[str, Any]] = []
        self.mirrors: List[Dict[str, Any]] = []
        self.floor_spawn: Optional[Dict[str, Any]] = None

        self._seq = 0

    def _next_id(self, prefix: str) -> str:
        self._seq += 1
        return f"{prefix}{self._seq}"

    def _target_meshes(self) -> List[Dict[str, Any]]:
        if self._active_room is not None:
            return self._active_room["meshes"]
        return self._staging_meshes

    def _target_cutouts(self) -> List[Dict[str, Any]]:
        if self._active_room is not None:
            return self._active_room["cutouts"]
        return self._staging_cutouts

    def _default_tile_size(
        self,
        texture: Optional[str],
        tile_size: Optional[Tuple[float, float]],
        repeat: Optional[Tuple[float, float]] = None,
    ) -> Optional[Tuple[float, float]]:
        """Ensures shared textures always tile consistently in ONE single GPU bucket."""
        if tile_size is not None or repeat is not None:
            return tile_size
        if texture and texture.startswith("/tour-dntu/interiors/shared/"):
            return (1.6, 1.6)
        return None

    # ------------------------------------------------------------------
    # Room, Collider, Portal, Stair & Mirror Management
    # ------------------------------------------------------------------

    def add_room_zone(
        self,
        room_id: str,
        display_name: str,
        bounds: Tuple[float, float, float, float, float, float],
        spawn: Dict[str, Any],
        *,
        folder_name: Optional[str] = None,
        main_photo: str = "",
        status: str = "done",
        activate: bool = True,
    ) -> Dict[str, Any]:
        """
        Registers a walkable room zone `(minX, maxX, minZ, maxZ, floorY, ceilingY)`.
        When `activate=True` (default), subsequent geometry calls go into this room so
        `FloorBuilder` applies exact per-room `floorY..ceilingY` baked AO shading.
        """
        min_x, max_x, min_z, max_z, floor_y, ceiling_y = bounds
        room: Dict[str, Any] = {
            "id": room_id,
            "folderName": folder_name or room_id,
            "displayName": display_name,
            "bounds": {
                "minX": n3(min(min_x, max_x)),
                "maxX": n3(max(min_x, max_x)),
                "minZ": n3(min(min_z, max_z)),
                "maxZ": n3(max(min_z, max_z)),
                "floorY": n3(floor_y),
                "ceilingY": n3(ceiling_y),
            },
            "status": status,
            "mainPhoto": main_photo or f"360campus.dntu.edu.vn/{self.folder_name}/{room_id}",
            "spawn": {k: n3(v) if isinstance(v, (int, float)) else v for k, v in spawn.items()},
            "atlas": self.atlas_url,
            "meshes": [],
            "cutouts": [],
            "colliders": [],
        }
        # Track ceilingHeight so `FloorBuilder` never misclassifies tall rooms as exterior
        room_h = ceiling_y - floor_y
        if room_h > self.ceiling_height:
            self.ceiling_height = room_h

        if self._staging_meshes:
            room["meshes"].extend(self._staging_meshes)
            self._staging_meshes.clear()
        if self._staging_cutouts:
            room["cutouts"].extend(self._staging_cutouts)
            self._staging_cutouts.clear()

        self.rooms.append(room)
        self._rooms_by_id[room_id] = room
        if self.floor_spawn is None:
            self.floor_spawn = dict(room["spawn"])
        if activate:
            self._active_room = room
        return room

    def set_active_room(self, room_id: str) -> None:
        if room_id not in self._rooms_by_id:
            raise KeyError(f"Unknown room_id {room_id!r} in floor {self.floor_id!r}")
        self._active_room = self._rooms_by_id[room_id]

    def add_collider(
        self,
        cid: str,
        min_x: float,
        max_x: float,
        min_z: float,
        max_z: float,
        min_y: Optional[float] = None,
        max_y: Optional[float] = None,
    ) -> None:
        if self._active_room is not None:
            b = self._active_room["bounds"]
            y0 = float(b["floorY"]) if min_y is None else min_y
            y1 = float(b["ceilingY"]) if max_y is None else max_y
            target = self._active_room["colliders"]
        else:
            y0 = self.elevation_y if min_y is None else min_y
            y1 = self.elevation_y + self.ceiling_height if max_y is None else max_y
            target = self.colliders

        target.append(
            {
                "id": cid,
                "minX": n3(min(min_x, max_x)),
                "maxX": n3(max(min_x, max_x)),
                "minY": n3(min(y0, y1)),
                "maxY": n3(max(y0, y1)),
                "minZ": n3(min(min_z, max_z)),
                "maxZ": n3(max(min_z, max_z)),
            }
        )

    def add_portal(
        self,
        portal_id: str,
        label: str,
        trigger_bounds: Dict[str, Any],
        target_floor_id: str,
        target_spawn: Dict[str, Any],
        *,
        target_room_id: Optional[str] = None,
        interaction_mode: str = "interact",
        prompt_text: Optional[str] = None,
        prefetch_radius: Optional[float] = None,
    ) -> None:
        spec: Dict[str, Any] = {
            "id": portal_id,
            "label": label,
            "interactionMode": interaction_mode,
            "promptText": prompt_text or label,
            "triggerBounds": trigger_bounds,
            "targetFloorId": target_floor_id,
            "targetSpawn": {k: n3(v) if isinstance(v, (int, float)) else v for k, v in target_spawn.items()},
        }
        if target_room_id:
            spec["targetRoomId"] = target_room_id
        if prefetch_radius is not None:
            spec["prefetchRadius"] = n3(prefetch_radius)
        self.portals.append(spec)

    def add_stair(self, stair_spec: Dict[str, Any]) -> None:
        self.stairs.append(stair_spec)

    def add_mirror(
        self,
        mirror_id: str,
        position: Vec3Tuple,
        width: float,
        height: float,
        rotation_y: float,
        *,
        shape: str = "rect",
        tint: str = "#d6dfe3",
        texture_size: int = 512,
        max_distance: float = 12.0,
        frame: bool = True,
    ) -> None:
        """
        Mounts a real-time planar `Reflector` mirror (automatically degrades to static
        glossy glass on mobile when `FloorBuilder` receives `disableMirrors: true`).
        `rotation_y`: 0=+Z, pi=-Z, +pi/2=+X, -pi/2=-X.
        """
        spec: Dict[str, Any] = {
            "id": mirror_id,
            "position": pt3(*position),
            "width": n3(width),
            "height": n3(height),
            "rotationY": n3(rotation_y),
            "shape": shape,
            "tint": tint,
            "textureSize": int(texture_size),
            "maxDistance": n3(max_distance),
        }
        if self._active_room is not None:
            self._active_room.setdefault("mirrors", []).append(spec)
        else:
            self.mirrors.append(spec)

        if frame:
            mx, my, mz = position
            fw = 0.055
            fd = 0.03
            hw = width * 0.5
            hh = height * 0.5
            cos_r = math.cos(rotation_y)
            sin_r = math.sin(rotation_y)
            # Determine dominant axis for crisp perimeter molding
            if abs(cos_r) >= abs(sin_r):
                # Faces +Z or -Z; width runs along X
                sign = 1.0 if cos_r >= 0 else -1.0
                z_b = mz - sign * fd
                z_f = mz + sign * 0.008
                self.add_box(mx - hw - fw, my + hh, z_b, mx + hw + fw, my + hh + fw, z_f, TEX_METAL_DARK)
                self.add_box(mx - hw - fw, my - hh - fw, z_b, mx + hw + fw, my - hh, z_f, TEX_METAL_DARK)
                self.add_box(mx - hw - fw, my - hh, z_b, mx - hw, my + hh, z_f, TEX_METAL_DARK)
                self.add_box(mx + hw, my - hh, z_b, mx + hw + fw, my + hh, z_f, TEX_METAL_DARK)
            else:
                # Faces +X or -X; width runs along Z
                sign = 1.0 if sin_r >= 0 else -1.0
                x_b = mx - sign * fd
                x_f = mx + sign * 0.008
                self.add_box(x_b, my + hh, mz - hw - fw, x_f, my + hh + fw, mz + hw + fw, TEX_METAL_DARK)
                self.add_box(x_b, my - hh - fw, mz - hw - fw, x_f, my - hh, mz + hw + fw, TEX_METAL_DARK)
                self.add_box(x_b, my - hh, mz - hw - fw, x_f, my + hh, mz - hw, TEX_METAL_DARK)
                self.add_box(x_b, my - hh, mz + hw, x_f, my + hh, mz + hw + fw, TEX_METAL_DARK)

    # ------------------------------------------------------------------
    # Low-Level Geometry Primitives
    # ------------------------------------------------------------------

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
        color: str = COL_WHITE,
        tile_size: Optional[Tuple[float, float]] = None,
        uv: Optional[UvRect] = None,
        hidden_faces: Optional[List[str]] = None,
        transparent: bool = False,
        opacity: float = 1.0,
        double_side: bool = False,
        unshaded: bool = False,
        fog: bool = True,
        rotation_y: Optional[float] = None,
        mesh_id: Optional[str] = None,
    ) -> None:
        x0, x1 = (min_x, max_x) if min_x <= max_x else (max_x, min_x)
        y0, y1 = (min_y, max_y) if min_y <= max_y else (max_y, min_y)
        z0, z1 = (min_z, max_z) if min_z <= max_z else (max_z, min_z)
        if (x1 - x0) < 1e-4 or (y1 - y0) < 1e-4 or (z1 - z0) < 1e-4:
            return

        eff_tile = self._default_tile_size(texture, tile_size)
        spec: Dict[str, Any] = {
            "kind": "box",
            "bounds": [n3(x0), n3(y0), n3(z0), n3(x1), n3(y1), n3(z1)],
        }
        if mesh_id:
            spec["id"] = mesh_id
        if texture == "":
            spec["texture"] = ""
        elif texture is not None:
            spec["texture"] = texture
        if color.lower() != "#ffffff":
            spec["color"] = color
        if eff_tile is not None:
            spec["tileSize"] = [n3(eff_tile[0]), n3(eff_tile[1])]
        if uv is not None:
            spec["uv"] = uv
        if hidden_faces:
            spec["hiddenFaces"] = hidden_faces
        if transparent:
            spec["transparent"] = True
            spec["opacity"] = n3(opacity)
        if double_side:
            spec["doubleSide"] = True
        if unshaded:
            spec["unshaded"] = True
        if not fog:
            spec["fog"] = False
        if rotation_y is not None and abs(rotation_y) > 1e-4:
            spec["rotationY"] = n3(rotation_y)
        self._target_meshes().append(spec)

    def add_quad(
        self,
        tl: Vec3Tuple,
        tr: Vec3Tuple,
        br: Vec3Tuple,
        bl: Vec3Tuple,
        texture: Optional[str] = None,
        *,
        color: str = COL_WHITE,
        tile_size: Optional[Tuple[float, float]] = None,
        uv: Optional[UvRect] = None,
        double_side: bool = False,
        transparent: bool = False,
        opacity: float = 1.0,
        unshaded: bool = False,
        fog: bool = True,
        outward_hint: Optional[Vec3Tuple] = None,
        mesh_id: Optional[str] = None,
    ) -> None:
        p_tl, p_tr, p_br, p_bl = tl, tr, br, bl
        if outward_hint is not None:
            # Matches FloorBuilder pushQuad normal = (BR - BL) x (TR - BL)
            e1 = (p_br[0] - p_bl[0], p_br[1] - p_bl[1], p_br[2] - p_bl[2])
            e2 = (p_tr[0] - p_bl[0], p_tr[1] - p_bl[1], p_tr[2] - p_bl[2])
            nx = e1[1] * e2[2] - e1[2] * e2[1]
            ny = e1[2] * e2[0] - e1[0] * e2[2]
            nz = e1[0] * e2[1] - e1[1] * e2[0]
            dot = nx * outward_hint[0] + ny * outward_hint[1] + nz * outward_hint[2]
            if dot < 0:
                p_tl, p_tr, p_br, p_bl = p_tr, p_tl, p_bl, p_br

        eff_tile = self._default_tile_size(texture, tile_size)
        spec: Dict[str, Any] = {
            "kind": "quad",
            "corners": [pt3(*p_tl), pt3(*p_tr), pt3(*p_br), pt3(*p_bl)],
        }
        if mesh_id:
            spec["id"] = mesh_id
        if texture == "":
            spec["texture"] = ""
        elif texture is not None:
            spec["texture"] = texture
        if color.lower() != "#ffffff":
            spec["color"] = color
        if eff_tile is not None:
            spec["tileSize"] = [n3(eff_tile[0]), n3(eff_tile[1])]
        if uv is not None:
            spec["uv"] = uv
        if double_side:
            spec["doubleSide"] = True
        if transparent:
            spec["transparent"] = True
            spec["opacity"] = n3(opacity)
        if unshaded:
            spec["unshaded"] = True
        if not fog:
            spec["fog"] = False
        self._target_meshes().append(spec)

    def add_cutout_card(
        self,
        cx: float,
        cy: float,
        cz: float,
        right: Vec3Tuple,
        up: Vec3Tuple,
        w: float,
        h: float,
        texture: str = TEX_FOLIAGE_CLUSTERS,
        uv: Optional[UvRect] = None,
        *,
        alpha_test: float = 0.42,
        prefix: str = "fol",
    ) -> None:
        """Emits a 3D oriented alpha-tested foliage cutout card centered at (cx, cy, cz)."""
        hw, hh = w * 0.5, h * 0.5
        rx, ry, rz = right
        ux, uy, uz = up
        tl = pt3(cx - hw * rx + hh * ux, cy - hw * ry + hh * uy, cz - hw * rz + hh * uz)
        tr = pt3(cx + hw * rx + hh * ux, cy + hw * ry + hh * uy, cz + hw * rz + hh * uz)
        br = pt3(cx + hw * rx - hh * ux, cy + hw * ry - hh * uy, cz + hw * rz - hh * uz)
        bl = pt3(cx - hw * rx - hh * ux, cy - hw * ry - hh * uy, cz - hw * rz - hh * uz)
        spec: Dict[str, Any] = {
            "id": self._next_id(prefix),
            "texture": texture,
            "corners": [tl, tr, br, bl],
            "alphaTest": n3(alpha_test),
            "transparent": True,
            "doubleSide": True,
        }
        if uv is not None:
            spec["uv"] = uv
        self._target_cutouts().append(spec)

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
        color: str = COL_WHITE,
        segments: int = 8,
        tile_size: Optional[Tuple[float, float]] = None,
        repeat: Optional[Tuple[float, float]] = None,
        uv: Optional[UvRect] = None,
        double_side: bool = False,
        open_ended: bool = False,
        transparent: bool = False,
        opacity: float = 1.0,
        unshaded: bool = False,
        fog: bool = True,
        rotation: Optional[Vec3Tuple] = None,
        mesh_id: Optional[str] = None,
    ) -> None:
        eff_tile = self._default_tile_size(texture, tile_size, repeat)
        spec: Dict[str, Any] = {
            "kind": "cylinder",
            "position": pt3(cx, cy, cz),
            "radiusTop": n3(r_top),
            "radiusBottom": n3(r_bot),
            "height": n3(height),
            "radialSegments": int(segments),
        }
        if mesh_id:
            spec["id"] = mesh_id
        if texture == "":
            spec["texture"] = ""
        elif texture is not None:
            spec["texture"] = texture
        if color.lower() != "#ffffff":
            spec["color"] = color
        if eff_tile is not None:
            spec["tileSize"] = [n3(eff_tile[0]), n3(eff_tile[1])]
        if repeat is not None:
            spec["repeat"] = [n3(repeat[0]), n3(repeat[1])]
        if uv is not None:
            spec["uv"] = uv
        if double_side:
            spec["doubleSide"] = True
        if open_ended:
            spec["openEnded"] = True
        if transparent:
            spec["transparent"] = True
            spec["opacity"] = n3(opacity)
        if unshaded:
            spec["unshaded"] = True
        if not fog:
            spec["fog"] = False
        if rotation is not None:
            spec["rotation"] = pt3(*rotation)
        self._target_meshes().append(spec)

    def add_ramp(
        self,
        min_x: float,
        max_x: float,
        min_z: float,
        max_z: float,
        y_start: float,
        y_end: float,
        axis: str,
        direction: int,
        texture: Optional[str] = None,
        *,
        thickness: float = 0.14,
        color: str = COL_WHITE,
        tile_size: Optional[Tuple[float, float]] = None,
        mesh_id: Optional[str] = None,
    ) -> None:
        eff_tile = self._default_tile_size(texture, tile_size)
        spec: Dict[str, Any] = {
            "kind": "ramp",
            "minX": n3(min(min_x, max_x)),
            "maxX": n3(max(min_x, max_x)),
            "minZ": n3(min(min_z, max_z)),
            "maxZ": n3(max(min_z, max_z)),
            "yStart": n3(y_start),
            "yEnd": n3(y_end),
            "axis": axis,
            "direction": 1 if direction >= 0 else -1,
            "thickness": n3(thickness),
        }
        if mesh_id:
            spec["id"] = mesh_id
        if texture == "":
            spec["texture"] = ""
        elif texture is not None:
            spec["texture"] = texture
        if color.lower() != "#ffffff":
            spec["color"] = color
        if eff_tile is not None:
            spec["tileSize"] = [n3(eff_tile[0]), n3(eff_tile[1])]
        self._target_meshes().append(spec)

    def add_atlas_panel(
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
        double_side: bool = False,
        backing_depth: float = 0.0,
        backing_tex: str = TEX_METAL_DARK,
        backing_color: str = COL_WHITE,
        frame_border: float = 0.0,
        mesh_id: Optional[str] = None,
    ) -> None:
        """
        Places a crisp upright atlas-mapped panel facing `+z`, `-z`, `+x`, or `-x`.
        When `backing_depth > 0`, adds a physical 3D frame behind the panel so signs,
        boards, and monitors have real architectural relief with zero Z-fighting.
        """
        if uv_key not in self.uvs:
            raise KeyError(
                f"Atlas UV key {uv_key!r} not found in {self.floor_id!r} (available: {sorted(self.uvs.keys())})"
            )
        hw, hh = width * 0.5, height * 0.5
        fb = frame_border
        if facing == "+z":
            tl, tr, br, bl = (cx - hw, cy + hh, cz), (cx + hw, cy + hh, cz), (cx + hw, cy - hh, cz), (cx - hw, cy - hh, cz)
            hint = (0.0, 0.0, 1.0)
            if backing_depth > 0:
                self.add_box(cx - hw - fb, cy - hh - fb, cz - backing_depth - 0.012, cx + hw + fb, cy + hh + fb, cz - 0.012, backing_tex, color=backing_color)
        elif facing == "-z":
            tl, tr, br, bl = (cx + hw, cy + hh, cz), (cx - hw, cy + hh, cz), (cx - hw, cy - hh, cz), (cx + hw, cy - hh, cz)
            hint = (0.0, 0.0, -1.0)
            if backing_depth > 0:
                self.add_box(cx - hw - fb, cy - hh - fb, cz + 0.012, cx + hw + fb, cy + hh + fb, cz + backing_depth + 0.012, backing_tex, color=backing_color)
        elif facing == "+x":
            tl, tr, br, bl = (cx, cy + hh, cz + hw), (cx, cy + hh, cz - hw), (cx, cy - hh, cz - hw), (cx, cy - hh, cz + hw)
            hint = (1.0, 0.0, 0.0)
            if backing_depth > 0:
                self.add_box(cx - backing_depth - 0.012, cy - hh - fb, cz - hw - fb, cx - 0.012, cy + hh + fb, cz + hw + fb, backing_tex, color=backing_color)
        elif facing == "-x":
            tl, tr, br, bl = (cx, cy + hh, cz - hw), (cx, cy + hh, cz + hw), (cx, cy - hh, cz + hw), (cx, cy - hh, cz - hw)
            hint = (-1.0, 0.0, 0.0)
            if backing_depth > 0:
                self.add_box(cx + 0.012, cy - hh - fb, cz - hw - fb, cx + backing_depth + 0.012, cy + hh + fb, cz + hw + fb, backing_tex, color=backing_color)
        else:
            raise ValueError(f"Unsupported facing {facing!r}; expected '+z', '-z', '+x', or '-x'")

        self.add_quad(
            tl,
            tr,
            br,
            bl,
            None,  # binds enclosing room's `atlas` texture
            uv=self.uvs[uv_key],
            unshaded=unshaded,
            double_side=double_side,
            outward_hint=hint,
            mesh_id=mesh_id or self._next_id("p"),
        )

    # ------------------------------------------------------------------
    # Architectural Shell & Structural Modules
    # ------------------------------------------------------------------

    def add_room_shell(
        self,
        x0: float,
        x1: float,
        z0: float,
        z1: float,
        y0: float,
        y1: float,
        *,
        floor_tex: str = TEX_FLOOR_GRANITE,
        wall_tex: str = TEX_WALL_PLASTER,
        ceiling_tex: str = TEX_CEILING_ACOUSTIC,
        open_walls: Optional[Iterable[str]] = None,
        add_colliders: bool = True,
        floor_tile: Tuple[float, float] = (2.4, 2.4),
        wall_tile: Tuple[float, float] = (3.2, 3.2),
        ceiling_tile: Tuple[float, float] = (2.4, 2.4),
        wall_color: str = COL_WHITE,
        floor_color: str = COL_WHITE,
        baseboard: bool = True,
        floor_slab: bool = True,
        ceiling_slab: bool = True,
    ) -> None:
        """
        Builds a clean interior architectural room shell over `[x0..x1, z0..z1, y0..y1]`.
        `open_walls` accepts any subset of `{"north", "south", "east", "west"}` (or `"-z", "+z", "+x", "-x"`)
        so adjacent rooms connect seamlessly with `add_partition_wall_with_door` or open archways.
        """
        x0, x1 = (x0, x1) if x0 <= x1 else (x1, x0)
        z0, z1 = (z0, z1) if z0 <= z1 else (z1, z0)
        opened: Set[str] = {_norm_wall_side(s) for s in (open_walls or ())}
        wall_t = 0.22
        bb_h = 0.11
        bb_d = 0.025

        # Floor (+Y)
        if floor_slab:
            self.add_quad(
                (x0, y0, z0),
                (x1, y0, z0),
                (x1, y0, z1),
                (x0, y0, z1),
                floor_tex,
                color=floor_color,
                tile_size=floor_tile,
                outward_hint=(0.0, 1.0, 0.0),
            )

        # Ceiling (-Y)
        if ceiling_slab:
            self.add_quad(
                (x0, y1, z1),
                (x1, y1, z1),
                (x1, y1, z0),
                (x0, y1, z0),
                ceiling_tex,
                tile_size=ceiling_tile,
                outward_hint=(0.0, -1.0, 0.0),
            )

        # North wall (z = z0, facing +Z inward)
        if "north" not in opened:
            self.add_quad(
                (x0, y1, z0),
                (x1, y1, z0),
                (x1, y0, z0),
                (x0, y0, z0),
                wall_tex,
                color=wall_color,
                tile_size=wall_tile,
                outward_hint=(0.0, 0.0, 1.0),
            )
            if baseboard:
                self.add_box(x0, y0, z0, x1, y0 + bb_h, z0 + bb_d, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
            if add_colliders:
                self.add_collider(self._next_id("wn"), x0 - wall_t, x1 + wall_t, z0 - wall_t, z0, y0, y1)

        # South wall (z = z1, facing -Z inward)
        if "south" not in opened:
            self.add_quad(
                (x1, y1, z1),
                (x0, y1, z1),
                (x0, y0, z1),
                (x1, y0, z1),
                wall_tex,
                color=wall_color,
                tile_size=wall_tile,
                outward_hint=(0.0, 0.0, -1.0),
            )
            if baseboard:
                self.add_box(x0, y0, z1 - bb_d, x1, y0 + bb_h, z1, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
            if add_colliders:
                self.add_collider(self._next_id("ws"), x0 - wall_t, x1 + wall_t, z1, z1 + wall_t, y0, y1)

        # West wall (x = x0, facing +X inward)
        if "west" not in opened:
            self.add_quad(
                (x0, y1, z1),
                (x0, y1, z0),
                (x0, y0, z0),
                (x0, y0, z1),
                wall_tex,
                color=wall_color,
                tile_size=wall_tile,
                outward_hint=(1.0, 0.0, 0.0),
            )
            if baseboard:
                self.add_box(x0, y0, z0, x0 + bb_d, y0 + bb_h, z1, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
            if add_colliders:
                self.add_collider(self._next_id("ww"), x0 - wall_t, x0, z0 - wall_t, z1 + wall_t, y0, y1)

        # East wall (x = x1, facing -X inward)
        if "east" not in opened:
            self.add_quad(
                (x1, y1, z0),
                (x1, y1, z1),
                (x1, y0, z1),
                (x1, y0, z0),
                wall_tex,
                color=wall_color,
                tile_size=wall_tile,
                outward_hint=(-1.0, 0.0, 0.0),
            )
            if baseboard:
                self.add_box(x1 - bb_d, y0, z0, x1, y0 + bb_h, z1, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
            if add_colliders:
                self.add_collider(self._next_id("we"), x1, x1 + wall_t, z0 - wall_t, z1 + wall_t, y0, y1)

    def add_partition_wall_with_door(
        self,
        axis: str,
        pos: float,
        span0: float,
        span1: float,
        door_c: float,
        door_w: float,
        y0: float,
        y1: float,
        *,
        wall_tex: str = TEX_WALL_PLASTER,
        door_h: float = 2.45,
        glass_transom: bool = True,
        thickness: float = 0.18,
        add_colliders: bool = True,
        wall_color: str = COL_WHITE,
        frame_tex: str = TEX_METAL_DARK,
    ) -> None:
        """
        Builds a solid 3D interior partition wall with a clear >= 1.8m walkable doorway opening,
        3D door jambs, overhead lintel (or glass transom), and split colliders leaving the
        doorway completely unobstructed!

        - `axis='z'`: wall runs along X (`span0..span1`) at constant `z = pos`; doorway centered at `x = door_c`.
        - `axis='x'`: wall runs along Z (`span0..span1`) at constant `x = pos`; doorway centered at `z = door_c`.
        """
        s0, s1 = (span0, span1) if span0 <= span1 else (span1, span0)
        eff_door_w = max(1.8, float(door_w))
        d0 = max(s0 + 0.05, door_c - eff_door_w * 0.5)
        d1 = min(s1 - 0.05, door_c + eff_door_w * 0.5)
        ht = thickness * 0.5
        jamb = 0.05
        head_y = min(y1 - 0.12, y0 + door_h)
        transom_top = min(y1 - 0.25, head_y + 0.65) if glass_transom else head_y

        def emit_seg(a0: float, a1: float, yb: float, yt: float, tex: str, col: str = COL_WHITE, extra: float = 0.0) -> None:
            if a1 - a0 < 0.01 or yt - yb < 0.01:
                return
            if axis == "z":
                self.add_box(a0, yb, pos - ht - extra, a1, yt, pos + ht + extra, tex, color=col, tile_size=(3.0, 3.0))
            else:
                self.add_box(pos - ht - extra, yb, a0, pos + ht + extra, yt, a1, tex, color=col, tile_size=(3.0, 3.0))

        # Left & right solid wall piers
        emit_seg(s0, d0, y0, y1, wall_tex, wall_color)
        emit_seg(d1, s1, y0, y1, wall_tex, wall_color)

        # Overhead wall header above doorway / transom
        if glass_transom and (transom_top - head_y) >= 0.25:
            # Clear transom glass pane
            if axis == "z":
                self.add_quad(
                    (d0 + jamb, transom_top, pos),
                    (d1 - jamb, transom_top, pos),
                    (d1 - jamb, head_y + jamb, pos),
                    (d0 + jamb, head_y + jamb, pos),
                    "",
                    color=COL_GLASS_TINT,
                    transparent=True,
                    opacity=0.26,
                    double_side=True,
                )
            else:
                self.add_quad(
                    (pos, transom_top, d1 - jamb),
                    (pos, transom_top, d0 + jamb),
                    (pos, head_y + jamb, d0 + jamb),
                    (pos, head_y + jamb, d1 - jamb),
                    "",
                    color=COL_GLASS_TINT,
                    transparent=True,
                    opacity=0.26,
                    double_side=True,
                )
            emit_seg(d0, d1, transom_top, transom_top + 0.05, frame_tex, extra=0.015)
            emit_seg(d0, d1, transom_top + 0.05, y1, wall_tex, wall_color)
        else:
            emit_seg(d0, d1, head_y, y1, wall_tex, wall_color)

        # 3D doorway frame casing (left jamb, right jamb, head beam)
        emit_seg(d0 - 0.01, d0 + jamb, y0, transom_top, frame_tex, extra=0.015)
        emit_seg(d1 - jamb, d1 + 0.01, y0, transom_top, frame_tex, extra=0.015)
        emit_seg(d0, d1, head_y, head_y + jamb, frame_tex, extra=0.015)

        if add_colliders:
            if axis == "z":
                if d0 - s0 > 0.04:
                    self.add_collider(self._next_id("pw"), s0, d0, pos - ht, pos + ht, y0, y1)
                if s1 - d1 > 0.04:
                    self.add_collider(self._next_id("pw"), d1, s1, pos - ht, pos + ht, y0, y1)
            else:
                if d0 - s0 > 0.04:
                    self.add_collider(self._next_id("pw"), pos - ht, pos + ht, s0, d0, y0, y1)
                if s1 - d1 > 0.04:
                    self.add_collider(self._next_id("pw"), pos - ht, pos + ht, d1, s1, y0, y1)

    def add_glass_partition(
        self,
        axis: str,
        pos: float,
        span0: float,
        span1: float,
        y0: float,
        y1: float,
        *,
        door_c: Optional[float] = None,
        door_w: float = 2.0,
        door_h: float = 2.45,
        mullion_step: float = 2.2,
        add_colliders: bool = True,
    ) -> None:
        """Modern Innovation Lab / Office frameless-look aluminum & clear glass wall with optional open doorway."""
        s0, s1 = (span0, span1) if span0 <= span1 else (span1, span0)
        segments: List[Tuple[float, float]] = []
        if door_c is not None and door_w > 0:
            eff_w = max(1.8, door_w)
            d0 = max(s0 + 0.05, door_c - eff_w * 0.5)
            d1 = min(s1 - 0.05, door_c + eff_w * 0.5)
            if d0 - s0 > 0.1:
                segments.append((s0, d0))
            if s1 - d1 > 0.1:
                segments.append((d1, s1))
            # Header & glass transom above open doorway
            head_y = min(y1 - 0.15, y0 + door_h)
            if axis == "z":
                self.add_box(d0, head_y, pos - 0.05, d1, head_y + 0.06, pos + 0.05, TEX_METAL_DARK)
                self.add_box(d0, y1 - 0.06, pos - 0.05, d1, y1, pos + 0.05, TEX_METAL_DARK)
                self.add_quad((d0, y1 - 0.06, pos), (d1, y1 - 0.06, pos), (d1, head_y + 0.06, pos), (d0, head_y + 0.06, pos), "", color=COL_GLASS_TINT, transparent=True, opacity=0.26, double_side=True)
            else:
                self.add_box(pos - 0.05, head_y, d0, pos + 0.05, head_y + 0.06, d1, TEX_METAL_DARK)
                self.add_box(pos - 0.05, y1 - 0.06, d0, pos + 0.05, y1, d1, TEX_METAL_DARK)
                self.add_quad((pos, y1 - 0.06, d1), (pos, y1 - 0.06, d0), (pos, head_y + 0.06, d0), (pos, head_y + 0.06, d1), "", color=COL_GLASS_TINT, transparent=True, opacity=0.26, double_side=True)
        else:
            segments.append((s0, s1))

        for a0, a1 in segments:
            # Top/bottom slim dark aluminum tracks + kickplate
            if axis == "z":
                self.add_box(a0, y0, pos - 0.05, a1, y0 + 0.14, pos + 0.05, TEX_METAL_DARK)
                self.add_box(a0, y1 - 0.08, pos - 0.05, a1, y1, pos + 0.05, TEX_METAL_DARK)
                self.add_quad((a0, y1 - 0.08, pos), (a1, y1 - 0.08, pos), (a1, y0 + 0.14, pos), (a0, y0 + 0.14, pos), "", color=COL_GLASS_TINT, transparent=True, opacity=0.26, double_side=True)
            else:
                self.add_box(pos - 0.05, y0, a0, pos + 0.05, y0 + 0.14, a1, TEX_METAL_DARK)
                self.add_box(pos - 0.05, y1 - 0.08, a0, pos + 0.05, y1, a1, TEX_METAL_DARK)
                self.add_quad((pos, y1 - 0.08, a1), (pos, y1 - 0.08, a0), (pos, y0 + 0.14, a0), (pos, y0 + 0.14, a1), "", color=COL_GLASS_TINT, transparent=True, opacity=0.26, double_side=True)

            # Vertical aluminum mullions
            count = max(1, int(round((a1 - a0) / max(1.0, mullion_step))))
            for i in range(count + 1):
                m = a0 + (a1 - a0) * (i / count)
                if axis == "z":
                    self.add_box(m - 0.035, y0, pos - 0.045, m + 0.035, y1, pos + 0.045, TEX_METAL_DARK)
                else:
                    self.add_box(pos - 0.045, y0, m - 0.035, pos + 0.045, y1, m + 0.035, TEX_METAL_DARK)

            if add_colliders:
                if axis == "z":
                    self.add_collider(self._next_id("gp"), a0, a1, pos - 0.08, pos + 0.08, y0, y1)
                else:
                    self.add_collider(self._next_id("gp"), pos - 0.08, pos + 0.08, a0, a1, y0, y1)

    def add_ceiling_led_grid(
        self,
        x0: float,
        x1: float,
        z0: float,
        z1: float,
        y_ceil: float,
        step_x: float = 4.0,
        step_z: float = 4.0,
        *,
        panel_w: float = 0.62,
        panel_l: float = 1.22,
    ) -> None:
        """Adds crisp recessed emissive `#ffffff` unshaded ceiling LED panels (1 shared draw call)."""
        x0, x1 = (x0, x1) if x0 <= x1 else (x1, x0)
        z0, z1 = (z0, z1) if z0 <= z1 else (z1, z0)
        dx, dz = x1 - x0, z1 - z0
        nx = max(1, int(math.floor(dx / max(1.5, step_x))))
        nz = max(1, int(math.floor(dz / max(1.5, step_z))))
        y = y_ceil - 0.015
        hw = panel_w * 0.5
        hl = panel_l * 0.5
        for ix in range(nx):
            cx = x0 + dx * (ix + 0.5) / nx
            for iz in range(nz):
                cz = z0 + dz * (iz + 0.5) / nz
                self.add_quad(
                    (cx - hw, y, cz + hl),
                    (cx + hw, y, cz + hl),
                    (cx + hw, y, cz - hl),
                    (cx - hw, y, cz - hl),
                    "",
                    color=COL_WHITE,
                    unshaded=True,
                    outward_hint=(0.0, -1.0, 0.0),
                    mesh_id=self._next_id("led_"),
                )

    def add_exit_door_unit(
        self,
        cx: float,
        y0: float,
        z_wall: float,
        facing: str,
        return_spawn: Dict[str, Any],
        label: str = "Ra khuôn viên Trường DNTU",
        *,
        width: float = 2.8,
        height: float = 2.65,
        target_floor_id: str = "khuon-vien-dntu",
        target_room_id: Optional[str] = None,
        portal_id: Optional[str] = None,
    ) -> None:
        """
        Mounts a 3D framed double-glass exit door with the `exit_glass_door` atlas texture
        and registers an interactive `[E]` return portal back to the DNTU outdoor campus.

        - `facing` is the direction pointing INTO the room (`-z`, `+z`, `-x`, `+x`).
        - For `facing in ('+z', '-z')`, door sits on Z wall `z = z_wall`, centered at `x = cx`.
        - For `facing in ('+x', '-x')`, door sits on X wall `x = cx`, centered at `z = z_wall`.
        """
        hw = width * 0.5
        frame_t = 0.09
        depth = 0.10
        cy = y0 + height * 0.5
        pid = portal_id or f"exit_{self.floor_id}"

        if facing == "-z":
            # Mounted on South wall (z = z_wall), facing -Z into the room
            self.add_box(cx - hw - frame_t, y0, z_wall - depth, cx - hw, y0 + height + frame_t, z_wall, TEX_METAL_DARK)
            self.add_box(cx + hw, y0, z_wall - depth, cx + hw + frame_t, y0 + height + frame_t, z_wall, TEX_METAL_DARK)
            self.add_box(cx - hw - frame_t, y0 + height, z_wall - depth, cx + hw + frame_t, y0 + height + frame_t, z_wall, TEX_METAL_DARK)
            self.add_atlas_panel("exit_glass_door", cx, cy, z_wall - 0.035, width, height, facing="-z", unshaded=True)
            tb = {
                "id": f"tb_{pid}",
                "minX": n3(cx - hw - 0.35),
                "maxX": n3(cx + hw + 0.35),
                "minY": n3(y0),
                "maxY": n3(y0 + height),
                "minZ": n3(z_wall - 2.3),
                "maxZ": n3(z_wall + 0.1),
            }
        elif facing == "+z":
            # Mounted on North wall (z = z_wall), facing +Z into the room
            self.add_box(cx - hw - frame_t, y0, z_wall, cx - hw, y0 + height + frame_t, z_wall + depth, TEX_METAL_DARK)
            self.add_box(cx + hw, y0, z_wall, cx + hw + frame_t, y0 + height + frame_t, z_wall + depth, TEX_METAL_DARK)
            self.add_box(cx - hw - frame_t, y0 + height, z_wall, cx + hw + frame_t, y0 + height + frame_t, z_wall + depth, TEX_METAL_DARK)
            self.add_atlas_panel("exit_glass_door", cx, cy, z_wall + 0.035, width, height, facing="+z", unshaded=True)
            tb = {
                "id": f"tb_{pid}",
                "minX": n3(cx - hw - 0.35),
                "maxX": n3(cx + hw + 0.35),
                "minY": n3(y0),
                "maxY": n3(y0 + height),
                "minZ": n3(z_wall - 0.1),
                "maxZ": n3(z_wall + 2.3),
            }
        elif facing == "+x":
            # Mounted on West wall (x = cx), facing +X into the room
            self.add_box(cx, y0, z_wall - hw - frame_t, cx + depth, y0 + height + frame_t, z_wall - hw, TEX_METAL_DARK)
            self.add_box(cx, y0, z_wall + hw, cx + depth, y0 + height + frame_t, z_wall + hw + frame_t, TEX_METAL_DARK)
            self.add_box(cx, y0 + height, z_wall - hw - frame_t, cx + depth, y0 + height + frame_t, z_wall + hw + frame_t, TEX_METAL_DARK)
            self.add_atlas_panel("exit_glass_door", cx + 0.035, cy, z_wall, width, height, facing="+x", unshaded=True)
            tb = {
                "id": f"tb_{pid}",
                "minX": n3(cx - 0.1),
                "maxX": n3(cx + 2.3),
                "minY": n3(y0),
                "maxY": n3(y0 + height),
                "minZ": n3(z_wall - hw - 0.35),
                "maxZ": n3(z_wall + hw + 0.35),
            }
        elif facing == "-x":
            # Mounted on East wall (x = cx), facing -X into the room
            self.add_box(cx - depth, y0, z_wall - hw - frame_t, cx, y0 + height + frame_t, z_wall - hw, TEX_METAL_DARK)
            self.add_box(cx - depth, y0, z_wall + hw, cx, y0 + height + frame_t, z_wall + hw + frame_t, TEX_METAL_DARK)
            self.add_box(cx - depth, y0 + height, z_wall - hw - frame_t, cx, y0 + height + frame_t, z_wall + hw + frame_t, TEX_METAL_DARK)
            self.add_atlas_panel("exit_glass_door", cx - 0.035, cy, z_wall, width, height, facing="-x", unshaded=True)
            tb = {
                "id": f"tb_{pid}",
                "minX": n3(cx - 2.3),
                "maxX": n3(cx + 0.1),
                "minY": n3(y0),
                "maxY": n3(y0 + height),
                "minZ": n3(z_wall - hw - 0.35),
                "maxZ": n3(z_wall + hw + 0.35),
            }
        else:
            raise ValueError(f"Unsupported exit door facing {facing!r}")

        self.add_portal(
            pid,
            label,
            tb,
            target_floor_id,
            return_spawn,
            target_room_id=target_room_id,
            interaction_mode="interact",
            prompt_text=label,
        )

    def add_window_panel(
        self,
        uv_key: str,
        cx: float,
        cy: float,
        cz: float,
        width: float,
        height: float,
        facing: str = "-x",
        *,
        frame_depth: float = 0.12,
    ) -> None:
        """Architectural aluminum-framed window with crisp unshaded campus view panel + sill ledge."""
        hw, hh = width * 0.5, height * 0.5
        ft = 0.06
        if facing in ("+z", "-z"):
            s = 1.0 if facing == "+z" else -1.0
            z_panel = cz + s * 0.03
            z_out = cz + s * frame_depth
            self.add_box(cx - hw - ft, cy - hh - ft, cz, cx + hw + ft, cy - hh, z_out, TEX_METAL_DARK)
            self.add_box(cx - hw - ft, cy + hh, cz, cx + hw + ft, cy + hh + ft, z_out, TEX_METAL_DARK)
            self.add_box(cx - hw - ft, cy - hh, cz, cx - hw, cy + hh, z_out, TEX_METAL_DARK)
            self.add_box(cx + hw, cy - hh, cz, cx + hw + ft, cy + hh, z_out, TEX_METAL_DARK)
            self.add_atlas_panel(uv_key, cx, cy, z_panel, width, height, facing=facing, unshaded=True)
        else:
            s = 1.0 if facing == "+x" else -1.0
            x_panel = cx + s * 0.03
            x_out = cx + s * frame_depth
            self.add_box(cx, cy - hh - ft, cz - hw - ft, x_out, cy - hh, cz + hw + ft, TEX_METAL_DARK)
            self.add_box(cx, cy + hh, cz - hw - ft, x_out, cy + hh + ft, cz + hw + ft, TEX_METAL_DARK)
            self.add_box(cx, cy - hh, cz - hw - ft, x_out, cy + hh, cz - hw, TEX_METAL_DARK)
            self.add_box(cx, cy - hh, cz + hw, x_out, cy + hh, cz + hw + ft, TEX_METAL_DARK)
            self.add_atlas_panel(uv_key, x_panel, cy, cz, width, height, facing=facing, unshaded=True)

    def add_column(
        self,
        cx: float,
        y0: float,
        cz: float,
        y1: float,
        *,
        size: float = 0.44,
        round_col: bool = False,
        tex: str = TEX_WALL_PLASTER,
        color: str = COL_WHITE,
        add_collider: bool = True,
    ) -> None:
        """Architectural structural pillar with plinth base and ceiling capital."""
        h = y1 - y0
        hs = size * 0.5
        if round_col:
            self.add_cylinder(cx, y0 + h * 0.5, cz, hs, hs, h, tex, color=color, segments=10)
            self.add_cylinder(cx, y0 + 0.08, cz, hs + 0.05, hs + 0.05, 0.16, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK, segments=10)
            self.add_cylinder(cx, y1 - 0.08, cz, hs + 0.06, hs + 0.04, 0.16, tex, color=COL_WARM_TRIM, segments=10)
        else:
            self.add_box(cx - hs, y0, cz - hs, cx + hs, y1, cz + hs, tex, color=color, tile_size=(1.6, 2.4))
            self.add_box(cx - hs - 0.03, y0, cz - hs - 0.03, cx + hs + 0.03, y0 + 0.14, cz + hs + 0.03, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
            self.add_box(cx - hs - 0.04, y1 - 0.12, cz - hs - 0.04, cx + hs + 0.04, y1, cz + hs + 0.04, tex, color=COL_WARM_TRIM)
        if add_collider:
            self.add_collider(self._next_id("col"), cx - hs - 0.04, cx + hs + 0.04, cz - hs - 0.04, cz + hs + 0.04, y0, y1)

    # ------------------------------------------------------------------
    # Reusable 3D Furniture & Equipment Modules (Shared Material Buckets)
    # ------------------------------------------------------------------

    def add_bookshelf_unit(
        self,
        cx: float,
        y0: float,
        cz: float,
        length: float = 2.4,
        height: float = 2.15,
        facing: str = "+z",
        *,
        depth: float = 0.48,
        double_faced: bool = False,
        add_collider: bool = True,
    ) -> None:
        """
        3D library bookshelf unit: honey-oak wooden outer carcass + crisp `bookshelf_rows`
        atlas book faces (single or double-sided for freestanding stacks) + collider.
        """
        hl = length * 0.5
        hd = depth * 0.5
        side_t = 0.055
        plinth_h = 0.14
        top_t = 0.06
        inner_y0 = y0 + plinth_h
        inner_y1 = y0 + height - top_t
        panel_h = inner_y1 - inner_y0
        panel_cy = (inner_y0 + inner_y1) * 0.5
        panel_w = max(0.3, length - 2 * side_t)

        if facing in ("+z", "-z"):
            # Length along X, depth along Z
            self.add_box(cx - hl, y0, cz - hd, cx + hl, y0 + height, cz + hd, TEX_WOOD_FURNITURE)
            # Decorative wooden side gable lips protruding slightly for genuine 3D recessed shelf feel
            self.add_box(cx - hl, y0, cz - hd - 0.02, cx - hl + side_t, y0 + height, cz + hd + 0.02, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
            self.add_box(cx + hl - side_t, y0, cz - hd - 0.02, cx + hl, y0 + height, cz + hd + 0.02, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
            self.add_box(cx - hl - 0.02, y0 + height - top_t, cz - hd - 0.03, cx + hl + 0.02, y0 + height + 0.02, cz + hd + 0.03, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)

            if double_faced or facing == "+z":
                self.add_atlas_panel("bookshelf_rows", cx, panel_cy, cz + hd + 0.014, panel_w, panel_h, facing="+z", unshaded=False)
            if double_faced or facing == "-z":
                self.add_atlas_panel("bookshelf_rows", cx, panel_cy, cz - hd - 0.014, panel_w, panel_h, facing="-z", unshaded=False)
            if add_collider:
                self.add_collider(self._next_id("bk"), cx - hl, cx + hl, cz - hd, cz + hd, y0, y0 + height)
        else:
            # Length along Z, depth along X
            self.add_box(cx - hd, y0, cz - hl, cx + hd, y0 + height, cz + hl, TEX_WOOD_FURNITURE)
            self.add_box(cx - hd - 0.02, y0, cz - hl, cx + hd + 0.02, y0 + height, cz - hl + side_t, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
            self.add_box(cx - hd - 0.02, y0, cz + hl - side_t, cx + hd + 0.02, y0 + height, cz + hl, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
            self.add_box(cx - hd - 0.03, y0 + height - top_t, cz - hl - 0.02, cx + hd + 0.03, y0 + height + 0.02, cz + hl + 0.02, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)

            if double_faced or facing == "+x":
                self.add_atlas_panel("bookshelf_rows", cx + hd + 0.014, panel_cy, cz, panel_w, panel_h, facing="+x", unshaded=False)
            if double_faced or facing == "-x":
                self.add_atlas_panel("bookshelf_rows", cx - hd - 0.014, panel_cy, cz, panel_w, panel_h, facing="-x", unshaded=False)
            if add_collider:
                self.add_collider(self._next_id("bk"), cx - hd, cx + hd, cz - hl, cz + hl, y0, y0 + height)

    def _add_chair(self, cx: float, y0: float, cz: float, facing: str = "+z", *, seat_color: str = COL_WHITE, wood_seat: bool = True) -> None:
        """Compact 3D chair (3 boxes = 36 tris) facing `+z`, `-z`, `+x`, or `-x`."""
        hw = 0.21
        seat_y = y0 + 0.45
        seat_tex = TEX_WOOD_FURNITURE if wood_seat else TEX_WALL_PLASTER
        # Seat cushion/plank + sleek dark-steel center frame base
        self.add_box(cx - hw, seat_y - 0.045, cz - hw, cx + hw, seat_y, cz + hw, seat_tex, color=seat_color)
        self.add_box(cx - 0.055, y0, cz - 0.055, cx + 0.055, seat_y - 0.045, cz + 0.055, TEX_METAL_DARK)
        # Backrest positioned on the side OPPOSITE to `facing`
        if facing == "+z":
            self.add_box(cx - hw, seat_y, cz - hw, cx + hw, y0 + 0.86, cz - hw + 0.045, seat_tex, color=seat_color)
        elif facing == "-z":
            self.add_box(cx - hw, seat_y, cz + hw - 0.045, cx + hw, y0 + 0.86, cz + hw, seat_tex, color=seat_color)
        elif facing == "+x":
            self.add_box(cx - hw, seat_y, cz - hw, cx - hw + 0.045, y0 + 0.86, cz + hw, seat_tex, color=seat_color)
        else:
            self.add_box(cx + hw - 0.045, seat_y, cz - hw, cx + hw, y0 + 0.86, cz + hw, seat_tex, color=seat_color)

    def add_study_table_set(
        self,
        cx: float,
        y0: float,
        cz: float,
        length: float = 2.2,
        width: float = 1.1,
        chairs: int = 4,
        axis: str = "x",
        *,
        lamp: bool = True,
        add_collider: bool = True,
    ) -> None:
        """3D library/group study table with dark-steel frame, chairs along both sides & optional desk lamp."""
        hl = length * 0.5
        hw = width * 0.5
        top_y = y0 + 0.76
        if axis == "x":
            self.add_box(cx - hl, top_y - 0.05, cz - hw, cx + hl, top_y, cz + hw, TEX_WOOD_FURNITURE)
            # Sleek A/U-frame dark steel legs at ends
            self.add_box(cx - hl + 0.08, y0, cz - hw + 0.07, cx - hl + 0.14, top_y - 0.05, cz + hw - 0.07, TEX_METAL_DARK)
            self.add_box(cx + hl - 0.14, y0, cz - hw + 0.07, cx + hl - 0.08, top_y - 0.05, cz + hw - 0.07, TEX_METAL_DARK)
            per_side = max(1, chairs // 2)
            for i in range(per_side):
                ox = -hl + length * (i + 0.5) / per_side
                self._add_chair(cx + ox, y0, cz - hw - 0.20, facing="+z")
                self._add_chair(cx + ox, y0, cz + hw + 0.20, facing="-z")
            if add_collider:
                self.add_collider(self._next_id("st"), cx - hl, cx + hl, cz - hw - 0.36, cz + hw + 0.36, y0, top_y + 0.2)
        else:
            self.add_box(cx - hw, top_y - 0.05, cz - hl, cx + hw, top_y, cz + hl, TEX_WOOD_FURNITURE)
            self.add_box(cx - hw + 0.07, y0, cz - hl + 0.08, cx + hw - 0.07, top_y - 0.05, cz - hl + 0.14, TEX_METAL_DARK)
            self.add_box(cx - hw + 0.07, y0, cz + hl - 0.14, cx + hw - 0.07, top_y - 0.05, cz + hl - 0.08, TEX_METAL_DARK)
            per_side = max(1, chairs // 2)
            for i in range(per_side):
                oz = -hl + length * (i + 0.5) / per_side
                self._add_chair(cx - hw - 0.20, y0, cz + oz, facing="+x")
                self._add_chair(cx + hw + 0.20, y0, cz + oz, facing="-x")
            if add_collider:
                self.add_collider(self._next_id("st"), cx - hw - 0.36, cx + hw + 0.36, cz - hl, cz + hl, y0, top_y + 0.2)

        if lamp:
            self.add_cylinder(cx, top_y + 0.19, cz, 0.02, 0.06, 0.38, TEX_METAL_DARK, segments=8)
            self.add_cylinder(cx, top_y + 0.40, cz, 0.10, 0.15, 0.14, "", color=COL_LINEN, segments=8, unshaded=True)

    def add_classroom_desk_row(
        self,
        x0: float,
        x1: float,
        y0: float,
        cz: float,
        facing_z: int = -1,
        *,
        add_collider: bool = True,
    ) -> None:
        """Vietnamese university wooden classroom desk + attached student bench row."""
        x0, x1 = (x0, x1) if x0 <= x1 else (x1, x0)
        fz = -1.0 if facing_z <= 0 else 1.0
        # Desk surface (depth 0.46m)
        dz0, dz1 = cz - 0.23, cz + 0.23
        self.add_box(x0, y0 + 0.72, dz0, x1, y0 + 0.76, dz1, TEX_WOOD_FURNITURE)
        # Under-desk book cubby & modesty front panel
        front_z = cz + fz * 0.20
        self.add_box(x0 + 0.04, y0 + 0.44, front_z - 0.02, x1 - 0.04, y0 + 0.72, front_z + 0.02, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
        # Bench behind desk
        bz = cz - fz * 0.50
        self.add_box(x0, y0 + 0.42, bz - 0.15, x1, y0 + 0.46, bz + 0.15, TEX_WOOD_FURNITURE)
        back_z = bz - fz * 0.14
        self.add_box(x0, y0 + 0.62, back_z - 0.02, x1, y0 + 0.80, back_z + 0.02, TEX_WOOD_FURNITURE)
        # Tubular steel frame supports spaced every ~2m
        span = x1 - x0
        n_legs = max(2, int(round(span / 1.9)) + 1)
        leg_z0 = min(dz0, bz - 0.15) + 0.04
        leg_z1 = max(dz1, bz + 0.15) - 0.04
        for i in range(n_legs):
            lx = x0 + 0.08 + (span - 0.16) * (i / (n_legs - 1))
            self.add_box(lx - 0.025, y0, leg_z0, lx + 0.025, y0 + 0.05, leg_z1, TEX_METAL_DARK)
            self.add_box(lx - 0.025, y0, cz - 0.18, lx + 0.025, y0 + 0.72, cz - 0.13, TEX_METAL_DARK)
            self.add_box(lx - 0.025, y0, bz - 0.03, lx + 0.025, y0 + 0.76, bz + 0.03, TEX_METAL_DARK)
        if add_collider:
            c_z0 = min(dz0, bz - 0.17)
            c_z1 = max(dz1, bz + 0.17)
            self.add_collider(self._next_id("cd"), x0, x1, c_z0, c_z1, y0, y0 + 0.9)

    def add_computer_workstation(
        self,
        cx: float,
        y0: float,
        cz: float,
        facing_z: int = -1,
        screen_uv: str = "pc_screen",
        *,
        facing: Optional[str] = None,
        desk_w: float = 1.25,
        desk_d: float = 0.68,
        add_collider: bool = True,
    ) -> None:
        """
        3D computer lab / OPAC / VR workstation: wooden desk + metal frame + monitor +
        glowing `screen_uv` atlas display + keyboard + ergonomic chair.
        `facing_z=-1` means student sits on `+Z` side looking toward `-Z` (monitor screen faces `+Z`).
        Optional `facing` (`'-z'`, `'+z'`, `'-x'`, `'+x'`) sets the student's look direction.
        """
        look = facing or ("-z" if facing_z <= 0 else "+z")
        hw = desk_w * 0.5
        hd = desk_d * 0.5
        top_y = y0 + 0.75
        mon_w, mon_h = 0.58, 0.34
        mon_cy = top_y + 0.30

        if look in ("-z", "+z"):
            # Student looks toward `look`; screen faces opposite (`+z` when look='-z')
            s = -1.0 if look == "-z" else 1.0
            scr_face = "+z" if look == "-z" else "-z"
            self.add_box(cx - hw, top_y - 0.045, cz - hd, cx + hw, top_y, cz + hd, TEX_WOOD_FURNITURE)
            self.add_box(cx - hw + 0.04, y0, cz - hd + 0.05, cx - hw + 0.09, top_y - 0.045, cz + hd - 0.05, TEX_METAL_DARK)
            self.add_box(cx + hw - 0.09, y0, cz - hd + 0.05, cx + hw - 0.04, top_y - 0.045, cz + hd - 0.05, TEX_METAL_DARK)
            # Monitor stand + bezel + glowing atlas screen
            mz = cz + s * (hd - 0.14)
            self.add_box(cx - 0.04, top_y, mz - 0.03, cx + 0.04, top_y + 0.14, mz + 0.03, TEX_METAL_DARK)
            self.add_box(cx - mon_w * 0.5 - 0.02, mon_cy - mon_h * 0.5 - 0.02, mz - 0.025, cx + mon_w * 0.5 + 0.02, mon_cy + mon_h * 0.5 + 0.02, mz + 0.025, TEX_METAL_DARK)
            self.add_atlas_panel(screen_uv, cx, mon_cy, mz - s * 0.032, mon_w, mon_h, facing=scr_face, unshaded=True)
            # Keyboard
            kz = cz - s * 0.08
            self.add_box(cx - 0.21, top_y, kz - 0.07, cx + 0.21, top_y + 0.022, kz + 0.07, TEX_METAL_DARK)
            # Chair on student side
            self._add_chair(cx, y0, cz - s * (hd + 0.24), facing=look, seat_color=COL_NAVY, wood_seat=False)
            if add_collider:
                c_z0 = min(cz - hd, cz - s * (hd + 0.44))
                c_z1 = max(cz + hd, cz - s * (hd + 0.44))
                self.add_collider(self._next_id("pc"), cx - hw, cx + hw, c_z0, c_z1, y0, top_y + 0.5)
        else:
            s = -1.0 if look == "-x" else 1.0
            scr_face = "+x" if look == "-x" else "-x"
            self.add_box(cx - hd, top_y - 0.045, cz - hw, cx + hd, top_y, cz + hw, TEX_WOOD_FURNITURE)
            self.add_box(cx - hd + 0.05, y0, cz - hw + 0.04, cx + hd - 0.05, top_y - 0.045, cz - hw + 0.09, TEX_METAL_DARK)
            self.add_box(cx - hd + 0.05, y0, cz + hw - 0.09, cx + hd - 0.05, top_y - 0.045, cz + hw - 0.04, TEX_METAL_DARK)
            mx = cx + s * (hd - 0.14)
            self.add_box(mx - 0.03, top_y, cz - 0.04, mx + 0.03, top_y + 0.14, cz + 0.04, TEX_METAL_DARK)
            self.add_box(mx - 0.025, mon_cy - mon_h * 0.5 - 0.02, cz - mon_w * 0.5 - 0.02, mx + 0.025, mon_cy + mon_h * 0.5 + 0.02, cz + mon_w * 0.5 + 0.02, TEX_METAL_DARK)
            self.add_atlas_panel(screen_uv, mx - s * 0.032, mon_cy, cz, mon_w, mon_h, facing=scr_face, unshaded=True)
            kx = cx - s * 0.08
            self.add_box(kx - 0.07, top_y, cz - 0.21, kx + 0.07, top_y + 0.022, cz + 0.21, TEX_METAL_DARK)
            self._add_chair(cx - s * (hd + 0.24), y0, cz, facing=look, seat_color=COL_NAVY, wood_seat=False)
            if add_collider:
                c_x0 = min(cx - hd, cx - s * (hd + 0.44))
                c_x1 = max(cx + hd, cx - s * (hd + 0.44))
                self.add_collider(self._next_id("pc"), c_x0, c_x1, cz - hw, cz + hw, y0, top_y + 0.5)

    def add_3d_printer_unit(
        self,
        cx: float,
        y0: float,
        cz: float,
        *,
        spool_color: str = COL_CRIMSON,
    ) -> None:
        """
        Detailed desktop/industrial FDM 3D printer resting on surface `y = y0`:
        aluminum-extrusion cube frame, heated build plate, gantry carriage & colorful filament spool.
        """
        hs = 0.24
        h = 0.54
        p = 0.03
        # Electronics base + dark heated build plate
        self.add_box(cx - hs, y0, cz - hs, cx + hs, y0 + 0.09, cz + hs, TEX_METAL_DARK)
        self.add_box(cx - 0.16, y0 + 0.09, cz - 0.16, cx + 0.16, y0 + 0.12, cz + 0.16, TEX_METAL_DARK, color=COL_METAL_SILVER)
        # 4 vertical brushed-aluminum extrusion posts
        for sx in (-hs + p * 0.5, hs - p * 0.5):
            for sz in (-hs + p * 0.5, hs - p * 0.5):
                self.add_box(cx + sx - p * 0.5, y0 + 0.09, cz + sz - p * 0.5, cx + sx + p * 0.5, y0 + h, cz + sz + p * 0.5, TEX_METAL_DARK, color=COL_METAL_SILVER)
        # Top perimeter gantry frame
        self.add_box(cx - hs, y0 + h - p, cz - hs, cx + hs, y0 + h, cz - hs + p, TEX_METAL_DARK, color=COL_METAL_SILVER)
        self.add_box(cx - hs, y0 + h - p, cz + hs - p, cx + hs, y0 + h, cz + hs, TEX_METAL_DARK, color=COL_METAL_SILVER)
        self.add_box(cx - hs, y0 + h - p, cz - hs, cx - hs + p, y0 + h, cz + hs, TEX_METAL_DARK, color=COL_METAL_SILVER)
        self.add_box(cx + hs - p, y0 + h - p, cz - hs, cx + hs, y0 + h, cz + hs, TEX_METAL_DARK, color=COL_METAL_SILVER)
        # X-gantry bar + extruder head + small printed model on bed
        self.add_box(cx - hs + p, y0 + 0.30, cz - 0.02, cx + hs - p, y0 + 0.33, cz + 0.02, TEX_METAL_DARK)
        self.add_box(cx - 0.045, y0 + 0.25, cz - 0.045, cx + 0.045, y0 + 0.35, cz + 0.045, TEX_METAL_DARK, color=COL_NAVY)
        self.add_box(cx - 0.05, y0 + 0.12, cz - 0.05, cx + 0.05, y0 + 0.21, cz + 0.05, TEX_WALL_PLASTER, color=spool_color)
        # Colorful top filament spool
        self.add_cylinder(cx, y0 + h + 0.09, cz - 0.08, 0.085, 0.085, 0.06, TEX_WALL_PLASTER, color=spool_color, segments=8, rotation=(0.0, 0.0, math.pi * 0.5))

    def add_reception_counter(
        self,
        x0: float,
        x1: float,
        y0: float,
        z0: float,
        z1: float,
        front_facing: str = "+z",
        sign_uv: Optional[str] = None,
        *,
        height: float = 1.06,
        accent_color: str = COL_NAVY,
        add_collider: bool = True,
    ) -> None:
        """Architectural reception / librarian / One-Stop service counter with countertop overhang & collider."""
        x0, x1 = (x0, x1) if x0 <= x1 else (x1, x0)
        z0, z1 = (z0, z1) if z0 <= z1 else (z1, z0)
        # Recessed dark toe-kick plinth + warm wood main body + crisp bright stone countertop
        self.add_box(x0 + 0.05, y0, z0 + 0.05, x1 - 0.05, y0 + 0.10, z1 - 0.05, TEX_METAL_DARK)
        self.add_box(x0, y0 + 0.10, z0, x1, y0 + height - 0.06, z1, TEX_WOOD_FURNITURE)
        self.add_box(x0 - 0.05, y0 + height - 0.06, z0 - 0.05, x1 + 0.05, y0 + height, z1 + 0.05, TEX_WALL_PLASTER, color=COL_LINEN)

        # Horizontal institutional accent inlay band on front face
        cx, cz = (x0 + x1) * 0.5, (z0 + z1) * 0.5
        if front_facing == "+z":
            self.add_box(x0 + 0.08, y0 + 0.48, z1, x1 - 0.08, y0 + 0.60, z1 + 0.02, TEX_WALL_PLASTER, color=accent_color)
            if sign_uv:
                self.add_atlas_panel(sign_uv, cx, y0 + 0.56, z1 + 0.032, min(x1 - x0 - 0.4, 2.8), 0.55, facing="+z", unshaded=True)
        elif front_facing == "-z":
            self.add_box(x0 + 0.08, y0 + 0.48, z0 - 0.02, x1 - 0.08, y0 + 0.60, z0, TEX_WALL_PLASTER, color=accent_color)
            if sign_uv:
                self.add_atlas_panel(sign_uv, cx, y0 + 0.56, z0 - 0.032, min(x1 - x0 - 0.4, 2.8), 0.55, facing="-z", unshaded=True)
        elif front_facing == "+x":
            self.add_box(x1, y0 + 0.48, z0 + 0.08, x1 + 0.02, y0 + 0.60, z1 - 0.08, TEX_WALL_PLASTER, color=accent_color)
            if sign_uv:
                self.add_atlas_panel(sign_uv, x1 + 0.032, y0 + 0.56, cz, min(z1 - z0 - 0.4, 2.8), 0.55, facing="+x", unshaded=True)
        else:
            self.add_box(x0 - 0.02, y0 + 0.48, z0 + 0.08, x0, y0 + 0.60, z1 - 0.08, TEX_WALL_PLASTER, color=accent_color)
            if sign_uv:
                self.add_atlas_panel(sign_uv, x0 - 0.032, y0 + 0.56, cz, min(z1 - z0 - 0.4, 2.8), 0.55, facing="-x", unshaded=True)

        if add_collider:
            self.add_collider(self._next_id("rc"), x0 - 0.06, x1 + 0.06, z0 - 0.06, z1 + 0.06, y0, y0 + height + 0.4)

    def add_auditorium_row(
        self,
        x0: float,
        x1: float,
        y_step: float,
        cz: float,
        seats: int = 10,
        *,
        facing_z: int = -1,
        tier_rise: float = 0.16,
        row_depth: float = 0.96,
        floor_base_y: Optional[float] = None,
        add_collider: bool = True,
    ) -> None:
        """
        Tiered auditorium seating row: solid stepped wooden platform + `seats` crimson-red
        3D padded theater seats (shared crimson + dark metal buckets).
        """
        x0, x1 = (x0, x1) if x0 <= x1 else (x1, x0)
        hd = row_depth * 0.5
        fz = -1.0 if facing_z <= 0 else 1.0
        step_bot = floor_base_y if floor_base_y is not None else max(0.0, y_step - tier_rise)
        if y_step - step_bot > 0.01:
            self.add_box(x0, step_bot, cz - hd, x1, y_step, cz + hd, TEX_FLOOR_WOOD)

        n = max(1, int(seats))
        span = x1 - x0
        seat_pitch = span / n
        seat_w = min(0.54, seat_pitch * 0.80)
        # Continuous dark-metal beam + end aisle armrests supporting the row of seats
        self.add_box(x0 + 0.10, y_step, cz - 0.06, x1 - 0.10, y_step + 0.34, cz + 0.06, TEX_METAL_DARK)
        self.add_box(x0 + 0.02, y_step + 0.34, cz - 0.18, x0 + 0.08, y_step + 0.62, cz + 0.16, TEX_METAL_DARK)
        self.add_box(x1 - 0.08, y_step + 0.34, cz - 0.18, x1 - 0.02, y_step + 0.62, cz + 0.16, TEX_METAL_DARK)
        for i in range(n):
            sx = x0 + seat_pitch * (i + 0.5)
            hsw = seat_w * 0.5
            # Padded crimson seat pan
            self.add_box(sx - hsw, y_step + 0.34, cz - 0.21, sx + hsw, y_step + 0.46, cz + 0.21, TEX_WALL_PLASTER, color=COL_CRIMSON)
            # Tall padded crimson backrest on back edge
            bz = cz - fz * 0.17
            self.add_box(sx - hsw, y_step + 0.46, bz - 0.06, sx + hsw, y_step + 0.96, bz + 0.06, TEX_WALL_PLASTER, color=COL_CRIMSON)

        if add_collider:
            self.add_collider(self._next_id("ar"), x0, x1, cz - hd, cz + hd, step_bot, y_step + 1.0)

    def add_treadmill(
        self,
        cx: float,
        y0: float,
        cz: float,
        facing_z: int = -1,
        *,
        add_collider: bool = True,
    ) -> None:
        """Commercial gym treadmill: running deck, motor hood, twin uprights, handlebars & LED console."""
        fz = -1.0 if facing_z <= 0 else 1.0
        # Running deck (0.80m wide x 1.90m long)
        self.add_box(cx - 0.40, y0, cz - 0.95, cx + 0.40, y0 + 0.18, cz + 0.95, TEX_METAL_DARK)
        # Running belt surface contrast
        self.add_box(cx - 0.28, y0 + 0.18, cz - 0.72, cx + 0.28, y0 + 0.20, cz + 0.85, TEX_METAL_DARK, color="#48505a")
        # Front motor cowling
        hz = cz + fz * 0.78
        self.add_box(cx - 0.42, y0 + 0.14, hz - 0.20, cx + 0.42, y0 + 0.38, hz + 0.20, TEX_METAL_DARK, color=COL_METAL_SILVER)
        # Twin steel upright posts + handlebars
        uz = cz + fz * 0.66
        self.add_box(cx - 0.38, y0 + 0.18, uz - 0.04, cx - 0.31, y0 + 1.32, uz + 0.04, TEX_METAL_DARK, color=COL_METAL_SILVER)
        self.add_box(cx + 0.31, y0 + 0.18, uz - 0.04, cx + 0.38, y0 + 1.32, uz + 0.04, TEX_METAL_DARK, color=COL_METAL_SILVER)
        # Side grab rails extending back toward runner
        rail_z0 = min(uz, cz + fz * 0.15)
        rail_z1 = max(uz, cz + fz * 0.15)
        self.add_box(cx - 0.38, y0 + 0.98, rail_z0, cx - 0.32, y0 + 1.04, rail_z1, TEX_METAL_DARK)
        self.add_box(cx + 0.32, y0 + 0.98, rail_z0, cx + 0.38, y0 + 1.04, rail_z1, TEX_METAL_DARK)
        # Digital console head + glowing readout
        self.add_box(cx - 0.40, y0 + 1.24, uz - 0.12, cx + 0.40, y0 + 1.46, uz + 0.12, TEX_METAL_DARK)
        self.add_box(cx - 0.28, y0 + 1.30, uz - fz * 0.13, cx + 0.28, y0 + 1.43, uz - fz * 0.11, "", color=COL_SCREEN_GLOW, unshaded=True)
        if add_collider:
            self.add_collider(self._next_id("tm"), cx - 0.44, cx + 0.44, cz - 0.98, cz + 0.98, y0, y0 + 1.5)

    def add_banquet_table(
        self,
        cx: float,
        y0: float,
        cz: float,
        *,
        radius: float = 0.80,
        chairs: int = 4,
        add_collider: bool = True,
    ) -> None:
        """Hospitality round white-cloth banquet table + 4 crimson cushioned chairs + dinnerware."""
        # Draped crisp white linen tablecloth cylinder
        self.add_cylinder(cx, y0 + 0.38, cz, radius, radius + 0.04, 0.76, TEX_WALL_PLASTER, color=COL_LINEN, segments=12)
        # Crimson decorative table overlay runner & centerpiece floral accent
        self.add_cylinder(cx, y0 + 0.768, cz, radius * 0.46, radius * 0.46, 0.014, TEX_WALL_PLASTER, color=COL_CRIMSON, segments=12)
        self.add_cylinder(cx, y0 + 0.86, cz, 0.055, 0.075, 0.18, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK, segments=8)
        self.add_cutout_card(cx, y0 + 1.00, cz, (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 0.28, 0.24, uv=UV_INDOOR_LEAF, prefix="btf")
        self.add_cutout_card(cx, y0 + 1.00, cz, (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), 0.28, 0.24, uv=UV_INDOOR_LEAF, prefix="btf")
        # 4 fine-dining porcelain plates & glassware settings + crimson chairs
        off = radius + 0.25
        plate_r = radius * 0.68
        chair_spots = [
            (cx, cz - off, "+z", 0.0, -1.0),
            (cx, cz + off, "-z", 0.0, 1.0),
            (cx - off, cz, "+x", -1.0, 0.0),
            (cx + off, cz, "-x", 1.0, 0.0),
        ]
        for i in range(min(chairs, len(chair_spots))):
            chx, chz, face, dx, dz = chair_spots[i]
            # White porcelain plate + delicate crystal goblet
            px = cx + dx * plate_r
            pz = cz + dz * plate_r
            self.add_cylinder(px, y0 + 0.772, pz, 0.135, 0.115, 0.016, TEX_WALL_PLASTER, color=COL_WHITE, segments=10)
            gx = px - dz * 0.14
            gz = pz + dx * 0.14
            self.add_cylinder(gx, y0 + 0.83, gz, 0.036, 0.024, 0.12, "", color=COL_GLASS_TINT, segments=6, transparent=True, opacity=0.55)
            # Warm crimson hospitality chair
            self._add_chair(chx, y0, chz, facing=face, seat_color=COL_CRIMSON, wood_seat=False)
        if add_collider:
            r_col = radius + 0.42
            self.add_collider(self._next_id("bt"), cx - r_col, cx + r_col, cz - r_col, cz + r_col, y0, y0 + 1.1)

    def add_hotel_bed(
        self,
        cx: float,
        y0: float,
        cz: float,
        width: float = 1.8,
        length: float = 2.1,
        *,
        head_facing: str = "+z",
        add_collider: bool = True,
    ) -> None:
        """5-star hotel practice bed: dark wood headboard, crisp white mattress, pillows, runner & 2 nightstands."""
        hw = width * 0.5
        hl = length * 0.5
        # Bed frame + headboard (default: headboard at -Z, bed extends toward +Z)
        if head_facing in ("+z", "-z"):
            s = 1.0 if head_facing == "+z" else -1.0  # direction from head toward foot
            hz = cz - s * (hl - 0.06)
            self.add_box(cx - hw - 0.55, y0, hz - 0.06, cx + hw + 0.55, y0 + 1.28, hz + 0.06, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
            self.add_box(cx - hw - 0.05, y0, cz - hl, cx + hw + 0.05, y0 + 0.30, cz + hl, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
            self.add_box(cx - hw, y0 + 0.30, cz - hl + 0.08, cx + hw, y0 + 0.58, cz + hl - 0.04, TEX_WALL_PLASTER, color=COL_LINEN)
            # 2 crisp pillows
            pz = cz - s * (hl - 0.34)
            self.add_box(cx - hw + 0.14, y0 + 0.58, pz - 0.18, cx - 0.06, y0 + 0.72, pz + 0.18, TEX_WALL_PLASTER, color=COL_WHITE)
            self.add_box(cx + 0.06, y0 + 0.58, pz - 0.18, cx + hw - 0.14, y0 + 0.72, pz + 0.18, TEX_WALL_PLASTER, color=COL_WHITE)
            # Decorative navy hotel bed runner across foot
            rz = cz + s * (hl - 0.42)
            self.add_box(cx - hw - 0.02, y0 + 0.57, rz - 0.24, cx + hw + 0.02, y0 + 0.60, rz + 0.24, TEX_WALL_PLASTER, color=COL_NAVY)
            # 2 flanking nightstands + warm lamps
            for side in (-1.0, 1.0):
                nx = cx + side * (hw + 0.34)
                nz = cz - s * (hl - 0.26)
                self.add_box(nx - 0.22, y0, nz - 0.22, nx + 0.22, y0 + 0.52, nz + 0.22, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
                self.add_cylinder(nx, y0 + 0.68, nz, 0.10, 0.12, 0.22, "", color=COL_LINEN, segments=8, unshaded=True)
            if add_collider:
                self.add_collider(self._next_id("hb"), cx - hw - 0.58, cx + hw + 0.58, cz - hl, cz + hl, y0, y0 + 1.2)
        else:
            s = 1.0 if head_facing == "+x" else -1.0
            hx = cx - s * (hl - 0.06)
            self.add_box(hx - 0.06, y0, cz - hw - 0.55, hx + 0.06, y0 + 1.28, cz + hw + 0.55, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
            self.add_box(cx - hl, y0, cz - hw - 0.05, cx + hl, y0 + 0.30, cz + hw + 0.05, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
            self.add_box(cx - hl + 0.08, y0 + 0.30, cz - hw, cx + hl - 0.04, y0 + 0.58, cz + hw, TEX_WALL_PLASTER, color=COL_LINEN)
            px = cx - s * (hl - 0.34)
            self.add_box(px - 0.18, y0 + 0.58, cz - hw + 0.14, px + 0.18, y0 + 0.72, cz - 0.06, TEX_WALL_PLASTER, color=COL_WHITE)
            self.add_box(px - 0.18, y0 + 0.58, cz + 0.06, px + 0.18, y0 + 0.72, cz + hw - 0.14, TEX_WALL_PLASTER, color=COL_WHITE)
            rx = cx + s * (hl - 0.42)
            self.add_box(rx - 0.24, y0 + 0.57, cz - hw - 0.02, rx + 0.24, y0 + 0.60, cz + hw + 0.02, TEX_WALL_PLASTER, color=COL_NAVY)
            for side in (-1.0, 1.0):
                nz = cz + side * (hw + 0.34)
                nx = cx - s * (hl - 0.26)
                self.add_box(nx - 0.22, y0, nz - 0.22, nx + 0.22, y0 + 0.52, nz + 0.22, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
                self.add_cylinder(nx, y0 + 0.68, nz, 0.10, 0.12, 0.22, "", color=COL_LINEN, segments=8, unshaded=True)
            if add_collider:
                self.add_collider(self._next_id("hb"), cx - hl, cx + hl, cz - hw - 0.58, cz + hw + 0.58, y0, y0 + 1.2)

    def add_bunk_bed(
        self,
        cx: float,
        y0: float,
        cz: float,
        *,
        axis: str = "x",
        length: float = 1.98,
        width: float = 0.94,
        height: float = 1.88,
        blanket_color: str = COL_NAVY,
        blanket_color_top: Optional[str] = None,
        add_collider: bool = True,
    ) -> None:
        """Authentic DNTU KTX 2-tier steel bunk bed with mattresses, pillows, folded blankets & ladder."""
        hl = length * 0.5
        hw = width * 0.5
        p = 0.045
        y_low = y0 + 0.38
        y_hi = y0 + 1.32
        b_cols = (blanket_color, blanket_color_top or COL_TEAL)

        if axis == "x":
            dx, dz = hl, hw
            # 4 steel corner posts
            for sx in (-dx + p * 0.5, dx - p * 0.5):
                for sz in (-dz + p * 0.5, dz - p * 0.5):
                    self.add_box(cx + sx - p * 0.5, y0, cz + sz - p * 0.5, cx + sx + p * 0.5, y0 + height, cz + sz + p * 0.5, TEX_METAL_DARK, color=COL_NAVY)
            # Lower & upper frames + mattresses + pillows + folded colorful student blankets
            for idx, yb in enumerate((y_low, y_hi)):
                self.add_box(cx - dx, yb - 0.05, cz - dz, cx + dx, yb, cz + dz, TEX_METAL_DARK, color=COL_NAVY)
                self.add_box(cx - dx + 0.05, yb, cz - dz + 0.05, cx + dx - 0.05, yb + 0.13, cz + dz - 0.05, TEX_WALL_PLASTER, color=COL_LINEN)
                self.add_box(cx - dx + 0.09, yb + 0.13, cz - dz + 0.14, cx - dx + 0.42, yb + 0.24, cz + dz - 0.14, TEX_WALL_PLASTER, color=COL_WHITE)
                self.add_box(cx + dx - 0.72, yb + 0.13, cz - dz + 0.06, cx + dx - 0.08, yb + 0.21, cz + dz - 0.06, TEX_WALL_PLASTER, color=b_cols[idx])
            # Upper safety rails
            self.add_box(cx - dx + 0.42, y_hi + 0.22, cz + dz - 0.04, cx + dx - 0.04, y_hi + 0.26, cz + dz, TEX_METAL_DARK, color=COL_NAVY)
            self.add_box(cx - dx + 0.04, y_hi + 0.22, cz - dz, cx + dx - 0.04, y_hi + 0.26, cz - dz + 0.04, TEX_METAL_DARK, color=COL_NAVY)
            # Side climbing ladder on front +Z face
            lx0, lx1 = cx - dx + 0.08, cx - dx + 0.42
            self.add_box(lx0, y0, cz + dz, lx0 + 0.03, y_hi + 0.26, cz + dz + 0.04, TEX_METAL_DARK, color=COL_METAL_SILVER)
            self.add_box(lx1 - 0.03, y0, cz + dz, lx1, y_hi + 0.26, cz + dz + 0.04, TEX_METAL_DARK, color=COL_METAL_SILVER)
            for ry in (0.35, 0.65, 0.95, 1.25):
                self.add_box(lx0, y0 + ry, cz + dz, lx1, y0 + ry + 0.03, cz + dz + 0.04, TEX_METAL_DARK, color=COL_METAL_SILVER)
            if add_collider:
                self.add_collider(self._next_id("bb"), cx - dx, cx + dx, cz - dz, cz + dz + 0.06, y0, y0 + height)
        else:
            dx, dz = hw, hl
            for sx in (-dx + p * 0.5, dx - p * 0.5):
                for sz in (-dz + p * 0.5, dz - p * 0.5):
                    self.add_box(cx + sx - p * 0.5, y0, cz + sz - p * 0.5, cx + sx + p * 0.5, y0 + height, cz + sz + p * 0.5, TEX_METAL_DARK, color=COL_NAVY)
            for idx, yb in enumerate((y_low, y_hi)):
                self.add_box(cx - dx, yb - 0.05, cz - dz, cx + dx, yb, cz + dz, TEX_METAL_DARK, color=COL_NAVY)
                self.add_box(cx - dx + 0.05, yb, cz - dz + 0.05, cx + dx - 0.05, yb + 0.13, cz + dz - 0.05, TEX_WALL_PLASTER, color=COL_LINEN)
                self.add_box(cx - dx + 0.14, yb + 0.13, cz - dz + 0.09, cx + dx - 0.14, yb + 0.24, cz - dz + 0.42, TEX_WALL_PLASTER, color=COL_WHITE)
                self.add_box(cx - dx + 0.06, yb + 0.13, cz + dz - 0.72, cx + dx - 0.06, yb + 0.21, cz + dz - 0.08, TEX_WALL_PLASTER, color=b_cols[idx])
            self.add_box(cx + dx - 0.04, y_hi + 0.22, cz - dz + 0.42, cx + dx, y_hi + 0.26, cz + dz - 0.04, TEX_METAL_DARK, color=COL_NAVY)
            self.add_box(cx - dx, y_hi + 0.22, cz - dz + 0.04, cx - dx + 0.04, y_hi + 0.26, cz + dz - 0.04, TEX_METAL_DARK, color=COL_NAVY)
            lz0, lz1 = cz - dz + 0.08, cz - dz + 0.42
            self.add_box(cx + dx, y0, lz0, cx + dx + 0.04, y_hi + 0.26, lz0 + 0.03, TEX_METAL_DARK, color=COL_METAL_SILVER)
            self.add_box(cx + dx, y0, lz1 - 0.03, cx + dx + 0.04, y_hi + 0.26, lz1, TEX_METAL_DARK, color=COL_METAL_SILVER)
            for ry in (0.35, 0.65, 0.95, 1.25):
                self.add_box(cx + dx, y0 + ry, lz0, cx + dx + 0.04, y0 + ry + 0.03, lz1, TEX_METAL_DARK, color=COL_METAL_SILVER)
            if add_collider:
                self.add_collider(self._next_id("bb"), cx - dx, cx + dx + 0.06, cz - dz, cz + dz, y0, y0 + height)

    def add_interior_staircase(
        self,
        stair_id: str,
        min_x: float,
        max_x: float,
        min_z: float,
        max_z: float,
        y0: float,
        y1: float,
        axis: str,
        direction: int,
        source_floor_id: str,
        target_floor_id: str,
        *,
        display_name: str = "Cầu thang nội bộ",
        steps: int = 18,
        add_side_colliders: bool = True,
        tread_tex: str = TEX_FLOOR_GRANITE,
        rail_tex: str = TEX_METAL_DARK,
        wood_handrail: bool = True,
    ) -> None:
        """
        Builds a solid 3D stepped architectural interior staircase + continuous sloped soffit +
        steel/wood handrails + side guardrail colliders + walkable `TourStairSpec` ramp!

        - `axis`: `'x'` or `'z'`
        - `direction`: `1` (rises from min -> max along axis) or `-1` (rises from max -> min)
        - For 2-story interiors inside ONE chunk, pass `source_floor_id = target_floor_id = self.floor_id`.
        """
        x0, x1 = (min_x, max_x) if min_x <= max_x else (max_x, min_x)
        z0, z1 = (min_z, max_z) if min_z <= max_z else (max_z, min_z)
        d = 1 if direction >= 0 else -1
        n = max(4, int(steps))
        dy = (y1 - y0) / n

        # 1. Structural sloped soffit slab underneath all steps (offset -0.02m to prevent corner Z-fighting)
        self.add_ramp(x0, x1, z0, z1, y0 - 0.02, y1 - 0.02, axis, d, TEX_WALL_PLASTER, thickness=0.22)

        # 2. Crisp individual 3D steps + subtle dark nosing stripe
        if axis == "z":
            span = z1 - z0
            dz = span / n
            for i in range(n):
                sy_top = y0 + (i + 1) * dy
                sy_bot = max(y0, sy_top - dy - 0.04)
                if d == 1:
                    sz0 = z0 + i * dz
                    sz1 = z0 + (i + 1) * dz + 0.02
                else:
                    sz1 = z1 - i * dz
                    sz0 = z1 - (i + 1) * dz - 0.02
                self.add_box(x0 + 0.04, sy_bot, sz0, x1 - 0.04, sy_top, sz1, tread_tex, tile_size=(1.2, 1.2))
            # Side sloped handrails along x0 and x1
            rail_top_tex = TEX_WOOD_FURNITURE if wood_handrail else rail_tex
            for rx0, rx1 in [(x0, x0 + 0.07), (x1 - 0.07, x1)]:
                self.add_ramp(rx0, rx1, z0, z1, y0 + 0.94, y1 + 0.94, "z", d, rail_top_tex, thickness=0.06, color=COL_WOOD_DARK if wood_handrail else COL_WHITE)
                self.add_ramp(rx0 + 0.015, rx1 - 0.015, z0, z1, y0 + 0.50, y1 + 0.50, "z", d, rail_tex, thickness=0.03)
                for p in range(5):
                    t = p / 4.0
                    pz = z0 + t * span if d == 1 else z1 - t * span
                    py = y0 + t * (y1 - y0)
                    self.add_box(rx0 + 0.01, py, pz - 0.025, rx1 - 0.01, py + 0.94, pz + 0.025, rail_tex)
            side_cols = []
            if add_side_colliders:
                side_cols = [
                    {"id": f"{stair_id}_rl", "minX": n3(x0 - 0.08), "maxX": n3(x0 + 0.06), "minY": n3(y0), "maxY": n3(y1 + 1.2), "minZ": n3(z0), "maxZ": n3(z1)},
                    {"id": f"{stair_id}_rr", "minX": n3(x1 - 0.06), "maxX": n3(x1 + 0.08), "minY": n3(y0), "maxY": n3(y1 + 1.2), "minZ": n3(z0), "maxZ": n3(z1)},
                ]
        else:
            span = x1 - x0
            dx = span / n
            for i in range(n):
                sy_top = y0 + (i + 1) * dy
                sy_bot = max(y0, sy_top - dy - 0.04)
                if d == 1:
                    sx0 = x0 + i * dx
                    sx1 = x0 + (i + 1) * dx + 0.02
                else:
                    sx1 = x1 - i * dx
                    sx0 = x1 - (i + 1) * dx - 0.02
                self.add_box(sx0, sy_bot, z0 + 0.04, sx1, sy_top, z1 - 0.04, tread_tex, tile_size=(1.2, 1.2))
            rail_top_tex = TEX_WOOD_FURNITURE if wood_handrail else rail_tex
            for rz0, rz1 in [(z0, z0 + 0.07), (z1 - 0.07, z1)]:
                self.add_ramp(x0, x1, rz0, rz1, y0 + 0.94, y1 + 0.94, "x", d, rail_top_tex, thickness=0.06, color=COL_WOOD_DARK if wood_handrail else COL_WHITE)
                self.add_ramp(x0, x1, rz0 + 0.015, rz1 - 0.015, y0 + 0.50, y1 + 0.50, "x", d, rail_tex, thickness=0.03)
                for p in range(5):
                    t = p / 4.0
                    px = x0 + t * span if d == 1 else x1 - t * span
                    py = y0 + t * (y1 - y0)
                    self.add_box(px - 0.025, py, rz0 + 0.01, px + 0.025, py + 0.94, rz1 - 0.01, rail_tex)
            side_cols = []
            if add_side_colliders:
                side_cols = [
                    {"id": f"{stair_id}_rl", "minX": n3(x0), "maxX": n3(x1), "minY": n3(y0), "maxY": n3(y1 + 1.2), "minZ": n3(z0 - 0.08), "maxZ": n3(z0 + 0.06)},
                    {"id": f"{stair_id}_rr", "minX": n3(x0), "maxX": n3(x1), "minY": n3(y0), "maxY": n3(y1 + 1.2), "minZ": n3(z1 - 0.06), "maxZ": n3(z1 + 0.08)},
                ]

        # 3. Walkable `TourStairSpec` ramp for CollisionWorld
        stair_spec: Dict[str, Any] = {
            "id": stair_id,
            "folderName": stair_id,
            "displayName": display_name,
            "minX": n3(x0),
            "maxX": n3(x1),
            "minZ": n3(z0),
            "maxZ": n3(z1),
            "yStart": n3(y0),
            "yEnd": n3(y1),
            "axis": axis,
            "direction": d,
            "sourceFloorId": source_floor_id,
            "targetFloorId": target_floor_id,
            "colliders": side_cols,
        }
        self.stairs.append(stair_spec)

    # ------------------------------------------------------------------
    # Additional Studio-Quality Props (for both Wave 1 & Wave 2)
    # ------------------------------------------------------------------

    def add_potted_plant(self, cx: float, y0: float, cz: float, *, scale: float = 1.0) -> None:
        """Photorealistic indoor potted ficus/tropical plant using volumetric alpha-tested foliage cards."""
        s = scale
        # Tapered matte ceramic/terracotta planter + upper collar lip + dark potting soil disc
        self.add_cylinder(cx, y0 + 0.22 * s, cz, 0.22 * s, 0.15 * s, 0.44 * s, TEX_WALL_PLASTER, color=COL_TERRACOTTA, segments=10)
        self.add_cylinder(cx, y0 + 0.44 * s, cz, 0.235 * s, 0.225 * s, 0.045 * s, TEX_WALL_PLASTER, color=COL_TERRACOTTA, segments=10)
        self.add_cylinder(cx, y0 + 0.43 * s, cz, 0.195 * s, 0.195 * s, 0.02 * s, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK, segments=8)
        # Main woody stem + twin forked branches
        self.add_cylinder(cx, y0 + 0.66 * s, cz, 0.032 * s, 0.048 * s, 0.46 * s, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK, segments=6)
        self.add_cylinder(cx - 0.09 * s, y0 + 0.80 * s, cz + 0.04 * s, 0.018 * s, 0.026 * s, 0.26 * s, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK, segments=5, rotation=(0.08, 0.0, 0.48))
        self.add_cylinder(cx + 0.09 * s, y0 + 0.82 * s, cz - 0.05 * s, 0.018 * s, 0.026 * s, 0.26 * s, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK, segments=5, rotation=(-0.08, 0.0, -0.46))
        # 5 multi-angled volumetric leafy foliage cutout cards (3 vertical star planes + 2 tilted crown domes)
        crown_y = y0 + 1.00 * s
        for idx, deg in enumerate((12.0, 72.0, 132.0)):
            rad = math.radians(deg)
            rx, rz = math.cos(rad), math.sin(rad)
            cw = (0.76 + (idx % 2) * 0.06) * s
            ch = (0.72 + ((idx + 1) % 2) * 0.06) * s
            self.add_cutout_card(
                cx + rx * 0.03 * s,
                crown_y + (idx - 1) * 0.04 * s,
                cz + rz * 0.03 * s,
                (rx, 0.0, rz),
                (0.0, 1.0, 0.0),
                cw,
                ch,
                uv=UV_INDOOR_LEAF,
                prefix="plt",
            )
        # 2 angled upper-canopy cards for full 3D depth from elevated/close camera angles
        self.add_cutout_card(cx, crown_y + 0.18 * s, cz, (0.94, 0.34, 0.0), (-0.34, 0.94, 0.0), 0.64 * s, 0.56 * s, uv=UV_INDOOR_LEAF, prefix="plt")
        self.add_cutout_card(cx, crown_y + 0.14 * s, cz, (0.0, 0.34, 0.94), (0.0, 0.94, -0.34), 0.64 * s, 0.56 * s, uv=UV_INDOOR_LEAF, prefix="plt")

    def add_bench_or_sofa(
        self,
        cx: float,
        y0: float,
        cz: float,
        length: float = 2.0,
        facing: str = "+z",
        *,
        style: str = "sofa",
        color: str = COL_NAVY,
        add_collider: bool = True,
    ) -> None:
        """Modern lobby lounge sofa or waiting bench with sleek slender legs (zero clunky black plinth)."""
        hl = length * 0.5
        depth = 0.78 if style == "sofa" else 0.52
        hd = depth * 0.5
        tex = TEX_WALL_PLASTER if style == "sofa" else TEX_WOOD_FURNITURE
        col = color if style == "sofa" else COL_WHITE
        leg = 0.045

        if facing in ("+z", "-z"):
            s = 1.0 if facing == "+z" else -1.0
            # 4 sleek dark-metal corner legs + slim under-seat apron
            for lx in (cx - hl + 0.08, cx + hl - 0.08):
                for lz in (cz - hd + 0.08, cz + hd - 0.08):
                    self.add_box(lx - leg * 0.5, y0, lz - leg * 0.5, lx + leg * 0.5, y0 + 0.16, lz + leg * 0.5, TEX_METAL_DARK)
            self.add_box(cx - hl + 0.04, y0 + 0.14, cz - hd + 0.04, cx + hl - 0.04, y0 + 0.19, cz + hd - 0.04, TEX_METAL_DARK)
            self.add_box(cx - hl, y0 + 0.19, cz - hd, cx + hl, y0 + 0.44, cz + hd, tex, color=col)
            if style == "sofa":
                bz = cz - s * (hd - 0.10)
                self.add_box(cx - hl, y0 + 0.44, bz - 0.10, cx + hl, y0 + 0.86, bz + 0.10, tex, color=col)
                self.add_box(cx - hl, y0 + 0.44, cz - hd, cx - hl + 0.14, y0 + 0.66, cz + hd, tex, color=col)
                self.add_box(cx + hl - 0.14, y0 + 0.44, cz - hd, cx + hl, y0 + 0.66, cz + hd, tex, color=col)
            if add_collider:
                self.add_collider(self._next_id("sf"), cx - hl, cx + hl, cz - hd, cz + hd, y0, y0 + 0.9)
        else:
            s = 1.0 if facing == "+x" else -1.0
            for lx in (cx - hd + 0.08, cx + hd - 0.08):
                for lz in (cz - hl + 0.08, cz + hl - 0.08):
                    self.add_box(lx - leg * 0.5, y0, lz - leg * 0.5, lx + leg * 0.5, y0 + 0.16, lz + leg * 0.5, TEX_METAL_DARK)
            self.add_box(cx - hd + 0.04, y0 + 0.14, cz - hl + 0.04, cx + hd - 0.04, y0 + 0.19, cz + hl - 0.04, TEX_METAL_DARK)
            self.add_box(cx - hd, y0 + 0.19, cz - hl, cx + hd, y0 + 0.44, cz + hl, tex, color=col)
            if style == "sofa":
                bx = cx - s * (hd - 0.10)
                self.add_box(bx - 0.10, y0 + 0.44, cz - hl, bx + 0.10, y0 + 0.86, cz + hl, tex, color=col)
                self.add_box(cx - hd, y0 + 0.44, cz - hl, cx + hd, y0 + 0.66, cz - hl + 0.14, tex, color=col)
                self.add_box(cx - hd, y0 + 0.44, cz + hl - 0.14, cx + hd, y0 + 0.66, cz + hl, tex, color=col)
            if add_collider:
                self.add_collider(self._next_id("sf"), cx - hd, cx + hd, cz - hl, cz + hl, y0, y0 + 0.9)

    def add_podium(self, cx: float, y0: float, cz: float, *, add_collider: bool = True) -> None:
        """Wooden university lecture / auditorium speaking podium."""
        self.add_box(cx - 0.42, y0, cz - 0.30, cx + 0.42, y0 + 0.08, cz + 0.30, TEX_METAL_DARK)
        self.add_box(cx - 0.34, y0 + 0.08, cz - 0.24, cx + 0.34, y0 + 1.08, cz + 0.24, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
        self.add_box(cx - 0.44, y0 + 1.08, cz - 0.32, cx + 0.44, y0 + 1.15, cz + 0.32, TEX_WOOD_FURNITURE)
        if add_collider:
            self.add_collider(self._next_id("pd"), cx - 0.46, cx + 0.46, cz - 0.34, cz + 0.34, y0, y0 + 1.2)

    def add_locker_bank(
        self,
        cx: float,
        y0: float,
        cz: float,
        count: int = 4,
        facing: str = "+z",
        *,
        unit_w: float = 0.50,
        depth: float = 0.50,
        height: float = 1.85,
        color: str = COL_METAL_SILVER,
        add_collider: bool = True,
    ) -> None:
        """Row of tall personal steel KTX lockers / lab storage cabinets."""
        total_w = count * unit_w
        hw = total_w * 0.5
        hd = depth * 0.5
        if facing in ("+z", "-z"):
            s = 1.0 if facing == "+z" else -1.0
            self.add_box(cx - hw, y0, cz - hd, cx + hw, y0 + height, cz + hd, TEX_METAL_DARK, color=color)
            # Crisp door divider seams + handles
            for i in range(1, count):
                dx = cx - hw + i * unit_w
                self.add_box(dx - 0.012, y0 + 0.04, cz + s * hd, dx + 0.012, y0 + height - 0.04, cz + s * (hd + 0.015), TEX_METAL_DARK)
            for i in range(count):
                hx = cx - hw + (i + 0.8) * unit_w
                self.add_box(hx - 0.015, y0 + 0.95, cz + s * hd, hx + 0.015, y0 + 1.12, cz + s * (hd + 0.03), TEX_METAL_DARK)
            if add_collider:
                self.add_collider(self._next_id("lk"), cx - hw, cx + hw, cz - hd, cz + hd, y0, y0 + height)
        else:
            s = 1.0 if facing == "+x" else -1.0
            self.add_box(cx - hd, y0, cz - hw, cx + hd, y0 + height, cz + hw, TEX_METAL_DARK, color=color)
            for i in range(1, count):
                dz = cz - hw + i * unit_w
                self.add_box(cx + s * hd, y0 + 0.04, dz - 0.012, cx + s * (hd + 0.015), y0 + height - 0.04, dz + 0.012, TEX_METAL_DARK)
            for i in range(count):
                hz = cz - hw + (i + 0.8) * unit_w
                self.add_box(cx + s * hd, y0 + 0.95, hz - 0.015, cx + s * (hd + 0.03), y0 + 1.12, hz + 0.015, TEX_METAL_DARK)
            if add_collider:
                self.add_collider(self._next_id("lk"), cx - hd, cx + hd, cz - hw, cz + hw, y0, y0 + height)

    # ------------------------------------------------------------------
    # Budget Estimator & Chunk/Stub Export
    # ------------------------------------------------------------------

    def export_chunk_and_stub(self, chunk_url: str) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        """
        Exports `(chunk_payload, manifest_floor_stub)` matching `TourFloorChunkPayload`
        and `TourFloorSpec` (`apps/web/src/tour/tour-types.ts`).
        """
        if not self.rooms:
            raise ValueError(f"InteriorChunkBuilder {self.floor_id!r} has no rooms defined")

        if self._staging_meshes:
            self.rooms[0]["meshes"].extend(self._staging_meshes)
            self._staging_meshes.clear()
        if self._staging_cutouts:
            self.rooms[0]["cutouts"].extend(self._staging_cutouts)
            self._staging_cutouts.clear()

        chunk_payload: Dict[str, Any] = {
            "rooms": self.rooms,
            "stairs": self.stairs,
            "colliders": self.colliders,
            "portals": self.portals,
            "animatedDoors": self.animated_doors,
            "mirrors": self.mirrors,
        }

        stub_rooms: List[Dict[str, Any]] = []
        for r in self.rooms:
            stub_rooms.append(
                {
                    "id": r["id"],
                    "folderName": r["folderName"],
                    "displayName": r["displayName"],
                    "bounds": r["bounds"],
                    "status": r["status"],
                    "mainPhoto": r["mainPhoto"],
                    "spawn": r["spawn"],
                    "meshes": [],
                    "cutouts": [],
                    "colliders": [],
                }
            )

        manifest_floor_stub: Dict[str, Any] = {
            "id": self.floor_id,
            "folderName": self.folder_name,
            "displayName": self.display_name,
            "elevationY": n3(self.elevation_y),
            "ceilingHeight": n3(self.ceiling_height),
            "slabThickness": 0.2,
            "skyColor": self.sky_color,
            "exterior": False,
            "groupLabel": self.group_label,
            "dataUrl": chunk_url,
            "walkSpeed": n3(self.walk_speed),
            "sprintSpeed": n3(self.sprint_speed),
            "cameraFar": n3(self.camera_far),
            "fogColor": None,
            "spawn": self.floor_spawn or dict(self.rooms[0]["spawn"]),
            "rooms": stub_rooms,
            "stairs": [],
            "colliders": [],
        }
        return chunk_payload, manifest_floor_stub

    def estimate_budget(self, chunk_url: str) -> Dict[str, Any]:
        """Computes exact JSON size, draw call buckets, and triangle count estimate."""
        chunk, _ = self.export_chunk_and_stub(chunk_url)
        raw_json = json.dumps(chunk, ensure_ascii=False, separators=(",", ":")).encode("utf-8")

        buckets: Set[str] = set()
        tris = 0
        mesh_count = 0
        mirror_count = len(self.mirrors)

        def tally_mesh(m: Dict[str, Any], room_atlas: Optional[str]) -> None:
            nonlocal tris, mesh_count
            mesh_count += 1
            kind = m["kind"]
            if kind == "box":
                hidden = len(m.get("hiddenFaces") or [])
                tris += max(0, 6 - hidden) * 2
            elif kind == "quad":
                tris += 2
            elif kind == "ramp":
                tris += 12
            elif kind == "cylinder":
                segs = int(m.get("radialSegments", 12))
                tris += segs * (2 if m.get("openEnded") else 4)
            elif kind == "plane":
                tris += 2

            tex = m.get("texture")
            transparent = bool(m.get("transparent")) or float(m.get("opacity", 1.0)) < 0.99
            explicit_no_tex = tex == "" or (tex is None and transparent and "uv" not in m)
            if explicit_no_tex:
                tex_key = "notex"
            elif isinstance(tex, str) and len(tex) > 0:
                mode = "tile" if ("tileSize" in m or "repeat" in m) else "photo"
                tex_key = f"{mode}:{tex}"
            elif room_atlas:
                tex_key = f"atlas:{room_atlas}"
            else:
                tex_key = "notex"

            bkey = "|".join(
                [
                    tex_key,
                    str(m.get("color", "#ffffff")).lower(),
                    "2s" if m.get("doubleSide") else "1s",
                    "tr" if transparent else "op",
                    f"{float(m.get('opacity', 1.0)):.2f}",
                    "fg" if m.get("fog", True) else "nfg",
                ]
            )
            buckets.add(bkey)

        for r in self.rooms:
            atlas = r.get("atlas")
            mirror_count += len(r.get("mirrors") or [])
            for m in r.get("meshes", []):
                tally_mesh(m, atlas)
            for c in r.get("cutouts", []):
                tris += 2
                buckets.add(f"cutout:{c.get('texture', '')}")
        for st in self.stairs:
            for m in st.get("meshes") or []:
                tally_mesh(m, st.get("atlas"))

        return {
            "floor_id": self.floor_id,
            "rooms": len(self.rooms),
            "meshes": mesh_count,
            "draw_calls_est": len(buckets) + mirror_count,
            "triangles_est": tris + mirror_count * 2,
            "json_bytes": len(raw_json),
            "json_kb": round(len(raw_json) / 1024.0, 2),
        }
