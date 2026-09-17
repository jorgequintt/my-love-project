import type { NetSim } from '../../shared/src/protocol.ts';

type Direction = 'in' | 'out';

/**
 * Simula una conexión mala para un cliente: latencia, variación y cortes completos.
 * Un corte congela ambos sentidos a la vez, como una caída real. Las entregas nunca se reordenan
 * (WebSocket va sobre TCP): un paquete lento retrasa a los que vienen detrás.
 */
export class Link {
  private sim: NetSim = { latencyMs: 0, jitterMs: 0, stallEverySeconds: 0, stallMs: 0 };
  private readonly lastDeliveryAt: Record<Direction, number> = { in: 0, out: 0 };
  private stallUntil = 0;
  private nextStallAt = 0;

  deliver(direction: Direction, send: () => void) {
    const now = performance.now();
    const { latencyMs, jitterMs, stallEverySeconds, stallMs } = this.sim;

    if (stallEverySeconds > 0) {
      if (this.nextStallAt === 0) this.nextStallAt = now + this.nextStallDelay();
      if (now >= this.nextStallAt) {
        this.stallUntil = now + stallMs;
        this.nextStallAt = now + stallMs + this.nextStallDelay();
      }
    }

    const at = Math.max(now + latencyMs + Math.random() * jitterMs, this.lastDeliveryAt[direction], this.stallUntil);
    this.lastDeliveryAt[direction] = at;
    if (at <= now) send();
    else setTimeout(send, at - now);
  }

  configure(sim: NetSim) {
    this.sim = sim;
    this.nextStallAt = 0;
    this.stallUntil = 0;
  }

  private nextStallDelay() {
    return this.sim.stallEverySeconds * 1000 * (0.5 + Math.random());
  }
}
