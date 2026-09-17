import { ConeGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial } from 'three';
import { PALETTE } from './palette';

const SHAFT_BOTTOM = -0.12;
const SHAFT_TOP = 0.95;
const CANOPY_RADIUS = 0.62;
const CANOPY_HEIGHT = 0.24;

// El origen del grupo es el punto donde la mano sujeta el mango.
export function createUmbrella() {
  const canopy = new Mesh(
    new ConeGeometry(CANOPY_RADIUS, CANOPY_HEIGHT, 10, 1, true),
    new MeshStandardMaterial({ color: PALETTE.pale, roughness: 0.85, side: DoubleSide, flatShading: true }),
  );
  canopy.position.y = SHAFT_TOP - CANOPY_HEIGHT / 2;

  const shaft = new Mesh(
    new CylinderGeometry(0.009, 0.009, SHAFT_TOP - SHAFT_BOTTOM, 6),
    new MeshStandardMaterial({ color: '#1b2536', roughness: 0.6 }),
  );
  shaft.position.y = (SHAFT_TOP + SHAFT_BOTTOM) / 2;

  const umbrella = new Group();
  umbrella.add(canopy, shaft);
  umbrella.visible = false;
  return umbrella;
}
