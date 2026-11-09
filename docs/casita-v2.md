# La casita, segunda vuelta

Nace de `observations/casita-v2.md` (Jorge, 7 nov 2026), después de probar la rama `casita`. Sigue a
`sin-conexion.md` y `bosque.md`. Se trabaja por pasos (abajo).

Estados: *decidido* (regla de Jorge), *tentativo*, *borrador* (propuesta de Claude, esperando a Jorge), *después*,
*idea*, *rechazado*.

## Glosario

- **Botón de acciones:** un botón redondo encima de «Saltar» que abre un menú con las acciones menos frecuentes
  (Notita, Llamar, Inventario…), cada una con ícono y texto.
- **Botón que aparece:** el que sale solo cuando se puede hacer algo ahí (leer una notita, plantar, abrir un
  regalito). Siempre en el mismo lugar, al lado de «Saltar», amarillo y con ícono.
- **Modo decorar:** al decorar, la cámara sube a un ángulo alto sobre la casita y aparece el menú de decorar.
- **Cortar paredes:** las paredes que quedan entre la cámara y el personaje se recortan (se ve adentro sin que la
  cámara choque con nada).

## Arreglos

- **CV-1** *decidido* — No hay maderas flotando en la entrada de la casita.
- **CV-2** *decidido* — Se puede entrar al laberinto (al jardín secreto) por el arco.
- **CV-3** *decidido* — Adentro de la casita los pies no se hunden en el piso.
- **CV-4** *decidido* — Las notitas se recogen al leerlas (y no quedan en el mundo). *borrador*: revisar también las
  propias: hoy «Tu notita» no la recoge (se deja para el otro); ver pregunta 6.
- **CV-5** *decidido* — No se ve un muro en los bordes del mapa.
- **CV-6** *decidido* — Nada parpadea al salir de los límites y volver (zorritos, luces, árboles lejanos).
- **CV-7** *decidido* — El arroyo no tiene manchas oscuras que crecen y se achican; es más ancho y más bonito.

## La interfaz

- **CV-10** *decidido* — Los botones principales (joystick, Mano, Saltar, chat) son íconos, sin texto.
- **CV-11** *decidido* — «Saltar» queda donde está. Encima, un botón de acciones abre un menú con lo menos frecuente
  (Notita, Llamar y otras), cada una con ícono y texto.
- **CV-12** *decidido* — Lo que aparece según dónde se está («Plantar una flor», leer una notita, abrir un regalito,
  el buzón, el cofre…) sale siempre al lado de «Saltar», amarillo y con ícono. Nada más aparece en otros lugares.
- **CV-13** *decidido* — Los avisos son cortos, casi siempre con una imagen (el objeto, el material).
- **CV-14** *decidido* — El buzón muestra claro que «Para cuando me extrañes» (y las demás) son sobres con cartas
  adentro. *borrador*: el buzón por dentro, con los sobres apilados por título y cuántas cartas tiene cada uno;
  tocar un sobre lo abre y muestra sus cartas como tarjetas.
- **CV-15** *tentativo* — Un inventario (Jorge: «¿no sería bueno?»). *borrador*: en el menú de acciones; muestra
  los muebles y adornos que se tienen (y cuántos quedan sin poner), los materiales y lo que se puede armar.

## Recoger y juntar

- **CV-20** *decidido* — Al recoger algo: partículas, un sonido y la imagen de lo recogido, con un texto corto.
- **CV-21** *decidido* — Los materiales (pétalos, piñas…) se ven en el mundo, para saber a dónde ir a buscarlos.
  *borrador*: montoncitos visibles (piñas bajo los pinos, pétalos bajo los cerezos, plumas donde hay pajaritos,
  piedritas en la orilla del arroyo, flores silvestres en el prado) que se recogen al pasar y vuelven a aparecer al
  día siguiente. Ver pregunta 2.
- **CV-22** *decidido* — Saber, sin textos que lo expliquen, que con X de una cosa e Y de otra se puede armar algo.
  *borrador*: cuando alcanza para una receta, la imagen del adorno aparece un momento con un brillo junto a los
  materiales (y en el botón de acciones, un puntito).

## El bosque, más vivo

- **CV-30** *decidido* — Saltar tiene su animación (agacharse, impulso, aterrizar).
- **CV-31** *decidido* — Bichitos y lucecitas alrededor (mágico, que estimule). *borrador*: mariposas de día,
  luciérnagas al atardecer y de noche, motitas brillantes flotando en los claros y libélulas en el arroyo; más cerca
  de ellos que lejos (para que el teléfono no sufra).
- **CV-32** *decidido* — Sonidos suaves, nada saturado: bosque y agua. *borrador*: hechos en el teléfono (sin
  archivos que bajar): viento suave entre los árboles, pajaritos de vez en cuando, el arroyo más fuerte cuanto más
  cerca, grillos de noche, y pasos. Un control de volumen. Ver pregunta 4.

## La casita, de nuevo

- **CV-40** *decidido* — Una cabaña, bonita; trabajarla con dedicación porque hoy no es lo bastante linda.
- **CV-41** *decidido* — Mucho más grande y más neutra, para que ella la personalice a su manera.
- **CV-42** *decidido* — Ventanas transparentes y más grandes: desde adentro se ve el bosque y desde afuera la casa.
- **CV-43** *decidido* — La cámara no queda encerrada en la casa: corta las paredes que quedan entre la cámara y el
  personaje (reemplaza la cámara de SC-29a que no sale de las paredes).
- **CV-44** *decidido* — Decorar de nuevo, como en un juego de decorar de gran presupuesto: un ángulo alto para
  decorar y un menú mucho más amigable, con íconos.

## Pasos

*borrador* del orden; Jorge puede cambiarlo. Cada paso se prueba y se le muestra a Jorge antes del siguiente.

1. **Arreglos** (CV-1 a CV-7): lo roto, primero.
2. **La interfaz** (CV-10 a CV-13): los íconos, el botón de acciones y el lugar fijo de los botones que aparecen. Es
   la base de todo lo que sigue.
3. **Recoger y juntar** (CV-20 a CV-22, CV-15): partículas, sonido e imagen al recoger; materiales visibles; el
   inventario; saber cuándo se puede armar algo.
4. **El bosque, más vivo** (CV-30 a CV-32): la animación de saltar, bichitos y lucecitas, sonidos.
5. **La cabaña** (CV-40 a CV-43): diseñarla con dedicación, más grande y neutra, ventanas de vidrio, la cámara que
   corta paredes. Antes de construirla, Claude muestra la propuesta (dibujos o una vista previa) para que Jorge elija.
6. **Decorar** (CV-44, CV-14): el modo decorar con ángulo alto y su menú nuevo; el buzón nuevo.

## Respuestas de Jorge (8 nov)

1. La cabaña antes: los pasos quedan 1 Arreglos, 2 La cabaña, 3 La interfaz, 4 Recoger y juntar, 5 El bosque más
   vivo, 6 Decorar.
2. Materiales: los que se ganan sin verlos se quedan («Definitivamente los que se ganan sin verlos. Quiero que sepa qué
   está recogiendo»): además de los visibles, cada vez que se gana uno tiene que verse qué se recogió.
3. La cabaña: un ambiente grande de varios cuartos, y porche.
4. Sonidos: probar primero los livianos (hechos en el teléfono).
5. Íconos: dibujados por Claude o emojis.
6. Las notitas se recogen cuando las lee la otra persona.

## Preguntas abiertas

1. **Orden de los pasos:** ¿te parece bien, o quieres la cabaña antes?
2. **Materiales (CV-21):** ¿los materiales pasan a ser solo los montoncitos visibles que se recogen, o se mantiene
   también lo de ahora (correr junto a los cerezos da pétalos sin verlos)? *borrador*: solo los visibles; es más
   claro.
3. **La cabaña (CV-40, CV-41):** ¿un solo ambiente grande (con la cama en un rincón), o varios cuartos (sala y
   dormitorio)? ¿Con altillo? ¿Porche con mecedora? *borrador*: un ambiente grande con techo alto a la vista, un
   altillo para la cama al que se sube por una escalera, y un porche al frente.
4. **Sonidos (CV-32):** ¿hechos en el teléfono (livianos, sin bajar nada, pero menos realistas) o grabaciones reales
   (más lindas; hay que bajarlas una vez, unos cientos de KB)? *borrador*: grabaciones cortas con licencia libre,
   si me das permiso para bajarlas.
5. **Íconos (CV-10):** ¿algún estilo? *borrador*: dibujados por Claude, de línea redondeada, en los colores del
   juego.
6. **Notitas propias (CV-4):** si Jorge lee su propia notita, ¿también se recoge? *borrador*: no; las propias
   quedan en el mundo hasta que el otro las lea o uno las borre.
