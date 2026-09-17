import type { DeviceInfo } from '@shared/protocol.ts';

type NavigatorExtras = Navigator & { deviceMemory?: number; connection?: { effectiveType?: string; downlink?: number } };

// Revisión silenciosa del teléfono: ella no ve nada de esto, solo le llega a Él.
export function readDeviceInfo(): DeviceInfo {
  const nav = navigator as NavigatorExtras;
  const info: DeviceInfo = {
    userAgent: nav.userAgent,
    screen: `${screen.width}×${screen.height}`,
    pixelRatio: devicePixelRatio,
    touch: nav.maxTouchPoints > 0,
    cores: nav.hardwareConcurrency || null,
    memoryGb: nav.deviceMemory ?? null,
    webgl: null,
    gpu: null,
    maxTextureSize: null,
    network: nav.connection?.effectiveType ? `${nav.connection.effectiveType}${nav.connection.downlink ? ` · ${nav.connection.downlink} Mbps` : ''}` : null,
  };

  const canvas = document.createElement('canvas');
  const gl = (canvas.getContext('webgl2') as WebGLRenderingContext | null) ?? canvas.getContext('webgl');
  if (gl) {
    info.webgl = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? 'webgl2' : 'webgl';
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    info.gpu = String(debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    info.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return info;
}

// "iPhone · iOS 15.7" a partir del user agent, para leerlo de un vistazo.
export function describeDevice(userAgent: string) {
  const ios = /(iPhone|iPad|iPod).*?OS (\d+)_(\d+)/.exec(userAgent);
  if (ios) return `${ios[1]} · iOS ${ios[2]}.${ios[3]}`;
  const android = /Android (\d+(?:\.\d+)?)/.exec(userAgent);
  if (android) return `Android ${android[1]}`;
  if (/Mac OS X/.test(userAgent)) return 'Mac';
  if (/Windows/.test(userAgent)) return 'Windows';
  if (/Linux/.test(userAgent)) return 'Linux';
  return userAgent.slice(0, 40);
}

export function describeBrowser(userAgent: string) {
  const match = /(CriOS|FxiOS|Edg|Chrome|Firefox)\/(\d+)/.exec(userAgent) ?? /Version\/(\d+(?:\.\d+)?).*Safari/.exec(userAgent);
  if (!match) return '';
  return match.length === 3 ? `${match[1].replace('CriOS', 'Chrome').replace('FxiOS', 'Firefox')} ${match[2]}` : `Safari ${match[1]}`;
}
