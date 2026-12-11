'use strict';

var DEFAULT_READERS_RECTS = {
  reader1: { leftPct: 14.5, topPct: 75.5, widthPct: 21.5, heightPct: 14.5 },
  reader2: { leftPct: 53.0, topPct: 75.5, widthPct: 23.5, heightPct: 14.5 },
  reader3: { leftPct: 36.2, topPct: 75.5, widthPct: 16.6, heightPct: 14.5 },
};

var DEFAULT_CONFIG = {
  appUrl: 'http://localhost:3000',
  bridgeToken: '',
  autoMode: true,
  overlayVisible: true,
  readersVisible: true,
  readersLocked: false,
  readersRects: DEFAULT_READERS_RECTS,
  panelPos: { rightPx: 18, topPx: 84 },
};

var lastCaptureAt = 0;
var cachedAppSnapshot = null;

function getConfig() {
  return new Promise(function (resolve) {
    chrome.storage.local.get(['rvBridgeConfig'], function (res) {
      var stored = res && res.rvBridgeConfig ? res.rvBridgeConfig : {};
      resolve({
        appUrl: (stored.appUrl || DEFAULT_CONFIG.appUrl).replace(/\/+$/, ''),
        bridgeToken: stored.bridgeToken || '',
        autoMode: typeof stored.autoMode === 'boolean' ? stored.autoMode : true,
        overlayVisible: typeof stored.overlayVisible === 'boolean' ? stored.overlayVisible : true,
        readersVisible: typeof stored.readersVisible === 'boolean' ? stored.readersVisible : true,
        readersLocked: typeof stored.readersLocked === 'boolean' ? stored.readersLocked : false,
        readersRects: stored.readersRects || DEFAULT_READERS_RECTS,
        panelPos: stored.panelPos || DEFAULT_CONFIG.panelPos,
      });
    });
  });
}

function saveConfigPatch(patch) {
  return getConfig().then(function (curr) {
    var next = Object.assign({}, curr, patch);
    if (patch && patch.readersRects) {
      next.readersRects = Object.assign({}, curr.readersRects, patch.readersRects);
    }
    return new Promise(function (resolve) {
      chrome.storage.local.set({ rvBridgeConfig: next }, function () {
        resolve(next);
      });
    });
  });
}

function getExtensionLog() {
  return new Promise(function (resolve) {
    chrome.storage.local.get(['rvExtensionLog'], function (res) {
      var list = res && Array.isArray(res.rvExtensionLog) ? res.rvExtensionLog : [];
      resolve(list);
    });
  });
}

function saveExtensionLog(entries) {
  var bounded = entries.slice(-300);
  return new Promise(function (resolve) {
    chrome.storage.local.set({ rvExtensionLog: bounded }, function () {
      resolve(bounded);
    });
  });
}

function didPredictionHit(recommendedBet, outcome) {
  if (!recommendedBet || recommendedBet === 'NONE' || !outcome) return null;
  if (recommendedBet === 'PT') return outcome === 'P' || outcome === 'T';
  if (recommendedBet === 'BT') return outcome === 'B' || outcome === 'T';
  return recommendedBet === outcome;
}

function evaluateEntryAgainstPrediction(pred, outcome) {
  if (!pred || pred.entryDecision !== 'PODES_APOSTAR' || !pred.recommendedBet || pred.recommendedBet === 'NONE') {
    return 'WAIT';
  }
  var hit = didPredictionHit(pred.recommendedBet, outcome);
  if (hit === true) return 'HIT';
  if (hit === false) return 'MISS';
  return 'WAIT';
}

function summarizeExtensionLog(entries) {
  var total = entries.length;
  var autoCount = 0;
  var manualCount = 0;
  var confirmedCount = 0;
  var dubiousCount = 0;
  var correctedCount = 0;
  var domCount = 0;
  var pixelCount = 0;
  var confSum = 0;
  var confN = 0;
  var evaluatedPredictions = 0;
  var hits = 0;
  var misses = 0;

  for (var i = 0; i < entries.length; i++) {
    var e = entries[i];
    if (e.sourceMode === 'manual') manualCount++;
    else autoCount++;

    if (e.corrected) correctedCount++;
    else if (e.dubious) dubiousCount++;
    else confirmedCount++;

    var diag = e.readerDiagnostics || {};
    if (diag.reader3Source === 'dom') domCount++;
    else if (diag.reader3Source === 'pixel') pixelCount++;
    if (typeof diag.reader3Confidence === 'number' && diag.reader3Confidence > 0) {
      confSum += diag.reader3Confidence;
      confN++;
    }

    if (e.evaluation === 'HIT') {
      evaluatedPredictions++;
      hits++;
    } else if (e.evaluation === 'MISS') {
      evaluatedPredictions++;
      misses++;
    }
  }

  var adherencePct =
    total > 0 ? Number((((confirmedCount) / total) * 100).toFixed(1)) : 100;
  var hitRatePct =
    evaluatedPredictions > 0 ? Number(((hits / evaluatedPredictions) * 100).toFixed(1)) : 0;
  var avgConfPct = confN > 0 ? Number(((confSum / confN) * 100).toFixed(1)) : 0;

  return {
    totalEntries: total,
    autoEntries: autoCount,
    manualEntries: manualCount,
    confirmedCount: confirmedCount,
    dubiousCount: dubiousCount,
    correctedCount: correctedCount,
    adherencePct: adherencePct,
    domCount: domCount,
    pixelCount: pixelCount,
    avgConfPct: avgConfPct,
    evaluatedPredictions: evaluatedPredictions,
    hits: hits,
    misses: misses,
    hitRatePct: hitRatePct,
  };
}

async function recordIngestIntoExtensionLog(payload, respData) {
  if (!payload || !payload.type) return;
  if (respData && respData.snapshot) {
    cachedAppSnapshot = respData.snapshot;
  }

  var log = await getExtensionLog();

  if (payload.type === 'correct_last') {
    for (var i = log.length - 1; i >= 0; i--) {
      if (log[i].type === 'live_round' || log[i].type === 'manual_round') {
        var prev = log[i];
        var orig = prev.originalReading || {
          outcome: prev.outcome,
          playerTotal: prev.playerTotal,
          bankerTotal: prev.bankerTotal,
          winningTotal: prev.winningTotal,
        };
        var nextOutcome =
          payload.outcome ||
          (typeof payload.playerTotal === 'number' && typeof payload.bankerTotal === 'number'
            ? payload.playerTotal > payload.bankerTotal
              ? 'P'
              : payload.bankerTotal > payload.playerTotal
              ? 'B'
              : 'T'
            : prev.outcome);
        var nextWin =
          typeof payload.winningTotal === 'number'
            ? payload.winningTotal
            : nextOutcome === 'P'
            ? payload.playerTotal
            : nextOutcome === 'B'
            ? payload.bankerTotal
            : payload.playerTotal;

        log[i] = Object.assign({}, prev, {
          playerTotal: typeof payload.playerTotal === 'number' ? payload.playerTotal : prev.playerTotal,
          bankerTotal: typeof payload.bankerTotal === 'number' ? payload.bankerTotal : prev.bankerTotal,
          outcome: nextOutcome,
          winningTotal: nextWin,
          corrected: true,
          correctedAt: new Date().toISOString(),
          correctionNote: payload.correctionNote || 'Correção na extensão',
          originalReading: orig,
          evaluation: evaluateEntryAgainstPrediction(prev.predictionBefore, nextOutcome),
        });
        await saveExtensionLog(log);
        return;
      }
    }
    return;
  }

  if (payload.type !== 'live_round' && payload.type !== 'manual_round') {
    return;
  }

  // Deduplicate by clientEventId inside extension audit log
  for (var j = 0; j < log.length; j++) {
    if (log[j].clientEventId === payload.clientEventId) return;
  }

  var predBefore =
    payload.predictionBefore ||
    (cachedAppSnapshot && cachedAppSnapshot.prediction ? cachedAppSnapshot.prediction : null);

  var resolvedOutcome =
    payload.outcome ||
    (typeof payload.playerTotal === 'number' && typeof payload.bankerTotal === 'number'
      ? payload.playerTotal > payload.bankerTotal
        ? 'P'
        : payload.bankerTotal > payload.playerTotal
        ? 'B'
        : 'T'
      : null);

  var entry = {
    seq: log.length > 0 ? log[log.length - 1].seq + 1 : 1,
    clientEventId: payload.clientEventId,
    type: payload.type,
    timestamp: payload.timestamp || new Date().toISOString(),
    sourceMode: payload.type === 'manual_round' ? 'manual' : 'auto',
    playerTotal: typeof payload.playerTotal === 'number' ? payload.playerTotal : null,
    bankerTotal: typeof payload.bankerTotal === 'number' ? payload.bankerTotal : null,
    outcome: resolvedOutcome,
    winningTotal: typeof payload.winningTotal === 'number' ? payload.winningTotal : null,
    dubious: Boolean(payload.dubious),
    dubiousReason: payload.dubiousReason || null,
    corrected: false,
    originalReading: null,
    readerDiagnostics: payload.readerDiagnostics || null,
    predictionBefore: predBefore
      ? {
          entryDecision: predBefore.entryDecision,
          recommendedBet: predBefore.recommendedBet,
          recommendedLabel: predBefore.recommendedLabel,
          realisticProbPct: predBefore.realisticProbPct,
          analysisDurationMs: predBefore.analysisDurationMs,
        }
      : null,
    evaluation: evaluateEntryAgainstPrediction(predBefore, resolvedOutcome),
  };

  log.push(entry);
  await saveExtensionLog(log);
}

async function callBridgeApi(path, method, body) {
  var cfg = await getConfig();
  if (!cfg.appUrl || !cfg.bridgeToken) {
    return { ok: false, status: 0, error: 'Extensão não pareada (URL ou Token ausente).' };
  }
  var url = cfg.appUrl + '/api/edge-bridge' + path;
  var opts = {
    method: method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + cfg.bridgeToken,
      'X-Bridge-Token': cfg.bridgeToken,
    },
  };
  if (body !== undefined) {
    opts.body = JSON.stringify(body);
  }
  try {
    var resp = await fetch(url, opts);
    var data = await resp.json().catch(function () {
      return {};
    });
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        error: data && data.error ? data.error : 'Erro HTTP ' + resp.status,
      };
    }
    if (data && data.snapshot) {
      cachedAppSnapshot = data.snapshot;
    }
    return { ok: true, status: resp.status, data: data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err && err.message ? err.message : 'Sem ligação à aplicação RoletaVision.',
    };
  }
}

function broadcastConfigToTabs(cfg) {
  chrome.tabs.query({}, function (tabs) {
    for (var i = 0; i < tabs.length; i++) {
      var tab = tabs[i];
      if (!tab || typeof tab.id !== 'number') continue;
      chrome.tabs.sendMessage(tab.id, { type: 'EDGE_CONFIG_UPDATED', config: cfg }).catch(function () {});
    }
  });
}

function probeDomAcrossFrames(tabId) {
  return new Promise(function (resolve) {
    var settled = false;
    var timer = setTimeout(function () {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 140);
    try {
      chrome.tabs.sendMessage(tabId, { type: 'PROBE_FRAME_DOM' }, function (resp) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (chrome.runtime.lastError || !resp || !resp.scores) {
          resolve(null);
          return;
        }
        resolve(resp.scores);
      });
    } catch (_e) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || !msg.type) return;

  if (msg.type === 'GET_BRIDGE_CONFIG') {
    getConfig().then(function (cfg) {
      sendResponse({ ok: true, config: cfg });
    });
    return true;
  }

  if (msg.type === 'SAVE_BRIDGE_CONFIG') {
    saveConfigPatch(msg.config || {}).then(function (cfg) {
      broadcastConfigToTabs(cfg);
      sendResponse({ ok: true, config: cfg });
    });
    return true;
  }

  if (msg.type === 'RESET_READERS_RECTS') {
    saveConfigPatch({ readersRects: DEFAULT_READERS_RECTS, readersVisible: true }).then(function (cfg) {
      broadcastConfigToTabs(cfg);
      sendResponse({ ok: true, config: cfg });
    });
    return true;
  }

  if (msg.type === 'CAPTURE_TAB_VIEWPORT') {
    var now = Date.now();
    if (now - lastCaptureAt < 650) {
      sendResponse({ ok: false, throttled: true });
      return;
    }
    lastCaptureAt = now;
    var winId = sender && sender.tab ? sender.tab.windowId : undefined;
    var tabId = sender && sender.tab ? sender.tab.id : undefined;

    chrome.tabs.captureVisibleTab(winId, { format: 'png' }, function (dataUrl) {
      if (chrome.runtime.lastError || !dataUrl) {
        sendResponse({
          ok: false,
          error: chrome.runtime.lastError ? chrome.runtime.lastError.message : 'Falha na captura.',
        });
        return;
      }
      if (typeof tabId === 'number') {
        probeDomAcrossFrames(tabId).then(function (domScores) {
          sendResponse({ ok: true, dataUrl: dataUrl, domScores: domScores });
        });
      } else {
        sendResponse({ ok: true, dataUrl: dataUrl, domScores: null });
      }
    });
    return true;
  }

  if (msg.type === 'BRIDGE_INGEST') {
    callBridgeApi('/ingest', 'POST', msg.payload).then(async function (result) {
      if (result && result.ok && !result.data.duplicate) {
        await recordIngestIntoExtensionLog(msg.payload, result.data);
      }
      sendResponse(result);
    });
    return true;
  }

  if (msg.type === 'BRIDGE_HEARTBEAT') {
    callBridgeApi('/heartbeat', 'POST', msg.payload).then(function (result) {
      sendResponse(result);
    });
    return true;
  }

  if (msg.type === 'BRIDGE_FETCH_STATE') {
    callBridgeApi('/state', 'GET').then(function (result) {
      sendResponse(result);
    });
    return true;
  }

  if (msg.type === 'GET_EXTENSION_LOG') {
    getExtensionLog().then(function (entries) {
      sendResponse({
        ok: true,
        entries: entries,
        summary: summarizeExtensionLog(entries),
      });
    });
    return true;
  }

  if (msg.type === 'CLEAR_EXTENSION_LOG') {
    saveExtensionLog([]).then(function () {
      sendResponse({
        ok: true,
        entries: [],
        summary: summarizeExtensionLog([]),
      });
    });
    return true;
  }

  if (msg.type === 'OPEN_RECEIPTS_PAGE') {
    var filterQuery = msg.filter ? '?filter=' + encodeURIComponent(String(msg.filter)) : '';
    var pageUrl = chrome.runtime.getURL('receipt/receipt.html' + filterQuery);
    chrome.tabs.create({ url: pageUrl }, function () {
      sendResponse({ ok: true, url: pageUrl });
    });
    return true;
  }

  if (msg.type === 'INJECT_OVERLAY_ON_TAB') {
    var targetTabId = msg.tabId;
    if (typeof targetTabId !== 'number') {
      sendResponse({ ok: false, error: 'Aba inválida.' });
      return;
    }
    chrome.scripting
      .executeScript({
        target: { tabId: targetTabId, allFrames: false },
        files: ['readers/bacboPixelEngine.js', 'content/kwanzabet-overlay.js'],
      })
      .then(function () {
        chrome.tabs
          .sendMessage(targetTabId, { type: 'SHOW_OVERLAY' })
          .catch(function () {});
        sendResponse({ ok: true });
      })
      .catch(function (err) {
        sendResponse({ ok: false, error: err && err.message ? err.message : 'Erro ao injetar.' });
      });
    return true;
  }
});
