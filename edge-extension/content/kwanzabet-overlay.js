(function () {
  'use strict';

  if (window !== window.top) return;
  if (window.__RoletaVisionOverlayMounted) {
    if (typeof window.__RoletaVisionShowOverlay === 'function') {
      window.__RoletaVisionShowOverlay();
    }
    return;
  }
  window.__RoletaVisionOverlayMounted = true;

  var Engine = window.__RoletaVisionPixelEngine;
  if (!Engine) return;

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function formatOutcomeText(out) {
    if (out === 'P') return 'Jogador (Azul)';
    if (out === 'B') return 'Banca (Vermelho)';
    if (out === 'T') return 'Empate (Amarelo)';
    return 'Aguardando';
  }

  var state = {
    config: {
      appUrl: 'http://localhost:3000',
      bridgeToken: '',
      autoMode: true,
      overlayVisible: true,
      readersVisible: true,
      readersLocked: false,
      readersRects: {
        reader1: { leftPct: 14.5, topPct: 75.5, widthPct: 21.5, heightPct: 14.5 },
        reader2: { leftPct: 53.0, topPct: 75.5, widthPct: 23.5, heightPct: 14.5 },
        reader3: { leftPct: 36.2, topPct: 75.5, widthPct: 16.6, heightPct: 14.5 },
      },
      panelPos: { rightPx: 18, topPx: 84 },
    },
    minimized: false,
    showCorrectionForm: false,
    showFilterBox: false,
    extensionFilter: 'all',
    extensionLog: { entries: [], summary: null },
    lastRead: {
      playerTotal: null,
      bankerTotal: null,
      outcome: null,
      winningTotal: null,
      statusText: 'Aguardando primeira leitura...',
      dubious: false,
      dubiousReason: null,
      plateCount: 0,
      seqSummary: '—',
    },
    appState: null,
    bridgeError: null,
    // Anti-duplicação & deteção de nova rodada
    roundClearedSinceLastCommit: true,
    lastCommittedKey: '',
    lastCommittedAt: 0,
    lastPlateCount: 0,
    lastPlateTailSig: '',
    pendingCandidateKey: '',
    pendingCandidateCount: 0,
    pendingRoundPayload: null,
    initialHistorySent: false,
    isScanning: false,
  };

  // Host Shadow DOM (isolado do CSS da Kwanzabet)
  var host = document.createElement('div');
  host.id = 'roletavision-edge-host';
  host.style.cssText = 'all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483646;';
  document.documentElement.appendChild(host);

  var shadow = host.attachShadow({ mode: 'open' });

  var styleTag = el('style');
  styleTag.textContent = [
    ':host { all: initial; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; color: #F1F5F9; }',
    '* { box-sizing: border-box; }',
    '.rv-reader { position: fixed; pointer-events: auto; border-radius: 8px; background: rgba(11, 15, 23, 0.08); transition: opacity 150ms ease; user-select: none; }',
    '.rv-reader.locked { pointer-events: none; background: transparent; }',
    '.rv-reader.hidden { display: none; }',
    '.rv-reader-1 { border: 2px dashed #3B82F6; box-shadow: inset 0 0 0 1px rgba(59,130,246,0.25); }',
    '.rv-reader-2 { border: 2px dashed #8B5CF6; box-shadow: inset 0 0 0 1px rgba(139,92,246,0.25); }',
    '.rv-reader-3 { border: 2px dashed #F59E0B; box-shadow: inset 0 0 0 1px rgba(245,158,11,0.25); }',
    '.rv-reader-bar { position: absolute; top: -22px; left: 0; display: inline-flex; align-items: center; gap: 6px; padding: 2px 8px; border-radius: 6px 6px 0 0; font-size: 10px; font-weight: 700; letter-spacing: 0.03em; color: #FFFFFF; cursor: move; white-space: nowrap; }',
    '.rv-reader-1 .rv-reader-bar { background: #1D4ED8; }',
    '.rv-reader-2 .rv-reader-bar { background: #6D28D9; }',
    '.rv-reader-3 .rv-reader-bar { background: #B45309; }',
    '.rv-reader-split { position: absolute; top: 8%; bottom: 8%; left: 50%; border-left: 1px dashed rgba(245,158,11,0.75); pointer-events: none; }',
    '.rv-reader-split-lbl { position: absolute; bottom: 2px; font-size: 9px; font-weight: 700; padding: 1px 4px; border-radius: 3px; background: rgba(11,15,23,0.78); pointer-events: none; }',
    '.rv-reader-split-l { left: 6px; color: #93C5FD; }',
    '.rv-reader-split-r { right: 6px; color: #FCA5A5; }',
    '.rv-resize { position: absolute; right: -4px; bottom: -4px; width: 14px; height: 14px; border-radius: 3px; background: #F8FAFC; border: 2px solid #0B0F17; cursor: nwse-resize; }',
    '.rv-reader.locked .rv-resize, .rv-reader.locked .rv-reader-bar { opacity: 0.72; }',
    '.rv-panel { position: fixed; width: 320px; pointer-events: auto; background: rgba(11, 15, 23, 0.94); backdrop-filter: blur(10px); border: 1px solid #1E293B; border-radius: 12px; box-shadow: 0 14px 36px rgba(0,0,0,0.55); overflow: hidden; font-size: 12px; color: #E2E8F0; }',
    '.rv-panel.hidden { display: none; }',
    '.rv-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 11px; background: #131924; border-bottom: 1px solid #1E293B; cursor: move; user-select: none; }',
    '.rv-title { font-size: 12px; font-weight: 700; color: #F8FAFC; display: flex; align-items: center; gap: 6px; }',
    '.rv-dot { width: 8px; height: 8px; border-radius: 999px; background: #10B981; flex-shrink: 0; }',
    '.rv-dot.off { background: #F59E0B; }',
    '.rv-dot.err { background: #EF4444; }',
    '.rv-head-actions { display: flex; align-items: center; gap: 4px; }',
    '.rv-btn-mini { border: 1px solid #334155; background: #0B0F17; color: #CBD5E1; border-radius: 6px; padding: 3px 7px; font-size: 10px; font-weight: 600; cursor: pointer; }',
    '.rv-btn-mini:hover { background: #1E293B; color: #FFFFFF; }',
    '.rv-btn-mini.on { border-color: rgba(16,185,129,0.6); background: rgba(16,185,129,0.18); color: #6EE7B7; }',
    '.rv-body { padding: 10px 11px; display: flex; flex-direction: column; gap: 8px; max-height: 78vh; overflow-y: auto; }',
    '.rv-card { border: 1px solid #1E293B; background: #131924; border-radius: 8px; padding: 8px 9px; display: flex; flex-direction: column; gap: 4px; }',
    '.rv-card.go { border-color: rgba(16,185,129,0.6); background: rgba(6,78,59,0.28); }',
    '.rv-card.wait { border-color: rgba(245,158,11,0.45); background: rgba(120,53,15,0.22); }',
    '.rv-card.dubious { border-color: rgba(239,68,68,0.65); background: rgba(127,29,29,0.25); }',
    '.rv-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }',
    '.rv-lbl { font-size: 10px; color: #94A3B8; text-transform: uppercase; letter-spacing: 0.04em; }',
    '.rv-val { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; font-weight: 700; color: #F8FAFC; }',
    '.rv-pred-badge { display: inline-flex; align-items: center; justify-content: center; border-radius: 6px; padding: 4px 8px; font-size: 11px; font-weight: 800; letter-spacing: 0.02em; }',
    '.rv-b-p { background: #2563EB; color: #FFFFFF; }',
    '.rv-b-b { background: #B91C1C; color: #FFFFFF; }',
    '.rv-b-t { background: #D97706; color: #FFFFFF; }',
    '.rv-b-none { background: #1E293B; color: #CBD5E1; }',
    '.rv-stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; }',
    '.rv-stat-box { border: 1px solid #1E293B; background: #0B0F17; border-radius: 6px; padding: 5px; text-align: center; }',
    '.rv-stat-n { font-family: ui-monospace, monospace; font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 700; color: #F8FAFC; }',
    '.rv-stat-k { font-size: 9px; color: #94A3B8; margin-top: 1px; }',
    '.rv-last4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; }',
    '.rv-l4-item { border: 1px solid #1E293B; background: #0B0F17; border-radius: 6px; padding: 5px 4px; text-align: center; font-family: ui-monospace, monospace; font-size: 10px; }',
    '.rv-l4-item.hit { border-color: rgba(16,185,129,0.5); background: rgba(6,78,59,0.25); color: #6EE7B7; }',
    '.rv-l4-item.miss { border-color: rgba(239,68,68,0.5); background: rgba(127,29,29,0.25); color: #FCA5A5; }',
    '.rv-actions { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; }',
    '.rv-btn { border: 1px solid #334155; background: #1E293B; color: #F8FAFC; border-radius: 6px; padding: 6px 6px; font-size: 11px; font-weight: 700; cursor: pointer; text-align: center; }',
    '.rv-btn:hover { filter: brightness(1.1); }',
    '.rv-btn-p { background: #2563EB; border-color: #60A5FA; }',
    '.rv-btn-t { background: #D97706; border-color: #FBBF24; }',
    '.rv-btn-b { background: #B91C1C; border-color: #F87171; }',
    '.rv-btn-emerald { background: #10B981; border-color: #34D399; color: #022C22; }',
    '.rv-tools { display: flex; flex-wrap: wrap; gap: 5px; }',
    '.rv-input { width: 52px; border: 1px solid #334155; background: #0B0F17; color: #F8FAFC; border-radius: 5px; padding: 3px 6px; font-family: ui-monospace, monospace; font-size: 11px; }',
    '.rv-select { flex: 1; border: 1px solid #334155; background: #0B0F17; color: #F8FAFC; border-radius: 5px; padding: 4px 6px; font-size: 10px; }',
    '.rv-log-list { display: flex; flex-direction: column; gap: 3px; max-height: 116px; overflow-y: auto; margin-top: 4px; }',
    '.rv-log-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; border: 1px solid #1E293B; background: #0B0F17; border-radius: 5px; padding: 3px 6px; font-family: ui-monospace, monospace; font-size: 10px; }',
    '.rv-note { font-size: 10px; color: #94A3B8; line-height: 1.35; }',
    '.rv-err-txt { font-size: 10px; color: #FCA5A5; }',
  ].join('\n');
  shadow.appendChild(styleTag);

  // ============================================================================
  // 3 LEITORES POSICIONÁVEIS (L1: Números, L2: Sequências, L3: Placar da Rodada)
  // ============================================================================
  var readerNodes = {};
  var readerMeta = [
    { id: 'reader1', cls: 'rv-reader rv-reader-1', label: 'LEITOR 1 · GRÁFICO DOS NÚMEROS' },
    { id: 'reader2', cls: 'rv-reader rv-reader-2', label: 'LEITOR 2 · GRÁFICO DE SEQUÊNCIAS' },
    { id: 'reader3', cls: 'rv-reader rv-reader-3', label: 'LEITOR 3 · RESULTADO DA RODADA' },
  ];

  function applyReaderRectStyle(node, rectPct) {
    node.style.left = rectPct.leftPct + '%';
    node.style.top = rectPct.topPct + '%';
    node.style.width = rectPct.widthPct + '%';
    node.style.height = rectPct.heightPct + '%';
  }

  function makeReaderBox(meta) {
    var box = el('div', meta.cls);
    var bar = el('div', 'rv-reader-bar', meta.label);
    var resizeHandle = el('div', 'rv-resize');
    box.appendChild(bar);
    box.appendChild(resizeHandle);

    if (meta.id === 'reader3') {
      box.appendChild(el('div', 'rv-reader-split'));
      box.appendChild(el('span', 'rv-reader-split-lbl rv-reader-split-l', 'JOGADOR'));
      box.appendChild(el('span', 'rv-reader-split-lbl rv-reader-split-r', 'BANCA'));
    }

    // Drag move
    bar.addEventListener('mousedown', function (e) {
      if (state.config.readersLocked) return;
      e.preventDefault();
      var startX = e.clientX;
      var startY = e.clientY;
      var orig = state.config.readersRects[meta.id];
      var vw = Math.max(320, window.innerWidth);
      var vh = Math.max(240, window.innerHeight);

      function onMove(ev) {
        var dxPct = ((ev.clientX - startX) / vw) * 100;
        var dyPct = ((ev.clientY - startY) / vh) * 100;
        var nextLeft = Math.max(0, Math.min(100 - orig.widthPct, orig.leftPct + dxPct));
        var nextTop = Math.max(3, Math.min(100 - orig.heightPct, orig.topPct + dyPct));
        state.config.readersRects[meta.id] = Object.assign({}, orig, {
          leftPct: Number(nextLeft.toFixed(2)),
          topPct: Number(nextTop.toFixed(2)),
        });
        applyReaderRectStyle(box, state.config.readersRects[meta.id]);
      }

      function onUp() {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        chrome.runtime.sendMessage({
          type: 'SAVE_BRIDGE_CONFIG',
          config: { readersRects: state.config.readersRects },
        });
      }

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    // Resize handle
    resizeHandle.addEventListener('mousedown', function (e) {
      if (state.config.readersLocked) return;
      e.preventDefault();
      e.stopPropagation();
      var startX = e.clientX;
      var startY = e.clientY;
      var orig = state.config.readersRects[meta.id];
      var vw = Math.max(320, window.innerWidth);
      var vh = Math.max(240, window.innerHeight);

      function onMove(ev) {
        var dwPct = ((ev.clientX - startX) / vw) * 100;
        var dhPct = ((ev.clientY - startY) / vh) * 100;
        var nextW = Math.max(8, Math.min(80, orig.widthPct + dwPct));
        var nextH = Math.max(6, Math.min(60, orig.heightPct + dhPct));
        state.config.readersRects[meta.id] = Object.assign({}, orig, {
          widthPct: Number(nextW.toFixed(2)),
          heightPct: Number(nextH.toFixed(2)),
        });
        applyReaderRectStyle(box, state.config.readersRects[meta.id]);
      }

      function onUp() {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        chrome.runtime.sendMessage({
          type: 'SAVE_BRIDGE_CONFIG',
          config: { readersRects: state.config.readersRects },
        });
      }

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    shadow.appendChild(box);
    readerNodes[meta.id] = box;
    return box;
  }

  for (var ri = 0; ri < readerMeta.length; ri++) {
    makeReaderBox(readerMeta[ri]);
  }

  // ============================================================================
  // PAINEL FLUTUANTE COMPACTO & MOVIMENTÁVEL
  // ============================================================================
  var panel = el('div', 'rv-panel');
  var head = el('div', 'rv-head');
  var titleWrap = el('div', 'rv-title');
  var statusDot = el('span', 'rv-dot off');
  var titleTxt = el('span', null, 'RoletaVision · Bac Bo');
  titleWrap.appendChild(statusDot);
  titleWrap.appendChild(titleTxt);

  var headActions = el('div', 'rv-head-actions');
  var btnAutoMode = el('button', 'rv-btn-mini on', 'Auto');
  var btnReadersToggle = el('button', 'rv-btn-mini on', 'Leitores');
  var btnLockToggle = el('button', 'rv-btn-mini', 'Travar');
  var btnMinimize = el('button', 'rv-btn-mini', '—');
  headActions.appendChild(btnAutoMode);
  headActions.appendChild(btnReadersToggle);
  headActions.appendChild(btnLockToggle);
  headActions.appendChild(btnMinimize);
  head.appendChild(titleWrap);
  head.appendChild(headActions);
  panel.appendChild(head);

  var body = el('div', 'rv-body');
  panel.appendChild(body);
  shadow.appendChild(panel);

  // Drag floating panel
  head.addEventListener('mousedown', function (e) {
    if (e.target && e.target.tagName === 'BUTTON') return;
    e.preventDefault();
    var startX = e.clientX;
    var startY = e.clientY;
    var origRight = state.config.panelPos.rightPx;
    var origTop = state.config.panelPos.topPx;

    function onMove(ev) {
      var nextRight = Math.max(8, Math.min(window.innerWidth - 260, origRight - (ev.clientX - startX)));
      var nextTop = Math.max(8, Math.min(window.innerHeight - 60, origTop + (ev.clientY - startY)));
      state.config.panelPos = { rightPx: Math.round(nextRight), topPx: Math.round(nextTop) };
      panel.style.right = state.config.panelPos.rightPx + 'px';
      panel.style.top = state.config.panelPos.topPx + 'px';
    }

    function onUp() {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      chrome.runtime.sendMessage({
        type: 'SAVE_BRIDGE_CONFIG',
        config: { panelPos: state.config.panelPos },
      });
    }

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });

  // Panel elements updated cleanly
  var uiRefs = {};

  function buildPanelSkeleton() {
    while (body.firstChild) body.removeChild(body.firstChild);

    // 1. Leitura atual (Jogador X, Banca Y | Vencedor | Estado)
    var readCard = el('div', 'rv-card');
    var rRow1 = el('div', 'rv-row');
    rRow1.appendChild(el('span', 'rv-lbl', 'Resultado lido'));
    uiRefs.scoreVal = el('span', 'rv-val', 'Jogador —, Banca —');
    rRow1.appendChild(uiRefs.scoreVal);

    var rRow2 = el('div', 'rv-row');
    rRow2.appendChild(el('span', 'rv-lbl', 'Vencedor'));
    uiRefs.winnerVal = el('span', 'rv-val', 'Aguardando');
    rRow2.appendChild(uiRefs.winnerVal);

    var rRow3 = el('div', 'rv-row');
    rRow3.appendChild(el('span', 'rv-lbl', 'Estado leitura'));
    uiRefs.readStatusVal = el('span', 'rv-val', 'Aguardando');
    rRow3.appendChild(uiRefs.readStatusVal);

    uiRefs.dubiousBox = el('div', 'rv-note');
    uiRefs.dubiousConfirmRow = el('div', 'rv-tools');
    uiRefs.dubiousBox.style.display = 'none';
    uiRefs.dubiousConfirmRow.style.display = 'none';

    readCard.appendChild(rRow1);
    readCard.appendChild(rRow2);
    readCard.appendChild(rRow3);
    readCard.appendChild(uiRefs.dubiousBox);
    readCard.appendChild(uiRefs.dubiousConfirmRow);
    uiRefs.readCard = readCard;
    body.appendChild(readCard);

    // 2. Previsão produzida pela aplicação existente + Tempo de análise
    var predCard = el('div', 'rv-card wait');
    var pTop = el('div', 'rv-row');
    uiRefs.decisionTitle = el('span', 'rv-val', 'NÃO APOSTAR');
    uiRefs.analysisTime = el('span', 'rv-lbl', 'Análise: — ms');
    pTop.appendChild(uiRefs.decisionTitle);
    pTop.appendChild(uiRefs.analysisTime);

    var pMid = el('div', 'rv-row');
    uiRefs.predBadge = el('span', 'rv-pred-badge rv-b-none', 'Aguardar Sinal');
    uiRefs.predProb = el('span', 'rv-val', '—');
    pMid.appendChild(uiRefs.predBadge);
    pMid.appendChild(uiRefs.predProb);

    uiRefs.predNote = el('div', 'rv-note', 'Conecte a aplicação RoletaVision para receber a previsão.');
    predCard.appendChild(pTop);
    predCard.appendChild(pMid);
    predCard.appendChild(uiRefs.predNote);
    uiRefs.predCard = predCard;
    body.appendChild(predCard);

    // 3. Estatísticas reais (Total avaliadas, Acertos, Erros, %)
    var statsGrid = el('div', 'rv-stats-grid');
    function makeStatBox(label) {
      var box = el('div', 'rv-stat-box');
      var num = el('div', 'rv-stat-n', '0');
      var k = el('div', 'rv-stat-k', label);
      box.appendChild(num);
      box.appendChild(k);
      statsGrid.appendChild(box);
      return num;
    }
    uiRefs.statTotal = makeStatBox('Avaliadas');
    uiRefs.statHits = makeStatBox('Acertos');
    uiRefs.statMisses = makeStatBox('Erros');
    uiRefs.statPct = makeStatBox('Acerto %');
    body.appendChild(statsGrid);

    // 4. Últimas 4 previsões da Aposta Recorrente (Certo / Errado)
    var l4Wrap = el('div');
    l4Wrap.appendChild(el('div', 'rv-lbl', 'Últimas 4 (Recorrente)'));
    var l4Grid = el('div', 'rv-last4');
    l4Grid.style.marginTop = '4px';
    uiRefs.last4Grid = l4Grid;
    l4Wrap.appendChild(l4Grid);
    body.appendChild(l4Wrap);

    // 5. Ferramentas dos 3 Leitores + Entrada Manual + Correção + Filtro/Comprovantes
    var toolsRow = el('div', 'rv-tools');
    var btnSyncHistory = el('button', 'rv-btn-mini', 'Ler Histórico (L1+L2)');
    var btnReadNow = el('button', 'rv-btn-mini', 'Ler Rodada');
    var btnCorrectLast = el('button', 'rv-btn-mini', 'Corrigir Última');
    var btnFilterAudit = el('button', 'rv-btn-mini', 'Filtro Extensão');
    var btnPrintReceipts = el('button', 'rv-btn-mini on', 'Comprovantes');
    toolsRow.appendChild(btnSyncHistory);
    toolsRow.appendChild(btnReadNow);
    toolsRow.appendChild(btnCorrectLast);
    toolsRow.appendChild(btnFilterAudit);
    toolsRow.appendChild(btnPrintReceipts);
    body.appendChild(toolsRow);

    // Entrada manual rápida (com J e B opcionais)
    var manualRow = el('div', 'rv-tools');
    var inP = el('input', 'rv-input');
    inP.type = 'number';
    inP.min = '2';
    inP.max = '12';
    inP.placeholder = 'J 2-12';
    var inB = el('input', 'rv-input');
    inB.type = 'number';
    inB.min = '2';
    inB.max = '12';
    inB.placeholder = 'B 2-12';
    var btnSendScore = el('button', 'rv-btn-mini on', 'Enviar J×B');
    manualRow.appendChild(inP);
    manualRow.appendChild(inB);
    manualRow.appendChild(btnSendScore);
    body.appendChild(manualRow);

    var quickBtns = el('div', 'rv-actions');
    var bP = el('button', 'rv-btn rv-btn-p', '+ Azul');
    var bT = el('button', 'rv-btn rv-btn-t', '+ Empate');
    var bB = el('button', 'rv-btn rv-btn-b', '+ Banca');
    quickBtns.appendChild(bP);
    quickBtns.appendChild(bT);
    quickBtns.appendChild(bB);
    body.appendChild(quickBtns);

    // Painel inline de correção da última jogada (preservando original)
    var corrBox = el('div', 'rv-card');
    corrBox.style.display = 'none';
    corrBox.appendChild(el('div', 'rv-lbl', 'Corrigir Última (mantém original)'));
    var corrInputs = el('div', 'rv-tools');
    var cP = el('input', 'rv-input');
    cP.type = 'number';
    cP.min = '2';
    cP.max = '12';
    cP.placeholder = 'J';
    var cB = el('input', 'rv-input');
    cB.type = 'number';
    cB.min = '2';
    cB.max = '12';
    cB.placeholder = 'B';
    var cApplyScore = el('button', 'rv-btn-mini on', 'Aplicar J×B');
    corrInputs.appendChild(cP);
    corrInputs.appendChild(cB);
    corrInputs.appendChild(cApplyScore);
    var corrColors = el('div', 'rv-actions');
    var cBtnP = el('button', 'rv-btn rv-btn-p', 'Era Azul');
    var cBtnT = el('button', 'rv-btn rv-btn-t', 'Era Empate');
    var cBtnB = el('button', 'rv-btn rv-btn-b', 'Era Banca');
    corrColors.appendChild(cBtnP);
    corrColors.appendChild(cBtnT);
    corrColors.appendChild(cBtnB);
    corrBox.appendChild(corrInputs);
    corrBox.appendChild(corrColors);
    uiRefs.corrBox = corrBox;
    body.appendChild(corrBox);

    // Painel inline exclusivo da extensão: Filtro, Adesão dos Leitores, Conferência & Imprimir Comprovantes
    var filterBox = el('div', 'rv-card');
    filterBox.style.display = 'none';
    var fHead = el('div', 'rv-row');
    fHead.appendChild(el('span', 'rv-lbl', 'Filtro da Extensão'));
    uiRefs.filterAdherence = el('span', 'rv-val', 'Adesão: 100%');
    fHead.appendChild(uiRefs.filterAdherence);
    filterBox.appendChild(fHead);

    var fControls = el('div', 'rv-tools');
    var fSelect = el('select', 'rv-select');
    var fOptions = [
      { v: 'all', t: 'Todas as Leituras' },
      { v: 'predictions', t: 'Só Previsões' },
      { v: 'hits', t: 'Acertos (CERTO)' },
      { v: 'misses', t: 'Erros (ERRADO)' },
      { v: 'adherence_issues', t: 'Duvidosas / Corrigidas' },
      { v: 'manual', t: 'Modo Manual' },
    ];
    for (var fi = 0; fi < fOptions.length; fi++) {
      var opt = el('option', null, fOptions[fi].t);
      opt.value = fOptions[fi].v;
      fSelect.appendChild(opt);
    }
    var btnPrintFiltered = el('button', 'rv-btn-mini on', 'Imprimir');
    fControls.appendChild(fSelect);
    fControls.appendChild(btnPrintFiltered);
    filterBox.appendChild(fControls);

    uiRefs.filterStatsNote = el('div', 'rv-note', '0 lidas · 0 certos · 0 errados');
    uiRefs.filterList = el('div', 'rv-log-list');
    filterBox.appendChild(uiRefs.filterStatsNote);
    filterBox.appendChild(uiRefs.filterList);
    uiRefs.filterBox = filterBox;
    uiRefs.filterSelect = fSelect;
    body.appendChild(filterBox);

    uiRefs.bridgeErr = el('div', 'rv-err-txt');
    body.appendChild(uiRefs.bridgeErr);

    // Event bindings
    btnSyncHistory.addEventListener('click', function () {
      void performScan(true, true);
    });
    btnReadNow.addEventListener('click', function () {
      void performScan(true, false);
    });
    btnCorrectLast.addEventListener('click', function () {
      state.showCorrectionForm = !state.showCorrectionForm;
      uiRefs.corrBox.style.display = state.showCorrectionForm ? 'flex' : 'none';
    });
    btnFilterAudit.addEventListener('click', function () {
      state.showFilterBox = !state.showFilterBox;
      uiRefs.filterBox.style.display = state.showFilterBox ? 'flex' : 'none';
      if (state.showFilterBox) {
        refreshExtensionLog();
      }
    });
    btnPrintReceipts.addEventListener('click', function () {
      chrome.runtime.sendMessage({
        type: 'OPEN_RECEIPTS_PAGE',
        filter: state.extensionFilter || 'all',
      });
    });
    fSelect.addEventListener('change', function () {
      state.extensionFilter = fSelect.value || 'all';
      render();
    });
    btnPrintFiltered.addEventListener('click', function () {
      chrome.runtime.sendMessage({
        type: 'OPEN_RECEIPTS_PAGE',
        filter: state.extensionFilter || 'all',
      });
    });

    btnSendScore.addEventListener('click', function () {
      var pv = inP.value ? Number(inP.value) : null;
      var bv = inB.value ? Number(inB.value) : null;
      if (pv === null || bv === null || pv < 2 || pv > 12 || bv < 2 || bv > 12) {
        state.lastRead.statusText = 'Informe placar J e B entre 2 e 12.';
        render();
        return;
      }
      var out = pv > bv ? 'P' : bv > pv ? 'B' : 'T';
      inP.value = '';
      inB.value = '';
      void sendManualRound(out, pv, bv);
    });

    bP.addEventListener('click', function () {
      void sendManualRound('P', null, null);
    });
    bT.addEventListener('click', function () {
      void sendManualRound('T', null, null);
    });
    bB.addEventListener('click', function () {
      void sendManualRound('B', null, null);
    });

    cApplyScore.addEventListener('click', function () {
      var pv = cP.value ? Number(cP.value) : null;
      var bv = cB.value ? Number(cB.value) : null;
      if (pv === null || bv === null || pv < 2 || pv > 12 || bv < 2 || bv > 12) return;
      var out = pv > bv ? 'P' : bv > pv ? 'B' : 'T';
      cP.value = '';
      cB.value = '';
      void sendCorrection(out, pv, bv);
    });
    cBtnP.addEventListener('click', function () {
      void sendCorrection('P', null, null);
    });
    cBtnT.addEventListener('click', function () {
      void sendCorrection('T', null, null);
    });
    cBtnB.addEventListener('click', function () {
      void sendCorrection('B', null, null);
    });
  }

  buildPanelSkeleton();

  btnAutoMode.addEventListener('click', function () {
    state.config.autoMode = !state.config.autoMode;
    chrome.runtime.sendMessage({
      type: 'SAVE_BRIDGE_CONFIG',
      config: { autoMode: state.config.autoMode },
    });
    render();
  });

  btnReadersToggle.addEventListener('click', function () {
    state.config.readersVisible = !state.config.readersVisible;
    chrome.runtime.sendMessage({
      type: 'SAVE_BRIDGE_CONFIG',
      config: { readersVisible: state.config.readersVisible },
    });
    render();
  });

  btnLockToggle.addEventListener('click', function () {
    state.config.readersLocked = !state.config.readersLocked;
    chrome.runtime.sendMessage({
      type: 'SAVE_BRIDGE_CONFIG',
      config: { readersLocked: state.config.readersLocked },
    });
    render();
  });

  btnMinimize.addEventListener('click', function () {
    state.minimized = !state.minimized;
    body.style.display = state.minimized ? 'none' : 'flex';
    btnMinimize.textContent = state.minimized ? '+' : '—';
  });

  function render() {
    var cfg = state.config;
    panel.classList.toggle('hidden', !cfg.overlayVisible);
    panel.style.right = cfg.panelPos.rightPx + 'px';
    panel.style.top = cfg.panelPos.topPx + 'px';

    for (var i = 0; i < readerMeta.length; i++) {
      var id = readerMeta[i].id;
      var box = readerNodes[id];
      applyReaderRectStyle(box, cfg.readersRects[id]);
      box.classList.toggle('hidden', !cfg.overlayVisible || !cfg.readersVisible);
      box.classList.toggle('locked', cfg.readersLocked);
    }

    btnAutoMode.textContent = cfg.autoMode ? 'Auto' : 'Manual';
    btnAutoMode.classList.toggle('on', cfg.autoMode);
    btnReadersToggle.classList.toggle('on', cfg.readersVisible);
    btnLockToggle.textContent = cfg.readersLocked ? 'Destravar' : 'Travar';
    btnLockToggle.classList.toggle('on', cfg.readersLocked);

    var appActive = Boolean(state.appState && state.appState.appActive);
    statusDot.className = state.bridgeError
      ? 'rv-dot err'
      : appActive
      ? 'rv-dot'
      : 'rv-dot off';

    var lr = state.lastRead;
    var pTxt = lr.playerTotal !== null ? lr.playerTotal : '—';
    var bTxt = lr.bankerTotal !== null ? lr.bankerTotal : '—';
    uiRefs.scoreVal.textContent = 'Jogador ' + pTxt + ', Banca ' + bTxt;
    uiRefs.winnerVal.textContent = formatOutcomeText(lr.outcome);
    uiRefs.readStatusVal.textContent = lr.statusText;

    uiRefs.readCard.classList.toggle('dubious', Boolean(lr.dubious));
    if (lr.dubious && state.pendingRoundPayload) {
      uiRefs.dubiousBox.style.display = 'block';
      uiRefs.dubiousBox.textContent = lr.dubiousReason || 'Leitura duvidosa: confirme ou corrija.';
      uiRefs.dubiousConfirmRow.style.display = 'flex';
      while (uiRefs.dubiousConfirmRow.firstChild) {
        uiRefs.dubiousConfirmRow.removeChild(uiRefs.dubiousConfirmRow.firstChild);
      }
      var btnConf = el('button', 'rv-btn-mini on', 'Confirmar Leitura');
      var btnDisc = el('button', 'rv-btn-mini', 'Descartar');
      btnConf.addEventListener('click', function () {
        var payload = state.pendingRoundPayload;
        state.pendingRoundPayload = null;
        state.lastRead.dubious = false;
        if (payload) {
          payload.dubious = false;
          void commitIngest(payload);
        }
      });
      btnDisc.addEventListener('click', function () {
        state.pendingRoundPayload = null;
        state.lastRead.dubious = false;
        state.lastRead.statusText = 'Leitura duvidosa descartada';
        render();
      });
      uiRefs.dubiousConfirmRow.appendChild(btnConf);
      uiRefs.dubiousConfirmRow.appendChild(btnDisc);
    } else {
      uiRefs.dubiousBox.style.display = 'none';
      uiRefs.dubiousConfirmRow.style.display = 'none';
    }

    var snap = state.appState && state.appState.snapshot ? state.appState.snapshot : null;
    var stats = snap && snap.stats ? snap.stats : null;
    if (snap && snap.prediction) {
      var pred = snap.prediction;
      var isGo = pred.entryDecision === 'PODES_APOSTAR';
      var hasRec = Boolean(pred.recurrentBet && pred.recurrentBet !== 'NONE');
      var displayBet = isGo ? pred.recommendedBet : hasRec ? pred.recurrentBet : 'NONE';
      var displayLabel = isGo
        ? pred.recommendedLabel || 'Aguardar'
        : hasRec
        ? 'Rec: ' + (pred.recurrentLabel || pred.recurrentBet)
        : 'Aguardar';

      uiRefs.predCard.className = 'rv-card ' + (isGo ? 'go' : 'wait');
      uiRefs.decisionTitle.textContent = isGo
        ? 'MASTER: PODES APOSTAR'
        : hasRec
        ? 'RECORRENTE ATIVA (Master Aguarda)'
        : 'NÃO APOSTAR';
      uiRefs.analysisTime.textContent =
        'Análise: ' + Number(pred.analysisDurationMs || 0).toFixed(1) + ' ms';

      var badgeCls =
        displayBet === 'P' || displayBet === 'PT'
          ? 'rv-b-p'
          : displayBet === 'B' || displayBet === 'BT'
          ? 'rv-b-b'
          : displayBet === 'T'
          ? 'rv-b-t'
          : 'rv-b-none';
      uiRefs.predBadge.className = 'rv-pred-badge ' + badgeCls;
      uiRefs.predBadge.textContent = displayLabel;
      uiRefs.predProb.textContent = isGo
        ? Number(pred.realisticProbPct || 0).toFixed(1) + '% ±' + pred.uncertaintyPct + '%'
        : hasRec
        ? Number(pred.recurrentProbPct || 0).toFixed(1) + '% Rec.'
        : pred.statusLabel || 'Aguardar';

      var rateSummary =
        stats &&
        typeof stats.masterHitRatePct === 'number' &&
        typeof stats.recurrentHitRatePct === 'number'
          ? ' · M:' +
            Number(stats.masterHitRatePct).toFixed(0) +
            '% | R:' +
            Number(stats.recurrentHitRatePct).toFixed(0) +
            '%'
          : '';
      uiRefs.predNote.textContent = isGo
        ? pred.stakeSplitLabel +
          (hasRec ? ' · Rec: ' + (pred.recurrentLabel || '') : '') +
          rateSummary
        : (hasRec
            ? 'Master: ' + (pred.blockedReason || 'Aguardar')
            : pred.blockedReason || 'Critérios em observação') +
          rateSummary +
          ' · L2: ' +
          lr.seqSummary;
    }

    uiRefs.statTotal.textContent = stats ? String(stats.totalEvaluated) : '0';
    uiRefs.statHits.textContent = stats ? String(stats.hits) : '0';
    uiRefs.statMisses.textContent = stats ? String(stats.misses) : '0';
    uiRefs.statPct.textContent =
      stats && typeof stats.recurrentHitRatePct === 'number'
        ? Number(stats.recurrentHitRatePct).toFixed(0) + '% R'
        : stats
        ? Number(stats.hitRatePct || 0).toFixed(1) + '%'
        : '0.0%';

    while (uiRefs.last4Grid.firstChild) uiRefs.last4Grid.removeChild(uiRefs.last4Grid.firstChild);
    var l4 = stats && Array.isArray(stats.last4Evaluations) ? stats.last4Evaluations.slice(-4) : [];
    for (var k = 0; k < 4; k++) {
      var ev = l4[k];
      if (!ev) {
        var emptyCell = el('div', 'rv-l4-item', '—');
        uiRefs.last4Grid.appendChild(emptyCell);
        continue;
      }
      var cell = el('div', 'rv-l4-item ' + (ev.hit ? 'hit' : 'miss'));
      cell.appendChild(el('div', null, '#' + ev.roundNumber));
      cell.appendChild(el('div', null, ev.hit ? 'CERTO' : 'ERRADO'));
      cell.appendChild(el('div', null, ev.actualLabel || ''));
      uiRefs.last4Grid.appendChild(cell);
    }

    if (state.showFilterBox && uiRefs.filterBox) {
      var logEntries = (state.extensionLog && state.extensionLog.entries) || [];
      var logSummary = (state.extensionLog && state.extensionLog.summary) || {
        adherencePct: 100,
        confirmedCount: 0,
        correctedCount: 0,
      };
      var fMode = state.extensionFilter || 'all';
      var filteredLog = logEntries.filter(function (it) {
        if (fMode === 'predictions') return it.evaluation === 'HIT' || it.evaluation === 'MISS';
        if (fMode === 'hits') return it.evaluation === 'HIT';
        if (fMode === 'misses') return it.evaluation === 'MISS';
        if (fMode === 'adherence_issues') return Boolean(it.dubious || it.corrected);
        if (fMode === 'manual') return it.sourceMode === 'manual';
        return true;
      });
      var fHits = 0;
      var fMisses = 0;
      for (var fi2 = 0; fi2 < filteredLog.length; fi2++) {
        if (filteredLog[fi2].evaluation === 'HIT') fHits++;
        else if (filteredLog[fi2].evaluation === 'MISS') fMisses++;
      }
      uiRefs.filterAdherence.textContent =
        'Adesão: ' + Number(logSummary.adherencePct || 0).toFixed(0) + '%';
      uiRefs.filterStatsNote.textContent =
        filteredLog.length +
        ' no filtro · ' +
        fHits +
        ' certos · ' +
        fMisses +
        ' errados · ' +
        (logSummary.correctedCount || 0) +
        ' corr.';

      while (uiRefs.filterList.firstChild) {
        uiRefs.filterList.removeChild(uiRefs.filterList.firstChild);
      }
      var recentFiltered = filteredLog.slice(-6).reverse();
      if (recentFiltered.length === 0) {
        uiRefs.filterList.appendChild(
          el('div', 'rv-note', 'Sem registos neste filtro da extensão.')
        );
      } else {
        for (var ri2 = 0; ri2 < recentFiltered.length; ri2++) {
          var rowIt = recentFiltered[ri2];
          var rowEl = el('div', 'rv-log-row');
          var scTxt =
            '#' +
            rowIt.seq +
            ' J' +
            (rowIt.playerTotal !== null ? rowIt.playerTotal : '-') +
            '×B' +
            (rowIt.bankerTotal !== null ? rowIt.bankerTotal : '-') +
            ' (' +
            (rowIt.outcome || '?') +
            ')';
          var evTxt =
            rowIt.evaluation === 'HIT'
              ? 'CERTO'
              : rowIt.evaluation === 'MISS'
              ? 'ERRADO'
              : 'S/Ent';
          if (rowIt.corrected) evTxt += ' · Corr';
          rowEl.appendChild(el('span', null, scTxt));
          rowEl.appendChild(el('span', null, evTxt));
          uiRefs.filterList.appendChild(rowEl);
        }
      }
    }

    uiRefs.bridgeErr.textContent = state.bridgeError || '';
  }

  function refreshExtensionLog() {
    chrome.runtime.sendMessage({ type: 'GET_EXTENSION_LOG' }, function (resp) {
      if (!resp || !resp.ok) return;
      state.extensionLog = {
        entries: Array.isArray(resp.entries) ? resp.entries : [],
        summary: resp.summary || null,
      };
      render();
    });
  }

  // ============================================================================
  // LEITURA DOS 3 CANAIS + ENVIO PARA A APLICAÇÃO EXISTENTE
  // ============================================================================
  var workCanvas = document.createElement('canvas');
  var workCtx = workCanvas.getContext('2d', { willReadFrequently: true });

  function cropImageToRect(img, rectPct, dpr) {
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var sx = Math.max(0, Math.round((rectPct.leftPct / 100) * vw * dpr));
    var sy = Math.max(0, Math.round((rectPct.topPct / 100) * vh * dpr));
    var sw = Math.max(16, Math.round((rectPct.widthPct / 100) * vw * dpr));
    var sh = Math.max(16, Math.round((rectPct.heightPct / 100) * vh * dpr));
    if (sx + sw > img.width) sw = Math.max(16, img.width - sx);
    if (sy + sh > img.height) sh = Math.max(16, img.height - sy);

    workCanvas.width = sw;
    workCanvas.height = sh;
    workCtx.clearRect(0, 0, sw, sh);
    workCtx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    return {
      data: workCtx.getImageData(0, 0, sw, sh).data,
      width: sw,
      height: sh,
    };
  }

  function loadImageAsync(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        resolve(img);
      };
      img.onerror = function (err) {
        reject(err);
      };
      img.src = src;
    });
  }

  function commitIngest(payload) {
    return new Promise(function (resolve) {
      if (
        payload &&
        !payload.predictionBefore &&
        state.appState &&
        state.appState.snapshot &&
        state.appState.snapshot.prediction
      ) {
        payload.predictionBefore = state.appState.snapshot.prediction;
      }
      chrome.runtime.sendMessage({ type: 'BRIDGE_INGEST', payload: payload }, function (resp) {
        if (!resp || !resp.ok) {
          state.bridgeError = (resp && resp.error) || 'Falha ao enviar para aplicação.';
          render();
          resolve(false);
          return;
        }
        state.bridgeError = null;
        if (resp.snapshot) {
          state.appState = {
            appActive: Boolean(resp.appActive),
            snapshot: resp.snapshot,
          };
        }
        refreshExtensionLog();
        render();
        resolve(true);
      });
    });
  }

  function sendManualRound(outcome, playerTotal, bankerTotal) {
    var winTot =
      playerTotal !== null && bankerTotal !== null
        ? outcome === 'P'
          ? playerTotal
          : outcome === 'B'
          ? bankerTotal
          : playerTotal
        : null;
    state.lastRead = Object.assign({}, state.lastRead, {
      playerTotal: playerTotal,
      bankerTotal: bankerTotal,
      outcome: outcome,
      winningTotal: winTot,
      statusText: 'Enviado manualmente',
      dubious: false,
      dubiousReason: null,
    });
    render();
    return commitIngest({
      clientEventId: 'manual_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      type: 'manual_round',
      timestamp: new Date().toISOString(),
      playerTotal: playerTotal,
      bankerTotal: bankerTotal,
      winningTotal: winTot,
      outcome: outcome,
      dubious: false,
      betPlaced: true,
      readerDiagnostics: {
        reader1Count: state.lastRead.plateCount || 0,
        reader2Summary: state.lastRead.seqSummary || '—',
        reader3Source: 'manual',
        reader3Confidence: 1,
      },
    });
  }

  function sendCorrection(outcome, playerTotal, bankerTotal) {
    var winTot =
      playerTotal !== null && bankerTotal !== null
        ? outcome === 'P'
          ? playerTotal
          : outcome === 'B'
          ? bankerTotal
          : playerTotal
        : null;
    state.showCorrectionForm = false;
    state.lastRead.statusText = 'Última rodada corrigida';
    render();
    return commitIngest({
      clientEventId: 'corr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      type: 'correct_last',
      timestamp: new Date().toISOString(),
      playerTotal: playerTotal,
      bankerTotal: bankerTotal,
      winningTotal: winTot,
      outcome: outcome,
      correctionNote: 'Correção realizada no painel flutuante Edge',
    });
  }

  async function performScan(forceManual, forceHistorySync) {
    if (state.isScanning || !state.config.overlayVisible) return;
    if (!forceManual && !state.config.autoMode) return;
    state.isScanning = true;

    try {
      var cap = await new Promise(function (resolve) {
        chrome.runtime.sendMessage({ type: 'CAPTURE_TAB_VIEWPORT' }, function (resp) {
          resolve(resp || { ok: false });
        });
      });

      if (!cap.ok || !cap.dataUrl) {
        state.isScanning = false;
        return;
      }

      var img = await loadImageAsync(cap.dataUrl);
      var dpr = img.width / Math.max(1, window.innerWidth);

      // LEITOR 1: Gráfico dos Números (Bead Plate)
      var r1Crop = cropImageToRect(img, state.config.readersRects.reader1, dpr);
      var r1 = Engine.scanReader1BeadPlate(r1Crop.data, r1Crop.width, r1Crop.height, null);
      state.lastRead.plateCount = r1.items.length;

      // LEITOR 2: Gráfico de Sequências
      var r2Crop = cropImageToRect(img, state.config.readersRects.reader2, dpr);
      var r2 = Engine.scanReader2Sequences(r2Crop.data, r2Crop.width, r2Crop.height, null);
      state.lastRead.seqSummary = r2.summary;

      // Sincronização do histórico completo (botão manual ou primeira leitura com app vazio)
      var appRoundsCount =
        state.appState && state.appState.snapshot ? state.appState.snapshot.roundsCount : 0;
      if (
        r1.items.length >= 4 &&
        (forceHistorySync || (!state.initialHistorySent && appRoundsCount === 0))
      ) {
        state.initialHistorySent = true;
        state.lastPlateCount = r1.items.length;
        var lastBeadInit = r1.items[r1.items.length - 1];
        state.lastPlateTailSig = lastBeadInit.outcome + ':' + (lastBeadInit.total || -1);
        state.lastRead.statusText = 'Histórico L1 sincronizado (' + r1.items.length + ')';
        await commitIngest({
          clientEventId: 'hist_' + Date.now() + '_' + r1.items.length,
          type: 'history_batch',
          timestamp: new Date().toISOString(),
          playerTotal: null,
          bankerTotal: null,
          winningTotal: null,
          outcome: null,
          items: r1.items,
          sequenceHints: r2,
          betPlaced: false,
        });
        if (forceHistorySync) {
          state.isScanning = false;
          render();
          return;
        }
      }

      // LEITOR 3: Resultado da Rodada (Jogador X, Banca Y)
      var r3Crop = cropImageToRect(img, state.config.readersRects.reader3, dpr);
      var r3 = Engine.scanReader3RoundResult(
        r3Crop.data,
        r3Crop.width,
        r3Crop.height,
        cap.domScores || null
      );

      if (r3.state === 'EMPTY') {
        // Mesa limpa / nova rodada a rolar -> libera próximo commit mesmo se o placar repetir!
        state.roundClearedSinceLastCommit = true;
        state.pendingCandidateKey = '';
        state.pendingCandidateCount = 0;
        state.lastRead.statusText = 'Nova rodada · aguardando placar';
        render();
        state.isScanning = false;
        return;
      }

      var candKey = r3.playerTotal + 'x' + r3.bankerTotal + ':' + (r3.outcome || '?');
      if (candKey === state.pendingCandidateKey) {
        state.pendingCandidateCount++;
      } else {
        state.pendingCandidateKey = candKey;
        state.pendingCandidateCount = 1;
      }

      state.lastRead.playerTotal = r3.playerTotal;
      state.lastRead.bankerTotal = r3.bankerTotal;
      state.lastRead.outcome = r3.outcome;
      state.lastRead.winningTotal = r3.winningTotal;

      // Verifica se Leitor 1 avançou +1 bola desde a última confirmação
      var plateIncremented = r1.items.length === state.lastPlateCount + 1;
      var newestBead = r1.items.length > 0 ? r1.items[r1.items.length - 1] : null;
      var crossMismatch =
        plateIncremented && newestBead && r3.outcome && newestBead.outcome !== r3.outcome;

      var isDuplicateStatic =
        !forceManual &&
        candKey === state.lastCommittedKey &&
        !state.roundClearedSinceLastCommit &&
        !plateIncremented;

      if (isDuplicateStatic) {
        state.lastRead.statusText = 'Confirmada (duplicado evitado)';
        render();
        state.isScanning = false;
        return;
      }

      if (!forceManual && state.pendingCandidateCount < 2 && !plateIncremented) {
        state.lastRead.statusText = 'Confirmando leitura (' + candKey + ')...';
        render();
        state.isScanning = false;
        return;
      }

      var isDubious = Boolean(r3.dubious || crossMismatch);
      var dubiousReason = crossMismatch
        ? 'Leitor 3 (' + r3.outcome + ') difere da última bola do Leitor 1 (' + newestBead.outcome + ').'
        : r3.dubiousReason;

      var payload = {
        clientEventId: 'live_' + Date.now() + '_' + candKey,
        type: 'live_round',
        timestamp: new Date().toISOString(),
        playerTotal: r3.playerTotal,
        bankerTotal: r3.bankerTotal,
        winningTotal: r3.winningTotal,
        outcome: r3.outcome,
        sequenceHints: r2,
        dubious: isDubious,
        dubiousReason: dubiousReason,
        betPlaced: true,
        readerDiagnostics: {
          reader1Count: r1.items.length,
          reader2Summary: r2.summary,
          reader3Source: r3.source || 'pixel',
          reader3Confidence: r3.confidence || 0,
        },
      };

      if (isDubious && !forceManual) {
        state.lastRead.dubious = true;
        state.lastRead.dubiousReason = dubiousReason;
        state.lastRead.statusText = 'Leitura duvidosa — confirmar';
        state.pendingRoundPayload = payload;
        render();
        state.isScanning = false;
        return;
      }

      state.lastCommittedKey = candKey;
      state.lastCommittedAt = Date.now();
      state.roundClearedSinceLastCommit = false;
      if (r1.items.length > 0) {
        state.lastPlateCount = r1.items.length;
        state.lastPlateTailSig = newestBead.outcome + ':' + (newestBead.total || -1);
      }
      state.lastRead.dubious = false;
      state.lastRead.dubiousReason = null;
      state.lastRead.statusText = 'Confirmada · enviada à app';
      await commitIngest(payload);
    } finally {
      state.isScanning = false;
    }
  }

  function syncAppStateAndHeartbeat() {
    chrome.runtime.sendMessage(
      {
        type: 'BRIDGE_HEARTBEAT',
        payload: {
          mode: state.config.autoMode ? 'auto' : 'manual',
          readersVisible: state.config.readersVisible,
          tabUrl: window.location.href,
        },
      },
      function (resp) {
        if (resp && resp.ok) {
          state.bridgeError = null;
          state.appState = {
            appActive: Boolean(resp.appActive),
            snapshot: resp.snapshot || null,
          };
        } else if (resp && resp.error) {
          state.bridgeError = resp.error;
        }
        render();
      }
    );
  }

  window.__RoletaVisionShowOverlay = function () {
    state.config.overlayVisible = true;
    chrome.runtime.sendMessage({
      type: 'SAVE_BRIDGE_CONFIG',
      config: { overlayVisible: true },
    });
    render();
  };

  chrome.runtime.onMessage.addListener(function (msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'EDGE_CONFIG_UPDATED' && msg.config) {
      state.config = msg.config;
      render();
    } else if (msg.type === 'SHOW_OVERLAY') {
      state.config.overlayVisible = true;
      render();
    } else if (msg.type === 'TRIGGER_MANUAL_SCAN') {
      void performScan(true, false);
    } else if (msg.type === 'TRIGGER_HISTORY_SCAN') {
      void performScan(true, true);
    }
  });

  // Inicializa carregando configuração guardada e iniciando ciclo de leitura & sincronização
  chrome.runtime.sendMessage({ type: 'GET_BRIDGE_CONFIG' }, function (resp) {
    if (resp && resp.ok && resp.config) {
      state.config = resp.config;
    }
    render();
    syncAppStateAndHeartbeat();
  });

  window.setInterval(function () {
    if (state.config.overlayVisible && state.config.autoMode) {
      void performScan(false, false);
    }
  }, 950);

  window.setInterval(function () {
    if (state.config.overlayVisible) {
      syncAppStateAndHeartbeat();
    }
  }, 2200);
})();
