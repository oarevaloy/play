# Play — Sala de Minijuegos Multijugador

Plataforma consolidada en una sola web y un solo proyecto de Firebase (`oarevalo-play`) para jugar tres minijuegos en tiempo real compartiendo la misma sala y sin crear códigos nuevos al cambiar de juego:

- **Colors** — Tablero de 480 crayolas con pistas de 1–2 palabras, modo clásico o simultáneo, bots opcionales y modo práctica sin conexión.
- **Batalla de Palabras** — Duelo de 4 tableros Wordle simultáneos en español (diseño 2×2 en móvil), puntuación por descubrimiento y reloj sincronizado.
- **WordARound** — 5,000 palabras en español en una tarjeta circular giratoria con 3 anillos, solución rápida en 2 toques y bonificación por rapidez.

## Arquitectura e infraestructura

- **Proyecto Firebase dedicado**: `oarevalo-play` (Hosting + Firestore Native `(default)` en `us-east1` + Auth Google & Anónimo).
- **Control de acceso**: Solo la cuenta de Google verificada `osarlo22@gmail.com` puede crear salas, administrar el cambio de juegos y eliminar salas. Cualquier jugador puede unirse de forma anónima a una sala existente usando su código de 6 caracteres o enlace `?sala=CODIGO`.
- **Despliegue**: Firebase Hosting mediante GitHub Actions (`.github/workflows/firebase-hosting-deploy.yml` para `main` y `.github/workflows/firebase-hosting-pull-request.yml` para vistas previas de PR).

## Desarrollo local

```bash
cp .env.example .env.local
# Configura VITE_FIREBASE_API_KEY en .env.local
bun install
bun run dev
```

## Pruebas y compilación

```bash
bun run test
bun run build
```