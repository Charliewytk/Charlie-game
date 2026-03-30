/**
 * ads.js – Ad management for web (AdSense) and mobile (AdMob via Capacitor).
 *
 * SETUP:
 *   Web:    Replace all instances of ca-pub-XXXXXXXXXXXXXXXX in index.html / game.html
 *           with your Google AdSense publisher ID. Replace slot IDs too.
 *
 *   Mobile: Replace ADMOB_APP_ID_IOS / ADMOB_APP_ID_ANDROID with your AdMob App IDs.
 *           Replace ADMOB_BANNER_ID / ADMOB_INTERSTITIAL_ID with your Ad Unit IDs.
 *           See README for full AdMob setup instructions.
 */
const Ads = (() => {
  // ── AdMob configuration (fill in before release) ──────────────────────────
  const CONFIG = {
    ios: {
      appId:         'ca-app-pub-XXXXXXXXXXXXXXXX~XXXXXXXXXX',
      bannerId:      'ca-app-pub-XXXXXXXXXXXXXXXX/XXXXXXXXXX',
      interstitialId:'ca-app-pub-XXXXXXXXXXXXXXXX/XXXXXXXXXX',
      // Test IDs (use during development):
      // bannerId:      'ca-app-pub-3940256099942544/2934735716',
      // interstitialId:'ca-app-pub-3940256099942544/4411468910',
    },
    android: {
      appId:         'ca-app-pub-XXXXXXXXXXXXXXXX~XXXXXXXXXX',
      bannerId:      'ca-app-pub-XXXXXXXXXXXXXXXX/XXXXXXXXXX',
      interstitialId:'ca-app-pub-XXXXXXXXXXXXXXXX/XXXXXXXXXX',
      // Test IDs:
      // bannerId:      'ca-app-pub-3940256099942544/6300978111',
      // interstitialId:'ca-app-pub-3940256099942544/1033173712',
    }
  };

  let isMobile = false;
  let AdMob    = null;    // Capacitor AdMob plugin handle
  let interstitialReady = false;

  async function init() {
    // Detect Capacitor
    if (window.Capacitor && window.Capacitor.isNative) {
      isMobile = true;
      await _initAdMob();
    }
    // Web AdSense initialises automatically via the inline scripts in HTML
  }

  async function _initAdMob() {
    try {
      const { AdMob: AM } = await import('@capacitor-community/admob');
      AdMob = AM;
      const platform = window.Capacitor.getPlatform();
      const cfg = CONFIG[platform] || CONFIG.android;

      await AdMob.initialize({ requestTrackingAuthorization: true });

      // Show banner at bottom
      await AdMob.showBanner({
        adId:     cfg.bannerId,
        adSize:   'ADAPTIVE_BANNER',
        position: 'BOTTOM_CENTER',
        margin:   0,
        isTesting: false
      });

      // Pre-load interstitial for between games
      await _loadInterstitial(cfg.interstitialId);

    } catch (err) {
      console.warn('[Ads] AdMob init failed (web environment?):', err.message);
    }
  }

  async function _loadInterstitial(adId) {
    if (!AdMob) return;
    try {
      await AdMob.prepareInterstitial({ adId });
      interstitialReady = true;
    } catch (err) {
      console.warn('[Ads] Interstitial load failed:', err.message);
    }
  }

  /** Call this between games (game over screen shown) */
  async function showInterstitial() {
    if (isMobile && AdMob && interstitialReady) {
      try {
        await AdMob.showInterstitial();
        interstitialReady = false;
        // Pre-load next one
        const platform = window.Capacitor && window.Capacitor.getPlatform();
        const cfg = CONFIG[platform] || CONFIG.android;
        await _loadInterstitial(cfg.interstitialId);
      } catch (err) {
        console.warn('[Ads] Interstitial show failed:', err.message);
      }
    }
    // Web: the interstitial slot in game.html renders automatically
  }

  /** Hide banner during gameplay if needed */
  async function hideBanner() {
    if (isMobile && AdMob) {
      try { await AdMob.hideBanner(); } catch (_) {}
    }
  }

  async function showBanner() {
    if (isMobile && AdMob) {
      try { await AdMob.resumeBanner(); } catch (_) {}
    }
  }

  return { init, showInterstitial, hideBanner, showBanner };
})();
