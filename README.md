# Pirra

**Pirra** es una **PWA social de predicciones y retos entre amigos con monedas virtuales (sin dinero real)**. Los grupos crean retos cotidianos, apuestan con puntos virtuales sin spoilers, compiten en un ranking semanal (o en **Modo Viaje**) y resuelven el castigo del último clasificado mediante una ruleta verificada en servidor.

> **Aviso:** Pirra utiliza exclusivamente puntos virtuales (*pirracoins*) con fines recreativos entre amigos. No involucra dinero real, pagos ni apuestas reguladas.

---

## Arquitectura y puntos técnicos destacados

### 1. Arquitectura PostgreSQL y Supabase (`supabase/migrations/001`–`018`)
La lógica crítica del juego reside en PostgreSQL para evitar manipulación desde el cliente y garantizar consistencia bajo concurrencia:

- **Row Level Security (RLS) con mecánica anti-spoiler:** las políticas de lectura sobre `wagers` impiden consultar las elecciones de otros miembros hasta que el usuario participa en la apuesta o esta se resuelve.
- **Escrituras encapsuladas en RPCs `SECURITY DEFINER`:** todas las mutaciones sensibles (crear retos, apostar, resolver, votar castigos, editar perfiles o gestionar grupos) se ejecutan a través de funciones SQL transaccionales con bloqueos pesimistas `FOR UPDATE` para prevenir condiciones de carrera.
- **Reparto *parimutuel* con bote extra diario:** el cálculo de premios redistribuye el bote proporcionalmente entre los acertantes e incorpora una bonificación diaria controlada en base de datos.
- **Reinicios semanales alineados a `Europe/Madrid`:** la lógica de cierre de semana, reinicio de saldos y cambio de periodo opera con zona horaria explícita `Europe/Madrid` para evitar desfases con UTC.
- **Modo Viaje:** ciclos temporales dedicados para escapadas o eventos de grupo con cierre propio y resumen final.
- **Veto a protagonista con derechos de imagen:** permite excluir del voto a los protagonistas de un reto (evitando conflicto de intereses) y exigir confirmación de derechos de imagen antes de publicar pruebas fotográficas.
- **Ruleta 100% en servidor:** el sorteo del castigo se resuelve en PostgreSQL mediante `order by random()` con bloqueo de tirada única, evitando manipulaciones en el navegador.
- **Traspaso automático de liderazgo:** al abandonar un grupo, el rol de administrador se reasigna automáticamente al siguiente miembro elegible o se limpia el grupo si queda vacío.
- **Endurecimiento de Supabase Storage:** límites estrictos de tamaño (5 MB), validación de tipos MIME permitidos y bloqueo de listado público de buckets.

### 2. Web Push y tareas programadas (`supabase/functions/`)
Tres Edge Functions en Deno cubren las notificaciones en tiempo real y el mantenimiento automático:

- **`send-push`:** envío de notificaciones Web Push (VAPID) a los miembros del grupo excluyendo al autor, con validación de pertenencia y estado de la apuesta en servidor, *rate-limiting* por actor, deduplicación temporal anti-spam, CORS restringido mediante `ALLOWED_ORIGINS` (`Vary: Origin`) y limpieza automática de suscripciones caducadas (`410 Gone` / `404 Not Found`).
- **`daily-nudge`:** recordatorio diario programado para grupos con actividad pendiente.
- **`check-expired-bets`:** reclamación atómica de apuestas caducadas para evitar doble procesamiento entre ejecuciones concurrentes.
- **Autenticación segura:** soporte dual para JWT de usuario y llamadas internas/cron autenticadas con `CRON_SECRET` comparado en tiempo constante (`timingSafeEqualStrings`).

### 3. PWA avanzada e ingeniería cliente (`src/`)
- **Service Worker personalizado (`src/sw.ts`):** compilado con Workbox `injectManifest` mediante `vite-plugin-pwa`, gestionando caché offline, recepción de eventos `push`, clic en notificaciones y flujo de actualización controlada con banner en UI (`src/hooks/usePwaUpdate.ts`).
- **Compresión de imágenes en cliente (`src/lib/imageCompression.ts`):** redimensionado y compresión vía Canvas API nativo con salida WebP y *fallback* JPEG adaptativo para reducir el tráfico móvil antes de subir a Storage.
- **Generador de tarjetas para Stories / WhatsApp (`src/lib/storyCardGenerator.ts`):** renderizado nativo en Canvas a resolución `1080×1920` de resultados y rankings listos para compartir mediante la Web Share API.

---

## Stack tecnológico

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **PWA & Media:** `vite-plugin-pwa` (Workbox `injectManifest`), Web Push API (VAPID), Canvas API, Web Share API
- **Calidad de código:** Oxlint, TypeScript (`tsc -b`)
- **Backend:** Supabase (PostgreSQL, Row Level Security, Storage, Auth, Edge Functions en Deno)

---

## Estructura del proyecto

```text
├── public/                     # Iconos PWA, manifest assets y recursos estáticos
├── src/
│   ├── components/             # UI modular (feed, modales, ranking, ruleta, onboarding)
│   ├── hooks/                  # Sesión, apuestas, ranking, instalación y actualización PWA
│   ├── lib/                    # Cliente Supabase, compresión de imágenes, Story cards, push
│   ├── types/                  # Tipado del esquema de base de datos
│   └── sw.ts                   # Service Worker personalizado (Workbox + Web Push)
└── supabase/
    ├── migrations/             # Migraciones SQL secuenciales (001 a 018)
    └── functions/              # Edge Functions en Deno (send-push, daily-nudge, check-expired-bets)
```

---

## Instalación local

1. **Clonar el repositorio e instalar dependencias:**
   ```bash
   git clone <url-del-repositorio>
   cd Pirra
   npm install
   ```

2. **Configurar variables de entorno:**
   Copia `.env.example` a `.env` y completa tus credenciales de Supabase y la clave pública VAPID:
   ```bash
   cp .env.example .env
   ```
   ```env
   VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
   VITE_SUPABASE_ANON_KEY=tu-anon-key-aqui
   VITE_VAPID_PUBLIC_KEY=tu-vapid-public-key-aqui
   ```

3. **Arrancar en desarrollo:**
   ```bash
   npm run dev
   ```

---

## Configuración de Supabase y Cron

1. **Aplicar migraciones (`001`–`018`):**
   Ejecuta todas las migraciones de `supabase/migrations/` en orden sobre tu proyecto de Supabase (mediante `supabase db push` o desde el SQL Editor).

2. **Configurar secretos de Edge Functions:**
   ```bash
   supabase secrets set \
     VAPID_PUBLIC_KEY="<tu_vapid_public_key>" \
     VAPID_PRIVATE_KEY="<tu_vapid_private_key>" \
     VAPID_SUBJECT="mailto:soporte@pirra.app" \
     CRON_SECRET="<secreto_aleatorio_largo>" \
     ALLOWED_ORIGINS="https://pirra.pages.dev,http://localhost:5173,http://127.0.0.1:5173"
   ```

3. **Desplegar Edge Functions:**
   ```bash
   supabase functions deploy send-push --no-verify-jwt
   supabase functions deploy daily-nudge --no-verify-jwt
   supabase functions deploy check-expired-bets --no-verify-jwt
   ```

4. **Programar tareas Cron:**
   Configura `pg_cron` (o un planificador externo) para invocar `daily-nudge` y `check-expired-bets` enviando la cabecera `x-cron-secret: <CRON_SECRET>` (o `Authorization: Bearer <CRON_SECRET>`).

---

## Scripts disponibles

| Script | Descripción |
| --- | --- |
| `npm run dev` | Inicia el servidor de desarrollo de Vite con HMR |
| `npm run build` | Ejecuta comprobación de tipos (`tsc -b`) y compila la PWA para producción |
| `npm run lint` | Analiza el código fuente con Oxlint |
| `npm run preview` | Previsualiza localmente el build de producción |

---

## Licencia

Distribuido bajo licencia **MIT**. Consulta el archivo [LICENSE](LICENSE) para más información.
