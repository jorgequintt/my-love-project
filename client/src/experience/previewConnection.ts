import { Connection } from '../net/Connection';
import { DEFAULT_BODY_PARAMS, type ClientMessage } from '@shared/protocol.ts';

/** Local transport for review screens. Never connects, authenticates or sends to a partner. */
export function previewConnection(onAction?: (message: ClientMessage, net: Connection) => void) {
  const net = new Connection({ token: 'preview', seat: 0, params: DEFAULT_BODY_PARAMS, room: 'isolated-preview' });
  const listeners = new Set<() => void>();
  net.status = 'online';
  net.connected = [true, true];
  net.phase = 'experience';
  net.chat = [];
  net.subscribe = listener => { listeners.add(listener); return () => { listeners.delete(listener); }; };
  const notify = () => { net.version++; for (const listener of listeners) listener(); };
  net.send = message => {
    if (message.type === 'chat') net.chat = [...net.chat, { id: net.chat.length + 1, seat: 0, text: message.text, sentAt: Date.now() }];
    else onAction?.(message, net);
    notify();
  };
  net.typed = () => {};
  net.stopTyping = () => {};
  return { net, notify };
}
