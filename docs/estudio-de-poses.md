# Estudio de poses

Abrir `/?modelos=pose` en el servidor de desarrollo (en esta sesión, `http://localhost:5208/?modelos=pose`). El editor anterior sigue en `/?modelos=pose-numeros`.

## Corregir una posición

1. Elegir el momento y el personaje. Hay vals, manos, beso, abrazo, picnic, cargar, tumbar, las tres posiciones de cama, fogata, «En sus piernas (sofá del fuego)» y los farolitos desactivados. La posición del regazo incluye el sofá real como referencia.
2. Pulsar directamente un punto del esqueleto, o elegir el hueso por su nombre. Los puntos celestes pertenecen a Él, los rosas a Ella y el seleccionado es dorado.
3. **Rotar (R):** arrastrar los aros de colores. Funciona con todos los huesos y el cuerpo completo. **Mover (G):** arrastrar las flechas del cuerpo, manos, pies, codos o rodillas. El cuerpo gira alrededor de la pelvis; las manos y pies usan IK y conservan el largo de brazos y piernas. Los codos y rodillas eligen hacia dónde se dobla la extremidad.
4. Usar las vistas frente, lado y arriba para revisar el contacto. Arrastrar el fondo orbita la cámara; rueda/pellizco acerca, y el botón Encuadrar (F) recupera la vista completa. Seleccionar otro hueso conserva el encuadre.
5. Deshacer y rehacer funcionan por gesto completo, no por cada cuadro del arrastre. Escape cancela el gesto activo. Restablecer permite volver al hueso original o quitar todas las correcciones de ese momento. Si una mano/pie tiene un objetivo IK, restablecer esa mano/pie libera su objetivo.
6. Guardar poses (Ctrl/Cmd S) escribe el archivo del proyecto. Exportar e Importar JSON permiten guardar copias y trasladar las correcciones; importar es reversible con Deshacer. Los borradores se conservan localmente por si se cierra la pestaña.

El deslizador y Reproducir permiten revisar la entrada y el movimiento existente. **Esta versión edita poses finales, no crea fotogramas clave.** Elegir un hueso durante una entrada lleva a la pose final. Los controles de transformación se ocultan durante la reproducción y fuera del tramo de edición. Las correcciones de cama/picnic entran al acomodarse; en los cambios de posición se interpolan y al levantarse se retiran gradualmente.

El botón iPhone 7 muestra la cámara del juego con proporción 375 × 667, reducida si hace falta para ver el teléfono entero. `iphone7.html` permite además abrir el estudio con un viewport real de 375 × 667 CSS px. Esto revisa encuadre y distribución; Safari y el rendimiento se prueban en el teléfono físico. El editor está pensado principalmente para ratón y teclado.

## Ver las correcciones en el juego

El servidor de desarrollo toma `client/src/couple/authoredPoses.json` al recargar la vista. Para el juego compilado del puerto 8797:

1. Guardar las poses en el estudio.
2. Ejecutar `npm run build`.
3. Reiniciar el servidor del juego y volver a abrirlo, para que deje de servir la copia anterior que mantiene en memoria.

El editor no conecta a una sala, no manda mensajes a la pareja y no modifica partidas. Los cambios son datos de animación, incluidos en la siguiente compilación.

## Implementación y pruebas

La biblioteca v1 contiene correcciones por momento y por personaje: desplazamiento/rotación del cuerpo, deltas de rotación local por hueso y objetivos/polos IK en el espacio del personaje. El renderizador las aplica después de los clips, poses procedurales, apoyo en superficies y brazos normales. Cada cuadro vuelve a la base antes de corregir: las rotaciones no se acumulan ni quedan pegadas al caminar. En el baile se interpolan las correcciones de vals, manos y beso; las acciones independientes usan los mismos datos.

El guardado usa un endpoint de desarrollo con ruta fija, validación de versión/huesos/transformaciones, límite de tamaño, comprobación de origen y reemplazo atómico. El borrador no se marca guardado hasta recibir una respuesta correcta. El servidor del juego no expone este endpoint.

Probados en el navegador: selección directa de un pie, rotación de cabeza, movimiento de mano y cuerpo completo, deshacer/rehacer, guardado y recuperación al recargar, y encuadre iPhone. Las pruebas con los GLB reales comprueban que la capa llegue al renderizador del juego, no acumule giros, rote alrededor de la pelvis en distintas orientaciones y mantenga la longitud de las extremidades al mover manos y pies. También se validan importaciones y mezclas entre posiciones. Compilación, tipos y 34 pruebas correctos.
