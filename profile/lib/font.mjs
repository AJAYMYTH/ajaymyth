import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import subsetFont from 'subset-font';

const require = createRequire(import.meta.url);

let fontRegularBuf = null;
let fontBoldBuf = null;
const subsetCache = new Map();

async function loadFonts() {
  if (fontRegularBuf && fontBoldBuf) return;
  const fontDir = path.dirname(require.resolve('@fontsource/jetbrains-mono/package.json'));
  fontRegularBuf = await fs.readFile(path.join(fontDir, 'files/jetbrains-mono-latin-400-normal.woff2'));
  fontBoldBuf = await fs.readFile(path.join(fontDir, 'files/jetbrains-mono-latin-700-normal.woff2'));
}

export class FontTracker {
  constructor() {
    this.regular = new Set();
    this.bold = new Set();
  }

  add(text, weight = 400) {
    if (!text) return text ?? '';
    const target = weight >= 600 ? this.bold : this.regular;
    for (const ch of String(text)) {
      if (ch !== '\n' && ch !== '\r') {
        target.add(ch);
      }
    }
    return text;
  }

  async toCss() {
    await loadFonts();
    const rules = [];

    for (const [weight, set, buf] of [
      [400, this.regular, fontRegularBuf],
      [700, this.bold, fontBoldBuf],
    ]) {
      if (set.size === 0) continue;
      // Always include space to prevent fallback glitches when measuring
      set.add(' ');
      const chars = [...set].sort().join('');
      const key = `${weight}:${chars}`;
      let b64 = subsetCache.get(key);
      if (!b64) {
        const sub = await subsetFont(buf, chars, { targetFormat: 'woff2' });
        b64 = Buffer.from(sub).toString('base64');
        subsetCache.set(key, b64);
      }
      rules.push(
        `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:${weight};font-display:block;src:url('data:font/woff2;base64,${b64}') format('woff2');}`
      );
    }

    return rules.join('');
  }
}
