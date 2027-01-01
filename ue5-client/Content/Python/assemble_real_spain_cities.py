"""UE 5.8 Headless Real-Spain City Assembler.

Auto-discovers installed Fab / Megascans / CitySample StaticMesh and Blueprint
assets under /Game/ via AssetRegistryHelpers + mesh bounding boxes, purges
lingering Cesium actors, and idempotently assembles 4 dense, drivable Spanish
urban corridors plus interior upgrades for L_Casino_Madrid_Luxury.

Safe for headless execution under:
  UnrealEditor-Cmd.exe VidaLoca.uproject -nullrhi -ExecutePythonScript=Content/Python/assemble_real_spain_cities.py -unattended -nop4 -nosplash

Safety guarantees:
  - Zero Slate / DXGI / viewport calls.
  - Never spawns /Engine/BasicShapes/* cubes or cylinders as buildings.
  - Idempotent actor prefixes: CityAsm_* (cities) and CasinoAsm_* (casino).
  - Preserves Portal_GranCasino_*, POI_*, PlayerStart_*, AVidaLocaCasinoStation,
    and Croupier_BJ_* actors untouched.
"""

from __future__ import annotations

import datetime
import json
import math
import os
import random
from typing import Any

import unreal

ASM_PREFIX = "CityAsm_"
CASINO_ASM_PREFIX = "CasinoAsm_"

WET_ASPHALT_INST_PATH = "/Game/Art/Materials/MI_WetAsphalt_GranVia"
SHARED_ROAD_DECK_PATH = "/Game/Art/Shared/SM_DistrictRoadDeck"
CASINO_MAP_PATH = "/Game/Maps/L_Casino_Madrid_Luxury"
PRIMARY_REPORT_PATH = "C:/VidaLoca/LaunchMedia/city_assembly_report.json"

RECOMMENDED_PACKS = (
    "CitySampleBuildings",
    "ModernCity",
    "MedievalVillage",
    "Bazaar",
    "CityStreetProps",
    "AleppoPine",
    "FermeBleueBar",
    "ModernLivingRoom",
    "CitySampleVehicles",
    "CitySampleCrowd",
)

PRIORITY_VEHICLE_BPS = (
    "/Game/CitySampleVehicles/vehicle07_Car/BP_vehicle07_Car",
    "/Game/CitySampleVehicles/vehicle12_Car/BP_vehicle12_Car",
    "/Game/CitySampleVehicles/vehicle13_Car/BP_vehicle13_Car",
    "/Game/CitySampleVehicles/vehicle06_Car/BP_vehicle06_Car",
    "/Game/CitySampleVehicles/vehicle05_Car/BP_vehicle05_Car",
    "/Game/CitySampleVehicles/vehicle02_Car/BP_vehicle02_Car",
    "/Game/CitySampleVehicles/vehicle03_Car/BP_vehicle03_Car",
)

EXCLUDED_PATH_TOKENS = (
    "/engine/basicshapes",
    "/game/vidaloca",
    "/game/maps",
    "/game/art/shared/sm_districtroaddeck",
    "/game/developers",
    "/game/collections",
)

EXCLUDED_MESH_NAME_TOKENS = (
    "basicshape",
    "sm_cube",
    "sm_box",
    "sm_sphere",
    "sm_cylinder",
    "sm_plane",
    "sm_cone",
    "_ucx",
    "_col",
    "collision",
    "proxy",
    "skybox",
    "skydome",
    "skysphere",
    "billboard",
    "impostor",
    "decal",
    "placeholder",
    "widget",
    "preview",
)

BUILDING_TOKENS = (
    "citysamplebuildings",
    "moderncity",
    "medievalvillage",
    "bazaar",
    "architecture",
    "building",
    "facade",
    "tower",
    "house",
    "apartment",
    "shop",
    "hotel",
    "mansion",
    "villa",
    "palace",
    "storefront",
    "townhouse",
    "block",
)

BUILDING_EXCLUDE_TOKENS = (
    "door",
    "window",
    "sign",
    "pipe",
    "vent",
    "handle",
    "knob",
    "curtain",
    "antenna",
    "cable",
    "wire",
    "lamp",
    "chair",
    "table",
    "bottle",
    "bench",
    "trash",
    "hydrant",
    "bollard",
    "cone",
    "awning",
    "road",
    "sidewalk",
    "curb",
    "pavement",
    "asphalt",
    "ground",
    "floor",
    "tree",
    "palm",
    "pine",
    "olive",
    "bush",
    "plant",
    "foliage",
    "shrub",
    "vehicle",
    "car_",
    "wheel",
    "tire",
    "rock",
    "stone_small",
    "pebble",
    "glass",
    "railing",
    "fence",
    "crate",
    "barrel",
    "sack",
    "rug",
    "carpet",
    "pot_",
    "vase",
    "cup",
    "plate",
    "book",
    "sofa",
    "couch",
    "stool",
    "barrier",
)

STREETLAMP_TOKENS = (
    "streetlight",
    "street_light",
    "lamppost",
    "lamp_post",
    "lightpole",
    "light_pole",
    "lantern",
    "lamp",
)

STREET_PROP_TOKENS = (
    "citystreetprops",
    "pole",
    "bench",
    "sign",
    "trash",
    "hydrant",
    "barrier",
    "bollard",
    "cone",
    "awning",
    "bin",
    "mailbox",
    "planter",
    "kiosk",
    "busstop",
    "bus_stop",
    "newspaper",
)

FOLIAGE_TOKENS = (
    "aleppopine",
    "mediterranean",
    "palm",
    "tree",
    "plant",
    "bush",
    "olive",
    "cypress",
    "hedge",
    "shrub",
    "foliage",
)

SIDEWALK_TOKENS = (
    "sidewalk",
    "pavement",
    "curb",
    "cobble",
    "walkway",
    "footpath",
    "promenade",
)

INTERIOR_PACK_TOKENS = (
    "fermebleuebar",
    "modernlivingroom",
    "bar",
    "table",
    "chair",
    "stool",
    "bottle",
    "sofa",
    "neon",
    "glass",
    "couch",
    "armchair",
    "cocktail",
    "wine",
    "lounge",
    "chandelier",
    "sconce",
)

INTERIOR_EXCLUDE_TOKENS = (
    "barrier",
    "barcelona",
    "barbed",
    "building",
    "facade",
    "tower",
    "house",
    "apartment",
    "road",
    "sidewalk",
    "vehicle",
    "car_",
    "tree",
    "palm",
    "pine",
    "street",
)

VEHICLE_TOKENS = (
    "citysamplevehicles",
    "vehicletemplate",
    "bp_vehicle",
    "bp_car",
    "sportscar",
    "supercar",
    "sedan",
    "coupe",
)

CROWD_TOKENS = (
    "citysamplecrowd",
    "bp_crowd",
)

CESIUM_CLASS_TOKENS = (
    "Cesium3DTileset",
    "CesiumGeoreference",
    "CesiumCreditSystem",
)

CESIUM_LABEL_TOKENS = (
    "Spain_Photorealistic_3DTiles",
    "Spain_CesiumGeoreference",
)

# Max asset loads per bucket to keep headless assembly fast across huge Fab libraries.
INSPECTION_CAPS = {
    "buildings": 120,
    "streetlamps": 24,
    "street_props": 48,
    "foliage": 40,
    "sidewalks": 20,
    "interior": 64,
    "vehicles": 18,
    "crowd": 8,
}

# City corridor blueprints (all coordinates in UE centimeters; road deck top = Z 0.0).
CITY_CONFIGS = [
    {
        "map_path": "/Game/Maps/L_MadridCentro_GranVia",
        "city_key": "madrid",
        "seed": 4042,
        "x_min": -11000.0,
        "x_max": 11000.0,
        "road_deck_label": "GranVia_WalkableRoadDeck",
        "road_deck_scale": (280.0, 82.0, 0.5),
        "building_front_y": 1450.0,
        "building_back_y": 2650.0,
        "building_gap_cm": 90.0,
        "spawn_end_caps": True,
        "sidewalk_inner_y": 820.0,
        "sidewalk_outer_y": 1420.0,
        "curb_y": 860.0,
        "lamp_spacing_cm": 2000.0,
        "lamp_max_lights": 14,
        "lamp_color": (255, 198, 126),
        "lamp_accent_color": (122, 212, 255),
        "lamp_intensity": 24.0,
        "lamp_radius": 2400.0,
        "prop_spacing_cm": 1350.0,
        "foliage_spacing_cm": 2600.0,
        "parked_car_x": (-5200.0, -3200.0, -1650.0, 1850.0, 3900.0, 6100.0, -7600.0, 8200.0),
        "parked_car_y": 640.0,
        "crowd_count": 14,
        "building_style_boost": ("citysamplebuildings", "moderncity", "architecture", "hotel", "apartment", "facade", "tower", "shop"),
        "foliage_boost": ("aleppopine", "tree", "olive", "mediterranean"),
        "sun": {"pitch": -22.0, "yaw": 205.0, "intensity": 3.4, "color": (185, 208, 248)},
        "fog": {"density": 0.00045, "color": (0.06, 0.09, 0.14, 1.0)},
        "clear_lane_half_y": 460.0,
        "use_bar_terrace_props": False,
    },
    {
        "map_path": "/Game/Maps/L_Marbella_PuertoBanus",
        "city_key": "marbella",
        "seed": 3648,
        "x_min": -10000.0,
        "x_max": 10000.0,
        "road_deck_label": "District_WalkableRoadDeck",
        "road_deck_scale": (260.0, 82.0, 0.5),
        "building_front_y": 1520.0,
        "building_back_y": 2700.0,
        "building_gap_cm": 180.0,
        "spawn_end_caps": True,
        "sidewalk_inner_y": 820.0,
        "sidewalk_outer_y": 1490.0,
        "curb_y": 900.0,
        "lamp_spacing_cm": 2200.0,
        "lamp_max_lights": 12,
        "lamp_color": (255, 204, 134),
        "lamp_accent_color": (255, 224, 174),
        "lamp_intensity": 20.0,
        "lamp_radius": 2400.0,
        "prop_spacing_cm": 1600.0,
        "foliage_spacing_cm": 1400.0,
        "parked_car_x": (-5600.0, -3400.0, -1500.0, 1450.0, 3200.0, 5200.0, 7400.0),
        "parked_car_y": 650.0,
        "crowd_count": 12,
        "building_style_boost": ("villa", "mansion", "moderncity", "architecture", "apartment", "bazaar", "house", "mediterranean"),
        "foliage_boost": ("palm", "aleppopine", "mediterranean", "olive", "cypress"),
        "sun": {"pitch": -12.0, "yaw": 255.0, "intensity": 5.2, "color": (255, 188, 118)},
        "fog": {"density": 0.00035, "color": (0.16, 0.12, 0.09, 1.0)},
        "clear_lane_half_y": 460.0,
        "use_bar_terrace_props": False,
    },
    {
        "map_path": "/Game/Maps/L_Barcelona_GoticoRamblas",
        "city_key": "barcelona",
        "seed": 4138,
        "x_min": -9500.0,
        "x_max": 9500.0,
        "road_deck_label": "District_WalkableRoadDeck",
        "road_deck_scale": (240.0, 68.0, 0.5),
        "building_front_y": 1060.0,
        "building_back_y": 2120.0,
        "building_gap_cm": 40.0,
        "spawn_end_caps": True,
        "sidewalk_inner_y": 660.0,
        "sidewalk_outer_y": 1040.0,
        "curb_y": 720.0,
        "lamp_spacing_cm": 1700.0,
        "lamp_max_lights": 14,
        "lamp_color": (255, 184, 102),
        "lamp_accent_color": (255, 212, 146),
        "lamp_intensity": 22.0,
        "lamp_radius": 2000.0,
        "prop_spacing_cm": 1200.0,
        "foliage_spacing_cm": 2400.0,
        "parked_car_x": (-4800.0, -2400.0, 2200.0, 4600.0, 6900.0),
        "parked_car_y": 540.0,
        "crowd_count": 14,
        "building_style_boost": ("medievalvillage", "bazaar", "house", "shop", "facade", "townhouse", "architecture"),
        "foliage_boost": ("olive", "aleppopine", "tree", "bush"),
        "sun": {"pitch": -18.0, "yaw": 175.0, "intensity": 3.5, "color": (182, 206, 246)},
        "fog": {"density": 0.0005, "color": (0.07, 0.09, 0.14, 1.0)},
        "clear_lane_half_y": 400.0,
        "use_bar_terrace_props": False,
    },
    {
        "map_path": "/Game/Maps/L_Ibiza_MarinaBotafoch",
        "city_key": "ibiza",
        "seed": 3891,
        "x_min": -9500.0,
        "x_max": 9500.0,
        "road_deck_label": "District_WalkableRoadDeck",
        "road_deck_scale": (240.0, 78.0, 0.5),
        "building_front_y": 1380.0,
        "building_back_y": 2520.0,
        "building_gap_cm": 140.0,
        "spawn_end_caps": True,
        "sidewalk_inner_y": 780.0,
        "sidewalk_outer_y": 1350.0,
        "curb_y": 860.0,
        "lamp_spacing_cm": 1900.0,
        "lamp_max_lights": 14,
        "lamp_color": (255, 202, 138),
        "lamp_accent_color": (110, 224, 255),
        "lamp_intensity": 23.0,
        "lamp_radius": 2300.0,
        "prop_spacing_cm": 1300.0,
        "foliage_spacing_cm": 1650.0,
        "parked_car_x": (-5800.0, -3500.0, -1600.0, 1700.0, 3800.0, 6200.0),
        "parked_car_y": 620.0,
        "crowd_count": 14,
        "building_style_boost": ("moderncity", "villa", "bazaar", "architecture", "apartment", "shop", "house"),
        "foliage_boost": ("palm", "mediterranean", "aleppopine", "bush"),
        "sun": {"pitch": -15.0, "yaw": 225.0, "intensity": 3.8, "color": (240, 194, 168)},
        "fog": {"density": 0.00045, "color": (0.08, 0.09, 0.16, 1.0)},
        "clear_lane_half_y": 460.0,
        "use_bar_terrace_props": True,
    },
]


def try_set_prop(obj: Any, names: tuple[str, ...], value: Any) -> bool:
    for name in names:
        try:
            obj.set_editor_property(name, value)
            return True
        except Exception:
            continue
    return False


def get_asset_class_name(asset_data: Any) -> str:
    try:
        acp = asset_data.get_editor_property("asset_class_path")
        if acp is not None:
            name = getattr(acp, "asset_name", None)
            if name is not None:
                return str(name)
    except Exception:
        pass
    try:
        return str(asset_data.asset_class_path.asset_name)
    except Exception:
        pass
    try:
        return str(asset_data.asset_class)
    except Exception:
        return ""


def get_asset_package_name(asset_data: Any) -> str:
    try:
        return str(asset_data.package_name)
    except Exception:
        return ""


def get_asset_object_path(asset_data: Any) -> str:
    try:
        return str(asset_data.object_path)
    except Exception:
        pkg = get_asset_package_name(asset_data)
        try:
            aname = str(asset_data.asset_name)
            return f"{pkg}.{aname}" if pkg and aname else pkg
        except Exception:
            return pkg


def top_pack_name(package_path: str) -> str:
    parts = [p for p in package_path.split("/") if p]
    if len(parts) >= 2 and parts[0] == "Game":
        return parts[1]
    return ""


def has_any(text: str, tokens: tuple[str, ...]) -> bool:
    return any(tok in text for tok in tokens)


def get_mesh_bounds(mesh: Any) -> dict[str, float] | None:
    try:
        box = mesh.get_bounding_box()
        if not box:
            return None
        bmin = box.min
        bmax = box.max
        sx = float(bmax.x - bmin.x)
        sy = float(bmax.y - bmin.y)
        sz = float(bmax.z - bmin.z)
        if not (math.isfinite(sx) and math.isfinite(sy) and math.isfinite(sz)):
            return None
        return {
            "size_x": sx,
            "size_y": sy,
            "size_z": sz,
            "min_x": float(bmin.x),
            "max_x": float(bmax.x),
            "min_y": float(bmin.y),
            "max_y": float(bmax.y),
            "min_z": float(bmin.z),
            "max_z": float(bmax.z),
            "center_x": float(0.5 * (bmin.x + bmax.x)),
            "center_y": float(0.5 * (bmin.y + bmax.y)),
        }
    except Exception:
        return None


def sample_diverse_by_pack(candidates: list[tuple[str, str]], limit: int) -> list[tuple[str, str]]:
    """Round-robin across top-level /Game/<Pack> folders so all installed packs are sampled."""
    if len(candidates) <= limit:
        return list(candidates)
    buckets: dict[str, list[tuple[str, str]]] = {}
    for pkg, obj in candidates:
        pack = top_pack_name(pkg) or "_root"
        buckets.setdefault(pack, []).append((pkg, obj))
    keys = sorted(buckets.keys())
    selected: list[tuple[str, str]] = []
    idx = 0
    while len(selected) < limit and keys:
        next_keys = []
        for key in keys:
            items = buckets[key]
            if idx < len(items):
                selected.append(items[idx])
                if len(selected) >= limit:
                    break
                next_keys.append(key)
        keys = next_keys
        idx += 1
    return selected


def discover_fab_assets() -> dict[str, Any]:
    """Scan /Game/ via AssetRegistryHelpers and categorize real Fab StaticMeshes & Blueprints."""
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    try:
        registry.scan_paths_synchronous(["/Game"], False)
    except Exception as exc:
        unreal.log_warning(f"[CityAsm] scan_paths_synchronous warning: {exc}")

    assets: list[Any] = []
    try:
        ar_filter = unreal.ARFilter(
            package_paths=["/Game"],
            recursive_paths=True,
        )
        assets = list(registry.get_assets(ar_filter) or [])
    except Exception:
        try:
            assets = list(registry.get_assets_by_path("/Game", recursive=True) or [])
        except Exception as exc:
            unreal.log_warning(f"[CityAsm] AssetRegistry query failed: {exc}")

    discovered_packs: set[str] = set()
    cand_buildings: list[tuple[str, str]] = []
    cand_lamps: list[tuple[str, str]] = []
    cand_props: list[tuple[str, str]] = []
    cand_foliage: list[tuple[str, str]] = []
    cand_sidewalks: list[tuple[str, str]] = []
    cand_interior: list[tuple[str, str]] = []
    cand_vehicles: list[tuple[str, str]] = []
    cand_crowd: list[tuple[str, str]] = []
    cand_generic_meshes: list[tuple[str, str]] = []

    for ad in assets:
        pkg = get_asset_package_name(ad)
        if not pkg:
            continue
        pkg_low = pkg.lower()
        if any(pkg_low.startswith(tok) for tok in EXCLUDED_PATH_TOKENS):
            continue

        cls_name = get_asset_class_name(ad)
        cls_low = cls_name.lower()
        obj_path = get_asset_object_path(ad)
        pack = top_pack_name(pkg)
        if pack:
            discovered_packs.add(pack)

        if cls_low == "blueprint":
            if has_any(pkg_low, VEHICLE_TOKENS) and not has_any(pkg_low, ("widget", "hud", "gamemode", "controller", "anim", "wheel")):
                cand_vehicles.append((pkg, obj_path))
            elif has_any(pkg_low, CROWD_TOKENS) and not has_any(pkg_low, ("widget", "anim", "controller", "component", "data")):
                cand_crowd.append((pkg, obj_path))
            continue

        if cls_low != "staticmesh":
            continue
        if has_any(pkg_low, EXCLUDED_MESH_NAME_TOKENS):
            continue

        matched_any = False
        if has_any(pkg_low, SIDEWALK_TOKENS):
            cand_sidewalks.append((pkg, obj_path))
            matched_any = True
        if has_any(pkg_low, FOLIAGE_TOKENS):
            cand_foliage.append((pkg, obj_path))
            matched_any = True
        if has_any(pkg_low, STREETLAMP_TOKENS) and not has_any(pkg_low, ("interior", "table_lamp", "desk_lamp")):
            cand_lamps.append((pkg, obj_path))
            matched_any = True
        if has_any(pkg_low, STREET_PROP_TOKENS) and not has_any(pkg_low, BUILDING_TOKENS):
            cand_props.append((pkg, obj_path))
            matched_any = True
        if has_any(pkg_low, INTERIOR_PACK_TOKENS) and not has_any(pkg_low, INTERIOR_EXCLUDE_TOKENS):
            cand_interior.append((pkg, obj_path))
            matched_any = True
        if has_any(pkg_low, BUILDING_TOKENS) and not has_any(pkg_low, BUILDING_EXCLUDE_TOKENS):
            cand_buildings.append((pkg, obj_path))
            matched_any = True
        if not matched_any and not has_any(pkg_low, ("vehicle", "car_", "wheel", "character", "weapon", "food", "rock", "pebble")):
            cand_generic_meshes.append((pkg, obj_path))

    # Load and measure StaticMeshes using bounding boxes.
    mesh_cache: dict[str, tuple[Any, dict[str, float]] | None] = {}

    def load_measured(pkg_path: str) -> tuple[Any, dict[str, float]] | None:
        if pkg_path in mesh_cache:
            return mesh_cache[pkg_path]
        try:
            asset = unreal.EditorAssetLibrary.load_asset(pkg_path)
            if not isinstance(asset, unreal.StaticMesh):
                mesh_cache[pkg_path] = None
                return None
            bounds = get_mesh_bounds(asset)
            if not bounds:
                mesh_cache[pkg_path] = None
                return None
            result = (asset, bounds)
            mesh_cache[pkg_path] = result
            return result
        except Exception:
            mesh_cache[pkg_path] = None
            return None

    buildings: list[dict[str, Any]] = []
    building_seen: set[str] = set()
    for pkg, _obj in sample_diverse_by_pack(cand_buildings, INSPECTION_CAPS["buildings"]):
        measured = load_measured(pkg)
        if not measured:
            continue
        mesh, b = measured
        max_h = max(b["size_x"], b["size_y"])
        if b["size_z"] >= 500.0 and 200.0 <= max_h <= 12000.0 and b["size_z"] <= 22000.0:
            buildings.append({"path": pkg, "mesh": mesh, "bounds": b, "pack": top_pack_name(pkg)})
            building_seen.add(pkg)

    # Fallback: measure unlabeled tall meshes in case a Fab pack omits standard building keywords.
    if len(buildings) < 6 and cand_generic_meshes:
        for pkg, _obj in sample_diverse_by_pack(cand_generic_meshes, 40):
            if pkg in building_seen:
                continue
            measured = load_measured(pkg)
            if not measured:
                continue
            mesh, b = measured
            max_h = max(b["size_x"], b["size_y"])
            if b["size_z"] >= 500.0 and 250.0 <= max_h <= 10000.0 and b["size_z"] <= 18000.0:
                buildings.append({"path": pkg, "mesh": mesh, "bounds": b, "pack": top_pack_name(pkg)})
                building_seen.add(pkg)

    streetlamps: list[dict[str, Any]] = []
    for pkg, _obj in sample_diverse_by_pack(cand_lamps, INSPECTION_CAPS["streetlamps"]):
        measured = load_measured(pkg)
        if not measured:
            continue
        mesh, b = measured
        if 80.0 <= b["size_z"] <= 1200.0 and max(b["size_x"], b["size_y"]) <= 500.0:
            streetlamps.append({"path": pkg, "mesh": mesh, "bounds": b, "pack": top_pack_name(pkg)})

    street_props: list[dict[str, Any]] = []
    for pkg, _obj in sample_diverse_by_pack(cand_props, INSPECTION_CAPS["street_props"]):
        measured = load_measured(pkg)
        if not measured:
            continue
        mesh, b = measured
        if 15.0 <= b["size_z"] <= 650.0 and max(b["size_x"], b["size_y"]) <= 900.0:
            street_props.append({"path": pkg, "mesh": mesh, "bounds": b, "pack": top_pack_name(pkg)})

    foliage_trees: list[dict[str, Any]] = []
    foliage_shrubs: list[dict[str, Any]] = []
    for pkg, _obj in sample_diverse_by_pack(cand_foliage, INSPECTION_CAPS["foliage"]):
        measured = load_measured(pkg)
        if not measured:
            continue
        mesh, b = measured
        if b["size_z"] >= 250.0 and b["size_z"] <= 3200.0:
            foliage_trees.append({"path": pkg, "mesh": mesh, "bounds": b, "pack": top_pack_name(pkg)})
        elif 25.0 <= b["size_z"] < 250.0 and max(b["size_x"], b["size_y"]) <= 600.0:
            foliage_shrubs.append({"path": pkg, "mesh": mesh, "bounds": b, "pack": top_pack_name(pkg)})

    sidewalks: list[dict[str, Any]] = []
    for pkg, _obj in sample_diverse_by_pack(cand_sidewalks, INSPECTION_CAPS["sidewalks"]):
        measured = load_measured(pkg)
        if not measured:
            continue
        mesh, b = measured
        if b["size_z"] <= 140.0 and max(b["size_x"], b["size_y"]) >= 120.0:
            sidewalks.append({"path": pkg, "mesh": mesh, "bounds": b, "pack": top_pack_name(pkg)})

    interior_seating: list[dict[str, Any]] = []
    interior_tables: list[dict[str, Any]] = []
    interior_bottles: list[dict[str, Any]] = []
    interior_lights: list[dict[str, Any]] = []
    interior_decor: list[dict[str, Any]] = []
    for pkg, _obj in sample_diverse_by_pack(cand_interior, INSPECTION_CAPS["interior"]):
        measured = load_measured(pkg)
        if not measured:
            continue
        mesh, b = measured
        if b["size_z"] > 480.0 or max(b["size_x"], b["size_y"]) > 650.0:
            continue
        low = pkg.lower()
        item = {"path": pkg, "mesh": mesh, "bounds": b, "pack": top_pack_name(pkg)}
        if has_any(low, ("bottle", "glass", "wine", "cocktail", "cup", "drink", "shaker", "decanter")):
            if b["size_z"] <= 120.0:
                interior_bottles.append(item)
        elif has_any(low, ("sofa", "couch", "chair", "armchair", "stool", "barstool", "seat")):
            interior_seating.append(item)
        elif has_any(low, ("table", "counter", "bar_", "desk")):
            interior_tables.append(item)
        elif has_any(low, ("lamp", "sconce", "neon", "chandelier", "light")):
            interior_lights.append(item)
        else:
            interior_decor.append(item)

    # Load drivable vehicles (prioritizing CitySampleVehicles hero order).
    vehicles: list[dict[str, Any]] = []
    loaded_vehicle_paths: set[str] = set()
    ordered_vehicle_candidates: list[str] = [p for p in PRIORITY_VEHICLE_BPS if unreal.EditorAssetLibrary.does_asset_exist(p)]
    for pkg, _obj in sample_diverse_by_pack(cand_vehicles, INSPECTION_CAPS["vehicles"]):
        if pkg not in ordered_vehicle_candidates:
            ordered_vehicle_candidates.append(pkg)

    for pkg in ordered_vehicle_candidates[: INSPECTION_CAPS["vehicles"]]:
        if pkg in loaded_vehicle_paths:
            continue
        try:
            asset = unreal.EditorAssetLibrary.load_asset(pkg)
            cls = asset.generated_class() if asset else None
            if cls:
                vehicles.append({"path": pkg, "class": cls, "pack": top_pack_name(pkg)})
                loaded_vehicle_paths.add(pkg)
        except Exception:
            continue

    # Load crowd character Blueprints.
    crowd: list[dict[str, Any]] = []
    default_crowd = "/Game/CitySampleCrowd/Blueprints/BP_CrowdCharacter"
    ordered_crowd_candidates: list[str] = [default_crowd] if unreal.EditorAssetLibrary.does_asset_exist(default_crowd) else []
    for pkg, _obj in sample_diverse_by_pack(cand_crowd, INSPECTION_CAPS["crowd"]):
        if pkg not in ordered_crowd_candidates:
            ordered_crowd_candidates.append(pkg)

    for pkg in ordered_crowd_candidates[: INSPECTION_CAPS["crowd"]]:
        try:
            asset = unreal.EditorAssetLibrary.load_asset(pkg)
            cls = asset.generated_class() if asset else None
            if cls:
                crowd.append({"path": pkg, "class": cls, "pack": top_pack_name(pkg)})
        except Exception:
            continue

    missing_categories: list[str] = []
    if not buildings:
        missing_categories.append("buildings")
    if not streetlamps:
        missing_categories.append("streetlamps")
    if not street_props:
        missing_categories.append("street_props")
    if not (foliage_trees or foliage_shrubs):
        missing_categories.append("foliage")
    if not sidewalks:
        missing_categories.append("sidewalks")
    if not (interior_seating or interior_tables or interior_bottles or interior_lights or interior_decor):
        missing_categories.append("interior_bar_props")
    if not vehicles:
        missing_categories.append("vehicles")
    if not crowd:
        missing_categories.append("crowd")

    packs_lower = {p.lower() for p in discovered_packs}
    missing_recommended_packs: list[str] = []
    all_found_paths_low = " ".join(p.lower() for p in discovered_packs)
    for rec in RECOMMENDED_PACKS:
        rl = rec.lower()
        if rl not in packs_lower and rl not in all_found_paths_low:
            missing_recommended_packs.append(rec)

    catalog = {
        "discovered_packs": sorted(discovered_packs),
        "buildings": buildings,
        "streetlamps": streetlamps,
        "street_props": street_props,
        "foliage_trees": foliage_trees,
        "foliage_shrubs": foliage_shrubs,
        "sidewalks": sidewalks,
        "interior_seating": interior_seating,
        "interior_tables": interior_tables,
        "interior_bottles": interior_bottles,
        "interior_lights": interior_lights,
        "interior_decor": interior_decor,
        "vehicles": vehicles,
        "crowd": crowd,
        "missing_categories": missing_categories,
        "missing_recommended_packs": missing_recommended_packs,
    }

    unreal.log(
        f"[CityAsm] Discovery complete: packs={len(discovered_packs)} "
        f"buildings={len(buildings)} lamps={len(streetlamps)} props={len(street_props)} "
        f"trees={len(foliage_trees)} shrubs={len(foliage_shrubs)} sidewalks={len(sidewalks)} "
        f"interior={len(interior_seating)+len(interior_tables)+len(interior_bottles)+len(interior_lights)+len(interior_decor)} "
        f"vehicles={len(vehicles)} crowd={len(crowd)}"
    )
    if not buildings:
        unreal.log_warning(
            "[CityAsm] WARNING: No Fab building meshes (Z >= 500 cm) found under /Game/. "
            "Skipping building placement rather than spawning primitive cube/cylinder placeholders."
        )
    if missing_recommended_packs:
        unreal.log_warning(
            f"[CityAsm] Missing recommended Fab packs: {', '.join(missing_recommended_packs)}"
        )

    return catalog


def is_cesium_actor(actor: Any) -> bool:
    try:
        cls_name = actor.get_class().get_name()
        lbl = actor.get_actor_label()
    except Exception:
        return False
    return (
        lbl in CESIUM_LABEL_TOKENS
        or any(tok in cls_name for tok in CESIUM_CLASS_TOKENS)
    )


def purge_prefixed_and_cesium(actor_subsys: Any, prefix: str) -> tuple[int, int]:
    old_asm = 0
    cesium = 0
    for actor in list(actor_subsys.get_all_level_actors()):
        try:
            lbl = actor.get_actor_label()
        except Exception:
            continue
        if is_cesium_actor(actor):
            try:
                actor_subsys.destroy_actor(actor)
                cesium += 1
            except Exception:
                pass
            continue
        if lbl.startswith(prefix):
            try:
                actor_subsys.destroy_actor(actor)
                old_asm += 1
            except Exception:
                pass
    return old_asm, cesium


def spawn_static_mesh_actor(
    actor_subsys: Any,
    label: str,
    mesh_item: dict[str, Any],
    loc: tuple[float, float, float],
    yaw_deg: float,
    scale: float | tuple[float, float, float] = 1.0,
    collision_profile: str = "BlockAll",
    mobility: Any = None,
):
    rot = unreal.Rotator(roll=0.0, pitch=0.0, yaw=float(yaw_deg))
    vec = unreal.Vector(float(loc[0]), float(loc[1]), float(loc[2]))
    try:
        actor = actor_subsys.spawn_actor_from_class(unreal.StaticMeshActor, vec, rot)
    except Exception as exc:
        unreal.log_warning(f"[CityAsm] Failed spawning {label}: {exc}")
        return None
    if not actor:
        return None
    try:
        actor.set_actor_label(label)
    except Exception:
        pass
    comp = actor.get_component_by_class(unreal.StaticMeshComponent)
    if comp:
        try:
            comp.set_static_mesh(mesh_item["mesh"])
        except Exception:
            pass
        if isinstance(scale, tuple):
            scale_vec = unreal.Vector(float(scale[0]), float(scale[1]), float(scale[2]))
        else:
            scale_vec = unreal.Vector(float(scale), float(scale), float(scale))
        try:
            actor.set_actor_scale3d(scale_vec)
        except Exception:
            try_set_prop(comp, ("relative_scale3d",), scale_vec)
        if collision_profile:
            try:
                comp.set_collision_enabled(unreal.CollisionEnabled.QUERY_AND_PHYSICS)
                comp.set_collision_profile_name(collision_profile)
            except Exception:
                pass
        if mobility is not None:
            try:
                comp.set_mobility(mobility)
            except Exception:
                pass
    return actor


def spawn_point_light(
    actor_subsys: Any,
    label: str,
    loc: tuple[float, float, float],
    rgb: tuple[int, int, int],
    intensity: float,
    radius: float,
):
    try:
        actor = actor_subsys.spawn_actor_from_class(
            unreal.PointLight,
            unreal.Vector(float(loc[0]), float(loc[1]), float(loc[2])),
            unreal.Rotator(roll=0.0, pitch=0.0, yaw=0.0),
        )
    except Exception:
        return None
    if not actor:
        return None
    try:
        actor.set_actor_label(label)
    except Exception:
        pass
    comp = actor.get_component_by_class(unreal.PointLightComponent)
    if comp:
        try_set_prop(comp, ("intensity_units",), unreal.LightUnits.UNITLESS)
        try_set_prop(comp, ("intensity",), float(intensity))
        try_set_prop(comp, ("attenuation_radius",), float(radius))
        try_set_prop(comp, ("light_color",), unreal.Color(int(rgb[0]), int(rgb[1]), int(rgb[2]), 255))
        try_set_prop(comp, ("cast_shadows",), False)
    return actor


def configure_road_deck_and_mood(actor_subsys: Any, cfg: dict[str, Any]) -> bool:
    deck_label = cfg["road_deck_label"]
    deck_scale = cfg["road_deck_scale"]
    deck_actor = None
    wet_asphalt = None
    if unreal.EditorAssetLibrary.does_asset_exist(WET_ASPHALT_INST_PATH):
        wet_asphalt = unreal.EditorAssetLibrary.load_asset(WET_ASPHALT_INST_PATH)

    for actor in actor_subsys.get_all_level_actors():
        try:
            lbl = actor.get_actor_label()
        except Exception:
            continue
        if lbl in ("GranVia_WalkableRoadDeck", "District_WalkableRoadDeck", deck_label):
            deck_actor = actor
        elif isinstance(actor, unreal.DirectionalLight):
            sun = cfg["sun"]
            try:
                actor.set_actor_rotation(
                    unreal.Rotator(roll=0.0, pitch=float(sun["pitch"]), yaw=float(sun["yaw"])),
                    False,
                )
            except Exception:
                pass
            dcomp = actor.get_component_by_class(unreal.DirectionalLightComponent)
            if dcomp:
                r, g, b = sun["color"]
                try_set_prop(dcomp, ("intensity",), float(sun["intensity"]))
                try_set_prop(dcomp, ("light_color",), unreal.Color(r, g, b, 255))
        elif isinstance(actor, unreal.ExponentialHeightFog):
            fcomp = actor.get_component_by_class(unreal.ExponentialHeightFogComponent)
            if fcomp:
                fog = cfg["fog"]
                try_set_prop(fcomp, ("fog_density",), float(fog["density"]))
                try_set_prop(fcomp, ("fog_inscattering_luminance",), unreal.LinearColor(*fog["color"]))
        elif isinstance(actor, unreal.PostProcessVolume):
            try_set_prop(actor, ("unbound", "bUnbound"), True)
            try:
                settings = actor.get_editor_property("settings")
                if settings:
                    try_set_prop(settings, ("override_auto_exposure_method",), True)
                    try_set_prop(settings, ("auto_exposure_method",), unreal.AutoExposureMethod.AEM_HISTOGRAM)
                    try_set_prop(settings, ("override_auto_exposure_min_brightness",), True)
                    try_set_prop(settings, ("auto_exposure_min_brightness",), 0.35)
                    try_set_prop(settings, ("override_auto_exposure_max_brightness",), True)
                    try_set_prop(settings, ("auto_exposure_max_brightness",), 1.8)
                    try_set_prop(settings, ("override_auto_exposure_bias",), True)
                    try_set_prop(settings, ("auto_exposure_bias",), 0.25)
                    try_set_prop(settings, ("override_bloom_intensity",), True)
                    try_set_prop(settings, ("bloom_intensity",), 0.14)
                    try_set_prop(actor, ("settings",), settings)
            except Exception:
                pass

    if not deck_actor and unreal.EditorAssetLibrary.does_asset_exist(SHARED_ROAD_DECK_PATH):
        road_mesh = unreal.EditorAssetLibrary.load_asset(SHARED_ROAD_DECK_PATH)
        if isinstance(road_mesh, unreal.StaticMesh):
            deck_actor = actor_subsys.spawn_actor_from_class(
                unreal.StaticMeshActor,
                unreal.Vector(0.0, 0.0, -25.0),
                unreal.Rotator(0.0, 0.0, 0.0),
            )
            if deck_actor:
                deck_actor.set_actor_label(deck_label)
                comp = deck_actor.get_component_by_class(unreal.StaticMeshComponent)
                if comp:
                    comp.set_static_mesh(road_mesh)

    if deck_actor:
        try:
            deck_actor.set_actor_location(unreal.Vector(0.0, 0.0, -25.0), False, True)
            deck_actor.set_actor_scale3d(unreal.Vector(*deck_scale))
        except Exception:
            pass
        comp = deck_actor.get_component_by_class(unreal.StaticMeshComponent)
        if comp:
            try:
                comp.set_collision_enabled(unreal.CollisionEnabled.QUERY_AND_PHYSICS)
                comp.set_collision_profile_name("BlockAll")
                comp.set_mobility(unreal.ComponentMobility.STATIC)
            except Exception:
                pass
            if wet_asphalt:
                try:
                    comp.set_material(0, wet_asphalt)
                except Exception:
                    pass
        return True
    return False


def rank_by_keywords(items: list[dict[str, Any]], boost_tokens: tuple[str, ...]) -> list[dict[str, Any]]:
    preferred = []
    others = []
    for item in items:
        low = item["path"].lower()
        if any(tok in low for tok in boost_tokens):
            preferred.append(item)
        else:
            others.append(item)
    return preferred if preferred else others


def collect_keepout_zones(actor_subsys: Any) -> tuple[list[tuple[float, float, float]], dict[str, int]]:
    zones: list[tuple[float, float, float]] = []
    preserved = {"portals": 0, "pois": 0, "hero_vehicles": 0, "hero_chars": 0}
    for actor in actor_subsys.get_all_level_actors():
        try:
            lbl = actor.get_actor_label()
            loc = actor.get_actor_location()
        except Exception:
            continue
        if lbl.startswith("Portal_GranCasino_"):
            preserved["portals"] += 1
            zones.append((float(loc.x), float(loc.y), 460.0))
        elif lbl.startswith("POI_"):
            preserved["pois"] += 1
            zones.append((float(loc.x), float(loc.y), 260.0))
        elif lbl.startswith("PlayerStart_"):
            zones.append((float(loc.x), float(loc.y), 320.0))
        elif lbl.startswith("Fab_HeroVehicle_"):
            preserved["hero_vehicles"] += 1
            zones.append((float(loc.x), float(loc.y), 340.0))
        elif lbl.startswith("Fab_HeroCharacter_"):
            preserved["hero_chars"] += 1
            zones.append((float(loc.x), float(loc.y), 140.0))
    return zones, preserved


def in_keepout(x: float, y: float, zones: list[tuple[float, float, float]], extra_pad: float = 0.0) -> bool:
    for zx, zy, r in zones:
        if math.hypot(x - zx, y - zy) < (r + extra_pad):
            return True
    return False


def place_building_row(
    actor_subsys: Any,
    pool: list[dict[str, Any]],
    rng: random.Random,
    x_min: float,
    x_max: float,
    side_sign: float,
    front_y: float,
    gap_cm: float,
    prefix: str,
    static_mob: Any,
) -> int:
    """Tile multi-story Fab buildings cleanly along one side of a boulevard without overlaps."""
    if not pool:
        return 0
    cursor_x = float(x_min)
    idx = 0
    placed = 0
    while cursor_x < x_max:
        item = pool[idx % len(pool)] if idx < len(pool) else rng.choice(pool)
        b = item["bounds"]
        sx = max(b["size_x"], 100.0)
        sy = max(b["size_y"], 100.0)

        # Orient the building's wider facade parallel to the X boulevard facing inward toward Y=0.
        if sx >= sy:
            span_x = sx
            depth_y = sy
            yaw_deg = 180.0 if side_sign > 0 else 0.0
        else:
            span_x = sy
            depth_y = sx
            yaw_deg = -90.0 if side_sign > 0 else 90.0

        # Clamp very narrow facades with a gentle horizontal boost, never distorting vertically excessively.
        b_scale = 1.0
        if b["size_z"] < 750.0:
            b_scale = min(1.45, 900.0 / max(b["size_z"], 1.0))

        eff_span_x = max(span_x * b_scale, 450.0)
        eff_depth_y = depth_y * b_scale
        if cursor_x + eff_span_x * 0.25 > x_max:
            break

        # Position front face right along side_sign * front_y regardless of asset pivot offset.
        cx = cursor_x + eff_span_x * 0.5
        # Approximate rotated pivot-center offset by rotating (center_x, center_y) by yaw_deg.
        rad = math.radians(yaw_deg)
        off_x = (b["center_x"] * math.cos(rad) - b["center_y"] * math.sin(rad)) * b_scale
        off_y = (b["center_x"] * math.sin(rad) + b["center_y"] * math.cos(rad)) * b_scale
        center_world_y = side_sign * (front_y + eff_depth_y * 0.5)
        loc_x = cx - off_x
        loc_y = center_world_y - off_y
        loc_z = -(b["min_z"] * b_scale)

        side_tag = "N" if side_sign > 0 else "S"
        label = f"{prefix}_{side_tag}_{idx:03d}"
        if spawn_static_mesh_actor(
            actor_subsys,
            label,
            item,
            (loc_x, loc_y, loc_z),
            yaw_deg,
            scale=b_scale,
            collision_profile="BlockAll",
            mobility=static_mob,
        ):
            placed += 1

        cursor_x += eff_span_x + gap_cm
        idx += 1
        if idx > 80:
            break
    return placed


def place_end_cap_buildings(
    actor_subsys: Any,
    pool: list[dict[str, Any]],
    rng: random.Random,
    x_pos: float,
    face_sign: float,
    span_y: float,
    prefix: str,
    static_mob: Any,
) -> int:
    """Close off the far boulevard horizon with multi-story vista buildings facing down X."""
    if not pool:
        return 0
    placed = 0
    cursor_y = -span_y
    idx = 0
    while cursor_y < span_y and idx < 12:
        item = rng.choice(pool)
        b = item["bounds"]
        sx = max(b["size_x"], 100.0)
        sy = max(b["size_y"], 100.0)
        # Keep wider face along world Y (perpendicular to boulevard X).
        if sx >= sy:
            yaw_deg = 90.0 if face_sign > 0 else -90.0
            width_y = sx
            depth_x = sy
        else:
            yaw_deg = 0.0 if face_sign > 0 else 180.0
            width_y = sy
            depth_x = sx
        b_scale = 1.15 if b["size_z"] < 900.0 else 1.0
        eff_width = max(width_y * b_scale, 550.0)
        eff_depth = depth_x * b_scale
        cy = cursor_y + eff_width * 0.5
        rad = math.radians(yaw_deg)
        off_x = (b["center_x"] * math.cos(rad) - b["center_y"] * math.sin(rad)) * b_scale
        off_y = (b["center_x"] * math.sin(rad) + b["center_y"] * math.cos(rad)) * b_scale
        center_world_x = x_pos + (-face_sign) * (eff_depth * 0.5)
        loc_z = -(b["min_z"] * b_scale)
        end_tag = "W" if x_pos < 0 else "E"
        if spawn_static_mesh_actor(
            actor_subsys,
            f"{prefix}_EndCap_{end_tag}_{idx:02d}",
            item,
            (center_world_x - off_x, cy - off_y, loc_z),
            yaw_deg,
            scale=b_scale,
            collision_profile="BlockAll",
            mobility=static_mob,
        ):
            placed += 1
        cursor_y += eff_width + 60.0
        idx += 1
    return placed


def assemble_city(cfg: dict[str, Any], catalog: dict[str, Any]) -> dict[str, Any]:
    map_path = cfg["map_path"]
    summary: dict[str, Any] = {
        "map_path": map_path,
        "exists": False,
        "saved": False,
        "cesium_purged": 0,
        "old_asm_purged": 0,
        "road_deck_configured": False,
        "buildings": 0,
        "sidewalks": 0,
        "streetlamps": 0,
        "lamp_lights": 0,
        "street_props": 0,
        "foliage": 0,
        "vehicles": 0,
        "crowd": 0,
        "preserved_portals": 0,
        "preserved_pois": 0,
        "preserved_hero_vehicles": 0,
        "preserved_hero_chars": 0,
        "warnings": [],
    }

    if not unreal.EditorAssetLibrary.does_asset_exist(map_path):
        msg = f"Map does not exist: {map_path}"
        unreal.log_warning(f"[CityAsm] {msg}")
        summary["warnings"].append(msg)
        return summary

    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    ue_subsys = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)

    if not level_subsys.load_level(map_path):
        msg = f"Failed to load map: {map_path}"
        unreal.log_warning(f"[CityAsm] {msg}")
        summary["warnings"].append(msg)
        return summary
    summary["exists"] = True

    try:
        world = ue_subsys.get_editor_world()
        if world:
            ws = world.get_world_settings()
            if ws:
                try_set_prop(ws, ("enable_world_bounds_checks", "bEnableWorldBoundsChecks"), False)
    except Exception:
        pass

    old_asm, cesium = purge_prefixed_and_cesium(actor_subsys, ASM_PREFIX)
    summary["old_asm_purged"] = old_asm
    summary["cesium_purged"] = cesium

    summary["road_deck_configured"] = configure_road_deck_and_mood(actor_subsys, cfg)
    keepout_zones, preserved = collect_keepout_zones(actor_subsys)
    summary["preserved_portals"] = preserved["portals"]
    summary["preserved_pois"] = preserved["pois"]
    summary["preserved_hero_vehicles"] = preserved["hero_vehicles"]
    summary["preserved_hero_chars"] = preserved["hero_chars"]

    # Guarantee Fab_HeroVehicle_1 exists on the clear road lane so driving sequences work.
    if preserved["hero_vehicles"] == 0 and catalog["vehicles"]:
        hero_v = catalog["vehicles"][0]
        try:
            v_actor = actor_subsys.spawn_actor_from_class(
                hero_v["class"],
                unreal.Vector(-450.0, -160.0, 4.0),
                unreal.Rotator(roll=0.0, pitch=0.0, yaw=0.0),
            )
            if v_actor:
                v_actor.set_actor_label("Fab_HeroVehicle_1")
                keepout_zones.append((-450.0, -160.0, 340.0))
                summary["preserved_hero_vehicles"] = 1
        except Exception as exc:
            unreal.log_warning(f"[CityAsm] Could not spawn Fab_HeroVehicle_1: {exc}")

    rng = random.Random(cfg["seed"])
    static_mob = unreal.ComponentMobility.STATIC
    x_min = cfg["x_min"]
    x_max = cfg["x_max"]

    # 1. Multi-story flanking buildings (front row + back skyline depth row + horizon end-caps).
    building_pool = rank_by_keywords(catalog["buildings"], cfg["building_style_boost"])
    if building_pool:
        b_front_n = place_building_row(
            actor_subsys, building_pool, rng, x_min, x_max, 1.0, cfg["building_front_y"],
            cfg["building_gap_cm"], f"{ASM_PREFIX}Building_Front", static_mob,
        )
        b_front_s = place_building_row(
            actor_subsys, building_pool, rng, x_min, x_max, -1.0, cfg["building_front_y"],
            cfg["building_gap_cm"], f"{ASM_PREFIX}Building_Front", static_mob,
        )
        b_back_n = place_building_row(
            actor_subsys, building_pool, rng, x_min - 800.0, x_max + 800.0, 1.0, cfg["building_back_y"],
            cfg["building_gap_cm"] * 1.5, f"{ASM_PREFIX}Building_Back", static_mob,
        )
        b_back_s = place_building_row(
            actor_subsys, building_pool, rng, x_min - 800.0, x_max + 800.0, -1.0, cfg["building_back_y"],
            cfg["building_gap_cm"] * 1.5, f"{ASM_PREFIX}Building_Back", static_mob,
        )
        b_caps = 0
        if cfg["spawn_end_caps"]:
            b_caps += place_end_cap_buildings(
                actor_subsys, building_pool, rng, x_min - 600.0, 1.0,
                cfg["building_front_y"] + 1200.0, f"{ASM_PREFIX}Building", static_mob,
            )
            b_caps += place_end_cap_buildings(
                actor_subsys, building_pool, rng, x_max + 600.0, -1.0,
                cfg["building_front_y"] + 1200.0, f"{ASM_PREFIX}Building", static_mob,
            )
        summary["buildings"] = b_front_n + b_front_s + b_back_n + b_back_s + b_caps
    else:
        summary["warnings"].append("No Fab building StaticMeshes (Z >= 500 cm) available; zero primitive buildings spawned.")

    # 2. Real sidewalk / pavement strips (never BasicShapes cubes).
    if catalog["sidewalks"]:
        sw_item = catalog["sidewalks"][0]
        sw_b = sw_item["bounds"]
        sw_len_x = max(sw_b["size_x"], 200.0)
        sw_wid_y = max(sw_b["size_y"], 150.0)
        band_w = max(cfg["sidewalk_outer_y"] - cfg["sidewalk_inner_y"], 180.0)
        sy_scale = max(0.5, min(3.0, band_w / sw_wid_y))
        idx = 0
        x_cur = x_min
        while x_cur < x_max and idx < 120:
            for side_sign in (1.0, -1.0):
                cy = side_sign * (cfg["sidewalk_inner_y"] + band_w * 0.5)
                lz = -(sw_b["min_z"])
                if spawn_static_mesh_actor(
                    actor_subsys,
                    f"{ASM_PREFIX}Sidewalk_{'N' if side_sign > 0 else 'S'}_{idx:03d}",
                    sw_item,
                    (x_cur + sw_len_x * 0.5, cy, lz),
                    0.0,
                    scale=(1.0, sy_scale, 1.0),
                    collision_profile="BlockAll",
                    mobility=static_mob,
                ):
                    summary["sidewalks"] += 1
            x_cur += sw_len_x
            idx += 1
    else:
        summary["warnings"].append("No Fab sidewalk/pavement meshes discovered; widened wet-asphalt deck serves as pedestrian curb.")

    # 3. Warm Spanish streetlights + balanced UNITLESS PointLights.
    lamp_pool = catalog["streetlamps"]
    lamp_spacing = cfg["lamp_spacing_cm"]
    max_lights = cfg["lamp_max_lights"]
    light_count = 0
    lamp_idx = 0
    x_cur = x_min + 900.0
    while x_cur <= x_max - 900.0:
        for side_sign in (1.0, -1.0):
            ly = side_sign * cfg["curb_y"]
            if in_keepout(x_cur, ly, keepout_zones, extra_pad=40.0):
                continue
            lamp_top_z = 560.0
            if lamp_pool:
                item = lamp_pool[lamp_idx % len(lamp_pool)]
                b = item["bounds"]
                l_scale = 1.0
                if b["size_z"] < 380.0:
                    l_scale = min(2.2, 520.0 / max(b["size_z"], 1.0))
                elif b["size_z"] > 850.0:
                    l_scale = max(0.55, 650.0 / b["size_z"])
                lamp_top_z = b["size_z"] * l_scale
                yaw = -90.0 if side_sign > 0 else 90.0
                if spawn_static_mesh_actor(
                    actor_subsys,
                    f"{ASM_PREFIX}Lamp_{lamp_idx:03d}",
                    item,
                    (x_cur, ly, -(b["min_z"] * l_scale)),
                    yaw,
                    scale=l_scale,
                    collision_profile="BlockAll",
                    mobility=static_mob,
                ):
                    summary["streetlamps"] += 1
            if light_count < max_lights and (lamp_idx % 2 == 0 or not lamp_pool):
                use_accent = (cfg["city_key"] in ("madrid", "ibiza") and (light_count % 5 == 3))
                rgb = cfg["lamp_accent_color"] if use_accent else cfg["lamp_color"]
                l_y_in = side_sign * (cfg["curb_y"] - 140.0)
                if spawn_point_light(
                    actor_subsys,
                    f"{ASM_PREFIX}LampLight_{light_count:02d}",
                    (x_cur, l_y_in, max(380.0, min(620.0, lamp_top_z - 40.0))),
                    rgb,
                    cfg["lamp_intensity"] * (0.72 if use_accent else 1.0),
                    cfg["lamp_radius"],
                ):
                    light_count += 1
            lamp_idx += 1
        x_cur += lamp_spacing
    summary["lamp_lights"] = light_count

    # 4. Street props (benches, bins, bollards, signs, awnings, plus bar terrace props in Ibiza).
    prop_pool = list(catalog["street_props"])
    if cfg.get("use_bar_terrace_props"):
        prop_pool.extend(catalog["interior_tables"][:6])
        prop_pool.extend(catalog["interior_seating"][:8])
    if prop_pool:
        prop_idx = 0
        x_cur = x_min + 1200.0
        while x_cur <= x_max - 1200.0 and summary["street_props"] < 56:
            side_sign = 1.0 if (prop_idx % 2 == 0) else -1.0
            py = side_sign * (cfg["curb_y"] + 150.0 + rng.uniform(-30.0, 90.0))
            if not in_keepout(x_cur, py, keepout_zones):
                item = rng.choice(prop_pool)
                b = item["bounds"]
                yaw = (180.0 if side_sign > 0 else 0.0) + rng.uniform(-8.0, 8.0)
                if spawn_static_mesh_actor(
                    actor_subsys,
                    f"{ASM_PREFIX}Prop_{prop_idx:03d}",
                    item,
                    (x_cur, py, -b["min_z"]),
                    yaw,
                    scale=1.0,
                    collision_profile="BlockAll",
                    mobility=static_mob,
                ):
                    summary["street_props"] += 1
            x_cur += cfg["prop_spacing_cm"] * 0.75
            prop_idx += 1

    # 5. Mediterranean foliage (palms, Aleppo pines, olive trees, shrubs).
    tree_pool = rank_by_keywords(catalog["foliage_trees"], cfg["foliage_boost"])
    shrub_pool = catalog["foliage_shrubs"]
    fol_idx = 0
    if tree_pool or shrub_pool:
        x_cur = x_min + 1100.0
        while x_cur <= x_max - 1100.0 and summary["foliage"] < 48:
            for side_sign in (1.0, -1.0):
                fy = side_sign * (cfg["curb_y"] + 210.0)
                if in_keepout(x_cur, fy, keepout_zones, extra_pad=60.0):
                    continue
                if tree_pool:
                    item = rng.choice(tree_pool)
                    b = item["bounds"]
                    t_scale = rng.uniform(0.85, 1.18)
                    if b["size_z"] * t_scale > 1350.0:
                        t_scale = 1200.0 / max(b["size_z"], 1.0)
                    elif b["size_z"] * t_scale < 420.0:
                        t_scale = 520.0 / max(b["size_z"], 1.0)
                    if spawn_static_mesh_actor(
                        actor_subsys,
                        f"{ASM_PREFIX}Foliage_{fol_idx:03d}",
                        item,
                        (x_cur + rng.uniform(-120.0, 120.0), fy, -(b["min_z"] * t_scale)),
                        rng.uniform(0.0, 360.0),
                        scale=t_scale,
                        collision_profile="NoCollision",
                        mobility=static_mob,
                    ):
                        summary["foliage"] += 1
                        fol_idx += 1
                if shrub_pool and (fol_idx % 2 == 0):
                    s_item = rng.choice(shrub_pool)
                    sb = s_item["bounds"]
                    sy = side_sign * (cfg["curb_y"] + 110.0)
                    if spawn_static_mesh_actor(
                        actor_subsys,
                        f"{ASM_PREFIX}Shrub_{fol_idx:03d}",
                        s_item,
                        (x_cur + 240.0, sy, -sb["min_z"]),
                        rng.uniform(0.0, 360.0),
                        scale=1.0,
                        collision_profile="NoCollision",
                        mobility=static_mob,
                    ):
                        summary["foliage"] += 1
                        fol_idx += 1
            x_cur += cfg["foliage_spacing_cm"]

    # 6. Additional parked vehicles cleanly along the outer curbs (center driving lane stays clear!).
    if catalog["vehicles"]:
        for v_idx, vx in enumerate(cfg["parked_car_x"]):
            side_sign = 1.0 if (v_idx % 2 == 0) else -1.0
            vy = side_sign * cfg["parked_car_y"]
            if abs(vy) < cfg["clear_lane_half_y"] or in_keepout(vx, vy, keepout_zones, extra_pad=180.0):
                continue
            v_item = catalog["vehicles"][(v_idx + 1) % len(catalog["vehicles"])]
            yaw = 180.0 if side_sign > 0 else 0.0
            try:
                va = actor_subsys.spawn_actor_from_class(
                    v_item["class"],
                    unreal.Vector(vx, vy, 4.0),
                    unreal.Rotator(roll=0.0, pitch=0.0, yaw=yaw),
                )
                if va:
                    va.set_actor_label(f"{ASM_PREFIX}Vehicle_{v_idx:02d}")
                    summary["vehicles"] += 1
                    keepout_zones.append((vx, vy, 280.0))
            except Exception as exc:
                unreal.log_warning(f"[CityAsm] Parked vehicle spawn failed: {exc}")

    # 7. Pedestrian crowd along both sidewalks.
    if catalog["crowd"]:
        crowd_cls = catalog["crowd"][0]["class"]
        for c_idx in range(cfg["crowd_count"]):
            side_sign = 1.0 if (c_idx % 2 == 0) else -1.0
            frac = (c_idx + 0.5) / max(cfg["crowd_count"], 1)
            cx = (x_min + 1800.0) + frac * ((x_max - 1800.0) - (x_min + 1800.0))
            cy = side_sign * (cfg["curb_y"] + 230.0 + rng.uniform(-60.0, 90.0))
            if in_keepout(cx, cy, keepout_zones, extra_pad=80.0):
                continue
            yaw = 0.0 if side_sign > 0 else 180.0
            try:
                ca = actor_subsys.spawn_actor_from_class(
                    crowd_cls,
                    unreal.Vector(cx, cy, 0.0),
                    unreal.Rotator(roll=0.0, pitch=0.0, yaw=yaw + rng.uniform(-18.0, 18.0)),
                )
                if ca:
                    ca.set_actor_label(f"{ASM_PREFIX}Crowd_{c_idx:02d}")
                    summary["crowd"] += 1
            except Exception as exc:
                unreal.log_warning(f"[CityAsm] Crowd spawn failed: {exc}")

    try:
        summary["saved"] = bool(level_subsys.save_current_level())
    except Exception:
        summary["saved"] = False
    unreal.log(
        f"[CityAsm] {map_path}: saved={summary['saved']} buildings={summary['buildings']} "
        f"sidewalks={summary['sidewalks']} lamps={summary['streetlamps']} lights={summary['lamp_lights']} "
        f"props={summary['street_props']} foliage={summary['foliage']} "
        f"vehicles={summary['vehicles']} crowd={summary['crowd']} cesium_purged={cesium}"
    )
    return summary


def upgrade_casino_interior(catalog: dict[str, Any]) -> dict[str, Any]:
    summary: dict[str, Any] = {
        "map_path": CASINO_MAP_PATH,
        "exists": False,
        "saved": False,
        "cesium_purged": 0,
        "old_asm_purged": 0,
        "interior_props": 0,
        "preserved_casino_stations": 0,
        "preserved_croupiers": 0,
        "warnings": [],
    }
    if not unreal.EditorAssetLibrary.does_asset_exist(CASINO_MAP_PATH):
        msg = f"Casino map missing: {CASINO_MAP_PATH}"
        unreal.log_warning(f"[CityAsm] {msg}")
        summary["warnings"].append(msg)
        return summary

    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    if not level_subsys.load_level(CASINO_MAP_PATH):
        msg = f"Failed loading casino map: {CASINO_MAP_PATH}"
        unreal.log_warning(f"[CityAsm] {msg}")
        summary["warnings"].append(msg)
        return summary
    summary["exists"] = True

    old_asm, cesium = purge_prefixed_and_cesium(actor_subsys, CASINO_ASM_PREFIX)
    summary["old_asm_purged"] = old_asm
    summary["cesium_purged"] = cesium

    # Count preserved critical actors (never modified or deleted).
    for actor in actor_subsys.get_all_level_actors():
        try:
            lbl = actor.get_actor_label()
            cls_name = actor.get_class().get_name()
        except Exception:
            continue
        if "VidaLocaCasinoStation" in cls_name or lbl.startswith("Station_"):
            summary["preserved_casino_stations"] += 1
        elif lbl.startswith("Croupier_BJ_"):
            summary["preserved_croupiers"] += 1

    seating = catalog["interior_seating"]
    tables = catalog["interior_tables"]
    bottles = catalog["interior_bottles"]
    lights = catalog["interior_lights"]
    decor = catalog["interior_decor"]

    if not (seating or tables or bottles or lights or decor):
        msg = "No Fab bar/interior meshes (FermeBleueBar / ModernLivingRoom) discovered; leaving casino unchanged."
        unreal.log_warning(f"[CityAsm] {msg}")
        summary["warnings"].append(msg)
        if old_asm or cesium:
            summary["saved"] = bool(level_subsys.save_current_level())
        return summary

    static_mob = unreal.ComponentMobility.STATIC
    rng = random.Random(777)

    # Clear perimeter lounge/bar pockets inside L_Casino_Madrid_Luxury:
    # Hall: X -1800..1800, Y -1400..1400, floor Z=0 (VIP terrace X 850..1750, floor Z=60).
    lounge_anchors = [
        # Entry South-West & South-East wings (clear of ExitDoor at -1640,0 and Slot wall at Y=-1120)
        (-1380.0, -560.0, 0.0, 45.0),
        (-1380.0, 560.0, 0.0, -45.0),
        (-1120.0, 980.0, 0.0, -90.0),
        # Mid-hall lounge edges clear of roulette (0,0) and blackjack tables (-620, 80, 760 @ Y=980)
        (-160.0, -680.0, 0.0, 90.0),
        (460.0, -680.0, 0.0, 90.0),
        # Elevated VIP terrace perimeter flanks (floor Z=60, clear of poker at 1320, ±520)
        (1620.0, -1020.0, 60.0, 180.0),
        (1620.0, 1020.0, 60.0, 180.0),
        (1640.0, 0.0, 60.0, 180.0),
    ]

    prop_idx = 0
    for ax, ay, fz, yaw_base in lounge_anchors:
        table_top_z = fz + 75.0
        if tables:
            t_item = rng.choice(tables)
            tb = t_item["bounds"]
            t_scale = 1.0
            if tb["size_z"] > 125.0:
                t_scale = 95.0 / tb["size_z"]
            table_top_z = fz + tb["size_z"] * t_scale
            if spawn_static_mesh_actor(
                actor_subsys,
                f"{CASINO_ASM_PREFIX}Table_{prop_idx:02d}",
                t_item,
                (ax, ay, fz - tb["min_z"] * t_scale),
                yaw_base,
                scale=t_scale,
                collision_profile="BlockAll",
                mobility=static_mob,
            ):
                summary["interior_props"] += 1
                prop_idx += 1

        if seating:
            for side_off in (-110.0, 110.0):
                s_item = rng.choice(seating)
                sb = s_item["bounds"]
                rad = math.radians(yaw_base)
                sx = ax - math.sin(rad) * side_off
                sy = ay + math.cos(rad) * side_off
                if spawn_static_mesh_actor(
                    actor_subsys,
                    f"{CASINO_ASM_PREFIX}Seat_{prop_idx:02d}",
                    s_item,
                    (sx, sy, fz - sb["min_z"]),
                    yaw_base + (180.0 if side_off > 0 else 0.0),
                    scale=1.0,
                    collision_profile="BlockAll",
                    mobility=static_mob,
                ):
                    summary["interior_props"] += 1
                    prop_idx += 1

        if bottles:
            for b_i in range(2):
                b_item = rng.choice(bottles)
                bb = b_item["bounds"]
                bx = ax + rng.uniform(-24.0, 24.0)
                by = ay + rng.uniform(-24.0, 24.0)
                if spawn_static_mesh_actor(
                    actor_subsys,
                    f"{CASINO_ASM_PREFIX}Bottle_{prop_idx:02d}_{b_i}",
                    b_item,
                    (bx, by, table_top_z - bb["min_z"]),
                    rng.uniform(0.0, 360.0),
                    scale=1.0,
                    collision_profile="NoCollision",
                    mobility=static_mob,
                ):
                    summary["interior_props"] += 1
                    prop_idx += 1

        if lights and (prop_idx % 2 == 0):
            l_item = rng.choice(lights)
            lb = l_item["bounds"]
            if spawn_static_mesh_actor(
                actor_subsys,
                f"{CASINO_ASM_PREFIX}Lamp_{prop_idx:02d}",
                l_item,
                (ax + 45.0, ay, table_top_z - lb["min_z"]),
                yaw_base,
                scale=1.0,
                collision_profile="NoCollision",
                mobility=static_mob,
            ):
                summary["interior_props"] += 1
                prop_idx += 1

    if decor:
        decor_spots = [
            (-1680.0, -900.0, 0.0, 0.0),
            (-1680.0, 900.0, 0.0, 0.0),
            (1180.0, -1180.0, 60.0, 90.0),
            (1180.0, 1180.0, 60.0, -90.0),
        ]
        for dx, dy, fz, dyaw in decor_spots:
            d_item = rng.choice(decor)
            db = d_item["bounds"]
            if spawn_static_mesh_actor(
                actor_subsys,
                f"{CASINO_ASM_PREFIX}Decor_{prop_idx:02d}",
                d_item,
                (dx, dy, fz - db["min_z"]),
                dyaw,
                scale=1.0,
                collision_profile="BlockAll",
                mobility=static_mob,
            ):
                summary["interior_props"] += 1
                prop_idx += 1

    try:
        summary["saved"] = bool(level_subsys.save_current_level())
    except Exception:
        summary["saved"] = False
    unreal.log(
        f"[CityAsm] {CASINO_MAP_PATH}: saved={summary['saved']} interior_props={summary['interior_props']} "
        f"preserved_stations={summary['preserved_casino_stations']} preserved_croupiers={summary['preserved_croupiers']}"
    )
    return summary


def resolve_report_path() -> str:
    if os.name == "nt":
        parent = os.path.dirname(PRIMARY_REPORT_PATH)
        try:
            os.makedirs(parent, exist_ok=True)
            test_path = os.path.join(parent, ".write_test_city_asm")
            with open(test_path, "w", encoding="utf-8") as fh:
                fh.write("ok")
            os.remove(test_path)
            return PRIMARY_REPORT_PATH
        except Exception:
            pass
    try:
        saved_dir = str(unreal.Paths.project_saved_dir())
    except Exception:
        saved_dir = os.getcwd()
    os.makedirs(saved_dir, exist_ok=True)
    return os.path.join(saved_dir, "city_assembly_report.json")


def write_audit_report(catalog: dict[str, Any], map_reports: list[dict[str, Any]]) -> str:
    report_path = resolve_report_path()
    payload = {
        "generated_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "os_name": os.name,
        "discovered_packs": catalog["discovered_packs"],
        "asset_counts": {
            "buildings": len(catalog["buildings"]),
            "streetlamps": len(catalog["streetlamps"]),
            "street_props": len(catalog["street_props"]),
            "foliage_trees": len(catalog["foliage_trees"]),
            "foliage_shrubs": len(catalog["foliage_shrubs"]),
            "sidewalks": len(catalog["sidewalks"]),
            "interior_seating": len(catalog["interior_seating"]),
            "interior_tables": len(catalog["interior_tables"]),
            "interior_bottles": len(catalog["interior_bottles"]),
            "interior_lights": len(catalog["interior_lights"]),
            "interior_decor": len(catalog["interior_decor"]),
            "vehicles": len(catalog["vehicles"]),
            "crowd": len(catalog["crowd"]),
        },
        "sample_assets": {
            "buildings": [x["path"] for x in catalog["buildings"][:8]],
            "streetlamps": [x["path"] for x in catalog["streetlamps"][:8]],
            "street_props": [x["path"] for x in catalog["street_props"][:8]],
            "foliage_trees": [x["path"] for x in catalog["foliage_trees"][:8]],
            "sidewalks": [x["path"] for x in catalog["sidewalks"][:8]],
            "interior_seating": [x["path"] for x in catalog["interior_seating"][:8]],
            "interior_tables": [x["path"] for x in catalog["interior_tables"][:8]],
            "interior_bottles": [x["path"] for x in catalog["interior_bottles"][:8]],
            "vehicles": [x["path"] for x in catalog["vehicles"][:8]],
            "crowd": [x["path"] for x in catalog["crowd"][:8]],
        },
        "missing_categories": catalog["missing_categories"],
        "missing_recommended_packs": catalog["missing_recommended_packs"],
        "maps": map_reports,
    }
    with open(report_path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2)
    unreal.log(f"[CityAsm] Audit report written to {report_path}")
    return report_path


def main() -> None:
    catalog = discover_fab_assets()
    map_reports: list[dict[str, Any]] = []
    for cfg in CITY_CONFIGS:
        map_reports.append(assemble_city(cfg, catalog))
    map_reports.append(upgrade_casino_interior(catalog))
    report_path = write_audit_report(catalog, map_reports)
    unreal.log(f"[CityAsm] DONE — assembled {len(CITY_CONFIGS)} Spanish cities + casino lounge. Report: {report_path}")


if __name__ == "__main__":
    main()
