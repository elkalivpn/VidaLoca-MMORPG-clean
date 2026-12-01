# Vertical Slice Spec — Madrid Centro (`Gran Vía` Nocturnal Rain · UE 5.5)

## 1. Visual Target & Benchmarks
Reference mood: `client/public/images/madrid-hero.jpg` and `client/public/images/vidaloca-loading.png`.
- **Target Resolution & Framerate**: `1920x1080` at **60 FPS** (Mid-range desktop GPU e.g. RTX 3060 / Apple M2 Pro+ with TSR/DLSS), `3840x2160` High/Ultra preset.
- **VRAM Budget**:
  - Medium Preset: `<= 4.0 GB`
  - High/Ultra Preset: `<= 8.0 GB`
- **Rendering Stack (`Config/DefaultEngine.ini`)**:
  - DirectX 12 (`Win64`) / Metal (`Mac`)
  - **Lumen** Hardware/Software Global Illumination & Reflections
  - **Nanite** Virtualized Micropolygon Geometry on all static architecture/props
  - **Virtual Shadow Maps (VSM)**
  - **TSR** Temporal Super Resolution + **ACES Filmic** Tone Mapping

---

## 2. World Layout (`L_MadridCentro_GranVia`)
Scale: **1 Unreal Unit = 1 cm**; playable slice footprint: `160 m × 160 m` (`±80 m` from origin, safely inside backend `WORLD_LIMIT` bounds after `cm <-> m` conversion).

### Mandatory Scene Zones & POIs
1. **Gran Vía Main Boulevard (4 lanes + medians)**:
   - Wet asphalt Master Material (`M_WetAsphalt_Madrid`) with vertex-painted puddle masks, roughness variation (`0.08` puddles / `0.62` damp stone), normal-mapped rain ripples, and planar/Lumen specular reflections of neon signs.
2. **Neoclassical & Beaux-Arts Madrid Facades**:
   - Modular Quixel Megascans European urban facades (granite plinths, wrought-iron balconies, illuminated interior parallax windows, Spanish shop signage: *Casino Clandestino*, *Club Privado*, *Taller Apex*).
3. **4 Playable District POIs (Matching Backend)**:
   - `movidas`: Street fixer alley with atmospheric steam vents and neon board.
   - `garaje`: Underground ramp entrance + hydraulic lift bay (`Garaje Clandestino`).
   - `piso_franco`: Luxury corner building vestibule (`Piso Franco`).
   - `comisaria`: Police perimeter checkpoint with flashing volumetric blue/red beacons.

---

## 3. Required Production Assets (Fab / Quixel Megascans / MetaHuman)

| Category | Asset / Source | Specs |
| :--- | :--- | :--- |
| **Playable Characters** | **MetaHuman Creator** (2 male, 2 female adult presets + street/luxury/tactical outfits) | UE5 standard skeletal mesh (`SKM_MetaHuman`), Hair Strands (`Groom` High / Cards Medium), 4K skin/cloth textures, `ABP_VidaLoca_Locomotion` |
| **Weapons (First 2)** | **Fab Tactical Weapons Pack** (`Glock 19 Táctica`, `Desert Eagle Baño Oro`) | Attached to `hand_r_weapon` socket, PBR 2K, Niagara muzzle flash + shell ejection + blood splatter decals |
| **Vehicles (First 2)** | **Chaos Vehicles**: 1× Sports Coupe (`M4/911` style) + 1× Spanish Police Cruiser | Separate wheel bones, Chaos Vehicle Wheel BP, metallic clear-coat material, working headlights, brake emissive, Niagara tire smoke |
| **Environment & Props** | **Quixel Megascans** European Street Pack + Rain Niagara System | Nanite static meshes, wet puddles shader, streetlights with volumetric spot lights, Spanish traffic bollards, curbs, trash bins, café terraces |

---

## 4. Visual QA Gate (Owner Sign-Off Required Before Phase 2)
Phase 1 is **NOT complete** until all of the following are verified on an actual packaged/PIE run:
1. **Zero primitive placeholder geometry** (`Box`/`Cylinder`/`Capsule` visible meshes = 0).
2. **Real-time wet asphalt reflections** of neon signs and vehicle taillights visible on Gran Vía.
3. **MetaHuman character** walks, sprints, aims over-the-shoulder, fires `Glock 19` / `Desert Eagle`, enters & drives Chaos Vehicle smoothly.
4. **Live Railway sync**: 2 clients connected via `/ws-native` see each other moving smoothly in `madrid_centro` and chat/combat events update DB balances.
5. **Performance capture**: `stat unit` / `stat fps` screenshot showing `>= 60 FPS` at 1080p.
