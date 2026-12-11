package com.roletavision.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.List;

@CapacitorPlugin(name = "BrowserScanner")
public class BrowserScannerPlugin extends Plugin {
    private static final String PREFS_NAME = "roletavision_scanner_prefs";

    @Override
    public void load() {
        super.load();
        if (getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).attachScannerPlugin(this);
        }
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void setGameMode(PluginCall call) {
        String mode = call.getString("mode", "bacbo");
        prefs().edit().putString("game_mode", mode).apply();
        if (getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).setGameModeInternal(mode);
        }
        call.resolve();
    }

    @PluginMethod
    public void setBacBoScanMode(PluginCall call) {
        String mode = call.getString("mode", "auto");
        prefs().edit().putString("bacbo_scan_mode", mode).apply();
        if (getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).setBacBoScanModeInternal(mode);
        }
        call.resolve();
    }

    @PluginMethod
    public void openBrowser(PluginCall call) {
        String url = call.getString("url", "https://www.kwanzabet.ao");
        if (getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).openBrowserInternal(url);
        }
        call.resolve();
    }

    @PluginMethod
    public void closeBrowser(PluginCall call) {
        if (getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).closeBrowserInternal();
        }
        call.resolve();
    }

    @PluginMethod
    public void setSplitRatio(PluginCall call) {
        Double weight = call.getDouble("browserWeight", 0.56);
        if (getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).setSplitRatioInternal(weight != null ? weight.floatValue() : 0.56f);
        }
        call.resolve();
    }

    @PluginMethod
    public void toggleCalibration(PluginCall call) {
        if (getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).toggleCalibrationInternal();
        }
        call.resolve();
    }

    @PluginMethod
    public void getRoiRect(PluginCall call) {
        String mode = call.getString("mode", "bacbo");
        String site = call.getString("site", "kwanzabet");
        SharedPreferences p = prefs();
        float defaultTop = "bacbo".equals(mode) ? 64f : 4f;
        float defaultHeight = "bacbo".equals(mode) ? 28f : 8f;

        JSObject ret = new JSObject();
        ret.put("topPct", p.getFloat("roi_top_" + mode, defaultTop));
        ret.put("leftPct", p.getFloat("roi_left_" + mode, 8f));
        ret.put("widthPct", p.getFloat("roi_width_" + mode, 84f));
        ret.put("heightPct", p.getFloat("roi_height_" + mode, defaultHeight));
        ret.put("site", site);
        ret.put("mode", mode);
        call.resolve(ret);
    }

    @PluginMethod
    public void saveRoiRect(PluginCall call) {
        String mode = call.getString("mode", "bacbo");
        Double topPct = call.getDouble("topPct", 64.0);
        Double leftPct = call.getDouble("leftPct", 8.0);
        Double widthPct = call.getDouble("widthPct", 84.0);
        Double heightPct = call.getDouble("heightPct", 28.0);

        float t = topPct != null ? topPct.floatValue() : 64f;
        float l = leftPct != null ? leftPct.floatValue() : 8f;
        float w = widthPct != null ? widthPct.floatValue() : 84f;
        float h = heightPct != null ? heightPct.floatValue() : 28f;

        prefs().edit()
                .putFloat("roi_top_" + mode, t)
                .putFloat("roi_left_" + mode, l)
                .putFloat("roi_width_" + mode, w)
                .putFloat("roi_height_" + mode, h)
                .apply();

        if (getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).updateRoiRect(t, l, w, h);
        }
        call.resolve();
    }

    @PluginMethod
    public void getHsvProfile(PluginCall call) {
        String site = call.getString("site", "kwanzabet");
        SharedPreferences p = prefs();
        JSObject ret = new JSObject();
        ret.put("site", site);
        ret.put("redHueMax", p.getFloat("hsv_red_max_" + site, 16f));
        ret.put("blueHueMin", p.getFloat("hsv_blue_min_" + site, 195f));
        ret.put("blueHueMax", p.getFloat("hsv_blue_max_" + site, 255f));
        ret.put("yellowHueMin", p.getFloat("hsv_yellow_min_" + site, 28f));
        ret.put("yellowHueMax", p.getFloat("hsv_yellow_max_" + site, 62f));
        ret.put("minSaturation", p.getFloat("hsv_min_sat_" + site, 0.32f));
        ret.put("minValue", p.getFloat("hsv_min_val_" + site, 0.25f));
        call.resolve(ret);
    }

    @PluginMethod
    public void calibrateHsvProfile(PluginCall call) {
        String site = call.getString("site", "kwanzabet");
        SharedPreferences.Editor ed = prefs().edit();
        Double redHueMax = call.getDouble("redHueMax");
        Double blueHueMin = call.getDouble("blueHueMin");
        Double blueHueMax = call.getDouble("blueHueMax");
        Double yellowHueMin = call.getDouble("yellowHueMin");
        Double yellowHueMax = call.getDouble("yellowHueMax");
        Double minSaturation = call.getDouble("minSaturation");
        Double minValue = call.getDouble("minValue");

        if (redHueMax != null) ed.putFloat("hsv_red_max_" + site, redHueMax.floatValue());
        if (blueHueMin != null) ed.putFloat("hsv_blue_min_" + site, blueHueMin.floatValue());
        if (blueHueMax != null) ed.putFloat("hsv_blue_max_" + site, blueHueMax.floatValue());
        if (yellowHueMin != null) ed.putFloat("hsv_yellow_min_" + site, yellowHueMin.floatValue());
        if (yellowHueMax != null) ed.putFloat("hsv_yellow_max_" + site, yellowHueMax.floatValue());
        if (minSaturation != null) ed.putFloat("hsv_min_sat_" + site, minSaturation.floatValue());
        if (minValue != null) ed.putFloat("hsv_min_val_" + site, minValue.floatValue());
        ed.apply();
        getHsvProfile(call);
    }

    @PluginMethod
    public void getRouletteConfig(PluginCall call) {
        String site = call.getString("site", "kwanzabet");
        SharedPreferences p = prefs();
        JSObject ret = new JSObject();
        ret.put("site", site);
        ret.put("minConfidence", p.getFloat("cfg_min_conf_" + site, 0.65f));
        ret.put("throttleMs", p.getInt("cfg_throttle_" + site, 900));
        call.resolve(ret);
    }

    @PluginMethod
    public void setRouletteConfig(PluginCall call) {
        String site = call.getString("site", "kwanzabet");
        Double minConfVal = call.getDouble("minConfidence", 0.65);
        Integer throttleVal = call.getInt("throttleMs", 900);
        float minConf = minConfVal != null ? minConfVal.floatValue() : 0.65f;
        int throttleMs = throttleVal != null ? throttleVal : 900;
        prefs().edit()
                .putFloat("cfg_min_conf_" + site, minConf)
                .putInt("cfg_throttle_" + site, throttleMs)
                .apply();
        JSObject ret = new JSObject();
        ret.put("site", site);
        ret.put("minConfidence", minConf);
        ret.put("throttleMs", throttleMs);
        call.resolve(ret);
    }

    @PluginMethod
    public void exportDbCsv(PluginCall call) {
        StringBuilder csv = new StringBuilder("id,outcome,scan_mode,created_at\n");
        if (getActivity() instanceof MainActivity) {
            MainActivity.LocalRoundsDbHelper helper = ((MainActivity) getActivity()).getDbHelper();
            if (helper != null) {
                SQLiteDatabase db = helper.getReadableDatabase();
                Cursor cursor = db.rawQuery("SELECT id, outcome, scan_mode, created_at FROM rounds ORDER BY id ASC", null);
                try {
                    while (cursor.moveToNext()) {
                        csv.append(cursor.getLong(0)).append(',')
                                .append(cursor.getString(1)).append(',')
                                .append(cursor.getString(2)).append(',')
                                .append(cursor.getString(3)).append('\n');
                    }
                } finally {
                    cursor.close();
                }
            }
        }
        JSObject ret = new JSObject();
        ret.put("csv", csv.toString());
        call.resolve(ret);
    }

    public void emitBrowserVisibility(boolean visible) {
        JSObject payload = new JSObject();
        payload.put("visible", visible);
        notifyListeners("browserVisibilityChanged", payload);
    }

    public void emitScanTelemetry(long elapsedMs, int consecutiveFailures) {
        JSObject payload = new JSObject();
        payload.put("elapsedMs", elapsedMs);
        payload.put("consecutiveFailures", consecutiveFailures);
        notifyListeners("scanTelemetry", payload);
    }

    public void emitBacBoDetected(List<String> outcomesNewestFirst, boolean isFullPlate) {
        JSArray arr = new JSArray();
        for (String out : outcomesNewestFirst) {
            JSObject item = new JSObject();
            item.put("outcome", out);
            item.put("total", JSObject.NULL);
            arr.put(item);
        }
        JSObject payload = new JSObject();
        payload.put("itemsNewestFirst", arr);
        payload.put("isFullPlate", isFullPlate);
        notifyListeners("bacboDetected", payload);
    }
}
