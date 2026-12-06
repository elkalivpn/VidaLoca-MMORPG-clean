# VidaLoca UE5.5 — Backend REST & `/ws-native` Protocol Contract

## 1. Base Endpoints (Production Railway)
- **REST Base**: `https://vidaloca-mmorpg-clean-production.up.railway.app/api`
- **Native WebSocket (UE5.5)**: `wss://vidaloca-mmorpg-clean-production.up.railway.app/ws-native`
- **Client Bootstrap Manifest**: `GET /api/client/manifest` (public, no JWT)

### Standard REST Response Envelope
Success:
```json
{
  "success": true,
  "data": {},
  "timestamp": "2026-12-01T04:00:00.000Z"
}
```
Error:
```json
{
  "success": false,
  "statusCode": 400,
  "message": "Error detail",
  "error": "Bad Request"
}
```

---

## 2. Core REST Endpoints Used by UE5 Client

| Flow | Method & Path | Request Body | Notes |
| :--- | :--- | :--- | :--- |
| Manifest | `GET /api/client/manifest` | — | Returns `apiBaseUrl`, `wsNativeUrl`, `tickRateHz`, `maxSpeedUnitsPerSec` |
| Login | `POST /api/auth/login` | `{ "email": "...", "password": "..." }` | Returns `accessToken`, `refreshToken`, `user` |
| Guest 1-Click | `POST /api/auth/guest` | `{ "displayName": "..." }` | Starts guest account (`250 €`, `5 VC`) |
| Register (+18) | `POST /api/auth/register` | `{ "email", "username", "password", "displayName", "acceptedTerms": true, "isAdultConfirmed": true }` | Required +18 consent flags |
| Refresh JWT | `POST /api/auth/refresh` | `{ "refreshToken": "..." }` | Rotates refresh token (SHA-256) |
| Profile & Loadout | `GET /api/players/me` | — | Returns flat `Player` object in `data` (`id`, `displayName`, `euros`, `vidaCoins`, `locationId`, etc.) with nested `user`, `inventory`, `weapons`, `vehicles`, `properties`, `clanMember`, `skills`, `battlePass` |
| District State | `GET /api/world/street` | — | Current zone vibe, actions, active missions |
| Street Action | `POST /api/world/action` | `{ "actionId": "..." }` | Cooldown `2000ms` |
| Street Combat | `POST /api/world/combat` | `{ "targetType": "THUG" \| "ENFORCER" \| "RIVAL_CAR", "weaponUsed": "..." }` | Server reads equipped `PlayerWeapon`; cooldown `1200ms` |
| Intercity Travel | `POST /api/world/travel` | `{ "destinationId": "..." }` | Uses primary `PlayerVehicle` speed & condition |
| Shops & Gear | `GET /api/inventory/shop`, `POST /api/inventory/buy`, `POST /api/inventory/equip/:id`, `POST /api/inventory/weapons/equip/:id` | `{ "templateId", "quantity", "currency" }` (empty `{}` for `:id` equips) | Automatically syncs `PlayerWeapon` |
| VIP Shop | `GET /api/marketplace/vip-shop`, `POST /api/marketplace/vip-shop/buy` | `{ "offerId": "..." }` | Automatically syncs `PlayerWeapon` |
| P2P Marketplace | `GET /api/marketplace/listings`, `POST /api/marketplace/listings/:id/buy`, `POST /api/marketplace/listings/:id/cancel` | `{}` (empty body; `id` in URL path) | Atomic listing purchase / cancel |
| Vehicles | `GET /api/vehicles/catalog`, `POST /api/vehicles/buy`, `POST /api/vehicles/repair`, `POST /api/vehicles/:id/primary` | `buy`: `{ "templateId", "currency"?, "color"? }`, `repair`: `{ "vehicleId" }`, `primary`: `{}` | Atomic EUR / VC debit |
| Properties | `GET /api/properties/catalog`, `POST /api/properties/buy`, `POST /api/properties/:id/rent` | `buy`: `{ "templateId" }` (no `currency` field), `rent`: `{}` | Price currency defined by `PropertyTemplate` |
| Heists | `GET /api/heists`, `POST /api/heists/create`, `POST /api/heists/:lobbyId/join`, `POST /api/heists/:lobbyId/execute` | `create`: `{ "heistId", "role"? }`, `join`: `{ "role": "DRIVER" \| "HACKER" \| "ENFORCER" }`, `execute`: `{}` | Co-op lobby roles |
| Casino (+18) | `GET /api/casino/status`, `POST /api/casino/roulette`, `POST /api/casino/dice`, `POST /api/casino/blackjack/start`, `POST /api/casino/blackjack/action` | `roulette`: `{ "bet", "betType": "RED"\|"BLACK"\|"GREEN"\|"EVEN"\|"ODD"\|"NUMBER", "number"?: 0..36, "currency"? }`, `dice`: `{ "bet", "choice": "HIGH"\|"LOW"\|"SEVEN", "currency"? }`, `blackjack/start`: `{ "bet", "currency"? }`, `blackjack/action`: `{ "handId", "action": "HIT"\|"STAND"\|"DOUBLE" }` | Virtual currency (`EUR` \| `VIDACOIN`) |

---

## 3. Native WebSocket Wire Protocol (`/ws-native`)

### Connection & Authentication
- Connect via RFC-6455 WebSocket (`FWebSocketsModule` in UE5) to:
  - `wss://<host>/ws-native?token=<JWT_ACCESS_TOKEN>` (or header `Authorization: Bearer <JWT_ACCESS_TOKEN>`).
- Keep frames under `64 KiB` (`65536` bytes).

### Client → Server JSON Frame Format
```json
{
  "event": "player:move",
  "reqId": "optional-correlation-id",
  "data": {}
}
```

#### Supported Client Events
| Event | Payload (`data`) | Server Validation / Rate Limit |
| :--- | :--- | :--- |
| `ping` | `{}` | Responds `{ "event": "pong", "data": { "timestamp": 1733025600000 } }` |
| `player:move` | `{ "x": 12.4, "y": 0, "z": -8.1, "rotY": 1.57, "anim": "idle" \| "walk" \| "run" \| "drive", "vehicleId": "opt", "vehicleClass": "opt", "isDrifting": false }` | Rate limit `40ms` (`<= 25 Hz`, recommended `15 Hz`); max speed `60` units/sec; world bounds enforced |
| `zone:join` | `{ "locationId": "malasana" }` | Same-city district switch only; cross-city requires `POST /api/world/travel` first |
| `combat:fire` | `{ "x": 0, "y": 1.4, "z": 0, "dirX": 0.9, "dirZ": 0.4, "weaponType": "PISTOL" }` | Rate limit `180ms` |
| `combat:pvp-hit` | `{ "targetPlayerId": "...", "attackType": "SHOT" \| "MELEE", "weaponType": "PISTOL" }` | Rate limit `350ms`; range `<= 6.5` (melee) or `<= 65` (shot) |
| `chat:zone` | `{ "message": "..." }` | Max 500 chars; rate limit `500ms`; anti-prompt-injection filtered |
| `chat:global` | `{ "message": "..." }` | Max 500 chars; rate limit `500ms` |
| `presence:request` | `{}` | Returns current zone presence in `ack` |

> **Coordinate Convention**: Backend stores right-handed meter coordinates `(x, y_up, z)` (`rotY` in radians). UE5 client (`cm`, Z-up) **must convert** via `UE_X = Backend_X * 100`, `UE_Y = Backend_Z * 100`, `UE_Z = Backend_Y * 100` (and inverse on send).

### Server → Client JSON Frame Format
```json
{
  "event": "world:snapshot",
  "data": {}
}
```
Server events pushed automatically:
- `connected`: `{ playerId, displayName, locationId }`
- `presence:zone`: `{ locationId, players: [{ playerId, displayName, locationId }] }`
- `world:snapshot` (10 Hz when zone dirty): `{ locationId, timestamp, players: [{ playerId, displayName, x, y, z, rotY, anim, hp, vehicleId, vehicleClass, isDrifting }] }`
- `player:joined` / `player:left`: `{ playerId, displayName, locationId }`
- `combat:shot`: `{ playerId, displayName, x, y, z, dirX, dirZ, weaponType, timestamp }`
- `combat:damaged`: `{ attackerId, attackerName, targetPlayerId, targetName, attackType, damage, remainingHp, knockout, lootEuros, narrative, x, z, timestamp }`
- `chat:message`: `{ id, playerId, displayName, message, locationId?, channel?, timestamp }`
- `world:event`: `{ type, title, message, zone, severity, timestamp }`
- `pursuit:alert` / `pursuit:resolved`
- `ack`: `{ reqId, event, data }` (when client included `reqId`)
- `error`: `{ event?, message }`
