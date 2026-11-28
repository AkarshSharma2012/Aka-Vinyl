// Runs in CI after `npx cap add android`: drops in the native NowPlaying plugin, declares the
// notification listener, sets the app icon colours and wires release signing from env vars.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const root = 'android/app'
const pkgDir = join(root, 'src/main/java/app/akavinyl/player')
if (!existsSync(root)) throw new Error('android/ is missing: run `npx cap add android` first')

// 1. Native sources (replaces the generated MainActivity).
mkdirSync(pkgDir, { recursive: true })
for (const f of readdirSync('native')) if (f.endsWith('.java')) cpSync(join('native', f), join(pkgDir, f))

// 2. Manifest: the listener service that lets Android share media sessions with us.
const manifestPath = join(root, 'src/main/AndroidManifest.xml')
let manifest = readFileSync(manifestPath, 'utf8')
if (!manifest.includes('MediaListenerService')) {
  const service = `
        <service
            android:name=".MediaListenerService"
            android:label="@string/app_name"
            android:exported="false"
            android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE">
            <intent-filter>
                <action android:name="android.service.notification.NotificationListenerService" />
            </intent-filter>
        </service>
`
  manifest = manifest.replace('</application>', service + '    </application>')
  writeFileSync(manifestPath, manifest)
}

// 3. Release signing and version from env (same scheme as the CI secrets).
const gradlePath = join(root, 'build.gradle')
let gradle = readFileSync(gradlePath, 'utf8')
if (!gradle.includes('KEYSTORE_PATH')) {
  gradle = gradle
    .replace(/versionCode\s+\d+/, 'versionCode((System.getenv("VERSION_CODE") ?: "1") as Integer)')
    .replace(/versionName\s+"[^"]*"/, 'versionName System.getenv("VERSION_NAME") ?: "1.0.0"')
    .replace(
      /buildTypes\s*\{/,
      `signingConfigs {
        release {
            def ks = System.getenv("KEYSTORE_PATH")
            if (ks) {
                storeFile file(ks)
                storeType "pkcs12"
                storePassword System.getenv("KEYSTORE_PASSWORD")
                keyAlias System.getenv("KEY_ALIAS")
                keyPassword System.getenv("KEYSTORE_PASSWORD")
            }
        }
    }
    buildTypes {`,
    )
    .replace(/release\s*\{\s*minifyEnabled/, 'release {\n            if (System.getenv("KEYSTORE_PATH")) signingConfig signingConfigs.release\n            minifyEnabled')
  writeFileSync(gradlePath, gradle)
}
if (!gradle.includes('signingConfig signingConfigs.release')) throw new Error('could not wire release signing into build.gradle')

// 4. Adaptive icon: a record on the brushed body colour.
const res = join(root, 'src/main/res')
const fg = `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
  <path android:fillColor="#111113" android:pathData="M50,58m-24,0a24,24 0,1 1,48 0a24,24 0,1 1,-48 0"/>
  <path android:fillColor="#00000000" android:strokeColor="#2A2A2E" android:strokeWidth="1" android:pathData="M50,58m-17,0a17,17 0,1 1,34 0a17,17 0,1 1,-34 0"/>
  <path android:fillColor="#FF5A1F" android:pathData="M50,58m-8,0a8,8 0,1 1,16 0a8,8 0,1 1,-16 0"/>
  <path android:fillColor="#E6E8EB" android:pathData="M50,58m-1.8,0a1.8,1.8 0,1 1,3.6 0a1.8,1.8 0,1 1,-3.6 0"/>
  <path android:strokeColor="#8D8F93" android:strokeWidth="3" android:strokeLineCap="round" android:pathData="M78,30 L62,62"/>
  <path android:fillColor="#B9BBBF" android:pathData="M78,30m-5,0a5,5 0,1 1,10 0a5,5 0,1 1,-10 0"/>
  <path android:fillColor="#FF5A1F" android:pathData="M62,62m-2.4,0a2.4,2.4 0,1 1,4.8 0a2.4,2.4 0,1 1,-4.8 0"/>
</vector>
`
mkdirSync(join(res, 'drawable'), { recursive: true })
writeFileSync(join(res, 'drawable/ic_launcher_foreground.xml'), fg)
mkdirSync(join(res, 'values'), { recursive: true })
writeFileSync(join(res, 'values/ic_launcher_background.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#E6E8EB</color>\n</resources>\n')
const adaptive = '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@drawable/ic_launcher_foreground"/>\n</adaptive-icon>\n'
mkdirSync(join(res, 'mipmap-anydpi-v26'), { recursive: true })
writeFileSync(join(res, 'mipmap-anydpi-v26/ic_launcher.xml'), adaptive)
writeFileSync(join(res, 'mipmap-anydpi-v26/ic_launcher_round.xml'), adaptive)
// Remove generated foreground PNGs so the vector drawable is the only foreground resource.
for (const d of readdirSync(res)) {
  if (!d.startsWith('mipmap-') || d.includes('anydpi')) continue
  const p = join(res, d, 'ic_launcher_foreground.png')
  if (existsSync(p)) rmSync(p)
}

console.log('android setup: native plugin, listener service, signing, icon')
