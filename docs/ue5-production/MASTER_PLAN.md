# VidaLoca MMORPG (+18) — Master Execution Plan (Unreal Engine 5.5)

## 1. Objective & Non-Negotiable Quality Bar
Deliver a **photorealistic +18 urban open-world native client in Unreal Engine 5.5** connected directly to the live NestJS + Prisma + Redis + Resend production backend on Railway (`https://vidaloca-mmorpg-clean-production.up.railway.app/api`).

**Strict rules for all agents:**
1. **Zero primitive placeholder art in production maps**: no box buildings, cylinder wheels, or capsule characters in release builds. Every visible element must use real Nanite/PBR meshes, MetaHuman characters, and Chaos Vehicles.
2. **Backend is single source of truth**: all balances (`Decimal(14,2)` EUR & VidaCoins), VIP status, `PlayerWeapon` combat stats, heat/wanted level, missions, heists, properties, and P2P market remain authoritative on NestJS/PostgreSQL.
3. **Every phase ends with a hard QA Gate** verified by the Orchestrator before merging to `main`.

---

## 2. Specialist Agents & File Ownership

| Agent | Domain | Owned Paths | Hard QA Gate |
| :--- | :--- | :--- | :--- |
| **Agent 1 — Backend & Native Protocol** | NestJS REST + `/ws-native` + `/api/client/manifest` | `src/realtime/`, `src/health/`, `src/world/` | `npm run lint:check && npm run typecheck && npm run build && npm test && npm run test:e2e` 100% green |
| **Agent 2 — UE5 Networking & Auth** | HTTP REST, JWT refresh, RFC-6455 `/ws-native`, interpolation | `ue5-client/Source/VidaLoca/Network/` | Automated login → profile → `/world/street` → `/ws-native` move/combat/chat integration test against live/staging API |
| **Agent 3 — Art Direction & Vertical Slice** | Madrid Centro nocturnal rain map, Lumen/Nanite, MetaHumans, Chaos cars | `ue5-client/Content/Maps/`, `ue5-client/Content/Art/`, `ue5-client/Config/DefaultEngine.ini` | `>= 60 FPS` at 1080p, VRAM <= 4 GB (Medium) / 8 GB (Ultra), 0 missing materials, **visual review approved by owner** |
| **Agent 4 — Gameplay +18 & AI** | 3rd-person locomotion, over-shoulder shooting, blood/ragdoll, Chaos drift, police/pedestrian AI | `ue5-client/Source/VidaLoca/Gameplay/` | Playtest checklist: 0 falls through map, vehicle enter/exit clean, `PlayerWeapon` damage & `/world/combat` synced |
| **Agent 5 — Adult Diegetic UI & Phone OS** | HUD, weapon wheel, GPS minimap, in-game phone (Shop, VIP, P2P, Missions, Casino, Clans) | `ue5-client/Source/VidaLoca/UI/`, `ue5-client/Content/UI/` | Every purchase/equip/mission button verified end-to-end against backend + full controller & mouse support |
| **Agent 6 — Packaging, Web Portal & Telemetry** | Win64/Mac packaged builds, patch manifest, Sentry crash telemetry, replace web `/play` 3D with HD launcher portal | `.github/workflows/`, `client/` (portal phase) | Clean install on virgin Windows PC, launch < 10s, 30-min soak test with 0 crashes |

---

## 3. Phases & Exit Criteria

### Phase 0 — Foundations (Current)
- Backend `/api/client/manifest` + `/ws-native` (RFC-6455 bridged to `RealtimeGateway` + Redis Pub/Sub).
- `ue5-client/` UE5.5 C++ project scaffold (`VidaLocaApiSubsystem`, `VidaLocaRealtimeSubsystem`, `VidaLocaCharacter`, `VidaLocaGameMode`).
- Runbooks (`MASTER_PLAN.md`, `PROTOCOL_CONTRACT.md`, `VERTICAL_SLICE_MADRID_HD.md`).

### Phase 1 — Vertical Slice HD (`madrid_centro` — Gran Vía Nocturnal Rain)
- Photorealistic 1-district slice matching the adult mood of `client/public/images/madrid-hero.jpg`:
  - Wet asphalt PBR puddles with Lumen reflections, volumetric streetlamps, Spanish neon storefronts.
  - 1 playable MetaHuman adult character + 2 real Chaos Vehicles (sports car + police cruiser) + 2 real weapons (`Glock 19 Táctica`, `Desert Eagle Baño Oro`).
  - Connected live to Railway (`login`, `/players/me`, `/ws-native` multiplayer presence, `/world/combat`).
- **Exit gate**: Playable Win64 build + 1080p 60 FPS capture approved by owner.

### Phase 2 — Full MMO Loop
- Complete in-game smartphone UI connected to all REST endpoints (`/inventory/shop`, `/marketplace/vip-shop`, `/marketplace/listings`, `/missions`, `/heists`, `/properties`, `/vehicles`, `/casino`, `/clans`, `/factions`).
- Urban traffic, adult pedestrian reactions, police pursuit AI scaled by `wantedLevel` (0–5).
- 2+ concurrent players verified end-to-end on Railway.

### Phase 3 — Expansion & Beta Launch
- Add 3 flagship districts: **Puerto Banús (Marbella)**, **Barrio Gótico / Las Ramblas (Barcelona)**, **Marina Botafoch (Ibiza) / Puerto de Valencia**.
- Update `client/` web app so `https://vidaloca.nexusaiholding.com` presents a pure cinematic +18 landing & native client download portal.
- Signed installer + auto-updater reading `GET /api/client/manifest` + Sentry crash telemetry.
