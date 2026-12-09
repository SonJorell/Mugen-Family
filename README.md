# Fighter Family

Juego de pelea 2D para navegador con Phaser 3, TypeScript y Vite. Siete luchadores de Arica (Tilin, César, Joako, Jorell, Tata, Pai y Mai), modo arcade con escalera de rivales, combates contra la CPU en tres dificultades, dos jugadores en el mismo teclado o con mandos, modo práctica con herramientas de entrenamiento, combos, súpers cinemáticos y música original.

## Ejecutar

Requiere Node.js 22 o posterior y npm.

```sh
npm ci
npm run dev
```

Abrir http://localhost:3000. Se juega con teclado, mando (hasta cuatro en Caída Libre) o controles táctiles con joystick virtual en pantalla (J1); ver «Jugar en el celular». El lienzo se adapta al tamaño de la ventana manteniendo 16:9. Incluye multijugador en red local (`npm run lan`) y salas P2P gratuitas directamente desde itch.io / GitHub Pages.

## Modos y escenarios

Para jugar el circuito de Arica, entra en **Elegir modo → Combate clásico**, escoge **Local** y pulsa **Continuar**. Ahí puedes elegir entre siete luchadores. En combates espejo, el rival toma un tono alternativo. **Modo arcade** ofrece los colores Original, Amatista, Menta y Coral.

- **Tilin:** ágil, con canto sónico.
- **César:** grande y pesado. Tiene 125 de vida y pega un 20 % más fuerte, pero camina, salta y ataca más lento, y casi no retrocede al recibir golpes. Su súper, *Furia del i30*, comienza con un agarre cercano: lanza al rival al extremo opuesto, sube a su Hyundai i30, lo atropella en una secuencia arcade y vuelve a su posición con una Monster. La serie inicial aportó 276 cuadros redibujados. La dirección visual y las referencias están en `art/cesar-v2/`. Los recursos de la cinemática están documentados en `art/cesar-drive/`.

- **Joako:** rápido y ágil. Su súper conecta un pelotazo, construye pared y escalera y dispara desde la estructura.
- **Jorell:** movimientos equilibrados; golpe al estómago, teletransporte, transformación dorada y Kamehameha.
- **Tata:** 165 cm, 110 de vida y movimiento tranquilo. Su súper, *Brindis a pedales*, requiere energía completa y un empujón inicial que puede bloquearse o esquivarse: bebe cerveza, monta su bicicleta, arrolla al rival y vuelve para brindar. Son 60 de daño en una secuencia de 6 segundos con sonidos originales de botella, campanilla, pedales e impacto.
- **Pai:** 170 cm, con estadísticas equilibradas. Su súper, *Barrida blindada*, empieza con una barrida baja que debe conectar; el rival cae y Pai cruza la arena en un tanque, dispara y provoca una explosión. La secuencia dura 6,2 segundos y causa 62 de daño.
- **Mai** mide 180 cm. Con la barra llena, **O** inicia *Barrida impecable*. Si el primer escobazo conecta, encadena dos giros y un remate ascendente. Los cuatro impactos suman 60 de daño en 4,5 segundos. El rival puede bloquear de frente, alejarse o saltar el barrido inicial.

Q / E cambia de luchador en el lado activo. Los colores no cambian las estadísticas. Para sumar un luchador: crea su carpeta en `public/assets/characters/<id>/` con `manifest.json` y agrega una entrada en `src/config/roster.ts`, con su ilustración de portada (`menuArtPath`, PNG transparente 2:3) y su lema (`motto`).

1. Elige luchador con ← / → (o Q / E) o haciendo clic en los retratos centrales. Tab o ↑ / ↓ cambia entre jugador y rival. El botón central alterna el rival: **CPU**, **Práctica** o **Jugador 2**. Contra la CPU, **X** o el botón inferior cambian la dificultad: **Fácil**, **Normal** o **Difícil**.
2. Confirma con Enter o **Continuar**. Elige uno de los seis sectores de Arica o pulsa **Tab** para ver las tres arenas clásicas. Las flechas recorren las miniaturas.
3. Pulsa **¡A pelear!** o Enter: se muestra el versus y comienza el combate. Esc permite volver atrás, incluso durante el versus.

Las elecciones se conservan al volver al menú y reiniciar. Desde la pausa, **Cambiar selección** permite elegir otro personaje, rival o escenario.

**Configuración** permite activar la pantalla completa, encender o apagar la música, ajustar volúmenes independientes (música, general, efectos y locutor) y elegir entre las pistas creadas con IA por Jorell (*Cinturão de Elite* en el menú y *Hardline Beatdown* en combate) o las pistas originales sintetizadas. Se navega con ↑ / ↓, se ajusta con ← / → y se cambia con Enter. Los ajustes se guardan en el navegador. En pantalla completa el juego ocupa toda la pantalla y mantiene la proporción 16:9.

En **Configuración → Teclas de J1 y J2** se reasigna cada acción de cada jugador: se elige la acción, Enter y la tecla nueva. El juego rechaza teclas repetidas (de cualquiera de los dos jugadores) y las reservadas (Esc, F1, F2, F11, M, Enter, Tab, coma y punto). Los cambios se guardan en el navegador; **Restaurar valores** vuelve a las teclas de fábrica.

- **CPU:** rival con tres dificultades. Cambian el tiempo de reacción, la probabilidad de bloquear, el ritmo de ataque, los anti-aéreos, el castigo a golpes fallados y la frecuencia de combos. Los valores están en `GAME_CONFIG.CPU_DIFFICULTY`.
- **Modo arcade:** eliges luchador y color y subes una escalera: cada rival del plantel, el combate espejo y un jefe final, de Fácil a Difícil y en escenarios distintos. Al perder puedes continuar desde ese combate o volver al menú. Al ganar el último combate se muestran el final de tu luchador y los créditos.
- **Jugador 2:** dos personas en el mismo teclado, o con dos mandos. Los carteles anuncian «¡GANA J1!» o «¡GANA J2!».
- **Muñeco de práctica:** rival pasivo en sesión continua (al vaciar la vida se reinicia el asalto sin salir al menú) para practicar movimiento, alcance y combos. En la pausa del modo práctica se activan cuatro herramientas: **visor de entradas** (últimas 12 entradas con su duración en frames), **datos de frames** del último golpe (inicio, activo, recuperación y ventaja al golpear y al bloquear), **vida que se recupera** un segundo después de terminar el combo y **retos de combo** interactivos paso a paso por luchador (guardados en el navegador). Además, desde **Elegir modo** se puede abrir la guía interactiva de 5 pasos **¿Cómo jugar? (H)**.
- **Galería de movimientos.** Q / E o Tab cambian de luchador. Las flechas recorren sus animaciones y F2 cambia el fondo.
- **Circuito de Arica.** Hacia la derecha se recorre Costanera del Morro → Catedral San Marcos → Estación Arica–La Paz → Desembocadura del San José → Playa Chinchorro → Muelle de pescadores → Costanera del Morro. Por la izquierda se vuelve al sector anterior. Un golpe fuerte o barrido que empuje al rival hacia el borde conecta ambos sectores dentro del mismo asalto.
- **Objetos del escenario.** Junto a una boya, pelota o cajón, pulsa los dos ataques suaves a la vez (**J + U** para J1). El personaje recoge el objeto y lo lanza. Se puede bloquear o esquivar. Si el rival está al alcance de la mano, el mismo gesto hace un agarre. Los objetos gastados vuelven en el siguiente asalto.
- **Escenarios originales:** Arena Urbana Nocturna, Templo Antiguo y Azotea de Rascacielos.

La portada es una escena animada con efecto 3D sobre la costa de Arica. Al abrirse reproduce una entrada cinemática de 1,6 s: la cámara retrocede, las dos líneas del título caen desde la pantalla con sacudida, el luchador gira en perspectiva hasta su guardia y las opciones se despliegan como cartas. Después quedan vivos los rayos del sol, chispas en perspectiva real (las cercanas se mueven más con el puntero), ondas en el suelo y un título extruido cuyo relieve cambia con el punto de vista. El luchador gira hacia el puntero; la opción elegida se adelanta con un barrido de luz, y al confirmar la cámara se zambulle en la pantalla. Las opciones nunca se desplazan de lado. La preferencia del navegador **Reducir movimiento** muestra el menú terminado al instante y desactiva la entrada, la transición, los efectos ambientales y la respuesta al puntero, incluso si cambia con el menú abierto.

La portada presenta a los luchadores del plantel en orden aleatorio y los rota cada 6,5 s: el actual gira de canto, y el siguiente entra girando con su nombre, lema y poder. La ilustración de César (`public/assets/menu/cesar-3d-v2.png`) usa el mismo acabado 3D suave de Tilin; fue generada con ImageGen integrado y su procedencia está en `art/cesar-menu-3d/`.

El selector comparte el lenguaje visual. Detrás hay un suelo de rejilla en perspectiva que avanza hacia el jugador, con horizonte luminoso y chispas. En **luchadores**, el fondo es el video `public/assets/menu/fondo menu personajes.mp4` en bucle y sin sonido: cada luchador elegido aparece grande a su lado (1P a la izquierda, rival a la derecha), cortado por el borde inferior, con su nombre en letras de fuego en la esquina; los retratos del plantel van en una fila arriba al centro con las marcas 1P y CPU, un VS grande en relieve cae solo al centro, y abajo quedan **Rival** y, debajo, **Volver**, **CPU: dificultad** y **Continuar**. En **escenarios**, las miniaturas se levantan una tras otra, la vista grande se abre como una puerta y recorre la arena lentamente sin deformarla. En **combate listo**, los dos luchadores entran corriendo, un VS grande golpea la pantalla y la cruza una hoja de luz. Cada cambio reconstruye la pantalla en su posición final y anima encima, así que ninguna animación bloquea teclas ni clics. Con **Reducir movimiento** todo aparece quieto y completo.

Decisión técnica: el efecto usa solo Phaser (plano con perspectiva `Plane`, filtros `postFX` y proyección propia de partículas), sin añadir un motor 3D ni recursos nuevos. Con el renderizador Canvas la luchadora se dibuja plana y los brillos se omiten. Los efectos viven en `src/ui/menu/MenuEffects.ts` y `src/ui/selection/SelectionBackdrop.ts`, separados de la lógica de `MenuScene` y `SelectionScene`; `tests/menu-3d.spec.ts` y `tests/selection-3d.spec.ts` los verifican.

Las cinco imágenes originales de esta ampliación se generaron con ImageGen integrado y están en `public/assets/menu/` y `public/assets/stages/arica/`. Prompts, procedencia y referencias de los lugares: `art/arica/`. Los escenarios son interpretaciones artísticas adaptadas al combate; la portada combina ilustraciones en capas, sin introducir un motor de geometría 3D.

Los combates son al mejor de 3 rounds de 99 segundos; cada round termina por K.O. o tiempo y un empate no suma. La pausa detiene también las animaciones y los temporizadores; perder el foco de la ventana pausa automáticamente. Reiniciar conserva el rival, la dificultad y el escenario elegidos. **Movimientos**, en la pausa, muestra las teclas de cada jugador y el poder de cada luchador.

### Combate

- **Bloqueo alto/bajo y Guardia Justa (Parry):** L bloquea de frente golpes medios y aéreos estando de pie, y golpes bajos (`↓ + U` y barrido `↓ + I`) manteniendo `↓ + L`. Al pulsar Bloqueo dentro de los 110 ms previos al impacto se activa **¡GUARDIA JUSTA!** (sin daño raspado, sin bloqueo prolongado, +15 de energía y destello dorado). Al bloquear normal, el defensor retrocede y queda unos frames en guardia; un golpe fuerte bloqueado deja al atacante expuesto a un contraataque.
- **Especiales de comando únicos (`↓ ↘ → + puño`):** los siete luchadores cuentan con su propio especial de comando (*Paso veloz*, *Pisotón sísmico*, *Disparo rápido*, *Palma de ki*, *Embestida firme*, *Barrida veloz* y *Escobazo ascendente*), cancelables desde golpes suaves.
- **Impacto:** cada golpe congela a ambos luchadores entre 55 y 120 ms según su fuerza (el reloj sigue corriendo), los golpes fuertes sacuden la cámara y saltan chispas en el punto de contacto: naranjas al golpear y un escudo azul al bloquear. Con *Reducir movimiento* no hay sacudidas y las chispas no se mueven.
- **Combos:** un golpe suave que toca al rival se puede cancelar en uno más fuerte: puño suave → patada suave, puño o patada fuertes; patada suave → fuertes. Por ejemplo, J y luego K, o J, U, I. Mientras el rival sigue aturdido aparece «N HITS» con el daño total.
- **Balance:** tabla de frames, ventajas y golpes para ganar en `docs/BALANCE.md`.

El HUD de combate está animado. Las barras de vida se llenan al abrir la ronda, bajan al instante con cada golpe y dejan una estela clara que las alcanza después, con destello y chispas en el borde; bajo el 25 % laten en rojo. Muestran la vida en número y tienen muescas cada 10 %. La barra de energía brilla y su etiqueta salta cuando el súper queda listo. El contador es un anillo que se vacía con el tiempo, late cada segundo y se pone rojo en los últimos diez. Los anuncios (ROUND, ¡PELEA!, K.O., TIEMPO, ¡VICTORIA!, DERROTA, EMPATE) son letras 3D que caen sobre una franja con sacudida y golpe sonoro: la victoria suma rayos dorados y lluvia de chispas; la derrota, un velo rojo y brasas que caen. `src/ui/EpicBanner.ts` concentra los anuncios y sus estilos; `tests/hud.spec.ts` los verifica. La duración de la entrada de ronda y del cierre no cambió.

## Modo «Caída Libre»

Pelea de plataformas de **2 a 6 luchadores**, todos contra todos, sobre islas frente a Arica. En el
menú, **Elegir modo → Caída Libre**; luego cuántos luchadores y cuántas personas, y en su selección:
cada puesto (luchador y Jugador o CPU), **Mapa** (9 arenas), **Vidas** (1 a 5),
**Tiempo**, **Objetos** (*Todos*, *Solo Completo* o *Ninguno*) y la dificultad de la CPU.

En *Cuevas de Anzota* se puede volver por las cornisas laterales. En *Viaducto de Lluta*
un carro cruza el vacío entre dos tramos de vía. En *Salar de Surire* dos plataformas suben
y bajan por turnos a los lados de la isla central. También puedes elegir *Isla del Morro*,
*Playa Chinchorro*, *Plaza de la Catedral*, *Muelle de Pescadores* (con plataforma móvil
horizontal), *Templo Antiguo* y *Azotea de Rascacielos* (con elevador vertical).

- Los golpes no quitan vida: suman **%**. Mientras más % tiene un luchador, más lejos sale volando
  (los livianos vuelan más).
- Salir por los lados, por arriba o caer al vacío quita una vida; el luchador vuelve sin daño y
  parpadeando, invulnerable por 2 segundos. Gana el último que conserve vidas.
- Para volver: doble salto, **agarre de borde** (*ledge grab*) automático al caer junto a una orilla
  sólida (salta o pulsa hacia adentro para subir, ↓ para soltarte) y, en el aire, el botón
  **especial** (O / RT / SP) es un salto fuerte hacia arriba, una vez por cada viaje al aire. **↓**
  sobre una plataforma flotante la atraviesa.
- **Objetos chilenos en combate:**
  - **Polar, Toffe y Patón** aparecen al azar como retratos con la opción de objetos «Todos». Polar salta hacia el rival más cercano, Toffe ladra en zona y Patón embiste en línea y puede alcanzar a varios rivales. En Clásico, el tercer golpe de un combo llama automáticamente a la siguiente mascota en ese orden, con al menos 4,5 segundos entre llamadas de cada luchador.
  - **El Completo Italiano volador:** aparece al azar cruzando la arena con alas doradas. La CPU y
    los jugadores pueden perseguirlo y golpearlo; quien lo rompe recibe carga completa de **Súper**
    (aura dorada y etiqueta `★ SÚPER`) y puede lanzar la cinemática de su personaje en tierra con
    **O / RT / SP** para rematar y mandar a volar al rival.
  - **Empanada de pino:** cae sobre las plataformas y recupera **−25 %** de daño acumulado.
  - **Monster** aumenta la velocidad de movimiento un 25 % durante 8 segundos.
  - **Merkén** aumenta el daño de los golpes un 25 % durante 8 segundos. Se puede combinar con la Monster.
  - **Bolsa de la feria** tiene un 50 % de dar empanada, Monster o merkén y un 50 % de traer ají bravo, que suma 12 puntos de daño.
  - **Olla de porotos** avisa con un círculo al tocarla. Tras 1,4 segundos, su vapor golpea a quienes sigan dentro por 22 puntos.
  - **Trompo chúcaro** sale hacia donde miras y vuelve en 1,6 segundos. Golpea por 14 puntos una vez por luchador y puede alcanzarte al regreso.
- Quién juega: J1 con su teclado, el primer mando o el joystick táctil; J2 con su teclado o el
  segundo mando si el rival es «Jugador 2»; un tercer y cuarto mando conectados se suman como J3 y
  J4. Los demás puestos son CPU (en práctica, muñecos). Se puede activar **Modo 2 Equipos** (Azul
  vs Rojo, sin fuego amigo) y elegir color por puesto. Abajo van los contadores **sin marco**
  (solo retrato, `%` grande con color dinámico según gravedad y puntos de vidas), y arriba salen
  píldoras compactas para los objetos sin tapar la pantalla.

## Jugar en red (misma Wi-Fi o desde itch.io sin servidor)

El modo **En red** funciona de dos formas automáticas, sin encender ningún servidor externo:

- **Desde itch.io / GitHub Pages (P2P WebRTC gratuito):** al entrar a **Elegir modo → En red**, el
  juego usa `P2pTransport` (WebRTC P2P con señalización descentralizada por Nostr). Uno crea la sala,
  toca **Copiar enlace** (o comparte el código de 4 letras) y el otro entra abriendo el enlace
  directo `?room=XXXX` o tocando **Pegar código**. En la misma Wi-Fi, WebRTC conecta los dispositivos
  directamente en red local.
- **Sin internet en la misma Wi-Fi (`npm run lan`):**
  1. En un PC de la casa: `npm run lan`. Compila el juego y muestra direcciones como
     `http://192.168.1.87:3030`.
  2. Abre esa dirección en cada celular o PC conectado a la misma Wi-Fi.
  3. Entra a **Elegir modo → En red**: las salas abiertas aparecen en la lista automáticamente.

En la sala cada jugador elige su **apodo**, su luchador y su **color** (Original, Amatista, Menta
o Coral), los invitados pueden marcarse **Listos** y el anfitrión puede cambiar de modo
(*Clásico ↔ Caída Libre*), vidas y cantidad de luchadores sin cerrar la sala. Durante la pelea,
todos los jugadores ven las **cinemáticas completas de Súper**, escuchan las **voces y efectos** de
cada personaje, ven el **contador de combos**, los avisos compactos de **El Completo** y los
objetos, un indicador de latencia (`Red: XX ms`) y aviso de reconexión si se congela la señal. El
clásico es para 2 personas; Caída Libre, hasta 6 (los puestos que falten los juega la CPU). Al
terminar, todos vuelven juntos a la sala para revancha. Si alguien se va en Caída Libre, su luchador
continúa como CPU.

## Jugar en el celular

Se juega en horizontal: en vertical aparece «Gira el teléfono» y, si había una pelea, queda en
pausa. En la portada, el botón de la esquina activa la pantalla completa (en Android también fija la
orientación horizontal; iOS no lo permite y basta con girar el teléfono). Todos los menús se usan
con toques, el movimiento usa un **joystick virtual analógico** (con deslizamiento de 360°,
diagonales y doble toque para dash), el botón **SP** brilla en dorado pulsante cuando el Súper está
listo, y el botón **II** abre la pausa.

En **Configuración → Táctil y calidad**: tamaño de los botones (80 / 100 / 120 %), opacidad, modo
zurdo (**joystick a la derecha**), **joystick flotante** (aparece donde apoyas el pulgar), vibración
al golpear (Android; iOS no tiene vibración web) y **Calidad gráfica**: «Rendimiento» (por defecto
en pantallas táctiles) quita los efectos caros y el video de la selección; «Alta» los mantiene.

Al abrir el juego solo se descarga lo del menú (~9 MB); cada luchador se baja la primera vez que
pelea, con la pantalla de carga.

**Instalarlo y jugar sin conexión.** Desde el sitio publicado (build), el navegador ofrece
«Instalar app» o «Agregar a pantalla de inicio». El juego queda disponible sin conexión contra la
CPU con los luchadores que ya peleaste al menos una vez con conexión (las canciones MP3 y el video
de la selección no se guardan; sin conexión suena la música original). El service worker solo se
activa en el build, no en `npm run dev`.

**Probar en un teléfono real** (misma red Wi-Fi que el PC):

```sh
npm run dev -- --host
```

Vite muestra una dirección `Network: http://192.168.x.x:3000`; ábrela en el navegador del
teléfono. Para probar la app instalable y el modo sin conexión hace falta el build servido por
HTTPS (por ejemplo GitHub Pages): los service workers solo funcionan en `localhost` o con HTTPS.
`node scripts/measure-load.mjs` mide la descarga hasta el menú y `node scripts/measure-fps.mjs`
compara los fps de las dos calidades en una ventana de teléfono emulada.

## Controles

| Acción | Jugador 1 | Jugador 2 | Mando |
| --- | --- | --- | --- |
| Moverse | A / D (y ← / → jugando solo) | ← / → | Cruceta o stick |
| Saltar / doble salto | W (y ↑ jugando solo); otra vez en el aire | ↑ | Arriba |
| Agacharse | S (y ↓ jugando solo) | ↓ | Abajo |
| Puño suave / fuerte | J / K | Insert / Inicio, o Num 4 / Num 5 | X / Y |
| Patada suave / fuerte | U / I | Supr / Fin, o Num 1 / Num 2 | A / B |
| Bloquear de frente | L | AvPág o Num 3 | RB o LT |
| Súper del personaje (energía completa) | O | RePág o Num 6 | RT |
| Dash adelante / atrás | Espacio (+ A atrás), o doble toque D / A | Retroceso o Num + (+ ← atrás), o doble toque → / ← | LB (+ atrás) |
| Provocar | P | Num 0 | Back |
| Pausa | Esc o botón de pantalla | Esc | Start |

El mando 1 controla al jugador 1 y el mando 2 al jugador 2. Las teclas de J1 y J2 se cambian en **Configuración → Teclas de J1 y J2**.

| Acción general | Teclas |
| --- | --- |
| Activar / silenciar música | M o botón de música |
| Volumen de música | , / . o botones − / + |
| Ver colisiones (depuración) | F1 en combate |
| Cambiar escenario | F2 |
| Pantalla completa | F11 o Configuración |

En el menú: flechas o W/S para elegir, Enter para confirmar. En el selector: A/D o ←/→ para cambiar color o escenario, Tab para cambiar de lado al elegir luchador o alternar entre Arica y los escenarios clásicos al elegir escenario, X para la dificultad de la CPU, Enter para avanzar y Esc para retroceder. En el arcade: ←/→ luchador, ↑/↓ color, Enter para pelear y Esc para volver. En la galería: flechas para recorrer animaciones, 1–0 para selección directa, A para girar, F2 para cambiar fondo y Esc para volver.

El segundo salto permite superar la altura del rival y cambiar de lado manteniendo A/D o las flechas. Hay un máximo de dos saltos por vuelo; se recuperan al aterrizar. Mantener la tecla pulsada no activa saltos adicionales. La CPU también puede usar el doble salto; el muñeco de práctica sigue siendo pasivo.

Los impactos tienen cuatro sonidos originales: suave, fuerte, especial y bloqueo. Solo se reproducen al conectar, una vez por golpe; los ataques que fallan o alcanzan a un personaje invulnerable no suenan. El navegador habilita el audio al interactuar con el juego. Los WAV están en `public/assets/audio/` y se pueden regenerar con `node scripts/generate-sounds.mjs`.

La interfaz tiene tres sonidos propios, generados con `node scripts/generate-menu-sounds.mjs`: `menu-impact` (golpe grave al caer el título y el VS), `menu-whoosh` (barrido de aire en transiciones y cambios de luchador) y `menu-move` (tic al mover el cursor). Los navegadores bloquean el audio hasta el primer clic o tecla, así que la primera entrada de la portada es muda; después suenan siempre.

## Súper y música

**O** activa el súper de Tilin únicamente con **100 % de energía** y estando en el suelo. La barra empieza vacía: un golpe normal acertado aporta el doble de su daño más 6 puntos; recibirlo aporta su daño más 2. Un contacto bloqueado aporta 4 al atacante y 8 al defensor. Fallar o esperar no carga energía. La barra se limita a 100 y cada intento consume toda la carga, aunque falle o se bloquee. La CPU sigue las mismas reglas.

Tras 0,35 segundos de anticipación, Tilin libera el **golpe sónico inicial**. Un bloqueo frontal con **L**, un doble salto bien sincronizado o salir del alcance evitan que se confirme el súper. Bloquear esta onda no quita vida. Un golpe recibido durante la preparación o antes de que conecte la onda la cancela. El daño masivo nunca se aplica al fallar.

Si el primer golpe conecta sin bloqueo, comienza **Canto resonante**: retrato de Tilin cantando, ondas musicales, cinco pulsos y remate, durante 3 segundos. Sus siete impactos suman **60 de daño** y dejan al rival aturdido durante 0,9 segundos. Durante la secuencia se detienen el reloj y los movimientos; su daño no recarga energía. El K.O. se resuelve al finalizar la secuencia. **Esc** pausa también la animación y su sonido; reiniciar o salir limpia el efecto. El movimiento reducido del navegador elimina las sacudidas y el desplazamiento de las ondas.

El retrato original está en `public/assets/effects/tilin-super-canto.png`, generado con ImageGen integrado. El prompt y la dirección visual están en `art/super-canto/`. `node scripts/generate-super-sound.mjs` regenera el crescendo vocal y sus impactos originales; `node scripts/inspect-super.mjs` guarda capturas y verifica el daño de la secuencia completa.

**César — Furia del i30:** con la barra al 100 %, **O** intenta un agarre de corta distancia. La preparación permite interrumpirlo con un golpe; bloquear de frente con **L**, saltar o alejarse evita la secuencia. Cada intento consume la barra. Al conectar, el agarre causa 4 de daño, el lanzamiento 12 y el atropello 44: **60 en total**. La secuencia dura 5,8 s, detiene el reloj y no recarga energía. César regresa al punto donde agarró; el rival queda aturdido en el extremo opuesto. Incluso un golpe fatal espera al regreso con la Monster antes de cerrar la ronda. Esc pausa también el motor; cancelar o reiniciar elimina el auto y todo daño pendiente. El movimiento reducido elimina las sacudidas y las estelas rápidas.

Los recursos de la secuencia están en `public/assets/effects/cesar-drive/`, `cesar-drive-fluid/` y `tilin-reaction/` (WebP transparentes). `node scripts/generate-drive-sound.mjs` regenera el audio original de agarre, lanzamiento, puerta, motor, atropello y lata. `node scripts/inspect-drive.mjs` revisa ambas direcciones y guarda las capturas y el informe en `artifacts/cesar-drive/`; acepta `GAME_URL` para revisar una compilación de producción.

La música de menú reproduce *Cinturão de Elite* y la de combate *Hardline Beatdown*, ambas creadas con IA por Jorell (configurables desde **Configuración** para volver a las pistas originales sintetizadas de 96 BPM y 128 BPM, que también sirven de respaldo automático). La pausa detiene la música del combate; al cambiar de escena no se superponen pistas. **M** silencia solo la música, manteniendo audibles los golpes, el locutor y los súpers. Las tipografías empaquetadas (Chivo, Anton y Black Ops One, esta última en títulos y nombres) usan licencia SIL OFL 1.1. Edo SZ se retiró del build para poder publicar (queda en `art/legacy-public/`). `node scripts/generate-music.mjs` regenera las pistas sintetizadas originales sin grabaciones externas.

## Verificar

```sh
npx playwright install chromium
npm run lint
npm run check
npm test
npm run build
npm audit
```

`npm run lint` revisa el código con ESLint y typescript-eslint; `npm run check` revisa los tipos.

Las pruebas ejecutan el juego real en Chromium: controles al cambiar de lado, interrupción de ataques, tiempos de recuperación, caídas sin animación GET_UP, colisiones, bloqueo frontal, daño único por golpe, CPU, práctica, empate, pausa, reinicio, retorno al menú, reapertura de galería, carga fallida, adaptación de pantalla, bloqueo con aturdimiento y empuje, hitstop, combos, dificultad de la CPU, modo arcade, dos jugadores con teclado y mandos simulados, reasignación de teclas y herramientas de práctica. La instrumentación queda en las pruebas, fuera de la aplicación.

`npm test` inicia Vite automáticamente si no hay servidor en el puerto 3000. `npm run test:ui` abre el explorador de pruebas.

Para una comprobación visual adicional, con el servidor activo:

```sh
node scripts/inspect.mjs
node scripts/inspect-sprites.mjs
node scripts/inspect-sonic.mjs
node scripts/inspect-arica.mjs
node scripts/simulate-balance.mjs   # CPU contra CPU: Tilin vs César
```

Las capturas se guardan en `artifacts/` y el script falla ante errores de ejecución o de recursos. Puede apuntarse a otro servidor con la variable `GAME_URL`.

## Compilar y servir

```sh
npm run build
npm run preview
```

Servir `dist/` mediante HTTP. No abrir `index.html` como archivo local. Phaser aporta la mayor parte del bundle; Vite puede mostrar un aviso de tamaño, sin impedir la compilación.

Para servirlo desde una subcarpeta (por ejemplo `https://usuario.github.io/Mugen-Family/`), compilar con `BASE_PATH`: todas las rutas `/assets/...` se cargan bajo esa base (`src/config/assetBase.ts`).

```sh
BASE_PATH=/Mugen-Family/ npm run build
```

### Integración continua y GitHub Pages

- `.github/workflows/ci.yml` corre lint, tipos, build y las pruebas Playwright en cada push y pull request.
- `.github/workflows/pages.yml` publica en GitHub Pages **solo a mano**. Para usarlo: en el repositorio, **Settings → Pages → Source: GitHub Actions**, y luego **Actions → Publicar en GitHub Pages → Run workflow**. Compila con `BASE_PATH=/<nombre-del-repositorio>/`. Nada se publica solo.

## Recursos y animaciones

Las 23 hojas originales de César están en `public/assets/characters/cesar-v2/`, enlazadas desde su manifiesto estable en `public/assets/characters/cesar/manifest.json`. El levantamiento toma como referencia la pose final de pie; los puños, patadas y pisotón muestran su contacto durante la ventana activa del ataque. `node scripts/inspect-cesar.mjs` genera las hojas de contacto y una galería animada con pausa en `artifacts/cesar-v2/preview.html`, y permite revisar los 276 cuadros de aquella serie.

La serie inicial de Tilin reunió **276 cuadros en 23 animaciones**. A las hojas de `public/assets/characters/tilin-v2/` se suman seis hojas en `public/assets/characters/tilin-v3/`: canto (sustituye el antiguo especial), aturdimiento, puño aéreo, patada aérea, segundo salto y aterrizaje. Las animaciones aéreas se activan con los mismos botones de ataque mientras se salta; aterrizar reproduce una recuperación breve que se puede cancelar moviéndose o saltando.

Las hojas se generaron mediante ImageGen integrado usando a Tilin como referencia. Los prompts completos, la procedencia y la dirección visual están en `art/tilin-v2/` y `art/tilin-v3/`. La nueva tanda contiene 72 cuadros, de los cuales 60 amplían la biblioteca y 12 sustituyen el especial anterior.

El manifiesto activo sigue en `public/assets/characters/tilin/manifest.json`. Declara la cuadrícula 4×3, velocidades y cuadros de impacto. El cargador conserva la transparencia original, busca los espacios transparentes entre cuadros, normaliza la escala y alinea el suelo. Ambos luchadores comparten las texturas procesadas. Los ataques sincronizan sus poses de anticipación, impacto y recuperación con los tiempos de combate.

Los JPG originales permanecen intactos. El manifiesto anterior está respaldado en `art/tilin-v2/original-manifest.json`; el cargador mantiene compatibilidad con sus hojas de tres cuadros y fondo verde. Si falta `GET_UP`, la recuperación conserva su alternativa segura. Si falla la descarga de recursos, se muestra una opción para reintentar.

`inspect-sprites.mjs` necesita el servidor de desarrollo en el puerto 3000. Guarda capturas, hojas de contacto y mediciones de los 276 cuadros en `artifacts/tilin-v2/`, y falla si encuentra cuadros vacíos, transparencia ausente, recortes en los bordes o errores de ejecución. `inspect-sonic.mjs` ejecuta la inspección actual del súper y guarda la barra cargada, la onda, el retrato, los impactos y la recuperación en `artifacts/super-canto/`.

## Plantel unificado y estaturas

Los siete luchadores tienen 1572 poses en 205 animaciones. El combate y los retratos del selector usan las estaturas de Tata (165 cm), Tilin (167 cm), Pai (170 cm), Mai (180 cm), Joako (181 cm), Jorell (182 cm) y César (183 cm). Jorell conserva sus proporciones, lentes y dos tatuajes de dragón en el brazo del reloj. Las 192 poses de Mai incluyen su enterito floral y cuatro movimientos con la escoba plana de cerdas verdes.

Los PNG, prompts y registros de ImageGen están en `art/roster-unified/`; los activos del juego en `public/assets/characters/*-unified/`. Para reconstruir esta revisión se usa `node scripts/pack-roster.mjs`. La auditoría y capturas del plantel se generan con `node scripts/inspect-roster.mjs` y Vite en el puerto 3018.

El reposo de Jorell usa 12 cuadros registrados para mantener los pies en su sitio. Las cinemáticas de César y Sofía/Tilin usan el mismo acabado pintado: entrada al i30, regreso con Monster, canto y reacciones. El canto conserva el escenario elegido. Fuentes y prompts: `art/super-unified/`. Las capturas de los dos sentidos se generan con `node scripts/inspect-drive.mjs` y `node scripts/inspect-super.mjs` (preview en 4173 o `GAME_URL`); esta revisión está guardada en `artifacts/super-unified/production/`.
