import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FontTracker } from './lib/font.mjs';
import { renderIcon } from './lib/icons.mjs';
import { textToPixelGrid } from './lib/pixel-font.mjs';
import { buildPortraitMatrix, portraitCellShade } from './lib/portrait.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_PATH = path.join(__dirname, 'data', 'github.json');
const CARDS_DIR = path.join(__dirname, 'cards');
const README_PATH = path.join(ROOT, 'README.md');

const LANG_COLORS = {
  JavaScript: '#8E8E8E',
  TypeScript: '#5E5E5E',
  Python: '#A3A3A3',
  Kotlin: '#757575',
  Rust: '#525252',
  Astro: '#999999',
  HTML: '#BDBDBD',
  CSS: '#696969',
  Shell: '#808080',
  Dart: '#ADADAD',
  PowerShell: '#636363',
  Other: '#8C8C8C',
};

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function shortHash(text) {
  return crypto.createHash('sha1').update(String(text)).digest('hex').slice(0, 7);
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function wrapText(text, maxChars) {
  const words = String(text ?? '').trim().split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += ` ${w}`;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function formatNumber(n) {
  return Number(n ?? 0).toLocaleString('en-US');
}

function formatShortDate(isoDate) {
  if (!isoDate) return '—';
  const d = new Date(`${isoDate}T00:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function formatMonthDay(isoDate) {
  if (!isoDate) return '—';
  const d = new Date(`${isoDate}T00:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function formatRange(start, end) {
  if (!start || !end) return 'No active streak';
  const sy = start.slice(0, 4);
  const ey = end.slice(0, 4);
  if (sy === ey) {
    return `${formatMonthDay(start)} – ${formatMonthDay(end)}, ${ey}`;
  }
  return `${formatShortDate(start)} – ${formatShortDate(end)}`;
}

function sampleData(username) {
  const rng = seededRand(4202026);
  const end = new Date('2026-12-23T00:00:00Z');
  // Build 53 full weeks ending on Saturday of current week
  const totalDays = 53 * 7;
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - (totalDays - 1));

  const weeks = [];
  let totalContributions = 0;

  // Plant a clear sample longest streak of 18 days
  const streakStartIdx = 285;
  const streakEndIdx = 302;
  // Plant a current streak of 5 days at the very end
  const currStartIdx = totalDays - 5;

  for (let w = 0; w < 53; w += 1) {
    const days = [];
    for (let d = 0; d < 7; d += 1) {
      const idx = w * 7 + d;
      const dt = new Date(start);
      dt.setUTCDate(start.getUTCDate() + idx);
      const date = dt.toISOString().slice(0, 10);

      let count = 0;
      if (idx >= streakStartIdx && idx <= streakEndIdx) {
        count = 2 + Math.floor(rng() * 8);
      } else if (idx >= currStartIdx) {
        count = 1 + Math.floor(rng() * 5);
      } else {
        const roll = rng();
        if (roll > 0.72) count = 1 + Math.floor(rng() * 3);
        if (roll > 0.88) count = 4 + Math.floor(rng() * 6);
        if (roll > 0.96) count = 9 + Math.floor(rng() * 6);
      }

      const level = count === 0 ? 0 : count <= 2 ? 1 : count <= 4 ? 2 : count <= 8 ? 3 : 4;
      totalContributions += count;
      days.push({ date, count, level });
    }
    weeks.push(days);
  }

  const flat = weeks.flat();
  return {
    sample: true,
    username,
    followers: 4,
    stats: {
      commits: 342,
      pullRequests: 14,
      issues: 9,
      stars: 18,
      repos: 27,
    },
    languages: [
      { name: 'TypeScript', size: 34000, color: '#3178C6' },
      { name: 'Python', size: 25000, color: '#3572A5' },
      { name: 'JavaScript', size: 19000, color: '#F1E05A' },
      { name: 'Kotlin', size: 13000, color: '#A97BFF' },
      { name: 'Rust', size: 9000, color: '#DEA584' },
    ],
    calendar: {
      totalContributions,
      weeks,
      streaks: {
        current: {
          length: 5,
          start: flat[currStartIdx].date,
          end: flat[totalDays - 1].date,
        },
        longest: {
          length: streakEndIdx - streakStartIdx + 1,
          start: flat[streakStartIdx].date,
          end: flat[streakEndIdx].date,
        },
      },
    },
  };
}

async function loadData(username) {
  try {
    const raw = await fs.readFile(DATA_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.stats && parsed.calendar?.weeks?.length) {
      return { ...parsed, sample: false };
    }
  } catch {
    // Missing or unreadable data file -> fall back to sample data with visible label
  }
  return sampleData(username);
}

function cardPalette(config, mode) {
  const t = config.theme[mode];
  return {
    mode,
    card: t.card,
    border: t.border,
    text: t.text,
    secondary: t.secondary,
    sq: t.squares, // 5 levels: 0 empty .. 4 peak
    portrait: t.portrait, // 7 levels: 0 empty .. 6 peak
    accent: t.squares[3],
    accentStrong: t.squares[4],
    accentSoft: t.squares[1],
    innerBg: t.innerBg ?? (mode === 'light' ? '#E6F0E8' : '#0F1A12'),
    badgeBg: t.badgeBg ?? (mode === 'light' ? '#E1ECE3' : '#142318'),
    sheen: t.sheen ?? (mode === 'light' ? '#9EF5B9' : '#D4FFE3'),
    ring: t.ring ?? t.text,
    langShades:
      t.langShades ??
      (mode === 'light'
        ? ['#095423', '#12913A', '#52C26F', '#2F7D4C', '#8AA895']
        : ['#6BF796', '#1CC452', '#167A37', '#90F0B0', '#4A6E56']),
  };
}

function sampleBadge(x, y, pal, fonts) {
  const label = 'Sample data';
  fonts.add(label, 700);
  const w = 96;
  const h = 22;
  return `<g transform="translate(${x} ${y})">
    <rect width="${w}" height="${h}" rx="6" fill="${pal.badgeBg}" stroke="${pal.border}" stroke-width="1"/>
    <rect x="8" y="8" width="6" height="6" rx="1.5" fill="${pal.accent}"/>
    <text x="19" y="14.5" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700" fill="${pal.secondary}">${esc(label)}</text>
  </g>`;
}

function cardFrame(w, h, pal) {
  return `<rect x="0.75" y="0.75" width="${w - 1.5}" height="${h - 1.5}" rx="18" fill="${pal.card}" stroke="${pal.border}" stroke-width="1.5"/>`;
}

function cornerSquares(w, h, pal) {
  // Subtle geometric micro-squares echoing the contribution-graph identity
  return `<g opacity="0.55">
    <rect x="${w - 30}" y="18" width="6" height="6" rx="1.5" fill="${pal.sq[1]}"/>
    <rect x="${w - 21}" y="18" width="6" height="6" rx="1.5" fill="${pal.sq[3]}"/>
    <rect x="${w - 21}" y="27" width="6" height="6" rx="1.5" fill="${pal.sq[2]}"/>
  </g>`;
}

async function wrapSvg({ width, height, alt, fonts, css, body }) {
  const fontCss = await fonts.toCss();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(alt)}">
  <title>${esc(alt)}</title>
  <style>
    ${fontCss}
    text { font-family: 'JetBrains Mono', monospace; }
    ${css}
  </style>
  ${body}
</svg>
`;
}

// ---------------------------------------------------------------------------
// 1. HEADER CARD (1280 x 420)
// ---------------------------------------------------------------------------
async function renderHeaderCard(config, mode, portraitMatrix) {
  const W = 1280;
  const H = 420;
  const pal = cardPalette(config, mode);
  const fonts = new FontTracker();
  const rng = seededRand(13379);

  // Full-width name-only hero layout when no portrait photo is configured
  if (!portraitMatrix) {
    const nameStr = (config.shortName || config.username).slice(0, 8).toUpperCase();
    const { grid, cols, rows } = textToPixelGrid(nameStr, { padX: 3, padY: 2, gap: 1 });
    const cell = 20.5;
    const sqSize = 17.2;
    const gridW = (cols - 1) * cell + sqSize;
    const gridH = (rows - 1) * cell + sqSize;
    const gStartX = (W - gridW) / 2;
    const gStartY = 54;

    const baseRects = [];
    const nameRects = [];
    const sheenRects = [];
    const litFill = pal.sq[4];
    const sheenFill = pal.sheen;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const px = (gStartX + c * cell).toFixed(1);
        const py = (gStartY + r * cell).toFixed(1);
        const isName = grid[r][c];
        const randLevel = rng() < 0.44 ? 0 : rng() < 0.74 ? 1 : rng() < 0.91 ? 2 : 3;
        const baseColor = isName ? pal.sq[Math.max(1, randLevel % 3)] : pal.sq[randLevel];
        const dimOp = isName ? 1 : 0.78;
        baseRects.push(
          `<rect x="${px}" y="${py}" width="${sqSize}" height="${sqSize}" rx="3.4" fill="${baseColor}" opacity="${dimOp}"/>`
        );
        if (isName) {
          const colBucket = Math.min(23, Math.floor((c / Math.max(1, cols - 1)) * 24));
          const sheenBucket = Math.min(23, Math.floor(((c + r * 0.65) / Math.max(1, cols + 6)) * 24));
          nameRects.push(
            `<rect class="nm nc${colBucket}" x="${px}" y="${py}" width="${sqSize}" height="${sqSize}" rx="3.4" fill="${litFill}"/>`
          );
          sheenRects.push(
            `<rect class="sh sc${sheenBucket}" x="${px}" y="${py}" width="${sqSize}" height="${sqSize}" rx="3.4" fill="${sheenFill}" opacity="0"/>`
          );
        }
      }
    }

    const userTag = `@${config.username}`;
    const fullNameText = config.fullName || '';
    const handleLine = fullNameText ? `${userTag}  ·  ${fullNameText}` : userTag;
    const roleFontSize = String(config.role ?? '').length > 80 ? 14.5 : 16;
    const roleLines = wrapText(config.role, roleFontSize < 16 ? 104 : 92).slice(0, 2);
    const locText = config.location;
    fonts.add(handleLine, 700);
    roleLines.forEach((line) => fonts.add(line, 400));
    fonts.add(locText, 400);

    const cx = W / 2;
    const metaY = 326;
    const pinY = roleLines.length === 2 ? 392 : 386;
    const locEstW = locText.length * 8.7;
    const pinTotalW = 14 + 8 + locEstW;
    const pinX = cx - pinTotalW / 2;

    const nameColRules = Array.from({ length: 24 }, (_, i) => {
      const off = (6 + i * 0.25).toFixed(2);
      const on = (13 + i * 0.65).toFixed(2);
      const peak = (15.5 + i * 0.65).toFixed(2);
      const done = (18.5 + i * 0.65).toFixed(2);
      return `
        @keyframes nc${i} {
          0%, 100% { opacity: 1; transform: scale(1); }
          ${off}%, ${on}% { opacity: 0; transform: scale(0.6); }
          ${peak}% { opacity: 1; transform: scale(1.1); }
          ${done}%, 95% { opacity: 1; transform: scale(1); }
        }
        .nc${i} { animation: nc${i} 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
      `;
    }).join('');

    const sheenColRules = Array.from({ length: 24 }, (_, i) => {
      const s = (33 + i * 0.55).toFixed(2);
      const m = (35.5 + i * 0.55).toFixed(2);
      const e = (39 + i * 0.55).toFixed(2);
      return `
        @keyframes sc${i} {
          0%, ${s}%, ${e}%, 100% { opacity: 0; }
          ${m}% { opacity: 0.72; }
        }
        .sc${i} { animation: sc${i} 12s ease-in-out infinite; }
      `;
    }).join('');

    const css = `
      .nm { transform-box: fill-box; transform-origin: center; }
      .fade-line { opacity: 1; }
      @media (prefers-reduced-motion: no-preference) {
        ${nameColRules}
        ${sheenColRules}
        @keyframes roleFade {
          0%, 100% { opacity: 1; transform: translateY(0); }
          4%, 22% { opacity: 0; transform: translateY(6px); }
          32%, 95% { opacity: 1; transform: translateY(0); }
        }
        .fade-line { animation: roleFade 12s ease infinite; }
      }
    `;

    const pinSvg = `<g transform="translate(${pinX.toFixed(1)} ${pinY - 12})">
      <rect x="2" y="0" width="9" height="9" rx="2" fill="${pal.accent}"/>
      <rect x="5" y="3" width="3" height="3" rx="0.6" fill="${pal.card}"/>
      <rect x="5" y="9" width="3" height="4" rx="0.8" fill="${pal.accent}"/>
    </g>`;

    const body = `
      ${cardFrame(W, H, pal)}
      <rect x="${(gStartX - 18).toFixed(1)}" y="${(gStartY - 18).toFixed(1)}" width="${(gridW + 36).toFixed(1)}" height="${(gridH + 36).toFixed(1)}" rx="14" fill="${pal.innerBg}" stroke="${pal.border}" stroke-width="1"/>
      <g>${baseRects.join('')}</g>
      <g>${nameRects.join('')}</g>
      <g>${sheenRects.join('')}</g>
      <g class="fade-line">
        <text x="${cx}" y="${metaY}" font-size="15" font-weight="700" fill="${pal.accent}" text-anchor="middle">${esc(handleLine)}</text>
        ${roleLines
          .map(
            (line, idx) =>
              `<text x="${cx}" y="${metaY + 28 + idx * 22}" font-size="${roleFontSize}" font-weight="400" fill="${pal.text}" text-anchor="middle">${esc(line)}</text>`
          )
          .join('')}
        ${pinSvg}
        <text x="${(pinX + 20).toFixed(1)}" y="${pinY}" font-size="14" font-weight="400" fill="${pal.secondary}">${esc(locText)}</text>
      </g>
      ${cornerSquares(W, H, pal)}
    `;

    return wrapSvg({
      width: W,
      height: H,
      alt: `${config.fullName || config.username} (@${config.username}) — ${config.role}, ${config.location}`,
      fonts,
      css,
      body,
    });
  }

  // Left: 40x40 portrait of rounded squares, exactly centered in 360x360 (1:1) frame
  const pBoxX = 26;
  const pBoxY = 30;
  const pBoxSize = 360;
  const pSize = 40;
  const pCell = 8.6;
  const pRect = 7.2;
  const pGridSpan = (pSize - 1) * pCell + pRect;
  const pPadX = pBoxX + (pBoxSize - pGridSpan) / 2;
  const pPadY = pBoxY + (pBoxSize - pGridSpan) / 2;
  const portraitRects = [];

  for (let y = 0; y < pSize; y += 1) {
    for (let x = 0; x < pSize; x += 1) {
      const shadeIdx = portraitCellShade(portraitMatrix[y][x], mode);
      const fill = pal.portrait[shadeIdx];
      const rx = (pPadX + x * pCell).toFixed(1);
      const ry = (pPadY + y * pCell).toFixed(1);
      const wave = Math.min(15, Math.floor(((x + y) / (pSize * 2 - 2)) * 16));
      const cls = shadeIdx === 0 ? 'p-bg' : `p-fg pw${wave}`;
      portraitRects.push(`<rect class="${cls}" x="${rx}" y="${ry}" width="${pRect}" height="${pRect}" rx="1.8" fill="${fill}"/>`);
    }
  }

  // Right: 5x7 pixel name on contribution-graph grid
  const nameStr = (config.shortName || config.username).slice(0, 8).toUpperCase();
  const { grid, cols, rows } = textToPixelGrid(nameStr, { padX: 2, padY: 2, gap: 1 });
  const cell = 15.2;
  const sqSize = 12.6;
  const gridW = cols * cell;
  const gStartX = 434 + Math.max(0, (804 - gridW) / 2);
  const gStartY = 66;

  const baseRects = [];
  const nameRects = [];
  const sheenRects = [];
  const litFill = pal.sq[4];
  const sheenFill = pal.sheen;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const px = (gStartX + c * cell).toFixed(1);
      const py = (gStartY + r * cell).toFixed(1);
      const isName = grid[r][c];
      const randLevel = rng() < 0.42 ? 0 : rng() < 0.72 ? 1 : rng() < 0.9 ? 2 : 3;
      const baseColor = isName ? pal.sq[Math.max(1, randLevel % 3)] : pal.sq[randLevel];
      const dimOp = isName ? 1 : 0.78;
      baseRects.push(
        `<rect x="${px}" y="${py}" width="${sqSize}" height="${sqSize}" rx="2.6" fill="${baseColor}" opacity="${dimOp}"/>`
      );
      if (isName) {
        const colBucket = Math.min(23, Math.floor((c / Math.max(1, cols - 1)) * 24));
        const sheenBucket = Math.min(23, Math.floor(((c + r * 0.65) / Math.max(1, cols + 6)) * 24));
        nameRects.push(
          `<rect class="nm nc${colBucket}" x="${px}" y="${py}" width="${sqSize}" height="${sqSize}" rx="2.6" fill="${litFill}"/>`
        );
        sheenRects.push(
          `<rect class="sh sc${sheenBucket}" x="${px}" y="${py}" width="${sqSize}" height="${sqSize}" rx="2.6" fill="${sheenFill}" opacity="0"/>`
        );
      }
    }
  }

  // Build text underneath grid
  const roleFontSize = String(config.role ?? '').length > 62 ? 14.5 : 16;
  const roleWrapChars = roleFontSize < 16 ? 86 : 72;
  const roleLines = wrapText(config.role, roleWrapChars).slice(0, 2);
  roleLines.forEach((line) => fonts.add(line, 400));
  const locText = config.location;
  const userTag = `@${config.username}`;
  const fullNameText = config.fullName || '';
  fonts.add(locText, 400);
  fonts.add(userTag, 700);
  fonts.add(fullNameText, 700);

  const textX = gStartX;
  const metaY = gStartY + rows * cell + 38;

  // CSS keyframes for header (12s loop; finished at resting state & prefers-reduced-motion)
  const waveRules = Array.from({ length: 16 }, (_, i) => {
    const start = (3 + i * 0.7).toFixed(2);
    const pop = (start * 1 + 4.5).toFixed(2);
    const settle = (start * 1 + 7.5).toFixed(2);
    return `
      @keyframes pw${i} {
        0%, 100% { opacity: 1; transform: scale(1); }
        ${start}% { opacity: 0.14; transform: scale(0.45); }
        ${pop}% { opacity: 1; transform: scale(1.08); }
        ${settle}%, 96% { opacity: 1; transform: scale(1); }
      }
      .pw${i} { animation: pw${i} 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    `;
  }).join('');

  const nameColRules = Array.from({ length: 24 }, (_, i) => {
    const off = (6 + i * 0.25).toFixed(2);
    const on = (13 + i * 0.65).toFixed(2);
    const peak = (15.5 + i * 0.65).toFixed(2);
    const done = (18.5 + i * 0.65).toFixed(2);
    return `
      @keyframes nc${i} {
        0%, 100% { opacity: 1; transform: scale(1); }
        ${off}%, ${on}% { opacity: 0; transform: scale(0.6); }
        ${peak}% { opacity: 1; transform: scale(1.1); }
        ${done}%, 95% { opacity: 1; transform: scale(1); }
      }
      .nc${i} { animation: nc${i} 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    `;
  }).join('');

  const sheenColRules = Array.from({ length: 24 }, (_, i) => {
    const s = (33 + i * 0.55).toFixed(2);
    const m = (35.5 + i * 0.55).toFixed(2);
    const e = (39 + i * 0.55).toFixed(2);
    return `
      @keyframes sc${i} {
        0%, ${s}%, ${e}%, 100% { opacity: 0; }
        ${m}% { opacity: 0.72; }
      }
      .sc${i} { animation: sc${i} 12s ease-in-out infinite; }
    `;
  }).join('');

  const css = `
    .p-fg, .nm { transform-box: fill-box; transform-origin: center; }
    .fade-line { opacity: 1; }
    @media (prefers-reduced-motion: no-preference) {
      ${waveRules}
      ${nameColRules}
      ${sheenColRules}
      @keyframes roleFade {
        0%, 100% { opacity: 1; transform: translateY(0); }
        4%, 22% { opacity: 0; transform: translateY(6px); }
        32%, 95% { opacity: 1; transform: translateY(0); }
      }
      .fade-line { animation: roleFade 12s ease infinite; }
    }
  `;

  // Tiny square pixel pin icon for location
  const pinY = metaY + (roleLines.length === 2 ? 78 : 56);
  const pinSvg = `<g transform="translate(${textX} ${pinY - 12})">
    <rect x="2" y="0" width="9" height="9" rx="2" fill="${pal.accent}"/>
    <rect x="5" y="3" width="3" height="3" rx="0.6" fill="${pal.card}"/>
    <rect x="5" y="9" width="3" height="4" rx="0.8" fill="${pal.accent}"/>
  </g>`;

  const dividerX = 406;
  const body = `
    ${cardFrame(W, H, pal)}
    <rect x="26" y="30" width="360" height="360" rx="14" fill="${pal.innerBg}" stroke="${pal.border}" stroke-width="1"/>
    <g>${portraitRects.join('')}</g>
    <line x1="${dividerX}" y1="36" x2="${dividerX}" y2="${H - 36}" stroke="${pal.border}" stroke-width="1" stroke-dasharray="4 5"/>
    <rect x="${gStartX - 10}" y="${gStartY - 10}" width="${gridW + 20}" height="${rows * cell + 18}" rx="12" fill="${pal.innerBg}" stroke="${pal.border}" stroke-width="1"/>
    <g>${baseRects.join('')}</g>
    <g>${nameRects.join('')}</g>
    <g>${sheenRects.join('')}</g>
    <g class="fade-line">
      <text x="${textX}" y="${metaY}" font-size="14" font-weight="700" fill="${pal.accent}">${esc(userTag)}${fullNameText ? `  ·  ${esc(fullNameText)}` : ''}</text>
      ${roleLines
        .map(
          (line, idx) =>
            `<text x="${textX}" y="${metaY + 26 + idx * 23}" font-size="${roleFontSize}" font-weight="400" fill="${pal.text}">${esc(line)}</text>`
        )
        .join('')}
      ${pinSvg}
      <text x="${textX + 20}" y="${pinY}" font-size="14" font-weight="400" fill="${pal.secondary}">${esc(locText)}</text>
    </g>
    ${cornerSquares(W, H, pal)}
  `;

  return wrapSvg({
    width: W,
    height: H,
    alt: `${config.fullName || config.username} (@${config.username}) — ${config.role}, ${config.location}`,
    fonts,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// 2. ABOUT CARD (1280 x 268) — git log --graph
// ---------------------------------------------------------------------------
async function renderAboutCard(config, mode) {
  const W = 1280;
  const entries = config.about ?? [];
  const rowH = 44;
  const topY = 74;
  const H = Math.max(220, topY + entries.length * rowH + 28);
  const pal = cardPalette(config, mode);
  const fonts = new FontTracker();

  const headerCmd = `$ git log --graph --oneline --decorate -n ${entries.length}`;
  const branchName = 'main';
  fonts.add(headerCmd, 700);
  fonts.add(branchName, 700);

  const gx = 54;
  const firstCy = topY + 14;
  const lastCy = topY + (entries.length - 1) * rowH + 14;
  const lineLen = Math.max(10, lastCy - firstCy);

  const rowsMarkup = entries
    .map((item, i) => {
      const cy = topY + i * rowH + 14;
      const hash = shortHash(`${item.message}|${item.date}`);
      const isHead = i === 0;
      const headLabel = isHead ? '(HEAD -> main)' : '';
      fonts.add(hash, 700);
      fonts.add(item.message, 400);
      fonts.add(headLabel, 700);
      fonts.add(item.date, 400);

      const nodeColor = isHead ? pal.sq[4] : pal.sq[Math.max(1, 3 - i)];
      return `<g class="gl gl${i}">
        <rect x="${gx - 6}" y="${cy - 6}" width="12" height="12" rx="3" fill="${nodeColor}" stroke="${pal.card}" stroke-width="2"/>
        <text x="86" y="${cy + 5}" font-size="14.5" font-weight="700" fill="${pal.accent}">${esc(hash)}</text>
        <text x="166" y="${cy + 5}" font-size="14.5" font-weight="400" fill="${pal.text}">${esc(item.message)}${
          isHead ? `<tspan dx="12" font-weight="700" fill="${pal.accentStrong}">${esc(headLabel)}</tspan>` : ''
        }</text>
        <text x="${W - 40}" y="${cy + 5}" font-size="13.5" font-weight="400" fill="${pal.secondary}" text-anchor="end">${esc(item.date)}</text>
      </g>`;
    })
    .join('');

  const rowCss = entries
    .map((_, i) => {
      const s = (5 + i * 5.2).toFixed(1);
      const e = (11 + i * 5.2).toFixed(1);
      return `
        @keyframes gl${i} {
          0%, 100% { opacity: 1; transform: translateX(0); }
          3%, ${s}% { opacity: 0; transform: translateX(-10px); }
          ${e}%, 94% { opacity: 1; transform: translateX(0); }
        }
        .gl${i} { animation: gl${i} 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
      `;
    })
    .join('');

  const css = `
    .branch-line { stroke-dasharray: ${lineLen}; stroke-dashoffset: 0; }
    .gl { opacity: 1; transform: translateX(0); }
    @media (prefers-reduced-motion: no-preference) {
      @keyframes drawBranch {
        0%, 100% { stroke-dashoffset: 0; }
        3%, 6% { stroke-dashoffset: ${lineLen}; }
        27%, 94% { stroke-dashoffset: 0; }
      }
      .branch-line { animation: drawBranch 12s ease-in-out infinite; }
      ${rowCss}
    }
  `;

  const body = `
    ${cardFrame(W, H, pal)}
    <rect x="34" y="23" width="10" height="10" rx="2.5" fill="${pal.accent}"/>
    <text x="54" y="33" font-size="14" font-weight="700" fill="${pal.secondary}">${esc(headerCmd)}</text>
    <rect x="${W - 104}" y="18" width="66" height="22" rx="6" fill="${pal.badgeBg}" stroke="${pal.border}" stroke-width="1"/>
    <text x="${W - 71}" y="33" font-size="11.5" font-weight="700" fill="${pal.accent}" text-anchor="middle">${esc(branchName)}</text>
    <line x1="34" y1="52" x2="${W - 34}" y2="52" stroke="${pal.border}" stroke-width="1"/>
    <line class="branch-line" x1="${gx}" y1="${firstCy}" x2="${gx}" y2="${lastCy}" stroke="${pal.sq[2]}" stroke-width="3" stroke-linecap="round"/>
    ${rowsMarkup}
  `;

  return wrapSvg({
    width: W,
    height: H,
    alt: `About ${config.username} as a git log graph: ${entries.map((e) => `${e.message} (${e.date})`).join('; ')}`,
    fonts,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// 3. STACK CARD (1280 x 356) — 8 square tiles per row
// ---------------------------------------------------------------------------
async function renderStackCard(config, mode) {
  const W = 1280;
  const items = (config.stack ?? []).slice(0, 16);
  const cols = 8;
  const rows = Math.max(1, Math.ceil(items.length / cols));
  const tileW = 136;
  const tileH = 124;
  const gap = 16;
  const gridW = cols * tileW + (cols - 1) * gap;
  const startX = (W - gridW) / 2;
  const startY = 74;
  const H = startY + rows * tileH + (rows - 1) * gap + 34;
  const pal = cardPalette(config, mode);
  const fonts = new FontTracker();

  const heading = 'Tech Stack';
  const countText = `${items.length} tools`;
  fonts.add(heading, 700);
  fonts.add(countText, 400);

  const tilesMarkup = items
    .map((tool, i) => {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const x = startX + c * (tileW + gap);
      const y = startY + r * (tileH + gap);
      fonts.add(tool.name, 700);
      const iconColor = i % 2 === 0 ? pal.accent : pal.text;
      const pipColor = pal.sq[1 + (i % 4)];

      return `<g class="tile t${i}">
        <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="14" fill="${pal.innerBg}" stroke="${pal.border}" stroke-width="1.2"/>
        <rect x="${x + tileW - 18}" y="${y + 12}" width="6" height="6" rx="1.5" fill="${pipColor}"/>
        ${renderIcon(tool.icon || tool.name, { x: x + (tileW - 42) / 2, y: y + 26, size: 42, color: iconColor })}
        <text x="${x + tileW / 2}" y="${y + 98}" font-size="13" font-weight="700" fill="${pal.text}" text-anchor="middle">${esc(tool.name)}</text>
      </g>`;
    })
    .join('');

  const tileCss = items
    .map((_, i) => {
      const s = (4 + i * 1.45).toFixed(2);
      const m = (7.2 + i * 1.45).toFixed(2);
      const e = (10.2 + i * 1.45).toFixed(2);
      return `
        @keyframes t${i} {
          0%, 100% { opacity: 1; transform: scaleX(1); }
          2%, ${s}% { opacity: 0; transform: scaleX(0.08); }
          ${m}% { opacity: 1; transform: scaleX(1.06); }
          ${e}%, 95% { opacity: 1; transform: scaleX(1); }
        }
        .t${i} { animation: t${i} 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
      `;
    })
    .join('');

  const css = `
    .tile { transform-box: fill-box; transform-origin: center; }
    @media (prefers-reduced-motion: no-preference) {
      ${tileCss}
    }
  `;

  const body = `
    ${cardFrame(W, H, pal)}
    <rect x="40" y="25" width="10" height="10" rx="2.5" fill="${pal.accent}"/>
    <text x="60" y="35" font-size="16" font-weight="700" fill="${pal.text}">${esc(heading)}</text>
    <text x="${W - 40}" y="35" font-size="13" font-weight="400" fill="${pal.secondary}" text-anchor="end">${esc(countText)}</text>
    <line x1="40" y1="52" x2="${W - 40}" y2="52" stroke="${pal.border}" stroke-width="1"/>
    ${tilesMarkup}
  `;

  return wrapSvg({
    width: W,
    height: H,
    alt: `Tech Stack: ${items.map((t) => t.name).join(', ')}`,
    fonts,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// 4. STATS CARD (630 x 352, half width) — stacked block towers (log scale)
// ---------------------------------------------------------------------------
async function renderStatsCard(config, mode, data) {
  const W = 630;
  const H = 352;
  const pal = cardPalette(config, mode);
  const fonts = new FontTracker();

  const heading = 'Stats';
  const subtitle = 'log scale';
  fonts.add(heading, 700);
  fonts.add(subtitle, 400);

  const metrics = [
    { label: 'Commits', value: data.stats.commits },
    { label: 'PRs', value: data.stats.pullRequests },
    { label: 'Issues', value: data.stats.issues },
    { label: 'Stars', value: data.stats.stars },
    { label: 'Repos', value: data.stats.repos },
  ];

  const maxVal = Math.max(10, ...metrics.map((m) => m.value));
  const maxLog = Math.log10(maxVal + 1);
  const maxBlocks = 10;

  const colW = 106;
  const gap = 10;
  const totalW = metrics.length * colW + (metrics.length - 1) * gap;
  const startX = (W - totalW) / 2;
  const baseLineY = 292;
  const blockW = 54;
  const blockH = 16;
  const blockGap = 4;

  const towerMarkup = [];
  const blockRules = [];
  const valRules = [];

  metrics.forEach((m, mi) => {
    const cx = startX + mi * (colW + gap) + colW / 2;
    const bx = cx - blockW / 2;
    const blocks = m.value <= 0 ? 0 : Math.max(1, Math.min(maxBlocks, Math.round((Math.log10(m.value + 1) / maxLog) * maxBlocks)));
    const valStr = formatNumber(m.value);
    fonts.add(valStr, 700);
    fonts.add(m.label, 400);

    // Subtle empty column guide squares (leave room right under the number label so text stays razor-sharp)
    for (let b = 0; b < maxBlocks; b += 1) {
      if (b === blocks) continue;
      const by = baseLineY - (b + 1) * (blockH + blockGap);
      towerMarkup.push(`<rect x="${bx}" y="${by}" width="${blockW}" height="${blockH}" rx="4" fill="${pal.sq[0]}" opacity="0.32"/>`);
    }

    // Active stacked blocks (drop in from above bottom-to-top)
    for (let b = 0; b < blocks; b += 1) {
      const by = baseLineY - (b + 1) * (blockH + blockGap);
      const levelIdx = Math.min(4, 1 + Math.floor((b / Math.max(1, maxBlocks - 1)) * 3.8));
      const cls = `blk b_${mi}_${b}`;
      const startPct = (4 + mi * 3 + b * 1.4).toFixed(2);
      const endPct = (9.5 + mi * 3 + b * 1.4).toFixed(2);

      towerMarkup.push(`<rect class="${cls}" x="${bx}" y="${by}" width="${blockW}" height="${blockH}" rx="4" fill="${pal.sq[levelIdx]}"/>`);
      blockRules.push(`
        @keyframes b_${mi}_${b} {
          0%, 100% { opacity: 1; transform: translateY(0); }
          2%, ${startPct}% { opacity: 0; transform: translateY(-28px); }
          ${endPct}%, 94% { opacity: 1; transform: translateY(0); }
        }
        .b_${mi}_${b} { animation: b_${mi}_${b} 11s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
      `);
    }

    const valY = baseLineY - blocks * (blockH + blockGap) - 10;
    const vStart = (10 + mi * 3 + blocks * 1.4).toFixed(2);
    const vEnd = (14 + mi * 3 + blocks * 1.4).toFixed(2);
    towerMarkup.push(`<text class="val v_${mi}" x="${cx}" y="${valY}" font-size="16" font-weight="700" fill="${pal.text}" text-anchor="middle">${esc(valStr)}</text>`);
    towerMarkup.push(`<text x="${cx}" y="${baseLineY + 24}" font-size="12.5" font-weight="400" fill="${pal.secondary}" text-anchor="middle">${esc(m.label)}</text>`);

    valRules.push(`
      @keyframes v_${mi} {
        0%, 100% { opacity: 1; transform: translateY(0); }
        2%, ${vStart}% { opacity: 0; transform: translateY(-6px); }
        ${vEnd}%, 94% { opacity: 1; transform: translateY(0); }
      }
      .v_${mi} { animation: v_${mi} 11s ease infinite; }
    `);
  });

  const css = `
    .blk, .val { transform-box: fill-box; transform-origin: center; }
    @media (prefers-reduced-motion: no-preference) {
      ${blockRules.join('')}
      ${valRules.join('')}
    }
  `;

  const body = `
    ${cardFrame(W, H, pal)}
    <rect x="28" y="24" width="10" height="10" rx="2.5" fill="${pal.accent}"/>
    <text x="46" y="34" font-size="16" font-weight="700" fill="${pal.text}">${esc(heading)}</text>
    ${
      data.sample
        ? sampleBadge(W - 122, 18, pal, fonts)
        : `<text x="${W - 28}" y="33" font-size="12" font-weight="400" fill="${pal.secondary}" text-anchor="end">${esc(subtitle)}</text>`
    }
    <line x1="28" y1="50" x2="${W - 28}" y2="50" stroke="${pal.border}" stroke-width="1"/>
    <line x1="30" y1="${baseLineY + 2}" x2="${W - 30}" y2="${baseLineY + 2}" stroke="${pal.border}" stroke-width="1.5"/>
    ${towerMarkup.join('')}
  `;

  return wrapSvg({
    width: W,
    height: H,
    alt: `GitHub Stats${data.sample ? ' (Sample data)' : ''}: ${metrics.map((m) => `${m.label} ${formatNumber(m.value)}`).join(', ')}`,
    fonts,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// 5. LANGUAGES CARD (630 x 352, half width) — 10x10 square waffle grid (1% each)
// ---------------------------------------------------------------------------
function allocateHundred(langs) {
  const top = langs.slice(0, 4);
  const restSize = langs.slice(4).reduce((s, l) => s + l.size, 0);
  const items = restSize > 0 ? [...top, { name: 'Other', size: restSize }] : top;
  const total = items.reduce((s, l) => s + l.size, 0) || 1;

  const exact = items.map((l) => (l.size / total) * 100);
  const floors = exact.map((v) => Math.floor(v));
  let remain = 100 - floors.reduce((s, v) => s + v, 0);
  const order = exact
    .map((v, i) => ({ i, frac: v - floors[i] }))
    .sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < remain; k += 1) {
    floors[order[k % order.length].i] += 1;
  }
  return items.map((l, i) => ({ name: l.name, pct: floors[i] })).filter((l) => l.pct > 0);
}

async function renderLanguagesCard(config, mode, data) {
  const W = 630;
  const H = 352;
  const pal = cardPalette(config, mode);
  const fonts = new FontTracker();

  const heading = 'Languages';
  fonts.add(heading, 700);

  const slices = allocateHundred(data.languages ?? []);
  const colorMap = slices.map((s, i) => ({
    ...s,
    color: pal.langShades[i % pal.langShades.length],
  }));

  // Expand slices to 100 grid cells
  const cellColors = [];
  for (const s of colorMap) {
    for (let k = 0; k < s.pct; k += 1) cellColors.push(s.color);
  }
  while (cellColors.length < 100) cellColors.push(pal.sq[0]);

  const cell = 24;
  const rect = 20.5;
  const gx = 32;
  const gy = 76;
  const squares = [];
  const sqRules = [];

  for (let idx = 0; idx < 100; idx += 1) {
    const row = Math.floor(idx / 10);
    const col = idx % 10;
    const x = (gx + col * cell).toFixed(1);
    const y = (gy + row * cell).toFixed(1);
    const wave = Math.floor(idx / 2); // 50 crisp buckets
    squares.push(`<rect class="ls l${wave}" x="${x}" y="${y}" width="${rect}" height="${rect}" rx="4" fill="${cellColors[idx]}"/>`);
  }

  for (let w = 0; w < 50; w += 1) {
    const s = (4 + w * 0.42).toFixed(2);
    const e = (8.2 + w * 0.42).toFixed(2);
    sqRules.push(`
      @keyframes l${w} {
        0%, 100% { opacity: 1; transform: scale(1); }
        2%, ${s}% { opacity: 0.1; transform: scale(0.35); }
        ${e}%, 95% { opacity: 1; transform: scale(1); }
      }
      .l${w} { animation: l${w} 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    `);
  }

  const lx = 310;
  const ly = 96;
  const legendMarkup = colorMap
    .map((s, i) => {
      const y = ly + i * 44;
      const pctText = `${s.pct}%`;
      fonts.add(s.name, 700);
      fonts.add(pctText, 400);
      return `<g class="lg lg${i}">
        <rect x="${lx}" y="${y}" width="16" height="16" rx="4" fill="${s.color}"/>
        <text x="${lx + 26}" y="${y + 13}" font-size="14.5" font-weight="700" fill="${pal.text}">${esc(s.name)}</text>
        <text x="${W - 34}" y="${y + 13}" font-size="14.5" font-weight="400" fill="${pal.secondary}" text-anchor="end">${esc(pctText)}</text>
        <line x1="${lx}" y1="${y + 27}" x2="${W - 34}" y2="${y + 27}" stroke="${pal.border}" stroke-width="1" opacity="0.6"/>
      </g>`;
    })
    .join('');

  const legendRules = colorMap
    .map((_, i) => {
      const s = (8 + i * 3.5).toFixed(2);
      const e = (14 + i * 3.5).toFixed(2);
      return `
        @keyframes lg${i} {
          0%, 100% { opacity: 1; transform: translateX(0); }
          2%, ${s}% { opacity: 0; transform: translateX(8px); }
          ${e}%, 95% { opacity: 1; transform: translateX(0); }
        }
        .lg${i} { animation: lg${i} 12s ease infinite; }
      `;
    })
    .join('');

  const subNote = '1 square = 1%';
  fonts.add(subNote, 400);

  const css = `
    .ls { transform-box: fill-box; transform-origin: center; }
    @media (prefers-reduced-motion: no-preference) {
      ${sqRules.join('')}
      ${legendRules}
    }
  `;

  const body = `
    ${cardFrame(W, H, pal)}
    <rect x="28" y="24" width="10" height="10" rx="2.5" fill="${pal.accent}"/>
    <text x="46" y="34" font-size="16" font-weight="700" fill="${pal.text}">${esc(heading)}</text>
    ${
      data.sample
        ? sampleBadge(W - 122, 18, pal, fonts)
        : `<text x="${W - 28}" y="33" font-size="12" font-weight="400" fill="${pal.secondary}" text-anchor="end">${esc(subNote)}</text>`
    }
    <line x1="28" y1="50" x2="${W - 28}" y2="50" stroke="${pal.border}" stroke-width="1"/>
    <rect x="${gx - 10}" y="${gy - 10}" width="${cell * 10 + 16.5}" height="${cell * 10 + 16.5}" rx="12" fill="${pal.innerBg}" stroke="${pal.border}" stroke-width="1"/>
    <g>${squares.join('')}</g>
    ${legendMarkup}
    <text x="${lx}" y="${H - 34}" font-size="11.5" font-weight="400" fill="${pal.secondary}">${esc(subNote)}</text>
  `;

  return wrapSvg({
    width: W,
    height: H,
    alt: `Top Languages${data.sample ? ' (Sample data)' : ''}: ${colorMap.map((s) => `${s.name} ${s.pct}%`).join(', ')}`,
    fonts,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// 6. STREAK CARD (1280 x 332) — full year graph + longest streak animation
// ---------------------------------------------------------------------------
async function renderStreakCard(config, mode, data) {
  const W = 1280;
  const H = 332;
  const pal = cardPalette(config, mode);
  const fonts = new FontTracker();

  const heading = 'Contributions & Streak';
  fonts.add(heading, 700);

  const cal = data.calendar;
  const weeks = cal.weeks.slice(-53);
  const numWeeks = weeks.length;
  const cell = 15.8;
  const sq = 12.6;
  const gx = 42;
  const gy = 104;

  const longest = cal.streaks.longest;
  const current = cal.streaks.current;
  const isInLongest = (date) => longest.start && longest.end && date >= longest.start && date <= longest.end;

  // Compute month labels for the top axis
  const monthLabels = [];
  let lastMonth = '';
  weeks.forEach((week, wi) => {
    const firstDay = week[0];
    if (!firstDay) return;
    const mName = new Date(`${firstDay.date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    if (mName !== lastMonth && wi < numWeeks - 1) {
      lastMonth = mName;
      fonts.add(mName, 400);
      monthLabels.push(`<text x="${(gx + wi * cell).toFixed(1)}" y="${gy - 12}" font-size="11.5" font-weight="400" fill="${pal.secondary}">${esc(mName)}</text>`);
    }
  });

  // Render contribution squares & collect longest-streak overlay squares
  const baseSquares = [];
  const streakSquares = [];
  const streakDates = [];

  weeks.forEach((week, wi) => {
    week.forEach((day, di) => {
      const x = (gx + wi * cell).toFixed(1);
      const y = (gy + di * cell).toFixed(1);
      const colBucket = Math.min(26, Math.floor((wi / Math.max(1, numWeeks - 1)) * 27));
      baseSquares.push(
        `<rect class="cg c${colBucket}" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.8" fill="${pal.sq[day.level]}"/>`
      );
      if (isInLongest(day.date)) {
        streakDates.push({ x, y, date: day.date });
      }
    });
  });

  streakDates.sort((a, b) => a.date.localeCompare(b.date));
  const ringStroke = pal.ring;
  const streakFill = pal.sq[4];

  const streakRules = [];
  streakDates.forEach((item, idx) => {
    const frac = streakDates.length > 1 ? idx / (streakDates.length - 1) : 0;
    const s = (21 + frac * 17).toFixed(2);
    const p = (23 + frac * 17).toFixed(2);
    const e = (25.5 + frac * 17).toFixed(2);
    streakSquares.push(
      `<rect class="st s${idx}" x="${item.x}" y="${item.y}" width="${sq}" height="${sq}" rx="2.8" fill="${streakFill}" stroke="${ringStroke}" stroke-width="1.6"/>`
    );
    streakRules.push(`
      @keyframes s${idx} {
        0%, 100% { opacity: 1; transform: scale(1); }
        2%, ${s}% { opacity: 0; transform: scale(0.5); }
        ${p}% { opacity: 1; transform: scale(1.22); }
        ${e}%, 93% { opacity: 1; transform: scale(1); }
      }
      .s${idx} { animation: s${idx} 14s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    `);
  });

  const colRules = Array.from({ length: 27 }, (_, i) => {
    const s = (3.5 + i * 0.48).toFixed(2);
    const e = (7 + i * 0.48).toFixed(2);
    return `
      @keyframes c${i} {
        0%, 100% { opacity: 1; transform: scale(1); }
        2%, ${s}% { opacity: 0.1; transform: scale(0.45); }
        ${e}%, 94% { opacity: 1; transform: scale(1); }
      }
      .c${i} { animation: c${i} 14s ease infinite; }
    `;
  }).join('');

  // Legend underneath graph
  const lessTxt = 'Less';
  const moreTxt = 'More';
  const legendTxt = 'Highlighted = longest streak';
  fonts.add(lessTxt, 400);
  fonts.add(moreTxt, 400);
  fonts.add(legendTxt, 400);
  const legY = gy + 7 * cell + 34;

  const legend = `
    <rect x="${gx}" y="${legY - 10}" width="11" height="11" rx="2.4" fill="${streakFill}" stroke="${ringStroke}" stroke-width="1.4"/>
    <text x="${gx + 18}" y="${legY}" font-size="11.5" fill="${pal.secondary}">${esc(legendTxt)}</text>
    <text x="${gx + 706}" y="${legY}" font-size="11.5" fill="${pal.secondary}" text-anchor="end">${esc(lessTxt)}</text>
    ${pal.sq
      .map(
        (c, i) => `<rect x="${gx + 716 + i * 16}" y="${legY - 10}" width="12" height="12" rx="2.6" fill="${c}"/>`
      )
      .join('')}
    <text x="${gx + 802}" y="${legY}" font-size="11.5" fill="${pal.secondary}">${esc(moreTxt)}</text>
  `;

  // Right metrics column
  const firstDate = weeks[0]?.[0]?.date;
  const lastDate = weeks[numWeeks - 1]?.[weeks[numWeeks - 1].length - 1]?.date;
  const statsCols = [
    {
      title: 'Total Contributions',
      value: formatNumber(cal.totalContributions),
      range: formatRange(firstDate, lastDate),
    },
    {
      title: 'Current Streak',
      value: `${current.length} ${current.length === 1 ? 'day' : 'days'}`,
      range: formatRange(current.start, current.end),
    },
    {
      title: 'Longest Streak',
      value: `${longest.length} ${longest.length === 1 ? 'day' : 'days'}`,
      range: formatRange(longest.start, longest.end),
    },
  ];

  const mx = 924;
  const metricMarkup = statsCols
    .map((m, i) => {
      const y = 92 + i * 76;
      fonts.add(m.title, 700);
      fonts.add(m.value, 700);
      fonts.add(m.range, 400);
      const isLongest = i === 2;
      return `<g>
        <text x="${mx}" y="${y}" font-size="11.5" font-weight="700" fill="${isLongest ? pal.accent : pal.secondary}">${esc(m.title)}</text>
        <text x="${mx}" y="${y + 28}" font-size="25" font-weight="700" fill="${isLongest ? pal.accentStrong : pal.text}">${esc(m.value)}</text>
        <text x="${mx}" y="${y + 46}" font-size="11.5" font-weight="400" fill="${pal.secondary}">${esc(m.range)}</text>
        ${i < 2 ? `<line x1="${mx}" y1="${y + 59}" x2="${W - 36}" y2="${y + 59}" stroke="${pal.border}" stroke-width="1"/>` : ''}
      </g>`;
    })
    .join('');

  const css = `
    .cg, .st { transform-box: fill-box; transform-origin: center; }
    @media (prefers-reduced-motion: no-preference) {
      ${colRules}
      ${streakRules.join('')}
    }
  `;

  const body = `
    ${cardFrame(W, H, pal)}
    <rect x="36" y="24" width="10" height="10" rx="2.5" fill="${pal.accent}"/>
    <text x="54" y="34" font-size="16" font-weight="700" fill="${pal.text}">${esc(heading)}</text>
    ${data.sample ? sampleBadge(W - 130, 18, pal, fonts) : ''}
    <line x1="36" y1="50" x2="${W - 36}" y2="50" stroke="${pal.border}" stroke-width="1"/>
    <rect x="28" y="68" width="866" height="214" rx="12" fill="${pal.innerBg}" stroke="${pal.border}" stroke-width="1"/>
    ${monthLabels.join('')}
    <g>${baseSquares.join('')}</g>
    <g>${streakSquares.join('')}</g>
    ${legend}
    <line x1="908" y1="68" x2="908" y2="${H - 32}" stroke="${pal.border}" stroke-width="1" stroke-dasharray="4 5"/>
    ${metricMarkup}
  `;

  return wrapSvg({
    width: W,
    height: H,
    alt: `Contribution calendar and streak${data.sample ? ' (Sample data)' : ''}: ${formatNumber(cal.totalContributions)} total, current streak ${current.length} days, longest streak ${longest.length} days (${formatRange(longest.start, longest.end)})`,
    fonts,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// 7. PROJECTS — small heading card + 4 half-width cards
// ---------------------------------------------------------------------------
async function renderProjectsHeadingCard(config, mode) {
  const W = 1280;
  const H = 84;
  const pal = cardPalette(config, mode);
  const fonts = new FontTracker();

  const heading = 'Projects';
  const count = `${(config.projects ?? []).length} featured repositories`;
  fonts.add(heading, 700);
  fonts.add(count, 400);

  const squares = Array.from({ length: 8 }, (_, i) => {
    const shade = pal.sq[Math.min(4, 1 + (i % 4))];
    return `<rect class="ph p${i}" x="${W - 40 - (8 - i) * 18}" y="34" width="12" height="12" rx="3" fill="${shade}"/>`;
  }).join('');

  const pRules = Array.from({ length: 8 }, (_, i) => {
    const s = (4 + i * 2.2).toFixed(1);
    const e = (10 + i * 2.2).toFixed(1);
    return `
      @keyframes p${i} {
        0%, 100% { opacity: 1; transform: scale(1); }
        2%, ${s}% { opacity: 0.2; transform: scale(0.45); }
        ${e}%, 95% { opacity: 1; transform: scale(1); }
      }
      .p${i} { animation: p${i} 10s ease infinite; }
    `;
  }).join('');

  const css = `
    .ph { transform-box: fill-box; transform-origin: center; }
    @media (prefers-reduced-motion: no-preference) {
      ${pRules}
    }
  `;

  const body = `
    ${cardFrame(W, H, pal)}
    <rect x="34" y="34" width="14" height="14" rx="3.5" fill="${pal.accent}"/>
    <text x="58" y="47" font-size="19" font-weight="700" fill="${pal.text}">${esc(heading)}</text>
    <text x="172" y="46" font-size="13.5" font-weight="400" fill="${pal.secondary}">/  ${esc(count)}</text>
    ${squares}
  `;

  return wrapSvg({
    width: W,
    height: H,
    alt: `Projects — ${count}`,
    fonts,
    css,
    body,
  });
}

async function renderProjectCard(config, mode, project, index) {
  const W = 630;
  const H = 224;
  const pal = cardPalette(config, mode);
  const fonts = new FontTracker();

  const name = project.name;
  const descLines = wrapText(project.description, 48).slice(0, 3);
  const lang = project.language || 'Code';
  const tags = (project.tags ?? []).slice(0, 3);
  const arrow = '↗';

  fonts.add(name, 700);
  descLines.forEach((l) => fonts.add(l, 400));
  fonts.add(lang, 700);
  tags.forEach((t) => fonts.add(t, 400));
  fonts.add(arrow, 700);

  const langDotColor = LANG_COLORS[lang] || pal.accent;

  // Top progress squares animation (16 squares filling across top inside border)
  const barSquares = Array.from({ length: 16 }, (_, i) => {
    const shade = pal.sq[1 + Math.min(3, Math.floor((i / 15) * 3.8))];
    return `<rect class="pb pb_${i}" x="${30 + i * 16}" y="22" width="11" height="5" rx="2" fill="${shade}"/>`;
  }).join('');

  const pbRules = Array.from({ length: 16 }, (_, i) => {
    const off = (index * 2 + i * 1.1).toFixed(2);
    const on = (index * 2 + 5 + i * 1.1).toFixed(2);
    return `
      @keyframes pb_${i} {
        0%, 100% { opacity: 1; transform: scaleY(1); }
        2%, ${off}% { opacity: 0.15; transform: scaleY(0.35); }
        ${on}%, 94% { opacity: 1; transform: scaleY(1); }
      }
      .pb_${i} { animation: pb_${i} 12s ease infinite; }
    `;
  }).join('');

  // Render tags from right-to-left cleanly
  let tagX = W - 30;
  const tagNodes = [...tags]
    .reverse()
    .map((tag) => {
      const tw = Math.max(52, tag.length * 7.6 + 22);
      tagX -= tw;
      const node = `<g>
        <rect x="${tagX}" y="${H - 54}" width="${tw}" height="24" rx="7" fill="${pal.badgeBg}" stroke="${pal.border}" stroke-width="1"/>
        <text x="${tagX + tw / 2}" y="${H - 38}" font-size="11.5" font-weight="400" fill="${pal.secondary}" text-anchor="middle">${esc(tag)}</text>
      </g>`;
      tagX -= 8;
      return node;
    })
    .join('');

  const css = `
    .pb { transform-box: fill-box; transform-origin: center; }
    .pc-body { opacity: 1; transform: translateY(0); }
    @media (prefers-reduced-motion: no-preference) {
      ${pbRules}
      @keyframes pcIn {
        0%, 100% { opacity: 1; transform: translateY(0); }
        2%, ${(6 + index * 2).toFixed(1)}% { opacity: 0.3; transform: translateY(4px); }
        ${(16 + index * 2).toFixed(1)}%, 94% { opacity: 1; transform: translateY(0); }
      }
      .pc-body { animation: pcIn 12s ease infinite; }
    }
  `;

  const body = `
    ${cardFrame(W, H, pal)}
    <g>${barSquares}</g>
    <g class="pc-body">
      ${renderIcon('repo', { x: 28, y: 44, size: 22, color: pal.accent })}
      <text x="60" y="61" font-size="18.5" font-weight="700" fill="${pal.text}">${esc(name)}</text>
      <text x="${W - 30}" y="60" font-size="18" font-weight="700" fill="${pal.secondary}" text-anchor="end">${esc(arrow)}</text>
      ${descLines
        .map(
          (l, li) =>
            `<text x="30" y="${96 + li * 23}" font-size="14" font-weight="400" fill="${pal.secondary}">${esc(l)}</text>`
        )
        .join('')}
      <line x1="30" y1="${H - 68}" x2="${W - 30}" y2="${H - 68}" stroke="${pal.border}" stroke-width="1"/>
      <rect x="30" y="${H - 47}" width="11" height="11" rx="3" fill="${langDotColor}"/>
      <text x="48" y="${H - 37}" font-size="13" font-weight="700" fill="${pal.text}">${esc(lang)}</text>
      ${tagNodes}
    </g>
  `;

  return wrapSvg({
    width: W,
    height: H,
    alt: `${name}: ${project.description} (${lang})`,
    fonts,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// 8. LINKS — 4 small button cards (300 x 108)
// ---------------------------------------------------------------------------
async function renderLinkCard(config, mode, link, index) {
  const W = 300;
  const H = 108;
  const pal = cardPalette(config, mode);
  const fonts = new FontTracker();

  const label = link.label;
  const handle = link.handle || '';
  const arrow = '↗';
  fonts.add(label, 700);
  fonts.add(handle, 400);
  fonts.add(arrow, 700);

  const dots = Array.from({ length: 4 }, (_, i) => {
    return `<rect class="ld ld_${i}" x="${W - 32 - (3 - i) * 9}" y="${H - 22}" width="6" height="6" rx="1.5" fill="${pal.sq[1 + i]}"/>`;
  }).join('');

  const css = `
    .lk-ico { transform-box: fill-box; transform-origin: center; }
    .ld { transform-box: fill-box; transform-origin: center; }
    @media (prefers-reduced-motion: no-preference) {
      @keyframes lkPop {
        0%, 100% { transform: scale(1); }
        2%, ${(5 + index * 2).toFixed(1)}% { transform: scale(0.75); }
        ${(10 + index * 2).toFixed(1)}% { transform: scale(1.08); }
        ${(14 + index * 2).toFixed(1)}%, 94% { transform: scale(1); }
      }
      .lk-ico { animation: lkPop 10s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
      ${[0, 1, 2, 3]
        .map(
          (i) => `
          @keyframes ld_${i} {
            0%, 100% { opacity: 1; }
            2%, ${(4 + index * 2 + i * 1.5).toFixed(1)}% { opacity: 0.15; }
            ${(10 + index * 2 + i * 1.5).toFixed(1)}%, 94% { opacity: 1; }
          }
          .ld_${i} { animation: ld_${i} 10s ease infinite; }
        `
        )
        .join('')}
    }
  `;

  const displayHandle = handle.length > 18 ? `${handle.slice(0, 17)}…` : handle;
  fonts.add('…', 400);

  const body = `
    ${cardFrame(W, H, pal)}
    <g class="lk-ico">
      <rect x="20" y="26" width="56" height="56" rx="14" fill="${pal.innerBg}" stroke="${pal.border}" stroke-width="1.2"/>
      ${renderIcon(link.icon || link.label, { x: 35, y: 41, size: 26, color: pal.accent })}
    </g>
    <text x="90" y="49" font-size="16" font-weight="700" fill="${pal.text}">${esc(label)}</text>
    <text x="90" y="70" font-size="12" font-weight="400" fill="${pal.secondary}">${esc(displayHandle)}</text>
    <text x="${W - 22}" y="38" font-size="15" font-weight="700" fill="${pal.secondary}" text-anchor="end">${esc(arrow)}</text>
    ${dots}
  `;

  return wrapSvg({
    width: W,
    height: H,
    alt: `${label}: ${handle}`,
    fonts,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// 9. FOOTER CARD (1280 x 108) — git push origin main + square bar + Everything up-to-date
// ---------------------------------------------------------------------------
async function renderFooterCard(config, mode) {
  const W = 1280;
  const H = 108;
  const pal = cardPalette(config, mode);
  const fonts = new FontTracker();

  const cmd = '$ git push origin main';
  const done = 'Everything up-to-date';
  fonts.add(cmd, 700);
  fonts.add(done, 700);

  const numSq = 36;
  const bx = 316;
  const cell = 17.6;
  const sq = 13.5;

  const track = Array.from({ length: numSq }, (_, i) => {
    return `<rect x="${(bx + i * cell).toFixed(1)}" y="47" width="${sq}" height="${sq}" rx="3" fill="${pal.sq[0]}"/>`;
  }).join('');

  const fills = Array.from({ length: numSq }, (_, i) => {
    const shade = pal.sq[Math.min(4, 1 + Math.floor((i / (numSq - 1)) * 3.9))];
    return `<rect class="fb f_${i}" x="${(bx + i * cell).toFixed(1)}" y="47" width="${sq}" height="${sq}" rx="3" fill="${shade}"/>`;
  }).join('');

  const fillRules = Array.from({ length: numSq }, (_, i) => {
    const s = (5 + i * 0.85).toFixed(2);
    const e = (8.5 + i * 0.85).toFixed(2);
    return `
      @keyframes f_${i} {
        0%, 100% { opacity: 1; transform: scale(1); }
        2%, ${s}% { opacity: 0; transform: scale(0.35); }
        ${e}%, 94% { opacity: 1; transform: scale(1); }
      }
      .f_${i} { animation: f_${i} 10s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    `;
  }).join('');

  const css = `
    .fb { transform-box: fill-box; transform-origin: center; }
    .done-msg { opacity: 1; transform: translateX(0); }
    @media (prefers-reduced-motion: no-preference) {
      ${fillRules}
      @keyframes donePop {
        0%, 100% { opacity: 1; transform: translateX(0); }
        2%, 37% { opacity: 0; transform: translateX(-6px); }
        43%, 94% { opacity: 1; transform: translateX(0); }
      }
      .done-msg { animation: donePop 10s ease infinite; }
    }
  `;

  const body = `
    ${cardFrame(W, H, pal)}
    <rect x="34" y="48" width="11" height="11" rx="2.5" fill="${pal.accent}"/>
    <text x="54" y="59" font-size="15.5" font-weight="700" fill="${pal.text}">${esc(cmd)}</text>
    <g>${track}</g>
    <g>${fills}</g>
    <g class="done-msg">
      <rect x="982" y="38" width="262" height="32" rx="9" fill="${pal.badgeBg}" stroke="${pal.border}" stroke-width="1"/>
      <rect x="1002" y="49" width="10" height="10" rx="2.5" fill="${pal.accentStrong}"/>
      <text x="1021" y="59" font-size="14.5" font-weight="700" fill="${pal.accentStrong}">${esc(done)}</text>
    </g>
  `;

  return wrapSvg({
    width: W,
    height: H,
    alt: 'git push origin main — Everything up-to-date',
    fonts,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// README.md generator
// ---------------------------------------------------------------------------
function pictureTag(name, alt, width) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg"><img src="profile/cards/${name}-light.svg" alt="${esc(alt)}" width="${width}"></picture>`;
}

function generateReadme(config, data) {
  const sampleNote = data.sample ? ' (Sample data)' : '';
  const projects = (config.projects ?? []).slice(0, 4);
  const links = (config.links ?? []).slice(0, 4);

  const lines = [
    `<p align="center">`,
    `  ${pictureTag('header', `${config.fullName || config.username} (@${config.username}) — ${config.role}`, '100%')}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('about', `About ${config.username} git log`, '100%')}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('stack', `Tech stack: ${(config.stack ?? []).map((t) => t.name).join(', ')}`, '100%')}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('stats', `GitHub stats${sampleNote}`, '49%')}`,
    `  ${pictureTag('languages', `Top languages${sampleNote}`, '49%')}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('streak', `Contribution calendar and streak${sampleNote}`, '100%')}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('projects-heading', 'Featured projects', '100%')}`,
    `</p>`,
    ``,
  ];

  for (let i = 0; i < projects.length; i += 2) {
    lines.push(`<p align="center">`);
    const p1 = projects[i];
    lines.push(`  <a href="${esc(p1.url)}">${pictureTag(`project-${i}`, `${p1.name} — ${p1.description}`, '49%')}</a>`);
    if (projects[i + 1]) {
      const p2 = projects[i + 1];
      lines.push(`  <a href="${esc(p2.url)}">${pictureTag(`project-${i + 1}`, `${p2.name} — ${p2.description}`, '49%')}</a>`);
    }
    lines.push(`</p>`);
    lines.push(``);
  }

  lines.push(`<p align="center">`);
  links.forEach((lnk, i) => {
    lines.push(`  <a href="${esc(lnk.url)}">${pictureTag(`link-${i}`, `${lnk.label}: ${lnk.handle}`, '23%')}</a>`);
  });
  lines.push(`</p>`);
  lines.push(``);

  lines.push(`<p align="center">`);
  lines.push(`  ${pictureTag('footer', 'git push origin main — Everything up-to-date', '100%')}`);
  lines.push(`</p>`);
  lines.push(``);

  return lines.join('\n');
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const data = await loadData(config.username);
  let portraitMatrix = null;
  if (config.photo) {
    const photoPath = path.resolve(ROOT, config.photo);
    portraitMatrix = await buildPortraitMatrix(photoPath, config.photoCrop);
  }

  await fs.mkdir(CARDS_DIR, { recursive: true });

  const jobs = [
    ['header', (mode) => renderHeaderCard(config, mode, portraitMatrix)],
    ['about', (mode) => renderAboutCard(config, mode)],
    ['stack', (mode) => renderStackCard(config, mode)],
    ['stats', (mode) => renderStatsCard(config, mode, data)],
    ['languages', (mode) => renderLanguagesCard(config, mode, data)],
    ['streak', (mode) => renderStreakCard(config, mode, data)],
    ['projects-heading', (mode) => renderProjectsHeadingCard(config, mode)],
    ...(config.projects ?? []).slice(0, 4).map((p, i) => [`project-${i}`, (mode) => renderProjectCard(config, mode, p, i)]),
    ...(config.links ?? []).slice(0, 4).map((l, i) => [`link-${i}`, (mode) => renderLinkCard(config, mode, l, i)]),
    ['footer', (mode) => renderFooterCard(config, mode)],
  ];

  let written = 0;
  for (const [name, fn] of jobs) {
    for (const mode of ['light', 'dark']) {
      const svg = await fn(mode);
      const outPath = path.join(CARDS_DIR, `${name}-${mode}.svg`);
      await fs.writeFile(outPath, svg, 'utf8');
      written += 1;
    }
  }

  const readme = generateReadme(config, data);
  await fs.writeFile(README_PATH, readme, 'utf8');

  console.log(
    `Rendered ${written} SVG cards (${data.sample ? 'sample data' : 'live GitHub data'}) into profile/cards/ and updated README.md.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
