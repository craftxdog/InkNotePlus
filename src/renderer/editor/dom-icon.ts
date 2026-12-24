type Shape = readonly [tag: string, attributes: Record<string, string>];

const path = (d: string): Shape => ['path', { d }];

// Lucide icons drawn by hand for the editor's widgets and panels, which live
// outside React. Same 24px grid and stroke as the rest of the app's icons.
const icons = {
  copy: [
    ['rect', { width: '8', height: '4', x: '8', y: '2', rx: '1', ry: '1' }],
    path(
      'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2',
    ),
    path('M12 11h4'),
    path('M12 16h4'),
    path('M8 11h.01'),
    path('M8 16h.01'),
  ],
  done: [path('M20 6 9 17l-5-5')],
  up: [path('m18 15-6-6-6 6')],
  down: [path('m6 9 6 6 6-6')],
  right: [path('m9 18 6-6-6-6')],
  close: [path('M18 6 6 18'), path('m6 6 12 12')],
  search: [
    path('m21 21-4.34-4.34'),
    ['circle', { cx: '11', cy: '11', r: '8' }],
  ],
} as const satisfies Record<string, readonly Shape[]>;

export function domIcon(name: keyof typeof icons, size = 16) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [key, value] of Object.entries({
    width: String(size),
    height: String(size),
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.6',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  }))
    svg.setAttribute(key, value);
  for (const [tag, attributes] of icons[name] as readonly Shape[]) {
    const child = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes))
      child.setAttribute(key, value);
    svg.append(child);
  }
  return svg;
}
