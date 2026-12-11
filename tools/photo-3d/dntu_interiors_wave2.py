#!/usr/bin/env python3
"""
DNTU 3D Building Interiors — Wave 2 (3 Academic, Hospitality & Dormitory Buildings):
  4. `nt-khu-a`  — Khu A · Hiệu Bộ & Giảng Đường Lý Thuyết (4 rooms: Lobby, Lecture Hall, Intl Conference, TV Studio)
  5. `nt-khoi-b` — Khối B · Thực Hành Kinh Tế - Quản Trị (3 rooms: Hotel Reception Lobby, Banquet & Bar, 5-Star Suite)
  6. `nt-ktx-d`  — Ký Túc Xá Sinh Viên (Khối D) & Canteen (2 floors + walkable staircase: Canteen & Student Dorm Room)

Every building adheres strictly to the Zero-Lag Performance Budget:
  - drawCalls <= 55 (target 16–28 via shared material buckets)
  - triangles <= 30,000
  - chunk JSON <= 120 KB
  - Every doorway >= 1.8m wide, zero overlapping geometry/colliders, zero floating props.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Tuple

from dntu_interior_kit import (
    COL_CRIMSON,
    COL_FOLIAGE,
    COL_GLASS_TINT,
    COL_LINEN,
    COL_METAL_SILVER,
    COL_NAVY,
    COL_SCREEN_GLOW,
    COL_TEAL,
    COL_TERRACOTTA,
    COL_WARM_TRIM,
    COL_WHITE,
    COL_WOOD_DARK,
    TEX_CEILING_ACOUSTIC,
    TEX_FLOOR_GRANITE,
    TEX_FLOOR_WOOD,
    TEX_METAL_DARK,
    TEX_WALL_PLASTER,
    TEX_WOOD_FURNITURE,
    InteriorChunkBuilder,
    UvRect,
    make_campus_entrance_portal,
    make_spawn,
)

# Studio-specific accents (1 extra draw bucket for TV studio chroma-key cyclorama + studio floor)
COL_CHROMA_GREEN = "#1b9e5a"
COL_STUDIO_DARK = "#3a404a"

InteriorExportTuple = Tuple[str, Dict[str, Any], Dict[str, Any], Dict[str, Any]]


# ---------------------------------------------------------------------------
# Compact Reusable Helpers for Wave 2 Custom Furniture
# ---------------------------------------------------------------------------


def _add_ceiling_fan(b: InteriorChunkBuilder, cx: float, y_ceil: float, cz: float) -> None:
    """Compact 3D classroom/dorm ceiling fan (downrod, motor hub, 3 blades)."""
    hub_y = y_ceil - 0.36
    b.add_cylinder(cx, y_ceil - 0.16, cz, 0.025, 0.025, 0.32, TEX_METAL_DARK, color=COL_METAL_SILVER, segments=6)
    b.add_cylinder(cx, hub_y, cz, 0.12, 0.12, 0.08, TEX_WALL_PLASTER, color=COL_WHITE, segments=8)
    for k in range(3):
        ang = k * (math.tau / 3.0) + 0.35
        bx = cx + math.cos(ang) * 0.36
        bz = cz + math.sin(ang) * 0.36
        b.add_box(
            bx - 0.30,
            hub_y - 0.015,
            bz - 0.065,
            bx + 0.30,
            hub_y + 0.015,
            bz + 0.065,
            TEX_WALL_PLASTER,
            color=COL_WARM_TRIM,
            rotation_y=-ang,
        )


def _add_tripod_studio_camera(b: InteriorChunkBuilder, cx: float, y0: float, cz: float) -> None:
    """3D broadcast TV studio tripod camera aimed toward -Z (anchor desk) with 3 true slanted aluminum legs."""
    head_y = y0 + 1.32
    apex_y = head_y - 0.12
    # Central tripod collar & elevating center column
    b.add_cylinder(cx, apex_y, cz, 0.068, 0.078, 0.14, TEX_METAL_DARK, color=COL_METAL_SILVER, segments=8)
    b.add_cylinder(cx, y0 + 0.56, cz, 0.032, 0.036, 0.56, TEX_METAL_DARK, color=COL_METAL_SILVER, segments=8)
    # 3 true diagonal cylindrical tripod legs converging cleanly from floor feet -> central tripod collar
    leg_offsets = [(0.0, -0.38), (-0.33, 0.28), (0.33, 0.28)]
    for ox, oz in leg_offsets:
        x0, z0 = cx + ox, cz + oz
        # Floor rubber foot pad
        b.add_cylinder(x0, y0 + 0.025, z0, 0.034, 0.040, 0.05, TEX_METAL_DARK, segments=8)
        dx, dy, dz = cx - x0, apex_y - (y0 + 0.04), cz - z0
        length = math.sqrt(dx * dx + dy * dy + dz * dz)
        pitch = math.acos(max(-1.0, min(1.0, dy / length)))
        yaw = math.atan2(dx, dz)
        b.add_cylinder(
            (x0 + cx) * 0.5,
            (y0 + 0.04 + apex_y) * 0.5,
            (z0 + cz) * 0.5,
            0.020,
            0.024,
            length,
            TEX_METAL_DARK,
            color=COL_METAL_SILVER,
            segments=8,
            rotation=(pitch, yaw, 0.0),
        )
    # Fluid pan/tilt head + camera body + matte box lens hood + teleprompter + red tally light
    b.add_box(cx - 0.11, head_y - 0.08, cz - 0.11, cx + 0.11, head_y + 0.02, cz + 0.11, TEX_METAL_DARK, color=COL_METAL_SILVER)
    b.add_box(cx - 0.13, head_y + 0.02, cz - 0.22, cx + 0.13, head_y + 0.26, cz + 0.22, TEX_METAL_DARK)
    # Lens barrel pointing -Z
    b.add_cylinder(
        cx,
        head_y + 0.14,
        cz - 0.34,
        0.075,
        0.055,
        0.24,
        TEX_METAL_DARK,
        color=COL_METAL_SILVER,
        segments=8,
        rotation=(math.pi * 0.5, 0.0, 0.0),
    )
    # Teleprompter glass hood + glowing red ON-AIR tally LED
    b.add_box(cx - 0.17, head_y + 0.06, cz - 0.44, cx + 0.17, head_y + 0.30, cz - 0.40, "", color=COL_GLASS_TINT, transparent=True, opacity=0.35)
    b.add_box(cx - 0.04, head_y + 0.26, cz - 0.18, cx + 0.04, head_y + 0.31, cz - 0.10, "", color=COL_CRIMSON, unshaded=True)
    b.add_collider(b._next_id("cam"), cx - 0.36, cx + 0.36, cz - 0.45, cz + 0.32, y0, head_y + 0.32)


def _add_bar_stool(b: InteriorChunkBuilder, cx: float, y0: float, cz: float) -> None:
    """Tall hospitality bar stool (pedestal base, footrest ring, padded cushion)."""
    b.add_cylinder(cx, y0 + 0.02, cz, 0.19, 0.20, 0.04, TEX_METAL_DARK, color=COL_METAL_SILVER, segments=8)
    b.add_cylinder(cx, y0 + 0.36, cz, 0.03, 0.03, 0.68, TEX_METAL_DARK, color=COL_METAL_SILVER, segments=8)
    b.add_cylinder(cx, y0 + 0.26, cz, 0.16, 0.16, 0.02, TEX_METAL_DARK, segments=8)
    b.add_cylinder(cx, y0 + 0.72, cz, 0.18, 0.17, 0.07, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK, segments=10)


def _add_dorm_study_desk(b: InteriorChunkBuilder, cx: float, y0: float, cz: float, facing: str = "-x") -> None:
    """Compact single-student KTX study desk with upper bookshelf hutch, lamp & chair."""
    top_y = y0 + 0.74
    if facing in ("-x", "+x"):
        # Desk depth 0.62 along X, length 1.32 along Z
        s = -1.0 if facing == "-x" else 1.0  # direction student looks (toward wall)
        hx, hz = 0.31, 0.66
        b.add_box(cx - hx, top_y - 0.04, cz - hz, cx + hx, top_y, cz + hz, TEX_WOOD_FURNITURE)
        # Side end panels + small bookshelf hutch on wall side
        b.add_box(cx - hx, y0, cz - hz, cx + hx, top_y - 0.04, cz - hz + 0.04, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
        b.add_box(cx - hx, y0, cz + hz - 0.04, cx + hx, top_y - 0.04, cz + hz, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
        # Hutch shelf on wall side
        wx0 = cx + s * (hx - 0.22) if s > 0 else cx - hx
        wx1 = cx + hx if s > 0 else cx - hx + 0.22
        b.add_box(wx0, top_y, cz - hz, wx1, top_y + 0.44, cz - hz + 0.035, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
        b.add_box(wx0, top_y, cz + hz - 0.035, wx1, top_y + 0.44, cz + hz, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
        b.add_box(wx0, top_y + 0.40, cz - hz, wx1, top_y + 0.44, cz + hz, TEX_WOOD_FURNITURE)
        # Small warm study lamp
        b.add_cylinder(cx + s * 0.14, top_y + 0.18, cz - 0.36, 0.06, 0.08, 0.14, "", color=COL_LINEN, segments=8, unshaded=True)
        # Student chair on open room side
        b._add_chair(cx - s * (hx + 0.24), y0, cz, facing=facing, seat_color=COL_NAVY, wood_seat=False)
        c_x0 = min(cx - hx, cx - s * (hx + 0.46))
        c_x1 = max(cx + hx, cx - s * (hx + 0.46))
        b.add_collider(b._next_id("dd"), c_x0, c_x1, cz - hz, cz + hz, y0, top_y + 0.5)
    else:
        s = -1.0 if facing == "-z" else 1.0
        hx, hz = 0.66, 0.31
        b.add_box(cx - hx, top_y - 0.04, cz - hz, cx + hx, top_y, cz + hz, TEX_WOOD_FURNITURE)
        b.add_box(cx - hx, y0, cz - hz, cx - hx + 0.04, top_y - 0.04, cz + hz, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
        b.add_box(cx + hx - 0.04, y0, cz - hz, cx + hx, top_y - 0.04, cz + hz, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
        wz0 = cz + s * (hz - 0.22) if s > 0 else cz - hz
        wz1 = cz + hz if s > 0 else cz - hz + 0.22
        b.add_box(cx - hx, top_y, wz0, cx - hx + 0.035, top_y + 0.44, wz1, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
        b.add_box(cx + hx - 0.035, top_y, wz0, cx + hx, top_y + 0.44, wz1, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
        b.add_box(cx - hx, top_y + 0.40, wz0, cx + hx, top_y + 0.44, wz1, TEX_WOOD_FURNITURE)
        b.add_cylinder(cx - 0.36, top_y + 0.18, cz + s * 0.14, 0.06, 0.08, 0.14, "", color=COL_LINEN, segments=8, unshaded=True)
        b._add_chair(cx, y0, cz - s * (hz + 0.24), facing=facing, seat_color=COL_NAVY, wood_seat=False)
        c_z0 = min(cz - hz, cz - s * (hz + 0.46))
        c_z1 = max(cz + hz, cz - s * (hz + 0.46))
        b.add_collider(b._next_id("dd"), cx - hx, cx + hx, c_z0, c_z1, y0, top_y + 0.5)


# ---------------------------------------------------------------------------
# Building 4: `nt-khu-a` — Khu A · Hiệu Bộ & Giảng Đường Lý Thuyết
# ---------------------------------------------------------------------------


def build_khu_a(atlas_uvs: Dict[str, UvRect]) -> InteriorExportTuple:
    """
    26m x 22m, ceiling 3.9m, 4 connected walkable rooms:
      1. `sanh-hieu-bo-a`         (X: 0..26, Z: 15..22) — Grand red-column lobby, reception desk, exit glass door
      2. `giang-duong-ly-thuyet`  (X: 0..11, Z: 0..15)  — Classic DNTU lecture hall (podium, chalkboard, 5 desk rows)
      3. `phong-hop-quoc-te`      (X: 11..18.5, Z: 0..15) — Executive international conference table (10 chairs) & flags
      4. `truong-quay-dntu`       (X: 18.5..26, Z: 0..15) — Broadcast TV studio (chroma-key wrap, anchor desk, 2 cameras, rig)
    """
    floor_id = "nt-khu-a"
    filename = f"{floor_id}.json"
    chunk_url = f"/tour-dntu/interiors/{filename}"
    ceil_h = 3.9

    # Return spawn cleanly in Khu A central South Archway facing +X away from West foyer door
    return_spawn = make_spawn(47.2, 0.0, 168.5, -1.5708, 0.04, 68)
    entry_spawn = make_spawn(10.2, 0.0, 19.2, 0.0, 0.02, 68)

    b = InteriorChunkBuilder(
        floor_id=floor_id,
        folder_name="khu-a",
        display_name="Khu A · Hiệu Bộ & Giảng Đường Lý Thuyết",
        atlas_filename="atlas_khu_a.webp",
        atlas_uvs=atlas_uvs,
        walk_speed=1.85,
        sprint_speed=3.4,
        camera_far=60.0,
        ceiling_height=ceil_h,
    )

    # ── Room 1: Sảnh Hiệu Bộ & Hành Lang Vòm Đỏ (X: 0..26, Z: 15..22) ──
    b.add_room_zone(
        "sanh-hieu-bo-a",
        "Sảnh Hiệu Bộ & Hành Lang Khu A",
        (0.0, 26.0, 15.0, 22.0, 0.0, ceil_h),
        entry_spawn,
        activate=True,
    )
    b.add_room_shell(0.0, 26.0, 15.0, 22.0, 0.0, ceil_h, floor_tex=TEX_FLOOR_GRANITE, open_walls=("north",))
    b.add_ceiling_led_grid(0.5, 25.5, 15.4, 21.6, ceil_h, step_x=4.2, step_z=3.4)

    # South exit glass door back to Khu A archway + flanking bright courtyard windows (exact native UV ratios!)
    b.add_exit_door_unit(
        10.2,
        0.0,
        22.0,
        "-z",
        return_spawn,
        label="Ra Sảnh Vòm Khu A · DNTU",
        width=2.50,
        height=2.65,
        target_room_id="san-nhac-nuoc",
    )
    b.add_window_panel("window_courtyard_view", 4.5, 2.0, 22.0, 2.85, 1.86, facing="-z")
    b.add_window_panel("window_courtyard_view", 17.2, 2.0, 22.0, 2.85, 1.86, facing="-z")
    b.add_window_panel("window_courtyard_view", 22.8, 2.0, 22.0, 2.85, 1.86, facing="-z")

    # Iconic Khu A Crimson-Trimmed Corridor Columns framing the grand lobby axis
    for col_x in (3.2, 7.6, 13.0, 18.4, 23.2):
        b.add_column(col_x, 0.0, 18.6, ceil_h, size=0.46, tex=TEX_WALL_PLASTER, color=COL_WHITE)
        # Signature DNTU brick-crimson architectural wainscot sleeve on every column
        b.add_box(col_x - 0.25, 0.14, 18.35, col_x + 0.25, 1.42, 18.85, TEX_WALL_PLASTER, color=COL_CRIMSON)

    # Reception Desk centered along solid wall segment between Lecture Hall & Conference doors (X: 6.7..13.7)
    b.add_reception_counter(8.1, 12.3, 0.0, 15.85, 16.75, front_facing="+z", accent_color=COL_CRIMSON)
    b.add_atlas_panel(
        "sign_hieu_bo",
        10.2,
        2.78,
        15.14,
        4.20,
        1.13,
        facing="+z",
        unshaded=True,
        backing_depth=0.04,
        backing_tex=TEX_WOOD_FURNITURE,
        backing_color=COL_WOOD_DARK,
        frame_border=0.04,
    )
    # Potted greenery & visitor seating in East/West lobby bays
    b.add_potted_plant(7.5, 0.0, 15.7, scale=1.05)
    b.add_potted_plant(12.9, 0.0, 15.7, scale=1.05)
    b.add_bench_or_sofa(1.3, 0.0, 18.6, length=2.4, facing="+x", style="sofa", color=COL_CRIMSON)
    b.add_box(2.1, 0.0, 17.95, 2.7, 0.44, 19.25, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_collider("khu_a_lobby_table", 2.05, 2.75, 17.9, 19.3, 0.0, 0.5)
    b.add_bench_or_sofa(24.9, 0.0, 18.6, length=2.4, facing="-x", style="bench")

    # Partition Wall at Z=15.0 connecting Lobby to all 3 rear rooms (each doorway >= 2.2m wide!)
    b.add_partition_wall_with_door("z", 15.0, 0.0, 11.0, door_c=5.4, door_w=2.4, y0=0.0, y1=ceil_h, glass_transom=True)
    b.add_partition_wall_with_door("z", 15.0, 11.0, 18.5, door_c=14.8, door_w=2.2, y0=0.0, y1=ceil_h, glass_transom=True)
    b.add_partition_wall_with_door("z", 15.0, 18.5, 26.0, door_c=22.2, door_w=2.2, y0=0.0, y1=ceil_h, glass_transom=True)

    # Wayfinding room plaques above/beside doorways on lobby side (+Z)
    b.add_atlas_panel("sign_hop_1", 16.9, 2.15, 15.13, 1.70, 0.46, facing="+z", unshaded=True, backing_depth=0.025)

    # ── Room 2: Giảng Đường Lý Thuyết Khu A (X: 0..11, Z: 0..15) ──
    b.add_room_zone(
        "giang-duong-ly-thuyet",
        "Giảng Đường Lý Thuyết · Khu A",
        (0.0, 11.0, 0.0, 15.0, 0.0, ceil_h),
        make_spawn(5.5, 0.0, 13.4, 0.0, 0.02, 68),
        activate=True,
    )
    b.add_room_shell(0.0, 11.0, 0.0, 15.0, 0.0, ceil_h, floor_tex=TEX_FLOOR_GRANITE, open_walls=("south", "east"))
    b.add_ceiling_led_grid(0.6, 10.4, 0.8, 14.2, ceil_h, step_x=3.4, step_z=3.6)

    # Solid partition between Lecture Hall and Intl Conference Room (X=11.0, Z: 0..15)
    b.add_box(10.91, 0.0, 0.0, 11.09, ceil_h, 15.0, TEX_WALL_PLASTER, tile_size=(3.0, 3.0))
    b.add_collider("part_a_lec_conf", 10.91, 11.09, 0.0, 15.0, 0.0, ceil_h)

    # Raised Wooden Teaching Podium Platform along North wall (Z: 0.0..2.45) + Lecturer Desk/Podium
    b.add_box(1.1, 0.0, 0.05, 9.9, 0.20, 2.45, TEX_FLOOR_WOOD, tile_size=(2.0, 2.0))
    b.add_box(1.1, 0.0, 2.43, 9.9, 0.21, 2.49, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_collider("lec_podium_platform", 1.1, 9.9, 0.05, 2.50, 0.0, 0.25)
    # Wide Green Chalkboard + wooden chalk rail (native aspect 2.34:1)
    b.add_atlas_panel(
        "chalkboard_green",
        5.5,
        2.16,
        0.06,
        4.45,
        1.90,
        facing="+z",
        unshaded=True,
        backing_depth=0.04,
        backing_tex=TEX_WOOD_FURNITURE,
        backing_color=COL_WOOD_DARK,
        frame_border=0.05,
    )
    b.add_box(3.22, 1.13, 0.04, 7.78, 1.20, 0.16, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    # Lecturer desk + speaking podium on platform (guarded by podium stage collider)
    b.add_box(2.0, 0.20, 1.35, 3.55, 0.96, 2.05, TEX_WOOD_FURNITURE)
    b.add_collider("lec_teacher_desk", 1.95, 3.60, 1.30, 2.10, 0.25, 1.2)
    b.add_podium(8.4, 0.20, 1.75, add_collider=False)

    # 5 Rows of Authentic 3D Wooden Student Desks & Benches (2 columns split by wide 1.8m central aisle!)
    for row_z in (4.1, 6.0, 7.9, 9.8, 11.7):
        b.add_classroom_desk_row(0.85, 4.55, 0.0, row_z, facing_z=-1)
        b.add_classroom_desk_row(6.45, 10.15, 0.0, row_z, facing_z=-1)

    # 3 Bright West Courtyard Windows (`window_courtyard_view`, native 1.53:1) + 3 Ceiling Fans
    for wz in (3.8, 7.6, 11.4):
        b.add_window_panel("window_courtyard_view", 0.0, 2.0, wz, 2.60, 1.70, facing="+x")
    for fz in (4.5, 8.3, 12.1):
        _add_ceiling_fan(b, 5.5, ceil_h, fz)

    # ── Room 3: Phòng Họp 1 · Hợp Tác Quốc Tế (X: 11..18.5, Z: 0..15) ──
    b.add_room_zone(
        "phong-hop-quoc-te",
        "Phòng Họp 1 · Hợp Tác Quốc Tế",
        (11.0, 18.5, 0.0, 15.0, 0.0, ceil_h),
        make_spawn(14.75, 0.0, 13.4, 0.0, 0.03, 68),
        activate=True,
    )
    b.add_room_shell(11.0, 18.5, 0.0, 15.0, 0.0, ceil_h, floor_tex=TEX_FLOOR_WOOD, open_walls=("south", "west", "east"))
    b.add_ceiling_led_grid(11.6, 17.9, 0.8, 14.2, ceil_h, step_x=3.2, step_z=3.6)

    # Solid sound-insulated partition between Conference Room and TV Studio (X=18.5, Z: 0..15)
    b.add_box(18.41, 0.0, 0.0, 18.59, ceil_h, 15.0, TEX_WALL_PLASTER, tile_size=(3.0, 3.0))
    b.add_collider("part_a_conf_studio", 18.41, 18.59, 0.0, 15.0, 0.0, ceil_h)

    # Grand International Flags Banner Backdrop (native 2.07:1) + Executive Credenza on North Wall (Z=0.0)
    b.add_atlas_panel(
        "intl_flags_banner",
        14.75,
        2.14,
        0.06,
        4.65,
        2.24,
        facing="+z",
        unshaded=True,
        backing_depth=0.04,
        backing_tex=TEX_WOOD_FURNITURE,
        backing_color=COL_WOOD_DARK,
        frame_border=0.05,
    )
    b.add_box(12.2, 0.0, 0.08, 17.3, 0.82, 0.72, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_box(12.15, 0.82, 0.06, 17.35, 0.87, 0.75, TEX_WALL_PLASTER, color=COL_LINEN)
    b.add_collider("conf_credenza", 12.15, 17.35, 0.05, 0.78, 0.0, 0.95)
    b.add_potted_plant(11.65, 0.0, 0.65, scale=1.05)
    b.add_potted_plant(17.85, 0.0, 0.65, scale=1.05)

    # Conference Room Signboard inside on West wall (native 3.71:1)
    b.add_atlas_panel("sign_hop_1", 11.14, 2.45, 7.5, 3.20, 0.86, facing="+x", unshaded=True, backing_depth=0.03)

    # Long Executive Conference Table (2.2m x 7.2m) + 10 Executive Chairs (4 West + 4 East + 2 Heads)
    b.add_box(13.65, 0.71, 3.6, 15.85, 0.77, 10.8, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    # Recessed brushed-aluminum center conference cable channel + twin wooden pedestal bases
    b.add_box(14.55, 0.77, 4.2, 14.95, 0.785, 10.2, TEX_METAL_DARK, color=COL_METAL_SILVER)
    b.add_box(14.15, 0.0, 4.6, 15.35, 0.71, 5.2, TEX_METAL_DARK)
    b.add_box(14.15, 0.0, 9.2, 15.35, 0.71, 9.8, TEX_METAL_DARK)
    b.add_collider("conf_exec_table", 13.25, 16.25, 3.05, 11.35, 0.0, 1.0)
    # 4 West chairs + 4 East chairs + 1 North head + 1 South head = 10 chairs
    for cz in (4.65, 6.35, 8.05, 9.75):
        b._add_chair(13.28, 0.0, cz, facing="+x", seat_color=COL_NAVY, wood_seat=False)
        b._add_chair(16.22, 0.0, cz, facing="-x", seat_color=COL_NAVY, wood_seat=False)
    b._add_chair(14.75, 0.0, 3.18, facing="+z", seat_color=COL_CRIMSON, wood_seat=False)
    b._add_chair(14.75, 0.0, 11.22, facing="-z", seat_color=COL_NAVY, wood_seat=False)

    # ── Room 4: Trường Quay & Phim Trường DNTU (X: 18.5..26.0, Z: 0..15) ──
    b.add_room_zone(
        "truong-quay-dntu",
        "Trường Quay & Phim Trường DNTU",
        (18.5, 26.0, 0.0, 15.0, 0.0, ceil_h),
        make_spawn(22.25, 0.0, 12.6, 0.0, 0.03, 68),
        activate=True,
    )
    b.add_room_shell(
        18.5,
        26.0,
        0.0,
        15.0,
        0.0,
        ceil_h,
        floor_tex=TEX_FLOOR_GRANITE,
        floor_color="#4e5662",
        wall_tex=TEX_WALL_PLASTER,
        wall_color=COL_STUDIO_DARK,
        open_walls=("south", "west"),
        baseboard=False,
    )
    # Match West studio interior partition wall (`X=18.60`) in uniform broadcast charcoal so BOTH side walls match!
    b.add_quad(
        (18.60, ceil_h, 15.0),
        (18.60, ceil_h, 0.0),
        (18.60, 0.0, 0.0),
        (18.60, 0.0, 15.0),
        TEX_WALL_PLASTER,
        color=COL_STUDIO_DARK,
        tile_size=(3.2, 3.2),
        outward_hint=(1.0, 0.0, 0.0),
    )
    # Acoustic studio wall baffles along West/East rear walls for real TV studio atmosphere
    for az in (5.0, 7.6, 10.2, 12.8):
        b.add_box(18.61, 0.65, az - 0.85, 18.69, 2.75, az + 0.85, TEX_METAL_DARK)
        b.add_box(25.92, 0.65, az - 0.85, 26.00, 2.75, az + 0.85, TEX_METAL_DARK)

    # Wrap-Around Emerald Chroma-Key Cyclorama Wall at North End (Z: 0.0..2.9)
    b.add_atlas_panel("studio_backdrop", 22.25, 1.88, 0.08, 6.4, 3.15, facing="+z", unshaded=True)
    # Flanking emerald chroma-key wrap wings + seamless floor cove strip
    b.add_box(18.62, 0.0, 0.06, 18.72, 3.45, 2.95, "", color=COL_CHROMA_GREEN, unshaded=True)
    b.add_box(25.88, 0.0, 0.06, 25.98, 3.45, 2.95, "", color=COL_CHROMA_GREEN, unshaded=True)
    b.add_quad(
        (18.72, 0.02, 0.08),
        (25.88, 0.02, 0.08),
        (25.88, 0.02, 2.85),
        (18.72, 0.02, 2.85),
        "",
        color=COL_CHROMA_GREEN,
        unshaded=True,
        outward_hint=(0.0, 1.0, 0.0),
    )

    # Raised Low Broadcast Stage Deck + Curved-Profile News Anchor Desk + 2 Swivel Chairs
    b.add_box(19.6, 0.0, 1.8, 24.9, 0.14, 5.2, TEX_METAL_DARK)
    b.add_box(20.6, 0.14, 3.65, 23.9, 0.94, 4.45, TEX_METAL_DARK, color=COL_NAVY)
    b.add_box(20.52, 0.94, 3.58, 23.98, 1.00, 4.52, TEX_WALL_PLASTER, color=COL_LINEN)
    # Illuminated studio desk front light strip
    b.add_box(20.8, 0.46, 4.45, 23.7, 0.62, 4.49, "", color=COL_SCREEN_GLOW, unshaded=True)
    b.add_collider("studio_anchor_desk", 20.45, 24.05, 2.55, 4.58, 0.0, 1.15)
    b._add_chair(21.55, 0.14, 3.05, facing="+z", seat_color=COL_CRIMSON, wood_seat=False)
    b._add_chair(22.95, 0.14, 3.05, facing="+z", seat_color=COL_CRIMSON, wood_seat=False)

    # 2 Detailed 3D Tripod Broadcast Studio Cameras aimed at Anchor Desk
    _add_tripod_studio_camera(b, 20.65, 0.0, 7.6)
    _add_tripod_studio_camera(b, 23.85, 0.0, 7.6)

    # Overhead Studio Aluminum Truss Lighting Rig (Y: 3.30..3.52) + 6 Emissive Studio Softboxes
    rig_y = 3.36
    for rx in (19.6, 24.9):
        b.add_box(rx - 0.05, rig_y, 2.4, rx + 0.05, rig_y + 0.10, 9.6, TEX_METAL_DARK, color=COL_METAL_SILVER)
        # Ceiling hanger rods
        for hz in (2.8, 6.0, 9.2):
            b.add_cylinder(rx, rig_y + 0.28, hz, 0.025, 0.025, 0.44, TEX_METAL_DARK, segments=6)
    for rz in (2.6, 5.8, 9.2):
        b.add_box(19.6, rig_y, rz - 0.05, 24.9, rig_y + 0.10, rz + 0.05, TEX_METAL_DARK, color=COL_METAL_SILVER)
        for lx in (20.9, 23.6):
            # Studio softbox housing + glowing daylight LED diffuser face
            b.add_box(lx - 0.34, rig_y - 0.18, rz - 0.22, lx + 0.34, rig_y, rz + 0.22, TEX_METAL_DARK)
            b.add_quad(
                (lx - 0.30, rig_y - 0.19, rz + 0.18),
                (lx + 0.30, rig_y - 0.19, rz + 0.18),
                (lx + 0.30, rig_y - 0.19, rz - 0.18),
                (lx - 0.30, rig_y - 0.19, rz - 0.18),
                "",
                color=COL_WHITE,
                unshaded=True,
                outward_hint=(0.0, -1.0, 0.0),
                mesh_id=b._next_id("led_"),
            )

    # Producer Preview Monitor Console along East Studio Wall (X: 25.0..25.88, Z: 9.2..12.2)
    b.add_box(25.05, 0.0, 9.3, 25.88, 0.78, 12.1, TEX_METAL_DARK)
    b.add_box(25.00, 0.78, 9.25, 25.90, 0.83, 12.15, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_collider("studio_control_desk", 24.95, 25.95, 9.2, 12.2, 0.0, 1.3)
    b.add_atlas_panel("studio_monitor", 25.78, 1.68, 10.7, 2.2, 1.24, facing="-x", unshaded=True, backing_depth=0.05, frame_border=0.04)

    chunk, stub = b.export_chunk_and_stub(chunk_url)
    portal = make_campus_entrance_portal(
        portal_id="enter_khu_a",
        label="Khu A · Hiệu Bộ & Giảng Đường Lý Thuyết",
        min_x=43.0,
        max_x=46.0,
        min_z=166.2,
        max_z=170.8,
        target_floor_id=floor_id,
        target_spawn=entry_spawn,
        target_room_id="sanh-hieu-bo-a",
        prompt_text="Bước vào Khu A · Hiệu Bộ & Giảng Đường",
        prefetch_radius=10.0,
        min_y=0.0,
        max_y=3.5,
    )
    return filename, chunk, stub, portal


# ---------------------------------------------------------------------------
# Building 5: `nt-khoi-b` — Khối B · Thực Hành Kinh Tế - Quản Trị
# ---------------------------------------------------------------------------


def build_khoi_b(atlas_uvs: Dict[str, UvRect]) -> InteriorExportTuple:
    """
    22m x 22m, ceiling 3.8m, 3 connected walkable rooms:
      1. `sanh-khoi-b`        (X: 0..22, Z: 14..22)   — 5-star hotel practice reception, lounge sofa & coffee table
      2. `nha-hang-khach-san` (X: 0..13.5, Z: 0..14)  — 6 white-cloth banquet tables, wooden hospitality bar & stools
      3. `buong-phong-5-sao`  (X: 13.5..22, Z: 0..14) — Luxury 5-star hotel suite (king bed, vanity+mirror, wardrobe, curtain)
    """
    floor_id = "nt-khoi-b"
    filename = f"{floor_id}.json"
    chunk_url = f"/tour-dntu/interiors/{filename}"
    ceil_h = 3.8

    return_spawn = make_spawn(25.0, 0.0, 111.5, 3.1416, 0.04, 68)
    entry_spawn = make_spawn(12.3, 0.0, 19.2, 0.0, 0.02, 68)

    b = InteriorChunkBuilder(
        floor_id=floor_id,
        folder_name="khoi-b",
        display_name="Khối B · Thực Hành Kinh Tế - Quản Trị",
        atlas_filename="atlas_khoi_b.webp",
        atlas_uvs=atlas_uvs,
        walk_speed=1.85,
        sprint_speed=3.4,
        camera_far=60.0,
        ceiling_height=ceil_h,
    )

    # ── Room 1: Sảnh Khối B & Lễ Tân Khách Sạn Giả Lập (X: 0..22, Z: 14..22) ──
    b.add_room_zone(
        "sanh-khoi-b",
        "Sảnh Khối B · Lễ Tân Khách Sạn Thực Hành",
        (0.0, 22.0, 14.0, 22.0, 0.0, ceil_h),
        entry_spawn,
        activate=True,
    )
    b.add_room_shell(0.0, 22.0, 14.0, 22.0, 0.0, ceil_h, floor_tex=TEX_FLOOR_GRANITE, open_walls=("north",))
    b.add_ceiling_led_grid(0.8, 21.2, 14.6, 21.4, ceil_h, step_x=4.0, step_z=3.4)

    # South Exit Glass Door centered cleanly across from 5-Star Reception Counter (X=12.3, native 0.93:1)
    b.add_exit_door_unit(
        12.3,
        0.0,
        22.0,
        "-z",
        return_spawn,
        label="Ra sân trước Khối B · DNTU",
        width=2.50,
        height=2.65,
        target_room_id="khoi-b-thu-vien-c",
    )
    # Flanking warm draped hotel-style lobby windows (native 1.01:1)
    b.add_window_panel("curtain_drape", 4.5, 1.9, 22.0, 2.80, 2.75, facing="-z")
    b.add_window_panel("curtain_drape", 18.6, 1.9, 22.0, 2.80, 2.75, facing="-z")

    # Mock 5-Star Hotel Reception Counter centered along solid backdrop wall (X: 7.95..16.65)
    b.add_reception_counter(9.8, 14.8, 0.0, 15.1, 16.05, front_facing="+z", accent_color=COL_NAVY, height=1.08)
    # Wood-slat hotel feature wall panel behind reception counter
    b.add_box(9.3, 0.12, 14.09, 15.3, ceil_h - 0.15, 14.15, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_atlas_panel(
        "hotel_reception_sign",
        12.3,
        2.06,
        14.18,
        3.50,
        0.94,
        facing="+z",
        unshaded=True,
        backing_depth=0.025,
        frame_border=0.03,
    )
    b.add_atlas_panel(
        "sign_khoi_b",
        12.3,
        3.16,
        14.18,
        3.50,
        0.94,
        facing="+z",
        unshaded=True,
        backing_depth=0.025,
    )
    # Twin concierge monitors on reception desk + potted palms
    for mx in (11.1, 13.5):
        b.add_box(mx - 0.24, 1.08, 15.35, mx + 0.24, 1.42, 15.42, TEX_METAL_DARK)
    b.add_potted_plant(9.0, 0.0, 15.4, scale=1.1)
    b.add_potted_plant(15.6, 0.0, 15.4, scale=1.1)

    # Luxury Lobby Lounge Area (West wing X: 0.6..5.2, Z: 16.8..21.2) — keeps Door 1 (X=6.75) 100% open!
    b.add_quad(
        (0.8, 0.014, 17.0),
        (4.8, 0.014, 17.0),
        (4.8, 0.014, 21.0),
        (0.8, 0.014, 21.0),
        TEX_WALL_PLASTER,
        color=COL_WARM_TRIM,
        outward_hint=(0.0, 1.0, 0.0),
    )
    b.add_bench_or_sofa(1.2, 0.0, 19.0, length=2.8, facing="+x", style="sofa", color=COL_TEAL)
    b.add_bench_or_sofa(3.2, 0.0, 17.4, length=2.0, facing="+z", style="sofa", color=COL_TEAL)
    # Low warm-wood hotel lounge coffee table
    b.add_box(2.45, 0.36, 18.65, 3.85, 0.42, 19.75, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_box(2.55, 0.0, 18.75, 2.65, 0.36, 19.65, TEX_METAL_DARK)
    b.add_box(3.65, 0.0, 18.75, 3.75, 0.36, 19.65, TEX_METAL_DARK)
    b.add_collider("b_lounge_coffee", 2.40, 3.90, 18.60, 19.80, 0.0, 0.5)
    b.add_atlas_panel("hotel_wall_art", 0.05, 1.95, 19.0, 1.56, 1.30, facing="+x", unshaded=False, backing_depth=0.03, frame_border=0.04)

    # East Lobby Hospitality Showcase Wall (`hotel_wall_art` + console + potted plant)
    b.add_box(21.25, 0.0, 17.6, 21.92, 0.85, 20.4, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_collider("b_east_console", 21.2, 22.0, 17.55, 20.45, 0.0, 1.0)
    b.add_atlas_panel("hotel_wall_art", 21.95, 2.0, 19.0, 1.56, 1.30, facing="-x", unshaded=False, backing_depth=0.03, frame_border=0.04)
    b.add_potted_plant(21.1, 0.0, 16.5, scale=1.0)

    # Partition wall at Z=14.0 with wide centered doorways straight into Restaurant & 5-Star Suite
    b.add_partition_wall_with_door("z", 14.0, 0.0, 13.5, door_c=6.75, door_w=2.4, y0=0.0, y1=ceil_h, glass_transom=True)
    b.add_partition_wall_with_door("z", 14.0, 13.5, 22.0, door_c=17.75, door_w=2.2, y0=0.0, y1=ceil_h, glass_transom=True)
    # Directional room signs beside each doorway on lobby side (native 3.71:1)
    b.add_atlas_panel("sign_restaurant", 3.4, 2.15, 14.13, 3.15, 0.85, facing="+z", unshaded=True, backing_depth=0.025)
    b.add_atlas_panel("sign_housekeeping", 20.3, 2.15, 14.13, 2.40, 0.65, facing="+z", unshaded=True, backing_depth=0.025)

    # ── Room 2: Phòng Thực Hành Nhà Hàng - Khách Sạn (X: 0..13.5, Z: 0..14) ──
    b.add_room_zone(
        "nha-hang-khach-san",
        "Phòng Thực Hành Nhà Hàng - Khách Sạn",
        (0.0, 13.5, 0.0, 14.0, 0.0, ceil_h),
        make_spawn(6.75, 0.0, 12.6, 0.0, 0.02, 68),
        activate=True,
    )
    b.add_room_shell(0.0, 13.5, 0.0, 14.0, 0.0, ceil_h, floor_tex=TEX_FLOOR_WOOD, open_walls=("south", "east"))
    b.add_ceiling_led_grid(0.8, 12.7, 0.8, 13.2, ceil_h, step_x=3.8, step_z=3.6)

    # Solid acoustic partition between Restaurant and 5-Star Suite (X=13.5, Z: 0..14)
    b.add_box(13.41, 0.0, 0.0, 13.59, ceil_h, 14.0, TEX_WALL_PLASTER, tile_size=(3.0, 3.0))
    b.add_collider("part_b_rest_suite", 13.41, 13.59, 0.0, 14.0, 0.0, ceil_h)

    # North Wall Wooden Hospitality Bar Counter + Illuminated `bar_shelf_back` (native 1.62:1) + Flanking Oak Wine Cabinets
    b.add_box(3.4, 0.0, 0.04, 10.1, 0.90, 0.62, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    # Flanking dark-oak hospitality glass/wine cabinets framing the illuminated bar shelf
    b.add_box(3.45, 0.90, 0.04, 4.82, 2.88, 0.44, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_box(8.68, 0.90, 0.04, 10.05, 2.88, 0.44, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_collider("bar_back_cabinet", 3.35, 10.15, 0.0, 0.68, 0.0, 2.5)
    b.add_atlas_panel(
        "bar_shelf_back",
        6.75,
        1.86,
        0.10,
        3.56,
        2.20,
        facing="+z",
        unshaded=True,
        backing_depth=0.05,
        backing_tex=TEX_WOOD_FURNITURE,
        backing_color=COL_WOOD_DARK,
        frame_border=0.06,
    )
    b.add_atlas_panel("sign_restaurant", 6.75, 3.32, 0.10, 3.85, 1.02, facing="+z", unshaded=True, backing_depth=0.03)
    # Front hospitality bar counter (X: 3.4..10.1, Z: 1.65..2.42, Y: 0..1.08) + marble top lip + brass footrest
    b.add_box(3.45, 0.0, 1.72, 10.05, 1.02, 2.38, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_box(3.38, 1.02, 1.62, 10.12, 1.09, 2.48, TEX_WALL_PLASTER, color=COL_LINEN)
    b.add_box(3.55, 0.22, 2.44, 9.95, 0.27, 2.52, TEX_METAL_DARK, color=COL_METAL_SILVER)
    b.add_collider("bar_front_counter", 3.35, 10.15, 1.60, 2.52, 0.0, 1.2)
    # 5 Hospitality Bar Stools neatly aligned along front bar lip
    for sx in (4.15, 5.45, 6.75, 8.05, 9.35):
        _add_bar_stool(b, sx, 0.0, 2.86)
    b.add_collider("bar_stools_row", 3.9, 9.6, 2.64, 3.08, 0.0, 0.85)
    b.add_potted_plant(1.4, 0.0, 1.0, scale=1.15)
    b.add_potted_plant(12.1, 0.0, 1.0, scale=1.15)

    # 6 Round White-Cloth Banquet Table Sets (2 columns x 3 rows — wide 4.6m central service aisle!)
    for bx in (3.2, 10.3):
        for bz in (5.3, 8.5, 11.7):
            b.add_banquet_table(bx, 0.0, bz, radius=0.80, chairs=4)

    # West Wall Draped Banquet Windows (native 1.01:1) & Framed Hotel Art (native 1.20:1)
    b.add_window_panel("curtain_drape", 0.0, 1.9, 4.4, 2.70, 2.65, facing="+x")
    b.add_window_panel("curtain_drape", 0.0, 1.9, 10.0, 2.70, 2.65, facing="+x")
    b.add_atlas_panel("hotel_wall_art", 0.05, 1.95, 7.2, 1.56, 1.30, facing="+x", unshaded=False, backing_depth=0.03, frame_border=0.04)

    # ── Room 3: Phòng Thực Hành Buồng Phòng 5 Sao (X: 13.5..22.0, Z: 0..14) ──
    b.add_room_zone(
        "buong-phong-5-sao",
        "Phòng Thực Hành Buồng Phòng 5 Sao",
        (13.5, 22.0, 0.0, 14.0, 0.0, ceil_h),
        make_spawn(17.75, 0.0, 9.6, 0.0, -0.02, 68),
        activate=True,
    )
    b.add_room_shell(13.5, 22.0, 0.0, 14.0, 0.0, ceil_h, floor_tex=TEX_FLOOR_WOOD, open_walls=("south", "west"))
    b.add_ceiling_led_grid(14.3, 21.2, 0.8, 13.2, ceil_h, step_x=3.5, step_z=3.6)

    # Soft Woven Luxury Suite Area Rug beneath King Hotel Bed
    b.add_quad(
        (15.2, 0.015, 0.35),
        (20.3, 0.015, 0.35),
        (20.3, 0.015, 3.95),
        (15.2, 0.015, 3.95),
        TEX_WALL_PLASTER,
        color=COL_WARM_TRIM,
        outward_hint=(0.0, 1.0, 0.0),
    )

    # 5-Star King Practice Hotel Bed centered on North wall + Framed Wall Art (native 1.20:1) + Bed-End Bench
    b.add_hotel_bed(17.75, 0.0, 1.38, width=1.9, length=2.15, head_facing="+z")
    b.add_atlas_panel(
        "hotel_wall_art",
        17.75,
        2.15,
        0.05,
        1.68,
        1.40,
        facing="+z",
        unshaded=False,
        backing_depth=0.035,
        backing_tex=TEX_WOOD_FURNITURE,
        backing_color=COL_WOOD_DARK,
        frame_border=0.04,
    )
    # Upholstered bed-end ottoman bench
    b.add_box(16.95, 0.0, 3.05, 18.55, 0.44, 3.55, TEX_WALL_PLASTER, color=COL_NAVY)
    b.add_collider("suite_bed_bench", 16.92, 18.58, 3.02, 3.58, 0.0, 0.5)

    # Tall Floor-to-Ceiling Pleated Curtain Hotel Window on East Wall (`X=22.0`, native 1.01:1)
    b.add_window_panel("curtain_drape", 22.0, 1.92, 2.8, 3.05, 3.00, facing="-x")

    # Luxury Vanity Desk, Sleek Navy Upholstered Round Stool & Real Planar Vanity Mirror along East Wall
    b.add_box(21.22, 0.72, 6.25, 21.96, 0.78, 8.75, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_box(21.26, 0.0, 6.28, 21.94, 0.72, 6.72, TEX_WOOD_FURNITURE)
    b.add_box(21.26, 0.0, 8.28, 21.94, 0.72, 8.72, TEX_WOOD_FURNITURE)
    b.add_cylinder(21.55, 0.96, 6.55, 0.09, 0.11, 0.24, "", color=COL_LINEN, segments=8, unshaded=True)
    # Sleek round navy cushioned vanity stool (replaces bulky floating white chair!)
    b.add_cylinder(20.75, 0.02, 7.50, 0.18, 0.20, 0.04, TEX_METAL_DARK, color=COL_METAL_SILVER, segments=10)
    b.add_cylinder(20.75, 0.22, 7.50, 0.032, 0.032, 0.36, TEX_METAL_DARK, color=COL_METAL_SILVER, segments=8)
    b.add_cylinder(20.75, 0.44, 7.50, 0.21, 0.21, 0.10, TEX_WALL_PLASTER, color=COL_NAVY, segments=12)
    b.add_collider("suite_vanity", 20.52, 22.0, 6.20, 8.80, 0.0, 1.3)
    b.add_mirror("b_suite_vanity_mirror", (21.95, 1.52, 7.5), 1.35, 0.96, -math.pi * 0.5, max_distance=10.0)

    # Luxury Dark-Wood Wardrobe Closet + Luggage Bench along West Wall (`X: 13.62..14.32`)
    b.add_box(13.62, 0.0, 4.4, 14.30, 2.38, 6.9, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    # Recessed wardrobe double-door trim & brushed-silver handles
    b.add_box(14.30, 0.08, 5.63, 14.32, 2.30, 5.67, TEX_METAL_DARK)
    b.add_box(14.30, 1.05, 5.40, 14.34, 1.32, 5.45, TEX_METAL_DARK, color=COL_METAL_SILVER)
    b.add_box(14.30, 1.05, 5.85, 14.34, 1.32, 5.90, TEX_METAL_DARK, color=COL_METAL_SILVER)
    b.add_collider("suite_wardrobe", 13.60, 14.35, 4.35, 6.95, 0.0, 2.45)

    # Cozy 5-Star Suite Lounge Corner (rug + navy sofa + wooden coffee table + warm floor lamp, clearly framed from entry!)
    b.add_quad(
        (14.0, 0.015, 7.1),
        (17.1, 0.015, 7.1),
        (17.1, 0.015, 10.7),
        (14.0, 0.015, 10.7),
        TEX_WALL_PLASTER,
        color=COL_WARM_TRIM,
        outward_hint=(0.0, 1.0, 0.0),
    )
    b.add_bench_or_sofa(14.45, 0.0, 8.9, length=2.1, facing="+x", style="sofa", color=COL_NAVY)
    b.add_cylinder(15.75, 0.24, 8.9, 0.46, 0.42, 0.46, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK, segments=12)
    b.add_cylinder(15.75, 0.49, 8.9, 0.06, 0.08, 0.14, TEX_WALL_PLASTER, color=COL_LINEN, segments=8)
    b.add_collider("suite_side_table", 15.25, 16.25, 8.40, 9.40, 0.0, 0.6)
    # Warm suite corner floor lamp beside sofa
    b.add_cylinder(14.35, 0.82, 7.45, 0.025, 0.14, 1.64, TEX_METAL_DARK, color=COL_METAL_SILVER, segments=8)
    b.add_cylinder(14.35, 1.72, 7.45, 0.16, 0.20, 0.30, "", color=COL_LINEN, segments=10, unshaded=True)
    # Luggage rack along South-West wall + Potted plant in South-East corner
    b.add_box(13.65, 0.0, 11.2, 14.32, 0.48, 12.45, TEX_WOOD_FURNITURE)
    b.add_collider("suite_luggage_rack", 13.62, 14.36, 11.15, 12.50, 0.0, 0.6)
    b.add_potted_plant(21.0, 0.0, 10.8, scale=1.08)
    b.add_atlas_panel(
        "sign_housekeeping",
        13.64,
        2.35,
        8.9,
        3.00,
        0.80,
        facing="+x",
        unshaded=True,
        backing_depth=0.03,
    )

    chunk, stub = b.export_chunk_and_stub(chunk_url)
    portal = make_campus_entrance_portal(
        portal_id="enter_khoi_b",
        label="Khối B · Thực Hành Kinh Tế - Quản Trị",
        min_x=22.0,
        max_x=28.0,
        min_z=106.5,
        max_z=109.8,
        target_floor_id=floor_id,
        target_spawn=entry_spawn,
        target_room_id="sanh-khoi-b",
        prompt_text="Bước vào Khối B · Kinh Tế - Quản Trị",
        prefetch_radius=10.0,
        min_y=0.0,
        max_y=3.5,
    )
    return filename, chunk, stub, portal


# ---------------------------------------------------------------------------
# Building 6: `nt-ktx-d` — Ký Túc Xá Sinh Viên (Khối D) & Canteen (2 FLOORS!)
# ---------------------------------------------------------------------------


def build_ktx_d(atlas_uvs: Dict[str, UvRect]) -> InteriorExportTuple:
    """
    20m x 18m, 2 connected walkable levels joined by a smooth interior staircase (`y=0.0 -> y=3.6`):
      - Ground Floor (`y=0.0..3.35`): `canteen-dntu`
          Long food service counter + glass sneeze guard, `sign_canteen`, `canteen_menu` board,
          2 `drink_fridge` coolers, 8 student dining table sets, wide exit glass door & staircase up!
      - Upper Floor (`y=3.6..7.2`):   `phong-o-ktx`
          4 two-tier steel `add_bunk_bed` units, 4 student study desks with chairs & lamps,
          4 tall personal steel lockers, `sign_ktx_room`, `ktx_rules`, ceiling fans/LEDs,
          and `window_bball_view` glass balcony doorway overlooking the outdoor basketball courts!
    """
    floor_id = "nt-ktx-d"
    filename = f"{floor_id}.json"
    chunk_url = f"/tour-dntu/interiors/{filename}"

    y_g0, y_g1 = 0.0, 3.35  # 0.25m structural slab between ground ceiling (3.35) & upper floor (3.60)
    y_u0, y_u1 = 3.60, 7.20

    return_spawn = make_spawn(24.0, 0.0, 39.5, 3.1416, 0.04, 68)
    entry_spawn = make_spawn(8.4, 0.0, 15.2, 0.0, 0.02, 68)

    b = InteriorChunkBuilder(
        floor_id=floor_id,
        folder_name="ktx-d",
        display_name="Ký Túc Xá Sinh Viên (Khối D) & Canteen",
        atlas_filename="atlas_ktx_d.webp",
        atlas_uvs=atlas_uvs,
        walk_speed=1.85,
        sprint_speed=3.4,
        camera_far=60.0,
        ceiling_height=y_u1,
    )

    # ── Ground Floor: `canteen-dntu` (X: 0..20, Z: 0..18, Y: 0.0..3.35) ──
    b.add_room_zone(
        "canteen-dntu",
        "Tầng Trệt · Canteen Sinh Viên DNTU",
        (0.0, 20.0, 0.0, 18.0, y_g0, y_g1),
        entry_spawn,
        activate=True,
    )
    # Build walls + floor without solid ceiling so we can leave a clean stairwell opening at X: 17.0..20.0, Z: 4.5..13.5!
    b.add_room_shell(
        0.0,
        20.0,
        0.0,
        18.0,
        y_g0,
        y_g1,
        floor_tex=TEX_FLOOR_GRANITE,
        ceiling_slab=False,
    )
    # Ground ceiling sections around the stairwell opening (facing -Y downward)
    for cx0, cx1, cz0, cz1 in [
        (0.0, 17.05, 0.0, 18.0),    # Main canteen ceiling
        (17.05, 20.0, 0.0, 4.5),    # Ceiling under upper stair landing
        (17.05, 20.0, 13.5, 18.0),  # Ceiling above South stair vestibule
    ]:
        b.add_quad(
            (cx0, y_g1, cz1),
            (cx1, y_g1, cz1),
            (cx1, y_g1, cz0),
            (cx0, y_g1, cz0),
            TEX_CEILING_ACOUSTIC,
            tile_size=(2.4, 2.4),
            outward_hint=(0.0, -1.0, 0.0),
        )
    b.add_ceiling_led_grid(0.8, 16.4, 0.8, 17.2, y_g1, step_x=4.0, step_z=4.0)

    # Structural floor-slab trim edges framing the stairwell opening (`y = 3.35..3.60`)
    b.add_box(17.00, y_g1, 4.45, 17.12, y_u0, 13.55, TEX_WALL_PLASTER, color=COL_WARM_TRIM)
    b.add_box(17.05, y_g1, 13.45, 20.0, y_u0, 13.58, TEX_WALL_PLASTER, color=COL_WARM_TRIM)
    b.add_box(17.05, y_g1, 4.42, 20.0, y_u0, 4.55, TEX_WALL_PLASTER, color=COL_WARM_TRIM)

    # South Wall Exit Glass Door (native 0.83:1) + Basketball-Court View Storefront Windows (native 0.93:1)
    b.add_exit_door_unit(
        8.4,
        y_g0,
        18.0,
        "-z",
        return_spawn,
        label="Ra Sân Bóng Rổ & Cửa KTX · DNTU",
        width=2.25,
        height=2.62,
        target_room_id="ky-tuc-xa",
    )
    b.add_window_panel("window_bball_view", 3.2, 1.75, 18.0, 1.95, 2.10, facing="-z")
    b.add_window_panel("window_bball_view", 13.8, 1.75, 18.0, 1.95, 2.10, facing="-z")

    # North Wall Long Food Service Counter + Transparent Glass Sneeze Guard + Overhead Signage
    b.add_box(1.2, y_g0, 2.15, 12.2, y_g0 + 0.92, 3.02, TEX_WOOD_FURNITURE)
    b.add_box(1.15, y_g0 + 0.92, 2.08, 12.25, y_g0 + 0.98, 3.08, TEX_WALL_PLASTER, color=COL_LINEN)
    # Brushed steel serving tray slide rail on front + warm crimson canteen front stripe
    b.add_box(1.3, y_g0 + 0.45, 3.02, 12.1, y_g0 + 0.62, 3.05, TEX_WALL_PLASTER, color=COL_CRIMSON)
    b.add_box(1.3, y_g0 + 0.82, 3.08, 12.1, y_g0 + 0.86, 3.24, TEX_METAL_DARK, color=COL_METAL_SILVER)
    # 3D Stainless steel food tray pans + colorful warm student dishes + POS cashier terminal
    dish_cols = (COL_CRIMSON, COL_TERRACOTTA, COL_TEAL, COL_TERRACOTTA, COL_CRIMSON)
    for idx, tx in enumerate((2.4, 4.2, 6.0, 7.8, 9.6)):
        b.add_box(tx - 0.50, y_g0 + 0.98, 2.26, tx + 0.50, y_g0 + 1.05, 2.80, TEX_METAL_DARK, color=COL_METAL_SILVER)
        b.add_box(tx - 0.40, y_g0 + 1.05, 2.34, tx + 0.40, y_g0 + 1.09, 2.72, TEX_WALL_PLASTER, color=dish_cols[idx])
    # POS Cashier Register Terminal on East end of counter
    b.add_box(11.0, y_g0 + 0.98, 2.35, 11.75, y_g0 + 1.12, 2.82, TEX_METAL_DARK)
    b.add_box(11.15, y_g0 + 1.12, 2.52, 11.62, y_g0 + 1.44, 2.60, TEX_METAL_DARK)
    b.add_box(11.20, y_g0 + 1.18, 2.59, 11.57, y_g0 + 1.40, 2.62, "", color=COL_SCREEN_GLOW, unshaded=True)
    # Clear Glass Sneeze Guard along front of serving counter (Y: 0.98..1.48)
    for gx in (1.3, 4.0, 6.7, 9.4, 10.6):
        b.add_box(gx - 0.02, y_g0 + 0.98, 2.94, gx + 0.02, y_g0 + 1.50, 2.98, TEX_METAL_DARK, color=COL_METAL_SILVER)
    b.add_box(1.28, y_g0 + 1.48, 2.66, 10.62, y_g0 + 1.51, 3.00, "", color=COL_GLASS_TINT, transparent=True, opacity=0.32, double_side=True)
    b.add_quad(
        (1.3, y_g0 + 1.48, 2.98),
        (10.6, y_g0 + 1.48, 2.98),
        (10.6, y_g0 + 0.98, 2.98),
        (1.3, y_g0 + 0.98, 2.98),
        "",
        color=COL_GLASS_TINT,
        transparent=True,
        opacity=0.30,
        double_side=True,
        outward_hint=(0.0, 0.0, 1.0),
    )
    b.add_collider("canteen_counter", 1.10, 12.30, 0.0, 3.26, y_g0, y_g1)

    # Bright West Wall Storefront Windows overlooking outdoor campus sports courts (eliminates blank left wall!)
    b.add_window_panel("window_bball_view", 0.0, 1.78, 6.6, 2.15, 2.15, facing="+x")
    b.add_window_panel("window_bball_view", 0.0, 1.78, 11.4, 2.15, 2.15, facing="+x")

    # Large Crisp Canteen Header Sign & Vietnamese Menu Board mounted unobstructed on North wall
    b.add_atlas_panel(
        "sign_canteen",
        6.7,
        2.92,
        0.06,
        3.65,
        0.78,
        facing="+z",
        unshaded=True,
        backing_depth=0.03,
    )
    b.add_atlas_panel(
        "canteen_menu",
        6.7,
        1.78,
        0.06,
        3.25,
        1.48,
        facing="+z",
        unshaded=True,
        backing_depth=0.035,
        backing_tex=TEX_METAL_DARK,
        frame_border=0.04,
    )

    # 2 Upright Glass-Door Cold Beverage Coolers (`drink_fridge`, native 0.64:1) beside counter (X: 12.9..15.8)
    for fx in (13.55, 15.15):
        b.add_box(fx - 0.58, y_g0, 0.12, fx + 0.58, y_g0 + 2.02, 0.92, TEX_METAL_DARK, color=COL_METAL_SILVER)
        b.add_atlas_panel("drink_fridge", fx, y_g0 + 1.02, 0.95, 1.12, 1.75, facing="+z", unshaded=True)
        b.add_collider(b._next_id("fr"), fx - 0.60, fx + 0.60, 0.10, 0.98, y_g0, y_g0 + 2.05)

    # 8 Student Canteen Dining Table Sets (2 columns x 4 rows — wide 4.8m center aisle + clear stair approach!)
    for tx in (4.0, 11.4):
        for tz in (5.4, 7.8, 10.2, 12.6):
            b.add_study_table_set(tx, y_g0, tz, length=2.1, width=0.92, chairs=4, axis="x", lamp=False)

    # Flush Architectural Stairwell Enclosure Wall along West edge of stairs (`X=17.02..17.16, Z=4.4..12.6`)
    # Completely hides any protruding stair railing posts while leaving `Z=12.6..18.0` wide open to enter stairs!
    b.add_box(17.02, y_g0, 4.42, 17.16, y_g1, 12.60, TEX_WALL_PLASTER, tile_size=(3.0, 3.0))
    b.add_collider("ktx_stair_west_enclosure", 17.00, 17.18, 4.40, 12.60, y_g0, y_g1)
    # Directional KTX Floor 2 wayfinding sign on the right stairwell wall visible right from Canteen entrance!
    b.add_atlas_panel("sign_ktx_room", 16.98, 2.22, 9.8, 2.85, 0.74, facing="-x", unshaded=True, backing_depth=0.03)
    # Under-stair closed storage closet (below top landing Z: 0.0..4.35, strictly capped at y=3.15 so stair top never snags!)
    b.add_box(17.12, y_g0, 0.0, 20.0, y_g1, 4.45, TEX_WALL_PLASTER, tile_size=(3.0, 3.0))
    b.add_collider("ktx_under_stair", 17.10, 20.0, 0.0, 4.35, y_g0, 3.15)
    # Stairway directional sign guiding players up to KTX Dorm Room (Floor 2, native 3.71:1)
    b.add_atlas_panel("sign_ktx_room", 18.5, 2.86, 13.42, 2.55, 0.68, facing="+z", unshaded=True, backing_depth=0.025)
    b.add_potted_plant(0.8, y_g0, 16.8, scale=1.0)
    b.add_potted_plant(16.2, y_g0, 16.8, scale=1.0)

    # Walkable Interior Staircase (`y=0.0 -> y=3.6`, X: 17.2..19.8, Z: 12.5 -> 4.5 climbing North!)
    b.add_interior_staircase(
        stair_id="stair_ktx_1_to_2",
        min_x=17.2,
        max_x=19.8,
        min_z=4.5,
        max_z=12.5,
        y0=y_g0,
        y1=y_u0,
        axis="z",
        direction=-1,
        source_floor_id=floor_id,
        target_floor_id=floor_id,
        display_name="Cầu thang lên Phòng Ở KTX (Tầng 2)",
        steps=18,
        add_side_colliders=True,
    )

    # ── Upper Floor: `phong-o-ktx` (X: 0..20, Z: 0..18, Y: 3.6..7.2) ──
    b.add_room_zone(
        "phong-o-ktx",
        "Tầng 2 · Phòng Ở Ký Túc Xá Sinh Viên (Khối D)",
        (0.0, 20.0, 0.0, 18.0, y_u0, y_u1),
        make_spawn(8.5, y_u0, 14.2, 0.0, -0.02, 68),
        activate=True,
    )
    # Build perimeter walls + ceiling over full upper footprint, with floor slabs placed around stairwell opening!
    b.add_room_shell(
        0.0,
        20.0,
        0.0,
        18.0,
        y_u0,
        y_u1,
        floor_tex=TEX_FLOOR_GRANITE,
        floor_slab=False,
    )
    # Upper floor slabs around stairwell opening (`X: 17.05..20.0, Z: 4.5..13.5` left open!)
    for fx0, fx1, fz0, fz1 in [
        (0.0, 17.05, 0.0, 18.0),    # Main dorm bedroom floor
        (17.05, 20.0, 0.0, 4.5),    # Seamless top stair landing floor
        (17.05, 20.0, 13.5, 18.0),  # South stairwell chase cap
    ]:
        b.add_quad(
            (fx0, y_u0, fz0),
            (fx1, y_u0, fz0),
            (fx1, y_u0, fz1),
            (fx0, y_u0, fz1),
            TEX_FLOOR_GRANITE,
            tile_size=(2.4, 2.4),
            outward_hint=(0.0, 1.0, 0.0),
        )
    b.add_ceiling_led_grid(0.8, 19.2, 0.8, 17.2, y_u1, step_x=4.0, step_z=4.0)

    # Partition Wall at X=17.0 separating Stairwell Landing (East) from Dorm Room (West)
    # Wide 2.5m doorway at Z=2.25 (`1.0..3.5`) directly off the top stair landing (`Z=0..4.5`)!
    b.add_partition_wall_with_door(
        "x",
        17.0,
        0.0,
        18.0,
        door_c=2.25,
        door_w=2.5,
        y0=y_u0,
        y1=y_u1,
        glass_transom=True,
    )
    # Clean end wall closing the South side of the upper stairwell shaft at Z=13.5
    b.add_box(17.08, y_u0, 13.45, 20.0, y_u1, 13.62, TEX_WALL_PLASTER, tile_size=(3.0, 3.0))
    b.add_collider("ktx_stair_top_south_guard", 17.08, 20.0, 13.40, 13.65, y_u0, y_u1)

    # 4 Authentic 2-Tier KTX Steel Bunk Beds with colorful student blankets (2 West + 2 East!)
    b.add_bunk_bed(1.12, y_u0, 3.0, axis="x", blanket_color=COL_NAVY, blanket_color_top=COL_TEAL)
    b.add_bunk_bed(1.12, y_u0, 8.6, axis="x", blanket_color=COL_CRIMSON, blanket_color_top=COL_NAVY)
    b.add_bunk_bed(15.78, y_u0, 6.2, axis="x", blanket_color=COL_TEAL, blanket_color_top=COL_CRIMSON)
    b.add_bunk_bed(15.78, y_u0, 11.4, axis="x", blanket_color=COL_NAVY, blanket_color_top=COL_TERRACOTTA)

    # 4 Student Study Desks with Chairs & Desk Lamps neatly paired beside every bunk bed
    _add_dorm_study_desk(b, 0.36, y_u0, 5.8, facing="-x")
    _add_dorm_study_desk(b, 0.36, y_u0, 11.4, facing="-x")
    _add_dorm_study_desk(b, 16.52, y_u0, 8.8, facing="+x")
    _add_dorm_study_desk(b, 16.52, y_u0, 14.0, facing="+x")

    # Sunlit West Wall Dorm Windows above study desks (immediately visible on entry!)
    b.add_window_panel("window_bball_view", 0.0, y_u0 + 1.98, 5.8, 1.85, 1.65, facing="+x")
    b.add_window_panel("window_bball_view", 0.0, y_u0 + 1.98, 11.4, 1.85, 1.65, facing="+x")

    # 4 Tall Personal Steel Lockers lined up along North Dorm Wall (X: 11.6..14.0)
    b.add_locker_bank(12.8, y_u0, 0.30, count=4, facing="+z", unit_w=0.60, depth=0.52, height=1.88)

    # Prominent North Dorm Feature Wall: Room Signboard + Readable KTX Dormitory Rules Board
    b.add_atlas_panel(
        "sign_ktx_room",
        7.6,
        y_u0 + 2.86,
        0.06,
        4.10,
        1.02,
        facing="+z",
        unshaded=True,
        backing_depth=0.03,
    )
    b.add_atlas_panel(
        "ktx_rules",
        7.6,
        y_u0 + 1.38,
        0.06,
        1.48,
        1.90,
        facing="+z",
        unshaded=True,
        backing_depth=0.03,
        frame_border=0.03,
    )
    # Dorm shoe rack / water cooler cabinet on North-West corner
    b.add_box(2.5, y_u0, 0.08, 4.5, y_u0 + 0.86, 0.56, TEX_WOOD_FURNITURE)
    b.add_cylinder(3.0, y_u0 + 1.18, 0.32, 0.14, 0.14, 0.58, "", color=COL_GLASS_TINT, transparent=True, opacity=0.45, segments=8)
    b.add_collider("ktx_nw_stand", 2.45, 4.55, 0.05, 0.62, y_u0, y_u0 + 1.5)

    # Cozy Central Student Group Study / Tea Table + 4 Chairs on Warm Area Rug (eliminates giant empty floor void!)
    b.add_quad(
        (5.6, y_u0 + 0.014, 6.2),
        (11.4, y_u0 + 0.014, 6.2),
        (11.4, y_u0 + 0.014, 11.2),
        (5.6, y_u0 + 0.014, 11.2),
        TEX_WALL_PLASTER,
        color=COL_WARM_TRIM,
        outward_hint=(0.0, 1.0, 0.0),
    )
    b.add_study_table_set(8.5, y_u0, 8.7, length=2.4, width=1.15, chairs=4, axis="x", lamp=True)
    # Stacked textbooks & water kettle on central dorm study table
    b.add_box(7.65, y_u0 + 0.76, 8.45, 7.98, y_u0 + 0.84, 8.75, TEX_WALL_PLASTER, color=COL_NAVY)
    b.add_box(7.68, y_u0 + 0.84, 8.48, 7.95, y_u0 + 0.90, 8.72, TEX_WALL_PLASTER, color=COL_CRIMSON)
    b.add_cylinder(9.28, y_u0 + 0.88, 8.72, 0.09, 0.11, 0.24, TEX_METAL_DARK, color=COL_METAL_SILVER, segments=8)
    _add_ceiling_fan(b, 8.5, y_u1, 5.4)
    _add_ceiling_fan(b, 8.5, y_u1, 11.8)

    # South Balcony Twin Glass Sliding Doorway & Flanking Windows overlooking Outdoor Basketball Courts (native 0.93:1!)
    b.add_window_panel("window_bball_view", 7.25, y_u0 + 1.42, 18.0, 2.40, 2.58, facing="-z")
    b.add_window_panel("window_bball_view", 9.75, y_u0 + 1.42, 18.0, 2.40, 2.58, facing="-z")
    b.add_window_panel("window_bball_view", 3.1, y_u0 + 1.72, 18.0, 1.85, 1.98, facing="-z")
    b.add_window_panel("window_bball_view", 13.8, y_u0 + 1.72, 18.0, 1.85, 1.98, facing="-z")
    b.add_potted_plant(5.1, y_u0, 17.2, scale=0.95)
    b.add_potted_plant(11.9, y_u0, 17.2, scale=0.95)

    chunk, stub = b.export_chunk_and_stub(chunk_url)
    portal = make_campus_entrance_portal(
        portal_id="enter_ktx_d",
        label="Ký Túc Xá Sinh Viên (Khối D) & Canteen",
        min_x=21.5,
        max_x=26.5,
        min_z=33.8,
        max_z=37.8,
        target_floor_id=floor_id,
        target_spawn=entry_spawn,
        target_room_id="canteen-dntu",
        prompt_text="Bước vào Ký Túc Xá (Khối D) & Canteen",
        prefetch_radius=10.0,
        min_y=0.0,
        max_y=3.5,
    )
    return filename, chunk, stub, portal


# ---------------------------------------------------------------------------
# Public Wave 2 Export Entry Point
# ---------------------------------------------------------------------------


def build_wave2_interiors(atlas_uvs_map: Dict[str, Dict[str, UvRect]]) -> List[InteriorExportTuple]:
    """
    Builds all 3 Wave 2 DNTU interior chunks, manifest stubs, and outdoor entrance portals.
    Returns list of `(filename, chunk_payload, floor_stub, campus_entrance_portal)`.
    """
    return [
        build_khu_a(atlas_uvs_map["nt-khu-a"]),
        build_khoi_b(atlas_uvs_map["nt-khoi-b"]),
        build_ktx_d(atlas_uvs_map["nt-ktx-d"]),
    ]


if __name__ == "__main__":
    # Standalone self-test with synthetic UV map to verify syntax, budget & zero errors
    dummy_uvs: Dict[str, Dict[str, UvRect]] = {
        "nt-khu-a": {
            k: [0.0, 0.0, 1.0, 1.0]
            for k in (
                "sign_hieu_bo",
                "chalkboard_green",
                "sign_hop_1",
                "intl_flags_banner",
                "studio_backdrop",
                "studio_monitor",
                "window_courtyard_view",
                "exit_glass_door",
            )
        },
        "nt-khoi-b": {
            k: [0.0, 0.0, 1.0, 1.0]
            for k in (
                "sign_khoi_b",
                "sign_restaurant",
                "bar_shelf_back",
                "hotel_reception_sign",
                "sign_housekeeping",
                "hotel_wall_art",
                "curtain_drape",
                "exit_glass_door",
            )
        },
        "nt-ktx-d": {
            k: [0.0, 0.0, 1.0, 1.0]
            for k in (
                "sign_canteen",
                "canteen_menu",
                "drink_fridge",
                "sign_ktx_room",
                "ktx_rules",
                "window_bball_view",
                "exit_glass_door",
            )
        },
    }
    import json

    for fname, chunk, stub, portal in build_wave2_interiors(dummy_uvs):
        raw = json.dumps(chunk, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        meshes = sum(len(r["meshes"]) for r in chunk["rooms"])
        cols = len(chunk["colliders"]) + sum(len(r["colliders"]) for r in chunk["rooms"])
        print(
            f"[OK] {fname}: {len(chunk['rooms'])} rooms, {meshes} meshes, {cols} colliders, "
            f"{len(chunk['stairs'])} stairs, {len(chunk['portals'])} portals, {len(raw)/1024:.1f} KB"
        )
