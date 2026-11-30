# Registro de decisiones — Fighter Family

Formato: fecha · contexto · decisión · motivo. Las más recientes van al final.

## Decisiones previas (antes de 2026-11-10)

### Motor: Phaser 3 con TypeScript y Vite
- **Decisión:** Phaser 3.87, sin motor 3D; el efecto 3D del menú usa planos con perspectiva y
  `postFX` de Phaser.
- **Motivo:** juego 2D por sprites, sin instalación, en cualquier navegador. Phaser 4 elimina
  pipelines, `preFX/postFX`, `setTintFill` y `Geom.Point`, que el código usa: no se actualiza sin
  una decisión nueva.

### Sprites en hojas 4×3 con transparencia (y chroma key de respaldo)
- **Decisión:** cada animación es una hoja de 12 cuadros; `SpriteSheetLoader` detecta los huecos
  transparentes, normaliza la escala y alinea el suelo. Las hojas antiguas de fondo verde siguen
  cargándose con chroma key (`CHROMA_COLOR`, `CHROMA_TOLERANCE`).
- **Motivo:** las hojas generadas mantienen proporciones entre animaciones y las viejas no se rompen.

### Plantel por manifiesto
- **Decisión:** un luchador = una entrada en `src/config/roster.ts` (nombre, poder, `FighterStats`,
  final del arcade) + `public/assets/characters/<id>/manifest.json`. Las estadísticas escalan los
  golpes comunes (`Fighter.scaleAttack`).
- **Motivo:** sumar luchadores sin tocar la lógica de combate.

### Audio sintetizado por código
- **Decisión:** música, golpes, voces y efectos se generan con `scripts/generate-*.mjs`.
- **Motivo:** sin licencias de terceros ni grabaciones externas; se regeneran en cualquier momento.

### Arte generado con procedencia
- **Decisión:** cada imagen generada guarda su prompt, herramienta y origen en `art/<tema>/`; en
  `public/` solo va lo que el juego carga.
- **Motivo:** trazabilidad y créditos correctos (la pantalla de créditos del arcade la resume).

## 2026-11-10 · Aturdimiento de guardia sin escalar por velocidad de ataque
- **Contexto:** `FighterStats.attackSpeed` divide los frames de cada ataque (César es más lento).
- **Decisión:** `blockstun` y `blockPushback` no se escalan con el atacante; el empuje se divide
  por el `weight` del defensor, igual que el retroceso al recibir golpes.
- **Motivo:** el aturdimiento es del defensor. Así los golpes lentos de César quedan más en
  desventaja al ser bloqueados, coherente con un luchador pesado. Es la opción más conservadora:
  no cambia ningún valor existente.

## 2026-11-10 · El reloj del round sigue corriendo durante el hitstop
- **Contexto:** el hitstop congela a los luchadores 50–120 ms por golpe.
- **Decisión:** el reloj del round no se detiene; solo se congelan luchadores, sus temporizadores
  de estado y sus animaciones. El súper anula cualquier hitstop pendiente al empezar.
- **Motivo:** el reloj marca tiempo real de partida, como en los arcades del género; además, así
  el hitstop no cambia la duración de los rounds ni las pruebas de tiempo existentes.

## 2026-11-10 · Dificultad de la CPU por datos y con semilla
- **Contexto:** la CPU rotaba 4 golpes en orden fijo y bloqueaba 1 de cada 3 ataques.
- **Decisión:** tres perfiles en `GAME_CONFIG.CPU_DIFFICULTY`; *Normal* conserva aproximadamente el
  ritmo anterior. Cada ataque entrante se evalúa una sola vez (por `Fighter.attackSerial`), así
  pensar más rápido no regala bloqueos extra. El azar sale de `makeRandom(seed)`: sin semilla en
  el juego, con semilla fija en las pruebas. La dificultad se elige en la selección (X) y viaja
  con los datos de la partida; no se guarda en el navegador.
- **Motivo:** balance editable sin tocar lógica y pruebas deterministas.

## 2026-11-10 · Las 4 pruebas que fallaban
- **Contexto:** se reportaron fallos en `cesar.spec.ts` («César can be picked with E…»),
  `menu-3d.spec.ts` («the title screen starts on a roster fighter…») y las dos «real keyboard
  double jump…» de `super.spec.ts`.
- **Hallazgo:** con el súper de César ya integrado (85f31bf) las cuatro pasan: 20/20 al repetirlas
  5 veces y también en las tandas completas. Ninguna regla del código fallaba; dependen de tiempo
  real. La causa concreta encontrada está en la prueba de César: un `waitForTimeout(200)` entre
  los dos Enter de la selección podía perder el segundo bajo carga.
- **Decisión:** reemplazar esas esperas fijas por esperas al estado de la escena. Las demás no se
  tocan porque ya esperan condiciones del juego, no tiempos fijos.
- **Motivo:** cambio mínimo y solo en pruebas; no se desactiva ni se salta ninguna.

## 2026-11-10 · Escalera del modo arcade
- **Contexto:** el plantel tiene 2 luchadores; una escalera de un solo rival sería muy corta.
- **Decisión:** cada rival del plantel, luego el combate espejo, y como jefe final una revancha
  contra el primer rival en Difícil (mínimo 3 combates, `GAME_CONFIG.ARCADE.MIN_FIGHTS`). La
  dificultad sube de forma pareja de Fácil a Difícil. Los rivales nunca usan el color del jugador.
  Las continuaciones son ilimitadas pero se cuentan y se muestran en el final.
- **Motivo:** escala sola al sumar luchadores en `roster.ts`, sin tocar la lógica.
- **Menú:** «Modo arcade» es la segunda opción; se actualizaron las 4 pruebas que navegaban el menú
  por posición.

## 2026-11-10 · Teclas y mandos para dos jugadores
- **Contexto:** J1 usaba WASD y las flechas a la vez; las teclas `,` `.` y `M` controlan la música.
- **Decisión:** J2 usa las flechas y el bloque Insert/Inicio/RePág/Supr/Fin/AvPág (en portátiles sin
  teclado numérico) o el teclado numérico. En un combate de dos jugadores, J1 pierde cualquier
  tecla que sea de J2; jugando solo, J1 conserva las flechas. Mandos con distribución estándar:
  X/Y puños, A/B patadas, RB o LT bloqueo, RT súper, LB provocar, Start pausa.
- **Motivo:** ninguna tecla hace dos cosas en el mismo combate y el modo de un jugador no cambia.
- **Nota:** una tecla pulsada y soltada dentro del mismo cuadro se pierde (Phaser borra JustDown al
  soltar); las pruebas mantienen cada pulsación 60 ms, igual que las existentes.

## 2026-11-10 · Balance: daño de César de 1.3 a 1.2
- **Contexto:** la tabla de `docs/BALANCE.md` mostraba a César muy adelante en la carrera de daño
  (necesita 100 ÷ 1.3 ≈ 77 «unidades» de daño para ganar; Tilin, 125), algo que su 25 % de
  lentitud no compensa. En 120 rounds CPU contra CPU (`scripts/simulate-balance.mjs`) César ganó el
  59 % (57 % en Normal y 62 % en Difícil).
- **Decisión:** `damage` de César pasa de 1.3 a 1.2 (golpes 6/14/7/18 en vez de 7/16/8/20). Con el
  ajuste, en 240 rounds Tilin gana el 53 % y César el 47 %.
- **Descartado:** bajar su vida a 115 (cambia la identidad de «tanque»), acelerar sus golpes
  (cambia las animaciones sincronizadas) o tocar los súpers (60 de daño fijos para ambos).
- **Motivo:** es el cambio más pequeño que corrige un desequilibrio claro, y la CPU no aprovecha la
  velocidad de Tilin, así que el ajuste no debe ir más allá. Revisar con partidas de dos jugadores.

## 2026-11-10 · Sprites que el juego no carga (pendiente de decisión de Jorell)
- **Cómo se midió:** se registraron en el navegador todas las peticiones a `/assets/characters/`
  al cargar el juego, pelear Tilin vs César en ambos lados y abrir la galería de movimientos
  (48 archivos pedidos), y se compararon con los 112 archivos de esa carpeta.
- **Lo que sí se carga:** `tilin/manifest.json` y `cesar/manifest.json` (los manifiestos estables),
  17 hojas de `tilin-v2/<ANIM>/<ANIM>.png`, las 6 de `tilin-v3/` y las 23 de `cesar-v2/`.
- **Lo que no se carga (64 archivos, 28,5 MB):**

  | Carpeta | Archivos | Peso | Qué es |
  | --- | ---: | ---: | --- |
  | `tilin/` (todo menos `manifest.json`) | 39 | 21,1 MB | JPG originales de Tilin; el README dice que se conservan como respaldo |
  | `cesar/` (todo menos `manifest.json`) | 23 | 4,8 MB | Primera versión de las hojas de César, reemplazada por `cesar-v2/` |
  | `tilin-v2/IDLE.png` | 1 | — | Copia suelta de la hoja de reposo; el juego usa `tilin-v2/IDLE/IDLE.png` |
  | `tilin-v2/SPECIAL_ATTACK/SPECIAL_ATTACK.png` | 1 | — | Especial anterior; el canto de `tilin-v3/` lo sustituyó |
  | (los dos de `tilin-v2/` juntos) | 2 | 2,6 MB | |

- **Por qué importa:** Vite copia todo `public/` a `dist/`, así que estos 28,5 MB viajan en cada
  publicación (`dist/assets/characters` pesa 85 MB) sin que el juego los use.
- **No se movió ni borró nada.** Opciones para Jorell: (a) moverlos a una carpeta fuera de `public/`
  (por ejemplo `art/originals/`), que es lo que pide `CLAUDE.md` para los originales; (b) dejarlos;
  (c) borrarlos si ya hay copia en otro lado. Solo `tests/game.spec.ts` toca `tilin/manifest.json`, que
  se queda donde está en cualquier caso.

## 2026-11-13 · Imágenes en WebP con alfa sin pérdida (CAL-05)
- **Medición inicial** (`scripts/measure-load.mjs`, caché vacía): el juego descargaba 95,4 MB al
  arrancar (90 MB de PNG/JPG, 3 MB de audio); con 20 Mbit/s simulados tardaba 45,5 s en mostrar el
  menú. Todo se carga en `PreloadScene`; las hojas de luchadores sumaban 57 MB.
- **Decisión:** `scripts/convert-webp.py` (Pillow) escribe un `.webp` junto a cada imagen que el
  juego carga y solo cambian las referencias (manifiestos, `roster.ts`, `GAME_CONFIG.STAGES` y la
  costa del menú). Color con pérdida (calidad 90) y **alfa sin pérdida** (`alpha_quality=100`).
  Los originales se quedan donde están.
- **Verificación del recorte:** se compararon los 552 cuadros procesados por `SpriteSheetLoader`
  antes y después: mismo tamaño y misma máscara alfa en los 552, mismos píxeles visibles; el color
  medio cambia 4,7/255 de mediana (máx. 8,9). Comparando archivo contra archivo, el color visible
  difiere 2–3/255. Las capturas de combate lado a lado no muestran diferencias a simple vista.
- **Resultado:** 57 imágenes pasan de 80 MB a 18,9 MB. Descarga total 95,4 → 37,1 MB; menú a
  20 Mbit/s 45,5 → 21,0 s. En local, sin red, los tiempos no cambian de forma apreciable.
- **Fuera de alcance:** los recursos del súper de César (`driveAssets.ts`) y los nuevos de
  `cesar-drive-fluid/` y `tilin-reaction/` (16,2 MB de PNG) los está editando otra sesión; quedan
  para cuando ese trabajo tenga commit (basta con añadirlos a la lista del script).
- **Nota:** `dist/` no adelgaza mientras los originales sigan en `public/`, pero el navegador ya no
  los pide. Moverlos fuera de `public/` es la misma decisión pendiente de CAL-04.

## 2026-11-13 · Locutor con un sintetizador de formantes propio (PEL-07)
- **Contexto:** todo el audio del juego se genera por código; no hay grabaciones ni licencias.
- **Decisión:** `scripts/generate-announcer.mjs` es un sintetizador de formantes mínimo (pulso glotal,
  tres resonadores por fonema, ruido para fricativas y explosivas, tono grave con acento en la
  sílaba tónica, saturación y eco de estadio). Las frases se escriben como fonemas del español.
  Se descartaron el TTS del sistema operativo (licencia de redistribución dudosa y distinto en cada
  equipo), la Web Speech API (depende del navegador y no siempre tiene voz en español) y descargar
  un motor externo.
- **Consecuencia:** es una voz robótica estilizada, de arcade; los carteles siguen mostrando el
  texto, así que nada depende de entenderla. Se puede reemplazar regenerando los WAV con el mismo
  nombre. El nivel de fricativas se ajusta con `HISS`.
- **Volumen por categoría:** `GameAudio` envuelve una sola vez `play` y `add` del gestor de sonido
  global y aplica el volumen según la clave (`announcer-*`, efectos), sin tocar cada llamada.

## 2026-11-17 · Locutor con la voz «koku» de Voicebox
- **Contexto:** Jorell pidió que el locutor use su voz clonada «koku» con el efecto «Deep Voice»
  de Voicebox, que corre en su PC, en lugar de la voz de formantes.
- **Decisión:** `scripts/generate-announcer-koku.py` llama a la API local de Voicebox
  (127.0.0.1:17493): por línea genera hasta cuatro tomas en seco, las transcribe con el Whisper de
  Voicebox, se queda con la que mejor coincide (la más corta si empatan), le aplica la cadena
  Deep Voice (tono −3 semitonos, paso bajo 6 kHz, compresor), recorta silencios y normaliza a
  −1 dBFS. Los nombres de archivo no cambian, así que el código del juego no se toca.
- **Consecuencia:** «K.O.» se dice «¡Nocaut!» porque el modelo nunca pronunció bien las letras.
  Regenerar requiere Voicebox abierto con el perfil «koku»; cada corrida da tomas distintas.
  `generate-announcer.mjs` queda como respaldo sin dependencias.

## 2026-11-13 · Controles táctiles por posición de los dedos (FUN-07)
- **Decisión:** en vez de eventos por botón, cada cuadro se mira dónde está cada dedo
  (`input.manager.pointers`) y qué botón tiene debajo, con un 25 % de margen. Los golpes, el salto
  y el súper se disparan una vez por toque; moverse, agacharse y bloquear actúan mientras se tocan.
- **Motivo:** permite deslizar el pulgar de ◀ a ▶ sin levantarlo y combinar dirección y golpe con
  dos dedos, que es como se juega en pantallas táctiles.
- **Alcance:** solo el jugador 1 (dos jugadores en una misma pantalla táctil no caben con este
  tamaño de botones). Se muestran si el dispositivo es táctil, se ocultan con una tecla y vuelven
  con el siguiente toque, así un portátil con pantalla táctil no queda tapado.

## 2026-11-13 · Especiales de comando con animaciones existentes (PEL-08)
- **Decisión:** un especial por luchador, sin energía, con el comando ↓ ↘ → + puño (la diagonal es
  opcional; ↓ primero, → antes de 450 ms y el puño antes de 260 ms, en `GAME_CONFIG.COMMAND`).
  Tilin: «Paso veloz», un avance con golpe sobre la animación DASH, ágil y castigable. César:
  «Pisotón sísmico», bajo y lento, que derriba, sobre HEAVY_KICK. Ambos son datos en
  `COMMAND_MOVES` y se cancelan desde los golpes suaves.
- **Motivo:** dan a cada luchador una herramienta propia sin arte nuevo, y siguen su estilo: Tilin
  entra rápido desde lejos y César castiga de cerca a costa de quedar muy expuesto.
- **Tiempo:** la detección usa un reloj sumado con `delta`, no la hora del sistema ni los cuadros.

## 2026-11-15 · Música del menú aportada por Jorell (AUD-01)
- **Contexto:** Jorell aportó «Cinturão de Elite» (MP3, 2:56, 192 kb/s, estéreo) y pidió usarla como
  música del menú.
- **Decisión:** se copia como `public/assets/audio/cinturao-de-elite.mp3` (su archivo original queda
  sin tocar) y suena en el menú principal y las pantallas que comparten su música; el combate
  conserva su pista sintetizada y la pista original del menú queda como alternativa en
  Configuración. Se carga en segundo plano al abrir el menú (no alarga la pantalla de carga) y
  hasta que llega el menú queda en silencio; si la descarga falla, suena la pista original. El
  bucle usa un marcador de 0,09 s a 174,9 s para saltar el silencio inicial y el de después del
  desvanecimiento final.
- **Licencia:** la canción no es un recurso generado por el proyecto. **Hay que confirmar su
  licencia antes de publicar el juego**; los créditos lo indican.

## 2026-11-15 · Dash, dash atrás y lo que quedó fuera (PEL-09)
- **Decisión:** el dash es un estado (`DASHING`), no un ataque, así no se confunde con el «Paso
  veloz» de Tilin (un ataque que solo reutiliza la animación DASH). Doble toque en 220 ms o tecla
  de dash con dirección. Los toques hechos con ↓ pulsado no cuentan, así ↓ ↘ → + puño sigue siendo
  el comando, y mantener una dirección para caminar es un solo toque. El dash adelante usa la
  animación DASH; el dash atrás, WALK_BACKWARD (no hay animación propia y no se genera arte nuevo).
  Bloquear tiene prioridad sobre el dash.
- **Valores:** adelante 640 px/s durante 190 ms y 90 ms de recuperación; atrás 560 px/s durante
  210 ms, invulnerable los primeros 110 ms y 170 ms de recuperación castigable.
- **Mando:** LB pasa a ser dash y provocar pasa a Back, porque provocar no tiene uso en combate.
- **Fuera de alcance:** dash aéreo, porque el doble salto ya da la movilidad aérea y un tercer
  impulso en el aire rompería la lectura de los saltos; y carrera al mantener adelante tras el dash,
  porque cerraba la distancia demasiado rápido para el espaciado actual (los dos luchadores quedan
  a 90 px como mínimo y César camina un 28 % más lento). Se pueden retomar como tickets propios.

## 2026-11-16 · Combos: rutas, juggle, escalado y tope (PEL-10)
- **Rutas como datos:** cada ataque lista en `cancelsInto` a qué puede cancelarse, y solo cuando ya
  tocó al rival (golpe o bloqueo). La cadena de golpes suaves es de un paso (puño → patada, nunca al
  revés), así no hay bucles de golpes suaves.
- **Ataques nuevos sin arte nuevo:** agachado + suave = «Patada baja» (animación LIGHT_KICK con caja
  baja), agachado + puño fuerte = «Lanzador» (HEAVY_PUNCH), agachado + patada fuerte = «Barrido»
  (HEAVY_KICK, derriba). Los ataques en el aire usan datos propios (`AIR_PUNCH`, `AIR_KICK`) con más
  aturdimiento, para enlazar al aterrizar. Visualmente reutilizan poses de pie: es la limitación de
  no generar arte.
- **Juggle acotado:** tras el lanzador el rival queda en `JUGGLED`; caben 3 golpes en el aire, cada
  uno lo eleva menos y aumenta la gravedad un 35 %; al tocar el suelo queda derribado.
- **Sin infinitos:** los dos primeros golpes de un combo hacen daño entero; desde el tercero, −15 %
  por golpe hasta un mínimo del 30 %. Al octavo golpe el combo termina con un derribo, y el daño
  acumulado nunca supera el 45 % de la vida máxima del rival (el súper queda fuera, porque tiene su
  propio daño fijo). Una prueba intenta un bucle con dash cancels durante 10 s y lo comprueba.
- **Dash cancel:** el puño fuerte que conecta se cancela en dash adelante, y del dash adelante se
  puede atacar tras 100 ms, para seguir el combo dentro del aturdimiento.

## 2026-11-16 · Agarre (PEL-11)
- **Decisión:** J + U de cerca (reasignables como puño y patada suaves). Los dos botones pueden
  llegar con hasta 60 ms de diferencia: un golpe suave que todavía está arrancando y no ha tocado se
  convierte en agarre; si ya conectó, sigue siendo la cadena del combo (J → U). El agarre ignora la
  guardia y, si no se escapa en 250 ms, hace 13 de daño y derriba.
- **Sin bucles imbloqueables:** no se puede agarrar a un rival en el aire, aturdido, en guardia tras
  un golpe, en un juggle ni en el suelo, y escapar empuja a ambos.
- **Animaciones:** quien agarra usa HEAVY_PUNCH y quien es agarrado HIT_REACTION; no hay animación
  de lanzamiento propia (no se genera arte nuevo).

## 2026-11-16 · Tipografías
- **Decisión:** Rajdhani para interfaz y menús, Teko para los nombres sobre las barras de vida, Anton
  para reloj, salud y combos, y Edo SZ para los anuncios (ROUND, ¡PELEA!, K.O.) y títulos. Viven en
  `public/assets/fonts` y se usan solo a través de las constantes de `src/ui/fonts.ts`.
- **Pendiente antes de publicar:** Edo SZ (Vic Fieger) es freeware sin términos escritos de
  redistribución. Hay que confirmar su licencia antes de subir el juego a un sitio público; mientras
  tanto Black Ops One (OFL) queda en la carpeta como reemplazo abierto.
- **Selección sin colores:** la pantalla de selección ya no ofrece paletas porque vendrán skins por
  personaje; en un combate espejo el rival se tiñe solo para distinguirlo.

## 2026-11-28 · Celular (MOB-01 a MOB-06)

### Solo horizontal, con aviso en vertical (MOB-02)
- **Contexto:** el lienzo es 1280 × 720 (16:9) y los controles táctiles ocupan las dos esquinas
  inferiores; en vertical el juego quedaría en una franja de ~230 px de alto.
- **Decisión:** no hay diseño vertical. En una pantalla táctil sostenida en vertical, un aviso del
  DOM («Gira el teléfono», con botón de pantalla completa) tapa el juego y la pelea pasa a la pausa
  (`orientationBlocked()` que `FightScene` consulta cada cuadro). Al entrar en pantalla completa se
  pide `screen.orientation.lock('landscape')`, que funciona en Android y falla sin consecuencias en
  iOS. El manifiesto de la PWA también declara `orientation: landscape`. Márgenes con
  `env(safe-area-inset-*)` en el `body` para que el lienzo (HUD y botones) no quede bajo el notch.
- **Motivo:** un juego de pelea necesita el ancho; mantener un solo diseño evita duplicar HUD y
  controles.

### Zonas de toque y pestañas en Configuración (MOB-03)
- **Decisión:** `TOUCH.MIN_TARGET` = 72 unidades del lienzo (≈ 44 px CSS en un teléfono de 430 px
  de alto, 41 px en uno de 412). Las pantallas crecen sus filas y botones a ese tamaño solo en
  dispositivos táctiles; Configuración pasó a pestañas en todos los dispositivos porque 15 filas de
  ese alto no caben en una pantalla. Las filas de teclas de Controles quedan pequeñas: solo sirven
  con teclado.
- **Motivo:** el juego se ve a ~0,55× en un teléfono horizontal; las filas de 40–48 unidades
  quedaban en ~24 px CSS, por debajo de lo que un pulgar acierta.

### Opciones por dispositivo (MOB-04, MOB-05)
- **Decisión:** tamaño, opacidad, modo zurdo, vibración y calidad gráfica se guardan en
  `fighter-device`, separados del audio y de las teclas. Solo se guarda lo que el jugador cambia:
  la calidad sigue el valor por defecto del dispositivo («Rendimiento» en táctil, «Alta» en
  escritorio) hasta que se elige. «Rendimiento» quita lo que cuesta CPU o GPU por cuadro (chispas
  simuladas por pixelfx, motas, animación del paisaje, brasas y barridos por shader) y el video de
  la selección, sin tocar escenarios, luchadores, HUD ni súper.
- **Motivo:** son opciones del aparato (un teléfono y un PC del mismo jugador necesitan valores
  distintos).

### Carga por luchador (MOB-01)
- **Contexto:** el juego descargaba ~55 MB antes del menú, ~37 MB de ellos animaciones de los siete
  luchadores.
- **Decisión:** `PreloadScene` carga solo lo del menú y la selección (incluido el IDLE de cada
  luchador, que la pantalla «Combate listo» muestra). `FightScene.preload()` encola con
  `queueFightAssets()` lo que falte de los dos luchadores elegidos (animaciones, retrato del súper,
  archivos de `SPECIAL_ASSETS` y la música de combate) y muestra `LoadingScreen` hasta que llega;
  la pantalla se retira antes de `create()`. Lo descargado queda en memoria toda la sesión: una
  revancha no espera. La galería usa el mismo camino. Se eligió cargar en la escena de pelea (y no
  en la selección) porque es la única entrada común a selección, arcade, reinicio y pruebas.
- **Resultado:** hasta el menú 54,6 → 9,3 MB (28,6 → 9,0 s a 20 Mbit/s); la primera pelea con un
  luchador nuevo tarda unos segundos más (detalle en `docs/BACKLOG.md`).

### PWA sin dependencias (MOB-06)
- **Decisión:** no se usa `vite-plugin-pwa` (Workbox). `public/sw.js` (≈ 80 líneas) y un plugin de
  Vite propio que escribe `precache.json` con la lista de archivos del arranque. Todas las rutas
  son relativas al worker, así que funciona en la raíz y bajo `BASE_PATH`. Las claves de caché
  normalizan barras dobles y rutas codificadas, porque el juego pide `base//assets/…`. El worker se
  registra solo en el build para no cachear módulos del servidor de desarrollo.
- **Motivo:** el comportamiento necesario es pequeño (precache del arranque, caché al usar,
  navegación sin conexión) y Workbox sumaría dependencias y configuración; además la carga por
  luchador encaja mejor con «guardar al usar» que con precachear 60 MB.

## 2026-11-28 · Fuente libre para publicar; la música creada con IA se queda (CAL-07)
- **Contexto:** para publicar en GitHub Pages, cada recurso del build debe poder redistribuirse.
  Edo SZ (Vic Fieger) es freeware sin términos de redistribución escritos.
- **Decisión:** títulos y nombres pasan a Black Ops One (SIL OFL 1.1), que ya era el respaldo;
  `edosz.ttf` se movió a `art/legacy-public/assets/fonts/` (no se borró) y no llega a `dist/`.
- **Música:** «Cinturão de Elite» y «Hardline Beatdown» las creó Jorell con IA, así que se quedan
  en el juego; los créditos lo dicen y ya no figuran como «licencia por confirmar».

## 2026-11-28 · Voz de los luchadores por datos (AUD-02)
- **Contexto:** Jorell pidió que Tilin hable con la voz «TILIN» que creó en Voicebox.
- **Decisión:** las frases viven en `src/config/voices/<id>.json` (el script de Voicebox y el juego
  leen el mismo archivo) y `FIGHTER_VOICES` dice qué luchadores tienen voz; el resto queda en
  silencio, así sumar otro luchador es agregar su JSON y sus WAV. `FighterVoice` reproduce una
  línea a la vez por luchador (la nueva corta la anterior) y alterna las variantes en orden, no al
  azar, para que las pruebas sean deterministas y no se repita la misma frase seguida. Las líneas
  usan el volumen de efectos; las de round y resultado esperan al locutor para no pisarlo.
- **Carga:** los WAV de un luchador se bajan con sus sprites al empezar su primera pelea (MOB-01).

## 2026-11-29 · «Caída Libre» en su propia escena, de 2 a 6 luchadores (FUN-10)
- **Contexto:** Jorell pidió un modo de pelea de plataformas y luego que fuera de hasta 6 jugadores
  con más mapas. Es un modo original con las mecánicas genéricas del género: nada de nombres,
  personajes, escenarios ni interfaz de otros juegos.
- **Decisión:** el modo vive en `CaidaLibreScene`, no dentro de `FightScene`. La escena clásica
  asume dos luchadores en todo (HUD, rounds, súper, viaje entre sectores); meter N luchadores ahí la
  habría vuelto frágil. La nueva escena reutiliza las piezas comunes: `Fighter` y sus subclases,
  `FighterController` (se revisan todos los pares atacante–defensor), `PhysicsSystem`, efectos de
  golpe, combos, voces, controles táctiles y la pausa (`PauseScene` recibe `from`).
- **Luchadores en plataformas:** un `Fighter` con `world` aterriza en plataformas, cae por los
  bordes, no tiene paredes y recibe daño en % (`receivePlatformHit`); sin `world` todo es como antes.
- **Puestos:** J1 y J2 como en la pelea clásica; un tercer o cuarto mando conectado al empezar se
  suma como J3 o J4; el resto es CPU. Cada puesto tiene su propio alias de animaciones, así dos
  puestos pueden ser el mismo luchador.
- **Mapas como datos:** `GAME_CONFIG.PLATFORM.MAPS` (islas, plataformas, reapariciones para 6 y
  zonas de expulsión). Regla: ningún escalón de más de `PLATFORM_REACH`, menor que el doble salto
  del luchador que menos salta; una prueba lo comprueba para todos los mapas.
- **Cámara:** la principal encuadra a todos los que siguen en juego y se aleja con la distancia; una
  segunda cámara sin zoom dibuja todo lo fijo en pantalla. Con «Reducir movimiento» la vista queda
  fija sobre todo el mapa.
- **Súper:** desactivado en este modo; el botón especial es la recuperación.

## 2026-11-29 · Menú de modos (FUN-11)
- **Decisión:** el menú abre «Elegir modo» (clásico o Caída Libre) y, en la misma pantalla, la mini
  selección de dónde y cuántos juegan; cada modo tiene su selección. En la interfaz el modo de
  plataformas se llama «Caída Libre», sin nombres de otros juegos.
- **Motivo:** son dos juegos distintos (1 contra 1 con rounds y súper; plataformas con vidas y hasta
  6); una sola selección con opciones de los dos confundía.

## 2026-11-29 · Juego en red local con anfitrión que simula (NET-LAN)
- **Contexto:** Jorell pidió multijugador en la misma red. Un navegador no puede abrir un servidor
  y el sitio de GitHub Pages es estático.
- **Decisión:** `scripts/lan-server.mjs`, un servidor Node sin dependencias (WebSocket propio de
  ~60 líneas) que sirve el build y hace de sala/relevo. El navegador que crea la sala es el
  anfitrión: corre la pelea con la lógica actual y los invitados solo mandan su `InputState` y
  dibujan instantáneas (posición, cuadro, color, vida o %, vidas, energía, golpes) con
  interpolación. Se descartó la simulación determinista con rollback (requiere reescribir el tiempo
  del juego); en LAN la latencia de ida y vuelta es de pocos milisegundos.
- **Consecuencias:** los invitados no simulan nada (un celular modesto puede ser invitado); el
  anfitrión debe ser el equipo más capaz. Las cinemáticas de súper del clásico no se ven en el
  invitado. Para jugar por internet hará falta otro diseño (WebRTC con servidor de señalización y
  probablemente rollback).

## 2026-11-29 · Multijugador híbrido LAN + WebRTC P2P sin servidor propio (NET-P2P)
- **Contexto:** Jorell pidió jugar multijugador en la misma red directamente desde itch.io (sitio
  estático HTTPS), gratis y sin tener que encender un servidor Node en su PC.
- **Decisión:** `LanClient` intenta primero `/lan` en hosts locales (`npm run lan`) y, cuando no hay
  servidor local (como en itch.io o GitHub Pages), carga en diferido `P2pTransport` sobre `trystero`
  (MIT, señalización descentralizada por relays Nostr públicos con redundancia de 5). Una vez
  emparejados con el código de 4 letras, WebRTC selecciona candidatos locales en la misma Wi-Fi
  (o STUN por internet) y transmite botones e instantáneas directo navegador-a-navegador.
- **Ajustes complementarios:** `scripts/lan-server.mjs` ahora sirve archivos en streaming con HTTP
  `Range` (206) y reinicia `room.started` al volver a la sala (`end`); `NetViewScene` regresa
  automáticamente a `LobbyScene` al terminar o volver desde pausa; `LobbyScene` añade entrada de
  código nativa para teclado táctil móvil y selector de escenario en clásico; `main.ts` omite el
  Service Worker dentro de iframes (itch.io) y `sw.js` excluye `/lan` y limpia caché runtime al
  actualizar versión.

## 2026-11-29 · 6 mapas ampliados sin cortes y «El Completo» en Caída Libre
- **Contexto:** Jorell detectó cortes en los fondos de Caída Libre al alejar la cámara y pidió mapas
  más grandes con plataformas variadas y un objeto volador aleatorio (un completo) que habilite el
  Súper del personaje.
- **Decisión:** `PlatformArena` dibuja el cielo y el abismo con desborde amplio (`BLEED_X/Y`) y una
  copia difuminada verticalmente del escenario sin costuras al hacer zoom o sacudir la cámara; se
  ampliaron los 3 mapas existentes y se sumaron 3 nuevos (`muelle`, `templo`, `azotea`, 6 en total)
  respetando `PLATFORM_REACH`. `CompletoItem` (`src/combat/CompletoItem.ts`) dibuja un completo
  italiano con alas y aura dorada que cruza el mapa; al romperlo a golpes, el luchador recibe carga
  completa para lanzar su `SuperMove` en tierra (que suma `%` y lanza al rival con empuje de súper)
  y también se sincroniza en `NetViewScene` para partidas en red.


## 2026-11-29 · Cinemáticas de Súper, voces en red y joystick táctil
- **Súpers en multijugador:** `SuperMove.syncState` expone el estado de la cinemática activa en las
  instantáneas (`superInfo`); `NetViewScene` instancia localmente la misma `SuperSequence` (los 7
  luchadores) a 60 fps sincronizada con el reloj del anfitrión y reproduce `super-*.wav`.
- **Voces y SFX en ambos jugadores:** `FighterVoice` y los efectos especiales (`voice-canto`,
  `hit-special`, `menu-whoosh`) se retransmiten como eventos `voice` / `sfx` por `NetHost`; el
  invitado reproduce cada voz en un canal independiente por puesto para no cortar al rival.
- **Joystick virtual en celular:** `TouchControls` reemplaza la cruceta de 4 botones por un joystick
  analógico arrastrable con bloqueo de puntero (soporta diagonales, saltos direccionales, modo
  zurdo, escala y opacidad) junto a los 7 botones de acción.

## 2026-11-29 · Voces provisionales (7/7), pulido en red, Caída Libre avanzada y UX móvil
- **Voces provisionales para los 6 luchadores restantes:** `scripts/generate-fighter-voices.mjs`
  genera 84 WAV mono de 16 kHz (~1,3 MB total) por síntesis formántica con timbre propio por
  personaje (César, Joako, Jorell, Tata, Pai y Mai) y guiones en `src/config/voices/<id>.json`,
  listos para sustituirse por grabaciones reales sin cambiar código; Tilin conserva sus grabaciones
  reales de Voicebox.
- **Multijugador pulido:** enlaces de invitación directa (`?room=XXXX` con auto-unión desde
  `MenuScene` → `LobbyScene`), botones *Copiar enlace* y *Pegar código*, elección de color por
  jugador sincronizada, indicador de latencia (`Red: XX ms`), `ComboDisplay` y anuncios de objetos
  espejados en `NetViewScene`.
- **Caída Libre avanzada:** plataformas móviles en *Muelle de Pescadores* (horizontal) y *Azotea de
  Rascacielos* (vertical) sincronizadas en red, agarre de borde (*ledge grab*) con enfriamiento al
  caminar fuera del borde, persecución activa de *El Completo* por la CPU, y objetos adicionales
  (**Empanada de pino** `−25 %` y **Energética** `+25 %` velocidad y daño por 8 s) configurables
  con `Objetos: Todos / Solo Completo / Ninguno`.
- **Controles táctiles mejorados:** brillo dorado pulsante en el botón `SP` cuando el Súper está
  listo (Clásico y Caída Libre) y opción *Joystick flotante* en `DeviceSettings` / `SettingsScene`.
- **Balance 7×7:** `scripts/simulate-balance.mjs` ampliado a los 7 luchadores (168 rounds en
  `docs/BALANCE.md`).

## 2026-11-30 · HUD inferior sin marco en Caída Libre, profundidad de combate, sala mejorada y tutorial
- **HUD inferior limpio y avisos no intrusivos en Caída Libre:** los carteles gigantes de objetos
  (`showBanner`) tapaban el centro de la pelea; se reemplazaron por `showArenaToast` (píldora
  compacta de 34 px pegada arriba a `y = 26`, espejada en red). Los contadores de `%` pasaron a
  la franja inferior **sin ningún marco ni recuadro**: muestran solo la cara del luchador, el `%`
  grande cuyo color cambia dinámicamente con el peligro (blanco → amarillo → ámbar → naranja →
  carmesí crítico con pulso a ≥ 120 %), y los puntos de vidas restantes (en móvil se ubican en el
  pasillo libre entre joystick y botones sin solapar).
- **Caída Libre (Equipos, K.O., paletas e invulnerabilidad post-Súper):** modo **2 Equipos** (Azul
  vs Rojo, sin fuego amigo, IA priorizando rivales enemigos), conteo de K.O.s en vivo (visible con
  límite de tiempo), selector de color por puesto en `CaidaSelectScene` y 0,5 s de invulnerabilidad
  para quien acaba de lanzar un Súper en Caída Libre.
- **Combate (7 especiales únicos, Guardia Justa / Parry, Retos de combo y balance de Pai):**
  los 7 luchadores ahora tienen su propio especial de comando (`↓ ↘ → + puño`) en `COMMAND_MOVES`;
  pulsar Bloqueo dentro de los 110 ms previos al impacto activa **¡GUARDIA JUSTA!** (0 daño raspado,
  0 blockstun, +15 energía y destello dorado `pixelfx/parry`); `FUN-09` agrega **Retos de combo**
  interactivos en Práctica (`systems/ComboTrials.ts`, guardados en `fighter-trials`); se añadieron
  combos propios de Pai y se ajustaron ligeramente sus estadísticas y daño del súper (`68 → 62`)
  para acercar su tasa de victoria al rango 45–55 %.
- **Multijugador, estadísticas y onboarding:** apodos personalizables (`fighter-nick`), cambio de
  modo/vidas/luchadores dentro de la sala por el anfitrión, botón **Listo** para invitados, envío
  inteligente de botones P2P (solo en cambio + latido cada 100 ms), aviso «Reconectando…», registro
  de estadísticas de **Caída Libre** y **En red** en `StatsScene`, y guía interactiva de 5 pasos
  **«¿Cómo jugar?»** (`TutorialScene`, accesible desde *Elegir modo*).
- **Optimización y empaquetado:** optimización WebP manteniendo transparencia intacta y remuestreo
  de 5 WAV de súper de 44,1 a 22,05 kHz; script `scripts/pack-itch.mjs` (`npm run pack:itch`) listo
  para generar el ZIP de itch.io con rutas POSIX cuando el usuario lo pida.

## 2026-11-30 · Rediseño cohesivo de menús (Arica 3D), Revancha rápida y plataforma de reaparición
- **Identidad visual unificada (`PanelChrome.ts`):** las pantallas secundarias (*Elegir modo*,
  *Caída Libre*, *Sala en red*, *Configuración*, *Estadísticas*, *Tutorial*) abandonan el azul
  plano anterior y heredan el atardecer de Arica con velo tinta oscura, sombras sólidas desplazadas
  y acentos naranja/oro/celeste coherentes con la portada.
- **Menús y selección más directos (`MenuScene`, `ModeSelectScene`, `SelectionScene`, `CaidaSelectScene`):**
  - Portada con subtítulos breves por opción y rotación del luchador 3D al hacer clic.
  - `ModeSelectScene` añade accesos directos en **1 clic** bajo cada modo (`vs CPU`, `2 Jugadores`,
    `Práctica`, `En red`, `Local (4)`, `2 Equipos`) manteniendo intacto el flujo de teclado.
  - `SelectionScene` añade pestañas claras de bando (`◀ 1P · TÚ`, `? Azar (R)`, `RIVAL ▶`), ficha
    compacta de atributos (*Vida*, *Velocidad*, *Poder*, especial único y súper) e indicadores de
    paso en los botones de rival y dificultad.
  - `CaidaSelectScene` permite sumar/quitar luchadores en vivo (`−` / `+` de 2 a 6), botón `? Azar`,
    **vista previa en miniatura de las plataformas** de cada mapa (mostrando plataformas móviles) y
    objetivos táctiles ≥ 72 px en celular.
- **Calidad de vida y combate:** nueva barra **Revancha rápida** (`src/ui/RematchBar.ts`: *Revancha*,
  *Cambiar luchadores*, *Menú* con retorno automático suave en combates locales de `FightScene` y
  `CaidaLibreScene`), **plataforma flotante de reaparición** en Caída Libre (1,6 s o hasta moverse),
  ajuste de *Escobazo ascendente* de Mai (`startup 7 → 9`, `recovery 22 → 26`, `damage 10 → 9`) y
  sonidos diferenciados para Parry, agarre de borde, Empanada y Energética.
