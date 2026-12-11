'use strict';

document.addEventListener('DOMContentLoaded', function () {
  var statusDot = document.getElementById('statusDot');
  var statusText = document.getElementById('statusText');
  var appUrlInput = document.getElementById('appUrlInput');
  var tokenInput = document.getElementById('tokenInput');
  var feedbackMsg = document.getElementById('feedbackMsg');

  var btnSave = document.getElementById('btnSave');
  var btnPairHint = document.getElementById('btnPairHint');
  var btnReceipts = document.getElementById('btnReceipts');
  var btnToggleOverlay = document.getElementById('btnToggleOverlay');
  var btnToggleAuto = document.getElementById('btnToggleAuto');
  var btnToggleReaders = document.getElementById('btnToggleReaders');
  var btnToggleLock = document.getElementById('btnToggleLock');
  var btnInjectOverlay = document.getElementById('btnInjectOverlay');
  var btnHistoryScan = document.getElementById('btnHistoryScan');
  var btnManualScan = document.getElementById('btnManualScan');
  var btnResetRects = document.getElementById('btnResetRects');

  var currentCfg = {
    appUrl: 'http://localhost:3000',
    bridgeToken: '',
    autoMode: true,
    overlayVisible: true,
    readersVisible: true,
    readersLocked: false,
  };

  function setFeedback(text, isError) {
    feedbackMsg.textContent = text || '';
    feedbackMsg.style.color = isError ? '#FCA5A5' : '#93C5FD';
  }

  function applyCfgUi(cfg) {
    currentCfg = Object.assign({}, currentCfg, cfg || {});
    appUrlInput.value = currentCfg.appUrl || 'http://localhost:3000';
    tokenInput.value = currentCfg.bridgeToken || '';

    btnToggleOverlay.textContent = currentCfg.overlayVisible ? 'Painel: ON' : 'Painel: OFF';
    btnToggleOverlay.classList.toggle('on', Boolean(currentCfg.overlayVisible));

    btnToggleAuto.textContent = currentCfg.autoMode ? 'Modo: Auto' : 'Modo: Manual';
    btnToggleAuto.classList.toggle('on', Boolean(currentCfg.autoMode));

    btnToggleReaders.textContent = currentCfg.readersVisible ? 'Leitores: ON' : 'Leitores: OFF';
    btnToggleReaders.classList.toggle('on', Boolean(currentCfg.readersVisible));

    btnToggleLock.textContent = currentCfg.readersLocked ? 'Travar: ON' : 'Travar: OFF';
    btnToggleLock.classList.toggle('on', Boolean(currentCfg.readersLocked));
  }

  function checkBridgeState() {
    chrome.runtime.sendMessage({ type: 'BRIDGE_FETCH_STATE' }, function (resp) {
      if (!resp || !resp.ok) {
        statusDot.className = 'dot err';
        statusText.textContent = (resp && resp.error) || 'Não pareado com a app';
        return;
      }
      var data = resp.data || {};
      if (data.appActive) {
        statusDot.className = 'dot';
        var roundsCount =
          data.snapshot && typeof data.snapshot.roundsCount === 'number'
            ? data.snapshot.roundsCount
            : 0;
        statusText.textContent = 'App ativa · ' + roundsCount + ' jogadas';
      } else {
        statusDot.className = 'dot off';
        statusText.textContent = 'Ponte ligada (abra a aba RoletaVision)';
      }
    });
  }

  function loadConfig() {
    chrome.runtime.sendMessage({ type: 'GET_BRIDGE_CONFIG' }, function (resp) {
      if (resp && resp.ok && resp.config) {
        applyCfgUi(resp.config);
      }
      checkBridgeState();
    });
  }

  function savePatch(patch, doneMsg) {
    chrome.runtime.sendMessage({ type: 'SAVE_BRIDGE_CONFIG', config: patch }, function (resp) {
      if (resp && resp.ok && resp.config) {
        applyCfgUi(resp.config);
        if (doneMsg) setFeedback(doneMsg, false);
        checkBridgeState();
      } else {
        setFeedback('Erro ao guardar configuração.', true);
      }
    });
  }

  function getActiveTab(cb) {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      var tab = tabs && tabs[0];
      if (!tab || typeof tab.id !== 'number') {
        setFeedback('Nenhuma aba ativa encontrada.', true);
        return;
      }
      cb(tab);
    });
  }

  btnSave.addEventListener('click', function () {
    var appUrl = (appUrlInput.value || '').trim().replace(/\/+$/, '') || 'http://localhost:3000';
    var bridgeToken = (tokenInput.value || '').trim();
    savePatch({ appUrl: appUrl, bridgeToken: bridgeToken }, 'Configuração guardada.');
  });

  btnPairHint.addEventListener('click', function () {
    setFeedback('A testar ligação à ponte...', false);
    checkBridgeState();
  });

  btnReceipts.addEventListener('click', function () {
    chrome.runtime.sendMessage({ type: 'OPEN_RECEIPTS_PAGE', filter: 'all' });
  });

  btnToggleOverlay.addEventListener('click', function () {
    savePatch({ overlayVisible: !currentCfg.overlayVisible });
  });

  btnToggleAuto.addEventListener('click', function () {
    savePatch({ autoMode: !currentCfg.autoMode });
  });

  btnToggleReaders.addEventListener('click', function () {
    savePatch({ readersVisible: !currentCfg.readersVisible });
  });

  btnToggleLock.addEventListener('click', function () {
    savePatch({ readersLocked: !currentCfg.readersLocked });
  });

  btnInjectOverlay.addEventListener('click', function () {
    getActiveTab(function (tab) {
      chrome.runtime.sendMessage({ type: 'INJECT_OVERLAY_ON_TAB', tabId: tab.id }, function (resp) {
        if (resp && resp.ok) {
          setFeedback('Painel ativado na aba atual.', false);
        } else {
          setFeedback((resp && resp.error) || 'Não foi possível injetar nesta aba.', true);
        }
      });
    });
  });

  btnHistoryScan.addEventListener('click', function () {
    getActiveTab(function (tab) {
      chrome.tabs.sendMessage(tab.id, { type: 'TRIGGER_HISTORY_SCAN' }, function () {
        if (chrome.runtime.lastError) {
          setFeedback('Abra primeiro o painel na aba da Kwanzabet.', true);
        } else {
          setFeedback('Leitura de histórico (L1+L2) iniciada.', false);
        }
      });
    });
  });

  btnManualScan.addEventListener('click', function () {
    getActiveTab(function (tab) {
      chrome.tabs.sendMessage(tab.id, { type: 'TRIGGER_MANUAL_SCAN' }, function () {
        if (chrome.runtime.lastError) {
          setFeedback('Abra primeiro o painel na aba da Kwanzabet.', true);
        } else {
          setFeedback('Leitura manual da rodada iniciada.', false);
        }
      });
    });
  });

  btnResetRects.addEventListener('click', function () {
    chrome.runtime.sendMessage({ type: 'RESET_READERS_RECTS' }, function (resp) {
      if (resp && resp.ok) {
        setFeedback('Posição dos 3 leitores restaurada.', false);
      }
    });
  });

  loadConfig();
});
