import { Capacitor, registerPlugin } from '@capacitor/core';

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
  setGameMode: (opts: { mode: string }) => Promise<void>;
  setBacBoScanMode: (opts: { mode: BacBoScanMode }) => Promise<void>;
  openBrowser: (opts: { url: string }) => Promise<void>;
  closeBrowser: () => Promise<void>;
  setSplitRatio: (opts: { browserWeight: number }) => Promise<void>;
  toggleCalibration: () => Promise<void>;
  getRoiRect: (opts: { site?: string; mode?: RoiSurfaceMode }) => Promise<RoiRectConfig>;
  saveRoiRect: (opts: RoiRectConfig) => Promise<void>;
  getHsvProfile: (opts: { site: string }) => Promise<HsvColorProfileConfig>;
  calibrateHsvProfile: (opts: Record<string, unknown>) => Promise<HsvColorProfileConfig>;
  getRouletteConfig: (opts: { site: string }) => Promise<RouletteScannerConfig>;
  setRouletteConfig: (opts: RouletteScannerConfig) => Promise<RouletteScannerConfig>;
  exportDbCsv: (opts: { game: string }) => Promise<{ csv?: string }>;
  addListener: (
    eventName: string,
    listenerFunc: (event: unknown) => void
  ) => Promise<NativePluginListenerHandle>;
}

const NativeBrowserScanner = registerPlugin<NativeBrowserScannerPlugin>('BrowserScanner');

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

type BrowserScannerListenerMap = {
  bacboDetected: BacBoDetectedEvent;
  browserVisibilityChanged: BrowserVisibilityChangedEvent;
  scanTelemetry: ScanTelemetryEvent;
  ocrDebugOverlay: OcrDebugOverlayEvent;
};

export const BrowserScanner = {
  async setGameMode(opts: { mode: string }): Promise<void> {
    if (!isNativeAndroidApp()) return;
    await NativeBrowserScanner.setGameMode(opts);
  },

  async setBacBoScanMode(opts: { mode: BacBoScanMode }): Promise<void> {
    if (!isNativeAndroidApp()) return;
    await NativeBrowserScanner.setBacBoScanMode(opts);
  },

  async openBrowser(opts: { url: string }): Promise<void> {
    if (!isNativeAndroidApp()) return;
    await NativeBrowserScanner.openBrowser(opts);
  },

  async closeBrowser(): Promise<void> {
    if (!isNativeAndroidApp()) return;
    await NativeBrowserScanner.closeBrowser();
  },

  async setSplitRatio(opts: { browserWeight: number }): Promise<void> {
    if (!isNativeAndroidApp()) return;
    await NativeBrowserScanner.setSplitRatio(opts);
  },

  async toggleCalibration(): Promise<void> {
    if (!isNativeAndroidApp()) return;
    await NativeBrowserScanner.toggleCalibration();
  },

  async getRoiRect(opts: { site?: string; mode?: RoiSurfaceMode }): Promise<RoiRectConfig> {
    if (isNativeAndroidApp()) {
      return NativeBrowserScanner.getRoiRect(opts);
    }
    return {
      topPct: opts.mode === 'bacbo' ? 64 : 4,
      leftPct: 8,
      widthPct: 84,
      heightPct: opts.mode === 'bacbo' ? 28 : 8,
      site: opts.site,
      mode: opts.mode,
    };
  },

  async saveRoiRect(opts: RoiRectConfig): Promise<void> {
    if (!isNativeAndroidApp()) return;
    await NativeBrowserScanner.saveRoiRect(opts);
  },

  async getHsvProfile(opts: { site: string }): Promise<HsvColorProfileConfig> {
    if (isNativeAndroidApp()) {
      return NativeBrowserScanner.getHsvProfile(opts);
    }
    return { site: opts.site, minSaturation: 0.2, minValue: 0.2 };
  },

  async calibrateHsvProfile(opts: Record<string, unknown>): Promise<HsvColorProfileConfig> {
    if (isNativeAndroidApp()) {
      return NativeBrowserScanner.calibrateHsvProfile(opts);
    }
    return { site: String(opts.site ?? 'kwanzabet') };
  },

  async getRouletteConfig(opts: { site: string }): Promise<RouletteScannerConfig> {
    if (isNativeAndroidApp()) {
      return NativeBrowserScanner.getRouletteConfig(opts);
    }
    return { site: opts.site, minConfidence: 0.65, throttleMs: 800 };
  },

  async setRouletteConfig(opts: RouletteScannerConfig): Promise<RouletteScannerConfig> {
    if (isNativeAndroidApp()) {
      return NativeBrowserScanner.setRouletteConfig(opts);
    }
    return opts;
  },

  async exportDbCsv(opts: { game: string }): Promise<{ csv?: string }> {
    if (isNativeAndroidApp()) {
      return NativeBrowserScanner.exportDbCsv(opts);
    }
    return { csv: '' };
  },

  async addListener<K extends keyof BrowserScannerListenerMap>(
    eventName: K,
    handler: (event: BrowserScannerListenerMap[K]) => void
  ): Promise<NativePluginListenerHandle> {
    if (isNativeAndroidApp()) {
      return NativeBrowserScanner.addListener(eventName, handler as (event: unknown) => void);
    }
    return {
      remove: async () => {},
    };
  },
};
