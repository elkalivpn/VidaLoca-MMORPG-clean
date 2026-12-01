# VidaLoca Phase 2 — Full MMO Loop & Urban AI Spec (`UE 5.5`)

## 1. Smartphone OS Architecture (`UVidaLocaMmoSubsystem` + `UVidaLocaPhoneWidget`)
All 9 authoritative MMO backend verticals connect through `UVidaLocaApiSubsystem::SendAuthenticatedJsonRequest(...)` so every request automatically carries `Authorization: Bearer <AccessToken>`, retries once cleanly after `/api/auth/refresh` on HTTP `401`, and refreshes player EUR/VC/VIP/Wanted balances after mutations.

Toggle in-game Smartphone OS with **`[P]`** (`AVidaLocaPlayerController::OnTogglePhoneTriggered`).

| App (`EVidaLocaPhoneApp`) | `UVidaLocaMmoSubsystem` Methods | Live NestJS Endpoints |
| :--- | :--- | :--- |
| `Shop` | `FetchShopCatalog`, `BuyShopItem`, `EquipInventoryItem`, `UseInventoryItem` | `GET /inventory/shop`, `POST /inventory/buy`, `/inventory/equip/:id`, `/inventory/use/:id` |
| `VipShop` | `FetchVipShop`, `BuyVipOffer` | `GET /marketplace/vip-shop`, `POST /marketplace/vip-shop/buy` |
| `MarketP2P` | `FetchMarketListings`, `BuyMarketListing`, `CancelMarketListing` | `GET /marketplace/listings`, `POST /marketplace/listings/:id/buy`, `/cancel` |
| `Missions` | `FetchMissionTemplates`, `FetchMyMissions`, `StartMission`, `AdvanceMission`, `ClaimMissionReward`, `CreateCoopSquad`, `JoinCoopSquad` | `GET /missions/templates`, `/missions/my`, `POST /missions/start`, `/:id/advance`, `/claim`, `/coop/*` |
| `Heists` | `FetchHeists`, `CreateHeistLobby`, `JoinHeistLobby`, `ExecuteHeistLobby` | `GET /heists`, `POST /heists/create`, `/:id/join`, `/:id/execute` |
| `Vehicles` | `FetchVehicleCatalog`, `BuyVehicle`, `SetPrimaryVehicle`, `RepairVehicle` | `GET /vehicles/catalog`, `POST /vehicles/buy`, `/:id/primary`, `/repair` |
| `Properties` | `FetchPropertyCatalog`, `BuyProperty`, `CollectPropertyRent` | `GET /properties/catalog`, `POST /properties/buy`, `/:id/rent` |
| `Casino` | `FetchCasinoStatus`, `PlayRoulette`, `PlayDice`, `StartBlackjack`, `BlackjackAction` | `GET /casino/status`, `POST /casino/roulette`, `/dice`, `/blackjack/*` |
| `Clans` | `FetchMyClan`, `CreateClan`, `JoinClan`, `DonateToClan`, `FetchClanTerritories`, `ClaimTerritory`, `CollectTerritoryTax` | `GET /clans/my`, `/clans/territories`, `POST /clans/create`, `/join/:id`, `/donate`, `/territories/:id/*` |
| `Factions` | `FetchFactions`, `JoinFaction`, `FetchWantedList`, `InterceptSuspect`, `PayBail` | `GET /factions`, `/factions/wanted`, `POST /factions/join`, `/intercept`, `/bail` |

---

## 2. Urban Pedestrian & Police Pursuit AI (`ue5-client/Source/VidaLoca/AI/`)
Managed automatically by `AVidaLocaUrbanDirector` (auto-spawned by `AVidaLocaGameMode::BeginPlay`):

- **Civilians (`EVidaLocaNpcRole::Civilian`)**: up to 12 ambient pedestrians patrolling Gran Vía; any nearby `combat:shot` within `28 m` triggers `EVidaLocaNpcBehavior::Flee`.
- **Police Pursuit Matrix (`WantedLevel 0–5` synced from Railway DB)**:
  - `0★`: 0 police units, 0 cruisers.
  - `1★–2★`: `WantedLevel * 2` `PoliceOfficer` units patrolling & pursuing within `45 m`.
  - `3★`: 6 police units + 1 `BP_PoliceCruiser` with active siren.
  - `4★–5★`: 8–10 mixed `PoliceOfficer` + `SwatUnit` (`PursuitSprintSpeed = 530 cm/s`) + 2–3 cruisers around player perimeter (`25–48 m`).
- **Combat Sync**: Hostile NPC roles carry the `StreetTarget` tag so player shots in `AVidaLocaCharacter::FireEquippedWeapon()` trigger authoritative `POST /api/world/combat` rewards/heat updates automatically.
