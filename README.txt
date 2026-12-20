============================================================
Suggestion Student App (:app) — Standalone Android Studio Project
============================================================
Application ID : com.aistudio.sajestionstudent.rqnzkm
Module         : :app
Min SDK        : 26 (Android 8.0+)
Compile/Target : 36.1
Gradle Wrapper : 9.3.1 (JDK 17+ / 21 recommended in Android Studio)
Auth Mode      : Production (ENABLE_DEV_AUTH_BYPASS = false)

[বাংলা নির্দেশনা — Android Studio দিয়ে APK তৈরি]
১. এই ZIP ফাইলটি Extract (Unzip) করুন।
২. Debug বিল্ডের আগে প্রজেক্ট রুটে `debug.keystore` না থাকলে তৈরি করুন:
   Linux/macOS: base64 -d debug.keystore.base64 > debug.keystore
   Windows (PowerShell): [IO.File]::WriteAllBytes("debug.keystore", [Convert]::FromBase64String((Get-Content -Raw debug.keystore.base64)))
৩. Android Studio (সর্বশেষ সংস্করণ — Meerkat / Narwhal / পরবর্তী) খুলুন।
৪. File -> Open -> Extract করা ফোল্ডারটি সিলেক্ট করুন।
৫. Gradle Sync সম্পূর্ণ হওয়া পর্যন্ত অপেক্ষা করুন (প্রথমবার ইন্টারনেট লাগবে)।
৬. Debug APK বানাতে:
   - প্রি-বিল্ট Debug APK আছে মূল প্রজেক্টের `1_Student_App/student (1).apk` ফোল্ডারে।
   - PC / Android Studio: Build -> Build Bundle(s) / APK(s) -> Build APK(s)
     APK পাওয়া যাবে: app/build/outputs/apk/debug/app-debug.apk
   - ফোন বা PC (GitHub Actions দিয়ে): প্রজেক্টটি GitHub-এ পুশ করলে `.github/workflows/build-apk.yml`
     থেকে **Debug** এবং **Signed Release** উভয় APK বানানো যাবে:
     * Push করলে স্বয়ংক্রিয়ভাবে `Suggestion-Student-debug-apk` তৈরি হয়।
     * Signed Release APK বানাতে GitHub Secrets-এ `KEYSTORE_BASE64`, `STORE_PASSWORD`,
       `KEY_PASSWORD` যোগ করে `Actions -> Build Android APK -> Run workflow -> release` দিন।
     * বিস্তারিত গাইড: `EXPORT_ANDROID_STUDIO/SIGNED_RELEASE_APK_GITHUB_GUIDE.md`
৭. Release / Play Store Signed APK বা AAB (Android Studio দিয়ে) বানাতে:
   Build -> Generate Signed App Bundle / APK...
   আপনার নিজের upload keystore (`my-upload-key.jks`, alias: `upload`) সিলেক্ট বা তৈরি করুন
   এবং তার SHA-1 / SHA-256 Firebase Console-এ যুক্ত করে নতুন `google-services.json` বসান।
   নিরাপত্তা নোট: Debug ও Release উভয় বিল্ডেই প্রোডাকশন লগইন (Username/Password +
   Single-Device Binding + 30-day Offline Grace) এবং PDF রিডারে FLAG_SECURE চালু আছে।
   রিলিজ বিল্ডে R8 minification + resource shrinking + `bn/en` locale filter চালু থাকে।

[অন্তর্ভুক্ত Firebase, Database ও ডকুমেন্টেশন ফাইলসমূহ]
- PROJECT_COMPLETE_HANDOFF.txt  (সম্পূর্ণ প্রজেক্ট ও AI Handoff গাইড)
- app/google-services.json
- app/src/main/res/values/firebase_applet_config.xml
- firestore.rules  (Production Zero-Trust Firestore Security Rules — Deployed)
- firebase.json & firebase-blueprint.json  (19-Collection Database Schema & Config)
- firestore.test.js  (8/8 Passing Rules Unit Tests)
- backend/sohocor-proxy/  (Optional Multi-Provider AI Failover Proxy + .env.example)
- backend/scripts/disconnect-legacy-sessions.js  (Non-destructive session reset script)
- debug.keystore.base64
- gradle/libs.versions.toml ও gradle/wrapper/

[RAM টিপস]
যদি আপনার PC-তে 8GB বা তার কম RAM থাকে এবং Gradle Sync ধীর হয়,
তবে gradle.properties ফাইলের `org.gradle.jvmargs=-Xmx4g` বদলে `-Xmx2048m` করুন।
============================================================
