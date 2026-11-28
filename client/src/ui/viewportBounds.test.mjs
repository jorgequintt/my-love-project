import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewportBounds } from './viewportBounds.ts';

test('the composer stays above an iPhone keyboard whether Safari shrinks, pans, or resizes the page', () => {
  for (const [layout, visual, expectedBottom] of [
    [667, { offsetTop: 0, height: 367 }, 300],
    [667, { offsetTop: 67, height: 300 }, 300],
    [367, { offsetTop: 0, height: 367 }, 0],
    [375, { offsetTop: 20, height: 170 }, 185],
  ]) {
    const view = viewportBounds(layout, visual);
    assert.equal(view.bottom, expectedBottom);
    const dockBottom = layout - view.bottom;
    const fieldBottom = dockBottom - 12;
    assert(fieldBottom < visual.offsetTop + visual.height, 'the input includes breathing room above the keyboard');
    assert.equal(view.top + view.height, dockBottom);
  }
});

test('delayed or stale offsets cannot put overlays below the page, including after dismissing the keyboard', () => {
  assert.deepEqual(viewportBounds(667, { offsetTop: 28, height: 667 }), { top: 28, height: 639, bottom: 0 });
  assert.deepEqual(viewportBounds(667, { offsetTop: -10, height: 667 }), { top: 0, height: 667, bottom: 0 });
  assert.deepEqual(viewportBounds(667, null), { top: 0, height: 667, bottom: 0 });
});
