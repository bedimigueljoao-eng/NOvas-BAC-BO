(function () {
  'use strict';

  function pairFromPayload(detail) {
    if (!detail || typeof detail.bridgeToken !== 'string' || !detail.bridgeToken.trim()) {
      return;
    }
    var appUrl = typeof detail.appUrl === 'string' && detail.appUrl.trim()
      ? detail.appUrl.trim().replace(/\/+$/, '')
      : window.location.origin;

    chrome.runtime.sendMessage(
      {
        type: 'SAVE_BRIDGE_CONFIG',
        config: {
          appUrl: appUrl,
          bridgeToken: detail.bridgeToken.trim(),
        },
      },
      function (resp) {
        window.dispatchEvent(
          new CustomEvent('roletavision:extension-paired', {
            detail: {
              ok: Boolean(resp && resp.ok),
              appUrl: appUrl,
            },
          })
        );
      }
    );
  }

  window.addEventListener('roletavision:pair-extension', function (ev) {
    pairFromPayload(ev && ev.detail);
  });

  // Also respond to ping so the React page knows the Edge extension is installed
  window.addEventListener('roletavision:ping-extension', function () {
    window.dispatchEvent(
      new CustomEvent('roletavision:extension-present', {
        detail: { version: '1.0.0' },
      })
    );
  });

  // Auto-announce presence on load
  window.dispatchEvent(
    new CustomEvent('roletavision:extension-present', {
      detail: { version: '1.0.0' },
    })
  );
})();
