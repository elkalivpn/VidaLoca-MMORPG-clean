# Checklist de Lanzamiento en Google Play Store — VidaLoca MMORPG (+18)

Paquete configurado en el proyecto UE 5.5: **`com.nexusaiholding.vidaloca`**
Versión actual: **`0.3.0-beta.1` (`StoreVersion = 1`)** · **`TargetSDKVersion = 35`** · **`MinSDKVersion = 29`** · **`ARM64-v8a` + `Vulkan` + `AAB` (`bGenerateBundle = True`)**

---

## 1. Registro de Cuenta Google Play Developer (Hoy — 25 € pago único)
1. Inicia sesión en [Google Play Console](https://play.google.com/console) con la cuenta oficial del desarrollador/empresa (**Nexus AI Holding** si tienes D-U-N-S de empresa, o cuenta personal).
   - **Nota importante de Google Play (cuentas personales nuevas)**: Google exige **Prueba Cerrada (*Closed Testing*) con al menos 12 testers opt-in continuos durante 14 días** antes de habilitar el paso a Producción. Prepara 12–15 correos Gmail reales de testers desde el día 1. (Con cuenta de Organización verificada con D-U-N-S ese requisito no aplica).
2. Completa la verificación de identidad y el pago único de **25 USD/EUR**.

---

## 2. Crear la App y Configurar URLs Obligatorias
En **Crear aplicación**:
- **Nombre de la app**: `VidaLoca MMORPG (+18)`
- **Idioma predeterminado**: `Español (España) - es-ES`
- **Tipo**: `Juego` (`Acción` / `Rol`) · **Gratis**

URLs públicas ya listas en `https://vidaloca.nexusaiholding.com`:
- **Política de Privacidad**: `https://vidaloca.nexusaiholding.com/privacy`
- **Eliminación de Cuenta y Datos (obligatorio Play Data Safety)**: `https://vidaloca.nexusaiholding.com/delete-account`
- **Términos (+18)**: `https://vidaloca.nexusaiholding.com/terms`
- **Portal de Descarga / Web**: `https://vidaloca.nexusaiholding.com/download`

---

## 3. Firma Digital (.jks) y Play App Signing
1. Genera tu keystore de subida **fuera del repositorio** (nunca subas el `.jks` a GitHub):
   ```bash
   keytool -genkey -v \
     -keystore ~/vidaloca-upload.jks \
     -alias vidaloca-upload \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
2. En Google Play Console → **Configuración → Integridad de la app**, activa **Google Play App Signing** (obligatorio para `.aab`).
3. En `Unreal Editor → Project Settings → Platforms → Android → Distribution Signing`, apunta al mismo keystore o exporta las variables de entorno para `scripts/package-ue5-android-aab.sh`:
   ```bash
   export UE5_ROOT="/Users/Shared/Epic Games/UE_5.5"
   export ANDROID_KEYSTORE=~/vidaloca-upload.jks
   export ANDROID_KEY_ALIAS=vidaloca-upload
   chmod +x scripts/package-ue5-android-aab.sh
   ./scripts/package-ue5-android-aab.sh
   ```

---

## 4. Clasificación de Contenido (+18 / PEGI 18 / ESRB Mature)
En **Contenido de la aplicación → Clasificación de contenido (IARC)**:
- **Violencia**: Sí — violencia realista, sangre e intercambio de disparos en entorno urbano ficticio.
- **Temática adulta / Sustancias ficticias**: Sí — ambientación nocturna adulta, contrabando simulado.
- **Juegos de azar**: **Apuestas simuladas con moneda virtual sin dinero real ni premios canjeables** (nunca marcar "dinero real", ya que VidaLoca Casino usa solo EUR/VidaCoins ficticios).
- **Audiencia objetivo**: Exclusivo **18+** (nunca seleccionar menores de 18).
- **Acceso a la app (App Access para revisores de Google)**: crea una cuenta demo o indica el botón de acceso invitado de 1 clic (`POST /api/auth/guest`) + confirma mayoría +18.

---

## 5. Seguridad de Datos (Data Safety Form)
- **Recopilación de datos**:
  - Cuenta (Correo electrónico, ID de usuario) — creación de cuenta y autenticación JWT (obligatorio).
  - Actividad en la app y registros de diagnóstico (anti-cheat / crashes).
- **Cifrado en tránsito**: Sí (HTTPS/TLS + WSS).
- **Eliminación de cuenta disponible**: Sí → `https://vidaloca.nexusaiholding.com/delete-account`.

---

## 6. Material Gráfico Obligatorio para Ficha de Play Store
Antes de enviar a revisión captura directamente desde **Unreal Engine 5.5** (con Lumen + MetaHuman + Chaos Vehicles sin geometría placeholder):
- **Icono de alta resolución**: `512 × 512 px` PNG (sin bordes redondeados manuales, máximo 1 MB).
- **Gráfico de funciones (Feature Graphic)**: `1024 × 500 px` PNG/JPEG.
- **Capturas de pantalla**: mínimo **4 capturas 16:9 (`1920 × 1080`)** tomadas de `L_MadridCentro_GranVia` (lluvia nocturna), `L_Marbella_PuertoBanus`, combate/armas y Smartphone OS.
