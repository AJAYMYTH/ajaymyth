import * as simpleIcons from 'simple-icons';

const SLUG_TO_KEY = new Map();
for (const value of Object.values(simpleIcons)) {
  if (value && typeof value === 'object' && value.slug && value.path) {
    SLUG_TO_KEY.set(value.slug.toLowerCase(), value);
  }
}

// Custom minimal line/vector icons (24x24 viewBox) for brands absent from simple-icons
const CUSTOM_ICONS = {
  aws: {
    type: 'stroke',
    body: `<path d="M5.5 14.2C3.6 14 2.2 12.6 2.2 10.7c0-1.7 1.2-3.1 2.8-3.4C5.5 4.9 7.6 3.2 10.1 3.2c2.8 0 5.1 2.1 5.3 4.8 1.9.3 3.4 1.8 3.4 3.7 0 1.4-.8 2.5-2 3.1" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.5 17.5c4.2 2.8 10.8 2.8 15 0" fill="none" stroke-width="1.8" stroke-linecap="round"/><path d="M17.2 16.4l2.7 1-1.3 2.5" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  linkedin: {
    type: 'stroke',
    body: `<rect x="3" y="3" width="18" height="18" rx="3.2" fill="none" stroke-width="1.9"/><line x1="8" y1="10.5" x2="8" y2="16.5" stroke-width="1.9" stroke-linecap="round"/><circle cx="8" cy="7.5" r="1.1" stroke="none" class="icon-dot"/><path d="M12 16.5v-6m0 2c0-1.4 1.1-2.2 2.4-2.2 1.4 0 2.1.9 2.1 2.4v3.8" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  email: {
    type: 'stroke',
    body: `<rect x="2.8" y="5" width="18.4" height="14" rx="2.5" fill="none" stroke-width="1.9"/><path d="M3.6 6.4l8.4 6.2 8.4-6.2" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  repo: {
    type: 'stroke',
    body: `<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v16H7.5A2.5 2.5 0 0 0 5 20.5V4.5z" fill="none" stroke-width="1.9" stroke-linejoin="round"/><path d="M5 18.5A2.5 2.5 0 0 1 7.5 16H19" fill="none" stroke-width="1.9" stroke-linecap="round"/><line x1="9" y1="7" x2="15" y2="7" stroke-width="1.8" stroke-linecap="round"/>`,
  },
  fallback: {
    type: 'stroke',
    body: `<rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke-width="1.9"/><rect x="9" y="9" width="6" height="6" rx="1" stroke="none" class="icon-dot"/>`,
  },
};

export function renderIcon(name, { x = 0, y = 0, size = 24, color = '#1E0B0C' } = {}) {
  const key = String(name || '').toLowerCase();
  const custom = CUSTOM_ICONS[key];
  const scale = size / 24;

  if (custom) {
    const body = custom.body
      .replaceAll('stroke-width=', `stroke="${color}" stroke-width=`)
      .replaceAll('class="icon-dot"', `fill="${color}"`);
    return `<g transform="translate(${x} ${y}) scale(${scale.toFixed(4)})">${body}</g>`;
  }

  const si = SLUG_TO_KEY.get(key);
  if (si) {
    return `<g transform="translate(${x} ${y}) scale(${scale.toFixed(4)})"><path d="${si.path}" fill="${color}"/></g>`;
  }

  const fb = CUSTOM_ICONS.fallback.body
    .replaceAll('stroke-width=', `stroke="${color}" stroke-width=`)
    .replaceAll('class="icon-dot"', `fill="${color}"`);
  return `<g transform="translate(${x} ${y}) scale(${scale.toFixed(4)})">${fb}</g>`;
}
