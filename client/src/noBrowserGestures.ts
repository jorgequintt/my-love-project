/**
 * Lo que el CSS de index.html no alcanza a frenar: el iPhone ignora «sin zoom» y deja pellizcar para agrandar, y en
 * Android mantener apretado abre el menú del navegador. Se frena en toda la página, salvo donde se escribe.
 */
const typing = (target: EventTarget | null) => {
  // La selección puede empezar en un pedazo de texto, no en un elemento: se mira su elemento.
  const element = target instanceof HTMLElement ? target : target instanceof Node ? target.parentElement : null;
  return element !== null && (element.isContentEditable || element.closest('input, textarea') !== null);
};

export function blockBrowserGestures() {
  // Safari (iPhone): el pellizco para hacer zoom llega como «gesture»; y por si acaso, cualquier toque de dos dedos.
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (event) => event.preventDefault(), { passive: false });
  }
  document.addEventListener(
    'touchmove',
    (event) => {
      if (event.touches.length > 1) event.preventDefault();
    },
    { passive: false },
  );
  // Doble toque o doble clic: nunca agranda.
  document.addEventListener('dblclick', (event) => event.preventDefault(), { passive: false });
  // Mantener apretado: sin menú del navegador, salvo en el chat (para pegar).
  document.addEventListener('contextmenu', (event) => {
    if (!typing(event.target)) event.preventDefault();
  });
  // Si quedó algo seleccionado por accidente fuera de un campo de texto, se suelta.
  document.addEventListener('selectstart', (event) => {
    if (!typing(event.target)) event.preventDefault();
  });
}
