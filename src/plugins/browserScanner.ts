export type BacBoScanMode = 'auto' | 'blocks' | 'bead_plate';
export type RoiSurfaceMode = 'roulette' | 'bacbo' | 'aviator';

export interface RoiRectConfig {
  topPct: number;
  leftPct?: number;
  widthPct?: number;
  heightPct: number;
  site?: string;
  mode?: RoiSurfaceMode;
}

export interface HsvColorProfileConfig {
  site: string;
  redHueMax?: number;
  blueHueMin?: number;
  blueHueMax?: number;
  yellowHueMin?: number;
  yellowHueMax?: number;
  minSaturation?: number;
  minValue?: number;
}

export interface RouletteScannerConfig {
  site?: string;
  minConfidence?: number;
  throttleMs?: number;
  [key: string]: unknown;
}

export interface OcrDebugOverlayEvent {
  elapsedMs?: number;
  consecutiveFailures?: number;
  message?: string;
}

export interface BacBoDetectedEvent {
  itemsNewestFirst: { outcome: 'P' | 'B' | 'T'; total?: number | null }[];
  isFullPlate?: boolean;
}

export interface BrowserVisibilityChangedEvent {
  visible: boolean;
}

export interface ScanTelemetryEvent {
  elapsedMs?: number;
  consecutiveFailures?: number;
}

interface NativePluginListenerHandle {
  remove: () => Promise<void>;
}

interface NativeBrowserScannerPlugin {
  setGameMode?: (opts: { mode: string }) => Promise<void>;
  setBacBoScanMode?: (opts: { mode: BacBoScanMode }) => Promise<void>;
  openBrowser?: (opts: { url: string }) => Promise<void>;
  closeBrowser?: () => Promise<void>;
  setSplitRatio?: (opts: { browserWeight: number }) => Promise<void>;
  toggleCalibration?: () => Promise<void>;
  getRoiRect?: (opts: { site?: string; mode?: RoiSurfaceMode }) => Promise<RoiRectConfig>;
  saveRoiRect?: (opts: RoiRectConfig) => Promise<void>;
  getHsvProfile?: (opts: { site: string }) => Promise<HsvColorProfileConfig>;
  calibrateHsvProfile?: (opts: Record<string, unknown>) => Promise<HsvColorProfileConfig>;
  getRouletteConfig?: (opts: { site: string }) => Promise<RouletteScannerConfig>;
  setRouletteConfig?: (opts: RouletteScannerConfig) => Promise<RouletteScannerConfig>;
  exportDbCsv?: (opts: { game: string }) => Promise<{ csv?: string }>;
  addListener?: (
    eventName: string,
    listenerFunc: (event: unknown) => void
  ) => Promise<NativePluginListenerHandle>;
}

function getCapacitorObject(): {
  isNativePlatform?: () => boolean;
  Plugins?: { BrowserScanner?: NativeBrowserScannerPlugin };
} | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: { BrowserScanner?: NativeBrowserScannerPlugin };
    };
  };
  return win.Capacitor ?? null;
}

export function isNativeAndroidApp(): boolean {
  const cap = getCapacitorObject();
  if (!cap) return false;
  if (typeof cap.isNativePlatform === 'function') {
    try {
      return Boolean(cap.isNativePlatform());
    } catch {
      return false;
    }
  }
  return Boolean(cap.Plugins?.BrowserScanner);
}

function getNativePlugin(): NativeBrowserScannerPlugin | null {
  return getCapacitorObject()?.Plugins?.BrowserScanner ?? null;
}

type BrowserScannerListenerMap = {
  bacboDetected: BacBoDetectedEvent;
  browserVisibilityChanged: BrowserVisibilityChangedEvent;
  scanTelemetry: ScanTelemetryEvent;
  ocrDebugOverlay: OcrDebugOverlayEvent;
};

export const BrowserScanner = {
  async setGameMode(opts: { mode: string }): Promise<void> {
    await getNativePlugin()?.setGameMode?.(opts);
  },

  async setBacBoScanMode(opts: { mode: BacBoScanMode }): Promise<void> {
    await getNativePlugin()?.setBacBoScanMode?.(opts);
  },

  async openBrowser(opts: { url: string }): Promise<void> {
    await getNativePlugin()?.openBrowser?.(opts);
  },

  async closeBrowser(): Promise<void> {
    await getNativePlugin()?.closeBrowser?.();
  },

  async setSplitRatio(opts: { browserWeight: number }): Promise<void> {
    await getNativePlugin()?.setSplitRatio?.(opts);
  },

  async toggleCalibration(): Promise<void> {
    await getNativePlugin()?.toggleCalibration?.();
  },

  async getRoiRect(opts: { site?: string; mode?: RoiSurfaceMode }): Promise<RoiRectConfig> {
    const native = getNativePlugin();
    if (native?.getRoiRect) {
      return native.getRoiRect(opts);
    }
    return {
      topPct: opts.mode === 'bacbo' ? 64 : 4,
      heightPct: opts.mode === 'bacbo' ? 28 : 8,
      site: opts.site,
      mode: opts.mode,
    };
  },

  async saveRoiRect(opts: RoiRectConfig): Promise<void> {
    await getNativePlugin()?.saveRoiRect?.(opts);
  },

  async getHsvProfile(opts: { site: string }): Promise<HsvColorProfileConfig> {
    const native = getNativePlugin();
    if (native?.getHsvProfile) {
      return native.getHsvProfile(opts);
    }
    return { site: opts.site, minSaturation: 0.2, minValue: 0.2 };
  },

  async calibrateHsvProfile(opts: Record<string, unknown>): Promise<HsvColorProfileConfig> {
    const native = getNativePlugin();
    if (native?.calibrateHsvProfile) {
      return native.calibrateHsvProfile(opts);
    }
    return { site: String(opts.site ?? 'kwanzabet') };
  },

  async getRouletteConfig(opts: { site: string }): Promise<RouletteScannerConfig> {
    const native = getNativePlugin();
    if (native?.getRouletteConfig) {
      return native.getRouletteConfig(opts);
    }
    return { site: opts.site, minConfidence: 0.65, throttleMs: 800 };
  },

  async setRouletteConfig(opts: RouletteScannerConfig): Promise<RouletteScannerConfig> {
    const native = getNativePlugin();
    if (native?.setRouletteConfig) {
      return native.setRouletteConfig(opts);
    }
    return opts;
  },

  async exportDbCsv(opts: { game: string }): Promise<{ csv?: string }> {
    const native = getNativePlugin();
    if (native?.exportDbCsv) {
      return native.exportDbCsv(opts);
    }
    return { csv: '' };
  },

  async addListener<K extends keyof BrowserScannerListenerMap>(
    eventName: K,
    handler: (event: BrowserScannerListenerMap[K]) => void
  ): Promise<NativePluginListenerHandle> {
    const native = getNativePlugin();
    if (native?.addListener) {
      return native.addListener(eventName, handler as (event: unknown) => void);
    }
    return {
      remove: async () => {},
    };
  },
};
