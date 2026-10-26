import { DANCE_STYLES } from '@shared/dance.ts';
import type { Connection } from '../net/Connection';
import { useConnection } from '../net/useConnection';
import { Section, actionButton } from '../ui/DevPanel';
import { PartnerStatus } from './PartnerStatus';

// Dentro de la experiencia, Él sigue viendo cómo está el teléfono de ella.
export function HostExperienceSection({ net }: { net: Connection }) {
  useConnection(net);
  return (
    <>
      <Section title="Ella">
        <PartnerStatus net={net} compact onDark />
      </Section>
      <Section title="Minijuegos">
        <button style={actionButton(false)} onClick={() => net.send({ type: 'devToPortal' })}>
          Llevarnos al portal
        </button>
      </Section>
      <Section title="Bancos">
        <button style={actionButton(false)} onClick={() => net.send({ type: 'devToBench' })}>
          Llevarnos a un banco
        </button>
      </Section>
      <Section title="Claro de la luna">
        <button style={actionButton(false)} onClick={() => net.send({ type: 'devToGlade' })}>
          Llevarnos al claro
        </button>
        <button style={actionButton(false)} onClick={() => net.send({ type: 'devGladeEnd' })}>
          Bailar desde el final
        </button>
      </Section>
      <Section title="Variantes del baile">
        {/* Cada una queda elegida para los próximos bailes del claro (hasta reiniciar el servidor). */}
        {DANCE_STYLES.map((style) => (
          <div key={style.id} style={{ display: 'flex', gap: 6 }}>
            <button style={{ ...actionButton(false), flex: 1, minWidth: 0 }} onClick={() => net.send({ type: 'devDance', style: style.id })}>
              {style.name}
            </button>
            <button style={{ ...actionButton(false), flex: '0 0 auto', width: 'auto' }} onClick={() => net.send({ type: 'devDance', style: style.id, fromEnd: true })}>
              Final
            </button>
          </div>
        ))}
      </Section>
    </>
  );
}
