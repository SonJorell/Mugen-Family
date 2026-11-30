# Backlog — Mugen Family

Tickets pequeños (1–2 días). Origen: la lista de control del género de peleas de
Claude-Code-Game-Studios, contrastada con el código actual (noviembre 2026).
Estado: `[ ]` pendiente · `[~]` en curso · `[x]` terminado.

## MVP de mejoras de combate (prioridad alta)

### [x] PEL-01 · Combate al mejor de 3 rounds
- **Hoy:** `RoundSystem` ya cuenta `_round`, pero la partida termina tras un round
  (99 s, K.O. o tiempo).
- **Hacer:** `ROUNDS_TO_WIN: 2` en `gameConfig.ts`; al terminar un round, reiniciar vida y
  posiciones y empezar el siguiente; mostrar rounds ganados en el HUD; el empate no suma.
- **Terminado cuando:** una prueba Playwright gana 2 rounds y ve la pantalla de victoria;
  otra comprueba que un empate no da round a nadie.

### [x] PEL-02 · Búfer de entradas
- **Hoy:** `InputManager` usa `JustDown`; un golpe pulsado mientras termina el anterior se
  pierde.
- **Hacer:** guardar la última pulsación de ataque durante `INPUT_BUFFER_MS` (≈100 ms, en
  `gameConfig.ts`) y ejecutarla en cuanto el luchador pueda actuar.
- **Terminado cuando:** una prueba pulsa J durante la recuperación de K y el puño suave sale
  al terminar, una sola vez.

### [x] PEL-03 · Bloqueo con consecuencia (blockstun y empuje)
- **Hoy:** `Fighter.receiveHit` al bloquear solo resta 10 % de daño; no hay empuje ni
  aturdimiento de guardia, y un golpe fuerte bloqueado no deja al atacante expuesto.
- **Hacer:** agregar `blockstun` y `blockPushback` a `AttackDefinition`; el que bloquea retrocede
  y queda unos frames en guardia; los golpes fuertes quedan en desventaja al ser bloqueados.
- **Terminado cuando:** pruebas verifican el empuje y que tras bloquear un HEAVY_KICK el
  defensor puede golpear antes de que el atacante se recupere.
- **Hecho:** estado `BLOCKSTUN` (bloqueado, sigue protegiendo); golpes suaves −1/−2 frames y
  fuertes −10/−11 al ser bloqueados. Pruebas en `tests/block.spec.ts` con Tilin y César en
  ambos lados.

### [x] PEL-05 · Sensación de impacto (hitstop, sacudida y chispas)
- **Hacer:** congelar a ambos luchadores 50–120 ms al conectar según la fuerza del golpe;
  sacudida leve de cámara en golpes fuertes; chispas distintas para golpe y bloqueo. Valores
  en `GAME_CONFIG.HIT_FEEL`. Con *Reducir movimiento* no hay sacudida y las chispas no se mueven.
- **Terminado cuando:** pruebas verifican la congelación, que el reloj del round sigue corriendo,
  que el súper limpia el hitstop y que *Reducir movimiento* no sacude la cámara.
- **Hecho:** `FighterController.onImpact` → `FightScene` (hitstop) y `ui/ImpactEffects.ts`.
  Pruebas en `tests/hitfeel.spec.ts`.

### [x] PEL-12 · Lista de movimientos con técnicas y combos
- **Hacer:** la lista de la pausa muestra dash, agarre, ataques bajos y 3 o 4 combos de ejemplo
  por luchador.
- **Terminado cuando:** una prueba cambia de página con ← → y comprueba los combos con las teclas
  del jugador, y otra verifica que cada combo de ejemplo usa solo cancelaciones permitidas.
- **Hecho:** filas «Dash», «Agarre» y «Ataques bajos»; segunda página «Combos» con
  `config/combos.ts` (4 por luchador, genéricos para luchadores sin lista propia). Pruebas en
  `tests/movelist.spec.ts`.

### [x] FUN-09 · Combos de prueba en el modo práctica
- **Hacer:** lista corta de retos por luchador (los combos de `config/combos.ts`) en la pausa del
  modo práctica, que se marcan al lograrlos y se recuerdan en el navegador.
- **Terminado cuando:** una prueba completa un reto con entradas reales y lo ve marcado.
- **Hecho:** `systems/ComboTrials.ts` + tarjeta en vivo en `TrainingOverlay` (`RETOS DE COMBO` en la
  pausa de práctica, Tab cambia de reto, persistencia en `fighter-trials`, aviso «¡RETO COMPLETADO!»).
  Pruebas en `tests/training.spec.ts`.

### [x] PEL-11 · Agarre
- **Hacer:** puño suave + patada suave de cerca, rompe la guardia, se escapa pulsando lo mismo en
  una ventana corta; animaciones existentes.
- **Terminado cuando:** pruebas verifican el agarre a un rival que bloquea, la tolerancia entre
  botones, el fallo de lejos, que no se puede agarrar a un rival aturdido, el escape a tiempo y
  tarde, y la CPU.
- **Hecho:** `THROW` en `AttackDefinition.ts` (13 de daño, derriba); estado `GRABBED`;
  `GAME_CONFIG.GRAB` (60 ms entre botones, 250 ms para escapar); `throwChance` y `techChance` en
  la CPU. Pruebas en `tests/grab.spec.ts`.

### [x] PEL-10 · Sistema de combos completo
- **Hacer:** rutas de cancelación suave → suave (un paso) → fuerte → especial → súper solo al
  conectar; ataques agachado (el fuerte como barrido); ataques aéreos que enlazan al aterrizar;
  lanzador y juggle acotado; escalado de daño y tope; dash cancel; la CPU usa las rutas nuevas.
- **Terminado cuando:** pruebas verifican cada ruta, que no hay cancelación al fallar ni bucles de
  golpes suaves, el juggle con su límite, el escalado, el tope del 45 % con un intento de bucle
  infinito, el dash cancel y la CPU.
- **Hecho:** `cancelsInto` completo en `AttackDefinition.ts`; nuevos `CROUCH_LIGHT` (↓ + suave),
  `LAUNCHER` (↓ + puño fuerte), `SWEEP` (↓ + patada fuerte), `AIR_PUNCH` y `AIR_KICK`; estado
  `JUGGLED`; `GAME_CONFIG.COMBO` (2 golpes enteros, −15 % por golpe hasta 30 %, 8 golpes, 45 %)
  y `GAME_CONFIG.JUGGLE` (3 golpes en el aire, gravedad +35 % por golpe); dash cancel desde el
  puño fuerte y ataque desde el dash adelante tras 100 ms; `sweepChance` en la CPU. Pruebas en
  `tests/combos.spec.ts`.

### [x] PEL-09 · Dash y dash atrás
- **Hacer:** doble toque adelante/atrás, tecla de dash reasignable para J1 y J2, botón de mando y
  táctil; el dash atrás con invulnerabilidad inicial y recuperación castigable; la CPU lo usa.
- **Terminado cuando:** pruebas verifican el doble toque (y que caminar o el comando ↓ → + puño no
  lo disparan), la invulnerabilidad y el castigo, la tecla de ambos jugadores, el mando, el táctil
  y la CPU.
- **Hecho:** estado `DASHING` y `Fighter.dash`; `GAME_CONFIG.DASH` (ventana de doble toque,
  velocidad, duración, invulnerabilidad y recuperación); tecla DASH (Espacio / Retroceso o Num +)
  en Controles; LB en el mando (provocar pasa a Back); botón DS y doble toque en el táctil;
  `dashChance` y `backdashChance` por dificultad. Pruebas en `tests/dash.spec.ts` y
  `tests/touch.spec.ts`.
- **Fuera:** dash aéreo y carrera al mantener adelante (ver DECISIONES).

### [x] PEL-08 · Segundo especial con comando
- **Hacer:** ↓ ↘ → + puño, con tolerancia en `gameConfig`; un movimiento por luchador con
  animaciones existentes; la CPU también lo usa; en la lista de movimientos y en `BALANCE.md`.
- **Terminado cuando:** pruebas verifican el comando (y que uno lento no sale), el efecto de cada
  luchador, la cancelación desde un golpe suave, la CPU y el teclado real.
- **Hecho:** `COMMAND_MOVES` en `AttackDefinition.ts` (Tilin: «Paso veloz», avance con golpe con la
  animación DASH; César: «Pisotón sísmico», pisotón bajo que derriba con HEAVY_KICK);
  `FighterStats.commandMove`; detección en `PlayerFighter` con `GAME_CONFIG.COMMAND`;
  `commandChance` por dificultad. Pruebas en `tests/command.spec.ts`.

### [x] FUN-07 · Controles táctiles
- **Hacer:** botones en pantalla solo en dispositivos táctiles, sin tapar el HUD.
- **Terminado cuando:** una prueba con emulación táctil mueve, salta y ataca, incluso con dos dedos.
- **Hecho:** `ui/TouchControls.ts` (cruceta abajo a la izquierda; PS, PF, SP, KS, KF, BL abajo a la
  derecha; posiciones en `GAME_CONFIG.TOUCH`). Cada cuadro asigna cada dedo al botón que tiene
  debajo (se puede deslizar y usar varios a la vez). Una tecla los oculta y el siguiente toque los
  muestra; con ellos visibles se oculta el pie de teclas. Solo para el jugador 1. Pruebas en
  `tests/touch.spec.ts` (eventos táctiles reales de Chromium).

### [x] FUN-08 · Volumen de efectos y estadísticas guardadas
- **Hacer:** volumen propio para los efectos en Configuración; estadísticas en `localStorage`
  (victorias, derrotas, mejor combo, arcade completado) visibles desde el menú.
- **Terminado cuando:** pruebas verifican el volumen de efectos (sin afectar la música) y que los
  combates, el combo y el arcade quedan guardados y se ven en la pantalla.
- **Hecho:** «Volumen de efectos» en Configuración (`GameAudio.sfxVolume`); `systems/Stats.ts`
  (`fighter-stats`) y `StatsScene` (quinta opción del menú, Supr dos veces para borrar). Los
  combates de práctica no cuentan; los de dos jugadores van aparte. Pruebas en
  `tests/stats.spec.ts`.

### [x] PEL-07 · Locutor y frases de victoria
- **Hacer:** voces sintetizadas por script para «Round N», «¡Pelea!», «K.O.», «¡Tiempo!» y el
  veredicto, con volumen propio; frase de victoria por luchador al ganar el combate.
- **Terminado cuando:** pruebas verifican que suena cada línea en su momento, la frase del ganador
  y el volumen del locutor.
- **Hecho:** `scripts/generate-announcer.mjs` (sintetizador de formantes, sin grabaciones ni TTS)
  genera 13 WAV; `systems/Announcer.ts`; `RoundSystem` y `FightMessages` llaman al locutor;
  `victoryQuote` en `roster.ts`; «Volumen del locutor» en Configuración (`GameAudio` aplica el
  volumen por categoría en un solo lugar). Pruebas en `tests/announcer.spec.ts`.
  Desde el 2026-11-17 los WAV usan la voz «koku» con Deep Voice de Voicebox
  (`scripts/generate-announcer-koku.py`).

### [x] PEL-06 · Contador de combos y cancelación de golpes suaves
- **Hoy:** un golpe suave deja al atacante en −2: no existen combos.
- **Hacer:** `cancelsInto` en `AttackDefinition` (puño suave → patada suave, puño o patada
  fuertes; patada suave → fuertes), solo en el suelo y tras tocar al rival; contador «N HITS»
  con daño total mientras el rival sigue aturdido; la CPU encadena según su dificultad.
- **Terminado cuando:** pruebas verifican el combo de 2 y de 3 golpes (también con César), que
  no se cancela al fallar ni de fuerte a suave, que el contador desaparece y que la CPU Difícil
  encadena.
- **Hecho:** `systems/ComboTracker.ts`, `ui/ComboDisplay.ts`, `GAME_CONFIG.COMBO`,
  `comboChance` por dificultad. Pruebas en `tests/combo.spec.ts`.

### [x] PEL-04 · Lista de movimientos en la pausa
- **Hoy:** `PauseScene` no muestra controles.
- **Hacer:** opción "Movimientos" que lista teclas por luchador (leídas de `InputMapping.ts` y
  `roster.ts`, no escritas a mano).
- **Terminado cuando:** se abre desde la pausa con teclado, muestra el poder correcto de Tilin
  y de César y vuelve con Esc.
- **Hecho:** `MOVE_LIST` y `describeKeys` en `InputMapping.ts`; quinta opción de la pausa.
  Prueba en `tests/movelist.spec.ts`.

### [x] CAL-05 · Carga más rápida
- **Hoy:** el juego descarga 95,4 MB al arrancar (≈ 45 s a 20 Mbit/s); la barra de carga se
  reinicia entre fases y dice «MUGEN WEB FIGHTER».
- **Hacer:** pantalla de carga con progreso real y aligerar las imágenes que el juego carga, sin
  borrar los originales ni cambiar el recorte.
- **Terminado cuando:** se midió antes y después, el recorte de los 552 cuadros es idéntico y las
  pruebas pasan.
- **Hecho:** `ui/LoadingScreen.ts` (progreso por archivos en dos fases que solo avanza, qué se
  carga y un consejo); `scripts/convert-webp.py` genera `.webp` junto a 57 imágenes (80 → 18,9 MB);
  `scripts/measure-load.mjs` mide peso y tiempo. Resultado: 95,4 → 37,1 MB y 45,5 → 21,0 s hasta el
  menú a 20 Mbit/s. Pruebas en `tests/loading.spec.ts`.

## Audio

### [x] AUD-01 · Música del menú aportada
- **Hacer:** «Cinturão de Elite» (MP3 aportado por Jorell) como música del menú en bucle; el
  combate conserva su pista; selector «Música del menú» en Configuración; carga en segundo plano.
- **Terminado cuando:** pruebas verifican que suena en el menú en bucle, respeta volumen y M, el
  combate usa su pista y el selector cambia y se recuerda.
- **Hecho:** `GAME_CONFIG.MENU_MUSIC` (bucle 0,09–174,9 s, sin los silencios de los extremos);
  `GameAudio` la carga tras abrir el menú y la reproduce con un marcador en bucle; si falla, suena
  la pista original. Créditos con la nota de licencia. Pruebas en `tests/menu-music.spec.ts`.
- **Pendiente:** confirmar la licencia de la canción antes de publicar el juego.

## Funcionalidades nuevas

### [x] FUN-01 · Dificultad de la CPU
- **Hoy:** `ComputerOpponent` rota los 4 golpes en orden fijo, bloquea 1 de cada 3 y no se
  agacha ni responde a saltos.
- **Hacer:** niveles Fácil / Normal / Difícil (tiempos de reacción, probabilidad de bloqueo,
  anti-aéreo) en datos de `gameConfig.ts`; selector en la selección de luchadores; algo de azar.
- **Terminado cuando:** cada nivel se elige con teclado y una prueba verifica que Difícil
  bloquea más que Fácil en el mismo escenario.
- **Hecho:** `GAME_CONFIG.CPU_DIFFICULTY` (reacción, bloqueo, pausa entre ataques, anti-aéreo,
  castigo, saltos y pesos de golpes); tecla X o botón «CPU: …» en la selección; semilla
  inyectable (`cpuSeed`) para pruebas en `utils/Random.ts`. Pruebas en `tests/difficulty.spec.ts`.

### [x] FUN-02 · Dos jugadores locales (teclado compartido y gamepad)
- **Hacer:** segundo juego de teclas y soporte de mando con el plugin de gamepad de Phaser;
  modo "Jugador 2" en el selector.
- **Terminado cuando:** dos jugadores pelean un combate completo; prueba con entradas simuladas.
- **Hecho:** modo `versus` («Rival: Jugador 2» en la selección: CPU → Práctica → Jugador 2).
  J1: WASD + J K U I L O P (las flechas solo cuando juega solo). J2: flechas + Insert/Inicio/
  Supr/Fin/RePág/AvPág o teclado numérico. Mandos con el plugin de Phaser (mando 1 → J1,
  mando 2 → J2; Start pausa). HUD, carteles, pie de controles y lista de movimientos muestran
  ambos jugadores. `input/Bindings.ts` concentra las teclas por jugador. Pruebas en
  `tests/versus.spec.ts` (teclado real y mandos simulados).

### [x] FUN-03 · Reasignar teclas en Configuración
- **Hacer:** fila "Controles" en `SettingsScene`; guardar en `localStorage`; botón restaurar.
- **Terminado cuando:** una tecla cambiada funciona en combate y persiste al recargar.
- **Hecho:** fila «Teclas de J1 y J2» en Configuración → `ControlsScene` (pestañas J1/J2, Enter
  y pulsar la tecla nueva). Rechaza teclas reservadas y repetidas en cualquiera de los dos
  jugadores; guarda en `localStorage` (`fighter-keys`); «Restaurar valores» vuelve a las de
  fábrica. Pruebas en `tests/controls.spec.ts`.

### [x] FUN-04 · Modo arcade
- **Hacer:** escalera contra cada rival del plantel con dificultad creciente y pantalla final
  por luchador.
- **Terminado cuando:** se puede completar la escalera y ver el final.
- **Hecho:** opción «Modo arcade» en el menú; `config/arcade.ts` arma la escalera (cada rival,
  espejo y jefe final; Fácil → Normal → Difícil; escenarios en orden); `ArcadeScene` (elegir,
  escalera, continuar, final por luchador) y `CreditsScene` con la procedencia de `art/` y
  `scripts/`. Continuaciones ilimitadas y contadas. Pruebas en `tests/arcade.spec.ts`.

### [x] FUN-05 · Modo entrenamiento mejorado
- **Hacer:** visor de entradas, datos de frames del último golpe y vida que se recupera.
- **Terminado cuando:** las tres opciones se activan desde la pausa del modo práctica.
- **Hecho:** tres filas nuevas en la pausa, solo en modo práctica: visor de entradas (últimas 12,
  con su duración en frames), datos de frames del último golpe (inicio, activo, recuperación y
  ventaja al golpear y al bloquear) y vida que se recupera 1 s después de terminar el combo.
  Se conservan al reiniciar. `ui/TrainingOverlay.ts`, `GAME_CONFIG.TRAINING`. Pruebas en
  `tests/training.spec.ts`.

### [~] FUN-06 · Publicación web
- **Hacer:** script de despliegue de `dist/` a itch.io o GitHub Pages (ruta base de Vite).
- **Terminado cuando:** el juego abre desde un link público.
- **En curso:** build preparado (`BASE_PATH` en Vite y `loader.baseURL` en Phaser, probado servido
  bajo `/Mugen-Family/` sin errores 404) y flujo manual `.github/workflows/pages.yml`. Falta que
  Jorell active Pages y lo ejecute; no se publicó nada.
- **Revisado el 2026-11-28 (rama `feature/movil`):** `pages.yml` sirve tal cual para el build actual:
  compilado con `BASE_PATH=/Mugen-Family/`, `index.html` apunta a `/Mugen-Family/…`, se copian
  `sw.js`, `manifest.webmanifest` e íconos, y `precache.json` lista 79 archivos. `tests/pwa.spec.ts`
  sirve ese mismo build bajo `/Mugen-Family/`, instala el service worker y juega sin conexión.
- **Falta antes de publicar (no se activó Pages ni se ejecutó el flujo):**
  1. ~~Licencias~~: Edo SZ se reemplazó por Black Ops One (CAL-07); la música del menú y del combate
     la creó Jorell con IA y se queda (decisión del 2026-11-28).
  2. ~~Integrar la rama~~: `feature/movil` se integró en `main`.
  3. Settings → Pages → Source: GitHub Actions y ejecutar «Publicar en GitHub Pages».

## Celular (MOB)

### [x] MOB-02 · Orientación y pantalla completa
- **Hacer:** en vertical en un dispositivo táctil, aviso «Gira el teléfono» (y pausa si hay pelea);
  pantalla completa que en Android intenta fijar la orientación horizontal; `viewport-fit=cover` y
  márgenes `env(safe-area-inset-*)`; sin zoom con doble toque ni gestos de desplazamiento.
- **Terminado cuando:** una prueba con emulación móvil en vertical y horizontal ve el aviso, la pausa
  y que la página no hace zoom.
- **Hecho:** `systems/MobileShell.ts` (aviso en el DOM de `index.html`, `orientationBlocked()` que
  `FightScene` consulta cada cuadro para abrir la pausa; al entrar en pantalla completa, desde
  Configuración, F11 o el botón del aviso, llama a `screen.orientation.lock('landscape')` con
  try/catch). `touch-action: none`, `overscroll-behavior: none`, `user-scalable=no` y bloqueo de
  gestos de iOS. Pruebas en `tests/mobile-orientation.spec.ts`.

### [x] MOB-03 · Menús táctiles
- **Hacer:** que menú, selección, pausa, configuración, controles y arcade se usen solo con toques,
  con zonas de toque de ~44 px CSS; botón de pausa táctil en la pelea; audio que se desbloquea con
  el primer toque (iOS).
- **Terminado cuando:** una prueba en emulación móvil va de menú → selección → pelea → pausa →
  reiniciar solo con toques, y otra mide cada zona tocable de cada pantalla.
- **Hecho:** `GAME_CONFIG.TOUCH.MIN_TARGET` (72 unidades del lienzo ≈ 44 px CSS en un teléfono de
  430 px de alto en horizontal, 41 px en uno de 412). En pantallas táctiles: filas del menú, caras y
  botones de la selección, botones del arcade y de estadísticas, pestañas y botones de Controles y
  filas de la pausa crecen a ese tamaño (en práctica, las herramientas pasan a una segunda columna);
  la lista de movimientos tiene botones para cambiar de página y cerrar; la pelea muestra un botón
  «II» de 72 × 72. Configuración se reorganizó en pestañas con filas altas y botones − / + cuadrados
  (en todos los dispositivos; las flechas siguen recorriendo todas las filas en el mismo orden).
  El arcade ganó botones «Menú», «Cambiar color» y «Ver créditos», que antes solo existían como
  teclas. Botón de pantalla completa en la portada en táctil. El audio lo desbloquea Phaser en el
  primer toque y `MobileShell` lo reanuda si iOS lo suspende. Excepción: las filas de teclas de
  Controles siguen pequeñas porque solo sirven con teclado. Pruebas en `tests/mobile-menus.spec.ts`.

### [x] MOB-04 · Ajustes de los controles táctiles
- **Hacer:** en Configuración, tamaño (80 / 100 / 120 %), opacidad y modo zurdo de los botones en
  pantalla, guardados en `localStorage`; vibración corta al conectar o recibir golpes con
  `navigator.vibrate`, con opción para desactivarla. Valores en `GAME_CONFIG.TOUCH`.
- **Terminado cuando:** una prueba cambia las opciones con toques y ve que persisten al recargar.
- **Hecho:** pestaña «Táctil» en Configuración; `systems/DeviceSettings.ts` (clave `fighter-device`,
  valores fuera de rango vuelven al permitido más cercano); `touchLayout()` en `ui/TouchControls.ts`
  escala cada grupo (cruceta y ataques) alrededor de su centro, lo devuelve a la pantalla y lo
  refleja en modo zurdo. Vibración solo para el jugador 1 en pantallas táctiles
  (`TOUCH.VIBRATE_MS`: 18 ms al golpear, 8 al ser bloqueado, 40 al recibir); en iOS no existe
  `navigator.vibrate` y la fila lo indica. Pruebas en `tests/mobile-touch-settings.spec.ts`
  (incluye un golpe real que vibra y deja de vibrar con la opción apagada).

### [x] MOB-05 · Calidad «Alta» / «Rendimiento»
- **Hacer:** opción en Configuración (por defecto «Rendimiento» en pantallas táctiles) que desactiva
  atmósfera, partículas y efectos caros sin romper el arte; medir fps antes y después.
- **Terminado cuando:** pruebas verifican el valor por defecto en táctil y en escritorio, que el
  cambio se guarda y que la pelea usa los efectos de cada calidad.
- **Hecho:** fila «Calidad gráfica» (pestaña «Táctil y calidad»), guardada en `fighter-device` solo
  si el jugador la cambia. «Rendimiento»: chispas simples (`ImpactEffects`) en lugar de las
  simuladas de pixelfx, sin motas flotantes, paisaje de Arica quieto (dibujado una vez, como con
  movimiento reducido), 8 brasas en la portada en lugar de 92, sin barridos de brillo por shader y
  sin el video de fondo de la selección (7 MB menos que descargar). Escenarios, luchadores, HUD y
  súper no cambian. `GAME_CONFIG.QUALITY`, `performanceMode()` en `systems/DeviceSettings.ts`.
  Medición: `scripts/measure-fps.mjs` (ventana 915 × 412 con emulación táctil, CPU contra CPU en
  la Costanera, Chromium sin GPU, 12 s): con la CPU frenada ×4, «Alta» 20,6 fps (95 % de los
  cuadros en ≤ 66,7 ms) y «Rendimiento» 25,1 fps (≤ 50,1 ms), +22 %; sin freno, 26,1 → 33,5 fps
  (+28 %). Son números relativos de esta máquina sin GPU (WebGL por software); un teléfono real
  con GPU da cifras absolutas más altas.
  Pruebas en `tests/mobile-quality.spec.ts`.

### [x] MOB-01 · Carga por luchador
- **Hacer:** que al inicio solo se cargue lo necesario para menú, interfaz y selección, y que los
  sprites, el súper y el audio de cada luchador se carguen al elegirlo (con `LoadingScreen`).
- **Terminado cuando:** pruebas ven que el menú no descarga animaciones de combate y que cada
  luchador pelea con su súper tras cargarlo; medición antes y después con `scripts/measure-load.mjs`.
- **Hecho:** `PreloadScene` carga manifiestos, escenarios, ilustraciones, sonidos de interfaz, voz del
  locutor y solo la animación IDLE de cada luchador (la usa la pantalla «Combate listo»).
  `FightScene.preload()` llama a `preloadFighters()` (`ui/FighterLoading.ts`), que encola lo que
  falte de los dos luchadores (`queueFightAssets` en `config/characters.ts`: animaciones, retrato
  del súper, archivos de cada súper en `SPECIAL_ASSETS` y la música de combate) y muestra la
  pantalla de carga, que se retira antes de `create()`; una revancha no descarga nada. La galería
  hace lo mismo con su luchador y se reinicia al cambiar a uno sin descargar.
  Medición en servidor de desarrollo, caché fría (3 corridas, mediana / 1 corrida a 20 Mbit/s):
  | | Antes | Después |
  | --- | --- | --- |
  | Descargado hasta el menú (20 Mbit/s) | 54,6 MB | 9,3 MB |
  | Hasta el menú, sin límite | 6,0 s | 1,6 s |
  | Hasta el menú, 20 Mbit/s | 28,6 s | 9,0 s |
  | Primera pelea Tilin / César, sin límite | 1,3 s / 2,0 s | 2,0 s / 3,2 s |
  | Primera pelea Tilin / César, 20 Mbit/s | 1,3 s / 1,9 s | 5,6 s / 9,3 s |
  El costo se mueve a la primera pelea de cada luchador (solo se bajan los dos elegidos, ~3–7 MB
  cada uno) y desaparece en las siguientes. Pruebas en `tests/fighter-loading.spec.ts`;
  `tests/loading.spec.ts` y `tests/mai.spec.ts` se adaptaron a la carga bajo demanda.

### [x] MOB-06 · App instalable (PWA) y juego sin conexión
- **Hacer:** `manifest.webmanifest` con nombre, íconos (desde arte de `public/assets/menu`),
  `display: fullscreen` y `orientation: landscape`; service worker que guarde los recursos para
  jugar contra la CPU sin conexión, compatible con `BASE_PATH` de GitHub Pages. Sin dependencias
  pesadas.
- **Terminado cuando:** una prueba compila el juego bajo `/Mugen-Family/`, lo abre, pelea, corta la
  conexión, recarga y vuelve a pelear.
- **Hecho:** `public/manifest.webmanifest` (rutas relativas), íconos en `public/icons/`
  (`scripts/generate-pwa-icons.py`, procedencia en `art/pwa/`), `public/sw.js` sin dependencias y
  un plugin de 40 líneas en `vite.config.ts` que escribe `dist/precache.json` (página, bundles,
  íconos, fuentes, escenarios, ilustraciones del menú, sonidos de interfaz y locutor, música de
  combate original e IDLE de cada luchador: 86 archivos, ~14 MB). Las animaciones y súpers de cada
  luchador se guardan la primera vez que pelea (stale-while-revalidate), así que se puede jugar sin
  conexión con los luchadores ya usados. El worker se registra solo en el build. Fuera de línea
  faltan las canciones MP3 (el juego usa la música original) y el video de la selección. Pruebas en
  `tests/pwa.spec.ts`.

### [x] AUD-02 · Voz de Tilin
- **Hacer:** gritos y frases de Tilin con su voz de Voicebox (perfil «TILIN»): golpe suave, fuerte y
  patada (2–3 variantes alternadas), recibir golpe, derribo, provocación, canto sónico, súper
  «Canto resonante», inicio de round, victoria y derrota. Frases como datos; una voz a la vez por
  luchador; carga con el luchador (MOB-01).
- **Terminado cuando:** una prueba Playwright ve cada evento reproducir su línea con Tilin, y que
  César no usa esas líneas.
- **Hecho:** guion en `src/config/voices/tilin.json` (21 líneas), `FIGHTER_VOICES` y
  `attackVoiceEvent()` en `config/voices.ts`, `systems/FighterVoice.ts` (alterna variantes, corta la
  línea anterior del mismo luchador, volumen de efectos). Ganchos en `Fighter` (ataques, golpe
  recibido, derribo, onda), `PlayerFighter` (provocación), `SuperMove` (súper), `RoundSystem.onIntro`
  (round, 1 s después del locutor) y el final del combate (2,7 s después del veredicto). Los WAV
  (`public/assets/characters/tilin/voice/`) se descargan con la primera pelea de Tilin. Script
  `scripts/generate-tilin-voice.py`, procedencia en `art/tilin-voice/`. Pruebas en
  `tests/tilin-voice.spec.ts`. **Pendiente:** que Jorell escuche las voces antes de integrar.

### [x] FUN-10 · Modo «Caída Libre» (pelea de plataformas, hasta 6)
- **Hacer:** un modo propio del género de peleas de plataformas (sin nombres, personajes, escenarios
  ni interfaz de otros juegos): daño en %, retroceso que crece con el % y el peso, islas con bordes y
  plataformas atravesables, zonas de expulsión, vidas (1–5) y reaparición invulnerable, recuperación,
  cámara con zoom, de 2 a 6 luchadores todos contra todos, varios mapas, CPU que vuelve al escenario,
  humanos con teclado, mandos y táctil.
- **Terminado cuando:** pruebas Playwright verifican el %, el retroceso, la expulsión, la
  reaparición, el ganador, la vuelta de la CPU en cada mapa, peleas de 6, mandos extra, el alcance
  de las plataformas y el HUD de 6 en emulación móvil.
- **Hecho:** escena propia `CaidaLibreScene` para 2–6 luchadores (la pelea clásica 1 contra 1 no se
  toca). En la selección: «Combate: Caída Libre» (C), «Vidas» (V), «Mapa» (B) y «Jugadores» (N); no
  se elige escenario. Puestos: J1 (teclado, primer mando y táctil), J2 (teclado de J2 y segundo
  mando) en «2 jugadores», un mando extra conectado se suma como J3 o J4, y el resto es CPU (o
  muñecos en práctica); los rivales extra salen del plantel. Tres mapas como datos en
  `GAME_CONFIG.PLATFORM.MAPS`: «Isla del Morro», «Playa Chinchorro» (isla central y dos islotes con
  vacío entre ellos) y «Plaza de la Catedral» (escalera de plataformas); ningún escalón supera
  `PLATFORM_REACH` (190 px) y el doble salto más débil (César) sube 225 px. `PlatformWorld`
  (geometría), `PlatformMatch` (vidas de N luchadores, reaparición, puntaje), `PlatformArena`
  (fondo, islas, cámara que encuadra a todos, segunda cámara sin zoom para la interfaz, tarjetas
  de % y vidas, etiqueta J1/J2/CPU sobre cada uno y flecha en el borde para quien sale de cámara).
  Todos los luchadores se descargan antes de empezar, con la pantalla de carga. La CPU ataca al
  rival más cercano o más dañado, vuelve a tierra firme con el doble salto y la recuperación y no
  persigue al rival al vacío. Sin súper en este modo (el especial es la recuperación). La pausa
  sirve para ambas escenas (`PauseScene` recibe `from`). Pruebas en `tests/caida-libre.spec.ts`.
  FPS (`CAIDA=2|6 node scripts/measure-fps.mjs`, ventana de teléfono, CPU ×4, sin GPU): con 2
  luchadores 32,6 → 37,2 fps («Alta» → «Rendimiento»); con 6, 18,8 → 29,2 fps.
- **Trabajo futuro:** más de 6 jugadores, dificultad por puesto de CPU y re-grabación con voces
  reales de Voicebox para los 6 luchadores restantes (ya tienen guiones y voces provisionales).
  *(Ya hechos en iteraciones posteriores: objetos El Completo/Empanada/Energética, 6 mapas con
  plataformas móviles, agarre de borde, selector de puestos y colores, modo 2 Equipos, HUD
  inferior sin marco y avisos compactos, y tiempo límite elegible).*

### [x] CAL-04 · Limpiar versiones viejas de sprites
- **Hoy:** en `public/assets/characters` conviven `tilin`, `tilin-v2`, `tilin-v3`, `cesar` y
  `cesar-v2`.
- **Hacer:** verificar qué carga cada `manifest.json` y mover lo no usado fuera de `public/`.
- **Terminado cuando:** el build pesa menos y todas las pruebas pasan.
- **Hecho:** las carpetas `-v2`/`-v3` ya no estaban en `public/` al retomar el ticket. Un inventario
  nuevo (manifiestos más toda ruta, nombre o clave citada en `src/`, `index.html`, `sw.js` y
  `vite.config.ts`, revisando a mano las rutas armadas por código como `audio/${key}.wav`) encontró
  17 archivos que nada pide: `effects/tilin-reaction/`, `effects/cesar-drive-fluid/`,
  `super-unified/cesar-boarding.webp`, `effects/tilin-super-canto.webp` y las fuentes Bebas Neue,
  Rajdhani y Teko con sus licencias. Se movieron (no se borraron) a `art/legacy-public/`, con la
  misma ruta y un README. `dist/` pasa de 80,4 a 75,0 MB. Build, tipos, lint y la suite completa
  de Playwright pasan.


### [x] CAL-01 · Linter y formato
- Agregar ESLint (typescript-eslint) y un script `npm run lint`; corregir lo que marque.
- **Terminado cuando:** `npm run lint` pasa sin errores.
- **Hecho:** `eslint.config.js` (flat config, reglas recomendadas de ESLint y typescript-eslint;
  `any` permitido solo en pruebas). Se corrigieron 8 importaciones y parámetros sin uso.

### [x] CAL-02 · Revisión de balance Tilin vs César
- Tabla con daño por golpe × `damage`, frames × `attackSpeed`, vida y alcance de cada uno;
  calcular cuántos golpes de cada tipo necesita cada luchador para ganar.
- **Terminado cuando:** la tabla está en `docs/BALANCE.md` y los ajustes acordados están en
  `roster.ts` / `AttackDefinition.ts`.
- **Hecho:** `docs/BALANCE.md` (atributos, frames, ventajas, golpes y combos para ganar) y
  `scripts/simulate-balance.mjs` (CPU contra CPU con semillas). César ganaba el 59 %; su daño
  bajó de 1.3 a 1.2 y queda 47 % – 53 %. Motivo en `docs/DECISIONES.md`.

### [x] CAL-03 · Registro de decisiones
- Crear `docs/DECISIONES.md` con las decisiones ya tomadas (Phaser 3, sprites con chroma key,
  plantel por manifiesto, audio sintetizado).
- **Hecho:** `docs/DECISIONES.md` con las decisiones previas y las de esta etapa; README al día;
  `CHANGELOG.md`; versión 0.2.0.

### [x] CAL-07 · Recursos con licencia libre para publicar
- **Hacer:** reemplazar la fuente Edo SZ, cuya licencia de redistribución no está confirmada, por una
  libre, sacarla del build sin borrarla, y dar en los créditos la procedencia de cada recurso.
- **Terminado cuando:** la fuente no está en `dist/`, los créditos dan la licencia o procedencia de
  cada recurso y las pruebas de música y tipografías pasan.
- **Hecho:** `FONT_NAME` y `FONT_IMPACT` usan Black Ops One (SIL OFL 1.1); `edosz.ttf` pasó a
  `art/legacy-public/assets/fonts/`. Créditos con «Tipografías» (Chivo, Anton, Black Ops One, OFL) y
  la música marcada como creada con IA por Jorell. La música del menú se reemplazó un momento por la
  pista original y volvió a «Cinturão de Elite» cuando Jorell aclaró que ambas canciones las hizo
  con IA. Pruebas en `tests/menu-music.spec.ts`.

## Trabajo futuro (no MVP)

- Más luchadores (la escalera arcade y el balance se adaptan solos).
- Voces reales grabadas con Voicebox para César, Joako, Jorell, Tata, Pai y Mai (hoy usan voces provisionales).
- Multijugador por internet con rollback netcode dedicado (ya existe red local `npm run lan` y WebRTC P2P gratuito en itch.io).
- Replay ligero de combates (grabación de semillas + entradas) y modo espectador.
