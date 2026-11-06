import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, ConeGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry } from 'three';
import type { Item } from '@shared/world/types.ts';
import type { KeepStore } from '../keep/store';
import { lettersFor, worldNotes } from './notes';

/**
 * Las notitas en el mundo (SC-27, SC-27a): un sobrecito que flota y se mece un poco, brillante para verse de lejos.
 * Las de él, celestes con un lacre de corazón; las de ella, rosas con un moñito. Y la banderita del buzón, levantada
 * cuando hay cartas sin abrir para quien juega en este teléfono (SC-60).
 */
const ENVELOPE = new BoxGeometry(0.34, 0.22, 0.03);
const FLAP = new ConeGeometry(0.2, 0.12, 3).rotateZ(Math.PI).rotateY(Math.PI / 6);
const SEAL = new SphereGeometry(0.045, 8, 5);
const BOW = new SphereGeometry(0.04, 6, 4);
const PAPER = { 0: new MeshBasicMaterial({ color: '#bcd8ef' }), 1: new MeshBasicMaterial({ color: '#f6c2d6' }) };
const FLAP_COLOR = { 0: new MeshBasicMaterial({ color: '#9fc3e6' }), 1: new MeshBasicMaterial({ color: '#efa9c4' }) };
const SEAL_COLOR = { 0: new MeshBasicMaterial({ color: '#c0405e' }), 1: new MeshBasicMaterial({ color: '#e58fb0' }) };
const FLAG = new MeshBasicMaterial({ color: '#e0465e' });

export function Notes3D({ keep, seat, mailbox }: { keep: KeepStore; seat: 0 | 1; mailbox: Item | null }) {
  const version = useSyncExternalStore(keep.subscribe, keep.getVersion);
  const group = useMemo(() => new Group(), []);
  const flag = useMemo(() => {
    const mesh = new Mesh(new BoxGeometry(0.03, 0.24, 0.16).translate(0, 0.12, 0.08), FLAG);
    mesh.visible = false;
    return mesh;
  }, []);

  useEffect(() => {
    const made: Group[] = [];
    for (const note of worldNotes(keep)) {
      const author = note.by;
      const envelope = new Group();
      envelope.add(new Mesh(ENVELOPE, PAPER[author]));
      const flap = new Mesh(FLAP, FLAP_COLOR[author]);
      flap.position.set(0, 0.05, 0.02);
      envelope.add(flap);
      if (author === 0) {
        const seal = new Mesh(SEAL, SEAL_COLOR[0]);
        seal.position.set(0, 0, 0.025);
        envelope.add(seal);
      } else {
        for (const side of [-1, 1]) {
          const bow = new Mesh(BOW, SEAL_COLOR[1]);
          bow.position.set(side * 0.045, 0, 0.025);
          bow.scale.set(1.3, 0.8, 0.5);
          envelope.add(bow);
        }
      }
      envelope.position.set(note.x, 0.75, note.z);
      envelope.userData.seed = (note.x * 7.1 + note.z * 3.3) % 6.28;
      group.add(envelope);
      made.push(envelope);
    }
    // La banderita: arriba si hay cartas sin abrir para mí.
    const unread = lettersFor(keep, seat).some((letter) => !letter.opened);
    flag.visible = mailbox !== null;
    if (mailbox) {
      flag.position.set(mailbox.x + Math.sin(mailbox.r + Math.PI / 2) * 0.2, 1.1, mailbox.z + Math.cos(mailbox.r + Math.PI / 2) * 0.2);
      flag.rotation.set(unread ? 0 : Math.PI / 2, mailbox.r, 0);
    }
    return () => made.forEach((envelope) => group.remove(envelope));
  }, [keep, version, seat, mailbox, group, flag]);

  // Flotan y se mecen.
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (const envelope of group.children) {
      const seed = envelope.userData.seed as number;
      envelope.position.y = 0.75 + Math.sin(t * 1.6 + seed) * 0.06;
      envelope.rotation.y = t * 0.6 + seed;
    }
  });

  return (
    <>
      <primitive object={group} />
      <primitive object={flag} />
    </>
  );
}
