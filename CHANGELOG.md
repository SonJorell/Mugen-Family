# Cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versiones según
[SemVer](https://semver.org/lang/es/).

## [Sin publicar]

### Añadido
- **Controles más fluidos**: con ← y → apretadas a la vez manda la última (ya no se queda quieto al
  cambiar de lado); un salto apretado justo antes de terminar un golpe, un dash o una caída sale
  apenas se puede, sin perderse; el joystick táctil lee 8 direcciones por ángulo, así caminar con
  el pulgar un poco alto ya no salta.
- **Cruceta táctil**: en Configuración › Táctil y calidad › «Control de movimiento» se elige
  Joystick, Joystick flotante o Cruceta (8 direcciones, se desliza el pulgar sin levantarlo).
- **Elegir modo**: «Combate clásico» o «Caída Libre», local o en red, y cuántos juegan; cada modo
  con su pantalla de selección.
- **Caída Libre**: pelea de plataformas de 2 a 6 luchadores, con %, vidas, tres mapas de Arica y
  CPU que vuelve a la isla.
- **Juego en red local** (`npm run lan`): salas con código para jugar desde varios equipos o
  celulares en la misma Wi-Fi.
- **Voz de Tilin**: 21 frases con su voz de Voicebox en golpes, súper, round y resultado.
- **Celular**: aviso «Gira el teléfono» en vertical (la pelea se pausa), pantalla completa con
  orientación horizontal en Android, márgenes para el notch y página sin zoom ni desplazamiento.
- **Menús táctiles**: filas, botones y pestañas de al menos ~44 px en pantallas táctiles, botón
  **II** de pausa en la pelea, botones para la lista de movimientos y para el arcade (Menú,
  Cambiar color, Ver créditos), botón de pantalla completa en la portada.
- **Ajustes táctiles** en Configuración: tamaño, opacidad y modo zurdo de los botones, y vibración
  al golpear o recibir golpes.
- **Calidad gráfica «Alta» / «Rendimiento»** (Rendimiento por defecto en táctil): sin efectos caros
  ni video de fondo en la selección.
- **App instalable (PWA)**: manifiesto, íconos y service worker; contra la CPU se puede jugar sin
  conexión con los luchadores ya usados.
- **Lista de movimientos ampliada**: dash, agarre y ataques bajos, y una segunda página con 4 combos
  de ejemplo por luchador escritos con tus teclas (← → en la lista de la pausa).
- **Agarre**: J + U de cerca rompe la guardia y derriba; quien es agarrado escapa pulsando J + U a
  tiempo. La CPU agarra a quien se queda bloqueando y en Difícil escapa a menudo.
- **Combos más completos**: suave → patada suave → fuerte → especial de comando → súper, solo al
  conectar; ataques agachado (patada baja, lanzador y barrido que derriba); los ataques en el aire
  enlazan con un golpe al aterrizar; juggle de hasta 3 golpes tras el lanzador; dash cancel desde
  el puño fuerte. Escalado de daño y tope: ningún combo sin súper quita más del 45 % de la vida.
- **Dash y dash atrás**: doble toque adelante o atrás, o la tecla de dash (Espacio para J1,
  Retroceso o Num + para J2, LB en el mando, botón DS en táctil). El dash atrás es invulnerable al
  empezar y castigable al final. La CPU también los usa.
- **Música del menú**: «Cinturão de Elite», aportada por Jorell, en bucle en el menú y sus
  pantallas; «Música del menú: Cinturão de Elite / Original» en Configuración. El combate conserva
  su música.
- **Locutor**: voz sintetizada que anuncia el round, «¡Pelea!», «K.O.», «¡Tiempo!» y el veredicto
  («¡Victoria!», «Derrota», «Empate», «Gana jugador uno/dos»), con su propio volumen en
  Configuración.
- **Frases de victoria**: el ganador del combate dice su frase en el cartel final.
- **Especiales de comando** (↓ ↘ → + puño): «Paso veloz» de Tilin (avance con golpe) y «Pisotón
  sísmico» de César (pisotón bajo que derriba). Se cancelan desde un golpe suave y la CPU también
  los usa.
- **Controles táctiles**: cruceta y seis botones en pantalla en celulares y tabletas, con varios
  dedos a la vez; se ocultan al usar el teclado.
- **Volumen de efectos** separado en Configuración.
- **Estadísticas** desde el menú principal: combates contra la CPU por luchador, mejor combo, modo
  arcade completado y combates de dos jugadores, guardados en el navegador.

### Cambiado
- **Fuente libre para publicar**: títulos y nombres usan Black Ops One (OFL); Edo SZ sale del build
  y se guarda en `art/legacy-public/`. Los créditos indican la licencia de cada fuente y que la
  música del menú y del combate fue creada con IA por Jorell.
- **Carga por luchador**: el juego descarga ~9 MB hasta el menú (antes ~55 MB; a 20 Mbit/s, de
  29 s a 9 s). Los sprites, el súper y sus sonidos se bajan la primera vez que ese luchador pelea.
- **Configuración** organizada en pestañas con filas más altas y botones − / + grandes.
- Carga más rápida: las imágenes del juego se sirven en WebP (95,4 → 37,1 MB al arrancar; con
  20 Mbit/s, de 45 s a 21 s hasta el menú). Pantalla de carga nueva con progreso real.

## [0.2.0] — 2026-11-10

### Añadido
- **Modo arcade** en el menú principal: escalera contra cada rival, el combate espejo y un jefe
  final, de Fácil a Difícil; continuar tras perder; final propio de cada luchador y créditos con
  la procedencia del arte y la música.
- **Dos jugadores locales**: «Rival: Jugador 2» en la selección. J1 con WASD + J K U I L O P;
  J2 con flechas + Insert/Inicio/Supr/Fin/RePág/AvPág o teclado numérico. Soporte de **mandos**
  (mando 1 → J1, mando 2 → J2).
- **Reasignar teclas** de J1 y J2 en Configuración, con detección de repetidas y reservadas,
  guardado en el navegador y «Restaurar valores».
- **Dificultad de la CPU** (Fácil, Normal, Difícil) con tecla X en la selección.
- **Combos**: los golpes suaves que tocan al rival se cancelan en fuertes; contador «N HITS» con
  el daño total.
- **Sensación de impacto**: hitstop de 55 a 120 ms, sacudida de cámara en golpes fuertes y chispas
  distintas para golpe y bloqueo.
- **Bloqueo con consecuencia**: aturdimiento de guardia y empuje; los golpes fuertes bloqueados
  dejan al atacante expuesto.
- **Lista de movimientos** en la pausa, con las teclas de cada jugador y el poder de cada luchador.
- **Herramientas de práctica** en la pausa del modo práctica: visor de entradas, datos de frames y
  vida que se recupera.
- `docs/BALANCE.md` y `scripts/simulate-balance.mjs` (CPU contra CPU).
- ESLint con typescript-eslint (`npm run lint`), integración continua en GitHub Actions y flujo de
  publicación manual en GitHub Pages.
- `docs/DECISIONES.md` con las decisiones de diseño y técnicas.

### Cambiado
- César pega un 20 % más fuerte en vez de un 30 %: ganaba el 59 % de los rounds CPU contra CPU y
  ahora el 47 %.
- El menú principal tiene cuatro opciones; Configuración suma la sección Controles.
- La CPU evalúa cada ataque entrante una vez, también cuando el jugador encadena golpes sin pausa.

### Corregido
- La prueba de selección de César ya no depende de esperas fijas entre pantallas.

## [0.1.0] — 2026-11-09

### Añadido
- Combate 2D con Tilin y César, cuatro colores por luchador y seis escenarios (tres de Arica).
- Súpers cinemáticos: Canto resonante (Tilin) y Furia del i30 (César).
- Combate al mejor de 3 rounds, búfer de entradas, doble salto, CPU y muñeco de práctica.
- Menú con efecto 3D, selector animado, HUD épico, música y efectos sintetizados.
- Galería de movimientos y Configuración (pantalla completa y audio).
