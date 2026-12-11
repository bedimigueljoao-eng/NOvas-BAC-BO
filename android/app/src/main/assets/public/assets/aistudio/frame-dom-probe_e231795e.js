(function () {
  'use strict';

  function extractScoreDomCandidates() {
    var nums = [];
    var walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
    var node;
    var count = 0;
    while ((node = walker.nextNode()) && count < 600) {
      count++;
      var txt = (node.nodeValue || '').trim();
      if (!/^(?:[2-9]|1[0-2])$/.test(txt)) continue;
      var parent = node.parentElement;
      if (!parent) continue;
      var rect = parent.getBoundingClientRect();
      if (rect.width < 6 || rect.height < 6 || rect.width > 180 || rect.height > 140) continue;
      var style = window.getComputedStyle(parent);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
      nums.push({
        value: Number(txt),
        cx: rect.left + rect.width / 2,
        cy: rect.top + rect.height / 2,
        fontSize: parseFloat(style.fontSize) || 12,
      });
    }

    if (nums.length < 2) return null;
    var vw = window.innerWidth || 1280;
    var vh = window.innerHeight || 720;

    // Look for a symmetrical bottom-center pair: one left of center (Jogador), one right of center (Banca)
    var bottomNums = nums.filter(function (n) {
      return n.cy >= vh * 0.52 && n.cy <= vh * 0.96 && n.fontSize >= 15;
    });
    if (bottomNums.length < 2) return null;

    var leftCands = bottomNums.filter(function (n) {
      return n.cx >= vw * 0.25 && n.cx <= vw * 0.49;
    });
    var rightCands = bottomNums.filter(function (n) {
      return n.cx >= vw * 0.51 && n.cx <= vw * 0.75;
    });
    if (leftCands.length === 0 || rightCands.length === 0) return null;

    // Pick closest Y-aligned pair with largest font size
    var bestPair = null;
    for (var i = 0; i < leftCands.length; i++) {
      for (var j = 0; j < rightCands.length; j++) {
        var l = leftCands[i];
        var r = rightCands[j];
        if (Math.abs(l.cy - r.cy) > 36) continue;
        var score = l.fontSize + r.fontSize - Math.abs(l.cy - r.cy);
        if (!bestPair || score > bestPair.score) {
          bestPair = { playerTotal: l.value, bankerTotal: r.value, score: score };
        }
      }
    }
    return bestPair ? { playerTotal: bestPair.playerTotal, bankerTotal: bestPair.bankerTotal } : null;
  }

  chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
    if (!msg || msg.type !== 'PROBE_FRAME_DOM') return;
    try {
      var scores = extractScoreDomCandidates();
      if (scores) {
        sendResponse({ ok: true, isTop: window === window.top, scores: scores });
        return true;
      }
    } catch (_e) {
      // ignore frame error
    }
    return false;
  });
})();
