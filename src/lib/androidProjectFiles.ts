export interface AndroidProjectFile {
  path: string;
  language: 'kotlin' | 'xml' | 'gradle' | 'properties' | 'markdown';
  descriptionBn: string;
  descriptionEn: string;
  content: string;
}

export function sanitizeWsUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
      return 'wss://your-mirrordesk-host/ws';
    }
    // Strip any quote/backslash/control chars to keep Kotlin string literals safe
    return parsed.toString().replace(/["'\\\r\n\t]/g, '');
  } catch {
    return 'wss://your-mirrordesk-host/ws';
  }
}

export function generateAndroidProjectFiles(rawServerWsUrl: string): AndroidProjectFile[] {
  const serverWsUrl = sanitizeWsUrl(rawServerWsUrl);

  return [
    {
      path: 'MirrorDesk-Android/settings.gradle.kts',
      language: 'gradle',
      descriptionBn: 'Android Studio প্রজেক্ট ও মডিউল কনফিগারেশন',
      descriptionEn: 'Android Studio root project settings and module registry',
      content: `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "MirrorDeskAndroid"
include(":app")
`,
    },
    {
      path: 'MirrorDesk-Android/build.gradle.kts',
      language: 'gradle',
      descriptionBn: 'রুট Gradle প্লাগইন (Android + Kotlin)',
      descriptionEn: 'Root Gradle build script declaring Android and Kotlin plugins',
      content: `plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}
`,
    },
    {
      path: 'MirrorDesk-Android/gradle.properties',
      language: 'properties',
      descriptionBn: 'AndroidX ও Gradle মেমরি সেটিংস',
      descriptionEn: 'AndroidX and Gradle build properties',
      content: `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`,
    },
    {
      path: 'MirrorDesk-Android/app/build.gradle.kts',
      language: 'gradle',
      descriptionBn: 'অ্যাপ ডিপেনডেন্সি (OkHttp WebSocket, Material, AndroidX)',
      descriptionEn: 'App module Gradle config with OkHttp WebSocket and Material dependencies',
      content: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.mirrordesk.android"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.mirrordesk.android"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
}
`,
    },
    {
      path: 'MirrorDesk-Android/app/src/main/AndroidManifest.xml',
      language: 'xml',
      descriptionBn: 'স্ক্রিন ক্যাপচার, ইন্টারনেট ও Accessibility সার্ভিস পারমিশন',
      descriptionEn: 'Permissions and service declarations for MediaProjection and AccessibilityService',
      content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.KILL_BACKGROUND_PROCESSES" />
    <uses-permission android:name="android.permission.QUERY_ALL_PACKAGES" />

    <application
        android:allowBackup="false"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.Material3.DayNight.NoActionBar"
        android:usesCleartextTraffic="true">

        <activity
            android:name=".MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <service
            android:name=".ScreenMirrorService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaProjection" />

        <service
            android:name=".RemoteControlAccessibilityService"
            android:exported="true"
            android:label="@string/accessibility_service_label"
            android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE">
            <intent-filter>
                <action android:name="android.accessibilityservice.AccessibilityService" />
            </intent-filter>
            <meta-data
                android:name="android.accessibilityservice"
                android:resource="@xml/accessibility_service_config" />
        </service>
    </application>
</manifest>
`,
    },
    {
      path: 'MirrorDesk-Android/app/src/main/res/xml/accessibility_service_config.xml',
      language: 'xml',
      descriptionBn: 'মাউস টাচ, সোয়াইপ ও কিবোর্ড ইনপুটের জন্য Accessibility কনফিগ',
      descriptionEn: 'Accessibility service capabilities enabling gesture dispatch and text input',
      content: `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged|typeViewFocused"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault|flagRetrieveInteractiveWindows|flagReportViewIds"
    android:canPerformGestures="true"
    android:canRetrieveWindowContent="true"
    android:description="@string/accessibility_service_description"
    android:notificationTimeout="50" />
`,
    },
    {
      path: 'MirrorDesk-Android/app/src/main/res/values/strings.xml',
      language: 'xml',
      descriptionBn: 'অ্যাপের নাম ও সার্ভিস বিবরণ',
      descriptionEn: 'Application display strings',
      content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">MirrorDesk</string>
    <string name="accessibility_service_label">MirrorDesk Remote Control</string>
    <string name="accessibility_service_description">Allows MirrorDesk PC Web App to tap, swipe, scroll, type text, and navigate your phone remotely.</string>
</resources>
`,
    },
    {
      path: 'MirrorDesk-Android/app/src/main/res/layout/activity_main.xml',
      language: 'xml',
      descriptionBn: 'Android অ্যাপের মেইন স্ক্রিন UI (সার্ভার URL, কোড ও ফাইল ট্রান্সফার)',
      descriptionEn: 'Native Material layout for pairing code, Accessibility toggle, Start/Stop mirror, and file upload',
      content: `<?xml version="1.0" encoding="utf-8"?>
<ScrollView xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="#F8FAFC"
    android:padding="20dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="vertical">

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="MirrorDesk Android"
            android:textColor="#0F172A"
            android:textSize="24sp"
            android:textStyle="bold" />

        <TextView
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="6dp"
            android:text="Stream your full phone screen to MirrorDesk PC Web App over Wi-Fi or Internet and control it with PC mouse and keyboard."
            android:textColor="#475569"
            android:textSize="14sp" />

        <TextView
            android:id="@+id/tvStatus"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="16dp"
            android:background="#FFFFFF"
            android:padding="14dp"
            android:text="Status: Ready to pair"
            android:textColor="#1E293B"
            android:textSize="13sp"
            android:textStyle="bold" />

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_marginTop="18dp"
            android:text="PC Web App WebSocket URL (Wi-Fi / Internet)"
            android:textColor="#334155"
            android:textSize="12sp"
            android:textStyle="bold" />

        <EditText
            android:id="@+id/etServerUrl"
            android:layout_width="match_parent"
            android:layout_height="48dp"
            android:layout_marginTop="6dp"
            android:background="#FFFFFF"
            android:hint="wss://your-host/ws"
            android:inputType="textUri"
            android:paddingHorizontal="12dp"
            android:textColor="#0F172A"
            android:textSize="13sp" />

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_marginTop="14dp"
            android:text="6-Character Pairing Code (Shown on PC Chrome)"
            android:textColor="#334155"
            android:textSize="12sp"
            android:textStyle="bold" />

        <EditText
            android:id="@+id/etRoomCode"
            android:layout_width="match_parent"
            android:layout_height="52dp"
            android:layout_marginTop="6dp"
            android:background="#FFFFFF"
            android:hint="e.g. AB12CD"
            android:inputType="textCapCharacters"
            android:maxLength="6"
            android:paddingHorizontal="14dp"
            android:textAllCaps="true"
            android:textColor="#0F172A"
            android:textSize="18sp"
            android:textStyle="bold" />

        <Button
            android:id="@+id/btnAccessibility"
            android:layout_width="match_parent"
            android:layout_height="50dp"
            android:layout_marginTop="18dp"
            android:backgroundTint="#1E293B"
            android:text="1. Enable Mouse &amp; Keyboard Accessibility"
            android:textColor="#FFFFFF" />

        <Button
            android:id="@+id/btnStartMirror"
            android:layout_width="match_parent"
            android:layout_height="52dp"
            android:layout_marginTop="10dp"
            android:backgroundTint="#2563EB"
            android:text="2. Start Live Screen Mirror &amp; Control"
            android:textColor="#FFFFFF" />

        <Button
            android:id="@+id/btnSendFile"
            android:layout_width="match_parent"
            android:layout_height="48dp"
            android:layout_marginTop="10dp"
            android:backgroundTint="#0F766E"
            android:text="Send File from Phone to PC"
            android:textColor="#FFFFFF" />

        <Button
            android:id="@+id/btnStopMirror"
            android:layout_width="match_parent"
            android:layout_height="48dp"
            android:layout_marginTop="10dp"
            android:backgroundTint="#DC2626"
            android:text="Stop Mirroring"
            android:textColor="#FFFFFF" />
    </LinearLayout>
</ScrollView>
`,
    },
    {
      path: 'MirrorDesk-Android/app/src/main/java/com/mirrordesk/android/RemoteControlAccessibilityService.kt',
      language: 'kotlin',
      descriptionBn: 'PC মাউস (Touch/Swipe/Scroll), PC কিবোর্ড টাইপিং ও হার্ডওয়্যার বাটন কন্ট্রোল সার্ভিস',
      descriptionEn: 'OS-level mouse gesture injection, Bengali/English text input, and Android hardware key control',
      content: `package com.mirrordesk.android

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Context
import android.graphics.Path
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONObject

class RemoteControlAccessibilityService : AccessibilityService() {

    companion object {
        @Volatile
        var instance: RemoteControlAccessibilityService? = null

        val isRunning: Boolean
            get() = instance != null
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onDestroy() {
        instance = null
        super.onDestroy()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit
    override fun onInterrupt() = Unit

    fun handleControlEvent(eventJson: JSONObject) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return

        val metrics = resources.displayMetrics
        val screenW = metrics.widthPixels.toFloat()
        val screenH = metrics.heightPixels.toFloat()

        when (eventJson.optString("kind")) {
            "tap" -> {
                val x = clampNorm(eventJson.optDouble("x", 0.5)) * screenW
                val y = clampNorm(eventJson.optDouble("y", 0.5)) * screenH
                val path = Path().apply { moveTo(x, y) }
                val stroke = GestureDescription.StrokeDescription(path, 0L, 45L)
                dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
            }

            "swipe" -> {
                val x1 = clampNorm(eventJson.optDouble("x", 0.5)) * screenW
                val y1 = clampNorm(eventJson.optDouble("y", 0.5)) * screenH
                val x2 = clampNorm(eventJson.optDouble("x2", 0.5)) * screenW
                val y2 = clampNorm(eventJson.optDouble("y2", 0.5)) * screenH
                val duration = eventJson.optLong("durationMs", 240L).coerceIn(70L, 1400L)
                val path = Path().apply {
                    moveTo(x1, y1)
                    lineTo(x2, y2)
                }
                val stroke = GestureDescription.StrokeDescription(path, 0L, duration)
                dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
            }

            "scroll" -> {
                val cx = clampNorm(eventJson.optDouble("x", 0.5)) * screenW
                val cy = clampNorm(eventJson.optDouble("y", 0.5)) * screenH
                val deltaY = eventJson.optDouble("deltaY", 0.0)
                val dir = if (deltaY > 0) -1f else 1f
                val targetY = (cy + dir * (screenH * 0.22f)).coerceIn(80f, screenH - 80f)
                val path = Path().apply {
                    moveTo(cx, cy)
                    lineTo(cx, targetY)
                }
                val stroke = GestureDescription.StrokeDescription(path, 0L, 180L)
                dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
            }

            "text" -> {
                val incoming = eventJson.optString("text", "")
                if (incoming.isNotEmpty()) {
                    appendTextToFocusedInput(incoming)
                }
            }

            "hardware" -> {
                handleHardwareAction(eventJson.optString("action"))
            }
        }
    }

    private fun handleHardwareAction(action: String) {
        val audio = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        when (action) {
            "back" -> performGlobalAction(GLOBAL_ACTION_BACK)
            "home" -> performGlobalAction(GLOBAL_ACTION_HOME)
            "recents" -> performGlobalAction(GLOBAL_ACTION_RECENTS)
            "power" -> performGlobalAction(GLOBAL_ACTION_POWER_DIALOG)
            "volume_up" -> audio?.adjustStreamVolume(
                AudioManager.STREAM_MUSIC,
                AudioManager.ADJUST_RAISE,
                AudioManager.FLAG_SHOW_UI
            )
            "volume_down" -> audio?.adjustStreamVolume(
                AudioManager.STREAM_MUSIC,
                AudioManager.ADJUST_LOWER,
                AudioManager.FLAG_SHOW_UI
            )
            "backspace" -> deleteLastCharInFocusedInput()
            "enter" -> {
                val focused = findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                if (focused != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    focused.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id)
                }
            }
        }
    }

    private fun appendTextToFocusedInput(textToAdd: String) {
        val focused = findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return
        val existing = focused.text?.toString() ?: ""
        val hint = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) focused.hintText?.toString() else null
        val base = if (hint != null && existing == hint) "" else existing
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, base + textToAdd)
        }
        focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }

    private fun deleteLastCharInFocusedInput() {
        val focused = findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return
        val existing = focused.text?.toString() ?: ""
        if (existing.isEmpty()) return
        val args = Bundle().apply {
            putCharSequence(
                AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                existing.dropLast(1)
            )
        }
        focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }

    private fun clampNorm(value: Double): Float {
        if (!value.isFinite()) return 0.5f
        return value.toFloat().coerceIn(0f, 1f)
    }
}
`,
    },
    {
      path: 'MirrorDesk-Android/app/src/main/java/com/mirrordesk/android/ScreenMirrorService.kt',
      language: 'kotlin',
      descriptionBn: 'MediaProjection লাইভ স্ক্রিন স্ট্রিম, অ্যাপ ওপেন/বন্ধ, ফাইল আদান-প্রদান ও ক্লিপবোর্ড সার্ভিস',
      descriptionEn: 'Foreground MediaProjection service streaming screen frames, launching/closing apps, syncing clipboard, and transferring files over WebSocket',
      content: `package com.mirrordesk.android

import android.app.Activity
import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class ScreenMirrorService : Service() {

    companion object {
        const val EXTRA_SERVER_URL = "extra_server_url"
        const val EXTRA_ROOM_CODE = "extra_room_code"
        const val EXTRA_RESULT_CODE = "extra_result_code"
        const val EXTRA_RESULT_DATA = "extra_result_data"
        const val ACTION_STOP = "com.mirrordesk.android.STOP"

        private const val CHANNEL_ID = "mirrordesk_mirror_channel"
        private const val NOTIF_ID = 1001
        private const val MAX_FILE_BYTES = 10 * 1024 * 1024
        private val PACKAGE_REGEX = Regex("^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z0-9_]+)+$")

        @Volatile
        var instance: ScreenMirrorService? = null

        @Volatile
        var statusListener: ((String) -> Unit)? = null
    }

    private val client = OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .build()

    private var webSocket: WebSocket? = null
    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var captureThread: HandlerThread? = null
    private var captureHandler: Handler? = null
    private val mainHandler = Handler(Looper.getMainLooper())

    private var roomCode: String = ""
    private var lastFrameSentAt = 0L
    private val isProcessingFrame = AtomicBoolean(false)

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }

        instance = this
        createNotificationChannel()
        val fgType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
        } else {
            0
        }
        ServiceCompat.startForeground(
            this,
            NOTIF_ID,
            buildNotification("MirrorDesk active — streaming to PC"),
            fgType
        )

        val serverUrl = intent?.getStringExtra(EXTRA_SERVER_URL) ?: return START_NOT_STICKY
        roomCode = (intent.getStringExtra(EXTRA_ROOM_CODE) ?: "").uppercase()
        val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
        val resultData = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra(EXTRA_RESULT_DATA)
        }

        if (resultCode != Activity.RESULT_OK || resultData == null || roomCode.length != 6) {
            updateStatus("Error: Invalid screen capture permission or room code.")
            stopSelf()
            return START_NOT_STICKY
        }

        connectWebSocket(serverUrl)
        startScreenCapture(resultCode, resultData)
        return START_NOT_STICKY
    }

    private fun connectWebSocket(serverUrl: String) {
        updateStatus("Connecting to PC Web App...")
        val request = Request.Builder().url(serverUrl).build()
        webSocket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(ws: WebSocket, response: Response) {
                val metrics = resources.displayMetrics
                val deviceInfo = JSONObject().apply {
                    put("model", "\${Build.MANUFACTURER} \${Build.MODEL}")
                    put("platform", "Android \${Build.VERSION.RELEASE} (Native App)")
                    put("width", metrics.widthPixels)
                    put("height", metrics.heightPixels)
                    put("source", "screen")
                    put("networkMode", "internet-relay")
                }
                val joinMsg = JSONObject().apply {
                    put("type", "join")
                    put("roomCode", roomCode)
                    put("role", "mobile")
                    put("deviceInfo", deviceInfo)
                }
                ws.send(joinMsg.toString())
                sendInstalledApps(ws)
                updateStatus("Connected to PC (Room: $roomCode)")
            }

            override fun onMessage(ws: WebSocket, text: String) {
                try {
                    val json = JSONObject(text)
                    when (json.optString("type")) {
                        "control" -> {
                            val ev = json.optJSONObject("event") ?: return
                            RemoteControlAccessibilityService.instance?.handleControlEvent(ev)
                        }
                        "app-action" -> {
                            val payload = json.optJSONObject("payload") ?: return
                            handleAppAction(ws, payload)
                        }
                        "file-transfer" -> {
                            val fileObj = json.optJSONObject("file") ?: return
                            saveIncomingFile(fileObj)
                        }
                        "clipboard" -> {
                            val payload = json.optJSONObject("payload") ?: return
                            val clipText = payload.optString("text", "")
                            if (clipText.isNotEmpty()) {
                                mainHandler.post {
                                    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                    cm.setPrimaryClip(ClipData.newPlainText("MirrorDesk", clipText))
                                    Toast.makeText(applicationContext, "Clipboard synced from PC", Toast.LENGTH_SHORT).show()
                                }
                            }
                        }
                        "room-status" -> {
                            if (json.optBoolean("pcConnected", false)) {
                                sendInstalledApps(ws)
                            }
                        }
                        "error" -> updateStatus("Server error: \${json.optString("message")}")
                    }
                } catch (_: Exception) {
                    // Ignore malformed messages
                }
            }

            override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                updateStatus("Disconnected: \${t.message ?: "Network error"}")
            }

            override fun onClosed(ws: WebSocket, code: Int, reason: String) {
                updateStatus("Disconnected from PC")
            }
        })
    }

    private fun startScreenCapture(resultCode: Int, data: Intent) {
        val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        mediaProjection = mpm.getMediaProjection(resultCode, data)

        val metrics = resources.displayMetrics
        val targetWidth = 540
        val targetHeight = ((metrics.heightPixels.toFloat() / metrics.widthPixels.toFloat()) * targetWidth)
            .toInt()
            .coerceIn(720, 1280)

        captureThread = HandlerThread("MirrorDeskCapture").apply { start() }
        captureHandler = Handler(captureThread!!.looper)

        imageReader = ImageReader.newInstance(targetWidth, targetHeight, PixelFormat.RGBA_8888, 2)
        imageReader?.setOnImageAvailableListener({ reader ->
            val now = System.currentTimeMillis()
            if (now - lastFrameSentAt < 85L || !isProcessingFrame.compareAndSet(false, true)) {
                reader.acquireLatestImage()?.close()
                return@setOnImageAvailableListener
            }

            val image = reader.acquireLatestImage()
            if (image == null) {
                isProcessingFrame.set(false)
                return@setOnImageAvailableListener
            }

            try {
                val plane = image.planes[0]
                val buffer = plane.buffer
                val pixelStride = plane.pixelStride
                val rowStride = plane.rowStride
                val rowPadding = rowStride - pixelStride * targetWidth

                val bitmap = Bitmap.createBitmap(
                    targetWidth + rowPadding / pixelStride,
                    targetHeight,
                    Bitmap.Config.ARGB_8888
                )
                bitmap.copyPixelsFromBuffer(buffer)
                val cropped = Bitmap.createBitmap(bitmap, 0, 0, targetWidth, targetHeight)
                bitmap.recycle()

                val baos = ByteArrayOutputStream()
                cropped.compress(Bitmap.CompressFormat.JPEG, 65, baos)
                cropped.recycle()

                val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
                val frameJson = JSONObject().apply {
                    put("type", "frame")
                    put("roomCode", roomCode)
                    put("imageDataUrl", "data:image/jpeg;base64,$b64")
                    put("width", targetWidth)
                    put("height", targetHeight)
                }
                webSocket?.send(frameJson.toString())
                lastFrameSentAt = now
            } catch (_: Exception) {
                // Skip transient frame error
            } finally {
                image.close()
                isProcessingFrame.set(false)
            }
        }, captureHandler)

        virtualDisplay = mediaProjection?.createVirtualDisplay(
            "MirrorDeskVirtualDisplay",
            targetWidth,
            targetHeight,
            metrics.densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            imageReader?.surface,
            null,
            captureHandler
        )
    }

    private fun sendInstalledApps(ws: WebSocket) {
        val launcherIntent = Intent(Intent.ACTION_MAIN, null).apply {
            addCategory(Intent.CATEGORY_LAUNCHER)
        }
        val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            packageManager.queryIntentActivities(launcherIntent, PackageManager.ResolveInfoFlags.of(0))
        } else {
            @Suppress("DEPRECATION")
            packageManager.queryIntentActivities(launcherIntent, 0)
        }

        val appsArr = JSONArray()
        resolved
            .distinctBy { it.activityInfo.packageName }
            .sortedBy { it.loadLabel(packageManager).toString().lowercase() }
            .take(80)
            .forEach { info ->
                appsArr.put(
                    JSONObject().apply {
                        put("packageName", info.activityInfo.packageName)
                        put("name", info.loadLabel(packageManager).toString())
                        put("running", false)
                    }
                )
            }

        val msg = JSONObject().apply {
            put("type", "app-list")
            put("roomCode", roomCode)
            put("apps", appsArr)
        }
        ws.send(msg.toString())
    }

    private fun handleAppAction(ws: WebSocket, payload: JSONObject) {
        when (payload.optString("action")) {
            "list" -> sendInstalledApps(ws)
            "open" -> {
                val pkg = payload.optString("packageName")
                if (!PACKAGE_REGEX.matches(pkg)) return
                val launch = packageManager.getLaunchIntentForPackage(pkg) ?: return
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(launch)
            }
            "close" -> {
                val pkg = payload.optString("packageName")
                if (!PACKAGE_REGEX.matches(pkg)) return
                val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
                am?.killBackgroundProcesses(pkg)
                RemoteControlAccessibilityService.instance?.performGlobalAction(
                    android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_HOME
                )
            }
        }
    }

    private fun saveIncomingFile(fileObj: JSONObject) {
        val rawName = fileObj.optString("name", "mirrordesk-file")
        val mime = fileObj.optString("mimeType", "application/octet-stream")
        val b64 = fileObj.optString("dataBase64", "")
        if (b64.isEmpty()) return

        val safeName = File(rawName).name.replace(Regex("[^A-Za-z0-9._ -]"), "_").take(100)
            .ifBlank { "mirrordesk_file" }
        val bytes = Base64.decode(b64, Base64.DEFAULT)
        if (bytes.size > MAX_FILE_BYTES) return

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                    put(MediaStore.Downloads.MIME_TYPE, mime)
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                }
                val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                if (uri != null) {
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                }
            } else {
                val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                val outFile = File(dir, safeName)
                FileOutputStream(outFile).use { it.write(bytes) }
            }
            mainHandler.post {
                Toast.makeText(applicationContext, "Saved from PC: $safeName", Toast.LENGTH_LONG).show()
            }
        } catch (_: Exception) {
            mainHandler.post {
                Toast.makeText(applicationContext, "Failed to save file: $safeName", Toast.LENGTH_SHORT).show()
            }
        }
    }

    fun sendFileToPc(uri: Uri) {
        val ws = webSocket ?: return
        captureHandler?.post {
            try {
                var fileName = "mobile_file"
                contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                    val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (cursor.moveToFirst() && nameIdx >= 0) {
                        fileName = cursor.getString(nameIdx) ?: fileName
                    }
                }
                val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: return@post
                if (bytes.size > MAX_FILE_BYTES) {
                    mainHandler.post {
                        Toast.makeText(applicationContext, "File exceeds 10 MB limit", Toast.LENGTH_SHORT).show()
                    }
                    return@post
                }
                val mime = contentResolver.getType(uri) ?: "application/octet-stream"
                val fileJson = JSONObject().apply {
                    put("id", "\${System.currentTimeMillis()}")
                    put("name", fileName)
                    put("mimeType", mime)
                    put("size", bytes.size)
                    put("dataBase64", Base64.encodeToString(bytes, Base64.NO_WRAP))
                    put("from", "mobile")
                    put("timestamp", System.currentTimeMillis())
                }
                val msg = JSONObject().apply {
                    put("type", "file-transfer")
                    put("roomCode", roomCode)
                    put("file", fileJson)
                }
                ws.send(msg.toString())
                mainHandler.post {
                    Toast.makeText(applicationContext, "Sent to PC: $fileName", Toast.LENGTH_SHORT).show()
                }
            } catch (_: Exception) {
                mainHandler.post {
                    Toast.makeText(applicationContext, "Could not send file", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    private fun updateStatus(msg: String) {
        mainHandler.post { statusListener?.invoke(msg) }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "MirrorDesk Screen Mirror",
                NotificationManager.IMPORTANCE_LOW
            )
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(content: String): Notification {
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("MirrorDesk")
            .setContentText(content)
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        instance = null
        virtualDisplay?.release()
        imageReader?.close()
        mediaProjection?.stop()
        captureThread?.quitSafely()
        webSocket?.close(1000, "Stopped by user")
        super.onDestroy()
    }
}
`,
    },
    {
      path: 'MirrorDesk-Android/app/src/main/java/com/mirrordesk/android/MainActivity.kt',
      language: 'kotlin',
      descriptionBn: 'মেইন অ্যাক্টিভিটি — পারমিশন, পেয়ারিং কোড, স্ক্রিন শেয়ার ও ফাইল সিলেক্টর',
      descriptionEn: 'Main Android activity managing MediaProjection prompt, Accessibility setup, and file picker',
      content: `package com.mirrordesk.android

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

class MainActivity : AppCompatActivity() {

    companion object {
        // Pre-configured with your live MirrorDesk PC Web App WebSocket URL
        private const val DEFAULT_SERVER_WS_URL = "${serverWsUrl}"
    }

    private lateinit var tvStatus: TextView
    private lateinit var etServerUrl: EditText
    private lateinit var etRoomCode: EditText

    private val screenCaptureLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val serviceIntent = Intent(this, ScreenMirrorService::class.java).apply {
                putExtra(ScreenMirrorService.EXTRA_SERVER_URL, etServerUrl.text.toString().trim())
                putExtra(ScreenMirrorService.EXTRA_ROOM_CODE, etRoomCode.text.toString().trim().uppercase())
                putExtra(ScreenMirrorService.EXTRA_RESULT_CODE, result.resultCode)
                putExtra(ScreenMirrorService.EXTRA_RESULT_DATA, result.data)
            }
            ContextCompat.startForegroundService(this, serviceIntent)
        } else {
            Toast.makeText(this, "Screen capture permission denied", Toast.LENGTH_SHORT).show()
        }
    }

    private val filePickerLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            val svc = ScreenMirrorService.instance
            if (svc == null) {
                Toast.makeText(this, "Start mirroring first before sending files", Toast.LENGTH_SHORT).show()
            } else {
                svc.sendFileToPc(uri)
            }
        }
    }

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        tvStatus = findViewById(R.id.tvStatus)
        etServerUrl = findViewById(R.id.etServerUrl)
        etRoomCode = findViewById(R.id.etRoomCode)

        etServerUrl.setText(DEFAULT_SERVER_WS_URL)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

        ScreenMirrorService.statusListener = { msg ->
            tvStatus.text = "Status: $msg"
        }

        findViewById<Button>(R.id.btnAccessibility).setOnClickListener {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            Toast.makeText(
                this,
                "Find 'MirrorDesk Remote Control' and turn it ON",
                Toast.LENGTH_LONG
            ).show()
        }

        findViewById<Button>(R.id.btnStartMirror).setOnClickListener {
            val code = etRoomCode.text.toString().trim().uppercase()
            if (!Regex("^[A-Z0-9]{6}$").matches(code)) {
                Toast.makeText(this, "Enter the 6-character pairing code from your PC", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            if (!RemoteControlAccessibilityService.isRunning) {
                Toast.makeText(
                    this,
                    "Tip: Enable Accessibility Service first for mouse & keyboard control.",
                    Toast.LENGTH_LONG
                ).show()
            }
            val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            screenCaptureLauncher.launch(mpm.createScreenCaptureIntent())
        }

        findViewById<Button>(R.id.btnSendFile).setOnClickListener {
            filePickerLauncher.launch(arrayOf("*/*"))
        }

        findViewById<Button>(R.id.btnStopMirror).setOnClickListener {
            val stopIntent = Intent(this, ScreenMirrorService::class.java).apply {
                action = ScreenMirrorService.ACTION_STOP
            }
            startService(stopIntent)
            tvStatus.text = "Status: Stopped"
        }
    }

    override fun onResume() {
        super.onResume()
        val accState = if (RemoteControlAccessibilityService.isRunning) "ON" else "OFF"
        if (ScreenMirrorService.instance == null) {
            tvStatus.text = "Status: Ready · Accessibility Control: $accState"
        }
    }
}
`,
    },
    {
      path: 'MirrorDesk-Android/app/proguard-rules.pro',
      language: 'properties',
      descriptionBn: 'ProGuard রিলিজ বিল্ড কনফিগ',
      descriptionEn: 'ProGuard rules file for Android release builds',
      content: `# MirrorDesk Android ProGuard rules
-keep class com.mirrordesk.android.** { *; }
`,
    },
    {
      path: 'MirrorDesk-Android/.github/workflows/build-apk.yml',
      language: 'properties',
      descriptionBn: 'Android Studio ছাড়াই GitHub Actions দিয়ে অটোমেটিক APK তৈরির ওয়ার্কফ্লো',
      descriptionEn: 'GitHub Actions cloud workflow that compiles and uploads MirrorDesk app-debug.apk automatically',
      content: `name: Build MirrorDesk APK

on:
  push:
  workflow_dispatch:

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '17'

      - name: Set up Gradle 8.7
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.7'

      - name: Build Debug APK
        run: gradle assembleDebug --no-daemon

      - name: Upload MirrorDesk APK
        uses: actions/upload-artifact@v4
        with:
          name: MirrorDesk-APK
          path: app/build/outputs/apk/debug/app-debug.apk
`,
    },
    {
      path: 'MirrorDesk-Android/README.md',
      language: 'markdown',
      descriptionBn: 'APK তৈরি (GitHub Cloud বা Android Studio) ও মোবাইলে ইনস্টল করার নির্দেশিকা',
      descriptionEn: 'Instructions to build MirrorDesk APK via GitHub Actions (no Android Studio needed) or Android Studio',
      content: `# MirrorDesk Android App

## Option A: Build APK Online for Free (No Android Studio Needed!)

1. Create a new empty repository on **GitHub.com**.
2. Upload all files inside \`MirrorDesk-Android/\` (including \`.github/workflows/build-apk.yml\`) to the repository.
3. Open the **Actions** tab on GitHub — **Build MirrorDesk APK** runs automatically in ~2 minutes.
4. Click the completed run and download **MirrorDesk-APK** (\`app-debug.apk\`), then install it on your phone!

## Option B: Build Locally in Android Studio

1. Open the \`MirrorDesk-Android\` folder in **Android Studio**.
2. Wait for Gradle Sync to finish.
3. Click **Build -> Build Bundle(s) / APK(s) -> Build APK(s)**.
4. Install \`app/build/outputs/apk/debug/app-debug.apk\` on your Android phone.

## Connect to Your PC Web App

1. Open **MirrorDesk Web App** in Chrome on your PC and copy the **6-character pairing code**.
2. Open **MirrorDesk** on your Android phone.
3. Tap **1. Enable Mouse & Keyboard Accessibility** and enable *MirrorDesk Remote Control*.
4. Enter the **6-character pairing code** (your live WebSocket URL is pre-filled: \`${serverWsUrl}\`).
5. Tap **2. Start Live Screen Mirror & Control** -> **Start now**.
`,
    },
  ];
}
