# Nuestra casita — un refugio para los dos (27 nov 2026)

Implementado en `juntos`, sin publicar.

- Cabaña de 14 × 10,5 m (antes 11 × 8), porche de 3 m, entrada más ancha y techo verde oscuro.
- Sala con dos sofás utilizables, alfombra tejida, mesa de té, libros y plantas; rincón de desayuno con dos bancos utilizables; asiento acolchado en el porche y lucecitas.
- Dormitorio con paneles salvia, zócalo y una abertura de 2,4 m; cama de 2,35 × 2,7 m, cabecera tapizada, edredón con costuras, mesas de noche, lámparas cálidas, alfombra y banqueta.
- Paredes, marcos y cortinas se desvanecen juntos cuando tapan a alguien. Techo y vigas también desaparecen al entrar: no quedan varias capas transparentes sobre los cuerpos.
- Junto a la cama, con los dos cerca, «Un ratito juntos» propone el momento directamente. El otro acepta. Se oculta el viejo «Acostarse» individual cuando está el otro conectado; solo queda «Descansar» para jugar solo.
- «En tu pecho», «Cucharita» y «Frente a frente» se eligen directamente. Se suavizan tanto las raíces como los huesos al cambiar de posición. La entrada pasa por el borde de la cama antes de recostarse. Al salir, el servidor coloca a cada uno a un lado de la cama, fuera de sus choques.
- Los muebles de decoración ya no usan la antigua posición incorrecta de la cama para evitar superposiciones.

`shared/src/world/cabinLayout.ts` adapta en memoria el mundo antiguo y su copia sin conexión: mueve solo las camas y buzones de la disposición original y despeja la vegetación del nuevo volumen. No reescribe los archivos guardados ni la historia de los jugadores. Los dos clientes y el servidor usan las mismas medidas y asientos.

Vista de revisión sin sesión: `?modelos=casa`. Usa la geometría y el animador reales; permite ver el porche, la casa y el dormitorio, probar las tres posiciones y volver a levantarse. No conecta a una sala ni modifica datos.

Validación: compilación del cliente, comprobación de tipos de cliente y servidor, y 12 pruebas (sincronización existente, migración idempotente, salidas de cama, salidas de los bancos de desayuno, invitación/aceptación, cambio de posición y cancelación por distancia). Revisadas visualmente las tres posiciones en el navegador. Falta medir rendimiento y probar controles en el iPhone real; no se ha publicado.

## Ajuste después de probar en el juego

- Los controles de cama usan el mismo botón ♡ y el mismo menú lateral que las acciones del juego. «Levantarnos» queda en el hueco del joystick, a la izquierda; el centro inferior queda libre para escribir. Se eliminó el panel propio que tapaba el chat.
- La entrada tiene cuatro etapas (4,4 s): acercarse de pie, sentarse en el borde, recostarse girando alrededor de la cadera y acomodarse abrazados. No se aplican las piernas de la pose final ni los objetivos de manos del abrazo durante el acercamiento.
- `bedEntry.ts` concentra la secuencia, usada por el juego y el visor. Tres pruebas adicionales verifican la postura de pie, el orden de las etapas y la continuidad en ambos personajes y distintas rotaciones.
- El visor de la casa incluye «Revisar entrada» y el componente real de chat con un transporte local de prueba; sus mensajes no salen de la vista previa.

## Salir de la cama y ritmo

La salida recorre el mismo camino apoyado en sentido contrario: separarse, incorporarse, sacar las piernas, ponerse de pie y alejarse del colchón. El servidor anuncia `gettingUpAt` para que los dos teléfonos empiecen juntos y mantiene la interacción durante los 2,7 s de salida. Solo entonces devuelve el movimiento, coloca a cada uno fuera del colchón y orienta los cuerpos hacia afuera. Los cambios de posición quedan bloqueados mientras se levantan.

Las duraciones están en `shared/src/bedMotion.ts`: entrada 3,05 s (antes 4,4), salida 2,7 s y cambio de posición 1,15 s (antes 1,8). La curva de movimiento tiene aceleración suave en los extremos, la cadera sigue un arco pequeño y las piernas siguen al torso con una ligera diferencia de tiempo. La animación de caminar sigue la velocidad de esa curva. El visor permite revisar también las etapas de salida.

## Acciones y revisión en iPhone 7

- El beso de la acción usa ahora la misma animación final del baile: `danceKissNear`, `danceBody`, la formación y separación, `dancePose.kiss` y `updateDanceArmGoals` con las dos manos tomadas. Se elimina la pose alternativa de cintura/pecho y el extra de puntitas que no tenía el baile. La duración queda alineada con el beso del baile.
- Nueva acción «Tomarnos de las manos»: invitación y aceptación, de frente y con las dos manos como al final del baile; cualquiera puede soltar o moverse.
- `shared/src/features.ts` apaga los farolitos (menú, servidor y representación de deseos guardados) y la decoración. Se ocultan los sillones rosas (`sillon`) guardados, sin borrar muebles ni deseos. Los sofás verdes fijos siguen utilizables.
- La velocidad al cargar usa la misma función de locomoción que caminar, incluida la respuesta del joystick y correr a fondo. Se reinicia la rotación completa al volver a caminar para que no quede la inclinación de estar en brazos. Una nueva interacción también termina el estado visual del final del baile.
- Durante las interacciones se esconden los controles de movimiento; el joystick de Él sigue disponible al cargarla. El chat permanece accesible. El menú de acciones tiene altura máxima y desplazamiento para pantallas pequeñas.
- `iphone7.html` monta las vistas reales en un iframe de 375 × 667 CSS px. Comprobados el beso, las dos manos, cargar/bajar y los controles. Esta prueba verifica encuadre y distribución; no emula el hardware ni Safari de un iPhone 7. La vista de acciones usa transporte local de prueba y no envía mensajes a la pareja.

## Poses acostados: cama y picnic

Se corrigió el giro del picnic (ella miraba hacia afuera) y se intercambiaron los brazos para abrazar con el lado cercano. Las piernas de ella quedan recogidas juntas. Las poses acostadas fijan también los huesos que antes heredaban la animación de estar de pie.

El animador ajusta el apoyo usando el volumen de los huesos del modelo ya posado, en lugar de una altura fija para todas las rotaciones. Las muestras del volumen se preparan una vez al cargar el personaje; en cada cuadro solo se transforman esos puntos. Los brazos acostados usan objetivos de codo en el mundo, con el brazo inferior junto a la cabeza y el superior sobre la pareja, en vez del codo hacia abajo de las poses de pie.

El picnic tiene entrada de 2,4 s: acercarse, sentarse con las piernas sobre la manta, apoyarse y recostarse antes del abrazo. Al levantarse recorre el camino inverso durante 2,1 s. En la cama se conserva la entrada y salida por el borde, y los cambios de posición interpolan alrededor de la pelvis. Los objetivos del abrazo entran gradualmente después de recostarse. Se ajustaron las cámaras del picnic y la cama para conservar caras y pies dentro de 375 × 667.

`client/src/couple/resting.test.mjs` carga los GLB reales y ejecuta el mismo rig, animador y solucionador de brazos: comprueba orientación/contacto del picnic, las tres posiciones de cama, geometría y codos sobre el colchón, pies y rodillas durante la entrada al picnic, vuelta a caminar sobre un piso elevado y encuadre de las cámaras en el iPhone 7. Se suman a las pruebas anteriores (28 en total). Comprobación de tipos y build correctos. La prueba de pantalla sigue siendo de viewport; falta medir en Safari y en el teléfono real.
