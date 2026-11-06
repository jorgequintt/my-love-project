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
