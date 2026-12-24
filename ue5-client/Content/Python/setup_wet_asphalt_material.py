"""UE 5.5 Editor Script: Create M_WetAsphalt_Madrid PBR Master Material & MI_WetAsphalt_GranVia.

Run inside Unreal Editor (Tools -> Execute Python Script):
    py setup_wet_asphalt_material.py
"""

import unreal

MATERIALS_DIR = "/Game/Art/Materials"
MASTER_MAT_NAME = "M_WetAsphalt_Madrid"
INSTANCE_NAME = "MI_WetAsphalt_GranVia"


def ensure_directory(path: str) -> None:
    if not unreal.EditorAssetLibrary.does_directory_exist(path):
        unreal.EditorAssetLibrary.make_directory(path)


def create_wet_asphalt_master_material() -> unreal.Material:
    asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
    master_path = f"{MATERIALS_DIR}/{MASTER_MAT_NAME}"

    if unreal.EditorAssetLibrary.does_asset_exist(master_path):
        mat = unreal.load_asset(master_path)
    else:
        factory = unreal.MaterialFactoryNew()
        mat = asset_tools.create_asset(MASTER_MAT_NAME, MATERIALS_DIR, unreal.Material, factory)

    if not mat:
        raise RuntimeError(f"Failed to create or load {master_path}")

    mat.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_CLEAR_COAT)
    mel = unreal.MaterialEditingLibrary
    mel.delete_all_material_expressions(mat)

    base_color = mel.create_material_expression(mat, unreal.MaterialExpressionVectorParameter, -460, -240)
    base_color.set_editor_property("parameter_name", "AsphaltAlbedo")
    base_color.set_editor_property("default_value", unreal.LinearColor(0.022, 0.024, 0.029, 1.0))

    puddle_mask = mel.create_material_expression(mat, unreal.MaterialExpressionVertexColor, -680, 40)

    dry_rough = mel.create_material_expression(mat, unreal.MaterialExpressionScalarParameter, -560, 180)
    dry_rough.set_editor_property("parameter_name", "DryAsphaltRoughness")
    dry_rough.set_editor_property("default_value", 0.62)

    wet_rough = mel.create_material_expression(mat, unreal.MaterialExpressionScalarParameter, -560, 290)
    wet_rough.set_editor_property("parameter_name", "WetPuddleRoughness")
    wet_rough.set_editor_property("default_value", 0.08)

    rough_lerp = mel.create_material_expression(mat, unreal.MaterialExpressionLinearInterpolate, -260, 160)
    mel.connect_material_expressions(dry_rough, "", rough_lerp, "A")
    mel.connect_material_expressions(wet_rough, "", rough_lerp, "B")
    mel.connect_material_expressions(puddle_mask, "R", rough_lerp, "Alpha")

    specular = mel.create_material_expression(mat, unreal.MaterialExpressionScalarParameter, -320, 320)
    specular.set_editor_property("parameter_name", "SpecularReflectivity")
    specular.set_editor_property("default_value", 0.85)

    clear_coat = mel.create_material_expression(mat, unreal.MaterialExpressionScalarParameter, -320, 430)
    clear_coat.set_editor_property("parameter_name", "RainClearCoat")
    clear_coat.set_editor_property("default_value", 0.65)

    clear_coat_rough = mel.create_material_expression(mat, unreal.MaterialExpressionScalarParameter, -320, 530)
    clear_coat_rough.set_editor_property("parameter_name", "RainClearCoatRoughness")
    clear_coat_rough.set_editor_property("default_value", 0.04)

    # Rain-ripple procedural normal expression (drives MP_NORMAL for nocturnal wet reflections)
    tex_coord = mel.create_material_expression(mat, unreal.MaterialExpressionTextureCoordinate, -980, -80)
    ripple_scale = mel.create_material_expression(mat, unreal.MaterialExpressionScalarParameter, -980, -180)
    ripple_scale.set_editor_property("parameter_name", "RainRippleScale")
    ripple_scale.set_editor_property("default_value", 14.0)

    scaled_uv = mel.create_material_expression(mat, unreal.MaterialExpressionMultiply, -780, -120)
    mel.connect_material_expressions(tex_coord, "", scaled_uv, "A")
    mel.connect_material_expressions(ripple_scale, "", scaled_uv, "B")

    time_expr = mel.create_material_expression(mat, unreal.MaterialExpressionTime, -980, 40)
    ripple_speed = mel.create_material_expression(mat, unreal.MaterialExpressionScalarParameter, -980, 140)
    ripple_speed.set_editor_property("parameter_name", "RainRippleSpeed")
    ripple_speed.set_editor_property("default_value", 2.5)

    time_mul = mel.create_material_expression(mat, unreal.MaterialExpressionMultiply, -780, 70)
    mel.connect_material_expressions(time_expr, "", time_mul, "A")
    mel.connect_material_expressions(ripple_speed, "", time_mul, "B")

    ripple_phase = mel.create_material_expression(mat, unreal.MaterialExpressionAdd, -620, -40)
    mel.connect_material_expressions(scaled_uv, "", ripple_phase, "A")
    mel.connect_material_expressions(time_mul, "", ripple_phase, "B")

    ripple_sine = mel.create_material_expression(mat, unreal.MaterialExpressionSine, -470, -40)
    mel.connect_material_expressions(ripple_phase, "", ripple_sine, "")

    ripple_strength = mel.create_material_expression(mat, unreal.MaterialExpressionScalarParameter, -470, 50)
    ripple_strength.set_editor_property("parameter_name", "RainRippleStrength")
    ripple_strength.set_editor_property("default_value", 0.18)

    ripple_xy = mel.create_material_expression(mat, unreal.MaterialExpressionMultiply, -320, -20)
    mel.connect_material_expressions(ripple_sine, "", ripple_xy, "A")
    mel.connect_material_expressions(ripple_strength, "", ripple_xy, "B")

    normal_z = mel.create_material_expression(mat, unreal.MaterialExpressionConstant, -320, 70)
    normal_z.set_editor_property("r", 1.0)

    ripple_normal = mel.create_material_expression(mat, unreal.MaterialExpressionAppendVector, -160, 0)
    mel.connect_material_expressions(ripple_xy, "", ripple_normal, "A")
    mel.connect_material_expressions(normal_z, "", ripple_normal, "B")

    def connect_optional_prop(expr, out_name: str, enum_candidates: tuple, label: str) -> None:
        for cand in enum_candidates:
            prop = getattr(unreal.MaterialProperty, cand, None)
            if prop is not None:
                mel.connect_material_property(expr, out_name, prop)
                unreal.log(f"[VidaLoca] Connected {label} -> MaterialProperty.{cand}")
                return
        avail = [n for n in dir(unreal.MaterialProperty) if "CUSTOM" in n or "CLEAR" in n or "COAT" in n]
        unreal.log_warning(
            f"[VidaLoca] Skipping optional {label}; none of {enum_candidates} found. Candidates: {avail}"
        )

    mel.connect_material_property(base_color, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(rough_lerp, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(specular, "", unreal.MaterialProperty.MP_SPECULAR)
    mel.connect_material_property(ripple_normal, "", unreal.MaterialProperty.MP_NORMAL)
    connect_optional_prop(
        clear_coat,
        "",
        ("MP_CUSTOM_DATA0", "MP_CUSTOM_DATA_0", "MP_CLEAR_COAT"),
        "RainClearCoat",
    )
    connect_optional_prop(
        clear_coat_rough,
        "",
        ("MP_CUSTOM_DATA1", "MP_CUSTOM_DATA_1", "MP_CLEAR_COAT_ROUGHNESS"),
        "RainClearCoatRoughness",
    )

    mel.layout_material_expressions(mat)
    try:
        mel.recompile_material(mat)
    except RuntimeError as exc:
        if "no renderer" in str(exc).lower():
            unreal.log_warning(
                "[VidaLoca] Skipping offline shader compile (no renderer); material graph saved and will compile on first GPU open."
            )
        else:
            raise
    unreal.EditorAssetLibrary.save_loaded_asset(mat)
    unreal.log(f"[VidaLoca] Master wet asphalt material ready: {master_path}")
    return mat


def create_gran_via_instance(master_mat: unreal.Material) -> unreal.MaterialInstanceConstant:
    asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
    inst_path = f"{MATERIALS_DIR}/{INSTANCE_NAME}"

    if unreal.EditorAssetLibrary.does_asset_exist(inst_path):
        inst = unreal.load_asset(inst_path)
    else:
        factory = unreal.MaterialInstanceConstantFactoryNew()
        inst = asset_tools.create_asset(
            INSTANCE_NAME,
            MATERIALS_DIR,
            unreal.MaterialInstanceConstant,
            factory,
        )

    mel = unreal.MaterialEditingLibrary
    mel.set_material_instance_parent(inst, master_mat)
    mel.set_material_instance_scalar_parameter_value(inst, "WetPuddleRoughness", 0.06)
    mel.set_material_instance_scalar_parameter_value(inst, "DryAsphaltRoughness", 0.58)
    mel.set_material_instance_scalar_parameter_value(inst, "RainClearCoat", 0.72)
    mel.set_material_instance_scalar_parameter_value(inst, "RainRippleScale", 16.0)
    mel.set_material_instance_scalar_parameter_value(inst, "RainRippleSpeed", 2.8)
    mel.set_material_instance_scalar_parameter_value(inst, "RainRippleStrength", 0.22)
    unreal.EditorAssetLibrary.save_loaded_asset(inst)
    unreal.log(f"[VidaLoca] Gran Via wet asphalt instance ready: {inst_path}")
    return inst


def main() -> None:
    ensure_directory(MATERIALS_DIR)
    master = create_wet_asphalt_master_material()
    create_gran_via_instance(master)


if __name__ == "__main__":
    main()
