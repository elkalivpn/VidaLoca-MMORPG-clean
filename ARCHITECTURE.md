# Arquitectura Técnica y Guía de Escalabilidad — VidaLoca MMORPG

Este documento sirve como referencia principal para nuevos desarrolladores que se incorporen al proyecto. Explica la estructura modular, las invariantes de base de datos y economía, el escalado horizontal y cómo añadir nuevas funcionalidades (incluyendo pasarelas de pago como PayPal en el futuro) sin romper producción.

---

## 1. Topología del Repositorio

| Carpeta | Tecnología | Responsabilidad |
|---|---|---|
| `src/` | **NestJS 11 + TypeScript** | API REST (`/api/*`), WebSockets (`/game` Socket.IO y `/ws-native` RFC-6455 para UE5.5), lógica de negocio, economía atómica y seguridad. |
| `client/` | **Next.js 15 + Tailwind + MapLibre GL + Three.js** | Interfaz web jugable (`/play` 3D StreetPlay con barra rápida móvil, Mapa de España, Mercado P2P, Clanes, Chat), landing SEO/PWA y consola operativa (`/admin`). |
| `ue5-client/` | **Unreal Engine 5.5 (C++ / Lumen / Nanite / Chaos)** | **Cliente nativo principal** MMO online (Windows, macOS y Android AAB para Google Play) conectado por REST (`/api/*`) + WebSocket nativo (`/ws-native`). Ver `docs/ue5-production/`. |
| `prisma/` | **Prisma 7 + tsx** | Esquema de datos (`schema.prisma`), cliente generado y seed idempotente (`seed.ts`). |
| `supabase/` | **PostgreSQL DDL** | Script SQL completo (`vidaloca_full_schema.sql`) alineado 1:1 con `prisma/schema.prisma`. |
| `game-client/` | **Godot 4.3 (Legacy)** | Prototipo **legacy Offline / LAN**; el cliente nativo principal en producción es `ue5-client/` (Unreal Engine 5.5). |
| `test/` | **Jest + Supertest** | Pruebas End-to-End (`/api/health`, guards JWT, DTO validation). |

---

## 2. Arquitectura Modular del Backend (`src/`)

Cada dominio de juego vive en su propio módulo NestJS aislado con `module.ts`, `controller.ts`, `service.ts`, `dto/` y pruebas unitarias `*.spec.ts`:

- **Core & Infraestructura:**
  - `prisma/` — `PrismaService` conectado al pooler PostgreSQL de Supabase.
  - `health/` — `GET /api/health` verificado por Railway/load balancers.
  - `security/` — `AntiCheatService`, `AntiPromptInjectionService`, `SecurityAuditService`.
  - `admin/` — **Consola de Operaciones y Moderación** (`GET /api/admin/overview`, `POST /api/admin/players/:playerId/ban`, `POST /api/admin/players/:playerId/grant-vip`), protegida por `AuthGuard('jwt')` + `RolesGuard` (`ADMIN` / `MODERATOR`) y conectada a `/admin` en Next.js.
  - `common/` — Decoradores (`@CurrentUser`, `@Roles`), guards (`RolesGuard`), utilidades compartidas (`level.util.ts`, `vip.util.ts`, `battle-pass.util.ts`), filtros e interceptores de respuesta estándar (`{ success: true, data, timestamp }`).
- **Identidad y Jugador:**
  - `auth/` — Registro, login JWT + refresh tokens con rotación, **Invitado 1-Clic** (`POST /auth/guest`), conversión de invitado (`POST /auth/convert-guest`) y **referidos**.
  - `players/` — Perfil, inventario equipado, localización actual y flags (`isGuest`, `isVip`, `referralCode`).
- **Mundo y Acción en Tiempo Real:**
  - `world/` — 32 zonas de España, 17 rutas entre ciudades, acciones de calle, controles de Guardia Civil y mercado regional dinámico.
  - `realtime/` — `RealtimeGateway` (Socket.IO `/game`) con adaptador **Redis Pub/Sub** (Upstash) para sincronizar chat, movimiento y alertas de persecución entre múltiples instancias.
- **Sistemas de Progresión y Economía:**
  - `missions/` — Misiones de historia, online solo, co-op en escuadrón y **10 misiones exclusivas Club VIP** (`isVipOnly`, +25% XP y +15% €). Otorga XP al Battle Pass mediante `grantBattlePassXpTx`.
  - `heists/` — Golpes cooperativos por roles (`Conductor`, `Hacker`, `Asalto`) conectados también a `grantBattlePassXpTx`.
  - `factions/` — 9 facciones activas, lista de más buscados, intercepción y fianzas.
  - `clans/` — Clanes, donaciones a fondos (`POST /clans/donate`), conquista de territorios con escudo de 2h y recaudación de impuestos cada 4h (`POST /clans/territories/:id/collect`).
  - `battle-pass/` — Progreso conectado a misiones, golpes, racha y retos (`200 XP/nivel` hasta nivel 100), desbloqueo atómico de pista Premium por `200 VC` (`POST /api/battle-pass/unlock-premium`) o acceso automático con **Club VIP** activo (`effectivePremium`), y reclamo protegido contra carreras (`compare-and-swap`).
  - `vehicles/`, `properties/`, `inventory/`, `skills/`, `achievements/`, `transactions/` — Incluye **8 vehículos VIP**, **4 propiedades VIP** (+15% renta VIP) e inventario multi-ranura (`CHARACTER`, `CLOTHING`, `WEAPON`, `COSMETIC`, `CONSUMABLE`, `SKILL_CARD`) reflejado visualmente en el mundo 3D (`client/src/lib/appearance3d.ts` + `District3D.tsx`: corona dorada VIP, personajes/vestimenta, neón azul y matrícula dorada).
- **Retención y Economía Avanzada:**
  - `engagement/` — Racha diaria de 7 días, 3 retos diarios deterministas por día UTC, códigos de referido, **Eventos Dinámicos de Ciudad por hora UTC** (`GET /api/engagement/world-event`, `POST /api/engagement/world-event/participate` idempotente + buzón de movimientos recientes `TransactionLog`) y **Leaderboards cacheados 30s en memoria** (`GET /engagement/leaderboards`).
  - `marketplace/` — Mercado Negro P2P jugador-a-jugador (tasa del **5% estándar / 2% Club VIP**) y **Tienda Club VIP / VidaCoins** (`vip_7d`, `vip_30d`, `vip_90d`, personajes `CHARACTER`, vestimenta `CLOTHING`, armas `WEAPON`, utilidades y cosméticos).

---

## 3. Reglas Críticas de Base de Datos y Despliegue Zero-Downtime

### Cómo arranca producción en Railway
El `Dockerfile` ejecuta al iniciar cada contenedor:
```sh
npx tsx prisma/seed.ts --if-needed && exec node dist/main.js
```
No se ejecuta `prisma db push` ni `prisma migrate deploy` contra el pooler PgBouncer en tiempo de arranque para evitar bloqueos de esquema o errores de pgbouncer.

### Regla de los 3 sitios (Obligatoria para cualquier cambio de esquema)
Si añades o modificas una tabla, enum, columna o índice:
1. Actualiza `prisma/schema.prisma` y ejecuta `npx prisma generate`.
2. Actualiza `supabase/vidaloca_full_schema.sql` de forma idempotente (`IF NOT EXISTS`, `DO $$ ... $$`).
3. Actualiza `ensureSchemaUpToDate()` al principio de `prisma/seed.ts` **ANTES** del chequeo `--if-needed`, usando `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS` y `CREATE INDEX IF NOT EXISTS`. Así el propio arranque en Railway aplica el DDL automáticamente sin pérdida de datos.

### Índices y Rendimiento
- Todas las consultas de ranking (`euros`, `reputation`, `[level, xp]`, `heat`), listados P2P (`[status, createdAt]`, `[sellerId, status]`) y territorios (`controllerId`) deben tener su índice correspondiente en Prisma y PostgreSQL.
- Endpoints públicos de lectura intensiva (como `GET /engagement/leaderboards`) usan caché TTL en memoria (30s) o Redis para proteger Supabase ante picos de tráfico.

---

## 4. Invariantes de Economía Atómica y Anti-Exploits

1. **Prohibido el patrón leer-y-restar fuera de condición atómica:**
   Para debitar `euros`, `vidaCoins`, fondos de clan o bloquear un anuncio P2P contra compras simultáneas, usa siempre `updateMany` con condición en el `where` dentro de `prisma.$transaction`:
   ```ts
   const debit = await tx.player.updateMany({
     where: { id: player.id, euros: { gte: cost } },
     data: { euros: { decrement: cost } },
   });
   if (debit.count === 0) throw new BadRequestException('Saldo insuficiente');
   ```
2. **Registro inmutable de movimientos (`TransactionLog`):**
   Toda entrada o salida relevante de `EUR` o `VIDACOIN` debe crear un registro en `transaction_logs` dentro de la misma transacción.
3. **Anti-granja en Invitados y Referidos:**
   Las recompensas de referido (`+2.500 €` y `+25 VC`) solo se otorgan en registros reales (`register`) o cuando un invitado convierte su cuenta (`convertGuest`), nunca al pulsar `guestLogin`.
4. **Sinks contra inflación:**
   El Mercado Negro P2P retiene un 5% estándar (`MARKETPLACE_FEE_RATE = 0.05`) o un 2% para vendedores Club VIP (`MARKETPLACE_VIP_FEE_RATE = 0.02`); las conquistas de clan consumen `2.500 €` de las arcas del clan.

---

## 5. Escalabilidad Horizontal (Multi-Instancia)

- **API Stateless:** El estado de sesión reside en JWT + PostgreSQL (refresh tokens con hash SHA-256). Puedes escalar réplicas en Railway sin afinidad de sesión HTTP.
- **WebSockets Distribuidos:** `RealtimeGateway` usa el adaptador Redis (`@socket.io/redis-adapter`) cuando `REDIS_URL` está configurado (Upstash), propagando salas de ciudad, chat y persecuciones entre instancias.
- **Throttling:** `ThrottlerModule` protege endpoints sensibles (`/auth/login`, `/auth/register`, `/auth/guest`, `/auth/refresh`).

---

## 6. Cómo Integrar PayPal (u otra pasarela) en el Futuro

Cuando el equipo esté listo para activar cobros reales sin tocar la lógica del juego:
1. Crea un módulo aislado `src/payments/` (`PaymentsModule`, `PaymentsController`, `PaymentsService`) que importe `PrismaModule`.
2. Añade un modelo `PaymentOrder` en `prisma/schema.prisma` (con `externalOrderId @unique`, `provider`, `productId`, `amountEur`, `vidaCoinsGranted`, `status`).
3. Flujo recomendado (PayPal Orders v2):
   - `POST /api/payments/paypal/create-order` → crea orden server-side usando catálogo de paquetes fijo en backend (nunca confíes en precios enviados por el cliente) y guarda `PaymentOrder` en estado `CREATED`.
   - `POST /api/payments/paypal/capture-order` y/o Webhook verificado criptográficamente → verifica estado `COMPLETED` con PayPal API, actualiza `PaymentOrder` de `CREATED` a `COMPLETED` con `updateMany` atómico (`count === 1` evita doble acreditación), suma `vidaCoins` o activa `isVip`/`vipExpiresAt`, y escribe en `TransactionLog` (`type: 'PURCHASE'`).

---

## 7. Checklist de Calidad antes de cada Commit / PR

Ejecuta siempre la puerta completa antes de hacer `git push`:

```bash
# Backend
npx prisma generate
npm run typecheck
npm run build
npm test
npm run test:e2e

# Frontend (Next.js exige ESLint + Prettier estrictos)
cd client && npx prettier --write src/
npm run typecheck --prefix client
npm run build --prefix client
```

### Variables de entorno clave
- **Backend (Railway):** `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `REDIS_URL`, `ALLOWED_ORIGINS` (incluir el dominio de Vercel), `PORT`.
- **Frontend (Vercel):** `NEXT_PUBLIC_API_URL` (URL pública de Railway, sin barra final), `NEXT_PUBLIC_WS_URL`.
