# Jugar sin conexión, y la casita

Nace de `observations/sin-conexion.md` (6 nov 2026). Ella entra al jardín cuando quiera, sola y sin internet. Lo que
hagan en la casita y por el mundo queda, y se junta con lo de Jorge cuando vuelve la conexión. Ella pasa muchas horas
sin conexión, lo extraña y se aburre: el mundo tiene que acompañarla y divertirla aunque él no esté.

Estados: *decidido* (regla de Jorge), *tentativo*, *borrador* (propuesta de Claude, esperando a Jorge), *después*,
*idea*, *rechazado*.

## Glosario

- **App:** el juego instalado en la pantalla de inicio del iPhone («Agregar a inicio» en Safari). Abre sin barra del
  navegador y guarda todo lo descargado.
- **Sin conexión:** el teléfono no llega al servidor (sin datos, o con la computadora de Jorge apagada). Para el juego
  es lo mismo.
- **El mundo:** lo que Jorge arma en el editor (árboles, caminos, zonas, textos). Tiene versiones.
- **Lo que queda:** lo que ellos dos cambian jugando y permanece entre visitas: la casita (cómo está decorada y
  pintada), las flores del jardín, las notitas. Es distinto del mundo: no lo toca el editor.
- **Cambio:** una cosa que pasó en lo que queda («pintó la pared de rosa», «dejó una notita aquí»), con quién, cuándo
  y un nombre único.
- **Juntar:** poner los cambios de ella y los de él en una sola historia cuando el teléfono vuelve a llegar al
  servidor.
- **Notita:** un mensaje que uno deja en un lugar del mundo para que el otro lo encuentre.

## Entrar

- **SC-1** *decidido* — Ella entra sin necesitar a Jorge: abre la app y está en el jardín.
- **SC-2** *decidido* — La contraseña va primero, una sola vez y con conexión; después se baja el juego y no se vuelve
  a pedir. *borrador*, por cómo funciona el iPhone: la app instalada no comparte lo guardado con Safari, así que la
  contraseña se pide al abrir la app instalada por primera vez (no en Safari). Orden: abrir el enlace en Safari →
  «Agregar a inicio» → abrir la app → contraseña → se baja todo → listo.
- **SC-3** *decidido* — La sala de espera se va. Las herramientas de anfitrión de Jorge (lanzar el baile, la bot, el
  estado del audio) van en un panel suyo dentro del jardín.
- **SC-4** *borrador* — Si Jorge está conectado cuando ella entra (o llega después), aparece en el jardín y juegan
  juntos como hoy. Si no, ella está sola. No hay que esperar a nadie.
- **SC-5** *borrador* — Una marca discreta dice si hay conexión y si él está (por ejemplo, un puntito y «Jorge está
  aquí»). Sin avisos que asusten cuando no hay conexión.

## Descargado en el teléfono

- **SC-6** *decidido* — El juego queda descargado: la app abre y funciona sin internet.
- **SC-7** *borrador* — Se guarda todo: el juego, los personajes, la canción, las fotos y sonidos, y la última versión
  del mundo (hoy son unos 5 MB). Con conexión, la app baja lo que cambió (juego nuevo o mundo nuevo) en silencio y lo
  usa la próxima vez que se abre.
- **SC-8** *tentativo* — Dirección fija con Cloudflare Pages (Jorge, 6 nov: «probablemente»). Una app instalada queda
  atada a su dirección; con el túnel rápido de hoy cambiaría cada vez.
- **SC-8a** *decidido* — La forma de encontrar al servidor tiene que ser gratis (Jorge, 6 nov).
  *borrador*: el juego vive en Pages (dirección fija, gratis) y el servidor sigue en la computadora de Jorge con el
  túnel rápido de siempre, cuyo enlace cambia. Para que el juego lo encuentre, Pages guarda además una notita con el
  enlace de hoy (`servidor.json`). Un comando de Jorge abre el túnel, lee el enlace nuevo y actualiza esa notita (unos
  segundos). La app la lee al abrir; si no la encuentra o el servidor no contesta, juega sin conexión. Todo gratis y
  dentro de Cloudflare, que ya se sabe que funciona desde Cuba.
  Descartadas: un túnel fijo (necesita un dominio pagado); un dominio gratis de eu.org (tarda semanas en aprobarse,
  queda como plan B); Tailscale Funnel (no está claro que funcione desde Cuba).
- **SC-9** *borrador* — Una página de referencia con los pasos para instalar. Jorge se lo explica él mismo; la página
  es solo para tenerla a mano.

## Jugar sola

- **SC-10** *decidido* — Sin conexión ella puede interactuar con el mundo.
- **SC-11** *borrador* — Sin conexión funciona todo lo que no necesita al otro:
  - caminar, correr, saltar y llamar;
  - los animalitos (los mueve el propio teléfono con las mismas reglas que el servidor);
  - el bosque que reacciona;
  - sentarse en el banco;
  - la casita y las notitas.
- **SC-12** *decidido* — Sola, en lo que es de a dos (el baile del claro, los minijuegos de a dos), no ocurre nada
  especial: simplemente no empieza, porque falta el otro.
- **SC-13** *decidido* — Los mensajes del chat que se escriban quedan en el historial. *borrador*: sin conexión se
  guardan en el teléfono y se mandan al volver; en el historial aparecen con la hora en que se escribieron.

## La casita

- **SC-20** *decidido* — Hay una casita en el mundo (SV-3: en el mismo mapa) que se puede decorar, pintar y donde se
  dejan notitas. Es lo principal de lo que queda.
- **SC-21b** *decidido* — Ella puede mover lo que puso Jorge (Jorge, 6 nov), y al revés.
- **SC-21** *decidido* — Decorarla. *borrador*: muebles y adornos que se eligen de lo que ella tiene (lo encontrado,
  SC-65) y se ponen, giran, mueven o quitan. La lista es de Claude (Jorge, 6 nov), cosas bonitas y coquette: ver
  «Muebles y adornos».
- **SC-22** *decidido* — Pintarla eligiendo colores y patrones (Jorge, 6 nov). Dibujar a mano queda para después.
  *borrador*:
  - **Qué se pinta:** cada pared por dentro, el piso, la puerta y las ventanas de afuera, y el techo.
  - **Colores:** rosa empolvado, rosa chicle, durazno, crema, blanco perla, lila, lavanda, menta, celeste bebé y vino.
  - **Patrones de pared:** liso, rayas finas, lunares, cuadrillé vichy, florecitas, corazoncitos, moñitos, y medio y
    medio (friso abajo, papel arriba).
  - **Pisos:** madera clara, madera blanca, damero rosa y crema, baldosas de florcitas y alfombrado.
- **SC-22a** *después* — Dibujar a mano en las paredes.
- **SC-23** *decidido* — Plantar flores en el jardín de la casita.
- **SC-24** *decidido* — Notitas en la casita.
- **SC-29** *decidido* — Claude elige dónde va la casita, y el juego empieza ahí (Jorge, 6 nov). Es una casita de
  cuento, muy bonita. *borrador*:
  - **Dónde:** en un claro propio, el centro del bosque nuevo. De ahí salen los caminos hacia las zonas de siempre (la
    fuente, el banco, el claro del baile, la feria) y hacia lo nuevo.
  - **Cómo es por fuera:**
    - techo redondeado de tejas como escamas, rosa viejo, con chimenea de piedra y humito;
    - paredes crema con vigas de madera;
    - puerta redonda con corazón calado;
    - ventanas con postigos y jardineras de flores;
    - una enredadera de rosas sobre la puerta;
    - farolitos y una guirnalda de luces.
  - **Alrededor:** cerca blanca de estacas con portoncito, sendero de piedras, el buzón con banderita (SC-60), el
    jardín donde se plantan flores (SC-23), y un columpio colgado de un árbol.
  - **Por dentro:** un cuarto grande con un rincón para la cama bajo una ventana redonda, y un altillo que se agrega
    después.
  - **Al entrar:** la cámara entra con ellos y sigue igual de cerca (SC-29a).
- **SC-29a** *decidido* — Siempre inmersivo: nada de techo que se quita ni vista de casita de muñecas. Ella y Jorge
  entran a la casa y la recorren cómodamente (Jorge, 6 nov). *borrador*:
  - **Más espacio adentro:** el interior es más amplio que una casa real, con puertas anchas y pasillos de al menos
    1,6 m, para que quepan los dos sin trabarse.
  - **La cámara:** adentro se acerca y baja; las paredes y muebles que quedan entre la cámara y el personaje se
    desvanecen (como SV-15), y la cámara nunca atraviesa una pared hacia afuera.
  - **Decorar desde el personaje:** se camina hasta el lugar, «Poner», y el mueble aparece delante; se gira y se
    acomoda con botones.
- **SC-29b** *rechazado* — Quitar el techo y mirar desde arriba (casita de muñecas). Jorge quiere que sea inmersivo
  siempre.
- **SC-25** *borrador* — La cama de SV-21: «Acostarnos»; se acuestan juntos (como el banco, donde ella se recuesta en
  su hombro).

## Notitas por el mundo

- **SC-26** *decidido* — Jorge le deja notitas por el mundo y ella las encuentra; ella también le puede dejar notitas a
  él.
- **SC-27a** *decidido* — Las notitas de él y las de ella se ven distintas. *borrador*: las de él, sobre celeste con un
  lacre de corazón; las de ella, sobre rosa con un moñito.
- **SC-27b** *decidido* — Solo quien la escribió la puede borrar. Al recogerla, sale del mundo y pasa a guardarse en un
  archivo dentro de la casita (Jorge, 6 nov). *borrador*: el archivo es un cofre o un fichero junto al escritorio,
  donde se releen todas las recogidas, ordenadas por fecha y separadas por quién las escribió.
- **SC-27** *borrador* — Una notita es un sobrecito en el suelo, en el lugar donde se dejó. Brilla un poco para que se
  vea de lejos. Al acercarse, «Leer», y se recoge (SC-27b).
- **SC-28** *borrador* — Para dejar una notita: un botón «Dejar notita» donde uno está parado, y se escribe el texto.
  Jorge también puede ponerlas desde el editor, para esconderlas en lugares pensados.

## Guardar y juntar

- **SC-40** *decidido* — Lo que ella hace sin conexión se sincroniza con el servidor cuando vuelve, y se concilia con
  los cambios de Jorge.
- **SC-41** *borrador* — Dos cosas distintas, que se juntan distinto:
  - **El mundo** es de Jorge. Ella lo recibe; nunca lo cambia. Si Jorge edita mientras ella está sin conexión, ella
    ve la versión nueva la próxima vez que se conecta. Ahí no hay nada que conciliar.
  - **Lo que queda** es de los dos. Cada teléfono guarda sus cambios en una lista; al volver la conexión manda los
    suyos y recibe los del otro. El servidor guarda la lista completa.
- **SC-42** *borrador* — Juntar no borra nada que alguien haya hecho:
  - Lo que se agrega (una flor, un mueble, una notita) se suma. Si dos cosas quedan en el mismo lugar, se corren un
    poco.
  - Si los dos cambiaron lo mismo (ella pintó la pared de rosa y él de lila), gana el cambio más reciente. El otro
    no se pierde: queda en la historia y se podría volver a él.
  - Si algo de lo que queda quedó encima de algo que Jorge agregó al mundo (ella plantó una flor donde él puso una
    fuente), se corre al lugar libre más cercano.
- **SC-43** *borrador* — Si la app se actualizó mientras ella estaba sin conexión, sus cambios igual se aceptan: la
  lista de cambios tiene que entenderse entre versiones del juego.

## Muebles y adornos

*borrador* de Claude, para que Jorge cambie lo que quiera. Coquette: rosas y crema, moños, encaje, perlas, corazones,
flores, un aire antiguo y dulce. Cada cosa en dos o tres colores de la paleta de SC-22.

- **Dormir:** cama con dosel de tul y moño arriba; edredón de volados; cojines de corazón; peluche de conejito; mantita
  tejida a los pies.
- **Sentarse:** sillón capitoné rosa; puf redondo de terciopelo; silla de mimbre con cojín; banco bajo la ventana con
  almohadones.
- **Tocador y mesas:** tocador con espejo ovalado, perfumes y un joyero; mesita de noche con lámpara de flecos;
  mesita redonda con mantel de encaje y juego de té; escritorio con papel de cartas y pluma.
- **Guardar:** cómoda pintada con flores; estante de libros con mariposas; baúl antiguo; perchero con sombrero de
  paja y bolso.
- **Luces:** lámpara de araña con caireles; guirnalda de lucecitas; velitas en frascos; lámpara de hongo; farolito de
  papel con forma de corazón.
- **Paredes:** espejo con marco de moños; cuadros (flores, un conejito, ellos dos); reloj de cucú; repisa de tazas;
  corona de flores secas; banderines de tela.
- **Piso:** alfombra redonda con flores; alfombra de piel blanca; alfombra en forma de corazón.
- **Plantas y flores:** florero de rosas; peonías; macetita colgante; jardinera de violetas en la ventana; ramito de
  lavanda seca.
- **Detalles:** gramófono; tocadiscos con discos; cajita de música con bailarina; pila de cartas atadas con cinta;
  jaula antigua con el pajarito (abierta); osito con moño; tetera humeante; pastel en su campana de vidrio.
- **Jardín:** bebedero para pájaros; mesita y sillas de hierro blanco; arco de rosas; macetas de cerámica; casita
  para pajaritos; columpio con flores en las cuerdas; farolitos clavados en el pasto.

## Ideas para acompañarla (para que Jorge elija)

Jorge eligió (6 nov) el buzón, las notas, las cosas escondidas y el resumen; las demás quedan como *idea*. Pensadas
para las horas en que ella está sola: que lo sienta cerca, que tenga algo nuevo cada día, y
que lo que haga le llegue a él.

**Sentirlo cerca**
- **SC-60** *decidido* (el buzón, Jorge 6 nov) — Notitas «para cuando…»: cartas que Jorge escribe de antemano, cada una con su sobre: «para cuando me
  extrañes», «para cuando no puedas dormir», «para cuando estés aburrida». Ella elige cuál abrir, en su buzón de la
  casita.
- **SC-61** *decidido* (las notas, Jorge 6 nov) — Notitas de voz: además de texto, Jorge graba su voz en una notita (y ella en las suyas). Oír su voz
  cuando lo extraña vale más que leerla. Son livianas (unos segundos, pocos KB) y quedan guardadas en el teléfono.
- **SC-62** Sus huellas: lo último que caminó Jorge deja un rastro suave (lucecitas o florcitas) que ella ve al
  entrar, y al revés. El jardín muestra que el otro estuvo ahí.
- **SC-63** Jorge «de recuerdo» (era SC-31): su personaje repite de verdad algo que hizo con ella en la última visita
  (un paseo, sentarse en el banco). Delicado: puede acompañar o puede doler; Jorge decide si va.
- **SC-64** El pajarito cartero: cuando llega algo de Jorge (al sincronizar), el pajarito de «Llamar» se lo trae
  volando y se lo deja en el buzón o en las manos.

**Algo nuevo cada día**
- **SC-65** *decidido* (a Jorge le gustó mucho; sigue en «Explorar como juego») — Cositas para encontrar: cada día aparecen por el bosque algunas cosas escondidas (un cuadro, una lámpara,
  una planta para la casita). Explorar, que es lo que más le gusta, sirve para decorar. Se pueden repartir para que
  duren hasta la próxima visita.
- **SC-66** Cosas que crecen de verdad: lo que planta tarda días reales en crecer y florecer; un conejito que se
  queda a vivir en la casita y la espera. Razones suaves para volver, sin castigo: nada se muere ni se pierde si ella
  no entra.
- **SC-67** Una búsqueda del tesoro de Jorge: notitas en cadena, cada una con una pista hacia la siguiente, y al final
  algo especial (una foto, una canción, un mueble para la casita).
- **SC-68** Cuenta regresiva a la próxima visita juntos: un calendario en la casita con una sorpresita por día.

**Lo que ella le deja a él**
- **SC-69** Fotos: una cámara en el juego para sacar fotos del jardín y de la casita, y colgarlas en la pared. Él las
  ve al entrar.
- **SC-70** *decidido* — «Mientras no estabas»: al entrar, cada uno ve qué hizo el otro (era SC-30): «Amanda plantó 3 flores y te
  dejó 2 notitas».

## Explorar como juego

Jorge (6 nov): «que meterse en el mundo para ella sea como un juego divertido», como las cosas escondidas que decoran la
casita (SC-65). Todas *idea*, para elegir. Se apoyan en lo que ya hay (saltar, llamar, animalitos, el bosque que
reacciona) y en el rediseño del bosque.

**Encontrar**
- **SC-79** *decidido* — El ciclo del juego: explorar, encontrar, volver a casa, decorar y ver lo que falta. Lo forman
  la libretita (SC-80), los materiales con la mesita de manualidades (SC-85) y los secretos de saltar y llamar
  (SC-81) (Jorge, 6 nov).
- **SC-79a** *decidido* — Lo que se encuentra lo reparte el juego, no Jorge, porque él también lo juega con ella
  (Jorge, 6 nov). Lo encontrado es de los dos (SC-41).
- **SC-80** *decidido* — La libretita: en la casita, un cuaderno con la silueta de todo lo que se puede encontrar, agrupado por
  zona («El arroyo: 3 de 5»). Se ve qué falta y dónde buscar, y da gusto llenarlo.
- **SC-81** *decidido* — Secretos que piden saltar o llamar: llamar junto a un árbol hueco y que salga una ardilla con algo; saltar
  sobre hongos para llegar a un nido en una rama; cruzar piedras saltando hasta una islita.
- **SC-82** Un animalito que ayuda: el conejito que se queda con ella (o el que más carga) la sigue y a veces escarba y
  desentierra algo. Llamarlo cerca de un lugar «tibio» lo hace escarbar.
- **SC-83** Lugares que se descubren: al llegar a un lugar nuevo aparece su nombre («El arroyo de las luciérnagas»), y
  en la casita hay un mapita del bosque que se va completando por donde ella caminó.
- **SC-84** Mensaje en una botella: en la orilla del estanque o del arroyo aparecen botellas; adentro, una notita de
  Jorge o una cosita para la casa.

**Juntar y armar**
- **SC-85** *decidido* — Recolectar materiales: pétalos que caen al sacudir los árboles, piñas, piedritas, flores del campo,
  plumas que dejan los pajaritos al volar. En la casita, una mesita de manualidades convierte materiales en adornos
  (guirnalda de flores, móvil de plumas, cuadrito de pétalos prensados).
- **SC-86** Colecciones que se completan: juntar todas las piezas de un juego (cuatro farolitos, todas las tazas)
  abre algo más grande: un columpio en el jardín, un balcón, una chimenea que se enciende.
- **SC-87** Un zorrito que intercambia: un zorro en un claro cambia cosas que ella junta por muebles que no se
  encuentran tirados. Le da a lo que junta un uso más.

**Volver**
- **SC-88** Cada momento tiene lo suyo: algunas cosas solo aparecen de noche o al amanecer (por la hora de Cuba), o
  cuando llueve. Volver a otra hora trae sorpresas. Se cruza con el ciclo de día y noche (SV-38).
- **SC-89** Estrellas fugaces: de noche, a veces cruza una; si ella está en un claro abierto y la mira, cae una
  estrellita que se puede colgar en la casita.
- **SC-90** *rechazado* (SC-79a: lo reparte el juego) — Lo que pone Jorge a mano: además de lo que aparece cada día (que el juego reparte solo), Jorge esconde
  desde el editor regalos pensados en lugares pensados. Los suyos se ven especiales (con un lacito).

## El bosque nuevo

- **SC-100** *decidido* — Hay que rediseñar el bosque y hacerlo mucho más grande para que se pueda explorar,
  manteniendo las zonas que ya existen (Jorge, 30 oct y 6 nov).
- **SC-101** *decidido* — Considerar el «culling» para que ande bien en su iPhone 7 (Jorge, 6 nov). *borrador*:
  - **Por parcelas:** el mapa se divide en parcelas cuadradas y se dibujan solo las que están cerca y a la vista.
  - **Árboles lejanos más simples:** a lo lejos, un árbol se dibuja con menos detalle.
  - **Niebla:** tapa el borde de lo que se dibuja.
  - **Lo invisible no se calcula:** los animales y el bosque que reacciona solo se mueven cerca de ellos.
  - **Meta:** 30 cuadros por segundo en el iPhone 7, medidos con el contador que ya existe (`FpsProbe`).
- **SC-102** *borrador* — El bosque nuevo va en su propio spec (`docs/bosque.md`): zonas, caminos, paisajes, dónde va
  cada secreto (SC-80 a SC-90) y cómo crece desde la casita.

## Plan por fases

*borrador* de Claude (6 nov). Todo se hace en la rama `casita` (carpeta `my-love-project-casita`, servidor en el 8797,
juego en `http://localhost:5209/?room=prueba-claude`). `master` y producción no se tocan hasta la fase 13.

**Cómo se trabaja cada fase**
- Se construye, se prueba en la sala de prueba (a tamaño iPhone, 375×667) y se hace un commit con lo que quedó.
- Al terminar, una nota corta en «Cómo va» (abajo): qué se hizo, qué se probó y qué falta ver.
- Las dudas chicas no frenan: se resuelven con un *borrador* y se anotan como pregunta para Jorge.
- Las fases marcadas **⏸ Jorge** necesitan algo de él (una decisión o su cuenta). Ahí se para y se le avisa; mientras
  tanto se adelanta la siguiente fase que no dependa de eso.

### Base: entrar sola y sin conexión

**Fase 1. Entrar sin sala de espera** (SC-1 a SC-5)
- La app entra directo al jardín. El panel de anfitrión de Jorge (lanzar el baile, la bot, el audio) pasa a un botón
  suyo dentro del jardín. Juntos o sola, sin esperar a nadie. La marca discreta de conexión y «Jorge está aquí».
- Prueba: entrar como ella sin Jorge; entrar los dos; que Jorge lance el baile desde su panel.

**Fase 2. Jugar sin servidor** (SC-10 a SC-13)
- Sin servidor, el teléfono hace de sala: mueve los animalitos con las mismas reglas (el código ya es compartido),
  caminar, saltar, llamar, el bosque. El baile y los minijuegos de a dos no empiezan (SC-12). El chat escrito sin
  conexión se guarda y se manda al volver, con su hora.
- Prueba: apagar el servidor de la rama y jugar; volver a prenderlo y ver que el chat llega y que se reconecta sola.

**Fase 3. La app instalable y descargada** (SC-2, SC-6, SC-7)
- Se instala en la pantalla de inicio (nombre, ícono, abre sin barra). Guarda el juego, los personajes, la canción,
  las fotos, los sonidos y el mundo. Con conexión baja lo nuevo en silencio y lo usa la próxima vez. La contraseña se
  pide en la app instalada, una sola vez.
- Prueba: el navegador del panel en modo «sin conexión» debe abrir y jugar. En el iPhone de verdad lo prueba Jorge
  (el panel no puede imitar «Agregar a inicio» de iOS).

**Fase 4. Dirección fija, gratis** (SC-8, SC-8a, SC-9) — Jorge ya inició sesión en Cloudflare (6 nov). La dirección
es `nuestra-casita.pages.dev` (Jorge, 6 nov). Ese nombre ya estaba tomado en Cloudflare: el proyecto quedó como
`nuestra-casita-a65.pages.dev` (ver pregunta 13).
- La app lee `servidor.json` para encontrar al servidor. Un comando de Jorge abre el túnel y actualiza ese archivo. La
  página de referencia para instalar.
- Se crea el proyecto en Pages, pero no se publica el juego ahí hasta la fase 13.

**Fase 5. Lo que queda: guardar y juntar** (SC-40 a SC-43)
- La lista de cambios: se guarda en el teléfono, se manda y se recibe al conectarse, el servidor guarda la lista
  completa, y las reglas para juntar (sumar, el más reciente gana, correr lo que quedó encima). Tiene que entenderse
  entre versiones del juego.
- Prueba: pruebas automáticas con dos teléfonos simulados que cambian cosas sin conexión al mismo tiempo y se juntan;
  y en la sala, dos pestañas (él y ella), una sin conexión.
- Esta fase va antes de la casita porque todo lo que sigue (pintar, muebles, notitas, flores, lo encontrado) se guarda
  con ella.

### El lugar

**Fase 6. Culling** (SC-101)
- Dibujar por parcelas, árboles lejanos simples, niebla como borde, y animales y reacciones solo cerca. Se mide con un
  mapa de prueba cuatro veces más grande que el de hoy, con la meta de 30 cuadros por segundo en el iPhone 7.
- Prueba: el contador de cuadros y cuántas cosas se dibujan, antes y después. Lo fino lo mide Jorge en su iPhone
  (o en uno parecido).

**Fase 7. El bosque nuevo: propuesta** (SC-100, SC-102) — Jorge (6 nov): «Sí, diseñalo. Ten sensibilidad y hazlo
bonito y divertido para ambos»; Claude lo diseña y construye sin esperar, y Jorge lo ajusta después.
- Un spec aparte, `docs/bosque.md`: el mapa más grande, sus zonas y paisajes, los caminos desde la casita, las zonas
  de siempre, y dónde va cada secreto. Con un dibujo del mapa para que Jorge lo mire y lo cambie.
- Bonito y divertido para los dos: Jorge también quiere jugarlo y divertirse con ella.

**Fase 8. El bosque nuevo: construirlo**
- Armar el mundo según lo que Jorge decidió en `docs/bosque.md`, como un mundo del editor (para que él lo pueda
  retocar). Las zonas de siempre se conservan.

### La casita

**Fase 9. La casita por fuera y por dentro** (SC-29, SC-29a, SC-25)
- La casita de cuento con su jardín y el buzón. El juego empieza ahí. Se entra por la puerta y se recorre: adentro
  la cámara se acerca, lo que tapa se desvanece y la cámara no atraviesa las paredes. La cama de los dos.
- Prueba: entrar y salir los dos juntos y de la mano, sin trabarse, a tamaño iPhone.

**Fase 10. Pintar y decorar** (SC-21, SC-21b, SC-22)
- Pintar paredes, piso, puerta, ventanas y techo con colores y patrones. Poner, mover, girar y quitar muebles. Primera
  tanda de unos 15 muebles y adornos de la lista; el resto en tandas.
- Prueba: decorar en una pestaña sin conexión y verlo aparecer en la otra al volver.

**Fase 11. Notitas, buzón y voz** (SC-24, SC-26 a SC-28, SC-27a, SC-27b, SC-60, SC-61)
- Dejar notitas por el mundo y en la casita; recogerlas y releerlas en el archivo; borrar las propias. El buzón con
  las cartas «para cuando…» que Jorge escribe. Grabar y escuchar notas de voz (se guardan en el teléfono para oírlas
  sin conexión).
- Prueba: dejar, recoger, borrar, y una nota de voz grabada en una pestaña que se oye en la otra.

### El juego de explorar

**Fase 12. Encontrar, juntar, armar** (SC-65, SC-79, SC-79a, SC-80, SC-81, SC-85)
- Lo que el juego reparte cada día, la libretita, los materiales (pétalos, piñas, plumas…), la mesita de manualidades
  y los secretos de saltar y llamar. Depende del bosque nuevo (fase 8).
- Prueba: un día simulado completo (repartir, buscar, recoger, armar un adorno y ponerlo en la casita).

**Fase 12b. El jardín y el resumen** (SC-23, SC-70)
- Plantar flores en el jardín de la casita y el resumen de «mientras no estabas» al entrar.

### Publicar

**Fase 13. Publicar** **⏸ Jorge**
- Juntar la rama con `master`, subir el juego a Pages, pasar los datos de producción y abrir el túnel con el comando
  nuevo. Jorge instala la app en el teléfono de ella.
- Necesita de Jorge: el permiso para publicar, y elegir el momento (no mientras estén jugando).
- Se publica todo junto cuando la casita esté lista (Jorge, 6 nov).

### Cómo va

(Se va llenando al terminar cada fase.)

- **Fase 1 (hecha, 6 nov).** Sin sala de espera: la sala del servidor empieza en el jardín y la app entra directo.
  El panel de anfitrión de Jorge está dentro del panel «Dev» del jardín: estado del teléfono de ella, «Traer a la
  Ella bot» (solo si ella no está) y «Reiniciar desde el principio» (dos toques; la bot se va). Ya no hay botón
  «Cerrar». Un mundo nuevo del editor se aplica cuando el jardín queda vacío o al reiniciar. Arriba al medio, la
  marca «Ella está aquí» / «Ella no está» / «Sin conexión» (sin rojos). Probado en la sala de prueba a 375 px: entra
  directo, la bot llega y la marca cambia, reiniciar la saca; la marca no toca los botones de arriba. La contraseña y
  cerrar sesión no cambiaron (cerrar sesión ya no tiene botón; solo pasa si la contraseña cambia).
- **Fase 2 (hecha, 6 nov).** Si en 3 s no contesta el servidor, se entra igual con el último mundo guardado (las fotos
  o sonidos que no se pudieron bajar faltan hasta que vuelva). La app ya sabe su puesto por el rol. El otro, si no
  está (sin conexión o sin entrar), no se ve y su cuerpo queda fuera del mapa; ya no queda transparente ni el mundo
  se pone gris (eso queda solo para cuando está pero se cortó un momento). Sin conexión el teléfono mueve los
  animalitos con las mismas reglas: llamar los trae, «Mano» agarra y suelta. El chat escrito sin conexión queda en
  el historial como pendiente (guardado en el teléfono) y se manda al volver con su hora; el servidor lo pone en su
  lugar. Al volver, el servidor la deja donde quedó (mensaje `place`). Probado apagando y prendiendo el servidor de
  la rama: entra sola, camina, llama (un conejito vino de 9 m a 1,5 m), agarra, el chat llega con su hora y al
  reconectar sigue en el mismo lugar. *borrador*: si cargaba un animalito al volver la conexión, lo suelta (manda el
  servidor). Sin conexión no se disparan las zonas (textos, campanitas, luces), porque las coordina el servidor.
- **Fase 3 (hecha, 6 nov).** La app se llama «Nuestra casita», con ícono propio (una casita de cuento al atardecer
  con humito de corazón, `client/scripts/make-icons.py`), y abre a pantalla completa desde la pantalla de inicio.
  Un service worker guarda todo el juego (22 archivos, unos 3,5 MB: sin los archivos de trabajo de los modelos) y
  las fotos y sonidos del mundo, por su nombre (no por la dirección del servidor, que cambia). Cada compilación
  genera una versión nueva; el teléfono la baja sola con conexión y la usa la próxima vez que abre la app. Probado:
  con el servidor y todo apagado, la página abre desde lo guardado y entra al jardín «Sin conexión», con personajes y
  canción. Falta en el iPhone de verdad: «Agregar a inicio» y que abra sin barra (lo prueba Jorge). Ojo al
  desarrollar: si se prueba el juego compilado en el mismo puerto que el de desarrollo, después hay que dar de baja
  el service worker (en desarrollo se da de baja solo, pero solo si llega a cargar).
- **Fase 4 (hecha, 6 nov).** Proyecto de Pages creado en la cuenta de Jorge: `nuestra-casita-a65.pages.dev` (vacío
  hasta la fase 13). Cloudflare ahora ofrece Pages dentro de Workers; se creó en el Pages de siempre para tener la
  dirección `.pages.dev`. El juego busca `servidor.json` al abrir (sin esperar más de 2 s), recuerda el último
  servidor conocido y la conexión toma el nuevo sola. Comando para Jorge: `npm run produccion` (en la carpeta del
  proyecto) levanta el servidor de producción y el túnel, y cuando el túnel da su enlace lo sube a Pages en
  `servidor.json`; Ctrl-C apaga todo. Página de referencia: `/instalar.html` (los pasos de Safari → Agregar a
  inicio). Probado en local: el juego compilado en una dirección encontró al servidor en otra por `servidor.json`,
  bajó el mundo y se conectó. Falta probarlo con Pages de verdad (fase 13).
- **Fase 5 (hecha, 6 nov).** «Lo que queda» es una lista de cambios (`shared/src/keep.ts`): poner o cambiar campos de
  una cosa, quitarla, o sumar a un contador. El estado es el resultado de aplicarlos en orden de hora (empates: por
  quién y por nombre), así que da igual en qué orden lleguen. Juntar: lo nuevo se suma; si los dos cambian el mismo
  campo gana el más reciente, cada campo por separado (mover y pintar la misma cosa no se pisan); quitar gana sobre
  lo anterior, y si el otro la cambia después (sin saber), vuelve entera; los contadores se suman. Lo que queda
  encima de otra cosa se corre al dibujarlo (fases 9 y 10), no se guarda corrido. Cambios de versiones más nuevas
  se guardan aunque esta no los entienda. El teléfono guarda la lista en IndexedDB (`client/src/keep/store.ts`), la
  manda al conectarse y recibe lo que le falta; con conexión, cada cambio sale enseguida. El servidor guarda la
  lista por sala (`keep-<sala>.json`) y se la pasa al otro. Si el servidor perdió su lista (una mudanza, un
  respaldo viejo), el teléfono se la devuelve entera, también lo del otro. En el panel «Dev» de Jorge: «Lo que
  queda» (cambios, sin mandar). Probado: 5 pruebas automáticas (`node --test shared/src/keep.test.ts`) con dos
  teléfonos que cambian lo mismo sin conexión y se juntan en 20 órdenes distintos; y en la sala de prueba: cambio
  con conexión, dos sin conexión que sobreviven a recargar, cambios «de ella» que el servidor ya tenía, y al
  volver la conexión se juntó bien (la pared más reciente ganó, los pétalos se sumaron, nada quedó sin mandar);
  y el servidor vacío recuperó todo del teléfono.
- **Fase 6 (hecha, 6 nov).** Los objetos del jardín se dibujan por parcelas de 40 m (cada tipo y variante), así el
  teléfono descarta las que quedan fuera de la vista, y en el juego también las que quedan más allá de la niebla (en
  el editor se ve todo). Los halos de los faroles, que eran un dibujo cada uno, ahora son un solo dibujo por tipo
  (puntos de luz con su tamaño y brillo; los del claro se siguen encendiendo uno por uno). Los animalitos a más de
  60 m no se dibujan. El bosque que reacciona solo revisa las parcelas cerca de ellos (o que todavía se mecen).
  Medido con el jardín copiado 2×2 (cuatro veces más grande, `?estres`) y niebla a 80 m, desde donde aparecen:
  antes 404 dibujos y 467 000 triángulos por cuadro; ahora 311 dibujos y 179 000 triángulos (−62 %). Para medir en
  desarrollo: `?estres`, `?sinparcelas`, `?parcela=N`, y `window.__render` (dibujos y triángulos). *borrador*: no
  hizo falta simplificar los árboles lejanos con estos números; queda para cuando se mida en su iPhone. La meta de 30
  cuadros por segundo hay que medirla en el teléfono (el panel del navegador no sirve para eso).
- **Fase 7 (hecha, 6 nov).** La propuesta del bosque está en `docs/bosque.md`, con su mapa (`bosque-mapa.png`):
  radio de 110 m, niebla a unos 80 m, un sendero en anillo con farolitos, la casita al oeste del Claro de la luna, y
  once lugares nuevos con lo que se hace juntos, sus secretos de saltar y llamar y sus materiales (el prado de las
  flores, el arroyo con la islita del sauce, el bosque de los hongos, el jardín secreto, el laguito del puente, el
  árbol viejo, el pinar del búho, el tronco caído, el mirador y el campo de luciérnagas en los bordes). Lo de siempre
  queda donde está. Preguntas para Jorge al final del spec (lomas, tamaño, lugares, animales nuevos).
- **Fase 8 (hecha, 6 nov).** El bosque está construido como mundo del editor en la rama (ver «Cómo quedó» en
  `docs/bosque.md`). El laguito queda con bote en vez de puente, y el arroyo se cruza caminando. Probado en la sala de
  prueba: aparecen en el claro de la casita; el prado, el bosque de los hongos, el jardín secreto, el laguito, el
  árbol viejo y el arroyo se ven; 260 dibujos y 132 000 triángulos desde donde aparecen. Producción no se tocó.
- **Fase 9 (hecha, 6 nov).** La casita de cuento está en el centro de su claro, con la puerta hacia el Claro de la luna,
  y el juego empieza frente a ella. Por fuera: paredes crema con vigas, techo redondeado en franjas de tejas rosa
  viejo (a dos aguas, empinado y con aleros; primero se probó redondeado y parecía un galpón), chimenea de piedra, puerta redonda abierta (con un corazón), ventanas con marco blanco que de noche se ven
  encendidas, jardineras con flores y rosas trepando alrededor de la puerta. Por dentro: un solo cuarto de unos 7 ×
  6 m con piso de madera; se entra caminando por la puerta (1,8 m de ancho) y las paredes no se atraviesan. Adentro
  la cámara se acerca y baja, nunca sale de las paredes, y lo que tapa se desvanece. La cama de los dos (con dosel
  de tul, moño, almohadas y un osito) está en el rincón del fondo: cerca aparece «Acostarse», y se acuestan boca
  arriba lado a lado (como el banco, con «Levantarse»); acostados, la cámara mira la cama desde los pies.
  Probado en la sala de prueba: entrar y salir, las paredes desde adentro y desde afuera, acostarse y levantarse.
  Falta probar a los dos juntos en la cama (con la bot no se puede) y verla en su iPhone. *borrador*: medidas
  (8 × 7 m por fuera), colores y la cámara de adentro.
- **Fase 10 (hecha, 6 nov).** Adentro de la casita aparece «Decorar» (arriba al medio), que abre una hoja abajo con
  tres pestañas. «Pintar»: las cuatro paredes de adentro, el piso, la puerta y el techo de afuera, con los 10 colores
  del spec; las paredes con sus 8 patrones (liso, rayas, lunares, vichy, florecitas, corazoncitos, moñitos, friso y
  papel) y el piso con 5 (madera clara, madera blanca, damero, baldosas de flores, alfombrado). Los patrones se
  dibujan en el momento (no se bajan imágenes) y las paredes pintadas respetan los huecos de ventanas y puerta.
  «Muebles»: la primera tanda de 15 (sillón capitoné, puf, silla de mimbre, tocador con espejo, mesita con lámpara de
  flecos, mesita con juego de té, cómoda con flores, estante de libros, alfombra de flores, alfombra corazón, florero
  de rosas, osito con moño, gramófono, lámpara de pie con flecos, maceta de peonías); tocar uno lo pone delante,
  mirando a quien lo puso. «Mover»: el mueble más cercano se gira, se trae delante o se guarda. Todo va a lo que
  queda (fase 5), con posiciones relativas a la casa, así que funciona sin conexión y lo ve el otro. Si dos muebles
  quedan encimados, el más nuevo se dibuja corrido (SC-42), y nada queda sobre la cama. Probado a 375 px: pintar
  las siete partes, poner un sillón; se ve adentro. *borrador*: por ahora están todos los muebles disponibles (en la
  fase 12 salen de lo encontrado), los muebles no chocan (se atraviesan) y los marcos de las ventanas de afuera no se
  pintan todavía.
- **Fase 11 (hecha, 6 nov).** Un botón «Notita» (junto a «Llamar» y «Saltar») deja una donde uno está: texto y, si
  se quiere, la voz (hasta 60 s). En el mundo se ve un sobrecito que flota y se mece: celeste con lacre de corazón las
  de él, rosa con moñito las de ella. Cerca de una del otro aparece «Leer la notita»: al leerla se recoge (sale del
  mundo) y queda en el cofre de la casita; cerca de una propia, «Tu notita», con «Borrarla». El cofre está adentro,
  bajo la ventana del frente: «El cofre» muestra las recogidas, separadas en «De Él» y «De Ella», de la más nueva a
  la más vieja; cada uno puede borrar las suyas. El buzón (rosa, junto a la puerta) levanta la banderita si hay cartas
  sin abrir; «Buzón (n)» muestra las cartas «para cuando…» que te escribieron (nuevas con ●), «Escribirle una carta»
  (con títulos: para cuando me extrañes, no puedas dormir, estés aburrida, estés triste, estés feliz) y las que uno
  escribió, con «la abrió ♡» cuando el otro la abre. Las notas de voz se guardan en el teléfono, se suben al
  servidor cuando hay conexión (`/voz/<nombre>`) y el otro las baja una vez y quedan guardadas. Probado a 375 px:
  dejar una notita, leer una de «ella» (se recoge y va al cofre), el buzón con su carta, el cofre; y la voz subida y
  bajada con un audio de prueba. Falta: grabar de verdad en su iPhone (el panel no tiene micrófono). *borrador*: Jorge
  y ella escriben las cartas desde el buzón (no hace falta el panel de Jorge).
- **Fase 12 (hecha, 6 nov).** El juego de explorar. Cada día (cambia a medianoche de Cuba) el bosque esconde 4
  regalitos (cajitas rosas con moño que flotan) en rincones de los lugares (5 por lugar); se juntan los de los días
  que nadie entró, hasta 7, contando desde el primer día que se jugó. Es lo mismo en los dos teléfonos (sale de la
  fecha y de lo que queda) y lo que recoge uno desaparece para el otro (SC-79a). «Abrir el regalito» da un mueble de
  ese lugar que todavía no se tiene (cada mueble tiene su lugar: `shared/src/world/places.ts`) o, si ya están todos,
  un puñado de materiales. Se empieza con 3 muebles (sillón, alfombra de flores, florero); «Muebles» muestra solo lo
  que se tiene, y cada uno se pone tantas veces como se tenga. Materiales (SC-85): pétalos (corriendo junto a árboles
  en flor y rosales), piñas (corriendo entre pinos), plumas (cuando salen volando los pajaritos), piedritas (cruzando
  el arroyo) y flores (atravesando flores); cada teléfono suma solo lo de su personaje, y se suman de a poco con un
  aviso («+3 pétalos»). Secretos (SC-81), una vez por día cada uno: llamar junto al árbol viejo (una ardilla trae
  piñas), saltar en el círculo de hongos del prado (brotan flores), llamar frente a la entrada del jardín secreto
  (pétalos de rosa), llamar de noche bajo el pinar (un búho deja plumas), saltar junto al tronco caído (piñas
  escondidas) y llegar a la islita del sauce (piedritas de colores). En la casita, «Decorar» tiene ahora «Libreta»
  (cada lugar con lo encontrado y lo que falta como «? ? ?») y «Manualidades» (los materiales y 5 recetas: cuadrito
  de pétalos, corona de flores, móvil de plumas, frasco de piedritas, guirnalda de flores). Probado en la página
  (el panel del navegador estaba oculto, así que poniendo al personaje a mano): 50 rincones, 4 regalitos hoy, abrir
  uno, dos secretos (y que no se repiten el mismo día), materiales que se suman y armar una guirnalda que aparece en
  «Muebles». Falta verlo en pantalla (los regalitos en el bosque) y medir cuánto se tarda en encontrar todo.
  *borrador*: cantidades, recetas, qué da cada secreto y dónde aparece cada mueble.
- **Fase 12b (hecha, 6 nov).** El jardín (SC-23): en el claro alrededor de la casa (afuera, de 4,5 a 13 m de su
  centro) aparece «Plantar una flor (n)»; se elige entre rosa, vela, pálida, lavanda y vino, y cada una cuesta una
  flor de las juntadas en el bosque. Quedan para siempre y las ve el otro. El resumen (SC-70): al entrar, si el otro
  hizo algo desde la última vez que se entró en este teléfono, un aviso arriba lo cuenta en una frase («Mientras no
  estabas, Ella te dejó una notita, te escribió una carta (está en el buzón), pintó la casita y plantó 2 flores ♡»);
  se toca para cerrar y se va solo a los 12 s. La «última vez» se anota cada 20 s, al cerrar y al pasar a segundo
  plano. Probado: plantar dos flores (se descuentan), y la frase del resumen con cambios de «ella».

**Todo listo para la fase 13 (publicar)**, que necesita a Jorge: el permiso, el momento, y probarlo en su iPhone.

## Preguntas abiertas

1. ~~Dirección del servidor~~ Respondida: gratis (SC-8a).
2. ~~Ideas~~ Respondida: el buzón, las notas, las cosas escondidas y el resumen.
3. ~~Pintar~~ Respondida: colores y patrones (SC-22).
4. ~~Decorar~~ Respondida: la lista la propone Claude; ella mueve lo de Jorge (SC-21b).
5. ~~La casita~~ Respondida: donde Claude elija, y el juego empieza ahí; casita de cuento (SC-29).
6. ~~Notitas~~ Respondida: se ven distintas y se pueden borrar (SC-27a).
7. ~~Buzón y notas~~ Respondida: cartas «para cuando…» y notas de voz. Era: ¿el buzón es el de las cartas «para cuando…» (SC-60)? ¿Y «las notas» son
   las notitas de voz (SC-61), o las notitas por el mundo que ya estaban decididas (SC-26)?
8. ~~Explorar como juego~~ Respondida: SC-79, SC-79a. Era: ¿cuáles te gustan? ¿Las cosas para encontrar aparecen solas cada día
   (las reparte el juego), las pones tú a mano, o las dos?
9. ~~Borrar notitas~~ Respondida: SC-27b. Era: ¿solo quien la escribió, o también quien la recibe?
10. **Repartir (SC-79a):** ¿cuántas cosas nuevas por día, y se acumulan las de los días que nadie entró? *borrador*:
    unas 3 a 5 por día; se acumulan hasta una semana.
11. **Encontrar juntos:** si están los dos y uno recoge algo, ¿es de los dos? *borrador*: sí; hay una sola casita.
12. ~~Plan por fases~~ Respondida: se publica todo junto cuando la casita esté lista. Era: ¿te parece bien el orden? ¿Quieres que ella pueda jugar sin conexión cuanto antes (publicar
    después de la fase 5, antes de la casita), o publicamos todo junto al final?
13. **La dirección:** `nuestra-casita.pages.dev` ya existía en Cloudflare, así que quedó `nuestra-casita-a65.pages.dev`.
    ¿Te sirve, o prefieres probar otro nombre libre (por ejemplo `casita-de-amanda`, `nuestra-casita-jya`)?
