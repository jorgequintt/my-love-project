import { useRef, type CSSProperties } from 'react';

/**
 * Selector de color del editor.
 *
 * Por debajo sigue siendo el `<input type="color">` nativo del navegador —no hay que reinventar la
 * rueda de color—, pero ese input vive escondido y centrado en la pantalla en vez de donde se ve la
 * muestra. El picker que abre el navegador se ancla a la posición del *input*, no del clic: si el
 * input está pegado al borde derecho del panel (como en esta barra lateral angosta), el picker se
 * abre hacia la derecha y se sale de la página. Centrado, siempre tiene lugar de sobra alrededor.
 *
 * *Error corregido (19 sep):* el selector de colores se salía de la pantalla por la derecha.
 */
export function ColorField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" style={{ ...swatch, background: value }} onClick={() => input.current?.click()} aria-label="Elegir color" />
      <input ref={input} type="color" tabIndex={-1} value={value} onChange={(e) => onChange(e.target.value)} style={hidden} />
    </>
  );
}

const swatch: CSSProperties = {
  width: 44,
  height: 26,
  padding: 0,
  border: 'none',
  borderRadius: 4,
  cursor: 'pointer',
};

// Sin tamaño y sin poder recibir clics propios: solo existe para que el navegador ancle ahí su picker.
const hidden: CSSProperties = {
  position: 'fixed',
  left: '50%',
  top: '50%',
  width: 0,
  height: 0,
  padding: 0,
  margin: 0,
  border: 'none',
  opacity: 0,
  pointerEvents: 'none',
};
