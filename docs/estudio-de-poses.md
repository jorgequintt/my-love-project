# Estudio de poses

Abrir `/?modelos=pose` en el servidor de desarrollo (en esta sesión, `http://localhost:5208/?modelos=pose`). El editor anterior sigue en `/?modelos=pose-numeros`.

## Corregir una posición

1. Elegir el momento y el personaje. Hay vals, manos, beso, abrazo, picnic, cargar, tumbar, las tres posiciones de cama, fogata, «En sus piernas (sofá del fuego)» y los farolitos desactivados. La posición del regazo incluye el sofá real como referencia.
2. Pulsar directamente un punto del esqueleto, o elegir el hueso por su nombre. Los puntos celestes pertenecen a Él, los rosas a Ella y el seleccionado es dorado.
3. **Rotar (R):** arrastrar los aros de colores. Funciona con todos los huesos y el cuerpo completo. **Mover (G):** arrastrar las flechas del cuerpo, manos, pies, codos o rodillas. El cuerpo gira alrededor de la pelvis; las manos y pies usan IK y conservan el largo de brazos y piernas. Los codos y rodillas eligen hacia dónde se dobla la extremidad.
4. Usar las vistas frente, lado y arriba para revisar el contacto. Arrastrar el fondo orbita la cámara; rueda/pellizco acerca, y el botón Encuadrar (F) recupera la vista completa. Seleccionar otro hueso conserva el encuadre.
5. Deshacer y rehacer funcionan por gesto completo, no por cada cuadro del arrastre. Escape cancela el gesto activo. Restablecer permite volver al hueso original o quitar todas las correcciones de ese momento. Si una mano/pie tiene un objetivo IK, restablecer esa mano/pie libera su objetivo.
6. Guardar poses (Ctrl/Cmd S) escribe el archivo del proyecto. Exportar e Importar JSON permiten guardar copias y trasladar las correcciones; importar es reversible con Deshacer. Los borradores se conservan localmente por si se cierra la pestaña.

El deslizador y Reproducir permiten revisar la entrada y el movimiento existente. Las acciones conservan la edición de pose final, excepto **Ella lo tumba**, que ahora admite claves de tiempo en toda la animación.

### Corregir el inicio de «Ella lo tumba»

1. Elegir «Ella lo tumba»: abre en **0 s**. Elegir un hueso conserva el instante, también durante el salto y la caída.
2. Arrastrar el deslizador o usar **Salto**, **Caída**, **Suelo** y **±1 frame** (30 fps) para encontrar la posición incorrecta.
3. Rotar o mover el hueso: se crea automáticamente una clave en ese instante. **Añadir clave aquí** conserva la corrección actual como punto de apoyo sin mover nada.
4. Los diamantes de la línea de tiempo permiten volver a cada clave. **Eliminar clave** quita esa clave; Deshacer la recupera. Restablecer un hueso afecta solo al instante actual.
5. Reproducir para revisar la transición y **Guardar poses** para llevar las claves al proyecto. Se incluyen también en exportaciones, importaciones y borradores recuperados.

Al crear la primera clave se conservan las correcciones finales existentes, con puntos de apoyo en 0, 0.45, 1.15, 2 y 8 s. Los cambios se interpolan suavemente entre claves y siguen el movimiento de la animación original. Una clave modifica ambos personajes; los huesos que no se tocan conservan sus correcciones. El último punto mantiene su corrección después de 8 s, mientras continúa el movimiento repetido. Para limitar un ajuste a un tramo, conserva una clave antes y otra después, y edita en medio.

Los controles de transformación se ocultan durante la reproducción y en la vista iPhone. En las demás acciones, elegir un hueso durante una entrada sigue llevando a la pose final. Las correcciones de cama/picnic entran al acomodarse; en los cambios de posición se interpolan y al levantarse se retiran gradualmente.

El botón iPhone 7 muestra la cámara del juego con proporción 375 × 667, reducida si hace falta para ver el teléfono entero. `iphone7.html` permite además abrir el estudio con un viewport real de 375 × 667 CSS px. Esto revisa encuadre y distribución; Safari y el rendimiento se prueban en el teléfono físico. El editor está pensado principalmente para ratón y teclado.

## Ver las correcciones en el juego

El servidor de desarrollo toma `client/src/couple/authoredPoses.json` al recargar la vista. Para el juego compilado del puerto 8797:

1. Guardar las poses en el estudio.
2. Ejecutar `npm run build`.
3. Reiniciar el servidor del juego y volver a abrirlo, para que deje de servir la copia anterior que mantiene en memoria.

El editor no conecta a una sala, no manda mensajes a la pareja y no modifica partidas. Los cambios son datos de animación, incluidos en la siguiente compilación.

## Implementación y pruebas

La biblioteca v1 conserva las poses existentes y admite un campo opcional `timelines.tumbar` con claves `{ time, pair }` ordenadas entre 0 y 8 segundos. Cada clave guarda las correcciones de ambos personajes; las rotaciones usan interpolación de cuaterniones por el arco más corto, con entrada y salida suaves. Contiene correcciones por momento y por personaje: desplazamiento/rotación del cuerpo, deltas de rotación local por hueso y objetivos/polos IK en el espacio del personaje. El renderizador las aplica después de los clips, poses procedurales, apoyo en superficies y brazos normales. Cada cuadro vuelve a la base antes de corregir: las rotaciones no se acumulan ni quedan pegadas al caminar. En el baile se interpolan las correcciones de vals, manos y beso; las acciones independientes usan los mismos datos.

El guardado usa un endpoint de desarrollo con ruta fija, validación de versión/huesos/transformaciones, límite de tamaño, comprobación de origen y reemplazo atómico. El borrador no se marca guardado hasta recibir una respuesta correcta. El servidor del juego no expone este endpoint.

Probados en el navegador: selección directa de un pie, rotación de cabeza, movimiento de mano y cuerpo completo, deshacer/rehacer, guardado y recuperación al recargar, y encuadre iPhone. Las pruebas con los GLB reales comprueban que la capa llegue al renderizador del juego, no acumule giros, rote alrededor de la pelvis en distintas orientaciones y mantenga la longitud de las extremidades al mover manos y pies. También se validan importaciones y mezclas entre posiciones. Las pruebas de claves comprueban el guardado y validación, la conservación de poses anteriores, la interpolación y la aplicación en los GLB desde 0 s y durante la caída, sin acumulación ni residuos al volver a caminar.
