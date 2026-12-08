# Siddhant Mathematics Class — Standalone Android App

**Package Name:** `com.siddhant.mathematics`  
**Minimum Android Version:** Android 7.0 (API 24)  
**Target Android Version:** Android 15 (API 35)  
**Installable APK Location:**
- In workspace: `android/dist/SiddhantMathematicsClass.apk`
- Direct phone download URL (while app is live): `<your-app-url>/downloads/SiddhantMathematicsClass.apk`

---

## How to Install the APK on Your Android Phone (Private Personal App)

1. **Transfer or Download the APK to your Android phone:**
   - Option A: Open `<your-app-url>/downloads/SiddhantMathematicsClass.apk` on your phone to download `SiddhantMathematicsClass.apk`.
   - Option B: Copy `android/dist/SiddhantMathematicsClass.apk` from your computer to your phone's **Downloads** folder via USB cable, WhatsApp, or Google Drive.
2. **Allow installation of your private APK (one-time step):**
   - Open your phone's **Files** / **My Files** app and tap **SiddhantMathematicsClass.apk**.
   - If Android prompts *"For your security, your phone isn't allowed to install unknown apps from this source"*, tap **Settings** and enable **Allow from this source**.
   - Go back and tap **Install**.
3. **Open Your Standalone App:**
   - Once installed, **Siddhant Mathematics Class** appears in your phone's App Drawer and Home Screen with your original logo icon.
   - Tap the icon — it opens directly in full-screen standalone mode with your launch screen and **zero browser address bar or Chrome window**.

---

## Opening & Rebuilding in Android Studio (Optional)

1. Open **Android Studio** -> **File > Open** -> select the `android/` folder.
2. Wait for Gradle Sync to finish (uses JDK 17, AGP 8.7.2, Kotlin 2.0.21, SDK 35).
3. To point the app to a custom HTTPS domain (for example `https://yourname.getmaya.cloud`), either:
   - Edit `configuredAppUrl` in `android/app/build.gradle.kts`, or
   - Build via terminal:
     ```bash
     ./gradlew assembleDebug -PAPP_URL=https://yourname.getmaya.cloud
     ```
4. To produce a private signed Release APK using your own keystore (keep secrets in environment variables):
   ```bash
   export ANDROID_KEYSTORE_PATH=/path/to/your-release.jks
   export ANDROID_KEYSTORE_PASSWORD=your_keystore_password
   export ANDROID_KEY_ALIAS=your_alias
   export ANDROID_KEY_PASSWORD=your_key_password
   ./gradlew assembleRelease
   ```
