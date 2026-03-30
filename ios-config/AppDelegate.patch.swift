// iOS AppDelegate.swift PATCH
// ───────────────────────────────────────────────────────────────────────────
// After `npx cap add ios`, open ios/App/App/AppDelegate.swift and modify it
// to initialise the Google Mobile Ads SDK on app launch:
//
//  import UIKit
//  import Capacitor
//  import GoogleMobileAds   // ← add this import
//
//  @UIApplicationMain
//  class AppDelegate: UIResponder, UIApplicationDelegate {
//
//    var window: UIWindow?
//
//    func application(
//      _ application: UIApplication,
//      didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
//    ) -> Bool {
//      // ── AdMob initialisation ────────────────────────────────────────────
//      GADMobileAds.sharedInstance().start(completionHandler: nil)
//      // ───────────────────────────────────────────────────────────────────
//      return true
//    }
//    ...
//  }
//
// The @capacitor-community/admob plugin handles this automatically in most
// configurations. If you see "The Google Mobile Ads SDK was initialised
// without an app ID" – make sure GADApplicationIdentifier is in Info.plist.
