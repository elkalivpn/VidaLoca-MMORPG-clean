"""UE 5.8 Offline Editor Builder: Walkable Luxury 3D Casino Interior
(/Game/Maps/L_Casino_Madrid_Luxury) + Gran Casino Entrance Portals in Madrid & Marbella.

Run via:
  UnrealEditor-Cmd.exe VidaLoca.uproject -ExecutePythonScript=Content/Python/build_luxury_casino_interior.py -unattended -nop4 -nosplash
"""

import unreal

CASINO_MAP_PATH = "/Game/Maps/L_Casino_Madrid_Luxury"
MAT_DIR = "/Game/VidaLoca/Materials/Casino"
CITY_PORTAL_MAPS = [
    ("/Game/Maps/L_MadridCentro_GranVia", (-550.0, 260.0, 95.0), "Portal_GranCasino_Madrid"),
    ("/Game/Maps/L_Marbella_PuertoBanus", (-520.0, 240.0, 95.0), "Portal_GranCasino_Marbella"),
]


def try_set(obj, prop_names, value):
    for name in prop_names:
        try:
            obj.set_editor_property(name, value)
            return True
        except Exception:
            continue
    return False


def make_pbr_material(name: str, color: tuple, metallic: float, roughness: float, emissive_boost: float = 0.0):
    asset_path = f"{MAT_DIR}/{name}"
    if unreal.EditorAssetLibrary.does_asset_exist(asset_path):
        mat = unreal.EditorAssetLibrary.load_asset(asset_path)
        if mat:
            return mat

    asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
    factory = unreal.MaterialFactoryNew()
    mat = asset_tools.create_asset(name, MAT_DIR, unreal.Material, factory)
    if not mat:
        return None

    lib = unreal.MaterialEditingLibrary

    def set_const_param(node_cls, x, y, prop, val):
        node = lib.create_material_expression(mat, node_cls, x, y)
        if isinstance(val, tuple):
            try_set(node, ("constant",), unreal.LinearColor(*val))
        else:
            try_set(node, ("r",), float(val))
        lib.connect_material_property(node, "", prop)
        return node

    set_const_param(unreal.MaterialExpressionConstant3Vector, -400, -100, unreal.MaterialProperty.MP_BASE_COLOR, color)
    set_const_param(unreal.MaterialExpressionConstant, -400, 100, unreal.MaterialProperty.MP_METALLIC, metallic)
    set_const_param(unreal.MaterialExpressionConstant, -400, 220, unreal.MaterialProperty.MP_ROUGHNESS, roughness)

    if emissive_boost > 0.0:
        em = (color[0] * emissive_boost, color[1] * emissive_boost, color[2] * emissive_boost, 1.0)
        set_const_param(unreal.MaterialExpressionConstant3Vector, -400, 360, unreal.MaterialProperty.MP_EMISSIVE_COLOR, em)

    lib.recompile_material(mat)
    unreal.EditorAssetLibrary.save_asset(asset_path)
    return mat


def spawn_box(actor_subsys, cube_mesh, mat, label: str, loc: tuple, scale: tuple, rot: tuple = (0.0, 0.0, 0.0)):
    actor = actor_subsys.spawn_actor_from_class(
        unreal.StaticMeshActor,
        unreal.Vector(*loc),
        unreal.Rotator(roll=rot[0], pitch=rot[1], yaw=rot[2]),
    )
    if not actor:
        return None
    actor.set_actor_label(label)
    comp = actor.static_mesh_component
    if comp and cube_mesh:
        comp.set_static_mesh(cube_mesh)
        if mat:
            comp.set_material(0, mat)
        try_set(comp, ("collision_profile_name",), "BlockAll")
    actor.set_actor_scale3d(unreal.Vector(*scale))
    return actor


def spawn_cylinder(actor_subsys, cyl_mesh, mat, label: str, loc: tuple, scale: tuple, rot: tuple = (0.0, 0.0, 0.0)):
    actor = actor_subsys.spawn_actor_from_class(
        unreal.StaticMeshActor,
        unreal.Vector(*loc),
        unreal.Rotator(roll=rot[0], pitch=rot[1], yaw=rot[2]),
    )
    if not actor:
        return None
    actor.set_actor_label(label)
    comp = actor.static_mesh_component
    if comp and cyl_mesh:
        comp.set_static_mesh(cyl_mesh)
        if mat:
            comp.set_material(0, mat)
    actor.set_actor_scale3d(unreal.Vector(*scale))
    return actor


def spawn_station(actor_subsys, station_cls, label: str, loc: tuple, rot: tuple, stype_name: str, display_label: str, target_map: str = "", min_bet: float = 25.0):
    if not station_cls:
        return None
    station = actor_subsys.spawn_actor_from_class(
        station_cls,
        unreal.Vector(*loc),
        unreal.Rotator(roll=rot[0], pitch=rot[1], yaw=rot[2]),
    )
    if not station:
        return None
    station.set_actor_label(label)
    enum_cls = getattr(unreal, "VidaLocaCasinoStationType", None)
    if enum_cls and hasattr(enum_cls, stype_name):
        try_set(station, ("station_type", "StationType"), getattr(enum_cls, stype_name))
    try_set(station, ("station_label", "StationLabel"), display_label)
    if target_map:
        try_set(station, ("target_map_name", "TargetMapName"), target_map)
    try_set(station, ("min_bet", "MinBet"), float(min_bet))
    return station


def spawn_point_light(actor_subsys, label: str, loc: tuple, rgb: tuple, intensity: float, radius: float):
    actor = actor_subsys.spawn_actor_from_class(
        unreal.PointLight, unreal.Vector(*loc), unreal.Rotator(0.0, 0.0, 0.0)
    )
    if actor:
        actor.set_actor_label(label)
        comp = actor.get_component_by_class(unreal.PointLightComponent)
        if comp:
            try_set(comp, ("intensity_units",), unreal.LightUnits.UNITLESS)
            try_set(comp, ("intensity",), float(intensity))
            try_set(comp, ("attenuation_radius",), float(radius))
            try_set(comp, ("light_color",), unreal.Color(rgb[0], rgb[1], rgb[2], 255))
    return actor


def build_casino_map():
    unreal.log("[VidaLoca Casino] Creating bespoke PBR luxury materials...")
    mats = {
        "marble": make_pbr_material("M_Casino_MarbleFloor", (0.04, 0.04, 0.05, 1.0), 0.15, 0.12),
        "wall": make_pbr_material("M_Casino_ObsidianWall", (0.05, 0.045, 0.06, 1.0), 0.25, 0.35),
        "velvet": make_pbr_material("M_Casino_VelvetRed", (0.45, 0.03, 0.06, 1.0), 0.0, 0.85),
        "gold": make_pbr_material("M_Casino_BrushedGold", (0.88, 0.68, 0.22, 1.0), 0.95, 0.22),
        "felt": make_pbr_material("M_Casino_EmeraldFelt", (0.02, 0.28, 0.14, 1.0), 0.0, 0.90),
        "mahogany": make_pbr_material("M_Casino_MahoganyWood", (0.14, 0.05, 0.03, 1.0), 0.1, 0.28),
        "neon_gold": make_pbr_material("M_Casino_NeonGold", (1.0, 0.78, 0.24, 1.0), 0.0, 0.2, 3.0),
        "neon_red": make_pbr_material("M_Casino_NeonCrimson", (1.0, 0.14, 0.26, 1.0), 0.0, 0.2, 2.8),
    }

    cube_mesh = unreal.EditorAssetLibrary.load_asset("/Engine/BasicShapes/Cube.Cube")
    cyl_mesh = unreal.EditorAssetLibrary.load_asset("/Engine/BasicShapes/Cylinder.Cylinder")
    station_cls = unreal.load_class(None, "/Script/VidaLoca.VidaLocaCasinoStation")
    croupier_bp = unreal.EditorAssetLibrary.load_asset("/Game/CitySampleCrowd/Blueprints/BP_CrowdCharacter")
    croupier_cls = croupier_bp.generated_class() if croupier_bp else None

    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    ue_subsys = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)

    if unreal.EditorAssetLibrary.does_asset_exist(CASINO_MAP_PATH):
        loaded = level_subsys.load_level(CASINO_MAP_PATH)
        if not loaded:
            raise RuntimeError(f"[VidaLoca Casino] ABORT: failed to load existing {CASINO_MAP_PATH}")
    else:
        created = level_subsys.new_level(CASINO_MAP_PATH)
        if not created:
            raise RuntimeError(f"[VidaLoca Casino] ABORT: failed to create {CASINO_MAP_PATH}")

    active_world = ue_subsys.get_editor_world()
    active_name = active_world.get_name() if active_world else ""
    if "L_Casino_Madrid_Luxury" not in active_name:
        raise RuntimeError(
            f"[VidaLoca Casino] ABORT: active world is '{active_name}', expected L_Casino_Madrid_Luxury — refusing to overwrite wrong map!"
        )

    # Cleanly remove all existing actors inside L_Casino_Madrid_Luxury before rebuilding sculpted layout
    for existing in list(actor_subsys.get_all_level_actors()):
        cls_name = existing.get_class().get_name()
        if cls_name in ("WorldSettings", "Brush"):
            continue
        try:
            actor_subsys.destroy_actor(existing)
        except Exception:
            pass

    # Grand Hall Dimensions: 36m (X: -1800..1800) x 28m (Y: -1400..1400) x 9m (Z: 0..900)
    spawn_box(actor_subsys, cube_mesh, mats["marble"], "Casino_MarbleFloor", (0, 0, -20), (36.0, 28.0, 0.4))
    spawn_box(actor_subsys, cube_mesh, mats["velvet"], "Casino_RedCarpet_Main", (0, 0, 2), (26.0, 4.2, 0.04))
    spawn_box(actor_subsys, cube_mesh, mats["velvet"], "Casino_VIP_Terrace_Floor", (1300, 0, 30), (9.0, 24.0, 0.6))

    # Ceiling & Walls
    spawn_box(actor_subsys, cube_mesh, mats["wall"], "Casino_Ceiling", (0, 0, 920), (36.5, 28.5, 0.4))
    spawn_box(actor_subsys, cube_mesh, mats["wall"], "Casino_Wall_North", (1820, 0, 450), (0.4, 28.5, 9.2))
    spawn_box(actor_subsys, cube_mesh, mats["wall"], "Casino_Wall_South", (-1820, 0, 450), (0.4, 28.5, 9.2))
    spawn_box(actor_subsys, cube_mesh, mats["wall"], "Casino_Wall_West", (0, -1420, 450), (36.5, 0.4, 9.2))
    spawn_box(actor_subsys, cube_mesh, mats["wall"], "Casino_Wall_East", (0, 1420, 450), (36.5, 0.4, 9.2))

    # Gold base molding strips
    spawn_box(actor_subsys, cube_mesh, mats["gold"], "Casino_GoldTrim_West", (0, -1395, 16), (36.0, 0.12, 0.32))
    spawn_box(actor_subsys, cube_mesh, mats["gold"], "Casino_GoldTrim_East", (0, 1395, 16), (36.0, 0.12, 0.32))

    # 8 Art-Deco Columns with gold rings + 4 Grand Chandeliers
    for cx in (-1100, -350, 400, 1050):
        for cy in (-720, 720):
            spawn_cylinder(actor_subsys, cyl_mesh, mats["marble"], f"Col_{cx}_{cy}", (cx, cy, 450), (0.85, 0.85, 9.0))
            spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], f"ColRingBot_{cx}_{cy}", (cx, cy, 45), (1.05, 1.05, 0.45))
            spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], f"ColRingTop_{cx}_{cy}", (cx, cy, 855), (1.1, 1.1, 0.5))

    for i, (lx, ly) in enumerate(((-800, 0), (0, 0), (700, 0), (1320, 0))):
        spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], f"Chandelier_Rod_{i}", (lx, ly, 840), (0.08, 0.08, 1.4))
        spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], f"Chandelier_Frame_{i}", (lx, ly, 770), (2.5, 2.5, 0.12))
        spawn_cylinder(actor_subsys, cyl_mesh, mats["neon_gold"], f"Chandelier_Core_{i}", (lx, ly, 755), (1.5, 1.5, 0.10))
        spawn_point_light(actor_subsys, f"Chandelier_Light_{i}", (lx, ly, 690), (255, 226, 174), 95.0, 2400.0)

    def spawn_stool(label_prefix: str, x: float, y: float, z_floor: float = 0.0):
        spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], f"{label_prefix}_Base", (x, y, z_floor + 2), (0.38, 0.38, 0.04))
        spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], f"{label_prefix}_Stem", (x, y, z_floor + 33), (0.12, 0.12, 0.62))
        spawn_cylinder(actor_subsys, cyl_mesh, mats["velvet"], f"{label_prefix}_Seat", (x, y, z_floor + 68), (0.44, 0.44, 0.12))

    # Bank of 6 Luxury 3D Slot Machines (West Wall)
    for i in range(6):
        sx = -950.0 + i * 280.0
        sy = -1120.0
        spawn_box(actor_subsys, cube_mesh, mats["mahogany"], f"Slot_Plinth_{i+1}", (sx, sy, 40), (0.76, 0.64, 0.80))
        spawn_box(actor_subsys, cube_mesh, mats["mahogany"], f"Slot_Cabinet_{i+1}", (sx, sy, 125), (0.86, 0.72, 0.92))
        spawn_box(actor_subsys, cube_mesh, mats["gold"], f"Slot_Trim_{i+1}", (sx, sy + 37, 128), (0.78, 0.06, 0.84))
        spawn_box(actor_subsys, cube_mesh, mats["neon_red" if i % 2 == 0 else "neon_gold"], f"Slot_Screen_{i+1}", (sx, sy + 41, 130), (0.64, 0.03, 0.56))
        spawn_stool(f"Slot_Stool_{i+1}", sx, sy + 125, 0.0)
        spawn_station(
            actor_subsys,
            station_cls,
            f"Station_Slot_{i+1}",
            (sx, sy + 40, 0),
            (0.0, 0.0, -90.0),
            "SLOT_MACHINE",
            f"Tragaperras Royale #{i+1}",
            min_bet=25.0,
        )
        spawn_point_light(actor_subsys, f"Slot_Glow_{i+1}", (sx, sy + 95, 195), (255, 86, 118) if i % 2 == 0 else (255, 204, 88), 20.0, 600.0)

    # 3 Sculpted Luxury Blackjack Tables (East Wing) — slender twin pedestals + non-overlapping felt/rail + grounded croupiers
    for i, bx in enumerate((-620.0, 80.0, 760.0)):
        by = 980.0
        spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], f"BJ_CapL_{i+1}", (bx - 68, by, 3), (0.44, 0.44, 0.06))
        spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], f"BJ_CapR_{i+1}", (bx + 68, by, 3), (0.44, 0.44, 0.06))
        spawn_cylinder(actor_subsys, cyl_mesh, mats["mahogany"], f"BJ_LegL_{i+1}", (bx - 68, by, 39), (0.28, 0.28, 0.72))
        spawn_cylinder(actor_subsys, cyl_mesh, mats["mahogany"], f"BJ_LegR_{i+1}", (bx + 68, by, 39), (0.28, 0.28, 0.72))
        spawn_box(actor_subsys, cube_mesh, mats["mahogany"], f"BJ_Apron_{i+1}", (bx, by, 76), (2.24, 1.38, 0.08))
        spawn_box(actor_subsys, cube_mesh, mats["gold"], f"BJ_Rail_{i+1}", (bx, by, 80.5), (2.30, 1.44, 0.03))
        spawn_box(actor_subsys, cube_mesh, mats["felt"], f"BJ_Felt_{i+1}", (bx, by, 83.5), (2.04, 1.18, 0.03))
        spawn_box(actor_subsys, cube_mesh, mats["mahogany"], f"BJ_Shoe_{i+1}", (bx + 68, by + 30, 88), (0.14, 0.26, 0.08))
        spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], f"BJ_Chips_{i+1}", (bx - 52, by + 28, 88), (0.12, 0.12, 0.08))
        for p in (-70, 0, 70):
            spawn_stool(f"BJ_Stool_{i+1}_{p}", bx + p, by - 115, 0.0)
        if croupier_cls:
            npc = actor_subsys.spawn_actor_from_class(
                croupier_cls, unreal.Vector(bx, by + 115, 0.0), unreal.Rotator(roll=0.0, pitch=0.0, yaw=-90.0)
            )
            if npc:
                npc.set_actor_label(f"Croupier_BJ_{i+1}")
        spawn_station(
            actor_subsys,
            station_cls,
            f"Station_Blackjack_{i+1}",
            (bx, by, 0),
            (0.0, 0.0, 90.0),
            "BLACKJACK_TABLE",
            f"Mesa Blackjack VIP #{i+1}",
            min_bet=50.0,
        )
        spawn_point_light(actor_subsys, f"BJ_Spot_{i+1}", (bx, by, 260), (255, 234, 192), 42.0, 1050.0)

    # Grand Central Sculpted Roulette Table — pedestal column, brass footrest, clean rim, multi-tier wheel & 6 stools
    spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], "Roulette_Plinth", (0, 0, 4), (1.18, 1.18, 0.08))
    spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], "Roulette_Footrest", (0, 0, 18), (1.42, 1.42, 0.04))
    spawn_cylinder(actor_subsys, cyl_mesh, mats["mahogany"], "Roulette_Pedestal", (0, 0, 38), (0.82, 0.82, 0.76))
    spawn_cylinder(actor_subsys, cyl_mesh, mats["mahogany"], "Roulette_Apron", (0, 0, 77), (2.52, 2.52, 0.08))
    spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], "Roulette_RimTrim", (0, 0, 81.5), (2.58, 2.58, 0.03))
    spawn_cylinder(actor_subsys, cyl_mesh, mats["felt"], "Roulette_Felt", (0, 0, 84), (2.28, 2.28, 0.03))
    spawn_cylinder(actor_subsys, cyl_mesh, mats["mahogany"], "Roulette_WheelBowl", (0, 0, 88), (0.98, 0.98, 0.10))
    spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], "Roulette_WheelCone", (0, 0, 94), (0.68, 0.68, 0.08))
    spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], "Roulette_Spinner", (0, 0, 101), (0.14, 0.14, 0.14))
    for k, (rx, ry) in enumerate((
        (-168, 0), (168, 0), (-84, -146), (84, -146), (-84, 146), (84, 146)
    )):
        spawn_stool(f"Roulette_Stool_{k+1}", rx, ry, 0.0)
    spawn_station(
        actor_subsys,
        station_cls,
        "Station_Roulette_Main",
        (0, 0, 0),
        (0.0, 0.0, 0.0),
        "ROULETTE_TABLE",
        "Ruleta Francesa Gran Via",
        min_bet=25.0,
    )

    # VIP Terrace brushed-gold front step trim
    spawn_box(actor_subsys, cube_mesh, mats["gold"], "Casino_VIP_Terrace_StepTrim", (850, 0, 30), (0.08, 24.0, 0.60))

    # 2 High-Stakes Sculpted VIP Poker PvP Tables (Elevated North Terrace, floor Z=60)
    for i, py in enumerate((-520.0, 520.0)):
        px = 1320.0
        spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], f"Poker_CapA_{i+1}", (px, py - 78, 63), (0.44, 0.44, 0.06))
        spawn_cylinder(actor_subsys, cyl_mesh, mats["gold"], f"Poker_CapB_{i+1}", (px, py + 78, 63), (0.44, 0.44, 0.06))
        spawn_cylinder(actor_subsys, cyl_mesh, mats["mahogany"], f"Poker_LegA_{i+1}", (px, py - 78, 99), (0.28, 0.28, 0.72))
        spawn_cylinder(actor_subsys, cyl_mesh, mats["mahogany"], f"Poker_LegB_{i+1}", (px, py + 78, 99), (0.28, 0.28, 0.72))
        spawn_box(actor_subsys, cube_mesh, mats["mahogany"], f"Poker_Apron_{i+1}", (px, py, 136), (1.84, 2.84, 0.08))
        spawn_box(actor_subsys, cube_mesh, mats["gold"], f"Poker_Trim_{i+1}", (px, py, 140.5), (1.92, 2.90, 0.03))
        spawn_box(actor_subsys, cube_mesh, mats["felt"], f"Poker_Felt_{i+1}", (px, py, 143.5), (1.66, 2.60, 0.03))
        spawn_stool(f"Poker_StoolL_{i+1}", px - 125, py, 60.0)
        spawn_stool(f"Poker_StoolR_{i+1}", px + 125, py, 60.0)
        spawn_station(
            actor_subsys,
            station_cls,
            f"Station_Poker_VIP_{i+1}",
            (px, py, 60),
            (0.0, 0.0, 0.0),
            "POKER_TABLE",
            f"Mesa Poker PvP VIP #{i+1}",
            min_bet=0.0,
        )

    # Exit Grand Double Doors back to Madrid Gran Via
    spawn_box(actor_subsys, cube_mesh, mats["gold"], "ExitDoor_Frame", (-1780, 0, 175), (0.25, 3.6, 3.5))
    spawn_box(actor_subsys, cube_mesh, mats["neon_gold"], "ExitDoor_Sign", (-1760, 0, 365), (0.12, 2.4, 0.35))
    spawn_station(
        actor_subsys,
        station_cls,
        "Station_Exit_To_GranVia",
        (-1640, 0, 0),
        (0.0, 0.0, 0.0),
        "EXIT_DOOR",
        "Salir a Gran Via",
        target_map="L_MadridCentro_GranVia",
    )

    # PlayerStart facing down the red velvet carpet toward the roulette rotunda
    actor_subsys.spawn_actor_from_class(
        unreal.PlayerStart, unreal.Vector(-1400.0, 0.0, 105.0), unreal.Rotator(0.0, 0.0, 0.0)
    )

    # PostProcessVolume (ACES Filmic + Lumen GI & Reflections + subtle Bloom)
    ppv = actor_subsys.spawn_actor_from_class(
        unreal.PostProcessVolume, unreal.Vector(0, 0, 400), unreal.Rotator(0, 0, 0)
    )
    if ppv:
        ppv.set_actor_label("Casino_PostProcess_Lumen")
        try_set(ppv, ("unbound", "bUnbound"), True)
        settings = ppv.get_editor_property("settings")
        if settings:
            try_set(settings, ("override_auto_exposure_method",), True)
            try_set(settings, ("auto_exposure_method",), unreal.AutoExposureMethod.AEM_HISTOGRAM)
            try_set(settings, ("override_auto_exposure_min_brightness",), True)
            try_set(settings, ("auto_exposure_min_brightness",), 0.25)
            try_set(settings, ("override_auto_exposure_max_brightness",), True)
            try_set(settings, ("auto_exposure_max_brightness",), 1.8)
            try_set(settings, ("override_auto_exposure_bias",), True)
            try_set(settings, ("auto_exposure_bias",), 0.5)
            try_set(settings, ("override_bloom_intensity",), True)
            try_set(settings, ("bloom_intensity",), 0.16)
            try_set(ppv, ("settings",), settings)

    level_subsys.save_current_level()
    unreal.log(f"[VidaLoca Casino] Saved {CASINO_MAP_PATH}")


def wire_city_casino_portals():
    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    station_cls = unreal.load_class(None, "/Script/VidaLoca.VidaLocaCasinoStation")
    cube_mesh = unreal.EditorAssetLibrary.load_asset("/Engine/BasicShapes/Cube.Cube")
    neon_gold = unreal.EditorAssetLibrary.load_asset(f"{MAT_DIR}/M_Casino_NeonGold")

    for map_path, loc, label in CITY_PORTAL_MAPS:
        if not unreal.EditorAssetLibrary.does_asset_exist(map_path):
            continue
        level_subsys.load_level(map_path)
        exists = any(a.get_actor_label() == label for a in actor_subsys.get_all_level_actors())
        if not exists:
            spawn_box(actor_subsys, cube_mesh, neon_gold, f"{label}_Arch", (loc[0], loc[1], loc[2] + 180.0), (0.2, 2.8, 0.35))
            spawn_station(
                actor_subsys,
                station_cls,
                label,
                loc,
                (0.0, 0.0, 0.0),
                "ENTRANCE_DOOR",
                "Gran Casino Madrid (+18)",
                target_map="L_Casino_Madrid_Luxury",
            )
            level_subsys.save_current_level()
            unreal.log(f"[VidaLoca Casino] Added entrance portal {label} to {map_path}")


def main():
    build_casino_map()
    wire_city_casino_portals()


if __name__ == "__main__":
    main()
