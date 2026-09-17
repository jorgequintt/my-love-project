import { useState, type CSSProperties, type FormEvent } from 'react';
import { Screen } from '../ui/Screen';
import { COLORS, SERIF, SANS, primaryButton } from '../ui/theme';
import { login, type Session } from './auth';

export function LoginScreen({ onLogin }: { onLogin: (session: Session) => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      onLogin(await login(password));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setBusy(false);
    }
  };

  return (
    <Screen style={{ justifyContent: 'center' }}>
      <form style={form} onSubmit={submit}>
        <h1 style={title}>Hola</h1>
        <p style={subtitle}>Escribe tu contraseña para entrar.</p>
        <input
          style={input}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Contraseña"
          autoComplete="current-password"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
        />
        <button style={primaryButton(password.length > 0 && !busy)} disabled={!password || busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
        <p style={errorText} role="alert">
          {error}
        </p>
      </form>
    </Screen>
  );
}

const form: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 14, width: 'min(320px, calc(100vw - 48px))', margin: '0 auto' };
const title: CSSProperties = { margin: 0, font: `italic 40px ${SERIF}`, textAlign: 'center' };
const subtitle: CSSProperties = { margin: '0 0 8px', textAlign: 'center', color: COLORS.muted };
// 16px o más: con menos, Safari hace zoom al enfocar el campo.
const input: CSSProperties = {
  font: `16px ${SANS}`,
  padding: '12px 14px',
  borderRadius: 12,
  border: `1px solid ${COLORS.line}`,
  background: COLORS.surface,
  color: COLORS.text,
  outline: 'none',
};
const errorText: CSSProperties = { minHeight: 20, margin: 0, textAlign: 'center', color: COLORS.bad, fontSize: 14 };
