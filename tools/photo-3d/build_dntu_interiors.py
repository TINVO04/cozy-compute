#!/usr/bin/env python3
"""
Master DNTU 3D Building Interiors Aggregator & Chunk Exporter.

Generates all shared interior WebP textures & 6 building-specific atlases,
builds Wave 1 (`nt-thu-vien-c`, `nt-khu-g`, `nt-nha-f`) and Wave 2
(`nt-khu-a`, `nt-khoi-b`, `nt-ktx-d`) interior chunks, validates strict
<= 120 KB per-chunk JSON budget, writes compact JSON chunks to
`apps/web/public/tour-dntu/interiors/<floor_id>.json`, and returns
`(floor_stubs, campus_entrance_portals)` for `build_dntu_campus.py`.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

PUBLIC_DIR = REPO_ROOT / "apps" / "web" / "public" / "tour-dntu"
MAX_CHUNK_JSON_BYTES = 120 * 1024  # Strict Zero-Lag budget: <= 120 KB per building chunk


def build_all_dntu_interiors(public_dir: Path = PUBLIC_DIR) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Generates all DNTU interior textures, writes all 6 interior floor chunk JSONs
    under `public_dir / "interiors"`, and returns `(floor_stubs, campus_entrance_portals)`.
    """
    from dntu_interior_textures import generate_all_dntu_interior_textures
    from dntu_interiors_wave1 import build_wave1_interiors
    from dntu_interiors_wave2 import build_wave2_interiors

    interiors_dir = public_dir / "interiors"
    interiors_dir.mkdir(parents=True, exist_ok=True)

    atlas_uvs_map = generate_all_dntu_interior_textures(public_dir)
    all_buildings = [
        *build_wave1_interiors(atlas_uvs_map),
        *build_wave2_interiors(atlas_uvs_map),
    ]

    floor_stubs: List[Dict[str, Any]] = []
    campus_entrance_portals: List[Dict[str, Any]] = []
    total_chunk_bytes = 0

    print(f"Building {len(all_buildings)} DNTU 3D Interior Chunks -> {interiors_dir}")
    for raw_name, chunk_payload, floor_stub, entrance_portal in all_buildings:
        floor_id = str(floor_stub["id"])
        filename = raw_name if raw_name.endswith(".json") else f"{raw_name}.json"
        if filename != f"{floor_id}.json":
            filename = f"{floor_id}.json"

        expected_url = f"/tour-dntu/interiors/{filename}"
        floor_stub["dataUrl"] = expected_url

        compact_json = json.dumps(chunk_payload, ensure_ascii=False, separators=(",", ":"))
        raw_bytes = compact_json.encode("utf-8")
        size_bytes = len(raw_bytes)
        size_kb = size_bytes / 1024.0
        total_chunk_bytes += size_bytes

        if size_bytes > MAX_CHUNK_JSON_BYTES:
            raise ValueError(
                f"Interior chunk {filename} exceeds 120 KB Zero-Lag budget: {size_kb:.2f} KB ({size_bytes} bytes)"
            )

        out_path = interiors_dir / filename
        out_path.write_text(compact_json, encoding="utf-8")

        mesh_count = sum(len(r.get("meshes", [])) for r in chunk_payload.get("rooms", []))
        col_count = len(chunk_payload.get("colliders", [])) + sum(
            len(r.get("colliders", [])) for r in chunk_payload.get("rooms", [])
        )
        stair_count = len(chunk_payload.get("stairs", []))
        mirror_count = len(chunk_payload.get("mirrors", [])) + sum(
            len(r.get("mirrors", [])) for r in chunk_payload.get("rooms", [])
        )
        portal_count = len(chunk_payload.get("portals", []))
        print(
            f"  [OK] {filename:<18} | rooms={len(chunk_payload['rooms'])} | meshes={mesh_count:<4} | "
            f"cols={col_count:<3} | stairs={stair_count} | mirrors={mirror_count} | portals={portal_count} | "
            f"{size_kb:5.1f} KB"
        )

        floor_stubs.append(floor_stub)
        campus_entrance_portals.append(entrance_portal)

    shared_webps = sorted((interiors_dir / "shared").glob("*.webp")) if (interiors_dir / "shared").exists() else []
    atlas_webps = sorted(interiors_dir.glob("*.webp"))
    shared_kb = sum(p.stat().st_size for p in shared_webps) / 1024.0
    atlas_kb = sum(p.stat().st_size for p in atlas_webps) / 1024.0
    print(
        f"  Totals: chunks={total_chunk_bytes / 1024.0:.1f} KB ({len(floor_stubs)} files) | "
        f"shared WebP={shared_kb:.1f} KB ({len(shared_webps)} files) | "
        f"atlases WebP={atlas_kb:.1f} KB ({len(atlas_webps)} files)"
    )

    return floor_stubs, campus_entrance_portals


if __name__ == "__main__":
    build_all_dntu_interiors(PUBLIC_DIR)
