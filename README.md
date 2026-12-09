<div align="center">

# FIGHTER FAMILY

**Juego de pelea 2D para navegador ambientado en Arica, Chile**

*Siete luchadores · Refuerzos con choque y rompe-combo · Modo Arcade con mapa de Arica · Caída Libre (2–6 jugadores) · Torneo local · Multijugador P2P / LAN · PWA móvil*

![Phaser 3](https://img.shields.io/badge/Phaser_3-2D_WebGL-ff3b00?style=for-the-badge)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=for-the-badge)
![Vite](https://img.shields.io/badge/Vite-6-646cff?style=for-the-badge)
![Playwright](https://img.shields.io/badge/Playwright-E2E-2ead33?style=for-the-badge)
![Arica Chile](https://img.shields.io/badge/Arica-Chile-ffb800?style=for-the-badge)

</div>

---

## Tráiler oficial

<div align="center">
  <a href="https://youtu.be/cAQMMhLNeok?si=MPdBLUHSRxkS-ig5" target="_blank" rel="noopener noreferrer">
    <img src="docs/screenshots/trailer-cover.jpg" alt="Ver tráiler oficial de Fighter Family en YouTube" width="90%" />
  </a>
  <br />
  <strong><a href="https://youtu.be/cAQMMhLNeok?si=MPdBLUHSRxkS-ig5" target="_blank" rel="noopener noreferrer">▶ Ver el tráiler oficial de Fighter Family en YouTube</a></strong>
</div>

---

## Galería

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/menu.jpg" alt="Portada Arica 3D y selector Clásico / Locura" />
      <br /><sub><b>Portada Arica 3D</b> · Cajón desplegable <b>Clásico</b> y <b>Locura</b> con rotación de luchadores</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/seleccion-clasico.jpg" alt="Selección de Combate Clásico con Refuerzos y escenario" />
      <br /><sub><b>Selección Clásica unificada</b> · Luchadores, medallones pincelados de Refuerzos y escenario en vivo</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/combate-clasico.jpg" alt="Combate Clásico 1v1 en Costanera del Morro con choque de refuerzos" />
      <br /><sub><b>Combate Clásico 1v1</b> · HUD animado, Guardia Justa, Súpers cinemáticos y <b>Choque de Refuerzos</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/arcade-mapa-arica.jpg" alt="Modo Arcade con mapa estilizado de Arica y ruta dinámica" />
      <br /><sub><b>Modo Arcade · Historia</b> · Mapa real estilizado de Arica con ruta dinámica hasta <b>El Morro</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/seleccion-locura.jpg" alt="Selección de Caída Libre Locura hasta 6 jugadores" />
      <br /><sub><b>Selección Locura (Caída Libre)</b> · De 2 a 6 luchadores, Equipos, Objetos chilenos y 9 mapas</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/caida-libre.jpg" alt="Caída Libre multijugador sobre Isla del Morro" />
      <br /><sub><b>Caída Libre en acción</b> · Plataformas, porcentaje de daño sin marco y <i>El Completo</i> volador</sub>
    </td>
  </tr>
</table>

---

## Plantel de luchadores

Los siete luchadores cuentan con **1572 poses en 205 animaciones**, estaturas reales diferenciadas, especial de comando único (`↓ ↘ → + puño`) y cinemática de **Súper** al 100 % de energía (`O`).

<table>
  <thead>
    <tr>
      <th>Retrato</th>
      <th>Luchador</th>
      <th>Estatura y estilo</th>
      <th>Especial de comando</th>
      <th>Súper cinemático (<code>O</code>)</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><img src="public/assets/menu/tilin-3d.webp" alt="Tilin" width="76" /></td>
      <td><b>Tilin</b><br /><sub>Catedral San Marcos</sub></td>
      <td>167 cm · Ágil y equilibrada</td>
      <td><i>Paso veloz</i></td>
      <td><b>Canto resonante</b>: onda sónica inicial que desata 7 impactos musicales (60 daño).</td>
    </tr>
    <tr>
      <td align="center"><img src="public/assets/menu/cesar-3d-v2.webp" alt="César" width="76" /></td>
      <td><b>César</b><br /><sub>Playa Chinchorro</sub></td>
      <td>183 cm · Pesado (125 HP, +20 % daño)</td>
      <td><i>Pisotón sísmico</i></td>
      <td><b>Furia del i30</b>: agarre cercano, lanzamiento, atropello con su Hyundai i30 y vuelta con Monster.</td>
    </tr>
    <tr>
      <td align="center"><img src="public/assets/characters/joako/portrait.webp" alt="Joako" width="76" /></td>
      <td><b>Joako</b><br /><sub>Muelle de Pescadores</sub></td>
      <td>181 cm · Veloz y ofensivo</td>
      <td><i>Disparo rápido</i></td>
      <td><b>Cancha y construcción</b>: pelotazo, construye muro y escalera en vivo y remata desde lo alto.</td>
    </tr>
    <tr>
      <td align="center"><img src="public/assets/characters/jorell-unified/portrait.webp" alt="Jorell" width="76" /></td>
      <td><b>Jorell</b><br /><sub>Estación Arica–La Paz</sub></td>
      <td>182 cm · Equilibrado técnico</td>
      <td><i>Palma de ki</i></td>
      <td><b>Despertar Saiyajin</b>: golpe al estómago, teletransporte, transformación dorada y Kamehameha.</td>
    </tr>
    <tr>
      <td align="center"><img src="public/assets/characters/tata-unified/portrait.webp" alt="Tata" width="76" /></td>
      <td><b>Tata</b><br /><sub>Desembocadura San José</sub></td>
      <td>165 cm · Resistente (110 HP)</td>
      <td><i>Embestida firme</i></td>
      <td><b>Brindis a pedales</b>: brindis con cerveza, monta su bicicleta, arrolla al rival y celebra (60 daño).</td>
    </tr>
    <tr>
      <td align="center"><img src="public/assets/characters/pai-unified/portrait.webp" alt="Pai" width="76" /></td>
      <td><b>Pai</b><br /><sub>Arena Urbana Nocturna</sub></td>
      <td>170 cm · Versátil ágil</td>
      <td><i>Barrida veloz</i></td>
      <td><b>Barrida blindada</b>: barrida baja que convoca un tanque blindado con disparo explosivo (62 daño).</td>
    </tr>
    <tr>
      <td align="center"><img src="public/assets/characters/mai-unified/portrait.webp" alt="Mai" width="76" /></td>
      <td><b>Mai</b><br /><sub>Templo Antiguo</sub></td>
      <td>180 cm · Alcance y control</td>
      <td><i>Escobazo ascendente</i></td>
      <td><b>Barrida impecable</b>: lanzamiento de sartén y cadena de barridos con remate ascendente (60 daño).</td>
    </tr>
  </tbody>
</table>

---

## Refuerzos en combate

Cada luchador elige un **Refuerzo** con enfriamiento propio que se invoca durante el combate clásico (`H` para J1, `Num 9` / `−` para J2):

<table>
  <tr>
    <td align="center" width="33%">
      <img src="public/assets/assists/polar-icon.webp" alt="Polar" width="92" />
      <br /><b>Polar</b> · <code>7,5 s</code>
      <br /><sub><b>Salto dirigido</b>: salta directo sobre el rival más cercano para cortar su avance.</sub>
    </td>
    <td align="center" width="33%">
      <img src="public/assets/assists/toffe-icon.webp" alt="Toffe" width="92" />
      <br /><b>Toffe</b> · <code>8,5 s</code>
      <br /><sub><b>Ladrido en zona</b>: onda expansiva alrededor del luchador que frena la presión.</sub>
    </td>
    <td align="center" width="33%">
      <img src="public/assets/assists/paton-icon.webp" alt="Patón" width="92" />
      <br /><b>Patón</b> · <code>8,0 s</code>
      <br /><sub><b>Embestida lineal</b>: cruza rápido en línea recta empujando al rival.</sub>
    </td>
  </tr>
</table>

- **Choque de Refuerzos:** si ambos jugadores invocan su refuerzo al mismo tiempo y colisionan en pantalla, **chocan y se anulan** con efecto de impacto.
- **Rompe-combo defensivo:** pulsar Refuerzo mientras recibes un combo consume el enfriamiento para liberar un estallido defensivo y recuperar espacio.

---

## Escenarios de Arica

El **Circuito de Arica** conecta los 6 sectores costeros dentro del mismo combate: un golpe fuerte o barrido hacia el borde te traslada al sector vecino. Además incluye 3 arenas originales (*Arena Urbana Nocturna*, *Templo Antiguo* y *Azotea de Rascacielos*).

<table>
  <tr>
    <td align="center" width="33%">
      <img src="public/assets/stages/arica/morro.webp" alt="Costanera del Morro" />
      <br /><sub><b>Costanera del Morro</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="public/assets/stages/arica/chinchorro.webp" alt="Playa Chinchorro" />
      <br /><sub><b>Playa Chinchorro</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="public/assets/stages/arica/catedral.webp" alt="Catedral San Marcos" />
      <br /><sub><b>Catedral San Marcos</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="public/assets/stages/arica/muelle.webp" alt="Muelle de pescadores" />
      <br /><sub><b>Muelle de pescadores</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="public/assets/stages/arica/estacion.webp" alt="Estación Arica–La Paz" />
      <br /><sub><b>Estación Arica–La Paz</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="public/assets/stages/arica/san-jose.webp" alt="Desembocadura del San José" />
      <br /><sub><b>Desembocadura del San José</b></sub>
    </td>
  </tr>
</table>

---

## Modos de juego y mecánicas destacadas

### Combate Clásico (`Elegir modo → Clásico`)
- **1v1 contra CPU (Fácil / Normal / Difícil), Jugador 2 local o Práctica** al mejor de 3 rounds de 99 s.
- **Guardia Justa (Parry):** bloquear con `L` dentro de los 110 ms previos al impacto anula el daño raspado, otorga +15 de energía y abre ventana de contraataque.
- **Combos, agarres y objetos del escenario:** cancela golpes suaves en fuertes (`J → K`, `J → U → I`), recoge boyas/pelotas/cajones con `J + U`, o conecta especiales de comando (`↓ ↘ → + puño`).
- **Repetición K.O. en cámara lenta**, **Selector Jukebox** de pista por partida y **Torneo local de 4 u 8 llaves** directo desde la barra superior.
- **Herramientas de Práctica:** visor de entradas (12 inputs con duración en frames), datos de frames (inicio/activo/recuperación/ventaja), recuperación automática de vida y **retos de combo** interactivos por luchador.

### Modo Arcade · Historia y Supervivencia (`Modo Arcade`)
- **Mapa ilustrado real de Arica** con ruta dinámica: cada luchador defiende su sector y al elegir personaje se arma automáticamente el recorrido de 8 combates (6 rivales, duelo **Espejo** en tu sector y **¡Jefe Final!** en la cima de **El Morro de Arica**).
- Cambia **color** (Original, Amatista, Menta, Coral) haciendo clic sobre tu luchador y **Refuerzo** haciendo clic sobre su medallón pincelado.
- Incluye **Modo Supervivencia** (`M`): racha infinita de dificultad creciente con récord guardado en **Estadísticas**.

### Locura · Caída Libre (`Elegir modo → Locura`)
- Pelea de plataformas de **2 a 6 luchadores** (Todos contra Todos o **2 Equipos Azul vs Rojo**) en **9 mapas** (*Isla del Morro*, *Playa Chinchorro*, *Plaza de la Catedral*, *Muelle de Pescadores*, *Templo Antiguo*, *Azotea de Rascacielos*, *Cuevas de Anzota*, *Viaducto de Lluta* y *Salar de Surire*).
- **Daño en porcentaje (`%`)** con contadores inferiores limpios sin marco, agarre de bordes (*ledge grab*), salto de recuperación aérea (`O`) y **objetos chilenos**:
  - **El Completo Italiano volador:** al romperlo otorga carga inmediata de **Súper**.
  - **Empanada de pino** (`−25 %`), **Monster** (`+25 %` velocidad), **Merkén** (`+25 %` daño), **Bolsa de la feria**, **Olla de porotos**, **Trompo chúcaro** y apariciones de **Polar, Toffe y Patón**.

### Multijugador En red (P2P gratuito o LAN sin internet)
- **Desde itch.io / GitHub Pages (WebRTC P2P):** crea una sala desde **En red**, comparte el enlace `?room=XXXX` o el código de 4 letras y juega sin servidor externo (2 personas en Clásico, hasta 6 en Caída Libre).
- **Sin internet en la misma Wi-Fi (`npm run lan`):** compila y abre el servidor local en `http://<tu-ip>:3030`; las salas aparecen automáticamente para cualquier PC o celular en la red.

### Celular y PWA sin conexión
- Pantalla horizontal con **joystick virtual analógico 360°** (doble toque para dash), botón **SP** dorado al llenarse la energía y ajustes táctiles en **Configuración → Táctil y calidad** (tamaño, opacidad, modo zurdo, joystick flotante, vibración y calidad *Rendimiento / Alta*).
- Instalable como app (PWA) para jugar sin conexión contra la CPU.

---

## Controles

| Acción | Jugador 1 | Jugador 2 | Mando |
| --- | --- | --- | --- |
| Moverse | `A` / `D` *(o `←` / `→` solo)* | `←` / `→` | Cruceta / Stick |
| Saltar / doble salto | `W` *(o `↑` solo)* | `↑` | Arriba |
| Agacharse / bajar plataforma | `S` *(o `↓` solo)* | `↓` | Abajo |
| Puño suave / fuerte | `J` / `K` | `Insert` / `Inicio` · `Num 4` / `5` | `X` / `Y` |
| Patada suave / fuerte | `U` / `I` | `Supr` / `Fin` · `Num 1` / `2` | `A` / `B` |
| Bloquear / Guardia Justa | `L` | `AvPág` · `Num 3` | `RB` / `LT` |
| **Refuerzo / Rompe-combo** | **`H`** | **`Num 9` / `−`** | `LB` + botón |
| **Súper cinemático (100 %)** | **`O`** | **`RePág` · `Num 6`** | `RT` |
| Dash adelante / atrás | `Espacio` *(o doble toque)* | `Retroceso` / `Num +` | `LB` |
| Agarre / objeto del escenario | `J + U` | `Insert + Supr` | `X + A` |
| Provocar | `P` | `Num 0` | `Back` |
| Pausa | `Esc` | `Esc` | `Start` |

> Todas las teclas de J1 y J2 se pueden personalizar en **Configuración → Teclas de J1 y J2**.
> Atajos generales: `M` silenciar música · `,` / `.` volumen · `F1` colisiones · `F2` cambiar escenario · `F11` pantalla completa.

---

## Instalación y comandos

Requiere **Node.js 22+** y `npm`.

```sh
npm ci
npm run dev
```

Abre `http://localhost:3000`. Para probar desde un celular en tu misma Wi-Fi:

```sh
npm run dev -- --host
```

### Compilar, probar y empaquetar para itch.io

```sh
npm run check       # Verificación de tipos TypeScript
npm run lint        # ESLint + typescript-eslint
npm test            # Suite E2E en Chromium con Playwright
npm run build       # Compilación de producción en dist/
npm run lan         # Compila y levanta servidor local LAN (puerto 3030)
npm run pack:itch   # Compila con BASE_PATH=./ y crea release/fighter-family-itchio.zip
```

---

<details>
<summary><b>Detalles técnicos, balance, audio, CI y procedencia artística</b></summary>

### Arquitectura y pruebas
- **Motor:** Phaser 3 + TypeScript + Vite (`src/scenes/`, `src/combat/`, `src/characters/`, `src/ui/`, `src/net/`).
- **Efectos 3D sin motor externo:** planos con perspectiva (`Plane`), `postFX`, muestreo multipaso de retratos (`src/ui/selection/fighterFaces.ts`) y soporte completo para la preferencia del sistema *Reducir movimiento*.
- **Balance:** tabla completa de frames, ventajas y simulación 7×7 en [`docs/BALANCE.md`](docs/BALANCE.md).
- **Verificación visual adicional:**
  ```sh
  node scripts/inspect.mjs
  node scripts/inspect-sprites.mjs
  node scripts/inspect-sonic.mjs
  node scripts/inspect-arica.mjs
  node scripts/simulate-balance.mjs
  ```
- **Despliegue en subcarpeta / GitHub Pages:** compila con `BASE_PATH=/<repositorio>/ npm run build` (workflow manual incluido en `.github/workflows/pages.yml` e integración continua en `.github/workflows/ci.yml`).

### Música, audio y arte
- **Música:** *Cinturão de Elite* (menú) y *Hardline Beatdown* (combate), creadas con IA por Jorell, intercambiables desde **Configuración** o el **Jukebox** por pistas sintetizadas originales (`scripts/generate-music.mjs`).
- **Efectos y voces:** sonidos originales de golpes, interfaz, ítems chilenos, súpers y voces en `public/assets/audio/` regenerables mediante `scripts/generate-*.mjs`.
- **Tipografías:** Chivo, Anton y Black Ops One (licencia SIL OFL 1.1 en `public/assets/fonts/`).
- **Procedencia artística:** registros, prompts y referencias organizados en `art/` (`art/roster-unified/`, `art/arica/`, `art/super-unified/`, `art/cesar-drive/`, `art/cesar-menu-3d/`). Para añadir un luchador nuevo basta crear `public/assets/characters/<id>/manifest.json` y registrarlo en `src/config/roster.ts`.

</details>
