# Archivo

Código retirado de la experiencia, guardado para consulta. No se compila ni se empaqueta.

- `client/src/city`, `client/src/scene`: la plaza inundada con skyline de citygrid + greedy-mesh, lluvia, reflejo y paraguas.
- `client/src/garden`, `shared/src/gardenLayout.ts`, `shared/src/random.ts`: el jardín procedural con colisiones.
- `client/src/couple-umbrella-arm.txt`: cómo Él sostenía el paraguas en `updateWalkArmGoals`.

Dependían de `citygrid` y `greedy-mesh` (`file:../../citygrid`, `file:../../greedy-mesh`) y de
`optimizeDeps.include` con `three/examples/jsm/objects/Reflector.js` en `vite.config.ts`.
