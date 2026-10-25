// Crea (o rehace) el claro de la luna: la zona del baile, con su línea de tiempo al ritmo de «Fable».
// Los textos son de relleno: Jorge los escribe en el editor del jardín (zona «Claro de la luna»).
// Uso: node server/scripts/addGladeScene.ts server/data        (o server/data-prod)
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { newId, type EventAction, type WorldDoc, type Zone } from '../../shared/src/world/types.ts';

const dir = process.argv[2];
if (!dir) throw new Error('Falta la carpeta de datos (server/data o server/data-prod)');
const file = join(dir, 'world.json');
const doc = JSON.parse(readFileSync(file, 'utf8')) as WorldDoc;

const action = (type: string, at: number, params: Record<string, unknown>): EventAction => ({ id: newId('a'), type, at, params });

// La canción: 0–15 s una introducción muy suave, 15–35 s crece, 35–120 s llena, y de 120 s se apaga (dura 149 s).
// Los pasos terminan a los 136 s y ahí aparece el beso. Una frase cada 13 s, de a una, arriba para no tapar a la pareja.
const MESSAGE_TIMES = [9, 22, 35, 48, 61, 74, 87, 100, 113];
const actions: EventAction[] = [
  // Cae la noche: cielo azul profundo y luz de luna.
  action('sky', 0, { skyTop: '#0f0d24', skyHorizon: '#2b2350', skyGlow: '#7d86c9', sunColor: '#a9b8ff', transition: 12, hold: 0 }),
  // Luciérnagas: cuando la canción ya creció, unas cálidas; cuando está llena, más, de luz fría de luna.
  action('fireflies', 30, { color: '#ffd27a', amount: 70, radius: 9, seconds: 0 }),
  action('fireflies', 62, { color: '#cfe0ff', amount: 40, radius: 6, seconds: 0 }),
  ...MESSAGE_TIMES.map((at, i) =>
    action('text', at, {
      text: `(Mensaje ${i + 1}: escríbelo en el editor, zona «Claro de la luna»)`,
      style: 'whisper',
      position: 'top',
      lineSeconds: 3.5,
      holdSeconds: 7,
    }),
  ),
  // La última, grande, mientras la canción se apaga.
  action('text', 126, { text: '(Última frase: por ejemplo, «Te amo»)', style: 'title', position: 'center', lineSeconds: 4, holdSeconds: 6 }),
];

// Donde lo deja layoutWorld.ts: al final del paseo desde la salida.
const zone: Zone = { id: 'claro-luna', name: 'Claro de la luna', x: 0, z: 3, radius: 7.5, trigger: 'dance', repeat: true, actions };
const existing = doc.zones.findIndex((z) => z.id === zone.id);
// Si ya existe, se conservan los textos que Jorge haya escrito.
if (existing >= 0) {
  const old = doc.zones[existing];
  doc.zones[existing] = { ...zone, x: old.x, z: old.z, radius: old.radius, actions: old.actions.some((a) => a.type === 'text' && !String(a.params.text).startsWith('(')) ? old.actions : actions };
} else {
  doc.zones.push(zone);
}

const history = join(dir, 'world-history');
mkdirSync(history, { recursive: true });
copyFileSync(file, join(history, `${String(doc.revision).padStart(6, '0')}.json`));
doc.revision += 1;
doc.updatedAt = Date.now();
writeFileSync(file, JSON.stringify(doc));
console.log(`Mundo ${file}: versión ${doc.revision}, zona «${zone.name}» con ${doc.zones.find((z) => z.id === zone.id)!.actions.length} momentos.`);
