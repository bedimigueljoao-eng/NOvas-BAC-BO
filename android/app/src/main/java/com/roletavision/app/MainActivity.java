package com.roletavision.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.DashPathEffect;
import android.graphics.Paint;
import android.graphics.RectF;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;

import com.getcapacitor.BridgeActivity;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends BridgeActivity {
    private static final String DEFAULT_URL = "https://www.kwanzabet.ao";

    private View capacitorRootView;
    private LinearLayout rootSplitLayout;
    private LinearLayout browserContainer;
    private FrameLayout webViewHolder;
    private WebView gameWebView;
    private EditText urlInput;
    private Button ocrToggleButton;
    private Button miraToggleButton;
    private RoiOverlayView roiOverlayView;

    private boolean browserVisible = false;
    private boolean ocrEnabled = false;
    private boolean calibrationVisible = false;
    private float currentBrowserWeight = 0.56f;
    private volatile String currentGameMode = "bacbo";
    private volatile String currentBacBoScanMode = "auto";

    private volatile float roiTopPct = 64f;
    private volatile float roiLeftPct = 8f;
    private volatile float roiWidthPct = 84f;
    private volatile float roiHeightPct = 28f;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService scanExecutor = Executors.newSingleThreadExecutor();
    private volatile boolean isScanningFrame = false;
    private int consecutiveFailures = 0;
    private String lastSignature = "";
    private LocalRoundsDbHelper dbHelper;
    private BrowserScannerPlugin scannerPluginRef;

    private final Runnable ocrLoopRunnable = new Runnable() {
        @Override
        public void run() {
            if (!browserVisible || !ocrEnabled || gameWebView == null) {
                return;
            }
            captureAndAnalyzeWebView();
            mainHandler.postDelayed(this, 1100);
        }
    };

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BrowserScannerPlugin.class);
        super.onCreate(savedInstanceState);
        dbHelper = new LocalRoundsDbHelper(this);
        setupSplitScreenContainer();
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(ocrLoopRunnable);
        scanExecutor.shutdownNow();
        if (dbHelper != null) {
            dbHelper.close();
        }
        super.onDestroy();
    }

    public void attachScannerPlugin(BrowserScannerPlugin plugin) {
        this.scannerPluginRef = plugin;
    }

    public LocalRoundsDbHelper getDbHelper() {
        return dbHelper;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setupSplitScreenContainer() {
        ViewGroup contentRoot = findViewById(android.R.id.content);
        if (contentRoot == null || contentRoot.getChildCount() == 0) {
            return;
        }
        capacitorRootView = contentRoot.getChildAt(0);
        contentRoot.removeView(capacitorRootView);

        rootSplitLayout = new LinearLayout(this);
        rootSplitLayout.setOrientation(LinearLayout.VERTICAL);
        rootSplitLayout.setBackgroundColor(Color.parseColor("#0B0F17"));

        browserContainer = new LinearLayout(this);
        browserContainer.setOrientation(LinearLayout.VERTICAL);
        browserContainer.setBackgroundColor(Color.parseColor("#0B0F17"));
        browserContainer.setVisibility(View.GONE);

        LinearLayout toolbar = buildBrowserToolbar();
        browserContainer.addView(toolbar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(42)
        ));

        webViewHolder = new FrameLayout(this);
        gameWebView = new WebView(this);
        configureGameWebView(gameWebView);

        roiOverlayView = new RoiOverlayView(this);
        roiOverlayView.setVisibility(View.GONE);

        webViewHolder.addView(gameWebView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        webViewHolder.addView(roiOverlayView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        browserContainer.addView(webViewHolder, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
        ));

        rootSplitLayout.addView(browserContainer, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                currentBrowserWeight
        ));
        rootSplitLayout.addView(capacitorRootView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        contentRoot.addView(rootSplitLayout, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
    }

    private LinearLayout buildBrowserToolbar() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.parseColor("#131924"));
        bar.setPadding(dp(6), dp(4), dp(6), dp(4));

        Button btnBack = createBarButton("<", "#1E293B", "#E2E8F0");
        btnBack.setOnClickListener(v -> {
            if (gameWebView != null && gameWebView.canGoBack()) {
                gameWebView.goBack();
            }
        });

        Button btnReload = createBarButton("R", "#1E293B", "#E2E8F0");
        btnReload.setOnClickListener(v -> {
            if (gameWebView != null) {
                gameWebView.reload();
            }
        });

        urlInput = new EditText(this);
        urlInput.setText(DEFAULT_URL);
        urlInput.setSingleLine(true);
        urlInput.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        urlInput.setTextColor(Color.parseColor("#F1F5F9"));
        urlInput.setHintTextColor(Color.parseColor("#64748B"));
        urlInput.setBackgroundColor(Color.parseColor("#0B0F17"));
        urlInput.setPadding(dp(8), dp(4), dp(8), dp(4));
        urlInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        urlInput.setImeOptions(EditorInfo.IME_ACTION_GO);
        urlInput.setOnEditorActionListener((v, actionId, event) -> {
            navigateToUrl(urlInput.getText().toString());
            return true;
        });

        Button btnGo = createBarButton("Ir", "#2563EB", "#FFFFFF");
        btnGo.setOnClickListener(v -> navigateToUrl(urlInput.getText().toString()));

        ocrToggleButton = createBarButton("OCR OFF", "#1E293B", "#CBD5E1");
        ocrToggleButton.setOnClickListener(v -> setOcrEnabled(!ocrEnabled));

        miraToggleButton = createBarButton("Mira", "#1E293B", "#FCD34D");
        miraToggleButton.setOnClickListener(v -> toggleCalibrationInternal());

        Button btnClose = createBarButton("X", "#B91C1C", "#FFFFFF");
        btnClose.setOnClickListener(v -> closeBrowserInternal());

        LinearLayout.LayoutParams urlParams = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f);
        urlParams.setMargins(dp(4), 0, dp(4), 0);

        bar.addView(btnBack, new LinearLayout.LayoutParams(dp(30), ViewGroup.LayoutParams.MATCH_PARENT));
        bar.addView(btnReload, marginParams(dp(30), dp(3)));
        bar.addView(urlInput, urlParams);
        bar.addView(btnGo, marginParams(dp(34), dp(3)));
        bar.addView(ocrToggleButton, marginParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(3)));
        bar.addView(miraToggleButton, marginParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(3)));
        bar.addView(btnClose, marginParams(dp(32), dp(3)));

        return bar;
    }

    private LinearLayout.LayoutParams marginParams(int width, int leftMargin) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(width, ViewGroup.LayoutParams.MATCH_PARENT);
        lp.setMargins(leftMargin, 0, 0, 0);
        return lp;
    }

    private Button createBarButton(String text, String bgHex, String fgHex) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        b.setBackgroundColor(Color.parseColor(bgHex));
        b.setTextColor(Color.parseColor(fgHex));
        b.setPadding(dp(6), 0, dp(6), 0);
        b.setMinWidth(0);
        b.setMinimumWidth(0);
        return b;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureGameWebView(WebView wv) {
        WebSettings s = wv.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(wv, true);

        wv.setWebChromeClient(new WebChromeClient());
        wv.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (urlInput != null && url != null) {
                    urlInput.setText(url);
                }
            }
        });
    }

    private void navigateToUrl(String raw) {
        if (gameWebView == null) return;
        String url = raw == null ? "" : raw.trim();
        if (url.isEmpty()) url = DEFAULT_URL;
        if (!url.startsWith("http://") && !url.startsWith("https://")) {
            url = "https://" + url;
        }
        if (urlInput != null) {
            urlInput.setText(url);
        }
        gameWebView.loadUrl(url);
    }

    public void openBrowserInternal(String url) {
        mainHandler.post(() -> {
            if (browserContainer == null || capacitorRootView == null || gameWebView == null) return;
            browserVisible = true;
            // Mantem OCR desligado por padrao ao abrir o navegador integrado
            setOcrEnabled(false);
            browserContainer.setVisibility(View.VISIBLE);
            applySplitWeights();
            String target = (url == null || url.trim().isEmpty()) ? DEFAULT_URL : url.trim();
            if (gameWebView.getUrl() == null || !target.equals(gameWebView.getUrl())) {
                navigateToUrl(target);
            }
            if (scannerPluginRef != null) {
                scannerPluginRef.emitBrowserVisibility(true);
            }
        });
    }

    public void closeBrowserInternal() {
        mainHandler.post(() -> {
            if (browserContainer == null || capacitorRootView == null) return;
            browserVisible = false;
            setOcrEnabled(false);
            calibrationVisible = false;
            if (roiOverlayView != null) {
                roiOverlayView.setVisibility(View.GONE);
            }
            browserContainer.setVisibility(View.GONE);
            LinearLayout.LayoutParams capLp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
            );
            capacitorRootView.setLayoutParams(capLp);
            if (scannerPluginRef != null) {
                scannerPluginRef.emitBrowserVisibility(false);
            }
        });
    }

    public void setSplitRatioInternal(float browserWeight) {
        mainHandler.post(() -> {
            currentBrowserWeight = Math.max(0.30f, Math.min(0.75f, browserWeight));
            if (browserVisible) {
                applySplitWeights();
            }
        });
    }

    private void applySplitWeights() {
        if (browserContainer == null || capacitorRootView == null) return;
        LinearLayout.LayoutParams topLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                currentBrowserWeight
        );
        LinearLayout.LayoutParams botLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f - currentBrowserWeight
        );
        browserContainer.setLayoutParams(topLp);
        capacitorRootView.setLayoutParams(botLp);
    }

    public void toggleCalibrationInternal() {
        mainHandler.post(() -> {
            calibrationVisible = !calibrationVisible;
            if (roiOverlayView != null) {
                roiOverlayView.setVisibility(calibrationVisible ? View.VISIBLE : View.GONE);
                roiOverlayView.invalidate();
            }
            if (miraToggleButton != null) {
                miraToggleButton.setBackgroundColor(Color.parseColor(calibrationVisible ? "#D97706" : "#1E293B"));
                miraToggleButton.setTextColor(Color.parseColor(calibrationVisible ? "#FFFFFF" : "#FCD34D"));
            }
        });
    }

    public void setOcrEnabled(boolean enabled) {
        ocrEnabled = enabled;
        mainHandler.removeCallbacks(ocrLoopRunnable);
        if (ocrToggleButton != null) {
            ocrToggleButton.setText(ocrEnabled ? "OCR ON" : "OCR OFF");
            ocrToggleButton.setBackgroundColor(Color.parseColor(ocrEnabled ? "#10B981" : "#1E293B"));
            ocrToggleButton.setTextColor(Color.parseColor(ocrEnabled ? "#022C22" : "#CBD5E1"));
        }
        if (ocrEnabled && browserVisible) {
            mainHandler.postDelayed(ocrLoopRunnable, 600);
        }
    }

    public void setGameModeInternal(String mode) {
        if (mode != null && !mode.trim().isEmpty()) {
            this.currentGameMode = mode.trim();
        }
    }

    public void setBacBoScanModeInternal(String mode) {
        if (mode != null && !mode.trim().isEmpty()) {
            this.currentBacBoScanMode = mode.trim();
        }
    }

    public void updateRoiRect(float topPct, float leftPct, float widthPct, float heightPct) {
        this.roiTopPct = Math.max(0f, Math.min(90f, topPct));
        this.roiLeftPct = Math.max(0f, Math.min(90f, leftPct));
        this.roiWidthPct = Math.max(10f, Math.min(100f - this.roiLeftPct, widthPct));
        this.roiHeightPct = Math.max(6f, Math.min(100f - this.roiTopPct, heightPct));
        mainHandler.post(() -> {
            if (roiOverlayView != null) {
                roiOverlayView.invalidate();
            }
        });
    }

    public float getRoiTopPct() { return roiTopPct; }
    public float getRoiLeftPct() { return roiLeftPct; }
    public float getRoiWidthPct() { return roiWidthPct; }
    public float getRoiHeightPct() { return roiHeightPct; }

    private void captureAndAnalyzeWebView() {
        if (isScanningFrame || gameWebView == null) return;
        int w = gameWebView.getWidth();
        int h = gameWebView.getHeight();
        if (w < 60 || h < 60) return;

        isScanningFrame = true;
        final long startMs = System.currentTimeMillis();
        final Bitmap fullBmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(fullBmp);
        gameWebView.draw(canvas);

        final int rx = Math.max(0, Math.min(w - 20, Math.round((roiLeftPct / 100f) * w)));
        final int ry = Math.max(0, Math.min(h - 20, Math.round((roiTopPct / 100f) * h)));
        final int rw = Math.max(20, Math.min(w - rx, Math.round((roiWidthPct / 100f) * w)));
        final int rh = Math.max(20, Math.min(h - ry, Math.round((roiHeightPct / 100f) * h)));

        scanExecutor.execute(() -> {
            try {
                Bitmap roiBmp = Bitmap.createBitmap(fullBmp, rx, ry, rw, rh);
                fullBmp.recycle();
                List<String> detected = detectCellsHsv(roiBmp);
                roiBmp.recycle();

                long elapsedMs = System.currentTimeMillis() - startMs;
                if (detected.isEmpty()) {
                    consecutiveFailures++;
                    if (scannerPluginRef != null) {
                        scannerPluginRef.emitScanTelemetry(elapsedMs, consecutiveFailures);
                    }
                    return;
                }

                consecutiveFailures = 0;
                StringBuilder sigBuilder = new StringBuilder();
                int limit = Math.min(detected.size(), 12);
                for (int i = Math.max(0, detected.size() - limit); i < detected.size(); i++) {
                    sigBuilder.append(detected.get(i));
                }
                String sig = detected.size() + ":" + sigBuilder;
                if (!sig.equals(lastSignature)) {
                    lastSignature = sig;
                    String latest = detected.get(detected.size() - 1);
                    if (dbHelper != null) {
                        dbHelper.insertRound(latest, currentBacBoScanMode);
                    }
                    if (scannerPluginRef != null) {
                        List<String> newestFirst = new ArrayList<>();
                        newestFirst.add(latest);
                        scannerPluginRef.emitBacBoDetected(newestFirst, false);
                    }
                }
                if (scannerPluginRef != null) {
                    scannerPluginRef.emitScanTelemetry(elapsedMs, 0);
                }
            } catch (Throwable t) {
                consecutiveFailures++;
            } finally {
                isScanningFrame = false;
            }
        });
    }

    private List<String> detectCellsHsv(Bitmap bmp) {
        List<String> results = new ArrayList<>();
        int cols = 10;
        int rows = 4;
        int cellW = Math.max(4, bmp.getWidth() / cols);
        int cellH = Math.max(4, bmp.getHeight() / rows);
        float[] hsv = new float[3];

        for (int c = 0; c < cols; c++) {
            for (int r = 0; r < rows; r++) {
                int x0 = c * cellW + cellW / 4;
                int y0 = r * cellH + cellH / 4;
                int x1 = Math.min(bmp.getWidth() - 1, c * cellW + (cellW * 3) / 4);
                int y1 = Math.min(bmp.getHeight() - 1, r * cellH + (cellH * 3) / 4);
                int pVotes = 0;
                int bVotes = 0;
                int tVotes = 0;
                int total = 0;
                for (int y = y0; y <= y1; y += 2) {
                    for (int x = x0; x <= x1; x += 2) {
                        int px = bmp.getPixel(x, y);
                        Color.colorToHSV(px, hsv);
                        float hue = hsv[0];
                        float sat = hsv[1];
                        float val = hsv[2];
                        total++;
                        if (sat < 0.32f || val < 0.25f) continue;
                        if (hue >= 195f && hue <= 255f) {
                            pVotes++;
                        } else if (hue <= 16f || hue >= 340f) {
                            bVotes++;
                        } else if (hue >= 28f && hue <= 62f) {
                            tVotes++;
                        }
                    }
                }
                if (total == 0) continue;
                int minVotes = Math.max(2, total / 5);
                if (pVotes >= minVotes && pVotes >= bVotes && pVotes >= tVotes) {
                    results.add("P");
                } else if (bVotes >= minVotes && bVotes >= pVotes && bVotes >= tVotes) {
                    results.add("B");
                } else if (tVotes >= minVotes && tVotes >= pVotes && tVotes >= bVotes) {
                    results.add("T");
                }
            }
        }
        return results;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private class RoiOverlayView extends View {
        private final Paint borderPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint fillPaint = new Paint();
        private final Paint labelPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private float lastTouchX;
        private float lastTouchY;

        RoiOverlayView(Context ctx) {
            super(ctx);
            borderPaint.setColor(Color.parseColor("#10B981"));
            borderPaint.setStyle(Paint.Style.STROKE);
            borderPaint.setStrokeWidth(dp(2));
            borderPaint.setPathEffect(new DashPathEffect(new float[]{14f, 8f}, 0f));

            fillPaint.setColor(Color.argb(38, 16, 185, 129));
            fillPaint.setStyle(Paint.Style.FILL);

            labelPaint.setColor(Color.WHITE);
            labelPaint.setTextSize(TypedValue.applyDimension(
                    TypedValue.COMPLEX_UNIT_SP, 11f, getResources().getDisplayMetrics()
            ));
            labelPaint.setFakeBoldText(true);
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            int w = getWidth();
            int h = getHeight();
            if (w <= 0 || h <= 0) return;

            float left = (roiLeftPct / 100f) * w;
            float top = (roiTopPct / 100f) * h;
            float right = left + (roiWidthPct / 100f) * w;
            float bottom = top + (roiHeightPct / 100f) * h;
            RectF rect = new RectF(left, top, right, bottom);
            canvas.drawRect(rect, fillPaint);
            canvas.drawRect(rect, borderPaint);
            canvas.drawText("MIRA ROI (" + currentGameMode.toUpperCase(Locale.ROOT) + ")", left + dp(6), Math.max(dp(14), top - dp(4)), labelPaint);
        }

        @Override
        public boolean onTouchEvent(MotionEvent event) {
            if (!calibrationVisible) return false;
            int w = Math.max(1, getWidth());
            int h = Math.max(1, getHeight());
            if (event.getAction() == MotionEvent.ACTION_DOWN) {
                lastTouchX = event.getX();
                lastTouchY = event.getY();
                return true;
            } else if (event.getAction() == MotionEvent.ACTION_MOVE) {
                float dxPct = ((event.getX() - lastTouchX) / w) * 100f;
                float dyPct = ((event.getY() - lastTouchY) / h) * 100f;
                lastTouchX = event.getX();
                lastTouchY = event.getY();
                updateRoiRect(roiTopPct + dyPct, roiLeftPct + dxPct, roiWidthPct, roiHeightPct);
                return true;
            }
            return super.onTouchEvent(event);
        }
    }

    public static class LocalRoundsDbHelper extends SQLiteOpenHelper {
        private static final String DB_NAME = "roletavision_local.db";
        private static final int DB_VERSION = 1;

        LocalRoundsDbHelper(Context context) {
            super(context, DB_NAME, null, DB_VERSION);
        }

        @Override
        public void onCreate(SQLiteDatabase db) {
            db.execSQL(
                    "CREATE TABLE IF NOT EXISTS rounds (" +
                            "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                            "outcome TEXT NOT NULL," +
                            "scan_mode TEXT," +
                            "created_at DATETIME DEFAULT CURRENT_TIMESTAMP" +
                            ")"
            );
        }

        @Override
        public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
            db.execSQL("DROP TABLE IF EXISTS rounds");
            onCreate(db);
        }

        public void insertRound(String outcome, String scanMode) {
            SQLiteDatabase db = getWritableDatabase();
            db.execSQL("INSERT INTO rounds (outcome, scan_mode) VALUES (?, ?)", new Object[]{outcome, scanMode});
        }
    }
}
