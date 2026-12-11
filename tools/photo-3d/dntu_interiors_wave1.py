#!/usr/bin/env python3
"""
DNTU 3D Building Interiors — Wave 1 (3 Flagship Buildings):
  1. `nt-thu-vien-c` — Trung Tâm Thông Tin - Thư Viện (C) (3 rooms)
  2. `nt-khu-g`      — Trung Tâm Tích Hợp (Khu G) (2 stories, 4 rooms + walkable staircase + live Gym mirror)
  3. `nt-nha-f`      — Khối Thực Hành Công Nghệ (Nhà F) (4 rooms along glass Innovation Lab spine)

Exports:
  `build_wave1_interiors(atlas_uvs_map) -> List[Tuple[str, Dict, Dict, Dict]]`
  returning `(chunk_filename, chunk_payload, floor_stub, campus_entrance_portal)` for each building.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Tuple

from dntu_interior_kit import (
    COL_CRIMSON,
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

CHUNK_URL_PREFIX = "/tour-dntu/interiors"
BuildingBundle = Tuple[str, Dict[str, Any], Dict[str, Any], Dict[str, Any]]


def _build_thu_vien_c(uvs: Dict[str, UvRect]) -> BuildingBundle:
    """
    1. Trung Tâm Thông Tin - Thư Viện (C) — 22m x 26m, ceiling 4.2m.
    Rooms: `sanh-thu-vien` -> `khu-doc-sach` -> `khu-opac-nhom`.
    """
    floor_id = "nt-thu-vien-c"
    filename = f"{floor_id}.json"
    chunk_url = f"{CHUNK_URL_PREFIX}/{filename}"
    return_spawn = make_spawn(51.6, 0.0, 111.5, 3.1416, 0.04)

    b = InteriorChunkBuilder(
        floor_id=floor_id,
        folder_name="thu-vien-c",
        display_name="Trung Tâm Thông Tin - Thư Viện (C)",
        atlas_filename="atlas_thuvien_c.webp",
        atlas_uvs=uvs,
        ceiling_height=4.2,
    )

    # ==================================================================
    # Room 1: Sảnh Đón & Quầy Thủ Thư (X: 0..22, Z: 18..26, Y: 0..4.2)
    # ==================================================================
    lobby_spawn = make_spawn(11.0, 0.0, 23.35, 0.05, 0.01, fov=68)
    b.add_room_zone(
        "sanh-thu-vien",
        "Sảnh Đón & Quầy Thủ Thư",
        (0.0, 22.0, 18.0, 26.0, 0.0, 4.2),
        lobby_spawn,
    )
    b.add_room_shell(
        0.0,
        22.0,
        18.0,
        26.0,
        0.0,
        4.2,
        floor_tex=TEX_FLOOR_GRANITE,
        wall_tex=TEX_WALL_PLASTER,
        ceiling_tex=TEX_CEILING_ACOUSTIC,
        open_walls={"north"},
    )
    b.add_ceiling_led_grid(0.5, 21.5, 18.4, 25.6, 4.2, step_x=4.2, step_z=3.6)

    # South exit door back to campus outside Library C
    b.add_exit_door_unit(
        11.0,
        0.0,
        26.0,
        "-z",
        return_spawn,
        label="Ra khuôn viên Trường DNTU",
        width=3.2,
        height=2.7,
        target_room_id="khoi-b-thu-vien-c",
    )
    b.add_potted_plant(8.6, 0.0, 25.3, scale=1.05)
    b.add_potted_plant(13.4, 0.0, 25.3, scale=1.05)

    # Sleek Clear-Acrylic RFID Library Security Gates (wide 3.2m central walkway X=9.4..12.6, unobstructed sightline!)
    for gx in (7.4, 9.4, 12.6):
        # Slim anodized aluminum base + narrow outer frame uprights + transparent acrylic panel
        b.add_box(gx - 0.055, 0.0, 20.12, gx + 0.055, 0.14, 20.68, TEX_METAL_DARK, color=COL_METAL_SILVER)
        b.add_box(gx - 0.025, 0.14, 20.14, gx + 0.025, 1.48, 20.20, TEX_METAL_DARK, color=COL_METAL_SILVER)
        b.add_box(gx - 0.025, 0.14, 20.60, gx + 0.025, 1.48, 20.66, TEX_METAL_DARK, color=COL_METAL_SILVER)
        b.add_box(gx - 0.03, 1.46, 20.14, gx + 0.03, 1.52, 20.66, TEX_METAL_DARK, color=COL_METAL_SILVER)
        b.add_quad(
            (gx, 1.46, 20.20),
            (gx, 1.46, 20.60),
            (gx, 0.14, 20.60),
            (gx, 0.14, 20.20),
            "",
            color=COL_GLASS_TINT,
            transparent=True,
            opacity=0.28,
            double_side=True,
        )
        b.add_box(gx - 0.035, 1.52, 20.32, gx + 0.035, 1.56, 20.48, "", color=COL_SCREEN_GLOW, unshaded=True)
        b.add_collider(f"rfid_{int(gx * 10)}", gx - 0.09, gx + 0.09, 20.10, 20.70, 0.0, 1.6)

    # Librarian L-shaped Reception Counter (West side X: 1.8..6.4, Z: 19.6..22.5, flush zero-overlap L-corner)
    b.add_reception_counter(2.0, 6.2, 0.0, 21.6, 22.5, front_facing="+z", height=1.06, accent_color=COL_NAVY)
    b.add_reception_counter(5.3, 6.2, 0.0, 19.6, 21.5, front_facing="+x", height=1.06, accent_color=COL_NAVY)
    # Two librarian OPAC monitors behind counter
    for lx in (3.1, 4.5):
        b.add_box(lx - 0.04, 1.06, 21.82, lx + 0.04, 1.18, 21.90, TEX_METAL_DARK)
        b.add_box(lx - 0.26, 1.18, 21.84, lx + 0.26, 1.52, 21.90, TEX_METAL_DARK)
        b.add_atlas_panel("opac_screen", lx, 1.35, 21.82, 0.48, 0.28, facing="-z", unshaded=True)
    b.add_potted_plant(1.1, 0.0, 24.8, scale=1.15)

    # East Lobby Reading Lounge (sofas + low oak coffee table + Stage Park windows)
    b.add_bench_or_sofa(17.6, 0.0, 20.4, length=2.8, facing="+z", style="sofa", color=COL_NAVY)
    b.add_bench_or_sofa(17.6, 0.0, 24.2, length=2.8, facing="-z", style="sofa", color=COL_NAVY)
    b.add_box(16.6, 0.0, 21.85, 18.6, 0.44, 22.75, TEX_WOOD_FURNITURE)
    b.add_collider("lib_coffee_tbl", 16.6, 18.6, 21.85, 22.75, 0.0, 0.6)
    b.add_window_panel("window_park_view", 22.0, 2.05, 20.3, 2.8, 2.45, facing="-x")
    b.add_window_panel("window_park_view", 22.0, 2.05, 23.7, 2.8, 2.45, facing="-x")

    # Partition Wall between Lobby & Reading Hall at Z = 18.0 (grand 3.6m archway)
    b.add_partition_wall_with_door(
        "z",
        18.0,
        0.0,
        22.0,
        door_c=11.0,
        door_w=3.6,
        y0=0.0,
        y1=4.2,
        door_h=2.7,
        glass_transom=True,
    )
    # Main Library Overhead Header Sign facing South (+Z) into Lobby
    b.add_atlas_panel(
        "lib_sign_main",
        11.0,
        3.74,
        18.13,
        5.6,
        0.72,
        facing="+z",
        unshaded=True,
        backing_depth=0.03,
        frame_border=0.03,
    )

    # ==================================================================
    # Room 2: Khu Đọc Sách Mở & Giá Sách (X: 0..22, Z: 7..18, Y: 0..4.2)
    # ==================================================================
    reading_spawn = make_spawn(11.6, 0.0, 14.2, 0.14, 0.0, fov=70)
    b.add_room_zone(
        "khu-doc-sach",
        "Khu Đọc Sách Mở & Giá Sách",
        (0.0, 22.0, 7.0, 18.0, 0.0, 4.2),
        reading_spawn,
    )
    b.add_room_shell(
        0.0,
        22.0,
        7.0,
        18.0,
        0.0,
        4.2,
        floor_tex=TEX_FLOOR_WOOD,
        wall_tex=TEX_WALL_PLASTER,
        ceiling_tex=TEX_CEILING_ACOUSTIC,
        open_walls={"south", "north"},
    )
    b.add_ceiling_led_grid(0.5, 21.5, 7.4, 17.6, 4.2, step_x=4.2, step_z=3.5)

    # Architectural columns separating Bookshelf Stacks (West) from Reading Hall (East)
    b.add_column(13.0, 0.0, 10.2, 4.2, size=0.46, color=COL_WARM_TRIM)
    b.add_column(13.0, 0.0, 14.8, 4.2, size=0.46, color=COL_WARM_TRIM)

    # 4 Tall West-Wall Bookshelves (facing +X)
    for bz in (8.5, 11.0, 13.5, 16.0):
        b.add_bookshelf_unit(0.32, 0.0, bz, length=2.2, height=2.25, facing="+x", depth=0.46, double_faced=False)

    # 16 Freestanding Double-Faced Bookshelf Stacks (4 neat rows x 4 units, 1.9m clear aisles!)
    for rz in (9.0, 11.4, 13.8, 16.2):
        for bx in (2.8, 5.0, 7.2, 9.4):
            b.add_bookshelf_unit(bx, 0.0, rz, length=2.0, height=2.12, facing="+z", depth=0.48, double_faced=True)

    # 2 Feature Display Shelves along South partition East flank
    b.add_bookshelf_unit(15.6, 0.0, 17.55, length=2.4, height=1.85, facing="-z", depth=0.44, double_faced=False)
    b.add_bookshelf_unit(19.2, 0.0, 17.55, length=2.4, height=1.85, facing="-z", depth=0.44, double_faced=False)

    # 6 Wooden Study Tables with Chairs & Warm Desk Lamps (East sunlit reading hall)
    for tz in (9.2, 12.5, 15.6):
        b.add_study_table_set(15.6, 0.0, tz, length=2.05, width=1.02, chairs=4, axis="x", lamp=True)
        b.add_study_table_set(19.5, 0.0, tz, length=2.05, width=1.02, chairs=4, axis="x", lamp=True)

    # 3 Large Panoramic East Windows overlooking Stage Park
    for wz in (9.2, 12.5, 15.6):
        b.add_window_panel("window_park_view", 22.0, 2.08, wz, 2.85, 2.55, facing="-x")

    # Partition Wall between Reading Hall & OPAC Zone at Z = 7.0 (3.2m clear archway)
    b.add_partition_wall_with_door(
        "z",
        7.0,
        0.0,
        22.0,
        door_c=11.0,
        door_w=3.2,
        y0=0.0,
        y1=4.2,
        door_h=2.6,
        glass_transom=True,
    )
    b.add_atlas_panel(
        "lib_sign_reading",
        11.0,
        3.70,
        7.13,
        4.6,
        0.70,
        facing="+z",
        unshaded=True,
        backing_depth=0.03,
        frame_border=0.03,
    )

    # ==================================================================
    # Room 3: Khu Tra Cứu OPAC & Học Nhóm (X: 0..22, Z: 0..7, Y: 0..4.2)
    # ==================================================================
    opac_spawn = make_spawn(11.0, 0.0, 5.7, 0.42, 0.0, fov=68)
    b.add_room_zone(
        "khu-opac-nhom",
        "Khu Tra Cứu OPAC & Học Nhóm",
        (0.0, 22.0, 0.0, 7.0, 0.0, 4.2),
        opac_spawn,
    )
    b.add_room_shell(
        0.0,
        22.0,
        0.0,
        7.0,
        0.0,
        4.2,
        floor_tex=TEX_FLOOR_GRANITE,
        wall_tex=TEX_WALL_PLASTER,
        ceiling_tex=TEX_CEILING_ACOUSTIC,
        open_walls={"south"},
    )
    b.add_ceiling_led_grid(0.5, 21.5, 0.5, 6.5, 4.2, step_x=4.2, step_z=3.2)

    # 8 OPAC Digital Catalog Workstations (2 neat rows of 4 on West side)
    for row_z in (1.5, 4.4):
        for px in (1.9, 3.55, 5.2, 6.85):
            b.add_computer_workstation(px, 0.0, row_z, facing_z=-1, screen_uv="opac_screen", desk_w=1.28, desk_d=0.68)

    # 2 Spacious 6-Chair Group Study Tables (East side)
    b.add_study_table_set(16.6, 0.0, 2.0, length=2.9, width=1.18, chairs=6, axis="x", lamp=True)
    b.add_study_table_set(16.6, 0.0, 5.0, length=2.9, width=1.18, chairs=6, axis="x", lamp=True)
    b.add_window_panel("window_park_view", 22.0, 2.08, 3.5, 3.8, 2.55, facing="-x")

    # Focal OPAC Header Banner on North Wall
    b.add_atlas_panel(
        "lib_sign_opac",
        11.0,
        3.15,
        0.06,
        5.0,
        0.82,
        facing="+z",
        unshaded=True,
        backing_depth=0.035,
        frame_border=0.03,
    )
    b.add_potted_plant(11.0, 0.0, 0.75, scale=1.1)

    chunk, stub = b.export_chunk_and_stub(chunk_url)
    entrance_portal = make_campus_entrance_portal(
        "enter_thu_vien_c",
        "Trung Tâm Thông Tin - Thư Viện (C)",
        49.0,
        54.2,
        106.8,
        109.6,
        floor_id,
        lobby_spawn,
        target_room_id="sanh-thu-vien",
        prompt_text="Bước vào Trung Tâm Thông Tin - Thư Viện (C)",
        prefetch_radius=10.0,
    )
    return filename, chunk, stub, entrance_portal


def _build_khu_g(uvs: Dict[str, UvRect]) -> BuildingBundle:
    """
    2. Trung Tâm Tích Hợp (Khu G) — 2 connected stories (26m x 22m, Y: 0..4.0 & 4.0..8.6):
      - Ground Floor (Y=0..4.0): `sanh-mot-cua` (AI Face Gate, 4-booth One-Stop counter, grand staircase),
                                 `phong-gym-fitness` (6 treadmills, weight rack, mats, real Reflector mirror!)
      - Upper Floor (Y=4.0..8.6): `phong-tin-hoc-ke-toan` (16 PCs in 4 rows, teacher podium),
                                  `hoi-truong-g` (grand stage, 16:9 LED backdrop, 6 tiered rows of 60 crimson seats!)
    """
    floor_id = "nt-khu-g"
    filename = f"{floor_id}.json"
    chunk_url = f"{CHUNK_URL_PREFIX}/{filename}"
    return_spawn = make_spawn(122.85, 0.0, 59.5, 3.1416, 0.05)

    b = InteriorChunkBuilder(
        floor_id=floor_id,
        folder_name="khu-g",
        display_name="Trung Tâm Tích Hợp (Khu G)",
        atlas_filename="atlas_khu_g.webp",
        atlas_uvs=uvs,
        ceiling_height=4.6,
    )

    # ==================================================================
    # Ground Room 1: Tầng 1 · Sảnh AI & Bộ Phận Một Cửa (X: 0..14, Z: 0..22, Y: 0..3.70)
    # Concrete ceiling slab sits at Y=3.70..4.00 (0.30m gap below Floor 2 floorY=4.00)
    # eliminating ceiling Z-fighting & Floor 2 HUD room overlap cleanly!
    # ==================================================================
    lobby_spawn = make_spawn(7.0, 0.0, 19.35, 0.0, 0.01, fov=68)
    b.add_room_zone(
        "sanh-mot-cua",
        "Tầng 1 · Sảnh AI & Bộ Phận Một Cửa",
        (0.0, 14.0, 0.0, 22.0, 0.0, 3.70),
        lobby_spawn,
    )
    # Build shell with ceiling_slab=False so we leave a clean stairwell opening at X:10.0..13.8, Z:3.0..10.4!
    b.add_room_shell(
        0.0,
        14.0,
        0.0,
        22.0,
        0.0,
        3.70,
        floor_tex=TEX_FLOOR_GRANITE,
        wall_tex=TEX_WALL_PLASTER,
        ceiling_tex=TEX_CEILING_ACOUSTIC,
        open_walls={"east"},
        ceiling_slab=False,
    )
    # Ground ceiling quads at Y=3.70 around the stairwell opening (X: 10.0..13.8, Z: 3.0..10.4 stays open!)
    for cx0, cx1, cz0, cz1 in [
        (0.0, 10.0, 0.0, 22.0),
        (10.0, 14.0, 10.4, 22.0),
        (10.0, 14.0, 0.0, 3.0),
    ]:
        b.add_quad(
            (cx0, 3.70, cz1),
            (cx1, 3.70, cz1),
            (cx1, 3.70, cz0),
            (cx0, 3.70, cz0),
            TEX_CEILING_ACOUSTIC,
            tile_size=(2.4, 2.4),
            outward_hint=(0.0, -1.0, 0.0),
        )
    # Crisp 0.30m concrete slab fascia rim lining the stairwell opening (Y: 3.70..4.00)
    b.add_box(9.94, 3.70, 3.0, 10.02, 4.00, 10.42, TEX_WALL_PLASTER, color=COL_WARM_TRIM)
    b.add_box(9.94, 3.70, 10.36, 13.94, 4.00, 10.44, TEX_WALL_PLASTER, color=COL_WARM_TRIM)
    b.add_box(9.94, 3.70, 2.96, 13.94, 4.00, 3.04, TEX_WALL_PLASTER, color=COL_WARM_TRIM)

    b.add_ceiling_led_grid(0.6, 9.4, 1.0, 21.0, 3.70, step_x=4.2, step_z=4.2)
    b.add_ceiling_led_grid(10.4, 13.6, 11.2, 21.0, 3.70, step_x=3.2, step_z=4.2)

    # Main Exit Door on South wall
    b.add_exit_door_unit(
        7.0,
        0.0,
        22.0,
        "-z",
        return_spawn,
        label="Ra khuôn viên Trường DNTU",
        width=3.4,
        height=2.65,
        target_room_id="trung-tam-tich-hop-g",
    )
    b.add_potted_plant(4.5, 0.0, 21.2, scale=1.05)
    b.add_potted_plant(9.5, 0.0, 21.2, scale=1.05)

    # AI Face Recognition Turnstile Gate Pillars (pushed cleanly to Z=14.6 so entry frames full arch unclipped!)
    for gx in (3.0, 5.1, 8.9, 11.0):
        b.add_box(gx - 0.12, 0.0, 14.15, gx + 0.12, 1.02, 15.10, TEX_METAL_DARK, color=COL_METAL_SILVER)
        b.add_box(gx - 0.09, 1.02, 14.55, gx + 0.09, 1.44, 14.68, TEX_METAL_DARK)
        b.add_box(gx - 0.07, 1.12, 14.68, gx + 0.07, 1.38, 14.71, "", color=COL_SCREEN_GLOW, unshaded=True)
        b.add_collider(f"ai_gate_{int(gx * 10)}", gx - 0.15, gx + 0.15, 14.10, 15.15, 0.0, 1.6)
    # Overhead AI Gate Arch Frame + Crisp Unclipped Sign (4.6m ahead of spawn!)
    b.add_box(4.98, 0.0, 14.52, 5.16, 3.32, 14.72, TEX_METAL_DARK)
    b.add_box(8.84, 0.0, 14.52, 9.02, 3.32, 14.72, TEX_METAL_DARK)
    b.add_box(4.98, 2.62, 14.48, 9.02, 3.32, 14.78, TEX_METAL_DARK, color=COL_NAVY)
    b.add_atlas_panel("sign_ai_gate", 7.0, 2.97, 14.80, 3.85, 0.60, facing="+z", unshaded=True)

    # Wide One-Stop Service Counter with 4 Service Booths along West side (X: 1.6..3.0, Z: 3.6..13.6)
    b.add_reception_counter(1.6, 3.0, 0.0, 3.6, 13.6, front_facing="+x", height=1.06, accent_color=COL_CRIMSON)
    # 4 service booths: glass dividers + staff PC monitors + visitor seats
    for bz in (4.8, 7.3, 9.8, 12.3):
        # Staff monitor on counter facing staff (-X) / dark back visible to visitors
        b.add_box(2.05, 1.06, bz - 0.25, 2.15, 1.44, bz + 0.25, TEX_METAL_DARK)
        b.add_atlas_panel("pc_screen", 2.02, 1.27, bz, 0.44, 0.28, facing="-x", unshaded=True)
        b._add_chair(3.55, 0.0, bz, facing="-x", seat_color=COL_NAVY, wood_seat=False)
    for div_z in (6.05, 8.55, 11.05):
        b.add_quad(
            (1.65, 1.68, div_z),
            (3.05, 1.68, div_z),
            (3.05, 1.06, div_z),
            (1.65, 1.06, div_z),
            "",
            color=COL_GLASS_TINT,
            transparent=True,
            opacity=0.28,
            double_side=True,
        )
    # Overhead One-Stop Service Sign & LED Queue Display on West Wall
    b.add_atlas_panel("sign_mot_cua", 0.06, 3.12, 8.6, 5.4, 0.76, facing="+x", unshaded=True, backing_depth=0.035, frame_border=0.03)
    b.add_atlas_panel("led_queue_board", 0.06, 2.10, 8.6, 3.3, 0.92, facing="+x", unshaded=True, backing_depth=0.035, frame_border=0.03)

    # Waiting Benches neatly aligned clear of AI gate & grand staircase approach
    b.add_bench_or_sofa(6.4, 0.0, 7.4, length=2.4, facing="-x", style="sofa", color=COL_NAVY)
    b.add_bench_or_sofa(6.4, 0.0, 10.6, length=2.4, facing="-x", style="sofa", color=COL_NAVY)

    # Clean architectural drywall cheek wall enclosing West edge of staircase (hides stray upper rail & guards Floor 2!)
    b.add_box(9.98, 0.0, 3.04, 10.16, 4.96, 10.42, TEX_WALL_PLASTER, tile_size=(3.0, 3.0))
    b.add_box(9.95, 4.96, 3.02, 10.19, 5.02, 10.44, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_collider("khu_g_stair_west_wall", 9.96, 10.18, 3.04, 10.44, 0.0, 5.1)

    # Grand Walkable Interior Staircase rising North from Y=0.0 (Z=10.4) -> Y=4.0 (Z=3.0)
    b.add_interior_staircase(
        stair_id="stair_khu_g_1_2",
        min_x=10.2,
        max_x=13.5,
        min_z=3.0,
        max_z=10.4,
        y0=0.0,
        y1=4.0,
        axis="z",
        direction=-1,
        source_floor_id=floor_id,
        target_floor_id=floor_id,
        display_name="Cầu Thang Lên Tầng 2 (Tin Học & Hội Trường)",
        steps=20,
        tread_tex=TEX_FLOOR_GRANITE,
    )

    # Ground-Floor Partition Wall between Lobby & Gym at X = 14.0 (2.8m clear doorway at Z=13.0)
    b.add_partition_wall_with_door(
        "x",
        14.0,
        0.0,
        22.0,
        door_c=13.0,
        door_w=2.8,
        y0=0.0,
        y1=3.70,
        door_h=2.45,
        glass_transom=True,
    )
    b.add_atlas_panel("sign_gym", 13.86, 3.34, 13.0, 2.7, 0.50, facing="-x", unshaded=True, backing_depth=0.03)

    # ==================================================================
    # Ground Room 2: Tầng 1 · Phòng GYM & Fitness (X: 14..26, Z: 0..22, Y: 0..3.70)
    # ==================================================================
    gym_spawn = make_spawn(15.6, 0.0, 14.0, -0.52, -0.02, fov=68)
    b.add_room_zone(
        "phong-gym-fitness",
        "Tầng 1 · Phòng GYM & Fitness",
        (14.0, 26.0, 0.0, 22.0, 0.0, 3.70),
        gym_spawn,
    )
    b.add_room_shell(
        14.0,
        26.0,
        0.0,
        22.0,
        0.0,
        3.70,
        floor_tex=TEX_FLOOR_GRANITE,
        floor_color="#606a74",
        wall_tex=TEX_WALL_PLASTER,
        ceiling_tex=TEX_CEILING_ACOUSTIC,
        open_walls={"west"},
    )
    b.add_ceiling_led_grid(14.6, 25.4, 0.8, 21.2, 3.70, step_x=3.8, step_z=4.2)

    # 6 Commercial Treadmills (2 clean rows of 3 facing North toward live wall mirror!)
    for tz in (4.8, 8.6):
        for tx in (16.5, 19.8, 23.1):
            b.add_treadmill(tx, 0.0, tz, facing_z=-1)

    # Real Planar Wall Mirror on North Wall (automatically falls back to static glass on mobile!)
    b.add_mirror(
        "mirror_gym_north",
        (20.0, 1.48, 0.08),
        width=7.4,
        height=2.12,
        rotation_y=0.0,
        texture_size=512,
        max_distance=14.0,
        frame=True,
    )
    b.add_atlas_panel("sign_gym", 20.0, 3.16, 0.06, 4.6, 0.68, facing="+z", unshaded=True, backing_depth=0.03)
    # Motivational Athletic Posters along East Wall
    b.add_atlas_panel("gym_poster", 25.92, 1.95, 6.2, 2.2, 1.40, facing="-x", unshaded=True, backing_depth=0.03, frame_border=0.03)
    b.add_atlas_panel("gym_poster", 25.92, 1.95, 12.2, 2.2, 1.40, facing="-x", unshaded=True, backing_depth=0.03, frame_border=0.03)

    # Heavy 2-Tier Dumbbell Weight Rack along East Wall + 2 Weight Benches
    b.add_box(24.9, 0.0, 15.0, 25.6, 0.92, 20.2, TEX_METAL_DARK)
    for dz in (15.6, 16.6, 17.6, 18.6, 19.6):
        b.add_cylinder(25.25, 1.00, dz, 0.11, 0.11, 0.34, TEX_METAL_DARK, color=COL_METAL_SILVER, segments=8, rotation=(0.0, 0.0, math.pi * 0.5))
    b.add_collider("gym_weight_rack", 24.85, 25.65, 14.95, 20.25, 0.0, 1.3)
    for bz in (16.4, 19.0):
        b.add_box(21.2, 0.0, bz - 0.22, 22.8, 0.46, bz + 0.22, TEX_METAL_DARK)
        b.add_box(21.25, 0.46, bz - 0.20, 22.75, 0.56, bz + 0.20, TEX_WALL_PLASTER, color=COL_CRIMSON)
        b.add_collider(f"gym_bench_{int(bz * 10)}", 21.15, 22.85, bz - 0.26, bz + 0.26, 0.0, 0.8)

    # 3 Exercise / Yoga Mats in South-West Stretching Zone
    for idx, mx in enumerate((15.6, 17.4, 19.2)):
        mat_col = COL_TEAL if idx % 2 == 0 else COL_NAVY
        b.add_box(mx - 0.42, 0.0, 16.4, mx + 0.42, 0.028, 19.0, TEX_WALL_PLASTER, color=mat_col)

    # ==================================================================
    # Upper Room 3: Tầng 2 · Phòng Thực Hành Tin Học - Kế Toán (X: 0..14, Z: 0..22, Y: 4.0..8.6)
    # Includes the Upper Staircase Landing at X: 10..14, Z: 0..3.0 so players walk smoothly
    # off the staircase either West into IT Lab OR East into Grand Auditorium!
    # ==================================================================
    it_spawn = make_spawn(4.8, 4.0, 19.6, 0.0, -0.02, fov=68)
    b.add_room_zone(
        "phong-tin-hoc-ke-toan",
        "Tầng 2 · Phòng Thực Hành Tin Học - Kế Toán",
        (0.0, 14.0, 0.0, 22.0, 4.0, 8.6),
        it_spawn,
    )
    b.add_room_shell(
        0.0,
        14.0,
        0.0,
        22.0,
        4.0,
        8.6,
        floor_tex=TEX_FLOOR_GRANITE,
        wall_tex=TEX_WALL_PLASTER,
        ceiling_tex=TEX_CEILING_ACOUSTIC,
        open_walls={"east"},
        floor_slab=False,
    )
    # Upper floor slabs around the open stairwell (X: 10.0..13.8, Z: 3.0..10.4 stays open!)
    for fx0, fx1, fz0, fz1 in [
        (0.0, 10.0, 0.0, 22.0),
        (10.0, 14.0, 10.4, 22.0),
        (10.0, 14.0, 0.0, 3.0),
    ]:
        b.add_quad(
            (fx0, 4.0, fz0),
            (fx1, 4.0, fz0),
            (fx1, 4.0, fz1),
            (fx0, 4.0, fz1),
            TEX_FLOOR_GRANITE,
            tile_size=(2.4, 2.4),
            outward_hint=(0.0, 1.0, 0.0),
        )
    # Stairwell South Upper Balcony Safety Guardrail (clean brushed-silver rail + clear glass, zero stray wood strip!)
    b.add_box(10.0, 4.98, 10.36, 13.95, 5.05, 10.45, TEX_METAL_DARK, color=COL_METAL_SILVER)
    b.add_quad((10.0, 4.98, 10.41), (13.95, 4.98, 10.41), (13.95, 4.05, 10.41), (10.0, 4.05, 10.41), "", color=COL_GLASS_TINT, transparent=True, opacity=0.28, double_side=True)
    b.add_collider("stair_guard_s", 9.95, 13.95, 10.30, 10.50, 4.0, 5.4)
    # Solid glass partition separating IT Lab (X: 0..9.8) from Stairwell Landing (X: 10..14), with 2.4m door at Z=1.5!
    b.add_glass_partition("x", 9.8, 0.0, 22.0, 4.0, 8.6, door_c=1.5, door_w=2.4, door_h=2.55)
    b.add_ceiling_led_grid(0.6, 13.4, 0.8, 21.2, 8.6, step_x=4.2, step_z=4.2)

    # Teacher Podium & Whiteboard at North end of IT Lab (X: 0..9.8)
    b.add_box(2.0, 4.0, 1.2, 7.6, 4.16, 3.2, TEX_FLOOR_WOOD)
    b.add_podium(4.8, 4.16, 2.3)
    b.add_atlas_panel("sign_it_lab", 4.8, 7.25, 0.06, 5.2, 0.80, facing="+z", unshaded=True, backing_depth=0.035, frame_border=0.03)
    # Crisp white projection screen board behind teacher podium
    b.add_box(2.6, 5.10, 0.02, 7.0, 6.65, 0.08, TEX_METAL_DARK)
    b.add_box(2.68, 5.18, 0.08, 6.92, 6.57, 0.11, TEX_WALL_PLASTER, color=COL_LINEN, unshaded=True)

    # 16 Computer Workstations in 4 Clean Rows (4 PCs per row, wide central aisle X=4.0..5.6)
    for rz in (6.2, 9.6, 13.0, 16.4):
        for px in (1.55, 3.15, 6.45, 8.05):
            b.add_computer_workstation(px, 4.0, rz, facing_z=-1, screen_uv="pc_screen", desk_w=1.24, desk_d=0.66)

    # Upper-Floor Partition Wall between Staircase Landing & Grand Auditorium at X = 14.0 (2.4m entrance at Z=1.5)
    b.add_partition_wall_with_door(
        "x",
        14.0,
        0.0,
        22.0,
        door_c=1.5,
        door_w=2.4,
        y0=4.0,
        y1=8.6,
        door_h=2.65,
        glass_transom=True,
    )

    # ==================================================================
    # Upper Room 4: Tầng 2 · Hội Trường Trung Tâm Tích Hợp (X: 14..26, Z: 0..22, Y: 4.0..8.6)
    # ==================================================================
    aud_spawn = make_spawn(20.0, 4.0, 2.6, 3.1416, -0.04, fov=70)
    b.add_room_zone(
        "hoi-truong-g",
        "Tầng 2 · Hội Trường Trung Tâm Tích Hợp",
        (14.0, 26.0, 0.0, 22.0, 4.0, 8.6),
        aud_spawn,
    )
    b.add_room_shell(
        14.0,
        26.0,
        0.0,
        22.0,
        4.0,
        8.6,
        floor_tex=TEX_FLOOR_WOOD,
        wall_tex=TEX_WALL_PLASTER,
        wall_color=COL_WARM_TRIM,
        ceiling_tex=TEX_CEILING_ACOUSTIC,
        open_walls={"west"},
    )
    b.add_ceiling_led_grid(14.8, 25.2, 1.0, 21.0, 8.6, step_x=3.6, step_z=4.2)

    # Decorative acoustic wood wall pilasters along East & West auditorium walls
    for az in (4.0, 8.0, 12.0, 16.0):
        b.add_box(25.82, 4.0, az - 0.22, 26.0, 8.6, az + 0.22, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
        b.add_box(14.08, 4.0, az - 0.22, 14.24, 8.6, az + 0.22, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)

    # Crimson Ceremonial Carpet Runner down Center Aisle (X: 19.15..20.85, Z: 3.4..17.2)
    b.add_quad(
        (19.15, 4.012, 3.4),
        (20.85, 4.012, 3.4),
        (20.85, 4.012, 17.2),
        (19.15, 4.012, 17.2),
        TEX_WALL_PLASTER,
        color=COL_CRIMSON,
        outward_hint=(0.0, 1.0, 0.0),
    )

    # 6 Tiered Rows of Crimson Theater Seats (5 left + 5 right = 60 seats total!)
    # Continuous stepped amphitheater platforms rising gently toward back with 2.0m center carpet aisle!
    for row_idx in range(6):
        rz = 13.8 - row_idx * 1.55  # 13.8, 12.25, 10.7, 9.15, 7.6, 6.05
        y_tier = 4.08 + row_idx * 0.14  # 4.08 .. 4.78
        b.add_auditorium_row(15.2, 19.0, y_tier, rz, seats=5, facing_z=1, row_depth=1.54, floor_base_y=4.0)
        b.add_auditorium_row(21.0, 24.8, y_tier, rz, seats=5, facing_z=1, row_depth=1.54, floor_base_y=4.0)

    # Grand Elevated Wooden Stage at South End (Z: 17.4..21.8, Y: 4.0..4.42 -> walkable step!)
    b.add_box(14.4, 4.0, 17.4, 25.6, 4.42, 21.95, TEX_FLOOR_WOOD)
    b.add_box(14.4, 4.0, 17.36, 25.6, 4.44, 17.44, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    # Wide central ceremonial steps onto stage
    b.add_box(18.6, 4.0, 16.95, 21.4, 4.21, 17.4, TEX_FLOOR_WOOD)
    # Speaking Podium on stage + decorative crimson velvet curtain wings flanking stage
    b.add_podium(17.8, 4.42, 18.6)
    b.add_box(14.2, 4.42, 21.35, 15.6, 8.5, 21.95, TEX_WALL_PLASTER, color=COL_CRIMSON)
    b.add_box(24.4, 4.42, 21.35, 25.8, 8.5, 21.95, TEX_WALL_PLASTER, color=COL_CRIMSON)
    b.add_potted_plant(15.4, 4.42, 18.2, scale=1.15)
    b.add_potted_plant(24.6, 4.42, 18.2, scale=1.15)

    # Massive Glowing 16:9 Stage LED Backdrop ("HỘI TRƯỜNG TRUNG TÂM TÍCH HỢP · ĐH CÔNG NGHỆ ĐỒNG NAI")
    b.add_atlas_panel(
        "auditorium_led",
        20.0,
        6.55,
        21.84,
        8.2,
        3.15,
        facing="-z",
        unshaded=True,
        backing_depth=0.06,
        frame_border=0.08,
    )

    chunk, stub = b.export_chunk_and_stub(chunk_url)
    entrance_portal = make_campus_entrance_portal(
        "enter_khu_g",
        "Trung Tâm Tích Hợp (Khu G)",
        119.5,
        126.2,
        53.2,
        56.5,
        floor_id,
        lobby_spawn,
        target_room_id="sanh-mot-cua",
        prompt_text="Bước vào Trung Tâm Tích Hợp (Khu G)",
        prefetch_radius=10.0,
    )
    return filename, chunk, stub, entrance_portal


def _build_nha_f(uvs: Dict[str, UvRect]) -> BuildingBundle:
    """
    3. Khối Thực Hành Công Nghệ (Nhà F) — 22m x 28m, ceiling 4.0m.
    4 connected high-tech rooms along glass-walled Innovation Lab spine:
      - `hanh-lang-innovation` (central spine + Idea Hub + glass display walls)
      - `phong-vr-lab`         (6 VR workstations + room-scale VR play mat)
      - `khu-in-3d-src`        (8 detailed 3D printers + 3D scanner pedestal + SRC bench)
      - `phong-dien-tu-smc`    (6 SMC electrical automation trainer benches + industrial cabinets)
    """
    floor_id = "nt-nha-f"
    filename = f"{floor_id}.json"
    chunk_url = f"{CHUNK_URL_PREFIX}/{filename}"
    return_spawn = make_spawn(96.75, 0.0, 60.2, 3.1416, 0.05)

    b = InteriorChunkBuilder(
        floor_id=floor_id,
        folder_name="nha-f",
        display_name="Khối Thực Hành Công Nghệ (Nhà F)",
        atlas_filename="atlas_nha_f.webp",
        atlas_uvs=uvs,
        ceiling_height=4.0,
    )

    # ==================================================================
    # Room 1: Hành Lang Innovation Lab & Idea Hub (X: 7.5..14.5, Z: 0..28, Y: 0..4.0)
    # ==================================================================
    spine_spawn = make_spawn(11.0, 0.0, 25.0, 0.0, 0.02, fov=68)
    b.add_room_zone(
        "hanh-lang-innovation",
        "Hành Lang Innovation Lab & Idea Hub",
        (7.5, 14.5, 0.0, 28.0, 0.0, 4.0),
        spine_spawn,
    )
    b.add_room_shell(
        7.5,
        14.5,
        0.0,
        28.0,
        0.0,
        4.0,
        floor_tex=TEX_FLOOR_GRANITE,
        wall_tex=TEX_WALL_PLASTER,
        ceiling_tex=TEX_CEILING_ACOUSTIC,
        open_walls={"west", "east"},
    )
    b.add_ceiling_led_grid(8.0, 14.0, 0.8, 27.2, 4.0, step_x=3.2, step_z=4.2)

    # Sleek Glass Display Partition Walls lining West (X=7.5) & East (X=14.5) with wide doorways!
    b.add_glass_partition("x", 7.5, 14.0, 28.0, 0.0, 4.0, door_c=21.0, door_w=2.4, door_h=2.55)
    b.add_glass_partition("x", 7.5, 0.0, 14.0, 0.0, 4.0, door_c=7.0, door_w=2.4, door_h=2.55)
    b.add_glass_partition("x", 14.5, 0.0, 28.0, 0.0, 4.0, door_c=14.0, door_w=2.6, door_h=2.55)

    # South Exit Door back to Nhà F crimson portal outside
    b.add_exit_door_unit(
        11.0,
        0.0,
        28.0,
        "-z",
        return_spawn,
        label="Ra khuôn viên Trường DNTU",
        width=3.2,
        height=2.65,
        target_room_id="nha-f-cong-nghe",
    )
    b.add_potted_plant(8.5, 0.0, 27.2, scale=1.05)
    b.add_potted_plant(13.5, 0.0, 27.2, scale=1.05)

    # Welcome Crimson Tech Archway + Innovation Lab Header Sign (positioned at Z=19.55, 5.4m ahead of spawn -> zero top clipping!)
    b.add_box(7.55, 0.0, 19.45, 7.85, 3.95, 19.75, TEX_WALL_PLASTER, color=COL_CRIMSON)
    b.add_box(14.15, 0.0, 19.45, 14.45, 3.95, 19.75, TEX_WALL_PLASTER, color=COL_CRIMSON)
    b.add_box(7.55, 2.95, 19.40, 14.45, 3.85, 19.80, TEX_WALL_PLASTER, color=COL_CRIMSON)
    b.add_atlas_panel("sign_innovation", 11.0, 3.40, 19.83, 5.4, 0.74, facing="+z", unshaded=True)
    # Matching Focal Innovation Sign on North Wall
    b.add_atlas_panel("sign_innovation", 11.0, 3.05, 0.06, 5.6, 0.85, facing="+z", unshaded=True, backing_depth=0.035, frame_border=0.03)

    # Wayfinding signs mounted cleanly above each lab glass doorway (clear of crimson welcome arch at Z=19.45!)
    b.add_atlas_panel("sign_vr_lab", 7.60, 3.30, 22.0, 2.5, 0.52, facing="+x", unshaded=True, backing_depth=0.03)
    b.add_atlas_panel("sign_3d_print", 7.60, 3.30, 7.0, 2.5, 0.52, facing="+x", unshaded=True, backing_depth=0.03)
    b.add_atlas_panel("sign_smc_elec", 14.40, 3.30, 14.0, 2.8, 0.54, facing="-x", unshaded=True, backing_depth=0.03)

    # Idea Hub Round Brainstorm Table + 6 Chairs (center at X=11.0, Z=14.0 -> 2.4m clear walkways on both sides!)
    b.add_cylinder(11.0, 0.36, 14.0, 0.16, 0.34, 0.72, TEX_METAL_DARK, segments=10)
    b.add_cylinder(11.0, 0.75, 14.0, 1.05, 1.05, 0.06, TEX_WOOD_FURNITURE, segments=12)
    for k in range(6):
        ang = k * (math.tau / 6.0)
        chx = 11.0 + math.cos(ang) * 1.28
        chz = 14.0 + math.sin(ang) * 1.28
        if abs(math.cos(ang)) >= abs(math.sin(ang)):
            face = "-x" if math.cos(ang) > 0 else "+x"
        else:
            face = "-z" if math.sin(ang) > 0 else "+z"
        b._add_chair(chx, 0.0, chz, facing=face, seat_color=COL_NAVY, wood_seat=False)
    b.add_collider("idea_hub_tbl", 9.6, 12.4, 12.6, 15.4, 0.0, 1.0)

    # Freestanding Idea Hub Whiteboard Wall at Z = 5.4 (walkable around both left & right sides!)
    b.add_box(9.35, 0.0, 5.25, 12.65, 2.35, 5.50, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_atlas_panel("whiteboard_ideas", 11.0, 1.48, 5.53, 3.0, 1.45, facing="+z", unshaded=True)
    b.add_atlas_panel("whiteboard_ideas", 11.0, 1.48, 5.22, 3.0, 1.45, facing="-z", unshaded=True)
    b.add_collider("idea_whiteboard", 9.30, 12.70, 5.20, 5.55, 0.0, 2.4)

    # Innovation Robot / Tech Prototype Display Pedestals (clear North of crimson arch)
    for px in (9.1, 12.9):
        b.add_box(px - 0.36, 0.0, 17.8, px + 0.36, 0.96, 18.5, TEX_WALL_PLASTER, color=COL_LINEN)
        b.add_box(px - 0.16, 0.96, 18.00, px + 0.16, 1.38, 18.30, TEX_METAL_DARK, color=COL_NAVY)
        b.add_box(px - 0.34, 0.96, 17.82, px + 0.34, 1.56, 18.48, "", color=COL_GLASS_TINT, transparent=True, opacity=0.25)
        b.add_collider(f"proto_{int(px * 10)}", px - 0.40, px + 0.40, 17.75, 18.55, 0.0, 1.6)

    # ==================================================================
    # Room 2: Phòng Thực Tế Ảo · VR / AR Lab (X: 0..7.5, Z: 14.02..28, Y: 0..4.0)
    # ==================================================================
    vr_spawn = make_spawn(6.1, 0.0, 21.8, 1.18, 0.0, fov=68)
    b.add_room_zone(
        "phong-vr-lab",
        "Phòng Thực Tế Ảo · VR / AR Lab",
        (0.0, 7.5, 14.0, 28.0, 0.0, 4.0),
        vr_spawn,
    )
    b.add_room_shell(
        0.0,
        7.5,
        14.02,
        28.0,
        0.0,
        4.0,
        floor_tex=TEX_FLOOR_WOOD,
        wall_tex=TEX_WALL_PLASTER,
        ceiling_tex=TEX_CEILING_ACOUSTIC,
        open_walls={"east"},
    )
    b.add_ceiling_led_grid(0.6, 6.9, 14.6, 27.4, 4.0, step_x=3.2, step_z=4.2)

    # 6 High-Spec VR Workstations (3 along West wall + 3 along South wall) + 3D VR Headsets on Desks!
    for vz in (17.2, 20.6, 24.0):
        b.add_computer_workstation(1.05, 0.0, vz, screen_uv="vr_screen", facing="-x", desk_w=1.36, desk_d=0.72)
        # Sleek matte VR Headset resting on each West desk
        b.add_box(0.86, 0.76, vz + 0.30, 1.06, 0.87, vz + 0.50, TEX_METAL_DARK)
        b.add_box(1.05, 0.79, vz + 0.33, 1.08, 0.84, vz + 0.47, "", color=COL_SCREEN_GLOW, unshaded=True)
    for vx in (2.0, 3.75, 5.5):
        b.add_computer_workstation(vx, 0.0, 26.8, screen_uv="vr_screen", facing="+z", desk_w=1.32, desk_d=0.70)

    # Open Room-Scale VR Tracking Play Mat + Dual Corner Base Station Tripods
    b.add_box(3.1, 0.0, 16.5, 6.2, 0.025, 21.2, TEX_WALL_PLASTER, color=COL_TEAL)
    b.add_box(3.35, 0.025, 16.75, 5.95, 0.036, 20.95, TEX_METAL_DARK, color="#394352")
    for tx, tz in [(3.0, 16.4), (6.3, 21.3)]:
        b.add_cylinder(tx, 1.05, tz, 0.025, 0.035, 2.1, TEX_METAL_DARK, segments=6)
        b.add_box(tx - 0.07, 2.08, tz - 0.07, tx + 0.07, 2.22, tz + 0.07, TEX_METAL_DARK)
        b.add_box(tx - 0.04, 2.12, tz - 0.08, tx + 0.04, 2.18, tz + 0.08, "", color=COL_SCREEN_GLOW, unshaded=True)

    # VR Lab Main West Feature Wall (Header Sign + Big Wall-Mounted VR Showcase Display!) & North Whiteboard
    b.add_atlas_panel("sign_vr_lab", 0.06, 3.24, 20.6, 4.2, 0.68, facing="+x", unshaded=True, backing_depth=0.03, frame_border=0.03)
    b.add_atlas_panel("vr_screen", 0.06, 2.10, 20.6, 2.55, 1.48, facing="+x", unshaded=True, backing_depth=0.04, frame_border=0.03)
    b.add_atlas_panel("sign_vr_lab", 3.75, 3.25, 14.08, 4.4, 0.72, facing="+z", unshaded=True, backing_depth=0.03, frame_border=0.03)
    b.add_atlas_panel("whiteboard_ideas", 3.75, 1.72, 14.08, 2.8, 1.32, facing="+z", unshaded=True, backing_depth=0.03, frame_border=0.03)

    # ==================================================================
    # Room 3: Khu Công Nghệ In 3D & CLB SRC (X: 0..7.5, Z: 0..13.98, Y: 0..4.0)
    # ==================================================================
    p3d_spawn = make_spawn(6.1, 0.0, 6.8, 1.38, -0.01, fov=68)
    b.add_room_zone(
        "khu-in-3d-src",
        "Khu Công Nghệ In 3D · CLB SRC",
        (0.0, 7.5, 0.0, 14.0, 0.0, 4.0),
        p3d_spawn,
    )
    b.add_room_shell(
        0.0,
        7.5,
        0.0,
        13.98,
        0.0,
        4.0,
        floor_tex=TEX_FLOOR_GRANITE,
        wall_tex=TEX_WALL_PLASTER,
        ceiling_tex=TEX_CEILING_ACOUSTIC,
        open_walls={"east"},
    )
    b.add_ceiling_led_grid(0.6, 6.9, 0.6, 13.4, 4.0, step_x=3.2, step_z=4.2)

    # West Steel Lab Bench (5 3D Printers!) + Wall-Mounted Filament & Prototype Display Shelf!
    b.add_box(0.35, 0.72, 1.5, 1.35, 0.78, 12.5, TEX_WOOD_FURNITURE)
    for leg_z in (1.7, 5.2, 8.8, 12.3):
        b.add_box(0.40, 0.0, leg_z - 0.04, 1.30, 0.72, leg_z + 0.04, TEX_METAL_DARK)
    b.add_collider("bench_3d_west", 0.35, 1.38, 1.48, 12.52, 0.0, 1.45)
    spool_colors = (COL_CRIMSON, COL_NAVY, COL_TEAL, COL_TERRACOTTA, COL_CRIMSON)
    for idx, pz in enumerate((2.5, 4.7, 6.9, 9.1, 11.3)):
        b.add_3d_printer_unit(0.85, 0.78, pz, spool_color=spool_colors[idx])
    # Wall showcase shelf above West printers with colorful 3D-printed models + big centered West sign!
    b.add_box(0.04, 2.02, 2.0, 0.36, 2.08, 11.8, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    for idx, sz in enumerate((2.8, 4.5, 6.2, 7.9, 9.6, 11.0)):
        mcol = spool_colors[idx % len(spool_colors)]
        b.add_cylinder(0.20, 2.22, sz, 0.08, 0.11, 0.28, TEX_WALL_PLASTER, color=mcol, segments=8)
    b.add_atlas_panel("sign_3d_print", 0.06, 3.12, 6.9, 4.8, 0.78, facing="+x", unshaded=True, backing_depth=0.035, frame_border=0.03)

    # North Steel Lab Bench (3 More 3D Printers -> 8 Total!)
    b.add_box(2.1, 0.72, 0.45, 6.5, 0.78, 1.45, TEX_WOOD_FURNITURE)
    for leg_x in (2.25, 4.3, 6.35):
        b.add_box(leg_x - 0.04, 0.0, 0.50, leg_x + 0.04, 0.72, 1.40, TEX_METAL_DARK)
    b.add_collider("bench_3d_north", 2.08, 6.52, 0.42, 1.48, 0.0, 1.45)
    for idx, px in enumerate((2.85, 4.3, 5.75)):
        b.add_3d_printer_unit(px, 0.78, 0.95, spool_color=spool_colors[(idx + 1) % len(spool_colors)])

    # 3D Optical Scanner Pedestal & Turntable (placed cleanly off-axis at Z=9.8 so entry sightline is wide open!)
    b.add_box(3.85, 0.0, 9.35, 4.75, 0.88, 10.25, TEX_WOOD_FURNITURE, color=COL_WOOD_DARK)
    b.add_cylinder(4.3, 0.91, 9.8, 0.32, 0.34, 0.06, TEX_METAL_DARK, segments=12)
    b.add_cylinder(4.3, 1.12, 9.8, 0.09, 0.13, 0.34, TEX_WALL_PLASTER, color=COL_CRIMSON, segments=10)
    # Optical scanner camera mast
    b.add_box(3.58, 0.0, 9.76, 3.66, 1.50, 9.84, TEX_METAL_DARK, color=COL_METAL_SILVER)
    b.add_box(3.58, 1.22, 9.66, 3.78, 1.42, 9.94, TEX_METAL_DARK)
    b.add_collider("scanner_pedestal", 3.54, 4.80, 9.30, 10.30, 0.0, 1.6)

    # SRC Slicing CAD Workstations along South Wall
    b.add_computer_workstation(3.0, 0.0, 12.8, screen_uv="vr_screen", facing="+z", desk_w=1.35, desk_d=0.68)
    b.add_computer_workstation(4.9, 0.0, 12.8, screen_uv="vr_screen", facing="+z", desk_w=1.35, desk_d=0.68)

    b.add_atlas_panel("sign_3d_print", 3.75, 3.18, 0.06, 4.8, 0.78, facing="+z", unshaded=True, backing_depth=0.035, frame_border=0.03)

    # ==================================================================
    # Room 4: Phòng Thực Hành Điện - Điện Tử & SMC (X: 14.5..22.0, Z: 0..28, Y: 0..4.0)
    # ==================================================================
    smc_spawn = make_spawn(15.8, 0.0, 14.0, -1.18, 0.0, fov=68)
    b.add_room_zone(
        "phong-dien-tu-smc",
        "Phòng Thực Hành Điện - Điện Tử & SMC",
        (14.5, 22.0, 0.0, 28.0, 0.0, 4.0),
        smc_spawn,
    )
    b.add_room_shell(
        14.5,
        22.0,
        0.0,
        28.0,
        0.0,
        4.0,
        floor_tex=TEX_FLOOR_GRANITE,
        wall_tex=TEX_WALL_PLASTER,
        ceiling_tex=TEX_CEILING_ACOUSTIC,
        open_walls={"west"},
    )
    b.add_ceiling_led_grid(15.0, 21.5, 0.8, 27.2, 4.0, step_x=3.2, step_z=4.2)

    # 6 Electrical Automation & SMC Trainer Benches with Upright `elec_board` Panels
    trainer_specs = [
        (4.2, "+z"),
        (7.6, "+z"),
        (11.0, "+z"),
        (17.4, "-z"),
        (20.8, "-z"),
        (24.2, "-z"),
    ]
    for bz, face in trainer_specs:
        cx = 18.2
        s = 1.0 if face == "+z" else -1.0
        # Steel bench frame + insulated oak tabletop
        b.add_box(cx - 1.35, 0.76, bz - 0.44, cx + 1.35, 0.82, bz + 0.44, TEX_WOOD_FURNITURE)
        b.add_box(cx - 1.30, 0.0, bz - 0.40, cx - 1.22, 0.76, bz + 0.40, TEX_METAL_DARK)
        b.add_box(cx + 1.22, 0.0, bz - 0.40, cx + 1.30, 0.76, bz + 0.40, TEX_METAL_DARK)
        # Upright steel trainer frame + crisp `elec_board` schematic panel
        panel_z = bz - s * 0.34
        b.add_box(cx - 1.25, 0.82, panel_z - 0.04, cx + 1.25, 1.88, panel_z + 0.04, TEX_METAL_DARK, color=COL_METAL_SILVER)
        b.add_atlas_panel("elec_board", cx, 1.36, panel_z + s * 0.055, 2.32, 0.94, facing=face, unshaded=True)
        # 2 lab stools on operator side
        for sx in (cx - 0.65, cx + 0.65):
            b.add_cylinder(sx, 0.28, bz + s * 0.68, 0.03, 0.05, 0.56, TEX_METAL_DARK, segments=6)
            b.add_cylinder(sx, 0.57, bz + s * 0.68, 0.17, 0.17, 0.04, TEX_METAL_DARK, color=COL_NAVY, segments=8)
        b.add_collider(f"smc_bench_{int(bz * 10)}", cx - 1.38, cx + 1.38, bz - 0.50, bz + 0.50, 0.0, 1.9)

    # Industrial SMC PLC / Pneumatic Tool Cabinets along East Wall
    b.add_locker_bank(21.65, 0.0, 6.2, count=4, facing="-x", unit_w=0.62, depth=0.56, height=1.95, color=COL_METAL_SILVER)
    b.add_locker_bank(21.65, 0.0, 21.8, count=4, facing="-x", unit_w=0.62, depth=0.56, height=1.95, color=COL_METAL_SILVER)

    # Lab Signage on East & North Walls
    b.add_atlas_panel("sign_smc_elec", 21.92, 3.15, 14.0, 4.8, 0.78, facing="-x", unshaded=True, backing_depth=0.035, frame_border=0.03)
    b.add_atlas_panel("sign_smc_elec", 18.25, 3.18, 0.06, 4.8, 0.78, facing="+z", unshaded=True, backing_depth=0.035, frame_border=0.03)

    chunk, stub = b.export_chunk_and_stub(chunk_url)
    entrance_portal = make_campus_entrance_portal(
        "enter_nha_f",
        "Khối Thực Hành Công Nghệ (Nhà F)",
        94.2,
        99.3,
        54.6,
        57.8,
        floor_id,
        spine_spawn,
        target_room_id="hanh-lang-innovation",
        prompt_text="Bước vào Khối Thực Hành Công Nghệ (Nhà F)",
        prefetch_radius=10.0,
    )
    return filename, chunk, stub, entrance_portal


def build_wave1_interiors(atlas_uvs_map: Dict[str, Dict[str, UvRect]]) -> List[BuildingBundle]:
    """Builds all 3 Wave 1 flagship DNTU building interior chunks, stubs & campus entrance portals."""
    return [
        _build_thu_vien_c(atlas_uvs_map["nt-thu-vien-c"]),
        _build_khu_g(atlas_uvs_map["nt-khu-g"]),
        _build_nha_f(atlas_uvs_map["nt-nha-f"]),
    ]
