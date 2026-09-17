import type { Connection } from '../net/Connection';
import { useConnection } from '../net/useConnection';
import { Section, actionButton } from '../ui/DevPanel';
import { PartnerStatus } from './PartnerStatus';

// Dentro de la experiencia, Él sigue viendo el teléfono de ella y puede regresar a ambos a la sala de espera.
export function HostExperienceSection({ net }: { net: Connection }) {
  useConnection(net);
  return (
    <Section title="Ella">
      <PartnerStatus net={net} compact />
      <button style={{ ...actionButton(false), marginTop: 8 }} onClick={() => net.send({ type: 'endExperience' })}>
        Volver a la sala de espera
      </button>
    </Section>
  );
}
