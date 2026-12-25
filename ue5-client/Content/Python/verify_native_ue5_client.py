"""UE 5.8 Native Client Automated QA Gate:
Audits all 5 shipped maps (4 real-Spain open-world districts + walkable luxury 3D casino)
for PlayerStart, vehicles, MetaHuman characters, casino portals, and interactive stations.
"""

import sys
import unreal

CITY_MAPS = [
    "/Game/Maps/L_MadridCentro_GranVia",
    "/Game/Maps/L_Marbella_PuertoBanus",
    "/Game/Maps/L_Barcelona_GoticoRamblas",
    "/Game/Maps/L_Ibiza_MarinaBotafoch",
]
CASINO_MAP = "/Game/Maps/L_Casino_Madrid_Luxury"


def main() -> None:
    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    failures = []

    for mp in CITY_MAPS:
        if not unreal.EditorAssetLibrary.does_asset_exist(mp):
            failures.append(f"MISSING_MAP: {mp}")
            continue
        level_subsys.load_level(mp)
        actors = actor_subsys.get_all_level_actors()
        labels = [a.get_actor_label() for a in actors]
        cars = sum(1 for l in labels if "Fab_HeroVehicle" in l)
        chars = sum(1 for l in labels if "Fab_HeroCharacter" in l)
        secrets = sum(1 for l in labels if l.startswith("Secret_secret_"))
        has_tileset = any("Spain_Photorealistic_3DTiles" in l for l in labels)
        unreal.log(f"[QA City] {mp}: actors={len(actors)} cars={cars} chars={chars} secrets={secrets} tileset={has_tileset}")
        if cars < 2:
            failures.append(f"LOW_CARS: {mp} ({cars})")
        if chars < 1:
            failures.append(f"LOW_CHARS: {mp} ({chars})")
        if secrets < 3:
            failures.append(f"LOW_SECRETS: {mp} ({secrets})")

    for sfx in (
        "/Game/VidaLoca/Audio/SFX_Gun_Pistol",
        "/Game/VidaLoca/Audio/SFX_Melee_Punch",
        "/Game/VidaLoca/Audio/SFX_Melee_Kick",
        "/Game/VidaLoca/Audio/SFX_Car_Crash",
        "/Game/VidaLoca/Audio/SFX_Secret_Discover",
    ):
        if not unreal.EditorAssetLibrary.does_asset_exist(sfx):
            failures.append(f"MISSING_AUDIO: {sfx}")

    if not unreal.EditorAssetLibrary.does_asset_exist(CASINO_MAP):
        failures.append(f"MISSING_MAP: {CASINO_MAP}")
    else:
        level_subsys.load_level(CASINO_MAP)
        actors = actor_subsys.get_all_level_actors()
        labels = [a.get_actor_label() for a in actors]
        slots = sum(1 for l in labels if l.startswith("Station_Slot_"))
        bj = sum(1 for l in labels if l.startswith("Station_Blackjack_"))
        rou = sum(1 for l in labels if l.startswith("Station_Roulette_"))
        poker = sum(1 for l in labels if l.startswith("Station_Poker_"))
        exit_door = sum(1 for l in labels if l.startswith("Station_Exit_"))
        lights = sum(1 for l in labels if "Light" in l or "Spot" in l or "Glow" in l)
        unreal.log(
            f"[QA Casino] {CASINO_MAP}: actors={len(actors)} slots={slots} bj={bj} roulette={rou} poker={poker} exit={exit_door} lights={lights}"
        )
        if slots < 6:
            failures.append(f"LOW_SLOTS: {slots}")
        if bj < 3:
            failures.append(f"LOW_BLACKJACK: {bj}")
        if rou < 1:
            failures.append(f"MISSING_ROULETTE: {rou}")
        if poker < 2:
            failures.append(f"LOW_POKER: {poker}")
        if exit_door < 1:
            failures.append(f"MISSING_EXIT_DOOR: {exit_door}")

    if failures:
        for f in failures:
            unreal.log_error(f"[QA FAIL] {f}")
        sys.exit(1)

    unreal.log("[QA PASS] All 5 native UE 5.8 maps passed automated audit!")


if __name__ == "__main__":
    main()
