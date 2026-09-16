import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import { SkeletonHelper, type Group } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

export type CharacterAction = 'Idle' | 'Walk';

type Props = {
  url: string;
  action: CharacterAction;
  showSkeleton?: boolean;
  position?: [number, number, number];
  rotationY?: number;
};

export function Character({ url, action, showSkeleton = false, position, rotationY = 0 }: Props) {
  const root = useRef<Group>(null);
  const { scene, animations } = useGLTF(url);
  const model = useMemo(() => cloneSkinned(scene), [scene]);
  const skeleton = useMemo(() => new SkeletonHelper(model), [model]);
  const { actions } = useAnimations(animations, root);
  const scene3d = useThree((state) => state.scene);

  useEffect(() => {
    const current = actions[action];
    current?.reset().fadeIn(0.25).play();
    return () => {
      current?.fadeOut(0.25);
    };
  }, [action, actions]);

  // SkeletonHelper copies the model's world matrix, so it must live at scene level, not inside this group.
  useEffect(() => {
    if (!showSkeleton) return;
    scene3d.add(skeleton);
    return () => {
      scene3d.remove(skeleton);
    };
  }, [scene3d, skeleton, showSkeleton]);

  useEffect(() => () => skeleton.dispose(), [skeleton]);

  return (
    <group ref={root} position={position} rotation-y={rotationY}>
      <primitive object={model} />
    </group>
  );
}
