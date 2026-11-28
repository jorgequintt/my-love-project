import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeJukebox, finishJukebox, jukeboxTime, JUKEBOX_IDLE } from './jukebox.ts';
import { FABLE_SECONDS } from './dance.ts';
test('Fable resumes at the shared offset on either phone, including after reconnecting', () => {
  let state = changeJukebox(JUKEBOX_IDLE, 'play', 1000);
  assert.equal(jukeboxTime(state, 31000), 30);
  state = changeJukebox(state, 'pause', 31000); assert.equal(jukeboxTime(state, 90000), 30);
  state = changeJukebox(state, 'play', 91000); assert.equal(jukeboxTime(JSON.parse(JSON.stringify(state)), 96000), 35);
  assert.equal(jukeboxTime(state, 999999), FABLE_SECONDS);
  assert.equal(changeJukebox(state, 'play', 999999).offset, 0);
  assert.equal(changeJukebox(state, 'restart', 96000).offset, 0);
});

test('Fable ends once and stays stopped across later ticks and reconnects', () => {
  const playing = changeJukebox(JUKEBOX_IDLE, 'play', 1000);
  assert.equal(finishJukebox(playing, 149999), playing);
  const ended = finishJukebox(playing, 150000);
  assert.equal(ended.playing, false);
  assert.equal(ended.offset, FABLE_SECONDS);
  assert.equal(finishJukebox(ended, 999999), ended);
  const reconnected = JSON.parse(JSON.stringify(ended));
  assert.equal(jukeboxTime(reconnected, 999999), FABLE_SECONDS);
  assert.equal(finishJukebox(reconnected, 999999).playing, false);
});
