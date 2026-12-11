import { BacBoOutcome } from './types';

export interface BacBoScannedCell {
  outcome: BacBoOutcome;
  total: number | null;
}

export interface BacBoScreenshotScanResult {
  cells: BacBoScannedCell[];
  engine: 'hsv-offline' | 'ai-vision';
  confidence: number;
}

const GLYPH_TEMPLATES_5X7: Record<string, string[]> = {
  '0': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  '1': ['00100', '01100', '10100', '00100', '00100', '00100', '11111'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
};

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const maxC = Math.max(rf, gf, bf);
  const minC = Math.min(rf, gf, bf);
  const delta = maxC - minC;
  let h = 0;
  if (delta > 0.0001) {
    if (maxC === rf) h = 60 * (((gf - bf) / delta) % 6);
    else if (maxC === gf) h = 60 * ((bf - rf) / delta + 2);
    else h = 60 * ((rf - gf) / delta + 4);
    if (h < 0) h += 360;
  }
  const s = maxC > 0 ? delta / maxC : 0;
  return [h, s, maxC];
}

function classifyBacBoPixelHsv(r: number, g: number, b: number): BacBoOutcome | null {
  const [h, s, v] = rgbToHsv(r, g, b);
  if (s < 0.16 || v < 0.16) return null;
  if (s < 0.22 && v > 0.65) return null;

  if (h >= 186 && h <= 255 && s >= 0.17 && v >= 0.22) return 'P';
  if ((h <= 20 || h >= 330) && s >= 0.24 && v >= 0.22) return 'B';
  if ((h >= 24 && h <= 62 && s >= 0.38 && v >= 0.55) || (h >= 82 && h <= 165 && s >= 0.26)) {
    return 'T';
  }
  return null;
}

function isWhiteGlyphPixel(r: number, g: number, b: number): boolean {
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const lum = (r + g + b) / 3;
  return lum >= 182 && maxC >= 195 && maxC - minC <= 68;
}

function scoreGlyphPatch(
  data: Uint8ClampedArray,
  width: number,
  gx0: number,
  gy0: number,
  gx1: number,
  gy1: number,
  keys: string[]
): { ch: string; score: number } {
  const gw = Math.max(1, gx1 - gx0 + 1);
  const gh = Math.max(1, gy1 - gy0 + 1);
  if (gw <= Math.max(2, Math.floor(gh * 0.36)) && keys.includes('1')) {
    let white = 0;
    let total = 0;
    for (let y = gy0; y <= gy1; y++) {
      for (let x = gx0; x <= gx1; x++) {
        const idx = (y * width + x) * 4;
        total++;
        if (isWhiteGlyphPixel(data[idx], data[idx + 1], data[idx + 2])) white++;
      }
    }
    if (total > 0 && white / total >= 0.45) return { ch: '1', score: 0.78 };
  }

  let bestCh = '';
  let bestScore = -999;

  for (const ch of keys) {
    const tpl = GLYPH_TEMPLATES_5X7[ch];
    if (!tpl) continue;
    let score = 0;
    for (let ty = 0; ty < 7; ty++) {
      const sy0 = gy0 + Math.floor((ty * gh) / 7);
      const sy1 = Math.max(sy0, gy0 + Math.floor(((ty + 1) * gh) / 7) - 1);
      for (let tx = 0; tx < 5; tx++) {
        const sx0 = gx0 + Math.floor((tx * gw) / 5);
        const sx1 = Math.max(sx0, gx0 + Math.floor(((tx + 1) * gw) / 5) - 1);
        let white = 0;
        let total = 0;
        for (let y = sy0; y <= sy1; y++) {
          for (let x = sx0; x <= sx1; x++) {
            const idx = (y * width + x) * 4;
            total++;
            if (isWhiteGlyphPixel(data[idx], data[idx + 1], data[idx + 2])) white++;
          }
        }
        const ratio = total > 0 ? white / total : 0;
        const on = tpl[ty][tx] === '1';
        score += on ? (ratio >= 0.32 ? 1.0 : -0.9) : ratio < 0.32 ? 0.55 : -0.65;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCh = ch;
    }
  }

  return { ch: bestCh, score: bestScore / 27 };
}

function detectTotalInsideCell(
  data: Uint8ClampedArray,
  width: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number
): number | null {
  const rw = x1 - x0 + 1;
  const rh = y1 - y0 + 1;
  if (rw < 6 || rh < 6) return null;

  const colWhite: number[] = [];
  for (let x = x0; x <= x1; x++) {
    let cnt = 0;
    for (let y = y0; y <= y1; y++) {
      const idx = (y * width + x) * 4;
      if (isWhiteGlyphPixel(data[idx], data[idx + 1], data[idx + 2])) cnt++;
    }
    colWhite.push(cnt);
  }
  const maxCol = Math.max(...colWhite);
  if (maxCol < Math.max(2, Math.floor(rh * 0.16))) return null;

  const rawSegs: { x0: number; x1: number }[] = [];
  let inSeg = false;
  let segStart = 0;
  for (let i = 0; i < colWhite.length; i++) {
    if (colWhite[i] >= 1) {
      if (!inSeg) {
        inSeg = true;
        segStart = x0 + i;
      }
    } else if (inSeg) {
      const endX = x0 + i - 1;
      if (endX - segStart >= 1) rawSegs.push({ x0: segStart, x1: endX });
      inSeg = false;
    }
  }
  if (inSeg && x1 - segStart >= 1) rawSegs.push({ x0: segStart, x1 });
  if (rawSegs.length === 0) return null;

  const segs = rawSegs
    .map((s) => {
      let ty0 = y1;
      let ty1 = y0;
      let whitePx = 0;
      for (let y = y0; y <= y1; y++) {
        for (let x = s.x0; x <= s.x1; x++) {
          const idx = (y * width + x) * 4;
          if (isWhiteGlyphPixel(data[idx], data[idx + 1], data[idx + 2])) {
            whitePx++;
            if (y < ty0) ty0 = y;
            if (y > ty1) ty1 = y;
          }
        }
      }
      return { x0: s.x0, x1: s.x1, y0: ty0, y1: ty1, whitePx };
    })
    .filter((s) => s.y1 - s.y0 + 1 >= Math.max(4, Math.floor(rh * 0.22)) && s.whitePx >= 4);

  if (segs.length === 0) return null;
  if (segs.length === 1) {
    const s = segs[0];
    const m = scoreGlyphPatch(data, width, s.x0, s.y0, s.x1, s.y1, [
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
    ]);
    if (m.score >= 0.48) {
      const n = Number(m.ch);
      return n >= 2 && n <= 9 ? n : null;
    }
    return null;
  }

  const d1 = scoreGlyphPatch(data, width, segs[0].x0, segs[0].y0, segs[0].x1, segs[0].y1, ['1']);
  const d2 = scoreGlyphPatch(data, width, segs[1].x0, segs[1].y0, segs[1].x1, segs[1].y1, [
    '0',
    '1',
    '2',
  ]);
  const num = Number(`${d1.ch}${d2.ch}`);
  if (num >= 10 && num <= 12 && d1.score >= 0.42 && d2.score >= 0.42) {
    return num;
  }
  return null;
}

function scanBeadPlatePixels(
  data: Uint8ClampedArray,
  width: number,
  height: number
): { cells: BacBoScannedCell[]; confidence: number } {
  const step = Math.max(1, Math.floor(Math.min(width, height) / 90));
  let anchorMinX = width;
  let anchorMaxX = -1;
  let anchorMinY = height;
  let anchorMaxY = -1;
  let anchorCount = 0;

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const idx = (y * width + x) * 4;
      const out = classifyBacBoPixelHsv(data[idx], data[idx + 1], data[idx + 2]);
      if (out === 'P' || out === 'B') {
        anchorCount++;
        if (x < anchorMinX) anchorMinX = x;
        if (x > anchorMaxX) anchorMaxX = x;
        if (y < anchorMinY) anchorMinY = y;
        if (y > anchorMaxY) anchorMaxY = y;
      }
    }
  }

  let gridTop = 0;
  let gridBottom = height - 1;
  let scanLeft = 0;
  let scanRight = width - 1;

  if (anchorCount >= 6 && anchorMaxY > anchorMinY + 12 && anchorMaxX > anchorMinX + 12) {
    const spanY = anchorMaxY - anchorMinY;
    const padY = Math.max(2, Math.round(spanY * 0.045));
    gridTop = Math.max(0, anchorMinY - padY);
    gridBottom = Math.min(height - 1, anchorMaxY + padY);
    const estRowH = Math.max(8, Math.floor((gridBottom - gridTop) / 6));
    scanLeft = Math.max(0, anchorMinX - Math.round(estRowH * 0.25));
    scanRight = Math.min(width - 1, anchorMaxX + Math.round(estRowH * 1.15));
  }

  const gridH = gridBottom - gridTop + 1;
  const rows = gridH >= 48 ? 6 : 1;
  const rowH = gridH / rows;
  const colStep = Math.max(1, Math.round(rowH / 12));
  const yStep = Math.max(1, Math.round(rowH / 10));

  const xBins = Math.max(1, Math.floor((scanRight - scanLeft) / colStep) + 1);
  const colHits = new Array<number>(xBins).fill(0);
  let yRowsChecked = 0;

  const yStartScan = gridTop + Math.max(1, Math.round(rowH * 0.12));
  const yEndScan = gridBottom - Math.round(rowH * 0.12);
  for (let y = yStartScan; y <= yEndScan; y += yStep) {
    yRowsChecked++;
    for (let bi = 0; bi < xBins; bi++) {
      const x = Math.min(scanRight, scanLeft + bi * colStep);
      const idx = (y * width + x) * 4;
      if (classifyBacBoPixelHsv(data[idx], data[idx + 1], data[idx + 2])) {
        colHits[bi]++;
      }
    }
  }

  if (yRowsChecked < 3) return { cells: [], confidence: 0 };

  const minColBinHits = Math.max(2, Math.floor(yRowsChecked / 7));
  const rawBands: { xStart: number; xEnd: number }[] = [];
  let inBand = false;
  let bandStart = scanLeft;

  for (let bi = 0; bi < xBins; bi++) {
    const x = Math.min(scanRight, scanLeft + bi * colStep);
    if (colHits[bi] >= minColBinHits) {
      if (!inBand) {
        inBand = true;
        bandStart = x;
      }
    } else if (inBand) {
      if (x - bandStart >= Math.max(4, rowH * 0.35)) {
        rawBands.push({ xStart: bandStart, xEnd: x });
      }
      inBand = false;
    }
  }
  if (inBand && scanRight - bandStart >= Math.max(4, rowH * 0.35)) {
    rawBands.push({ xStart: bandStart, xEnd: scanRight });
  }

  const colIntervals: { xStart: number; xEnd: number }[] = [];
  for (const band of rawBands) {
    const bw = band.xEnd - band.xStart;
    const subCols = bw < rowH * 1.45 ? 1 : Math.max(1, Math.round(bw / Math.max(6, rowH * 0.98)));
    const subW = bw / subCols;
    for (let sc = 0; sc < subCols; sc++) {
      const c0 = Math.round(band.xStart + sc * subW);
      const c1 = Math.round(band.xStart + (sc + 1) * subW);
      if (c1 - c0 >= 4) colIntervals.push({ xStart: c0, xEnd: c1 });
    }
  }

  const cells: BacBoScannedCell[] = [];
  let confSum = 0;

  for (const col of colIntervals) {
    const marginX = Math.max(1, Math.floor((col.xEnd - col.xStart) / 6));
    const x0 = Math.max(0, col.xStart + marginX);
    const x1 = Math.min(width - 1, col.xEnd - marginX);
    if (x1 <= x0) continue;

    for (let r = 0; r < rows; r++) {
      const y0 = Math.max(0, Math.round(gridTop + r * rowH + rowH * 0.14));
      const y1 = Math.min(height - 1, Math.round(gridTop + (r + 1) * rowH - rowH * 0.14));
      if (y1 <= y0) continue;

      let votesP = 0;
      let votesB = 0;
      let votesT = 0;
      let totalSamples = 0;
      const sx = Math.max(1, Math.floor((x1 - x0) / 4));
      const sy = Math.max(1, Math.floor((y1 - y0) / 4));

      for (let yy = y0; yy <= y1; yy += sy) {
        for (let xx = x0; xx <= x1; xx += sx) {
          totalSamples++;
          const idx = (yy * width + xx) * 4;
          const out = classifyBacBoPixelHsv(data[idx], data[idx + 1], data[idx + 2]);
          if (out === 'P') votesP++;
          else if (out === 'B') votesB++;
          else if (out === 'T') votesT++;
        }
      }

      const best = Math.max(votesP, votesB, votesT);
      if (totalSamples >= 4 && best >= Math.max(3, Math.floor(totalSamples * 0.2))) {
        const outcome: BacBoOutcome = votesP === best ? 'P' : votesT === best ? 'T' : 'B';
        const total = detectTotalInsideCell(data, width, x0, x1, y0, y1);
        cells.push({ outcome, total });
        confSum += best / totalSamples;
      }
    }
  }

  const avgConf = cells.length > 0 ? Math.min(1, confSum / cells.length + 0.15) : 0;
  return { cells, confidence: Number(avgConf.toFixed(2)) };
}

export async function scanBacBoScreenshotImage(
  file: File,
  options?: { fullImage?: boolean; roiTopPct?: number; roiHeightPct?: number }
): Promise<BacBoScreenshotScanResult> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });

    const fullImage = options?.fullImage !== false;
    const topPct = fullImage ? 0 : Math.max(0, Math.min(90, options?.roiTopPct ?? 64));
    const heightPct = fullImage ? 100 : Math.max(10, Math.min(100 - topPct, options?.roiHeightPct ?? 28));

    const sx = 0;
    const sy = Math.floor((topPct / 100) * img.naturalHeight);
    const sw = img.naturalWidth;
    const sh = Math.max(24, Math.floor((heightPct / 100) * img.naturalHeight));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { cells: [], engine: 'hsv-offline', confidence: 0 };

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const imgData = ctx.getImageData(0, 0, sw, sh);
    const res = scanBeadPlatePixels(imgData.data, sw, sh);
    return {
      cells: res.cells,
      engine: 'hsv-offline',
      confidence: res.confidence,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
