"""UE 5.8 Offline Editor Script: Spawn 12 hidden secrets (Legendary Weapons, Hidden Supercars,
Secret Missions & Unique Relics) across all 4 real-Spain open-world districts.
"""

import unreal

SECRET_DEFS = {
    "/Game/Maps/L_MadridCentro_GranVia": [
        ("secret_mad_el_cid", "El Cid .500 Legendaria", "+Arma Legendaria El Cid .500 | +2.500 EUR | +25 VC", "LEGENDARY_WEAPON", (-2450.0, 1850.0, 95.0)),
        ("secret_mad_supercar", "Prototipo GT-X Oculto", "+Superdeportivo Exclusivo en Garaje | +5.000 EUR", "HIDDEN_SUPERCAR", (2100.0, -1620.0, 95.0)),
        ("secret_mad_mission", "Dossier Fantasma de Cibeles", "+Mision Secreta Desbloqueada | +40 VC", "SECRET_MISSION", (-3100.0, -1450.0, 95.0)),
    ],
    "/Game/Maps/L_Marbella_PuertoBanus": [
        ("secret_mar_relic", "Cronografo de Oro Banus", "+Reliquia Unica +3.500 EUR | +30 VC", "UNIQUE_RELIC", (-2200.0, -1950.0, 95.0)),
        ("secret_mar_supercar", "Spyder Costa del Sol", "+Superdeportivo Oculto Exclusivo", "HIDDEN_SUPERCAR", (2450.0, 1650.0, 95.0)),
        ("secret_mar_mission", "Contrato Yate Privado", "+Mision Secreta +5.000 EUR | +35 VC", "SECRET_MISSION", (1750.0, -2300.0, 95.0)),
    ],
    "/Game/Maps/L_Barcelona_GoticoRamblas": [
        ("secret_bcn_relic", "Llave de la Boveda Gotica", "+Reliquia Unica +4.000 EUR | +30 VC", "UNIQUE_RELIC", (-2350.0, -1720.0, 95.0)),
        ("secret_bcn_weapon", "Magnum Gaudiana Legendaria", "+Arma Legendaria Desbloqueada | +2.500 EUR", "LEGENDARY_WEAPON", (2150.0, 1980.0, 95.0)),
        ("secret_bcn_mission", "Fuga de Las Ramblas", "+Mision Secreta +4.500 EUR | +35 VC", "SECRET_MISSION", (-2800.0, 1450.0, 95.0)),
    ],
    "/Game/Maps/L_Ibiza_MarinaBotafoch": [
        ("secret_ibz_supercar", "Hyperion Balear Edition", "+Superdeportivo Unico en Isla | +6.000 EUR", "HIDDEN_SUPERCAR", (2550.0, -1400.0, 95.0)),
        ("secret_ibz_relic", "Disco Platino Dalt Vila", "+Reliquia Unica +3.000 EUR | +40 VC", "UNIQUE_RELIC", (-2150.0, 2100.0, 95.0)),
        ("secret_ibz_mission", "Entrega Nocturna Formentera", "+Mision Secreta +5.500 EUR | +50 VC", "SECRET_MISSION", (1950.0, 2350.0, 95.0)),
    ],
}


def try_set(obj, names, value):
    for n in names:
        try:
            obj.set_editor_property(n, value)
            return True
        except Exception:
            continue
    return False


def main():
    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    secret_cls = unreal.load_class(None, "/Script/VidaLoca.VidaLocaSecretDiscovery")
    cube_mesh = unreal.EditorAssetLibrary.load_asset("/Engine/BasicShapes/Cube.Cube")
    gold_mat = unreal.EditorAssetLibrary.load_asset("/Game/VidaLoca/Materials/Casino/M_Casino_NeonGold")
    enum_cls = getattr(unreal, "VidaLocaSecretType", None)

    if not secret_cls:
        unreal.log_error("[VidaLoca Secrets] AVidaLocaSecretDiscovery class missing — compile C++ first!")
        return

    for map_path, entries in SECRET_DEFS.items():
        if not unreal.EditorAssetLibrary.does_asset_exist(map_path):
            continue
        level_subsys.load_level(map_path)
        existing_labels = {a.get_actor_label() for a in actor_subsys.get_all_level_actors()}
        added = 0

        for sid, title, reward, stype_name, loc in entries:
            label = f"Secret_{sid}"
            if label in existing_labels:
                continue
            actor = actor_subsys.spawn_actor_from_class(
                secret_cls, unreal.Vector(*loc), unreal.Rotator(0.0, 0.0, 0.0)
            )
            if actor:
                actor.set_actor_label(label)
                try_set(actor, ("secret_id", "SecretId"), sid)
                try_set(actor, ("secret_title", "SecretTitle"), title)
                try_set(actor, ("reward_summary", "RewardSummary"), reward)
                if enum_cls and hasattr(enum_cls, stype_name):
                    try_set(actor, ("secret_type", "SecretType"), getattr(enum_cls, stype_name))
                added += 1

            # Subtle golden cache crate prop at exact spot
            prop_label = f"SecretCrate_{sid}"
            if prop_label not in existing_labels and cube_mesh:
                crate = actor_subsys.spawn_actor_from_class(
                    unreal.StaticMeshActor, unreal.Vector(loc[0], loc[1], loc[2] - 55.0), unreal.Rotator(0.0, 22.0, 0.0)
                )
                if crate:
                    crate.set_actor_label(prop_label)
                    comp = crate.static_mesh_component
                    if comp:
                        comp.set_static_mesh(cube_mesh)
                        if gold_mat:
                            comp.set_material(0, gold_mat)
                    crate.set_actor_scale3d(unreal.Vector(0.85, 0.55, 0.45))

        level_subsys.save_current_level()
        unreal.log(f"[VidaLoca Secrets] {map_path}: added {added} hidden secrets")


if __name__ == "__main__":
    main()
