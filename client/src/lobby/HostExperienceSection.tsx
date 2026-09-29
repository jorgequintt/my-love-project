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
    </>
  );
}
