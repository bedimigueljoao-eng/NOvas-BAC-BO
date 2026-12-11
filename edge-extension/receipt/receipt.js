'use strict';

document.addEventListener('DOMContentLoaded', function () {
  var filterSelect = document.getElementById('filterSelect');
  var searchInput = document.getElementById('searchInput');
  var btnRefresh = document.getElementById('btnRefresh');
  var btnExportTxt = document.getElementById('btnExportTxt');
  var btnPrint = document.getElementById('btnPrint');
  var btnClear = document.getElementById('btnClear');

  var statAdherence = document.getElementById('statAdherence');
  var statAdherenceSub = document.getElementById('statAdherenceSub');
  var statFiltered = document.getElementById('statFiltered');
  var statSourceSplit = document.getElementById('statSourceSplit');
  var statAccuracy = document.getElementById('statAccuracy');
  var statHitMiss = document.getElementById('statHitMiss');
  var statReader3 = document.getElementById('statReader3');
  var statReader3Sub = document.getElementById('statReader3Sub');
  var sheetFilterLabel = document.getElementById('sheetFilterLabel');
  var sheetTimestamp = document.getElementById('sheetTimestamp');
  var tbody = document.getElementById('receiptRows');
  var emptyMsg = document.getElementById('emptyMsg');

  var allEntries = [];
  var currentSummary = null;

  var params = new URLSearchParams(window.location.search);
  var initFilter = params.get('filter');
  if (
    initFilter === 'all' ||
    initFilter === 'predictions' ||
    initFilter === 'hits' ||
    initFilter === 'misses' ||
    initFilter === 'adherence_issues' ||
    initFilter === 'manual'
  ) {
    filterSelect.value = initFilter;
  }

  function formatOutcomeLabel(out) {
    if (out === 'P') return 'Jogador (Azul)';
    if (out === 'B') return 'Banca (Vermelho)';
    if (out === 'T') return 'Empate (Amarelo)';
    return '—';
  }

  function formatTime(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('pt-PT', { hour12: false });
  }

  function formatFilterName(val) {
    if (val === 'predictions') return 'Apenas Previsões Avaliadas';
    if (val === 'hits') return 'Apenas Acertos (CERTO)';
    if (val === 'misses') return 'Apenas Erros (ERRADO)';
    if (val === 'adherence_issues') return 'Leituras Duvidosas / Corrigidas';
    if (val === 'manual') return 'Lançamentos Manuais';
    return 'Todas as Leituras';
  }

  function applyFilter() {
    var mode = filterSelect.value;
    var q = (searchInput.value || '').trim().toLowerCase();

    var filtered = allEntries.filter(function (item) {
      if (mode === 'predictions' && item.evaluation !== 'HIT' && item.evaluation !== 'MISS') {
        return false;
      }
      if (mode === 'hits' && item.evaluation !== 'HIT') return false;
      if (mode === 'misses' && item.evaluation !== 'MISS') return false;
      if (mode === 'adherence_issues' && !item.dubious && !item.corrected) return false;
      if (mode === 'manual' && item.sourceMode !== 'manual') return false;

      if (q) {
        var hay = [
          '#' + item.seq,
          item.playerTotal + 'x' + item.bankerTotal,
          item.playerTotal + '×' + item.bankerTotal,
          formatOutcomeLabel(item.outcome),
          item.predictionBefore ? item.predictionBefore.recommendedLabel || '' : '',
          item.evaluation === 'HIT' ? 'certo' : item.evaluation === 'MISS' ? 'errado' : '',
          item.corrected ? 'corrigida' : '',
          item.correctionNote || '',
        ]
          .join(' ')
          .toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    renderAll(filtered, mode);
    return filtered;
  }

  function renderAll(filtered, mode) {
    var sum = currentSummary || {
      adherencePct: 100,
      confirmedCount: 0,
      correctedCount: 0,
      dubiousCount: 0,
      domCount: 0,
      pixelCount: 0,
      avgConfPct: 0,
    };

    var autoF = 0;
    var manualF = 0;
    var evalF = 0;
    var hitsF = 0;
    var missesF = 0;
    for (var i = 0; i < filtered.length; i++) {
      if (filtered[i].sourceMode === 'manual') manualF++;
      else autoF++;
      if (filtered[i].evaluation === 'HIT') {
        evalF++;
        hitsF++;
      } else if (filtered[i].evaluation === 'MISS') {
        evalF++;
        missesF++;
      }
    }
    var accF = evalF > 0 ? ((hitsF / evalF) * 100).toFixed(1) : '0.0';

    statAdherence.textContent = Number(sum.adherencePct || 0).toFixed(1) + '%';
    statAdherenceSub.textContent =
      sum.confirmedCount + ' confirmadas · ' + sum.correctedCount + ' corrigidas';
    statFiltered.textContent = String(filtered.length);
    statSourceSplit.textContent = 'Auto: ' + autoF + ' · Manual: ' + manualF;
    statAccuracy.textContent = accF + '%';
    statHitMiss.textContent = hitsF + ' certos · ' + missesF + ' errados';
    statReader3.textContent = sum.avgConfPct > 0 ? sum.avgConfPct + '%' : 'DOM/Manual';
    statReader3Sub.textContent = 'DOM: ' + sum.domCount + ' · Pixel: ' + sum.pixelCount;

    sheetFilterLabel.textContent = 'Filtro: ' + formatFilterName(mode);
    sheetTimestamp.textContent = 'Emitido em ' + new Date().toLocaleString('pt-PT', { hour12: false });

    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);

    if (filtered.length === 0) {
      emptyMsg.style.display = 'block';
      return;
    }
    emptyMsg.style.display = 'none';

    for (var r = filtered.length - 1; r >= 0; r--) {
      var item = filtered[r];
      var tr = document.createElement('tr');

      var tdSeq = document.createElement('td');
      tdSeq.className = 'mono';
      tdSeq.textContent = '#' + item.seq;
      tr.appendChild(tdSeq);

      var tdTime = document.createElement('td');
      tdTime.className = 'mono';
      tdTime.textContent = formatTime(item.timestamp);
      tr.appendChild(tdTime);

      var tdScore = document.createElement('td');
      tdScore.className = 'mono';
      var pTxt = item.playerTotal !== null ? item.playerTotal : '—';
      var bTxt = item.bankerTotal !== null ? item.bankerTotal : '—';
      tdScore.textContent = 'J ' + pTxt + ' × B ' + bTxt;
      if (item.corrected && item.originalReading) {
        var orig = document.createElement('span');
        orig.className = 'orig-note';
        orig.textContent =
          'Original: J ' +
          (item.originalReading.playerTotal !== null ? item.originalReading.playerTotal : '—') +
          ' × B ' +
          (item.originalReading.bankerTotal !== null ? item.originalReading.bankerTotal : '—');
        tdScore.appendChild(orig);
      }
      tr.appendChild(tdScore);

      var tdWin = document.createElement('td');
      tdWin.textContent = formatOutcomeLabel(item.outcome);
      tr.appendChild(tdWin);

      var tdPred = document.createElement('td');
      if (item.predictionBefore && item.predictionBefore.entryDecision === 'PODES_APOSTAR') {
        tdPred.textContent =
          (item.predictionBefore.recommendedLabel || item.predictionBefore.recommendedBet) +
          ' (' +
          Number(item.predictionBefore.realisticProbPct || 0).toFixed(1) +
          '%)';
      } else {
        tdPred.textContent = 'NÃO APOSTAR';
      }
      tr.appendChild(tdPred);

      var tdEval = document.createElement('td');
      var badge = document.createElement('span');
      if (item.evaluation === 'HIT') {
        badge.className = 'tag tag-hit';
        badge.textContent = 'CERTO';
      } else if (item.evaluation === 'MISS') {
        badge.className = 'tag tag-miss';
        badge.textContent = 'ERRADO';
      } else {
        badge.className = 'tag tag-wait';
        badge.textContent = 'Sem Entrada';
      }
      tdEval.appendChild(badge);
      tr.appendChild(tdEval);

      var tdOrigin = document.createElement('td');
      var origTag = document.createElement('span');
      if (item.corrected) {
        origTag.className = 'tag tag-warn';
        origTag.textContent = 'Corrigida';
      } else if (item.dubious) {
        origTag.className = 'tag tag-warn';
        origTag.textContent = 'Duvidosa Confirmada';
      } else if (item.sourceMode === 'manual') {
        origTag.className = 'tag tag-wait';
        origTag.textContent = 'Manual';
      } else {
        origTag.className = 'tag tag-hit';
        origTag.textContent = 'Leitor OK';
      }
      tdOrigin.appendChild(origTag);

      var diag = item.readerDiagnostics || {};
      var detail = document.createElement('span');
      detail.className = 'orig-note';
      detail.textContent =
        (diag.reader3Source ? 'L3:' + diag.reader3Source.toUpperCase() : item.sourceMode) +
        (diag.reader1Count ? ' · L1:' + diag.reader1Count : '') +
        (item.correctionNote ? ' · ' + item.correctionNote : '');
      tdOrigin.appendChild(detail);
      tr.appendChild(tdOrigin);

      tbody.appendChild(tr);
    }
  }

  function loadLog() {
    chrome.runtime.sendMessage({ type: 'GET_EXTENSION_LOG' }, function (resp) {
      if (!resp || !resp.ok) return;
      allEntries = Array.isArray(resp.entries) ? resp.entries : [];
      currentSummary = resp.summary || null;
      applyFilter();
    });
  }

  filterSelect.addEventListener('change', applyFilter);
  searchInput.addEventListener('input', applyFilter);
  btnRefresh.addEventListener('click', loadLog);
  btnPrint.addEventListener('click', function () {
    window.print();
  });

  btnExportTxt.addEventListener('click', function () {
    var filtered = applyFilter();
    var lines = [
      'ROLETAVISION BAC BO — COMPROVANTE DA EXTENSAO EDGE',
      'Emitido em: ' + new Date().toLocaleString('pt-PT', { hour12: false }),
      'Filtro: ' + formatFilterName(filterSelect.value),
      'Adesao dos Leitores: ' + statAdherence.textContent + ' (' + statAdherenceSub.textContent + ')',
      'Conferencia de Previsoes: ' + statAccuracy.textContent + ' (' + statHitMiss.textContent + ')',
      '------------------------------------------------------------------------',
    ];
    for (var i = 0; i < filtered.length; i++) {
      var it = filtered[i];
      var pT = it.playerTotal !== null ? it.playerTotal : '-';
      var bT = it.bankerTotal !== null ? it.bankerTotal : '-';
      var pred =
        it.predictionBefore && it.predictionBefore.entryDecision === 'PODES_APOSTAR'
          ? it.predictionBefore.recommendedLabel || it.predictionBefore.recommendedBet
          : 'NAO APOSTAR';
      var ev = it.evaluation === 'HIT' ? 'CERTO' : it.evaluation === 'MISS' ? 'ERRADO' : 'SEM ENTRADA';
      lines.push(
        '#' +
          it.seq +
          ' | ' +
          formatTime(it.timestamp) +
          ' | J ' +
          pT +
          ' x B ' +
          bT +
          ' (' +
          formatOutcomeLabel(it.outcome) +
          ') | Prev: ' +
          pred +
          ' | ' +
          ev +
          (it.corrected ? ' [CORRIGIDA]' : '')
      );
    }
    var blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'RoletaVision_Comprovantes_Edge_' + new Date().toISOString().slice(0, 10) + '.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  });

  btnClear.addEventListener('click', function () {
    chrome.runtime.sendMessage({ type: 'CLEAR_EXTENSION_LOG' }, function (resp) {
      if (resp && resp.ok) {
        allEntries = [];
        currentSummary = resp.summary || null;
        applyFilter();
      }
    });
  });

  loadLog();
});
