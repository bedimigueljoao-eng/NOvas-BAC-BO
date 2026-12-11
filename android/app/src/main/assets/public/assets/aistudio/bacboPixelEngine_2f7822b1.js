(function (root) {
  'use strict';

  var GLYPH_TEMPLATES_5X7 = {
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
    P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  };

  function rgbToHsv(r, g, b) {
    var rf = r / 255;
    var gf = g / 255;
    var bf = b / 255;
    var maxC = Math.max(rf, gf, bf);
    var minC = Math.min(rf, gf, bf);
    var delta = maxC - minC;
    var h = 0;
    if (delta > 0.0001) {
      if (maxC === rf) h = 60 * (((gf - bf) / delta) % 6);
      else if (maxC === gf) h = 60 * ((bf - rf) / delta + 2);
      else h = 60 * ((rf - gf) / delta + 4);
      if (h < 0) h += 360;
    }
    var s = maxC > 0 ? delta / maxC : 0;
    return [h, s, maxC];
  }

  function classifyBacBoPixelHsv(r, g, b) {
    var hsv = rgbToHsv(r, g, b);
    var h = hsv[0];
    var s = hsv[1];
    var v = hsv[2];
    if (s < 0.16 || v < 0.16) return null;
    if (s < 0.22 && v > 0.65) return null;

    if (h >= 186 && h <= 255 && s >= 0.17 && v >= 0.22) return 'P';
    if ((h <= 20 || h >= 330) && s >= 0.24 && v >= 0.22) return 'B';
    if ((h >= 24 && h <= 62 && s >= 0.40 && v >= 0.60) || (h >= 82 && h <= 165 && s >= 0.26)) {
      return 'T';
    }
    return null;
  }

  function isWhiteGridBackgroundPixel(r, g, b) {
    var hsv = rgbToHsv(r, g, b);
    return hsv[1] <= 0.22 && hsv[2] >= 0.72;
  }

  function isWhiteGlyphPixel(r, g, b) {
    var maxC = Math.max(r, g, b);
    var minC = Math.min(r, g, b);
    var lum = (r + g + b) / 3;
    return lum >= 182 && maxC >= 195 && maxC - minC <= 68;
  }

  function scoreGlyphPatch(data, width, gx0, gy0, gx1, gy1, keys) {
    var gw = Math.max(1, gx1 - gx0 + 1);
    var gh = Math.max(1, gy1 - gy0 + 1);

    if (gw <= Math.max(2, Math.floor(gh * 0.36))) {
      var colSum = 0;
      var pxCount = 0;
      for (var py = gy0; py <= gy1; py++) {
        for (var px = gx0; px <= gx1; px++) {
          var idx = (py * width + px) * 4;
          pxCount++;
          if (isWhiteGlyphPixel(data[idx], data[idx + 1], data[idx + 2])) colSum++;
        }
      }
      if (pxCount > 0 && colSum / pxCount >= 0.45 && keys.indexOf('1') >= 0) {
        return { ch: '1', score: 0.78 };
      }
    }

    var bestCh = '';
    var bestScore = -999;

    for (var ki = 0; ki < keys.length; ki++) {
      var ch = keys[ki];
      var tpl = GLYPH_TEMPLATES_5X7[ch];
      if (!tpl) continue;
      var score = 0;
      for (var ty = 0; ty < 7; ty++) {
        var sy0 = gy0 + Math.floor((ty * gh) / 7);
        var sy1 = Math.max(sy0, gy0 + Math.floor(((ty + 1) * gh) / 7) - 1);
        for (var tx = 0; tx < 5; tx++) {
          var sx0 = gx0 + Math.floor((tx * gw) / 5);
          var sx1 = Math.max(sx0, gx0 + Math.floor(((tx + 1) * gw) / 5) - 1);
          var white = 0;
          var total = 0;
          for (var y = sy0; y <= sy1; y++) {
            for (var x = sx0; x <= sx1; x++) {
              var i = (y * width + x) * 4;
              total++;
              if (isWhiteGlyphPixel(data[i], data[i + 1], data[i + 2])) white++;
            }
          }
          var ratio = total > 0 ? white / total : 0;
          var expectedOn = tpl[ty][tx] === '1';
          if (expectedOn) {
            score += ratio >= 0.32 ? 1.0 : -0.9;
          } else {
            score += ratio < 0.32 ? 0.55 : -0.65;
          }
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestCh = ch;
      }
    }

    var normalized = bestScore / 27;
    return { ch: bestCh, score: normalized };
  }

  function findGlyphSegments(data, width, height, x0, x1, y0, y1, minRowPct) {
    var gx0 = Math.max(0, x0);
    var gx1 = Math.min(width - 1, x1);
    var gy0 = Math.max(0, y0);
    var gy1 = Math.min(height - 1, y1);
    var rw = gx1 - gx0 + 1;
    var rh = gy1 - gy0 + 1;
    if (rw < 4 || rh < 6) return [];

    var colWhite = [];
    for (var x = gx0; x <= gx1; x++) {
      var cnt = 0;
      for (var y = gy0; y <= gy1; y++) {
        var idx = (y * width + x) * 4;
        if (isWhiteGlyphPixel(data[idx], data[idx + 1], data[idx + 2])) cnt++;
      }
      colWhite.push(cnt);
    }

    var maxCol = 0;
    for (var i = 0; i < colWhite.length; i++) {
      if (colWhite[i] > maxCol) maxCol = colWhite[i];
    }
    if (maxCol < Math.max(2, Math.floor(rh * (minRowPct || 0.14)))) return [];

    var rawSegs = [];
    var inSeg = false;
    var segStart = 0;
    for (var i2 = 0; i2 < colWhite.length; i2++) {
      if (colWhite[i2] >= 1) {
        if (!inSeg) {
          inSeg = true;
          segStart = gx0 + i2;
        }
      } else if (inSeg) {
        var endX = gx0 + i2 - 1;
        if (endX - segStart >= 1) rawSegs.push({ x0: segStart, x1: endX });
        inSeg = false;
      }
    }
    if (inSeg && gx1 - segStart >= 1) rawSegs.push({ x0: segStart, x1: gx1 });

    // Tight vertical bounds per segment
    var segs = [];
    for (var si = 0; si < rawSegs.length; si++) {
      var s = rawSegs[si];
      var tY0 = gy1;
      var tY1 = gy0;
      var whitePx = 0;
      for (var y2 = gy0; y2 <= gy1; y2++) {
        for (var x2 = s.x0; x2 <= s.x1; x2++) {
          var idx2 = (y2 * width + x2) * 4;
          if (isWhiteGlyphPixel(data[idx2], data[idx2 + 1], data[idx2 + 2])) {
            whitePx++;
            if (y2 < tY0) tY0 = y2;
            if (y2 > tY1) tY1 = y2;
          }
        }
      }
      if (tY1 - tY0 + 1 >= Math.max(4, Math.floor(rh * 0.22)) && whitePx >= 4) {
        segs.push({ x0: s.x0, x1: s.x1, y0: tY0, y1: tY1 });
      }
    }
    return segs;
  }

  function recognizeRegionNumber2to12(data, width, height, x0, x1, y0, y1, allowLetters) {
    var segs = findGlyphSegments(data, width, height, x0, x1, y0, y1, 0.15);
    if (segs.length === 0) return { number: null, letter: null, confidence: 0 };

    // Keep up to 2 tallest/central segments if noise at edges
    if (segs.length > 2) {
      segs = segs
        .slice()
        .sort(function (a, b) {
          return (b.y1 - b.y0) - (a.y1 - a.y0);
        })
        .slice(0, 2)
        .sort(function (a, b) {
          return a.x0 - b.x0;
        });
    }

    if (segs.length === 1) {
      var s = segs[0];
      var gw = s.x1 - s.x0 + 1;
      var gh = s.y1 - s.y0 + 1;
      if (gw >= gh * 0.95) {
        var midX = Math.floor((s.x0 + s.x1) / 2);
        var d1 = scoreGlyphPatch(data, width, s.x0, s.y0, midX, s.y1, ['1']);
        var d2 = scoreGlyphPatch(data, width, midX + 1, s.y0, s.x1, s.y1, ['0', '1', '2']);
        var combined = Number(d1.ch + d2.ch);
        if (combined >= 10 && combined <= 12 && d1.score >= 0.42 && d2.score >= 0.42) {
          return { number: combined, letter: null, confidence: (d1.score + d2.score) / 2 };
        }
      }
      var keys = allowLetters
        ? ['P', 'B', 'T', '2', '3', '4', '5', '6', '7', '8', '9']
        : ['2', '3', '4', '5', '6', '7', '8', '9'];
      var match = scoreGlyphPatch(data, width, s.x0, s.y0, s.x1, s.y1, keys);
      if (match.score >= 0.46) {
        if (match.ch === 'P' || match.ch === 'B' || match.ch === 'T') {
          return { number: null, letter: match.ch, confidence: match.score };
        }
        var n = Number(match.ch);
        if (n >= 2 && n <= 9) {
          return { number: n, letter: null, confidence: match.score };
        }
      }
      return { number: null, letter: null, confidence: Math.max(0, match.score) };
    }

    // Two segments -> likely 10, 11, or 12
    var leftMatch = scoreGlyphPatch(data, width, segs[0].x0, segs[0].y0, segs[0].x1, segs[0].y1, ['1']);
    var rightMatch = scoreGlyphPatch(
      data,
      width,
      segs[1].x0,
      segs[1].y0,
      segs[1].x1,
      segs[1].y1,
      ['0', '1', '2']
    );
    var twoDigit = Number(leftMatch.ch + rightMatch.ch);
    if (twoDigit >= 10 && twoDigit <= 12 && leftMatch.score >= 0.42 && rightMatch.score >= 0.42) {
      return {
        number: twoDigit,
        letter: null,
        confidence: (leftMatch.score + rightMatch.score) / 2,
      };
    }

    // Fallback to strongest single segment
    var bestSingle = null;
    for (var i = 0; i < segs.length; i++) {
      var cand = scoreGlyphPatch(
        data,
        width,
        segs[i].x0,
        segs[i].y0,
        segs[i].x1,
        segs[i].y1,
        ['2', '3', '4', '5', '6', '7', '8', '9']
      );
      if (!bestSingle || cand.score > bestSingle.score) bestSingle = cand;
    }
    if (bestSingle && bestSingle.score >= 0.5) {
      return { number: Number(bestSingle.ch), letter: null, confidence: bestSingle.score };
    }
    return { number: null, letter: null, confidence: 0 };
  }

  /**
   * LEITOR 1: GRÁFICO DOS NÚMEROS (Bead Plate de 6 linhas — Azul/Vermelho/Amarelo + 2..12)
   */
  function scanReader1BeadPlate(data, width, height, domItems) {
    if (Array.isArray(domItems) && domItems.length >= 4) {
      return {
        items: domItems,
        confidence: 0.94,
        source: 'dom',
        dubious: false,
      };
    }
    if (!data || width < 40 || height < 24) {
      return { items: [], confidence: 0, source: 'pixel', dubious: true };
    }

    var step = Math.max(1, Math.floor(Math.min(width, height) / 90));
    var anchorMinX = width;
    var anchorMaxX = -1;
    var anchorMinY = height;
    var anchorMaxY = -1;
    var anchorCount = 0;

    for (var y = 0; y < height; y += step) {
      for (var x = 0; x < width; x += step) {
        var idx = (y * width + x) * 4;
        var out = classifyBacBoPixelHsv(data[idx], data[idx + 1], data[idx + 2]);
        if (out === 'P' || out === 'B') {
          anchorCount++;
          if (x < anchorMinX) anchorMinX = x;
          if (x > anchorMaxX) anchorMaxX = x;
          if (y < anchorMinY) anchorMinY = y;
          if (y > anchorMaxY) anchorMaxY = y;
        }
      }
    }

    var gridTop = 0;
    var gridBottom = height - 1;
    var scanLeft = 0;
    var scanRight = width - 1;

    if (anchorCount >= 8 && anchorMaxY > anchorMinY + 12 && anchorMaxX > anchorMinX + 12) {
      var spanY = anchorMaxY - anchorMinY;
      var padY = Math.max(2, Math.round(spanY * 0.045));
      gridTop = Math.max(0, anchorMinY - padY);
      gridBottom = Math.min(height - 1, anchorMaxY + padY);
      var estRowH = Math.max(8, Math.floor((gridBottom - gridTop) / 6));
      scanLeft = Math.max(0, anchorMinX - Math.round(estRowH * 0.25));
      scanRight = Math.min(width - 1, anchorMaxX + Math.round(estRowH * 1.15));
    }

    var gridH = gridBottom - gridTop + 1;
    var rows = gridH >= 48 ? 6 : 1;
    var rowH = gridH / rows;
    var colStep = Math.max(1, Math.round(rowH / 12));
    var yStep = Math.max(1, Math.round(rowH / 10));

    var xBins = Math.max(1, Math.floor((scanRight - scanLeft) / colStep) + 1);
    var colHits = new Array(xBins).fill(0);
    var yRowsChecked = 0;

    var yStartScan = gridTop + Math.max(1, Math.round(rowH * 0.12));
    var yEndScan = gridBottom - Math.round(rowH * 0.12);
    for (var y2 = yStartScan; y2 <= yEndScan; y2 += yStep) {
      yRowsChecked++;
      for (var bi = 0; bi < xBins; bi++) {
        var x2 = Math.min(scanRight, scanLeft + bi * colStep);
        var idx2 = (y2 * width + x2) * 4;
        if (classifyBacBoPixelHsv(data[idx2], data[idx2 + 1], data[idx2 + 2])) {
          colHits[bi]++;
        }
      }
    }
    if (yRowsChecked < 3) {
      return { items: [], confidence: 0, source: 'pixel', dubious: true };
    }

    var minColBinHits = Math.max(2, Math.floor(yRowsChecked / 7));
    var rawBands = [];
    var inBand = false;
    var bandStart = scanLeft;

    for (var bi2 = 0; bi2 < xBins; bi2++) {
      var x3 = Math.min(scanRight, scanLeft + bi2 * colStep);
      if (colHits[bi2] >= minColBinHits) {
        if (!inBand) {
          inBand = true;
          bandStart = x3;
        }
      } else if (inBand) {
        if (x3 - bandStart >= Math.max(4, rowH * 0.35)) {
          rawBands.push({ xStart: bandStart, xEnd: x3 });
        }
        inBand = false;
      }
    }
    if (inBand && scanRight - bandStart >= Math.max(4, rowH * 0.35)) {
      rawBands.push({ xStart: bandStart, xEnd: scanRight });
    }

    var colIntervals = [];
    for (var ri = 0; ri < rawBands.length; ri++) {
      var band = rawBands[ri];
      var bw = band.xEnd - band.xStart;
      if (band.xStart <= 2 && bw < rowH * 0.45) continue;
      var subCols =
        bw < rowH * 1.45 ? 1 : Math.max(1, Math.round(bw / Math.max(6, rowH * 0.98)));
      var subW = bw / subCols;
      for (var sc = 0; sc < subCols; sc++) {
        var c0 = Math.round(band.xStart + sc * subW);
        var c1 = Math.round(band.xStart + (sc + 1) * subW);
        if (c1 - c0 >= 4) colIntervals.push({ xStart: c0, xEnd: c1 });
      }
    }

    var items = [];
    var confSum = 0;
    for (var ci = 0; ci < colIntervals.length; ci++) {
      var col = colIntervals[ci];
      var marginX = Math.max(1, Math.floor((col.xEnd - col.xStart) / 6));
      var x0 = Math.max(0, col.xStart + marginX);
      var x1 = Math.min(width - 1, col.xEnd - marginX);
      if (x1 <= x0) continue;

      var cxCol = Math.floor((x0 + x1) / 2);
      var whiteBgSamples = 0;
      var colPbCount = 0;
      for (var yb = gridTop; yb <= gridBottom; yb += Math.max(1, Math.floor(rowH / 6))) {
        var idxB = (yb * width + cxCol) * 4;
        if (isWhiteGridBackgroundPixel(data[idxB], data[idxB + 1], data[idxB + 2])) {
          whiteBgSamples++;
        }
        var oB = classifyBacBoPixelHsv(data[idxB], data[idxB + 1], data[idxB + 2]);
        if (oB === 'P' || oB === 'B') colPbCount++;
      }
      if (colPbCount === 0 && whiteBgSamples < 2) continue;

      for (var r = 0; r < rows; r++) {
        var y0 = Math.max(0, Math.round(gridTop + r * rowH + rowH * 0.14));
        var y1 = Math.min(height - 1, Math.round(gridTop + (r + 1) * rowH - rowH * 0.14));
        if (y1 <= y0) continue;

        var votesP = 0;
        var votesB = 0;
        var votesT = 0;
        var totalSamples = 0;
        var sx = Math.max(1, Math.floor((x1 - x0) / 4));
        var sy = Math.max(1, Math.floor((y1 - y0) / 4));

        for (var yy = y0; yy <= y1; yy += sy) {
          for (var xx = x0; xx <= x1; xx += sx) {
            totalSamples++;
            var idxC = (yy * width + xx) * 4;
            var outC = classifyBacBoPixelHsv(data[idxC], data[idxC + 1], data[idxC + 2]);
            if (!outC && whiteBgSamples >= 2) {
              var hsvC = rgbToHsv(data[idxC], data[idxC + 1], data[idxC + 2]);
              if (hsvC[0] >= 20 && hsvC[0] <= 64 && hsvC[1] >= 0.36 && hsvC[2] >= 0.5) {
                outC = 'T';
              }
            }
            if (outC === 'P') votesP++;
            else if (outC === 'B') votesB++;
            else if (outC === 'T') votesT++;
          }
        }

        var best = Math.max(votesP, votesB, votesT);
        if (totalSamples >= 4 && best >= Math.max(3, Math.floor(totalSamples * 0.2))) {
          var outcome = votesP === best ? 'P' : votesT === best ? 'T' : 'B';
          var rec = recognizeRegionNumber2to12(data, width, height, x0, x1, y0, y1, true);
          items.push({
            outcome: outcome,
            total: rec.number,
          });
          confSum += best / totalSamples;
        }
      }
    }

    var avgConf = items.length > 0 ? Math.min(1, confSum / items.length + 0.15) : 0;
    return {
      items: items,
      confidence: Number(avgConf.toFixed(2)),
      source: 'pixel',
      dubious: items.length === 0 || avgConf < 0.45,
    };
  }

  /**
   * LEITOR 2: GRÁFICO DE SEQUÊNCIAS (Big Road oca + alternâncias e repetições)
   */
  function scanReader2Sequences(data, width, height, domSeq) {
    var seq = [];
    if (Array.isArray(domSeq) && domSeq.length >= 2) {
      seq = domSeq.slice();
    } else if (data && width >= 40 && height >= 24) {
      var rows = 6;
      var topZone = Math.floor(height * 0.65); // Top Big Road area above small derived roads
      var rowH = Math.max(4, topZone / rows);
      var colW = Math.max(4, Math.round(rowH));
      var numCols = Math.max(1, Math.floor(width / colW));

      for (var c = 0; c < numCols; c++) {
        var cx0 = Math.floor(c * colW + 1);
        var cx1 = Math.min(width - 1, Math.floor((c + 1) * colW - 1));
        if (cx1 <= cx0) continue;

        var colSides = [];
        for (var r = 0; r < rows; r++) {
          var ry0 = Math.floor(r * rowH + 1);
          var ry1 = Math.min(topZone - 1, Math.floor((r + 1) * rowH - 1));
          if (ry1 <= ry0) continue;
          var pVotes = 0;
          var bVotes = 0;
          for (var yy = ry0; yy <= ry1; yy += Math.max(1, Math.floor((ry1 - ry0) / 4))) {
            for (var xx = cx0; xx <= cx1; xx += Math.max(1, Math.floor((cx1 - cx0) / 4))) {
              var idx = (yy * width + xx) * 4;
              var out = classifyBacBoPixelHsv(data[idx], data[idx + 1], data[idx + 2]);
              if (out === 'P') pVotes++;
              else if (out === 'B') bVotes++;
            }
          }
          if (pVotes >= 2 || bVotes >= 2) {
            colSides.push(pVotes >= bVotes ? 'P' : 'B');
          }
        }
        if (colSides.length > 0) {
          for (var k = 0; k < colSides.length; k++) {
            seq.push(colSides[k]);
          }
        }
      }
    }

    if (seq.length === 0) {
      return {
        roadLength: 0,
        lastRunSide: null,
        lastRunLength: 0,
        alternatingCount: 0,
        summary: 'Sem sequências detetadas no Leitor 2',
      };
    }

    var lastSide = seq[seq.length - 1];
    var runLen = 0;
    for (var i = seq.length - 1; i >= 0 && seq[i] === lastSide; i--) {
      runLen++;
    }
    var altCount = 1;
    for (var j = seq.length - 1; j >= 1; j--) {
      if (seq[j] !== seq[j - 1]) altCount++;
      else break;
    }

    var summary =
      runLen >= 3
        ? 'Repetição (' + runLen + 'x ' + (lastSide === 'P' ? 'Azul' : 'Vermelho') + ')'
        : altCount >= 3
        ? 'Alternância (' + altCount + ' trocas)'
        : 'Fluxo misto (' + seq.length + ' marcas)';

    return {
      roadLength: seq.length,
      lastRunSide: lastSide,
      lastRunLength: runLen,
      alternatingCount: altCount,
      summary: summary,
    };
  }

  /**
   * LEITOR 3: RESULTADO DA RODADA (Pontuação Jogador vs Banca + vencedor + estado)
   */
  function scanReader3RoundResult(data, width, height, domHint) {
    // 1. Prioridade para leitura DOM exata se disponível no quadro
    if (
      domHint &&
      typeof domHint.playerTotal === 'number' &&
      domHint.playerTotal >= 2 &&
      domHint.playerTotal <= 12 &&
      typeof domHint.bankerTotal === 'number' &&
      domHint.bankerTotal >= 2 &&
      domHint.bankerTotal <= 12
    ) {
      var pDom = domHint.playerTotal;
      var bDom = domHint.bankerTotal;
      var outDom = pDom > bDom ? 'P' : bDom > pDom ? 'B' : 'T';
      return {
        state: 'DETECTED',
        playerTotal: pDom,
        bankerTotal: bDom,
        outcome: outDom,
        winningTotal: outDom === 'P' ? pDom : outDom === 'B' ? bDom : pDom,
        confidence: 0.96,
        dubious: false,
        dubiousReason: null,
        source: 'dom',
      };
    }

    if (!data || width < 40 || height < 20) {
      return {
        state: 'EMPTY',
        playerTotal: null,
        bankerTotal: null,
        outcome: null,
        winningTotal: null,
        confidence: 0,
        dubious: false,
        dubiousReason: null,
        source: 'pixel',
      };
    }

    // Divide Leitor 3 em metade esquerda (Jogador / Azul) e metade direita (Banca / Vermelho)
    var midX = Math.floor(width / 2);
    var leftZone = {
      x0: Math.floor(width * 0.04),
      x1: Math.max(8, Math.floor(midX - width * 0.08)),
      y0: Math.floor(height * 0.08),
      y1: Math.floor(height * 0.78),
    };
    var rightZone = {
      x0: Math.min(width - 8, Math.floor(midX + width * 0.08)),
      x1: Math.floor(width * 0.96),
      y0: Math.floor(height * 0.08),
      y1: Math.floor(height * 0.78),
    };

    var pRec = recognizeRegionNumber2to12(
      data,
      width,
      height,
      leftZone.x0,
      leftZone.x1,
      leftZone.y0,
      leftZone.y1,
      false
    );
    var bRec = recognizeRegionNumber2to12(
      data,
      width,
      height,
      rightZone.x0,
      rightZone.x1,
      rightZone.y0,
      rightZone.y1,
      false
    );

    if (pRec.number === null && bRec.number === null) {
      return {
        state: 'EMPTY',
        playerTotal: null,
        bankerTotal: null,
        outcome: null,
        winningTotal: null,
        confidence: 0,
        dubious: false,
        dubiousReason: null,
        source: 'pixel',
      };
    }

    if (pRec.number === null || bRec.number === null) {
      return {
        state: 'DETECTED',
        playerTotal: pRec.number,
        bankerTotal: bRec.number,
        outcome: null,
        winningTotal: pRec.number ?? bRec.number,
        confidence: Number(Math.max(pRec.confidence, bRec.confidence).toFixed(2)),
        dubious: true,
        dubiousReason: 'Apenas um dos lados do placar foi lido com clareza.',
        source: 'pixel',
      };
    }

    var outcome =
      pRec.number > bRec.number ? 'P' : bRec.number > pRec.number ? 'B' : 'T';
    var winningTotal =
      outcome === 'P' ? pRec.number : outcome === 'B' ? bRec.number : pRec.number;
    var minConf = Math.min(pRec.confidence, bRec.confidence);
    var dubious = minConf < 0.54;

    return {
      state: 'DETECTED',
      playerTotal: pRec.number,
      bankerTotal: bRec.number,
      outcome: outcome,
      winningTotal: winningTotal,
      confidence: Number(minConf.toFixed(2)),
      dubious: dubious,
      dubiousReason: dubious
        ? 'Confiança visual baixa nos dígitos do placar (' + Math.round(minConf * 100) + '%).'
        : null,
      source: 'pixel',
    };
  }

  var api = {
    rgbToHsv: rgbToHsv,
    classifyBacBoPixelHsv: classifyBacBoPixelHsv,
    scanReader1BeadPlate: scanReader1BeadPlate,
    scanReader2Sequences: scanReader2Sequences,
    scanReader3RoundResult: scanReader3RoundResult,
    recognizeRegionNumber2to12: recognizeRegionNumber2to12,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.__RoletaVisionPixelEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
