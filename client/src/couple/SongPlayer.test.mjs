import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ root: new URL('../../', import.meta.url).pathname, server: { middlewareMode: true }, appType: 'custom' });
const { SongPlayer } = await server.ssrLoadModule('/src/couple/SongPlayer.ts');
const { FABLE } = await server.ssrLoadModule('/@fs/' + new URL('../../../shared/src/dance.ts', import.meta.url).pathname);
await server.close();
class Context {
  state = 'running'; currentTime = 100; sampleRate = 44100; destination = {}; sources = []; decodes = 0;
  createBuffer() { return {}; }
  createBufferSource() { const source = { connect() { return this; }, disconnect() {}, start(...args) { this.started = args; }, stop(...args) { this.stopped = args; } }; this.sources.push(source); return source; }
  createGain() { return { connect() { return this; }, disconnect() {}, gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime(value) { this.value = value; }, setTargetAtTime(value) { this.value = value; }, cancelScheduledValues() {} } }; }
  decodeAudioData(bytes, ready) { this.decodes++; ready({ duration: 149 }); }
  async resume() { this.state = 'running'; }
}
test('rocola reuses the dance buffer, leaves its clock alone and yields when the dance starts', async () => {
  globalThis.AudioContext = Context; globalThis.window = { clearInterval() {} };
  const player = new SongPlayer(FABLE); player.setTrack(new ArrayBuffer(8));
  assert(await player.startBackground(12, 0, .4));
  assert.equal(player.playing, false); assert.equal(player.songTimeAt(performance.now()), 0);
  const context = player.audioContext, background = context.sources.at(-1);
  assert(background.started[1] >= 12 && background.started[1] < 13);
  player.setBackgroundVolume(.2); assert.equal(player.background.gain.gain.value, .2);
  player.stopBackground(); assert(background.stopped);
  assert(await player.startBackground(30, 0, .2)); assert.equal(context.decodes, 1);
  const resumed = context.sources.at(-1); player.start(0, FABLE);
  assert.equal(player.playing, true); assert(resumed.stopped); assert.equal(player.background, null);
  player.stop(); delete globalThis.AudioContext; delete globalThis.window;
});

test('rocola audio is non-looping and reaching the end creates no new source', async () => {
  globalThis.AudioContext = Context; globalThis.window = { clearInterval() {} };
  try {
    const player = new SongPlayer(FABLE); player.setTrack(new ArrayBuffer(8));
    assert(await player.startBackground(0, 0, .4));
    const context = player.audioContext, source = context.sources.at(-1);
    assert.equal(source.loop, false);
    const count = context.sources.length;
    source.onended();
    assert.equal(player.background, null);
    assert.equal(context.sources.length, count);
    assert(await player.startBackground(149, 0, .4));
    assert.equal(context.sources.length, count);
    assert.equal(player.background, null);
  } finally { delete globalThis.AudioContext; delete globalThis.window; }
});
