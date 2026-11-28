# Recursos retirados de `public/` (CAL-04)

Archivos que estaban en `public/assets/` pero que el juego ya no carga: ningún `manifest.json`,
`roster.ts`, `GAME_CONFIG`, `driveAssets.ts`, `fonts.ts` ni otra parte de `src/` los pide.
Se movieron aquí (no se borraron) para que no viajen en el build. Conservan su ruta original bajo
`assets/`, así que volver a usar uno es moverlo de vuelta a `public/` con la misma ruta.

| Ruta original | Qué es |
| --- | --- |
| `assets/effects/tilin-reaction/` | Primera versión de las reacciones de Tilin al súper de César (reemplazada por `super-unified/tilin-*`) |
| `assets/effects/cesar-drive-fluid/` | Hojas de la cinemática del i30 previas a `super-unified/` |
| `assets/effects/super-unified/cesar-boarding.webp` | Versión sin escalar; el juego usa `cesar-boarding-scaled.webp` |
| `assets/effects/tilin-super-canto.webp` | Retrato antiguo del súper de Tilin; el juego usa `super-unified/tilin-canto.webp` |
| `assets/fonts/` | Bebas Neue, Rajdhani y Teko (SIL OFL, con sus licencias), que el juego dejó de cargar |
| `assets/fonts/edosz.ttf` | Edo SZ (Vic Fieger): freeware sin términos de redistribución; reemplazada por Black Ops One (CAL-07) |
| `assets/audio/cinturao-de-elite.mp3` | «Cinturão de Elite», aportada por Jorell; sin licencia confirmada, reemplazada por la pista original (CAL-07) |

Procedencia y prompts de cada imagen: `art/tilin-reaction/`, `art/cesar-drive-fluid/` y
`art/super-unified/`.
