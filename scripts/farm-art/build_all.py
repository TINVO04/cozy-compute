#!/usr/bin/env python3
"""
One-command deterministic rebuild for all Cozy Bien Hoa Farm 3.0 art & maps:
- 512x256 2x Master Tileset (Rows 0..7, 128 named tiles)
- Main 64x44 Farmstead + East Flower Valley Portal
- Connected 56x40 Thung Lũng Hoa & Cảng Chợ Nổi Sub-Map
- 14 Crops (9 Main + 5 Valley Specialty), 14 Plot Beds, 20 Status Icons
- 3 Merchant Boats, 3 Drivable 4-Dir Tractors, 4 Animated Helpers & 3-Tier AI Scarecrow
"""

from __future__ import annotations

import sys

import build_buildings
import build_crops_and_livestock
import build_farm_map
import build_tileset
import build_valley_and_v3
import build_valley_map


def main() -> None:
    farm_preview = sys.argv[1] if len(sys.argv) > 1 else None
    valley_preview = sys.argv[2] if len(sys.argv) > 2 else None
    build_tileset.run()
    build_buildings.run()
    build_crops_and_livestock.run()
    build_valley_and_v3.run()
    build_farm_map.run(farm_preview)
    build_valley_map.run(valley_preview)
    print('All Cozy Bien Hoa Farm 3.0 assets, 64x44 Farm map & 56x40 Flower Valley map rebuilt cleanly!')


if __name__ == '__main__':
    main()
