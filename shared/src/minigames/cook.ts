import { createRandom } from '../random.ts';
import type { MinigameFinish } from './catalog.ts';

// ¡A cocinar! (como Overcooked): un carrito de comida cubana con la cocina partida en dos por un mostrador.
// Quien prepara (abajo) saca los ingredientes, los pica, los pasa por el mostrador y sirve en la ventanita.
// Quien cocina (arriba) fríe o licúa y devuelve los platos listos. Solo dos recetas, para que se entienda a
// la primera: tostones (plátano → picar → freír) y batido de mamey (mamey → picar → licuar). Los pedidos llegan con su
// tiempo; se sirven juntos, como equipo. Los papeles se cambian en cada partida.
//
// Red: cada cosa tiene un solo dueño. Lo de cada mitad es de quien está en ella (su teléfono lo simula y
// manda cómo está, para que el otro lo vea). En el mostrador, cada lugar va en una sola dirección: lo que
// pones ahí solo lo puede tomar el otro. Así nunca agarran lo mismo a la vez, aunque la conexión tarde.
// Poner, tomar y servir viajan como eventos (confiables y en orden); el resto, como muestras.

export const COOK = {
  length: 150,
  // Los pedidos: el primero, cada cuánto llega uno (de más espaciado a más seguido) y cuánto esperan.
  firstOrder: 2,
  orderGap: [15, 10] as const,
  patience: 60,
  // Puntos: por plato servido, propina extra si llega rápido, y el castigo si se vence.
  serve: 20,
  tip: 10,
  late: -10,
  // Estrellas: puntos para 1, 2 y 3.
  stars: [60, 140, 220] as const,
  // Golpes de cuchillo para picar, y los tiempos de cada fuego (y cuánto aguanta antes de quemarse).
  chops: 5,
  cookTime: { fryer: 5, blender: 4 },
  burnAfter: 9,
  speed: 2.4,
  reach: 0.95,
} as const;

export const ITEMS = ['platano', 'mamey', 'platano_picado', 'mamey_picado', 'tostones', 'batido', 'quemado'] as const;
export type Item = (typeof ITEMS)[number];
export const itemCode = (item: Item | null) => (item === null ? -1 : ITEMS.indexOf(item));
export const itemOf = (code: number): Item | null => ITEMS[code] ?? null;

export const DISHES = ['tostones', 'batido'] as const;
export type Dish = (typeof DISHES)[number];
export const isDish = (item: Item | null): item is Dish => item !== null && (DISHES as readonly string[]).includes(item);

export const CHOPPED: Partial<Record<Item, Item>> = { platano: 'platano_picado', mamey: 'mamey_picado' };

export type Cooker = 'fryer' | 'blender';
// Qué hace falta en cada fuego y qué sale; y de qué ingrediente sale.
export const RECIPES: Record<Dish, { cooker: Cooker; needs: Item[]; raw: Item }> = {
  tostones: { cooker: 'fryer', needs: ['platano_picado'], raw: 'platano' },
  batido: { cooker: 'blender', needs: ['mamey_picado'], raw: 'mamey' },
};
const dishOf = (cooker: Cooker) => DISHES.find((dish) => RECIPES[dish].cooker === cooker)!;

export type Role = 'prep' | 'cook';
// Se turnan: cada partida, al revés que la anterior.
export const rolesFor = (plays: number): [Role, Role] => (plays % 2 === 0 ? ['prep', 'cook'] : ['cook', 'prep']);

export type StationKind = 'crate' | 'board' | 'counter' | 'trash' | 'window' | Cooker;
export type Station = { id: number; kind: StationKind; side: Role; x: number; z: number; item?: Item };

// La cocina (metros): el mostrador del medio en z = 0; quien prepara abajo (z > 0, cerca de la cámara) y
// quien cocina arriba.
export const KITCHEN = { halfWidth: 2.05, wall: 1.8, back: 2.1, walk: { x: 1.45, near: 0.55, far: 1.5 } } as const;

export const STATIONS: readonly Station[] = [
  { id: 0, kind: 'crate', side: 'prep', x: -KITCHEN.wall, z: 0.75, item: 'platano' },
  { id: 1, kind: 'crate', side: 'prep', x: -KITCHEN.wall, z: 1.5, item: 'mamey' },
  { id: 2, kind: 'board', side: 'prep', x: -0.45, z: KITCHEN.back },
  { id: 3, kind: 'board', side: 'prep', x: 0.45, z: KITCHEN.back },
  { id: 4, kind: 'window', side: 'prep', x: KITCHEN.wall, z: 0.75 },
  { id: 5, kind: 'trash', side: 'prep', x: KITCHEN.wall, z: 1.5 },
  { id: 6, kind: 'fryer', side: 'cook', x: -0.6, z: -KITCHEN.back },
  { id: 7, kind: 'blender', side: 'cook', x: 0.6, z: -KITCHEN.back },
  { id: 8, kind: 'trash', side: 'cook', x: -KITCHEN.wall, z: -1.1 },
  // Una mesada libre, para dejar algo un momento.
  { id: 9, kind: 'counter', side: 'cook', x: KITCHEN.wall, z: -1.1 },
];

// Los lugares del mostrador: los dos de la izquierda van de quien prepara a quien cocina; los otros dos, al revés.
export type Slot = { index: number; x: number; from: Role };
export const SLOTS: readonly Slot[] = [-1.1, -0.45, 0.45, 1.1].map((x, index) => ({ index, x, from: index < 2 ? 'prep' : 'cook' }));

export type Order = { id: number; dish: Dish; at: number; deadline: number };

export function cookOrders(seed: string): Order[] {
  const random = createRandom(`cook:${seed}`);
  const orders: Order[] = [];
  let t: number = COOK.firstOrder;
  let previous: Dish | null = null;
  while (t < COOK.length - 12) {
    // Nunca el mismo plato tres veces seguidas.
    let dish = DISHES[Math.floor(random() * DISHES.length)];
    if (dish === previous && orders.length > 1 && orders[orders.length - 2].dish === dish) dish = DISHES[(DISHES.indexOf(dish) + 1) % DISHES.length];
    orders.push({ id: orders.length, dish, at: t, deadline: t + COOK.patience });
    previous = dish;
    const k = Math.min(1, t / (COOK.length * 0.7));
    t += COOK.orderGap[0] + (COOK.orderGap[1] - COOK.orderGap[0]) * k + (random() - 0.5) * 3;
  }
  return orders;
}

// Lo que hay en cada puesto con estado (tablas y fuegos). Solo el dueño lo cambia.
export type StationState = { item: Item | null; progress: number; startedAt: number | null; parts: Item[] };
const emptyState = (): StationState => ({ item: null, progress: 0, startedAt: null, parts: [] });

// Qué hay en un fuego a esa hora: lo que se puso, el plato listo o quemado.
export function cookerContent(kind: Cooker, state: StationState, t: number): { item: Item | null; ready: boolean; burnt: boolean; progress: number } {
  if (state.startedAt === null) return { item: state.item, ready: false, burnt: false, progress: 0 };
  const elapsed = t - state.startedAt;
  const cook = COOK.cookTime[kind];
  if (elapsed < cook) return { item: state.item, ready: false, burnt: false, progress: elapsed / cook };
  if (kind === 'fryer' && elapsed >= cook + COOK.burnAfter) return { item: 'quemado', ready: true, burnt: true, progress: 1 };
  return { item: dishOf(kind), ready: true, burnt: false, progress: 1 };
}

export type SlotState = { item: Item | null; id: number };

// Eventos (confiables, en orden) entre los dos teléfonos.
export const EVENT = { put: 1, take: 2, serve: 3 } as const;

export type Player = { x: number; z: number; yaw: number; vx: number; vz: number; holding: Item | null; chopAt: number; actAt: number };

export type Action = { label: string; run: () => ActionResult };
export type ActionResult = 'grab' | 'drop' | 'chop' | 'chopped' | 'cook' | 'serve' | 'wrong' | 'trash' | 'pass' | 'take';

/**
 * La cocina vista por un jugador: lo propio (su chibi, sus puestos, lo que puso en el mostrador) lo simula
 * acá; lo del otro llega por red. Lo usan los teléfonos y el bot.
 */
export class Kitchen {
  readonly role: Role;
  readonly orders: Order[];
  readonly me: Player;
  readonly states = new Map<number, StationState>();
  readonly slots: SlotState[] = SLOTS.map(() => ({ item: null, id: -1 }));
  // Pedidos servidos (id → puntos).
  readonly served = new Map<number, number>();
  private nextId = 1;
  private readonly send: (data: number[]) => void;

  constructor(seed: string, role: Role, send: (data: number[]) => void) {
    this.role = role;
    this.orders = cookOrders(seed);
    this.send = send;
    const start = role === 'prep' ? { x: 0, z: 1.4 } : { x: 0, z: -1.5 };
    this.me = { ...start, yaw: role === 'prep' ? Math.PI : 0, vx: 0, vz: 0, holding: null, chopAt: -1e9, actAt: -1e9 };
    for (const station of STATIONS) if (station.side === role && station.kind !== 'crate') this.states.set(station.id, emptyState());
  }

  // Caminar dentro de la propia mitad.
  move(x: number, z: number, dt: number) {
    const length = Math.hypot(x, z);
    const scale = length > 1 ? 1 / length : 1;
    const k = Math.min(1, 18 * dt);
    this.me.vx += (x * scale * COOK.speed - this.me.vx) * k;
    this.me.vz += (z * scale * COOK.speed - this.me.vz) * k;
    const { walk } = KITCHEN;
    const [zMin, zMax] = this.role === 'prep' ? [walk.near, walk.far] : [-walk.far, -walk.near];
    this.me.x = Math.max(-walk.x, Math.min(walk.x, this.me.x + this.me.vx * dt));
    this.me.z = Math.max(zMin, Math.min(zMax, this.me.z + this.me.vz * dt));
    if (Math.hypot(this.me.vx, this.me.vz) > 0.3) this.me.yaw = Math.atan2(this.me.vx, this.me.vz);
  }

  // Lo que tiene enfrente para usar: el puesto (o lugar del mostrador) más cerca, un poco adelante suyo.
  target(): { station?: Station; slot?: Slot } | null {
    const ax = this.me.x + Math.sin(this.me.yaw) * 0.35;
    const az = this.me.z + Math.cos(this.me.yaw) * 0.35;
    let best: { station?: Station; slot?: Slot } | null = null;
    let bestDistance: number = COOK.reach;
    for (const station of STATIONS) {
      if (station.side !== this.role) continue;
      const d = Math.hypot(station.x - ax, station.z - az);
      if (d < bestDistance) [best, bestDistance] = [{ station }, d];
    }
    for (const slot of SLOTS) {
      const d = Math.hypot(slot.x - ax, 0 - az);
      if (d < bestDistance) [best, bestDistance] = [{ slot }, d];
    }
    return best;
  }

  /** Qué pasa si toca el botón ahora (null: nada que hacer ahí). */
  action(t: number): Action | null {
    const target = this.target();
    if (!target) return null;
    const me = this.me;
    const holding = me.holding;
    if (target.slot) {
      const slot = target.slot;
      const state = this.slots[slot.index];
      if (slot.from === this.role && !state.item && holding)
        return {
          label: 'Pasar',
          run: () => {
            const id = this.nextId++ * 2 + (this.role === 'prep' ? 0 : 1);
            state.item = holding;
            state.id = id;
            me.holding = null;
            this.send([EVENT.put, slot.index, itemCode(holding), id]);
            return 'pass';
          },
        };
      if (slot.from !== this.role && state.item && !holding)
        return {
          label: 'Agarrar',
          run: () => {
            me.holding = state.item;
            this.send([EVENT.take, slot.index, state.id]);
            state.item = null;
            state.id = -1;
            return 'take';
          },
        };
      return null;
    }
    const station = target.station!;
    const state = this.states.get(station.id);
    switch (station.kind) {
      case 'crate':
        return holding ? null : { label: 'Agarrar', run: () => ((me.holding = station.item!), 'grab') };
      case 'trash':
        return holding ? { label: 'Tirar', run: () => ((me.holding = null), 'trash') } : null;
      case 'window':
        if (!isDish(holding)) return null;
        return {
          label: 'Servir',
          run: () => {
            const order = this.openOrders(t).find((o) => o.dish === holding);
            if (!order) return 'wrong';
            const points = COOK.serve + Math.round(COOK.tip * Math.max(0, (order.deadline - t) / COOK.patience));
            this.served.set(order.id, points);
            me.holding = null;
            this.send([EVENT.serve, order.id, points]);
            return 'serve';
          },
        };
      case 'counter':
        if (!state) return null;
        if (!state.item && holding) return { label: 'Dejar', run: () => ((state.item = holding), (me.holding = null), 'drop') };
        if (state.item && !holding) return { label: 'Agarrar', run: () => ((me.holding = state.item), (state.item = null), 'grab') };
        return null;
      case 'board':
        // La tabla también sirve para dejar cualquier cosa; picar, solo lo que se pica.
        if (!state) return null;
        if (!state.item && holding) return { label: 'Dejar', run: () => ((state.item = holding), (state.progress = 0), (me.holding = null), 'drop') };
        if (state.item && CHOPPED[state.item] && !holding)
          return {
            label: 'Picar',
            run: () => {
              state.progress++;
              me.chopAt = t;
              if (state.progress < COOK.chops) return 'chop';
              state.item = CHOPPED[state.item!]!;
              return 'chopped';
            },
          };
        if (state.item && !holding) return { label: 'Agarrar', run: () => ((me.holding = state.item), (state.item = null), (state.progress = 0), 'grab') };
        return null;
      default: {
        if (!state) return null;
        const cooker = station.kind as Cooker;
        const content = cookerContent(cooker, state, t);
        if (content.ready && !holding)
          return {
            label: 'Agarrar',
            run: () => {
              me.holding = content.item;
              Object.assign(state, emptyState());
              return 'grab';
            },
          };
        const needs = RECIPES[dishOf(cooker)].needs;
        if (state.startedAt === null && holding && needs.includes(holding) && !state.parts.includes(holding))
          return {
            label: 'Poner',
            run: () => {
              state.parts.push(holding);
              state.item = holding;
              me.holding = null;
              if (needs.every((part) => state.parts.includes(part))) {
                state.startedAt = t;
                return 'cook';
              }
              return 'drop';
            },
          };
        return null;
      }
    }
  }

  act(t: number): ActionResult | null {
    const action = this.action(t);
    if (!action) return null;
    this.me.actAt = t;
    return action.run();
  }

  // Lo que manda el otro teléfono.
  receive(data: number[]) {
    const [kind, a, b, c] = data;
    if (kind === EVENT.put) this.slots[a] = { item: itemOf(b), id: c };
    else if (kind === EVENT.take && this.slots[a]?.id === b) this.slots[a] = { item: null, id: -1 };
    else if (kind === EVENT.serve) this.served.set(a, b);
  }

  openOrders(t: number) {
    return this.orders.filter((o) => o.at <= t && t < o.deadline && !this.served.has(o.id));
  }

  score(t: number) {
    let total = 0;
    for (const order of this.orders) {
      const served = this.served.get(order.id);
      if (served !== undefined) total += served;
      else if (t >= order.deadline) total += COOK.late;
    }
    return Math.max(0, total);
  }

  /** Lo que se manda al otro para que vea: el chibi, lo que lleva y los propios puestos (hasta 16 números). */
  snapshot(t: number) {
    const me = this.me;
    const data = [t, me.x, me.z, me.yaw, me.vx, me.vz, itemCode(me.holding), me.chopAt];
    for (const station of STATIONS) {
      if (station.side !== this.role) continue;
      const state = this.states.get(station.id);
      if (!state) continue;
      // Tablas: qué hay y cuántos golpes; fuegos: qué partes (una por bit) y cuándo empezó.
      if (station.kind === 'board') data.push(itemCode(state.item), state.progress);
      else if (station.kind === 'counter') data.push(itemCode(state.item));
      else if (station.kind !== 'trash') data.push(partsMask(state.parts), state.startedAt ?? -1);
    }
    return data.map((v) => Math.round(v * 1000) / 1000);
  }
}

const partsMask = (parts: Item[]) => parts.reduce((mask, part) => mask | (1 << ITEMS.indexOf(part)), 0);
const partsOf = (mask: number) => ITEMS.filter((_, i) => mask & (1 << i));

// Lo que se ve del otro, leído de su muestra.
export type Seen = { t: number; x: number; z: number; yaw: number; vx: number; vz: number; holding: Item | null; chopAt: number; states: Map<number, StationState> };

export function readSnapshot(role: Role, data: number[]): Seen {
  const [t, x, z, yaw, vx, vz, holding, chopAt] = data;
  const states = new Map<number, StationState>();
  let i = 8;
  for (const station of STATIONS) {
    if (station.side !== role || station.kind === 'crate' || station.kind === 'trash' || station.kind === 'window') continue;
    if (station.kind === 'counter') {
      states.set(station.id, { item: itemOf(data[i] ?? -1), progress: 0, startedAt: null, parts: [] });
      i += 1;
      continue;
    }
    if (station.kind === 'board') {
      states.set(station.id, { item: itemOf(data[i]), progress: data[i + 1] ?? 0, startedAt: null, parts: [] });
    } else {
      const parts = partsOf(data[i] ?? 0);
      const startedAt = (data[i + 1] ?? -1) >= 0 ? data[i + 1] : null;
      states.set(station.id, { item: parts[parts.length - 1] ?? null, progress: 0, startedAt, parts });
    }
    i += 2;
  }
  return { t, x, z, yaw, vx, vz, holding: itemOf(holding), chopAt, states };
}

export const starsFor = (score: number) => COOK.stars.filter((s) => score >= s).length;

export function cookFinish(score: number): MinigameFinish {
  const stars = starsFor(score);
  return { score, label: `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} · ${score} puntos`, completed: stars > 0 };
}

// Qué hacer ahora, para quien juega por primera vez: una frase y adónde ir (el puesto o el lugar del
// mostrador que se marca con una flechita).
export type Guide = { text: string; station?: number; slot?: number };

const DISH_NAME: Record<Dish, string> = { tostones: 'los tostones', batido: 'el batido' };
const RAW_NAME: Partial<Record<Item, string>> = { platano: 'un plátano', mamey: 'un mamey' };

// Lo que tiene el otro en su mitad (en la mano, en sus puestos), según su última muestra: para no pedir de más.
export function itemsOf(seen: Seen | null, t: number): Item[] {
  if (!seen) return [];
  const items: Item[] = seen.holding ? [seen.holding] : [];
  for (const [id, state] of seen.states) {
    const station = STATIONS[id];
    if (station.kind === 'fryer' || station.kind === 'blender') {
      const content = cookerContent(station.kind, state, t);
      if (content.item) items.push(content.item);
    } else if (state.item) items.push(state.item);
  }
  return items;
}

export function guide(kitchen: Kitchen, t: number, theirs: Item[] = []): Guide {
  const holding = kitchen.me.holding;
  const find = (kind: StationKind, test: (state: StationState | undefined, station: Station) => boolean = () => true) =>
    STATIONS.find((st) => st.side === kitchen.role && st.kind === kind && test(kitchen.states.get(st.id), st))?.id;
  const slot = (from: Role, full: boolean) => SLOTS.find((s) => s.from === from && !!kitchen.slots[s.index].item === full)?.index;
  if (holding === 'quemado') return { text: 'Se quemó: a la basura', station: find('trash') };
  if (kitchen.role === 'prep') {
    if (holding && CHOPPED[holding]) return { text: 'Pícalo en la tabla', station: find('board', (s) => !s?.item) };
    if (isDish(holding)) return { text: '¡Sírvelo en la ventanita!', station: find('window') };
    if (holding) return { text: 'Pásalo por el mostrador (amarillo)', slot: slot('prep', false) };
    const ready = slot('cook', true);
    if (ready !== undefined) return { text: '¡Un plato listo! Agárralo', slot: ready };
    const chopping = find('board', (s) => !!s?.item && !!CHOPPED[s.item]);
    if (chopping !== undefined) return { text: 'Pica: toca varias veces', station: chopping };
    const chopped = find('board', (s) => !!s?.item);
    if (chopped !== undefined) return { text: 'Agarra lo picado', station: chopped };
    // El pedido más viejo que todavía no se está haciendo (lo que ya está en camino, no se repite).
    const inWorks: Item[] = [...kitchen.slots.map((s) => s.item), ...[...kitchen.states.values()].map((s) => s.item), ...theirs].filter((i): i is Item => !!i);
    const order = kitchen.openOrders(t).find((o) => {
      const raw = RECIPES[o.dish].raw;
      const index = inWorks.findIndex((item) => item === raw || item === CHOPPED[raw] || item === o.dish);
      if (index === -1) return true;
      inWorks.splice(index, 1);
      return false;
    });
    if (!order) return { text: kitchen.openOrders(t).length ? 'Espera los platos que vienen' : 'Espera el próximo pedido' };
    const raw = RECIPES[order.dish].raw;
    return { text: `Saca ${RAW_NAME[raw]} para ${DISH_NAME[order.dish]}`, station: STATIONS.find((st) => st.kind === 'crate' && st.item === raw)!.id };
  }
  if (holding && !isDish(holding)) {
    const dish = DISHES.find((d) => RECIPES[d].needs.includes(holding));
    if (!dish) return { text: 'A la basura', station: find('trash') };
    const cooker = RECIPES[dish].cooker;
    const free = find(cooker, (s) => !!s && s.startedAt === null && !s.parts.includes(holding));
    if (free !== undefined) return { text: cooker === 'fryer' ? 'A la freidora' : 'A la licuadora', station: free };
    return { text: 'Está ocupado: déjalo en la mesada', station: find('counter', (s) => !s?.item) };
  }
  if (isDish(holding)) return { text: 'Pásalo por el mostrador (celeste)', slot: slot('cook', false) };
  for (const kind of ['fryer', 'blender'] as const) {
    const id = find(kind);
    const state = id === undefined ? undefined : kitchen.states.get(id);
    if (!state || state.startedAt === null) continue;
    const content = cookerContent(kind, state, t);
    if (content.burnt) return { text: '¡Se quemó! Sácalo y tíralo', station: id };
    if (content.ready) return { text: '¡Listo! Sácalo', station: id };
  }
  const passed = slot('prep', true);
  if (passed !== undefined) return { text: 'Agarra lo que te pasaron', slot: passed };
  const parked = find('counter', (s) => !!s?.item);
  if (parked !== undefined) return { text: 'Toma lo que dejaste en la mesada', station: parked };
  const cooking = find('fryer', (s) => !!s && s.startedAt !== null);
  if (cooking !== undefined) return { text: 'Friendo… ¡que no se queme!', station: cooking };
  return { text: 'Espera lo que te pasen' };
}
