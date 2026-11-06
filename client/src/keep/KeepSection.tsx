import { useSyncExternalStore } from 'react';
import { Row, Section } from '../ui/DevPanel';
import type { KeepStore } from './store';

/** En el panel de Jorge: cuánto hay de lo que queda y si falta mandar algo (SC-40). */
export function KeepSection({ keep }: { keep: KeepStore }) {
  useSyncExternalStore(keep.subscribe, keep.getVersion);
  const { total, unsent, seq } = keep.stats;
  return (
    <Section title="Lo que queda">
      <Row label="Cambios">{keep.loaded ? String(total) : 'leyendo…'}</Row>
      <Row label="Sin mandar">{String(unsent)}</Row>
      <Row label="Del servidor hasta">{String(seq)}</Row>
    </Section>
  );
}
