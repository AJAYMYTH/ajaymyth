import sharp from 'sharp';

/**
 * Reads the user photo, crops to the face, removes the plain backdrop via
 * border-seeded color flood fill (works with any solid studio/plain bg color),
 * and returns a 40x40 matrix of normalized foreground luminance values
 * (null for background empty squares, 0..1 for foreground portrait pixels).
 */
export async function buildPortraitMatrix(photoPath, crop) {
  const size = 40;
  let pipeline = sharp(photoPath);
  const meta = await pipeline.metadata();

  if (crop && crop.width && crop.height) {
    const left = Math.max(0, Math.min(meta.width - 1, Math.round(crop.left)));
    const top = Math.max(0, Math.min(meta.height - 1, Math.round(crop.top)));
    const width = Math.max(1, Math.min(meta.width - left, Math.round(crop.width)));
    const height = Math.max(1, Math.min(meta.height - top, Math.round(crop.height)));
    pipeline = pipeline.extract({ left, top, width, height });
  } else {
    const side = Math.min(meta.width, meta.height);
    pipeline = pipeline.extract({
      left: Math.round((meta.width - side) / 2),
      top: Math.round((meta.height - side) / 2),
      width: side,
      height: side,
    });
  }

  // Work on a 120x120 grid (3x3 exact downsampling to 40x40) for crisp edge cleanup
  const work = size * 3;
  const { data, info } = await pipeline
    .resize(work, work, { fit: 'cover' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const ch = info.channels;
  const lumRaw = new Float32Array(work * work);
  const rgbAt = (p) => {
    const i = p * ch;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]];
  };

  for (let p = 0; p < work * work; p += 1) {
    const [r, g, b] = rgbAt(p);
    lumRaw[p] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  // Estimate backdrop color from upper outer border pixels (top row + upper 40% left/right edges)
  const samplesR = [];
  const samplesG = [];
  const samplesB = [];
  for (let x = 0; x < work; x += 2) {
    const [r, g, b, a] = rgbAt(x);
    if (a >= 100) {
      samplesR.push(r);
      samplesG.push(g);
      samplesB.push(b);
    }
  }
  const upperEdge = Math.floor(work * 0.45);
  for (let y = 0; y < upperEdge; y += 2) {
    for (const x of [0, work - 1]) {
      const [r, g, b, a] = rgbAt(y * work + x);
      if (a >= 100) {
        samplesR.push(r);
        samplesG.push(g);
        samplesB.push(b);
      }
    }
  }
  const median = (arr) => {
    if (!arr.length) return 200;
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const bgR = median(samplesR);
  const bgG = median(samplesG);
  const bgB = median(samplesB);

  const isBgLike = (p) => {
    const [r, g, b, a] = rgbAt(p);
    if (a < 100) return true;
    // Distance from sampled plain backdrop color
    const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
    return dist <= 30;
  };

  // Pass 1: flood-fill background inward from all four outer borders
  const isBg = new Uint8Array(work * work);
  const stack = [];
  const seed = (x, y) => {
    const p = y * work + x;
    if (!isBg[p] && isBgLike(p)) {
      isBg[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < work; x += 1) {
    seed(x, 0);
    seed(x, work - 1);
  }
  for (let y = 0; y < work; y += 1) {
    seed(0, y);
    seed(work - 1, y);
  }

  while (stack.length > 0) {
    const cur = stack.pop();
    const cx = cur % work;
    const cy = (cur - cx) / work;
    const [cr, cg, cb] = rgbAt(cur);

    const neighbors = [];
    if (cx > 0) neighbors.push(cur - 1);
    if (cx < work - 1) neighbors.push(cur + 1);
    if (cy > 0) neighbors.push(cur - work);
    if (cy < work - 1) neighbors.push(cur + work);

    for (const n of neighbors) {
      if (isBg[n]) continue;
      const [nr, ng, nb, na] = rgbAt(n);
      const distGlobal = Math.hypot(nr - bgR, ng - bgG, nb - bgB);
      const distLocal = Math.hypot(nr - cr, ng - cg, nb - cb);
      // Smooth backdrop gradient tolerance while stopping sharply at hair/skin edges
      if (na < 100 || distGlobal <= 28 || (distGlobal <= 40 && distLocal <= 9)) {
        isBg[n] = 1;
        stack.push(n);
      }
    }
  }

  // Pass 2: keep only the largest connected foreground component (head & neck)
  const visited = new Uint8Array(work * work);
  let bestPixels = [];
  for (let p = 0; p < work * work; p += 1) {
    if (isBg[p] || visited[p]) continue;
    const cStack = [p];
    const comp = [];
    visited[p] = 1;
    while (cStack.length > 0) {
      const cur = cStack.pop();
      comp.push(cur);
      const cx = cur % work;
      const cy = (cur - cx) / work;
      if (cx > 0 && !isBg[cur - 1] && !visited[cur - 1]) {
        visited[cur - 1] = 1;
        cStack.push(cur - 1);
      }
      if (cx < work - 1 && !isBg[cur + 1] && !visited[cur + 1]) {
        visited[cur + 1] = 1;
        cStack.push(cur + 1);
      }
      if (cy > 0 && !isBg[cur - work] && !visited[cur - work]) {
        visited[cur - work] = 1;
        cStack.push(cur - work);
      }
      if (cy < work - 1 && !isBg[cur + work] && !visited[cur + work]) {
        visited[cur + work] = 1;
        cStack.push(cur + work);
      }
    }
    if (comp.length > bestPixels.length) bestPixels = comp;
  }

  const fgMask = new Uint8Array(work * work);
  for (const idx of bestPixels) fgMask[idx] = 1;

  // Pass 3: downsample 3x3 blocks into 40x40 portrait matrix
  const rawGrid = Array.from({ length: size }, () => Array(size).fill(null));
  const fgSamples = [];

  for (let gy = 0; gy < size; gy += 1) {
    for (let gx = 0; gx < size; gx += 1) {
      let fgCount = 0;
      let lumSum = 0;
      for (let dy = 0; dy < 3; dy += 1) {
        for (let dx = 0; dx < 3; dx += 1) {
          const p = (gy * 3 + dy) * work + (gx * 3 + dx);
          if (fgMask[p]) {
            fgCount += 1;
            lumSum += lumRaw[p];
          }
        }
      }
      if (fgCount >= 4) {
        const avgLum = lumSum / fgCount;
        rawGrid[gy][gx] = avgLum;
        fgSamples.push(avgLum);
      }
    }
  }

  if (fgSamples.length === 0) {
    return rawGrid;
  }

  // Stretch contrast across the face using 2nd..98th percentile for sharp detail
  fgSamples.sort((a, b) => a - b);
  const lo = fgSamples[Math.floor(fgSamples.length * 0.02)];
  const hi = fgSamples[Math.floor(fgSamples.length * 0.98)];
  const span = Math.max(0.05, hi - lo);

  for (let gy = 0; gy < size; gy += 1) {
    for (let gx = 0; gx < size; gx += 1) {
      const v = rawGrid[gy][gx];
      if (v === null) continue;
      rawGrid[gy][gx] = Math.max(0, Math.min(1, (v - lo) / span));
    }
  }

  return rawGrid;
}

/**
 * Quantizes normalized portrait luminance (0..1 or null) to shade index 0..6.
 * In light mode, darker features map to deeper shades (6) and bright skin to light shades (1).
 * In dark mode, luminance mapping flips so bright skin pops (6) and hair/shadows stay deep (1).
 */
export function portraitCellShade(normLum, mode) {
  if (normLum === null) return 0;
  const curved = Math.pow(normLum, 0.92);
  if (mode === 'light') {
    return 1 + Math.min(5, Math.max(0, Math.round((1 - curved) * 5)));
  }
  return 1 + Math.min(5, Math.max(0, Math.round(curved * 5)));
}
