import type { DanceState } from '@shared/dance.ts';
import type { PulseMessage, Seat, SnapshotMessage } from '@shared/protocol.ts';
import { shortestAngle, type BodyInput, type CoupleState } from '@shared/simulation.ts';
import type { Connection } from './Connection';

// Sin noticias del otro durante este tiempo, se vuelve fantasma y se queda quieto.
export const STALE_AFTER_MS = 1000;
// Si la predicción local se alejó más que esto del servidor, se salta directo en vez de deslizarse.
const SNAP_DISTANCE = 3;
// Corrección por snapshot: la propia es suave para no quitar respuesta al control; la del otro, más firme.
const OWN_CORRECTION = 0.1;
const PARTNER_CORRECTION = 0.35;
const PARTNER_YAW_CORRECTION = 0.5;
const MAX_EXTRAPOLATION_S = 0.5;

export function isPartnerStale(net: Connection) {
  const partner = net.partner;
  return (
    net.status !== 'online' ||
    partner === null ||
    !net.connected[partner] ||
    performance.now() - net.snapshotReceivedAt > STALE_AFTER_MS
  );
}

export function mergeInputs(a: BodyInput, b: BodyInput): BodyInput {
  const x = a.move.x + b.move.x;
  const z = a.move.z + b.move.z;
  const length = Math.hypot(x, z);
  const scale = length > 1 ? 1 / length : 1;
  return {
    move: { x: x * scale, z: z * scale },
    offerHand: a.offerHand || b.offerHand,
    seat: a.seat ?? b.seat ?? null,
    cuddle: a.cuddle === true || b.cuddle === true,
    emote: Math.max(a.emote ?? 0, b.emote ?? 0),
  };
}

/**
 * Acerca la simulación local al estado del servidor. El snapshot se proyecta hacia adelante con su velocidad
 * para compensar lo que tardó en llegar. Quién sostiene la mano de quién lo decide siempre el servidor.
 */
export function reconcile(state: CoupleState, snapshot: SnapshotMessage, own: Seat, serverNow: number, ownRequest: number | null = null) {
  const age = Math.min(Math.max((serverNow - snapshot.serverTime) / 1000, 0), MAX_EXTRAPOLATION_S);
  state.bodies.forEach((body, i) => {
    const server = snapshot.bodies[i];
    const targetX = server.x + server.vx * age;
    const targetZ = server.z + server.vz * age;
    const errorX = targetX - body.pos.x;
    const errorZ = targetZ - body.pos.z;
    if (Math.hypot(errorX, errorZ) > SNAP_DISTANCE) {
      body.pos.x = targetX;
      body.pos.z = targetZ;
      body.yaw = server.yaw;
    } else {
      const gain = i === own ? OWN_CORRECTION : PARTNER_CORRECTION;
      body.pos.x += errorX * gain;
      body.pos.z += errorZ * gain;
      if (i !== own) body.yaw += shortestAngle(server.yaw - body.yaw) * PARTNER_YAW_CORRECTION;
    }
    if (snapshot.holding) body.handSide = server.handSide;
    // Dónde está sentado el otro lo dice el servidor. El propio se predice al tocar el botón; solo se corrige
    // cuando el servidor ya vio el pedido y aun así decidió otra cosa (p. ej. el lugar estaba ocupado).
    const requested = snapshot.inputs[i].seat ?? null;
    if (i !== own || (requested === (ownRequest ?? null) && server.seat !== body.seat)) body.seat = server.seat;
    if (i !== own) body.cuddling = server.cuddling;
  });
  state.holding = snapshot.holding;
}

// Un compás resuelto por el servidor manda sobre lo que se haya supuesto localmente, aunque llegue tarde.
export function applyPulse(dance: DanceState, message: PulseMessage) {
  const pulse = dance.pulses.get(message.pulse) ?? { offsets: [null, null], resolved: false, success: false };
  message.offsets.forEach((offset, i) => {
    if (offset !== null) pulse.offsets[i] = offset;
  });
  pulse.resolved = true;
  if (message.success && !pulse.success) {
    pulse.success = true;
    dance.successes.push(message.pulse);
  }
  dance.pulses.set(message.pulse, pulse);
}
