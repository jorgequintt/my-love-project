import { useEffect, useMemo, useRef } from 'react';
import { REPORT_HEARTBEAT_MS, type ClientReport } from '@shared/protocol.ts';
import type { SongPlayer } from '../couple/SongPlayer';
import type { ExperienceStats } from '../experience/Experience';
import type { Connection } from '../net/Connection';
import { readDeviceInfo } from './deviceInfo';
import type { Preloader } from './preload';

const SAMPLE_MS = 500;

type Sources = {
  net: Connection;
  preloader: Preloader;
  song: SongPlayer;
  stats: ExperienceStats;
  view: ClientReport['view'];
  ready: boolean;
};

// Reporta al servidor el estado de este teléfono: en cuanto algo cambia, y como latido aunque nada cambie.
export function useReporter({ net, preloader, song, stats, view, ready }: Sources) {
  const device = useMemo(readDeviceInfo, []);
  const latest = useRef({ view, ready });
  latest.current = { view, ready };
  const sampleRef = useRef<(force?: boolean) => void>(() => {});

  useEffect(() => {
    let lastKey = '';
    let lastSentAt = 0;
    const sample = (force = false) => {
      if (net.status !== 'online') return;
      const report: ClientReport = {
        ...latest.current,
        preload: preloader.state,
        audio: song.audioState,
        visible: document.visibilityState === 'visible',
        orientation: innerWidth > innerHeight ? 'landscape' : 'portrait',
        rttMs: Math.round(net.rttMs),
        fps: stats.fps,
        device,
      };
      // La latencia, los fps y el avance fino de la descarga varían siempre: viajan con el latido.
      const key = JSON.stringify({ ...report, rttMs: 0, fps: null, preload: { ...report.preload, progress: Math.floor(report.preload.progress * 10) } });
      const now = performance.now();
      if (!force && key === lastKey && now - lastSentAt < REPORT_HEARTBEAT_MS) return;
      lastKey = key;
      lastSentAt = now;
      net.send({ type: 'report', report });
    };
    sampleRef.current = sample;

    const timer = window.setInterval(sample, SAMPLE_MS);
    // Al pasar a segundo plano, iOS congela la página casi de inmediato: se avisa antes.
    const onVisibility = () => sample(true);
    document.addEventListener('visibilitychange', onVisibility);
    // Tras reconectar, el servidor necesita el reporte de nuevo.
    const unsubscribe = net.onMessage((message) => message.type === 'welcome' && sample(true));
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      unsubscribe();
    };
  }, [net, preloader, song, stats, device]);

  useEffect(() => sampleRef.current(true), [view, ready]);
}
