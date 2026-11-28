# Acercarnos, mantener el contacto y escuchar Fable

La cama y el tronco de la fogata admiten tocar el objeto o elegir su botón contextual. Los bancos, sofás, sillas y el asiento del porche ofrecen una sola opción «Sentarse»: cada jugador se sienta por separado, sin invitación y sin mover a su pareja. Tocar el asiento también afecta únicamente a quien lo toca. El lugar debe estar libre y a un máximo de 2 m.

Solo cuando ambos están sentados en el mismo asiento aparecen «En mi hombro» / «En tu hombro» y «En mis piernas» / «En tus piernas». Cualquiera puede activar el hombro o elegir «Enderezarnos»; el regazo conserva la aceptación de la pareja. Si uno se levanta, el otro permanece sentado y se ocultan las opciones compartidas. «Sentarnos al lado» desde el regazo devuelve a cada uno a su asiento individual, conservando quién estaba en cada lado. Las manos descansan sobre los muslos. En el editor de huesos, «Sentados · Ella en mi hombro» permite corregir esta postura por separado; sus correcciones se aplican también al sentarse individualmente en el juego.

Las acciones contextuales de objetos se ordenan por distancia al personaje de ese teléfono: cama, asientos, fogata, regalos, notas, buzón y cofre. No hay otra entrada para sentarse en el menú «Juntos». La cámara mantiene el giro y zoom libres. La aproximación compartida de la cama y la fogata mantiene «Acercándonos…» y Cancelar, con el chat disponible.

El servidor calcula una ruta por personaje una sola vez usando los obstáculos reales del mundo. El inicio de la pose queda agendado después del recorrido. Los dos teléfonos muestrean esas rutas con el reloj del servidor, incluyendo al reconectar. La cámara conserva el seguimiento durante la caminata y cambia al encuadre de la interacción al llegar. Cargarla y Ella lo tumba conservan su entrada propia. Las posiciones guardadas en el estudio siguen siendo la capa final.

Al encadenar manos, abrazo y beso, se conservan las raíces mostradas, se mezclan las poses y las correcciones guardadas y las manos pasan de su contacto anterior al nuevo. Los contactos se guardan respecto al otro personaje para acompañarlo mientras cambia de posición. La misma mezcla de contactos se usa en los cambios de posición de cama y picnic. La transición de pie dura 0.7 s.

## Rocola

Está en la sala, junto a la pared derecha y la mesa redonda. Acercarse y tocar la rocola abre sus controles: reproducir, pausar, reiniciar, progreso y volumen. No hay botones de acceso en la interfaz. Al alejarse, el panel se cierra y la música sigue sonando. El servidor también exige estar junto a la rocola para aceptar los controles. El chat queda accesible y su teclado se muestra encima del panel.

Usa el archivo existente `client/public/audio/fable.m4a` (149 s), y comparte el buffer decodificado con el baile para evitar otra copia en memoria. La canción suena una sola vez y el estado compartido se detiene al terminar. Para escucharla de nuevo hay que volver a la rocola y reproducirla manualmente. Reproducir y pausar son compartidos; el volumen se guarda solo en cada teléfono. El estado incluye posición y hora del servidor para retomar desde donde va al reconectar. El baile del claro pausa la rocola; escucharla por sí sola no inicia un baile ni cambia su reloj. Una interrupción de Safari se recupera con un toque, como el audio del juego.

## Revisión

`/?modelos=confort` usa las rutas, los modelos, el audio y los controles reales con un transporte local, sin entrar a una sala ni escribir poses o partidas. «Probar encuentros y cámaras» ofrece invitaciones de prueba, «Ir al sofá» y «Controlar a Ella/Él» para comprobar los asientos independientes, reinicio y vistas de la casa, dormitorio y rocola. `iphone7.html` incluye «Casa y rocola» para revisar a 375 × 667 CSS px. Esto comprueba la distribución; el rendimiento y Safari requieren el teléfono físico.

Para el juego compilado: `npm run build`, reiniciar el servidor y recargar el juego. No se publica automáticamente.
