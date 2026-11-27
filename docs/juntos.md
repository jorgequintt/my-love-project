# Juntos

Nace de `observations/juntos.md` (Jorge, 26 nov 2026, la noche en que ella vio el baile). Se trabaja en la rama
`juntos`, que parte de `casita` y trae lo de `master`. Sigue a `casita-v2.md` (sus reglas CV siguen vigentes) y a
`bosque.md`.

Estados: *decidido* (regla de Jorge), *tentativo*, *borrador* (propuesta de Claude, esperando a Jorge), *después*,
*idea*, *rechazado*.

## Glosario

- **Interacción:** algo que hacen los dos con los cuerpos (besarse, abrazarse, acostarse, cargarla). Tiene una
  entrada, un momento que se sostiene y una salida.
- **Proponer / aceptar:** uno toca la interacción; al otro le aparece la invitación y la acepta o no (como el baile
  y el beso de hoy).
- **Pose:** dónde está cada hueso de los dos cuerpos en un momento. Se hacen con el editor de poses del baile (el que
  ya guarda desde el navegador) y se unen con transiciones suaves.
- **Botón de acciones:** el de CV-11, encima de «Saltar»: abre un menú con ícono y texto.
- **Ciclo del día:** mañana, día, tarde (atardecer), noche, con su luz, cielo y sonidos.
- **Región:** una parte grande del mapa con su carácter (el bosque de hoy, las faldas, la montaña, el lago).
- **Misión:** una cadena corta de pasos que solo se completa entre los dos, con un desenlace que se ve (y que deja algo
  en el mundo para siempre).

## 1. Interacciones

- **JU-10** *decidido* — Besarse en cualquier parte. *borrador*: uno propone y el otro acepta; se acercan, se miran,
  ella se pone en puntitas, inclinan la cabeza, 4 s, corazoncitos suaves; después cada uno vuelve a lo suyo. Parte del
  beso del final del baile, que ya se ve bien.
- **JU-11** *decidido* — Abrazarse. *borrador*: proponer/aceptar; abrazo de frente (él por la cintura, ella por el
  cuello o la espalda), balanceo lento de lado a lado. Dura hasta que uno se mueva.
- **JU-12** *decidido* — Acostarse en el suelo abrazados, de picnic. *borrador*: proponer/aceptar en cualquier lugar
  plano afuera; aparece una manta de cuadros con una canasta; se acuestan de lado mirando al cielo, ella con la cabeza
  en su hombro. La cámara baja y mira el cielo (de noche, las estrellas). Se termina cuando uno mueve el joystick.
- **JU-13** *decidido* — Él la carga en brazos y se la lleva, aunque ella no quiera. *borrador*: solo Él, sin pedir
  permiso, si está a menos de 1,5 m: la levanta como a una princesa y camina más lento. Ella patalea y tiene un botón
  «¡Bájame!»: si lo toca varias veces seguidas (por ejemplo 6 en 3 s), se suelta de un brinco. Es un juego, no una
  trampa.
- **JU-14** *decidido* — Las animaciones se tienen que ver muy bien. *borrador*: cada pose se ajusta en el editor de
  poses mirándola desde tres ángulos a 375×667; nada atraviesa nada (brazos dentro del cuerpo, manos en el aire); las
  entradas y salidas duran 0,6–1 s con aceleración suave, sin saltos; las manos se apoyan de verdad (IK) en la espalda,
  la cintura o el cuello del otro. Antes de dar una por terminada se guardan capturas para que Jorge las vea.
- **JU-15** *borrador* — Las interacciones van en el botón de acciones (CV-11), con ícono: Beso, Abrazo, Picnic,
  Cargarla (solo Él), Llamar. Las que no se pueden ahora (muy lejos) se ven apagadas.

## 2. El chat

- **JU-20** *decidido* — Al escribir, el campo queda justo encima del teclado y desaparecen el joystick y los botones,
  como en las apps de mensajes. (No estaba hecho en la otra rama: es nuevo.) *borrador*: los últimos 3 mensajes
  aparecen encima del campo; al cerrar el teclado vuelve todo. Vale para la barra rápida y para el chat completo.
- **JU-21** *borrador* — En iOS 15 el teclado no cambia el tamaño de la página: se usa `visualViewport` para saber
  cuánto tapa y subir el campo; se prueba también con el teclado abierto mientras llega un mensaje.

## 3. La casita y la cabaña

- **JU-30** *decidido* — Se trae todo lo de la rama `casita` (sin sala de espera, jugar sin conexión, la app
  instalable, lo que queda, el bosque nuevo, la casita y lo que se encuentra). Lo de `master` gana donde se pisan (el
  conejito dorado, los animalitos de verdad, el silbido suave, los puntitos, la descarga por archivo, el diagnóstico
  del teléfono).
- **JU-31** *decidido* — La cabaña acogedora reemplaza a la casita de cuento. Sigue CV-40 a CV-43 y las respuestas de
  Jorge del 8 nov: grande, de varios cuartos y con porche, neutra para que ella la decore, ventanas de vidrio, la
  cámara corta las paredes. *borrador*: de troncos, con chimenea de piedra encendida, sala con alfombra frente al fuego,
  dormitorio con una cama grande, una cocinita, y un porche con un columpio de dos.
- **JU-32** *decidido* — En la cama se acuestan abrazados en varias posiciones: ella en su pecho, de cucharita, y
  abrazados de frente. *borrador*: proponer/aceptar «Acostarnos»; después un botón cambia de posición (con una
  transición, no un salto). La cobija los cubre hasta la cintura. Con la noche, la luz de la chimenea.
- **JU-33** *borrador* — También abrazados frente a la chimenea y en el columpio del porche (sentados, ella apoyada en
  él).

## 4. El día, la tarde, la noche y la lluvia

- **JU-40** *decidido* — Ciclo de día, tarde y noche, el mismo para los dos. *borrador*: un día dura 40 minutos de
  juego (mañana 8, día 14, tarde 8, noche 10), y lleva la hora del servidor para que coincida. El baile del claro
  sigue mandando sobre el cielo mientras dura. Ver pregunta 2.
- **JU-41** *decidido* — Puede llover. *borrador*: lo decide el servidor, igual para los dos: unas 2 lluvias por día
  de juego, de 3 a 5 minutos, que empiezan y terminan de a poco; gotas cerca de la cámara (no en todo el mapa), suelo
  más oscuro y brillante, charquitos. Bajo techo (porche, cabaña) no llueve y se oye sobre el techo.
- **JU-42** *decidido* — Cada momento con sus sonidos, sin sobreestimular. *borrador*: hechos en el teléfono (sin
  archivos que bajar, como CV-32): pajaritos de mañana, viento suave de día, grillos de tarde, un búho de vez en cuando
  de noche, lluvia suave, el arroyo más fuerte cuanto más cerca. Todo bajito, con un control de volumen.

## 5. El mapa grande y las montañas

- **JU-50** *decidido* — El mapa crece muchísimo, desde lo que hay hoy, y se puede ir a las montañas. *borrador*: de
  220 × 220 m a unos 600 × 600 m: el bosque de hoy en el centro; al norte, las faldas con prados de flores y un lago con
  muelle; detrás, la montaña con un sendero en zigzag, una cascada, una cueva y la cumbre con un mirador desde donde se
  ve todo.
- **JU-51** *decidido* — Que el teléfono de ella lo aguante. *borrador*: el mapa en parcelas (ya empezado en la fase 6
  de la casita): solo se dibuja lo que mira la cámara y está cerca; lo lejano, simplificado (árboles como siluetas
  planas, montañas de pocos polígonos), con niebla suave que esconde el borde. Presupuesto a medir: menos de 150
  dibujos por cuadro y 30 cuadros por segundo en el iPhone 7 (se mide con el diagnóstico del teléfono).
- **JU-52** *borrador* — La montaña tiene altura de verdad (se sube caminando), y el servidor usa el mismo relieve para
  que los dos coincidan.
- **JU-53** *decidido* — Muchas sorpresas, misiones y actividades con desenlace para descubrir juntos. *borrador*, para
  empezar (cada una necesita a los dos y deja algo en el mundo):
  - **La linterna perdida:** sus piezas están repartidas; algunas solo las ve ella y otras solo él, y se las tienen
    que decir por el chat. Armada y llevada al lago, suben cientos de farolitos al cielo.
  - **El puente colgante:** uno se para en una palanca mientras el otro cruza; del otro lado, el camino a la cascada.
  - **La cueva de las luciérnagas:** adentro está oscuro; si los dos llaman a la vez, se encienden y dibujan un
    corazón en el techo.
  - **La estrella fugaz:** de noche, en el mirador, sentados juntos: pasa una estrella y cada uno escribe un deseo,
    que queda guardado y se lee junto otro día (por ejemplo, al mes).
  - **El zorrito guía:** un zorrito aparece y los lleva a un lugar escondido solo si lo siguen de la mano.
  - **Mensajes en botellas** en la orilla del lago.

## 6. Ideas de Claude

*borrador* (rienda suelta de Jorge): cosas que todavía no pueden hacer juntos en persona. Se construyen dos, Jorge
elige cuáles:

- **JU-60** — **Fotos juntos:** un modo foto con poses (abrazados, beso, haciendo caras) que guarda la imagen en un
  álbum en la pared de la cabaña, para los dos. Pesa poco (unos 60 KB cada una).
- **JU-61** — **Nuestra constelación:** de noche, acostados de picnic, unen estrellas tocándolas y le ponen nombre;
  queda en el cielo para siempre.
- **JU-62** — **La fogata:** sentados juntos, tostar malvaviscos (tocar para girarlos; si se queman, se ríen) y leer en
  voz alta notas de voz guardadas.
- **JU-63** — **Bailar lento en cualquier parte**, con una canción más corta, no solo en el claro.
- **JU-64** — **Un árbol nuestro** que plantan juntos y crece de verdad con los días que entran los dos.

## Pasos

*borrador* del orden; cada paso se prueba en la sala de prueba (375×667) y se guarda con capturas antes del
siguiente. Nada se publica sin Jorge.

0. **Juntar las ramas** (JU-30): `casita` + `master` en `juntos`; que todo lo de hoy siga andando.
1. **El chat** (JU-20, JU-21). Rápido y se nota mucho.
2. **Las interacciones** (JU-10 a JU-15), con el botón de acciones.
3. **El día y la lluvia** (JU-40 a JU-42).
4. **La cabaña y la cama** (JU-31 a JU-33).
5. **El mapa grande** (JU-50 a JU-52): parcelas y lejanía primero, después las faldas, el lago y la montaña.
6. **Las misiones** (JU-53), de a una.
7. **Las dos ideas** que elija Jorge (JU-6x).

Para mañana se llega con seguridad a los pasos 0 a 2 y probablemente al 3 y parte del 4. El mapa grande y las
misiones son de varias noches.

## Preguntas abiertas

1. **Orden:** ¿te sirve este orden, o algo tiene que estar sí o sí mañana?
2. **El día (JU-40):** ¿un ciclo acelerado (por ejemplo 40 min por día, para vivir todo en una visita) o la hora real
   de Cuba?
3. **Cargarla (JU-13):** ¿ella se puede soltar tocando «¡Bájame!» varias veces, o no se puede soltar hasta que tú la
   bajes? ¿Ella también puede hacer alguna travesura parecida contigo?
4. **Proponer/aceptar:** ¿el beso y el abrazo necesitan que el otro acepte, o salen directo si están cerca?
5. **El mundo de producción:** el bosque nuevo se arma a partir de tu mundo de producción (con tus textos, fotos y
   momentos). Al publicar lo vuelvo a armar desde el de ese día, para no perder lo que hayas cambiado. ¿De acuerdo?
6. **Ideas (JU-6x):** ¿cuáles dos?
7. **Cómo lo ves mañana:** todo queda en la sala de prueba (`?room=prueba-claude`) del servidor de desarrollo, con
   capturas en `docs/juntos/`. ¿O prefieres que lo deje en un enlace aparte para que lo pruebes desde el teléfono?

## Cómo va

(Se va llenando al terminar cada paso.)
