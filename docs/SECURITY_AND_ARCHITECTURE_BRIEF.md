# VidaLoca MMORPG (+18) — Dossier Ejecutivo de Seguridad y Arquitectura

> **Propósito:** Documento de revisión técnica y de ciberseguridad para ingenieros senior, auditores externos y socios estratégicos. Cada afirmación está respaldada por código fuente, configuración de despliegue y resultados de auditoría verificados en este repositorio.
> **Fecha de auditoría:** Diciembre 2026

---

## 1. Resumen Ejecutivo

VidaLoca MMORPG es una plataforma multijugador persistente (+18) ambientada en España con arquitectura **server-authoritative** desacoplada. Durante el pase de auditoría y remediación DevSecOps actual se corrigieron **6 brechas concretas de endurecimiento** (destacando el reemplazo de `Math.random()` por `crypto.randomInt` en el casino clásico y la atomicidad condicional contra condiciones de carrera en publicaciones P2P del marketplace), verificadas con **54/54 tests unitarios en verde**, `tsc --noEmit` y `eslint` sin errores ni advertencias.

---

## 2. Arquitectura del Sistema

| Capa | Tecnología / Proveedor | Rol y Superficie de Seguridad |
| :--- | :--- | :--- |
| **Cliente Web** | Next.js 15 (`next@15.5.29`), React 19, Three.js, MapLibre GL, Socket.IO client en **Vercel** (`vidaloca.nexusaiholding.com`) | UI web, HUD, cliente 3D/mapa y conexión WebSocket cifrada (`wss://`). |
| **API & Tiempo Real** | **NestJS 11** en **AWS Lightsail Container Service** (`eu-west-1`, Docker `node:20-alpine` multi-stage, usuario no-root `node`) | REST API bajo `/api`, Socket.IO (`/game`) y puente nativo RFC-6455 (`/ws-native`) para cliente UE5. |
| **Base de Datos** | **PostgreSQL (Supabase)** con **Prisma 7** (`@prisma/adapter-pg` + `pg`) en dos esquemas: `public` y `vidaloca_vault` | Separación lógica de datos de juego y bóveda cifrada. Montos monetarios en `Decimal(14,2)`. |
| **Mensajería / Estado Realtime** | **Redis** (`ioredis` + `@socket.io/redis-adapter`) en `src/realtime/redis-io.adapter.ts` | Adaptador pub/sub de Socket.IO con *fallback* automático a memoria si `REDIS_URL` no está definido. |
| **Gestión de Secretos** | **AWS SSM Parameter Store** (`/vidaloca/prod/*` con `--with-decryption`) | Inyección en tiempo de despliegue desde GitHub Actions sin secretos estáticos en el repo ni en la imagen Docker. |
| **Cliente Nativo 3D (en integración)** | **Unreal Engine 5.x** (`com.nexusaiholding.vidaloca`, Android ARM64/Vulkan + Desktop) con arquitectura híbrida **Cesium 3D Tiles** prevista | Conexión vía REST + WebSocket nativo `/ws-native` (RFC-6455 con masking obligatorio). |

---

## 3. Autenticación y Seguridad de Sesiones

Evidencia verificada en `src/auth/auth.service.ts`, `src/auth/auth.controller.ts`, `src/auth/strategies/jwt.strategy.ts` y `src/auth/dto/auth.dto.ts`:

- **Hashing de contraseñas:** `bcrypt` con **coste 12** (`BCRYPT_ROUNDS = 12`) para cuentas permanentes (`register`, `convertGuest`, `resetPassword`); coste 10 para cuentas de invitado efímeras con contraseña aleatoria de 24 bytes (`crypto.randomBytes(24)`).
- **JWT con aislamiento de tipo y revocación instantánea:**
  - *Access token* (`1h`): claims `sub`, `tokenType: 'access'`, `tv` (`tokenVersion`), `jti` (`randomUUID()`).
  - *Refresh token* (`7d`): claims `sub`, `tokenType: 'refresh'`, `tv`, `jti`.
  - Validación de `tokenVersion` en `JwtStrategy` → `AuthService.validateUser()`: permite revocar inmediatamente todas las sesiones activas ante cambio de clave, eliminación de cuenta o reuso de refresh token.
- **Rotación y detección de reuso de Refresh Tokens:** Almacenamiento en BD como **hash SHA-256** (`hashToken()`). Si un token previamente revocado vuelve a presentarse (`tokenRecord.revokedAt`), se dispara revocación masiva de sesiones (`refreshToken.updateMany` + `tokenVersion++`) y evento crítico `AUTH_REFRESH_TOKEN_REUSE_DETECTED`.
- **Protección contra fuerza bruta:** Bloqueo temporal tras **5 intentos fallidos** durante **15 minutos** (`MAX_FAILED_ATTEMPTS = 5`, `LOCKOUT_MINUTES = 15`), combinado con `@Throttle` por endpoint (`login`: 10/min, `register`: 6/min, `forgot-password`: 3/min, `reset-password`: 5/min, `refresh`: 15/min, `deleteAccount`: 5/min).
- **Recuperación de contraseña:** Token de 32 bytes CSPRNG almacenado con SHA-256, TTL de 30 minutos, consumo atómico de un solo uso (`updateMany` con `usedAt: null`), invalidación de sesiones previas y respuesta genérica anti-enumeración.
- **Age Gate (+18) y RGPD Art. 17:** Registro y conversión de invitado validan consentimiento de términos y confirmación de mayoría de edad (`termsAcceptedAt`, `ageVerifiedAt`). `DELETE /api/auth/account` exige contraseña en cuentas permanentes, gestiona sucesión de clan, borra `transactionLog`, destruye registros de `vidaloca_vault` (`purgeOwnerRecordsTx`) y elimina el usuario en transacción.

**Observaciones residuales detectadas en `src/auth/` (pendientes de refactor en próximo sprint):**
1. `auth.service.ts:518` y `jwt.strategy.ts:28` comprueban `payload?.tokenType && payload.tokenType !== ...` (permite tokens heredados sin `tokenType`). Endurecer a comparación estricta una vez expiren tokens legacy.
2. `auth.service.ts:561` (`refreshTokens`) usa `update` en lugar de `updateMany({ where: { id, revokedAt: null } })`; bajo concurrencia extrema en el mismo milisegundo dos peticiones simultáneas con el mismo refresh token válido podrían emitir dos pares nuevos.
3. `auth.service.ts:416` incrementa `failedLoginAttempts` mediante lectura-modificación-escritura; conviene migrar a incremento atómico SQL.
4. `auth.service.ts:476, 524` mantienen *fallback* `OR: [{ token: tokenHash }, { token: refreshToken }]` para compatibilidad legacy; eliminar tras rotación total.
5. `auth.service.ts:52, 248` y `dto/auth.dto.ts`: `acceptedTerms` e `isAdultConfirmed` son `@IsOptional()` y solo se rechazan si valen explícitamente `false`. Recomendado exigir `true` obligatorio en registro público.
6. `auth.service.ts:378`: respuesta `401` inmediata en email inexistente sin `bcrypt.compare` ficticio (canal lateral menor de temporización, mitigado por rate limit).

---

## 4. Economía e Integridad Atómica del Ledger

- **Precisión monetaria:** Todos los campos financieros (`euros`, `dirtyEuros`, `priceEuros`, `funds`, `amount`, `rewardEuros`) usan PostgreSQL `Decimal(14, 2)` en `prisma/schema.prisma`, eliminando errores de coma flotante acumulada en el motor de BD.
- **Debitos condicionales atómicos (anti-double-spend):**
  - `src/economy/economy.service.ts`: `spendEuros` y `spendVidaCoins` ejecutan `tx.player.updateMany({ where: { userId, euros: { gte: normalizedAmount } }, data: { euros: { decrement: normalizedAmount } } })` dentro de `$transaction` y registran en `TransactionLog`. En esta auditoría se añadió redondeo `roundEuros()`, validación `@IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })` en `economy.controller.ts` y referencias `purchase_${randomUUID()}` en lugar de `Date.now()`.
  - `src/marketplace/marketplace.service.ts`:
    - `buyListing`: bloqueo atómico del anuncio (`updateMany` con `status: ACTIVE`), débito condicional atómico del comprador, cálculo server-side de comisión (5% estándar / 3% VIP), anti-autocompra y límite anti-lavado por par comprador-vendedor (3 aviso / 5 bloqueo por hora).
    - **Fix aplicado en esta auditoría (`createListing`):** reemplazados `inventoryItem.delete` / `update` no atómicos por `deleteMany` / `updateMany` condicionales con `{ id, playerId, equipped: false, quantity }` y verificación `count > 0`, cerrando la condición de carrera que podía producir inventario negativo o duplicación concurrente.
    - **Fix aplicado (`cancelListing`):** añadido `sellerId: player.id` al `where` del `updateMany` como defensa en profundidad.
    - `buyVipOffer`: bloqueo pesimista `SELECT ... FOR UPDATE` sobre `public.players` (tagged template parametrizado), débito condicional atómico y catálogo/precios exclusivamente del lado servidor.
  - `src/casino/casino.service.ts`: `debitStakeTx` ejecuta débito condicional atómico en EUR o VidaCoins antes de resolver el juego.
- **Pagos PayPal (`src/payments/payments.service.ts` y `paypal-api.client.ts`):**
  - Verificación criptográfica de webhooks contra `/v1/notifications/verify-webhook-signature` usando **`rawBody` exacto** capturado en `src/main.ts:68-78` (sin mutación previa del `PromptInjectionInterceptor`, que excluye `/payments/paypal/webhook`).
  - Fail-closed si falta `PAYPAL_WEBHOOK_ID` (`503`).
  - Verificación de moneda e importe en céntimos (`centsOf(order.amountEur) === centsOf(captured)`) con registro de abuso `PAYMENT_ABUSE` ante discrepancia.
  - Cumplimiento idempotente mediante `paymentOrder.updateMany({ where: { id, status: CREATED }, data: { status: COMPLETED } })`.
  - Metadatos y email del pagador enmascarados (`maskEmail`) y cifrados mediante `VaultCryptoService.encryptJson`.
  - Manejo de eventos `PAYMENT.CAPTURE.DENIED`, `CHECKOUT.ORDER.VOIDED`, `REFUNDED` y `REVERSED`.

> **Nota arquitectónica sobre `/economy`:** Los endpoints `POST /api/economy/euros/add` y `/vidacoins/add` están restringidos a `UserRole.ADMIN`. Los endpoints de gasto (`spend` / `purchase/*`) solo debitan el propio saldo del usuario autenticado (sin IDOR ni minteo). Se recomienda deprecar en el futuro el gasto directo por monto arbitrario del cliente en favor de endpoints exclusivamente basados en catálogo server-side.

---

## 5. Anti-Cheat, Defensa Prompt-Injection y Bóveda Cifrada (`vidaloca_vault`)

- **Anti-Cheat (`src/security/anti-cheat.service.ts`):** Validación server-authoritative de valores finitos positivos, límites espaciales del mundo (`MAX_XZ = 2500`, `MIN_Y = -20`, `MAX_Y = 500`), cooldowns por acción con mapas acotados (`MAX_COOLDOWN_ENTRIES = 5000`), y ventana de strikes (`5 strikes / 60s` → `shouldDisconnect: true`) persistida en `AntiCheatIncident` y `SecurityAuditLog`.
- **Escudo Anti-Prompt-Injection / XSS / SQLi (`src/security/anti-prompt-injection.service.ts` + `prompt-injection.interceptor.ts`):**
  - Interceptor global (`APP_INTERCEPTOR` en `src/app.module.ts`) excluyendo campos sensibles (`password`, `refreshToken`, `accessToken`, `cardNumber`, `secretValue`, `token`) y webhook PayPal.
  - Normalización Unicode NFC, eliminación de caracteres de control/zero-width/bidi overrides y reglas ponderadas en inglés y español (prompt override, exfiltración de system prompt, jailbreaks, delimiter smuggling, `<script>`/handlers XSS, sondas `UNION SELECT`).
  - Método `buildIsolatedNpcPrompt()` para encapsular texto de jugador en `<untrusted_player_input>` al integrar pipelines LLM/NPC.
- **Bóveda Cifrada (`src/security/vault-crypto.service.ts`, `vault.service.ts`, `vault.controller.ts`):**
  - Esquema PostgreSQL separado: `vidaloca_vault` (modelos `VaultRecord`, `VaultAccessLog`).
  - **Cifrado de sobre (*Envelope Encryption*):** `DEK` única aleatoria de 32 bytes por registro + `KEK` derivada vía **HKDF-SHA256** desde `VAULT_MASTER_KEY` (obligatoria `>= 32` chars en producción) + **AES-256-GCM** con IVs de 12 bytes y **AAD** explícitos distintos para payload y envoltura de DEK. Limpieza de buffers sensibles (`fill(0)`) en bloques `finally`.
  - **Control PCI-DSS en profundidad:** No se almacena PAN completo (descartado tras validación Luhn y *blind index* HMAC-SHA256) y se rechazan `cvv`, `cvc`, `cvv2`, `securitycode` y `pin`. **Fix aplicado en esta auditoría:** corregido bug de capitalización (`'securityCode'` → `'securitycode'`) y extendida la verificación de forma **recursiva** a objetos/arrays anidados.
  - **Auditoría encadenada (Tamper-Evident):** Tanto `SecurityAuditLog` como `VaultAccessLog` encadenan cada registro mediante `prevHash` + `SHA-256(canonical)` y anonimizan IPs con `HMAC-SHA256` (`AUDIT_HASH_PEPPER`, obligatorio `>= 16` chars en producción).

---

## 6. Equidad Criptográfica (CSPRNG) y Cumplimiento DGOJ (`Ley 13/2011`)

- **CSPRNG verificado en Casino y Póker:**
  - `src/casino/poker/poker-deck.ts` y `src/casino/poker/poker.service.ts`: ya utilizaban `crypto.randomInt` (Fisher-Yates CSPRNG).
  - **Fix crítico aplicado en esta auditoría (`src/casino/casino.service.ts`):** se reemplazaron las 4 llamadas a `Math.random()` en barajado de Blackjack (`createShuffledDeck`), giro de Ruleta (`playRoulette`) y tirada de Dados (`playDice`) por **`crypto.randomInt`**. Toda la suite de casino/póker ahora utiliza entropía criptográfica del sistema operativo.
  - *Nota honesta:* En `src/realtime/realtime.gateway.ts:1243-1244, 1471` aún existen `Math.random()` para variación cosmética de daño de disparos/eventos de mundo (no apuestas ni dinero real).
- **Cumplimiento regulatorio español (DGOJ — Ley 13/2011 de Regulación del Juego):**
  - En `src/casino/poker/poker.service.ts:36-41` (`POKER_COMPLIANCE`), los torneos de póker declaran explícitamente `prizeType: 'VIRTUAL_VIDACOINS_AND_COSMETICS'` y `cashoutAllowed: false`.
  - No existe retirada/cashout de VidaCoins ni de euros virtuales a dinero fiduciario en el código auditado. La moneda ficticia interna permanece cerrada dentro del ecosistema del juego (bienes digitales y cosméticos), manteniendo alineación técnica con un modelo de juego social sin apuestas con premio dinerario real. *(Se recomienda revisión jurídica formal por despacho especializado en Ley 13/2011 antes de habilitar cualquier expansión de torneos o monetización adicional.)*

---

## 7. Matriz de Controles OWASP Top 10 (2021)

| Categoría OWASP | Estado | Mitigaciones Verificadas y Evidencia |
| :--- | :---: | :--- |
| **A01 — Broken Access Control** | ✅ Mitigado | `AuthGuard('jwt')` en controladores sensibles; `RolesGuard` + `@Roles(UserRole.ADMIN)` en `/economy/*/add` y `/security/audit`; ownership checks en `marketplace.service.ts:568,578`, `payments.service.ts:285`, `casino.service.ts:719`, `vault.service.ts:228`. |
| **A02 — Cryptographic Failures** | ✅ Mitigado | `bcrypt` coste 12; `AES-256-GCM` + `HKDF-SHA256` en `vault-crypto.service.ts`; refresh/reset tokens en SHA-256; HSTS (`maxAge: 31536000`) en `main.ts`; `crypto.randomInt` en todo casino/póker. |
| **A03 — Injection** | ✅ Mitigado | Prisma ORM parametrizado (`$queryRaw` con tagged template en `marketplace.service.ts:626`); `ValidationPipe` global (`whitelist: true, forbidNonWhitelisted: true`); `PromptInjectionInterceptor` global. |
| **A04 — Insecure Design** | ✅ Mitigado | Arquitectura server-authoritative; débitos atómicos condicionales; límites anti-lavado P2P; bloqueo `FOR UPDATE` en tienda VIP; `createListing` atomicizado en esta auditoría. |
| **A05 — Security Misconfiguration** | ✅ Mitigado | `x-powered-by` deshabilitado; Helmet con CSP (`baseUri`, `formAction`, `frameAncestors: 'none'`, `objectSrc: 'none'`) y `referrerPolicy`; `localhost:3001` excluido de CORS por defecto en producción; Swagger desactivado en prod (`ENABLE_SWAGGER: 'false'`); `trust proxy = 1` en prod; `validateEnvironment` fail-fast al arrancar. |
| **A06 — Vulnerable Components** | ⚠️ Parcial | Sin vulnerabilidades críticas. Detalle exacto de `npm audit` en Sección 8 (`prisma` dev-CLI en prod graph; `glob`/`minimatch` solo dev; pendiente re-ejecutar audit de `client/` con red). |
| **A07 — Auth Failures** | ✅ Mitigado | Lockout 5/15m, rotación y detección de reuso de refresh tokens, `tokenVersion`, `@Throttle` por ruta. Observaciones menores de endurecimiento listadas en Sección 3. |
| **A08 — Software & Data Integrity** | ✅ Mitigado | Firma criptográfica en webhooks PayPal con `rawBody`; CI/CD con OIDC sin claves AWS estáticas; logs encadenados SHA-256. *(Pendiente: firmar commits/artefactos SLSA y pinning por SHA en GitHub Actions).* |
| **A09 — Logging & Monitoring** | ⚠️ Básico | `SecurityAuditLog`, `VaultAccessLog` y `AntiCheatIncident` con hash chain e IP anonimizada. Falta exportación centralizada a SIEM/alerting en tiempo real (Sentry/CloudWatch Alarms/Datadog). |
| **A10 — SSRF** | ✅ Mitigado | Solo hay salidas HTTP fijas hacia `https://api-m.paypal.com` / sandbox (`paypal-api.client.ts:82`) y `https://api.resend.com/emails` (`auth.service.ts:815`) sin URLs controladas por el usuario. |

---

## 8. Cadena de Suministro CI/CD y Estado de Dependencias

### Pipeline CI/CD (`.github/workflows/`)
- **`ci.yml`:** En cada push/PR ejecuta `npm ci`, `prisma generate`, `lint:check`, `typecheck`, `build`, `test` y `test:e2e` (backend) + `lint`, `typecheck`, `build` (cliente Next.js).
- **`deploy-lightsail.yml`:**
  - Usa **GitHub Actions OIDC** (`permissions: id-token: write`, `aws-actions/configure-aws-credentials@v4` con `role-to-assume: arn:aws:iam::...:role/VidaLocaGitHubLightsailDeployRole`). **Cero AWS access keys estáticas.**
  - Construye y publica imagen Docker `linux/amd64` en Amazon ECR (`${{ github.sha }}` + `latest`), ejecuta como usuario no-root `node` (`Dockerfile:43`).
  - Recupera secretos desde AWS SSM Parameter Store (`/vidaloca/prod`), genera archivos temporales con `trap 'rm -f ...' EXIT` y verifica `/api/health/live` y `/api/health`.
  - Fuerza `ENABLE_SWAGGER: 'false'` y `NODE_ENV: 'production'`.
- **Oportunidad de endurecimiento CI/CD:** Fijar GitHub Actions por SHA de commit en lugar de tag mutable (`@v4`/`@v6`) y añadir escaneo de imagen contenedor (Trivy/ECR Enhanced Scanning) y SBOM en el pipeline.

### Estado `npm audit` (sin romper NestJS 11, Prisma 7 ni Next.js 15)

| Ámbito | Resultado | Detalle y Exposición Real |
| :--- | :--- | :--- |
| **Root (`npm audit`)** | **23 total** (`0 critical`, `4 high`, `19 moderate`) | **4 high** provienen únicamente de `prisma@7.10.1` → `@prisma/config@7.10.1` → `effect@3.20.0` (`GHSA-7589-6fvf-x4pw`, ReDoS en `Schema.TemplateLiteral`, `<=3.22.0`) y `mysql2@3.24.4` (`GHSA-f763-mv98-7rv9`, SQLi en modo `NO_BACKSLASH_ESCAPES`, `<=3.24.6`). **19 moderate** provienen de `glob` y `minimatch` bajo `@nestjs/cli` y `jest` (100% dev-only). |
| **Root Prod (`npm audit --omit=dev`)** | **4 total** (`0 critical`, `4 high`, `0 moderate`) | Las 4 alertas son **exclusivamente la cadena de `prisma@7.10.1`** (`prisma`, `@prisma/config`, `effect`, `mysql2`), que se resuelve como no-dev únicamente por `peerDependencies: { prisma: '*' }` de `@prisma/client@7.10.0`. **No explotable en runtime:** el proyecto usa **PostgreSQL** (`pg` / `@prisma/adapter-pg`), no MySQL, y la API en producción no ejecuta `effect` ni `@prisma/config`. Resolverlo vía `npm audit fix --force` obligaría a saltar a `prisma@8.0.1` (breaking major). |
| **Client (`client/`)** | **Parcial (pendiente de ejecución con red)** | La ejecución online de `npm audit` dentro de `client/` expiró esperando permiso fuera del sandbox. Inspección local de `client/package-lock.json` confirma versiones actuales sin desfase obvio: `next@15.5.29`, `react@19.3.0`, `ws@8.23.3` (override `>=8.23.0`), `postcss@8.5.35`, `minimatch@11.0.12`/`3.1.5`, `picomatch@2.3.2`/`4.0.7`. **Acción recomendada:** ejecutar `cd client && npm audit --omit=dev` en entorno con salida a `registry.npmjs.org` antes del próximo release. |

---

## 9. WebSocket Nativo UE5 (`/ws-native`) — Endurecimiento Aplicado

Evidencia en `src/realtime/native-ws.bridge.ts`:
- Validación de `Origin` en producción (`isAllowedNativeWsOrigin`), permitiendo ausencia de cabecera únicamente para clientes nativos desktop/móvil.
- Obligatoriedad de masking RFC-6455 en tramas cliente (`requireMasked: true`), límite de payload (`65_536` bytes), límite de fragmentos (`MAX_FRAGMENT_CHUNKS = 16`) y límite de buffer pre-auth (`128 KiB`).
- Validación de DTOs entrantes con `plainToInstance` + `validateSync` (`whitelist: true`).
- **Fixes aplicados en esta auditoría:**
  - **Rate limiting por conexión:** límite deslizante de **60 tramas/segundo** por cliente (`WS_MAX_FRAMES_PER_WINDOW = 60`); desconexión con código `1008` (`Rate limit exceeded`) ante flood.
  - **Supresión de fuga de errores internos:** excepciones distintas de `HttpException` devuelven `'Internal server error'` al socket y se registran solo en logs de servidor.
  - **Truncamiento de evento reflejado:** `Unsupported event:` trunca el nombre a 64 caracteres.
- *Riesgo residual:* El handshake acepta token en query string (`?token=...`) además de cabecera `Authorization: Bearer` por compatibilidad con clientes WS que no permiten cabeceras personalizadas; se recomienda preferir `Authorization: Bearer` en el cliente UE5 y asegurar que proxies/logs redacten `token` en URLs.

---

## 10. Hoja de Ruta Honesta y Notas de Escalabilidad

1. **Integración UE 5.x + Cesium y packs Fab/MetaHuman:**
   - Según `docs/ue5-production/LAUNCH_UE5_WORKSTATION.md`, el desarrollo/compilación del cliente nativo requiere workstation GPU dedicada (p. ej., AWS EC2 `g5.2xlarge` o PC RTX), aún pendiente de completar con packs finales Fab/Quixel Megascans/MetaHuman y streaming 3D Tiles real de España vía Cesium.
2. **Escalado Multi-Instancia de Estado en Memoria:**
   - Socket.IO ya cuenta con `RedisIoAdapter` (`REDIS_URL`).
   - Sin embargo, los siguientes componentes siguen siendo **in-memory por proceso** y deben migrarse a Redis antes de ejecutar >1 réplica de `vidaloca-api`:
     - `blackjackHands` en `src/casino/casino.service.ts` (y estado de mesas en `poker`).
     - Mapas `cooldowns` y `strikeWindow` en `src/security/anti-cheat.service.ts`.
     - Mapas `clients` y `rooms` de `NativeWsBridge` (puente `/ws-native` aún no usa Redis pub/sub cross-replica).
     - `lastEntryHash` / `lastVaultLogHash` en memoria (en escrituras concurrentes multi-instancia conviene advisory lock de PostgreSQL o cola serializada para mantener cadena lineal sin bifurcaciones).
3. **Resiliencia y Base de Datos:**
   - Incorporar **read replicas** de PostgreSQL para consultas de lectura intensivas (rankings, mercado, catálogos), pooler PgBouncer/Supabase en modo transaccional y pruebas periódicas de restauración de backups (RPO/RTO).
4. **Checklist de Pentesting Externo Pre-Lanzamiento Masivo:**
   - [ ] Ejecutar `cd client && npm audit` y `npm audit --omit=dev` con conectividad a npm; evaluar migración planificada a Prisma 8 cuando salga de fase breaking.
   - [ ] Prueba de penetración de caja gris (OWASP ASVS L2 / WSTG) sobre REST `/api/*`, Socket.IO `/game` y RFC-6455 `/ws-native`.
   - [ ] Test de carga/concurrencia específico contra race conditions en `refreshTokens`, `buyListing`, `createListing` y endpoints de `casino`.
   - [ ] Revisión jurídica externa sobre **Ley 13/2011 (DGOJ)**, **RGPD** y **DSA/protección de menores (+18)**.
   - [ ] Integrar alertas centralizadas (CloudWatch Alarms / SIEM) y escaneo automático de imágenes ECR / Trivy + pinning por SHA en GitHub Actions.
   - [ ] Rotación periódica documentada de `VAULT_MASTER_KEY` (usando `keyVersion`), `JWT_SECRET` y `AUDIT_HASH_PEPPER`.
   - [ ] Endurecer `src/auth/` (ver 6 puntos residuales en Sección 3).

---

## 11. Resumen de Cambios Aplicados en Esta Auditoría

| Archivo | Cambio Quirúrgico |
| :--- | :--- |
| `src/casino/casino.service.ts` | `Math.random()` → `crypto.randomInt` en barajado Blackjack, Ruleta y Dados. |
| `src/casino/casino.service.spec.ts` | Actualizados mocks a `crypto.randomInt` (`jest.mock('crypto', ...)`). |
| `src/main.ts` | Exclusión de `http://localhost:3001` en CORS por defecto en producción; `baseUri`/`formAction` en CSP; `referrerPolicy`; `trust proxy = 1` en producción. |
| `src/economy/economy.controller.ts` | `@IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })` en DTOs EUR. |
| `src/economy/economy.service.ts` | Redondeo `roundEuros()` en operaciones EUR y referencias `purchase_${randomUUID()}`. |
| `src/marketplace/marketplace.service.ts` | Atomicidad condicional `deleteMany`/`updateMany` en `createListing` (anti-race duplicación/inventario negativo) y `sellerId` en `cancelListing`. |
| `src/marketplace/marketplace.service.spec.ts` | Test unitario de rechazo ante carrera concurrente en `createListing`. |
| `src/realtime/native-ws.bridge.ts` | Rate limiting por conexión (`60 frames/s`, close `1008`), enmascarado de errores internos y truncamiento de `event` en mensajes de error. |
| `src/realtime/native-ws.bridge.spec.ts` | Tests unitarios de rate limit y supresión de fuga de errores internos. |
| `src/security/vault-crypto.service.ts` | Fix case-sensitivity `'securityCode'` → `'securitycode'` y validación PCI-DSS recursiva en objetos/arrays anidados. |
| `src/security/security.spec.ts` | Tests unitarios para `securityCode` y `cvv` anidados. |

**Verificación ejecutada:**
- `npx jest --watchman=false src/security src/casino/casino.service.spec.ts src/marketplace src/realtime/native-ws.bridge.spec.ts` → **4/4 suites, 54/54 tests PASS**.
- `npm run typecheck` (`tsc --noEmit`) → **0 errores**.
- `npx eslint <11 archivos modificados>` → **0 errores, 0 advertencias**.
