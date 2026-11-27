import { createRandom, type Random } from './random.ts';
import type { WorldDoc } from './world/types.ts';
import { obstaclesNear, type BodyState, type World } from './simulation.ts';

/**
 * Los animalitos del bosque (SV-30, adelantado para la segunda visita): conejitos y zorritos que pasean por todo el
 * jardín. Se acercan con curiosidad si alguien se queda quieto cerca, huyen si alguien corre hacia ellos, y se pueden
 * agarrar y cargar (y dárselos al otro). Los mueve el servidor, así los dos ven lo mismo; los teléfonos solo los dibujan.
 */

export type CritterKind = 'conejo' | 'zorro';
export type CritterMode = 'idle' | 'wander' | 'curious' | 'flee' | 'held';
export const CRITTER_MODES: readonly CritterMode[] = ['idle', 'wander', 'curious', 'flee', 'held'];

export type Critter = {
  id: number;
  kind: CritterKind;
  // Tamaño (veces el de base).
  size: number;
  x: number;
  z: number;
  yaw: number;
  mode: CritterMode;
  // Quién lo carga (puesto), o null.
  heldBy: 0 | 1 | null;
  // Adónde va (paseando o acercándose), y hasta cuándo sigue con lo que hace (segundos de la sala).
  target: { x: number; z: number } | null;
  until: number;
  // Recién soltado: hasta cuándo se queda tranquilo, sin acercarse (segundos de la sala).
  calm: number;
  // Llamado (SV-25): a quién acude y hasta cuándo.
  calledBy: 0 | 1 | null;
  calledUntil: number;
  // Los del paseo hacia la glorieta viven ahí: al pasear no se alejan de su lugar.
  home?: { x: number; z: number };
  // El conejito dorado: uno solo, muy tímido (ver GOLDEN).
  golden?: boolean;
};

// Lo que viaja en cada foto de la sala: [id, especie (0 conejo, 1 zorro), tamaño, x, z, giro, modo, quién lo carga (-1 nadie)].
// …y al final, si es el conejito dorado (1) o no (0).
export type CritterSnapshot = [number, number, number, number, number, number, number, number, number];

// Con el conejito dorado en brazos se corre mucho más rápido (Jorge, 27 nov). *borrador*: cuánto.
export const GOLDEN_BOOST = 2.5;
export const goldenBoost = (list: readonly CritterSnapshot[], seat: number) => (list.some((c) => c[8] === 1 && c[7] === seat) ? GOLDEN_BOOST : 1);

// Cuántos y dónde: *borrador*.
// Uno cada tanto bosque: en el jardín de 61 m eran 9 y 3; en el bosque grande (BQ-51) crecen con el área.
const RABBITS_PER_KM2 = 770;
const FOXES_PER_KM2 = 260;
// Hasta dónde (lo que se camina, menos un margen) y lejos de los obstáculos.
const SPAWN_MARGIN = 12;
const CLEARANCE = 0.7;
const SPACING = 4;

// Comportamiento (m, m/s, s): *borrador*.
const CURIOUS_RANGE = 4.5;
const CURIOUS_STOP = 0.8;
const STILL_SPEED = 0.35;
const FLEE_RANGE = 3.5;
const RUN_SPEED = 1.7;
const FLEE_SECONDS = 1.6;
const SPEED: Record<CritterKind, { wander: number; curious: number; flee: number }> = {
  conejo: { wander: 0.55, curious: 0.7, flee: 3 },
  zorro: { wander: 0.7, curious: 0.8, flee: 3.4 },
};
const WANDER_REACH = 5;
// El conejito dorado (*borrador*): desde qué distancia huye (m) de quien se mueve, a qué velocidad (m/s: corriendo se
// va a ~2,2), cuánto corre y cuánto se queda cansado después (s).
const GOLDEN = { range: 6, speed: 3, run: 1.4, tired: 2.2 };
// Hasta dónde se alejan de su lugar los que tienen uno (m).
const HOME_RANGE = 5;
const PAUSE = [1.5, 5] as const;
const TURN_RATE = 8;
// Agarrar: qué tan cerca tiene que estar; y dónde va mientras lo cargan (delante del pecho).
export const GRAB_RADIUS = 1.6;
const CARRY_AHEAD = 0.35;
// Al soltarlo: si el otro está así de cerca, se lo da; si no, lo deja delante y se queda un rato tranquilo.
const GIFT_RADIUS = 1.3;
const DROP_AHEAD = 0.6;
const CALM_AFTER_DROP = 3;

const BODY = 0.18;
// Llamar: hasta dónde se oye (m), cuánto dura (s) y qué tan rápido vienen (veces su paso curioso).
const CALL_RADIUS = 14;
const CALL_SECONDS = 9;
const CALL_HURRY = 2.6;

/**
 * Dónde viven los animalitos del paseo hacia la glorieta (eran los que solo cruzaban el camino): tres lugares a un
 * costado del paseo, en su último tramo. El paseo es el camino que termina más cerca del claro del baile.
 */
export function walkHomes(doc: WorldDoc): { x: number; z: number; kind: CritterKind }[] {
  const glade = doc.zones.find((zone) => zone.trigger === 'dance');
  if (!glade || doc.paths.length === 0) return [];
  const end = (path: WorldDoc['paths'][number]) => path.points[path.points.length - 1];
  const path = [...doc.paths].sort((a, b) => Math.hypot(end(a).x - glade.x, end(a).z - glade.z) - Math.hypot(end(b).x - glade.x, end(b).z - glade.z))[0];
  const lengths = path.points.slice(1).map((p, i) => Math.hypot(p.x - path.points[i].x, p.z - path.points[i].z));
  const total = lengths.reduce((a, b) => a + b, 0);
  const from = total * 0.25;
  const to = total - 6;
  if (to <= from) return [];
  const kinds: CritterKind[] = ['conejo', 'zorro', 'conejo'];
  return kinds.map((kind, k) => {
    let left = from + ((to - from) * (k + 0.5)) / kinds.length;
    for (let i = 1; i < path.points.length; i++) {
      const a = path.points[i - 1];
      const b = path.points[i];
      const length = lengths[i - 1];
      if (left <= length || i === path.points.length - 1) {
        const u = Math.min(1, left / length);
        // A un costado del paseo (alternando), entre las plantas.
        const side = k % 2 === 0 ? 1 : -1;
        const nx = -(b.z - a.z) / length;
        const nz = (b.x - a.x) / length;
        return { x: a.x + (b.x - a.x) * u + nx * 2.4 * side, z: a.z + (b.z - a.z) * u + nz * 2.4 * side, kind };
      }
      left -= length;
    }
    return { x: path.points[0].x, z: path.points[0].z, kind };
  });
}

export function spawnCritters(world: World, seed: string, homes: { x: number; z: number; kind: CritterKind }[] = []): Critter[] {
  const random = createRandom(`bichos-${seed}`);
  const critters: Critter[] = [];
  // Primero los del paseo, en su lugar; después el resto por todo el jardín.
  for (const home of homes) {
    for (let tries = 0; tries < 30; tries++) {
      const x = home.x + (random() - 0.5) * 1.5 * Math.min(tries, 4);
      const z = home.z + (random() - 0.5) * 1.5 * Math.min(tries, 4);
      if (blocked(world, x, z, CLEARANCE * 0.6)) continue;
      critters.push({ id: critters.length, kind: home.kind, size: home.kind === 'conejo' ? 0.85 + random() * 0.3 : 1, x, z, yaw: random() * Math.PI * 2, mode: 'idle', heldBy: null, target: null, until: random() * 4, calm: 0, calledBy: null, calledUntil: 0, home: { x: home.x, z: home.z } });
      break;
    }
  }
  const spawnRadius = Math.max(20, (world.boundsRadius ?? 58) - SPAWN_MARGIN);
  const area = (Math.PI * spawnRadius * spawnRadius) / 1e6;
  // Y uno más al final: el conejito dorado.
  const kinds: CritterKind[] = [...Array(Math.round(RABBITS_PER_KM2 * area)).fill('conejo'), ...Array(Math.round(FOXES_PER_KM2 * area)).fill('zorro'), 'conejo'];
  for (const kind of kinds) {
    for (let tries = 0; tries < 200; tries++) {
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * spawnRadius;
      const x = Math.sin(angle) * radius;
      const z = Math.cos(angle) * radius;
      if (blocked(world, x, z, CLEARANCE) || critters.some((c) => Math.hypot(c.x - x, c.z - z) < SPACING)) continue;
      critters.push({
        id: critters.length,
        kind,
        size: kind === 'conejo' ? 0.75 + random() * 0.5 : 0.9 + random() * 0.3,
        x,
        z,
        yaw: random() * Math.PI * 2,
        mode: 'idle',
        heldBy: null,
        target: null,
        until: random() * 4,
        calm: 0,
        calledBy: null,
        calledUntil: 0,
      });
      break;
    }
  }
  // El último conejito es el dorado (uno solo en todo el jardín).
  const golden = critters[critters.length - 1];
  if (golden?.kind === 'conejo') golden.golden = true;
  return critters;
}

function blocked(world: World, x: number, z: number, clearance: number) {
  if (world.boundsRadius !== null && Math.hypot(x, z) > world.boundsRadius - 2) return true;
  return obstaclesNear(world, x, z).some((o) =>
    o.kind === 'circle' ? Math.hypot(o.x - x, o.z - z) < o.radius + clearance : Math.abs(o.x - x) < o.halfWidth + clearance && Math.abs(o.z - z) < o.halfDepth + clearance,
  );
}

// Fuera de los obstáculos redondos (troncos, arbustos, faroles): como un cuerpo chico.
function pushOut(critter: Critter, world: World) {
  for (const o of obstaclesNear(world, critter.x, critter.z)) {
    if (o.kind !== 'circle') continue;
    const dx = critter.x - o.x;
    const dz = critter.z - o.z;
    const distance = Math.hypot(dx, dz);
    const minimum = o.radius + BODY;
    if (distance < minimum && distance > 1e-6) {
      critter.x = o.x + (dx / distance) * minimum;
      critter.z = o.z + (dz / distance) * minimum;
    }
  }
  if (world.boundsRadius !== null) {
    const r = Math.hypot(critter.x, critter.z);
    const limit = world.boundsRadius - 1;
    if (r > limit) {
      critter.x *= limit / r;
      critter.z *= limit / r;
    }
  }
}

const shortest = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function moveToward(critter: Critter, x: number, z: number, speed: number, dt: number) {
  const dx = x - critter.x;
  const dz = z - critter.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 1e-3) return 0;
  const step = Math.min(distance, speed * dt);
  critter.x += (dx / distance) * step;
  critter.z += (dz / distance) * step;
  critter.yaw += shortest(Math.atan2(dx, dz) - critter.yaw) * Math.min(1, TURN_RATE * dt);
  return distance - step;
}

/** Un paso de todos los animalitos. `now`: segundos de la sala. */
export function stepCritters(critters: Critter[], bodies: readonly [BodyState, BodyState], dt: number, world: World, now: number, random: Random) {
  for (const critter of critters) {
    if (critter.heldBy !== null) {
      const holder = bodies[critter.heldBy];
      critter.mode = 'held';
      critter.x = holder.pos.x + Math.sin(holder.yaw) * CARRY_AHEAD;
      critter.z = holder.pos.z + Math.cos(holder.yaw) * CARRY_AHEAD;
      critter.yaw = holder.yaw;
      continue;
    }
    // Quién está más cerca, y si viene corriendo.
    let nearest = bodies[0];
    let distance = Infinity;
    for (const body of bodies) {
      const d = Math.hypot(body.pos.x - critter.x, body.pos.z - critter.z);
      if (d < distance) {
        distance = d;
        nearest = body;
      }
    }
    const speeds = SPEED[critter.kind];
    // El conejito dorado: no acude a los llamados ni se acerca; si alguien se mueve cerca, huye más rápido de lo que
    // se corre, y después de cada carrera se cansa un ratito (ahí se lo puede alcanzar).
    if (critter.golden) {
      critter.calledBy = null;
      if (critter.mode === 'flee') {
        if (now > critter.until) {
          critter.mode = 'idle';
          critter.calm = now + GOLDEN.tired;
          critter.until = now + GOLDEN.tired;
        } else {
          const away = Math.atan2(critter.x - nearest.pos.x, critter.z - nearest.pos.z) + Math.sin(now * 3 + critter.id) * 0.5;
          moveToward(critter, critter.x + Math.sin(away) * 3, critter.z + Math.cos(away) * 3, GOLDEN.speed, dt);
        }
        pushOut(critter, world);
        continue;
      }
      if (distance < GOLDEN.range && nearest.speed > STILL_SPEED && now > critter.calm) {
        critter.mode = 'flee';
        critter.until = now + GOLDEN.run;
        continue;
      }
      if (critter.mode === 'curious') critter.mode = 'idle';
    }
    // Llamado: viene corriendo hasta quien lo llamó y se queda mirándolo (cada uno a su distancia, para no amontonarse).
    if (critter.calledBy !== null) {
      if (now > critter.calledUntil) critter.calledBy = null;
      else {
        const caller = bodies[critter.calledBy];
        const d = Math.hypot(caller.pos.x - critter.x, caller.pos.z - critter.z);
        critter.mode = 'curious';
        if (d > CURIOUS_STOP + (critter.id % 3) * 0.35) moveToward(critter, caller.pos.x, caller.pos.z, speeds.curious * CALL_HURRY, dt);
        else critter.yaw += shortest(Math.atan2(caller.pos.x - critter.x, caller.pos.z - critter.z) - critter.yaw) * Math.min(1, TURN_RATE * dt);
        pushOut(critter, world);
        continue;
      }
    }
    // (El dorado cansado no huye: es el momento de atraparlo.)
    if (distance < FLEE_RANGE && nearest.speed > RUN_SPEED && critter.mode !== 'flee' && !(critter.golden && now < critter.calm)) {
      critter.mode = 'flee';
      critter.until = now + FLEE_SECONDS;
    }
    if (critter.mode === 'flee') {
      if (now > critter.until) {
        critter.mode = 'idle';
        critter.until = now + PAUSE[0];
      } else {
        const away = Math.atan2(critter.x - nearest.pos.x, critter.z - nearest.pos.z);
        moveToward(critter, critter.x + Math.sin(away) * 3, critter.z + Math.cos(away) * 3, speeds.flee, dt);
      }
    } else if (!critter.golden && distance < CURIOUS_RANGE && nearest.speed < STILL_SPEED && now > critter.calm) {
      // Alguien quieto cerca: se acerca despacio y se queda mirándolo.
      critter.mode = 'curious';
      if (distance > CURIOUS_STOP) moveToward(critter, nearest.pos.x, nearest.pos.z, speeds.curious, dt);
      else critter.yaw += shortest(Math.atan2(nearest.pos.x - critter.x, nearest.pos.z - critter.z) - critter.yaw) * Math.min(1, TURN_RATE * dt);
    } else if (critter.mode === 'wander' && critter.target) {
      const left = moveToward(critter, critter.target.x, critter.target.z, speeds.wander, dt);
      if (left < 0.1 || now > critter.until) {
        critter.mode = 'idle';
        critter.target = null;
        critter.until = now + PAUSE[0] + random() * (PAUSE[1] - PAUSE[0]);
      }
    } else if (now > critter.until) {
      // Pasea hacia algún lugar cercano y libre.
      // Los que viven en un lugar, si se alejaron, pasean de vuelta hacia ahí.
      const away = critter.home ? Math.hypot(critter.x - critter.home.x, critter.z - critter.home.z) : 0;
      const angle = critter.home && away > HOME_RANGE ? Math.atan2(critter.home.x - critter.x, critter.home.z - critter.z) + (random() - 0.5) : random() * Math.PI * 2;
      const reach = 1.5 + random() * WANDER_REACH;
      const x = critter.x + Math.sin(angle) * reach;
      const z = critter.z + Math.cos(angle) * reach;
      if (!blocked(world, x, z, 0.4)) {
        critter.mode = 'wander';
        critter.target = { x, z };
        critter.until = now + reach / speeds.wander + 2;
      } else {
        critter.until = now + 0.5;
      }
    } else if (critter.mode === 'curious') {
      critter.mode = 'idle';
    }
    pushOut(critter, world);
  }
}

/**
 * Tocar «Mano» cerca de un animalito: si ya carga uno, lo suelta (y si el otro está al lado, se lo da); si no, agarra
 * el más cercano a su alcance. Devuelve si pasó algo (si no, «Mano» es para darse la mano).
 */
export function grabOrRelease(critters: Critter[], bodies: readonly [BodyState, BodyState], seat: 0 | 1, now: number) {
  const carrying = critters.find((c) => c.heldBy === seat);
  const me = bodies[seat];
  if (carrying) {
    const other = bodies[seat === 0 ? 1 : 0];
    if (Math.hypot(other.pos.x - me.pos.x, other.pos.z - me.pos.z) < GIFT_RADIUS && !critters.some((c) => c.heldBy !== null && c.heldBy !== seat)) {
      carrying.heldBy = seat === 0 ? 1 : 0;
      return true;
    }
    carrying.heldBy = null;
    carrying.mode = 'idle';
    carrying.x = me.pos.x + Math.sin(me.yaw) * DROP_AHEAD;
    carrying.z = me.pos.z + Math.cos(me.yaw) * DROP_AHEAD;
    carrying.until = now + CALM_AFTER_DROP;
    carrying.calm = now + CALM_AFTER_DROP;
    return true;
  }
  let best: Critter | null = null;
  let bestDistance = GRAB_RADIUS;
  for (const critter of critters) {
    if (critter.heldBy !== null) continue;
    const d = Math.hypot(critter.x - me.pos.x, critter.z - me.pos.z);
    if (d < bestDistance) {
      best = critter;
      bestDistance = d;
    }
  }
  if (!best) return false;
  best.heldBy = seat;
  best.calledBy = null;
  best.mode = 'held';
  best.target = null;
  return true;
}

/** Alguien llamó: los animalitos que lo oyen (sueltos, cerca) van hacia él. */
export function callCritters(critters: Critter[], bodies: readonly [BodyState, BodyState], seat: 0 | 1, now: number) {
  const caller = bodies[seat];
  for (const critter of critters) {
    if (critter.heldBy !== null) continue;
    if (Math.hypot(critter.x - caller.pos.x, critter.z - caller.pos.z) > CALL_RADIUS) continue;
    critter.calledBy = seat;
    critter.calledUntil = now + CALL_SECONDS;
    critter.target = null;
  }
}

export const carrying = (critters: readonly Critter[], seat: 0 | 1) => critters.some((c) => c.heldBy === seat);

export function critterSnapshot(critters: readonly Critter[]): CritterSnapshot[] {
  const round = (v: number) => Math.round(v * 100) / 100;
  return critters.map((c) => [c.id, c.kind === 'conejo' ? 0 : 1, round(c.size), round(c.x), round(c.z), round(c.yaw), CRITTER_MODES.indexOf(c.mode), c.heldBy ?? -1, c.golden ? 1 : 0]);
}
