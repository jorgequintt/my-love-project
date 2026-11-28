import { nearestFreeSpot } from '@shared/benches.ts';
import type { BenchSpot } from '@shared/benches.ts';
import type { ThreeEvent } from '@react-three/fiber';
import { AUTO_APPROACH_REACH } from '@shared/approach.ts';
import { BED, FIRE_AT, FIRE_BENCH, toWorld } from '@shared/world/cottage.ts';
import type { Item } from '@shared/world/types.ts';
import type { Connection } from '../net/Connection';
import { useConnection } from '../net/useConnection';
import { coupleView } from './Couple';

/** Seats act only on the player who taps; shared encounters keep their invitations. */
export function TogetherTargets({ net, house, bed, seats = [], onSeat }: { net: Connection; house: Item | null; bed: Item | undefined; seats?: readonly BenchSpot[]; onSeat: (index: number) => void }) {
  useConnection(net);
  if (net.seat === null || net.together || net.proposal || net.dance) return null;
  const invite = (kind: 'cama' | 'fogata', anchor: { x: number; z: number }, bench?: number) => (event: ThreeEvent<MouseEvent>) => {
    const seat = net.seat!;
    if (net.solo || !net.connected[0] || !net.connected[1] || Math.hypot(coupleView.x[seat] - anchor.x, coupleView.z[seat] - anchor.z) > 5 || ![0, 1].every(i => Math.hypot(coupleView.x[i] - anchor.x, coupleView.z[i] - anchor.z) <= AUTO_APPROACH_REACH)) return;
    event.stopPropagation(); net.send({ type: 'propose', kind, bench });
  };
  const fire = house && toWorld(house, FIRE_AT.x, FIRE_AT.z), bench = house && toWorld(house, FIRE_BENCH.x, FIRE_BENCH.z);
  return <>
    {bed && <mesh position={[bed.x, .65, bed.z]} rotation-y={bed.r} scale={bed.s} onClick={invite('cama', bed)}><boxGeometry args={[BED.width, .55, BED.length]} /><meshBasicMaterial visible={false} /></mesh>}
    {[...new Set(seats.filter(s => !s.lie).map(s => s.bench))].map(bench => {
      const pair = seats.filter(s => s.bench === bench && !s.lie);
      if (pair.length < 2) return null;
      const at = { x: (pair[0].x + pair[1].x) / 2, z: (pair[0].z + pair[1].z) / 2 };
      return <mesh key={bench} position={[at.x, .5, at.z]} rotation-y={pair[0].yaw} onClick={event => {
        const own = net.seat!;
        if (coupleView.seat[own] !== null) return;
        const index = nearestFreeSpot(seats, { x: coupleView.x[own], z: coupleView.z[own] }, coupleView.seat[own === 0 ? 1 : 0], bench);
        if (index === null) return;
        event.stopPropagation(); onSeat(index);
      }}><boxGeometry args={[1.65, .7, .7]} /><meshBasicMaterial visible={false} /></mesh>;
    })}
    {house && fire && bench && <mesh position={[bench.x, .3, bench.z]} rotation-y={house.r} scale={house.s} onClick={invite('fogata', fire)}><boxGeometry args={[2, .65, .65]} /><meshBasicMaterial visible={false} /></mesh>}
  </>;
}
