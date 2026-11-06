import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';

/**
 * Pintar la casita (SC-22): qué se pinta, los colores y los patrones. Los patrones se dibujan en el momento (un
 * cuadrito que se repite), así no hay que bajar imágenes.
 */

export type PaintTarget = 'pared-fondo' | 'pared-izquierda' | 'pared-derecha' | 'pared-puerta' | 'piso' | 'puerta' | 'techo';
export const PAINT_TARGETS: { id: PaintTarget; label: string; kind: 'wall' | 'floor' | 'solid' }[] = [
  { id: 'pared-fondo', label: 'Pared del fondo', kind: 'wall' },
  { id: 'pared-izquierda', label: 'Pared izquierda', kind: 'wall' },
  { id: 'pared-derecha', label: 'Pared derecha', kind: 'wall' },
  { id: 'pared-puerta', label: 'Pared de la puerta', kind: 'wall' },
  { id: 'piso', label: 'Piso', kind: 'floor' },
  { id: 'puerta', label: 'Puerta (afuera)', kind: 'solid' },
  { id: 'techo', label: 'Techo (afuera)', kind: 'solid' },
];

// SC-22 *borrador*.
export const PAINT_COLORS: { id: string; label: string; hex: string }[] = [
  { id: 'rosa-empolvado', label: 'Rosa empolvado', hex: '#e8b7c3' },
  { id: 'rosa-chicle', label: 'Rosa chicle', hex: '#f28db2' },
  { id: 'durazno', label: 'Durazno', hex: '#f6c3a4' },
  { id: 'crema', label: 'Crema', hex: '#f6ead8' },
  { id: 'blanco-perla', label: 'Blanco perla', hex: '#fbf6f1' },
  { id: 'lila', label: 'Lila', hex: '#d3b8e0' },
  { id: 'lavanda', label: 'Lavanda', hex: '#b6a3d6' },
  { id: 'menta', label: 'Menta', hex: '#bfe3d0' },
  { id: 'celeste', label: 'Celeste bebé', hex: '#bcd8ef' },
  { id: 'vino', label: 'Vino', hex: '#9c4a64' },
];

export const WALL_PATTERNS: { id: string; label: string }[] = [
  { id: 'liso', label: 'Liso' },
  { id: 'rayas', label: 'Rayas' },
  { id: 'lunares', label: 'Lunares' },
  { id: 'vichy', label: 'Vichy' },
  { id: 'florecitas', label: 'Florecitas' },
  { id: 'corazones', label: 'Corazoncitos' },
  { id: 'monos', label: 'Moñitos' },
  { id: 'friso', label: 'Friso y papel' },
];

export const FLOORS: { id: string; label: string }[] = [
  { id: 'madera', label: 'Madera clara' },
  { id: 'madera-blanca', label: 'Madera blanca' },
  { id: 'damero', label: 'Damero' },
  { id: 'baldosas', label: 'Baldosas de flores' },
  { id: 'alfombrado', label: 'Alfombrado' },
];

// Cómo queda pintada cada cosa si nadie la pintó (como se ve la casita nueva).
export const DEFAULT_PAINT: Record<PaintTarget, { color: string; patron: string }> = {
  'pared-fondo': { color: 'crema', patron: 'liso' },
  'pared-izquierda': { color: 'crema', patron: 'liso' },
  'pared-derecha': { color: 'crema', patron: 'liso' },
  'pared-puerta': { color: 'crema', patron: 'liso' },
  piso: { color: 'crema', patron: 'madera' },
  puerta: { color: 'rosa-empolvado', patron: 'liso' },
  techo: { color: 'rosa-empolvado', patron: 'liso' },
};

export const colorHex = (id: string) => PAINT_COLORS.find((c) => c.id === id)?.hex ?? '#f6ead8';

// Cuánto mide el cuadrito que se repite (m).
export const TILE = 0.7;
const FRISO_HEIGHT = 2.7;
const SIZE = 128;
const cache = new Map<string, Texture>();

/** La textura de un patrón con su color (se reusa). `friso`: no se repite en vertical (la pared entera). */
export function patternTexture(pattern: string, colorId: string) {
  const key = `${pattern}:${colorId}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d')!;
  const base = colorHex(colorId);
  const accent = mix(base, '#ffffff', 0.55);
  const deep = mix(base, '#5a3a4a', 0.28);
  g.fillStyle = base;
  g.fillRect(0, 0, SIZE, SIZE);
  const S = SIZE;
  switch (pattern) {
    case 'rayas':
      g.fillStyle = accent;
      for (let x = 0; x < S; x += 32) g.fillRect(x, 0, 12, S);
      break;
    case 'lunares':
      g.fillStyle = accent;
      for (const [x, y] of [
        [32, 32],
        [96, 96],
        [96, 32],
        [32, 96],
      ])
        dot(g, x, y, 9);
      break;
    case 'vichy':
      g.globalAlpha = 0.45;
      g.fillStyle = accent;
      for (let i = 0; i < S; i += 32) {
        g.fillRect(i, 0, 16, S);
        g.fillRect(0, i, S, 16);
      }
      g.globalAlpha = 1;
      break;
    case 'florecitas':
      for (const [x, y, c] of [
        [32, 32, accent],
        [96, 96, accent],
        [96, 30, deep],
        [30, 96, deep],
      ] as const)
        flower(g, x, y, 11, c);
      break;
    case 'corazones':
      for (const [x, y] of [
        [32, 36],
        [96, 100],
      ])
        heart(g, x, y, 14, accent);
      for (const [x, y] of [
        [96, 36],
        [32, 100],
      ])
        heart(g, x, y, 9, deep);
      break;
    case 'monos':
      for (const [x, y] of [
        [32, 32],
        [96, 96],
      ])
        bow(g, x, y, 14, deep);
      break;
    case 'friso':
      // Abajo un friso de tablitas más claras, una moldura, y arriba el color con florecitas.
      g.fillStyle = accent;
      g.fillRect(0, S * 0.62, S, S * 0.38);
      g.fillStyle = deep;
      g.fillRect(0, S * 0.6, S, 4);
      for (let x = 8; x < S; x += 22) g.fillRect(x, S * 0.62, 2, S * 0.38);
      for (const [x, y] of [
        [20, 20],
        [70, 46],
        [110, 14],
      ])
        flower(g, x, y, 6, accent);
      break;
    case 'madera':
    case 'madera-blanca': {
      const wood = pattern === 'madera' ? '#caa68c' : '#efe3d8';
      g.fillStyle = wood;
      g.fillRect(0, 0, S, S);
      g.fillStyle = mix(wood, '#6a4a40', 0.25);
      for (let y = 0; y < S; y += 32) g.fillRect(0, y, S, 2);
      for (let y = 0; y < S; y += 32) g.fillRect(((y / 32) % 2) * 64 + 20, y, 2, 32);
      break;
    }
    case 'damero':
      g.fillStyle = colorHex('crema');
      g.fillRect(0, 0, S, S);
      g.fillStyle = base === colorHex('crema') ? colorHex('rosa-empolvado') : base;
      g.fillRect(0, 0, S / 2, S / 2);
      g.fillRect(S / 2, S / 2, S / 2, S / 2);
      break;
    case 'baldosas':
      g.fillStyle = deep;
      g.fillRect(0, 0, S, 3);
      g.fillRect(0, 0, 3, S);
      flower(g, S / 2, S / 2, 18, accent);
      break;
    case 'alfombrado':
      g.globalAlpha = 0.15;
      g.fillStyle = deep;
      for (let i = 0; i < 400; i++) g.fillRect(((i * 37) % S) + (i % 3), ((i * 53) % S) + (i % 5), 2, 2);
      g.globalAlpha = 1;
      break;
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = 2;
  // Las coordenadas de las paredes y el piso van en metros: un cuadrito cada TILE m (el friso, la pared entera).
  texture.repeat.set(1 / TILE, pattern === 'friso' ? 1 / FRISO_HEIGHT : 1 / TILE);
  cache.set(key, texture);
  return texture;
}

function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

function flower(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  g.fillStyle = color;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    dot(g, x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.42);
  }
  g.fillStyle = '#f6d36b';
  dot(g, x, y, r * 0.28);
}

function heart(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y + r * 0.9);
  g.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.6, y - r * 1.1, x, y - r * 0.35);
  g.bezierCurveTo(x + r * 0.6, y - r * 1.1, x + r * 1.4, y - r * 0.1, x, y + r * 0.9);
  g.fill();
}

function bow(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x - r, y - r * 0.6);
  g.lineTo(x - r, y + r * 0.6);
  g.closePath();
  g.moveTo(x, y);
  g.lineTo(x + r, y - r * 0.6);
  g.lineTo(x + r, y + r * 0.6);
  g.closePath();
  g.fill();
  dot(g, x, y, r * 0.25);
}

function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const channel = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  return `#${((channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).padStart(6, '0')}`;
}
