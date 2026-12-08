# Guía de Arranque — Cliente Nativo Unreal Engine 5.5 (`ue5-client/`)

## 1. Diagnóstico del Mac actual
Verificado directamente en este equipo:
- **Chip y memoria:** Apple M2 · **8 GB RAM**
- **Espacio libre en disco:** **3,7 GiB disponibles**
- **Software instalado:** Sin Epic Games Launcher, sin Unreal Engine 5.5 y sin Xcode completo (`/Applications` solo contiene CommandLineTools).

**Conclusión práctica:** No es viable instalar Unreal Engine 5.5 (~50–65 GB con símbolos), Xcode (~12–15 GB) ni packs de Quixel Megascans/MetaHuman (~20–40 GB) en el disco interno de 3,7 GiB libres, ni compilar shaders Lumen/Nanite cómodamente con 8 GB de RAM unificada.

---

## 2. Opciones recomendadas para compilar, jugar en directo y grabar clips

### Opción A (Recomendada): Workstation GPU en la Nube (AWS EC2 `g5.2xlarge`)
Ideal para conectarte desde tu **Windows App** (ya instalada en `/Applications/Windows App.app`) o Nice DCV, compilar `VidaLoca.uproject`, importar Fab/Megascans/MetaHuman, jugar en tiempo real a 60 FPS Ultra y grabar clips con OBS sin gastar espacio de tu Mac.

- **Instancia recomendada:** `g5.2xlarge` (NVIDIA A10G **24 GB VRAM**, 8 vCPU, **32 GB RAM**)
- **Almacenamiento:** EBS `gp3` **250 GB NVMe**
- **Sistema:** Windows Server 2022 + driver NVIDIA GRID / Gaming + Visual Studio 2022 Community (Desktop C++ & Unreal workload) + Unreal Engine 5.5 + OBS Studio
- **Coste estimado:** ~1,21 $/hora bajo demanda (se enciende solo cuando vayas a trabajar o grabar, y se detiene al terminar).

### Opción B: PC Windows local o Mac con SSD externo
- **Windows:** GPU NVIDIA RTX 3060 / 4060 o superior (8–12+ GB VRAM), **16–32 GB RAM**, **150 GB libres en NVMe**, Visual Studio 2022 (C++ Game Dev) y Unreal Engine 5.5 desde Epic Games Launcher.
- **Mac (si decides ampliar almacenamiento):** Mínimo Mac con **16+ GB RAM** y **SSD externo Thunderbolt/USB-C de 250+ GB** para alojar Epic/UE5.5 + DerivedDataCache + Xcode.

---

## 3. Secuencia exacta dentro de Unreal Engine 5.5 (5 pasos)

1. **Clona o abre el repositorio** en la máquina con UE 5.5 y abre [`ue5-client/VidaLoca.uproject`](../../ue5-client/VidaLoca.uproject). Al abrirlo por primera vez, acepta compilar el módulo C++ `VidaLoca` (incluye red REST + WebSocket `/ws-native`, personaje, vehículo Chaos, IA urbana y HUD).
2. **Prepara tus packs 3D reales** (Fab / Quixel Megascans / MetaHuman):
   - Exporta o copia tus `.fbx` / `.glb` / texturas en:
     - `ue5-client/ImportStaging/Madrid/`
     - `ue5-client/ImportStaging/Characters/`
     - `ue5-client/ImportStaging/Vehicles/`
     - (opcional) `Marbella/`, `Barcelona/`, `Ibiza/`
   - Alternativamente, importa directamente desde **Fab / Quixel Bridge** dentro del editor hacia `/Game/Art/Madrid/`, `/Game/Art/Characters/` y `/Game/Art/Vehicles/`.
3. **Ejecuta el bootstrap de 1 solo comando** en el **Output Log** (pestaña `Python`) de Unreal Editor 5.5:
   ```text
   py Content/Python/bootstrap_madrid_playable.py
   ```
   Este script crea el material de asfalto mojado `MI_WetAsphalt_GranVia`, importa `ImportStaging/` con Nanite activado, construye `L_MadridCentro_GranVia` (Lumen + lluvia nocturna + 4 POIs conectados al backend) y los 3 distritos adicionales, y ejecuta `validate_phase1_qa_gate.py`.
4. **Conecta en vivo contra tu servidor de Railway:**
   - Pulsa **Play (`Alt + P`)** en el editor (o **Standalone Game** a `1920x1080`).
   - Pulsa **`[F1]`** para iniciar sesión instantánea `+18` como invitado (`POST /api/auth/guest`) y conectar en tiempo real al WebSocket nativo (`wss://vidaloca-mmorpg-clean-production.up.railway.app/ws-native`), o inicia sesión con tu cuenta registrada.
   - Usa **`WASD`** para moverte, **`[E]`** para subir/bajar de vehículos Chaos, **`[G]`** sirenas policiales, **`RMB + LMB`** para apuntar/disparar y **`[F]`** para interactuar en los 4 POIs conectados a producción.
5. **Graba gameplay real a 60 FPS:** Abre **OBS Studio** (Game Capture a 1080p/60fps o 4K) o **Movie Render Queue** dentro de UE 5.5 para sacar clips reales para TikTok/Reels/YouTube y la portada web.
