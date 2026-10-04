import { AmbientLight, Color, DirectionalLight, PerspectiveCamera, SRGBColorSpace, Scene, Vector3, WebGLRenderTarget, type Object3D, type WebGLRenderer } from 'three';

/**
 * Una foto de un objeto 3D (fondo transparente) para usar como imagen en el HTML: botones, carteles. Se saca
 * con el mismo renderer de la escena. El objeto se toma prestado un momento (se lo saca de donde esté y se
 * lo devuelve después).
 */
export function snapshotObject(gl: WebGLRenderer, object: Object3D, { size = 128, from = new Vector3(0, 0.25, 1.2), at = new Vector3(0, 0, 0), fov = 30 } = {}) {
  const scene = new Scene();
  scene.add(new AmbientLight('#fff2f2', 1.6));
  const sun = new DirectionalLight('#fff1d6', 2.4);
  sun.position.set(2, 4, 5);
  scene.add(sun);
  const parent = object.parent;
  const visible = object.visible;
  object.visible = true;
  scene.add(object);
  const camera = new PerspectiveCamera(fov, 1, 0.05, 20);
  camera.position.copy(from);
  camera.lookAt(at);

  const target = new WebGLRenderTarget(size, size, { samples: 4 });
  target.texture.colorSpace = SRGBColorSpace;
  const previous = gl.getRenderTarget();
  const clearColor = gl.getClearColor(new Color());
  const clearAlpha = gl.getClearAlpha();
  gl.setRenderTarget(target);
  gl.setClearColor(0x000000, 0);
  gl.clear();
  gl.render(scene, camera);
  const pixels = new Uint8Array(size * size * 4);
  gl.readRenderTargetPixels(target, 0, 0, size, size, pixels);
  gl.setRenderTarget(previous);
  gl.setClearColor(clearColor, clearAlpha);
  target.dispose();

  scene.remove(object);
  if (parent) parent.add(object);
  object.visible = visible;

  // WebGL lee de abajo hacia arriba: se da vuelta al pasarlo a la imagen.
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(size, size);
  for (let row = 0; row < size; row++) image.data.set(pixels.subarray((size - 1 - row) * size * 4, (size - row) * size * 4), row * size * 4);
  context.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}
