import { expect, it } from 'vitest';
import { blendAnchors } from '../../src/renderer/editor/scroll-sync';

// A nested list: the last letter of "uno.b" (row 200, preview 210), then the
// letter "d" of "- dos" on the next row (editor 225, preview 250). The li
// edges between them share the editor row top of "dos" but sit higher in the
// preview (the end of the nested list and the top of the "dos" item).
const before = { editor: 200, preview: 210 };
const after = { editor: 225, preview: 250 };
const edges = [
  { editor: 225, preview: 232 },
  { editor: 225, preview: 240 },
];

it('aligns the letter on the reference row, not a block edge on the same editor row', () => {
  expect(blendAnchors(before, after, edges, 225, 'editor')).toBe(250);
});

it('keeps the offset inside the letter row instead of clamping to its top', () => {
  expect(blendAnchors(before, after, edges, 235, 'editor')).toBe(260);
  expect(blendAnchors(before, after, edges, 190, 'editor')).toBe(200);
});

it('still interpolates through block edges strictly between the letters', () => {
  const image = [{ editor: 205, preview: 230 }];
  expect(blendAnchors(before, after, image, 205, 'editor')).toBe(230);
  expect(blendAnchors(before, after, image, 215, 'editor')).toBe(240);
});

it('maps the other way with the same rules', () => {
  expect(blendAnchors(before, after, edges, 250, 'preview')).toBe(225);
});
