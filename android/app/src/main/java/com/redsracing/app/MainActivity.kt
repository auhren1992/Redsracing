package com.redsracing.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.LinearGradient
import android.graphics.Shader
import android.widget.TextView
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.provider.MediaStore
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.animation.AnimationUtils
import android.webkit.*
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import com.google.android.gms.ads.AdListener
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.LoadAdError
import com.google.android.gms.ads.MobileAds
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.messaging.FirebaseMessaging
import com.redsracing.app.databinding.ActivityMainBottomNavBinding
import java.io.File
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.*

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBottomNavBinding
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var cameraPhotoUri: Uri? = null
    private lateinit var fileChooserLauncher: ActivityResultLauncher<Intent>
    private lateinit var permissionLauncher: ActivityResultLauncher<Array<String>>
    private lateinit var notificationPermissionLauncher: ActivityResultLauncher<Array<String>>
    private lateinit var firebaseAuthBridge: FirebaseAuthBridge
    private lateinit var appLockBridge: AppLockBridge
    private var lastFcmToken: String? = null
    private var initialUrl: String? = null
    private var isGuest: Boolean = false
    private var updateDialogShowing = false
    private var optionalUpdateDismissedForBuild = 0
    private var pendingUpdateForced = false
    private var pendingUpdateLatest = 0
    private var pendingUpdateName = ""
    private var pendingUpdateMessage = ""
    private var pendingStoreUrl: String? = null

    private var pendingWebNotificationEnable = false
    /** True after pre-33 Enable opens system notification settings; completed in onResume. */
    private var pendingWebNotificationSettings = false

    /**
     * All in-app WebView navigations must stay on this origin so Firebase Auth
     * (IndexedDB / local persistence) and PasswordCredential / localStorage
     * match the same host used by LoginActivity (www), instead of mixing
     * https://appassets.androidplatform.net (separate storage → sudden sign-out).
     */
    companion object {
        private const val SITE_ORIGIN = "https://www.redsracing.org"

        fun siteUrl(path: String): String {
            val p = path.trim().removePrefix("/")
            return "$SITE_ORIGIN/$p"
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        // targetSdk 36 draws edge-to-edge; without inset handling the tab bar
        // sits under the system gesture/nav bar and looks "missing".
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        binding = ActivityMainBottomNavBinding.inflate(layoutInflater)
        setContentView(binding.root)
        applySystemBarInsets()

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        initialUrl = intent?.getStringExtra("initialUrl")
        isGuest = intent?.getBooleanExtra("guest", false) ?: false
        
        // Remove navigation icon from toolbar
        binding.toolbar.navigationIcon = null
        
        // Set gradient text for toolbar title
        setupToolbarGradient()

        createNotificationChannel()
        initializeFirebaseMessaging()
        binding.updateAvailableBanner.setOnClickListener { openStoreForUpdate() }
        binding.updateAvailableAction.setOnClickListener { openStoreForUpdate() }
        checkAppVersion(promptDialog = true)

        // Camera/media only — keep separate from notification permission so a
        // gallery grant cannot falsely deny a homepage Enable Notifications flow.
        permissionLauncher = registerForActivityResult(
            ActivityResultContracts.RequestMultiplePermissions()
        ) { /* media/camera results handled by system; no web notif side effects */ }

        notificationPermissionLauncher = registerForActivityResult(
            ActivityResultContracts.RequestMultiplePermissions()
        ) { grants ->
            val notifGranted = if (Build.VERSION.SDK_INT >= 33) {
                grants[Manifest.permission.POST_NOTIFICATIONS] == true
            } else {
                true
            }
            if (pendingWebNotificationEnable) {
                pendingWebNotificationEnable = false
                if (notifGranted) {
                    completeNotificationEnableFromWeb(already = false)
                } else {
                    deliverNativeNotifResult(
                        """{"status":"denied","platform":"android","message":"Notification permission denied"}"""
                    )
                }
            } else if (notifGranted) {
                // Startup permission prompt: still subscribe race/schedule topics.
                subscribeRaceAlertTopics()
            }
        }

        fileChooserLauncher = registerForActivityResult(
            ActivityResultContracts.StartActivityForResult()
        ) { activityResult ->
            val resultData = activityResult.data
            val results = mutableListOf<Uri>()

            cameraPhotoUri?.let { uri ->
                if (activityResult.resultCode == RESULT_OK) {
                    results.add(uri)
                }
                cameraPhotoUri = null
            }

            if (resultData != null && activityResult.resultCode == RESULT_OK) {
                val clipData = resultData.clipData
                val dataUri = resultData.data
                if (clipData != null) {
                    for (i in 0 until clipData.itemCount) {
                        results.add(clipData.getItemAt(i).uri)
                    }
                } else if (dataUri != null) {
                    results.add(dataUri)
                }
            }

            filePathCallback?.onReceiveValue(if (results.isNotEmpty()) results.toTypedArray() else null)
            filePathCallback = null
        }

        // Notification permission is owned by the in-page Enable Notifications CTA
        // (native bridge). Do not prompt on cold start — early denials break opt-in.
        clearCacheIfVersionChanged()
        setupWebView(binding.webview)
        setupBottomNavigation()
        setupMenuOverlay()
        
        // Initialize Mobile Ads SDK and load a standard anchored adaptive banner.
        // Keep the slot GONE until an ad loads so we don't leave empty cushion above the tab bar.
        // Avoid getLargeAnchoredAdaptiveBannerAdSize — tall banners distorted the vertical
        // stack and could shove/collapse native chrome after resume.
        try {
            binding.adView.visibility = View.GONE
            MobileAds.initialize(this) {}
            val dm = resources.displayMetrics
            val widthDp = (dm.widthPixels / dm.density).toInt().coerceIn(320, 9999)
            @Suppress("DEPRECATION")
            val adaptive = AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(this, widthDp)
            binding.adView.setAdSize(adaptive)
            binding.adView.adListener = object : AdListener() {
                override fun onAdLoaded() {
                    binding.adView.visibility = View.VISIBLE
                    ensureBottomNavVisible()
                }

                override fun onAdFailedToLoad(error: LoadAdError) {
                    android.util.Log.w("MainActivity", "Banner ad failed: ${error.message}")
                    binding.adView.visibility = View.GONE
                    ensureBottomNavVisible()
                }
            }
            val adRequest = AdRequest.Builder().build()
            binding.adView.loadAd(adRequest)
        } catch (e: Exception) {
            android.util.Log.e("MainActivity", "Failed to initialize ads", e)
            try { binding.adView.visibility = View.GONE } catch (_: Exception) {}
        }

        AppMemoryTrimmer.bind(binding.webview, binding.adView)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (binding.root.findViewById<View>(R.id.menu_overlay)?.visibility == View.VISIBLE) {
                    hideMenuOverlay()
                    return
                }
                if (binding.webview.canGoBack()) binding.webview.goBack() else finish()
            }
        })

        // Handle notification intent if present.
        // If the system restored us (savedInstanceState != null) and the intent
        // has no routing extras, the WebView already restored its state — don't
        // clobber the page the user was on.
        if (savedInstanceState == null || hasRoutingExtras(intent)) {
            if (shouldRunAppBiometricGate()) {
                runAppBiometricGate { handleNotificationIntent(intent) }
            } else {
                handleNotificationIntent(intent)
            }
        }
    }

    private fun shouldRunAppBiometricGate(): Boolean {
        if (isGuest) return false
        return AppLockBridge.shouldGateOnLaunch(this, firebaseAuthBridge)
    }

    private fun runAppBiometricGate(onSuccess: () -> Unit) {
        AppLockBridge.runBiometricPrompt(
            activity = this,
            onSuccess = onSuccess,
            onFailure = {
                Toast.makeText(this, "Not recognized. Try again.", Toast.LENGTH_SHORT).show()
            },
            onCancel = { finish() },
        )
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        // Only route on intents that actually carry routing extras (widget tap,
        // notification tap, or LoginActivity hand-off). A bare ACTION_MAIN from
        // the launcher / recents would otherwise clobber the WebView's current
        // page with the default landing screen.
        if (hasRoutingExtras(intent)) {
            handleNotificationIntent(intent)
        }
    }

    private fun hasRoutingExtras(intent: Intent?): Boolean {
        if (intent == null) return false
        if (!intent.getStringExtra("rr_target").isNullOrBlank()) return true
        val e = intent.extras ?: return false
        return e.containsKey("title") || e.containsKey("body") || e.containsKey("url") ||
            e.containsKey("initialUrl")
    }

    /**
     * Returns a deep-link URL safe to load into the JS-bridged WebView.
     * Only reds racing site hosts are allowed (same origin as the rest of the app).
     * Bare html filenames resolve against [SITE_ORIGIN]. Anything else falls back to home.
     *
     * This prevents an FCM `url` payload (which is trivially attacker-controllable
     * if the server key is ever leaked) from loading an arbitrary URL into a
     * WebView that exposes FirebaseAuthBridge / AndroidAuth / AndroidNotifications
     * to JavaScript.
     */
    private fun sanitizeNotificationUrl(raw: String?): String = DeepLinkPolicy.sanitize(raw)

    override fun onPause() {
        super.onPause()
        AppMemoryTrimmer.onActivityPause(binding.webview, binding.adView)
        // Force WebView to flush localStorage/cookies to disk so auth persists across app restarts
        try {
            CookieManager.getInstance().flush()
        } catch (_: Exception) {}
    }

    override fun onStop() {
        super.onStop()
        // Pause ads only — never clearCache / pauseTimers here (see AppMemoryTrimmer).
        AppMemoryTrimmer.onTrimMemory(
            android.content.ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN,
            binding.webview,
            binding.adView,
        )
        try {
            CookieManager.getInstance().flush()
        } catch (_: Exception) {}
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (!::binding.isInitialized) return
        AppMemoryTrimmer.onTrimMemory(level, binding.webview, binding.adView)
    }

    @Deprecated("Deprecated in Java")
    override fun onLowMemory() {
        super.onLowMemory()
        if (!::binding.isInitialized) return
        AppMemoryTrimmer.onTrimMemory(
            android.content.ComponentCallbacks2.TRIM_MEMORY_BACKGROUND,
            binding.webview,
            binding.adView,
        )
    }

    override fun onDestroy() {
        // Release any pending file chooser callback; leaving it unset leaks the
        // WebView's ValueCallback and can wedge the next chooser invocation.
        filePathCallback?.onReceiveValue(null)
        filePathCallback = null
        // Tear down WebView + AdView so we don't leak bitmaps across recreation.
        if (::binding.isInitialized) {
            AppMemoryTrimmer.onActivityDestroy(binding.webview, binding.adView)
        }
        super.onDestroy()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        try { binding.webview.saveState(outState) } catch (_: Throwable) {}
    }

    override fun onRestoreInstanceState(savedInstanceState: Bundle) {
        super.onRestoreInstanceState(savedInstanceState)
        try { binding.webview.restoreState(savedInstanceState) } catch (_: Throwable) {}
    }
    
    private fun handleNotificationIntent(intent: Intent?) {
        // Widget tap: rr_target=schedule (or any other page key) opens that page.
        intent?.getStringExtra("rr_target")?.let { target ->
            val page = when (target.lowercase()) {
                "schedule" -> "schedule.html"
                "live" -> "live.html"
                "recaps" -> "recaps.html"
                "predictions" -> "predictions.html"
                "gallery" -> "gallery.html"
                else -> null
            }
            if (page != null) {
                val url = siteUrl(page)
                android.util.Log.d("MainActivity", "Opening from widget: $url")
                binding.webview.loadUrl(url)
                return
            }
        }
        intent?.extras?.let { extras ->
            // Check if this intent came from a notification
            val hasNotificationData = extras.containsKey("title") ||
                                     extras.containsKey("body") ||
                                     extras.containsKey("url")

            if (hasNotificationData) {
                // Notification was tapped — navigate to the home page (NOT
                // admin-console; non-admin users were being dropped on a page
                // they cannot use) unless the payload specifies an allowed URL.
                val rawUrl = extras.getString("url")
                val url = sanitizeNotificationUrl(rawUrl)
                android.util.Log.d("MainActivity", "Opening from notification: $url")
                binding.webview.loadUrl(url)
                return
            }
        }
        
        // No notification data - honor explicit initialUrl when present (LoginActivity flow)
        val next = intent?.getStringExtra("initialUrl") ?: initialUrl
        val guest = intent?.getBooleanExtra("guest", false) ?: isGuest
        if (!next.isNullOrBlank()) {
            binding.webview.loadUrl(next)
            return
        }

        // Otherwise route based on saved auth / guest mode
        if (guest || isPersistedGuestMode()) {
            isGuest = true
            binding.webview.loadUrl(siteUrl("index.html"))
            return
        }
        checkAuthAndRoute()
    }

    /** Guest continue stores mode=guest in app_prefs so cold start keeps MainActivity. */
    private fun isPersistedGuestMode(): Boolean {
        return try {
            val prefs = getSharedPreferences("app_prefs", Context.MODE_PRIVATE)
            prefs.getBoolean("remember_choice", false) &&
                prefs.getString("mode", null) == "guest"
        } catch (_: Exception) {
            false
        }
    }

    private fun setupToolbarGradient() {
        // Find the TextView inside the toolbar
        for (i in 0 until binding.toolbar.childCount) {
            val child = binding.toolbar.getChildAt(i)
            if (child is TextView) {
                child.post {
                    val paint = child.paint
                    val width = paint.measureText(child.text.toString())
                    val shader = LinearGradient(
                        0f, 0f, width, 0f,
                        intArrayOf(
                            0xFF3b82f6.toInt(),  // Blue
                            0xFFfbbf24.toInt()   // Yellow
                        ),
                        null,
                        Shader.TileMode.CLAMP
                    )
                    child.paint.shader = shader
                }
                break
            }
        }
    }

    /**
     * Pad chrome for status / gesture bars under targetSdk 36 edge-to-edge.
     * Root no longer uses fitsSystemWindows (that fought edge-to-edge and buried the tabs).
     * Material auto-insets on the tab bar are disabled in XML so we own bottom padding.
     */
    private fun applySystemBarInsets() {
        val labelPad = (2 * resources.displayMetrics.density).toInt()
        ViewCompat.setOnApplyWindowInsetsListener(binding.toolbar) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.updatePadding(top = bars.top)
            insets
        }
        ViewCompat.setOnApplyWindowInsetsListener(binding.bottomNav) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.updatePadding(bottom = bars.bottom + labelPad)
            view.visibility = View.VISIBLE
            insets
        }
        ViewCompat.requestApplyInsets(binding.root)
    }

    /** Keep the native tab bar visible after resume / inset races / WebView redraws. */
    private fun ensureBottomNavVisible(clearStuckOverlay: Boolean = false) {
        if (!::binding.isInitialized) return
        if (clearStuckOverlay) {
            // Stuck Drivers/Racing sheet after process restore must not cover chrome.
            binding.root.findViewById<View>(R.id.menu_overlay)?.let { overlay ->
                if (overlay.visibility == View.VISIBLE) {
                    overlay.clearAnimation()
                    overlay.visibility = View.GONE
                }
            }
        }
        val nav = binding.bottomNav
        nav.visibility = View.VISIBLE
        nav.alpha = 1f
        nav.translationY = 0f
        nav.translationZ = 16f * resources.displayMetrics.density
        nav.elevation = 16f * resources.displayMetrics.density
        // LinearLayout last-child already keeps WebView above the bar; still
        // bringToFront + requestLayout in case compositor restore left a bad transform.
        nav.bringToFront()
        nav.requestLayout()
        ViewCompat.requestApplyInsets(nav)
        ViewCompat.requestApplyInsets(binding.root)
        nav.post {
            if (!::binding.isInitialized) return@post
            binding.bottomNav.visibility = View.VISIBLE
            binding.bottomNav.alpha = 1f
            binding.bottomNav.translationY = 0f
            binding.bottomNav.bringToFront()
        }
    }

    private fun setupBottomNavigation() {
        ensureBottomNavVisible()
        binding.bottomNav.setOnItemSelectedListener { item ->
            when (item.itemId) {
                R.id.nav_home -> {
                    binding.webview.loadUrl(siteUrl("index.html"))
                    hideMenuOverlay()
                    true
                }
                R.id.nav_drivers -> {
                    showDriversMenu()
                    true
                }
                R.id.nav_racing -> {
                    showRacingMenu()
                    true
                }
                R.id.nav_community -> {
                    showCommunityMenu()
                    true
                }
                R.id.nav_more -> {
                    showMoreMenu()
                    true
                }
                else -> false
            }
        }
    }

    private fun setupMenuOverlay() {
        // Attach over the WebView only so Drivers/Racing/etc. sheets never cover
        // the native tab bar (previous root MATCH_PARENT overlay hid it entirely).
        val overlay = layoutInflater.inflate(R.layout.menu_overlay, binding.webviewContainer, false)
        binding.webviewContainer.addView(overlay)
        binding.bottomNav.bringToFront()

        overlay.setOnClickListener {
            hideMenuOverlay()
        }
    }

    private fun showDriversMenu() {
        val items = listOf(
            MenuItem("", "Jon Kirsch #8", "", isHeader = true),
            MenuItem("👤", "Profile", "jon.html"),
            MenuItem("📸", "Gallery", "gallery.html"),
            MenuItem("📊", "Race Results", "jon-results.html"),
            MenuItem("🗂️", "K1 Karting Archive", "jons.html"),
            MenuItem("", "Jonny Kirsch #88", "", isHeader = true),
            MenuItem("👤", "Profile", "jonny.html"),
            MenuItem("📸", "Gallery", "jonny-gallery.html"),
            MenuItem("📊", "Race Results", "jonny-results.html"),
            MenuItem("", "Team", "", isHeader = true),
            MenuItem("👥", "Team Home", "team.html"),
            MenuItem("🏆", "Team Legends", "legends.html")
        )
        showMenuOverlay("Drivers", items)
    }

    private fun showRacingMenu() {
        val items = listOf(
            MenuItem("", "Live", "", isHeader = true),
            MenuItem("🔴", "Live Race", "live.html"),
            MenuItem("⏱️", "Next Race Hub", "next-race.html"),
            MenuItem("", "Season", "", isHeader = true),
            MenuItem("📅", "Schedule", "schedule.html"),
            MenuItem("📊", "Season Stats", "stats.html"),
            MenuItem("🏁", "Race Recaps", "recaps.html"),
            MenuItem("🏆", "Leaderboard", "leaderboard.html"),
            MenuItem("", "Media", "", isHeader = true),
            MenuItem("🗺️", "Track Guides", "tracks.html"),
            MenuItem("🎥", "Videos", "videos.html")
        )
        showMenuOverlay("Racing", items)
    }

    private fun showCommunityMenu() {
        val items = listOf(
            MenuItem("", "Interact", "", isHeader = true),
            MenuItem("🏆", "Predictions", "predictions.html"),
            MenuItem("📣", "Fan Wall", "fan-wall.html"),
            MenuItem("❓", "Q&A", "qna.html"),
            MenuItem("💬", "Feedback", "feedback.html"),
            MenuItem("", "Info", "", isHeader = true),
            MenuItem("ℹ️", "About Us", "about.html"),
            MenuItem("📞", "Contact", "contact.html"),
            MenuItem("📖", "Racing Guide", "racing-guide.html"),
            MenuItem("💰", "Sponsorship", "sponsorship.html")
        )
        showMenuOverlay("Community", items)
    }

    private fun showMoreMenu() {
        // Check login state and admin role from cached localStorage values
        binding.webview.evaluateJavascript(
            "(function(){ try { var l=!!localStorage.getItem('rr_auth_uid'); var r=localStorage.getItem('rr_user_role')||''; return JSON.stringify({l:l,r:r}); } catch(e){ return '{\"l\":false,\"r\":\"\"}'; } })();"
        ) { result ->
            val clean = result?.trim()?.removeSurrounding("\"")?.replace("\\\"", "\"") ?: ""
            val isLoggedIn = clean.contains("\"l\":true")
            val isAdmin = clean.contains("\"r\":\"admin\"")
            
            val items = mutableListOf<MenuItem>()
            items.add(MenuItem("", "Account", "", isHeader = true))
            items.add(MenuItem("👤", "My Profile", "profile.html"))
            
            if (isLoggedIn) {
                if (isAdmin) {
                    items.add(MenuItem("", "Admin", "", isHeader = true))
                    items.add(MenuItem("📊", "Admin Console", "admin-console.html"))
                }
                items.add(MenuItem("", "", "", isHeader = true))
                items.add(MenuItem("⚙️", "Settings", "settings.html"))
                items.add(MenuItem("🚪", "Sign Out", "javascript:logout"))
            } else {
                items.add(MenuItem("", "Get Started", "", isHeader = true))
                items.add(MenuItem("🔐", "Sign In", "login.html"))
                items.add(MenuItem("✏️", "Create Account", "signup.html"))
                items.add(MenuItem("⚙️", "Settings", "settings.html"))
            }
            
            runOnUiThread {
                showMenuOverlay("More", items)
            }
        }
    }

    private fun showMenuOverlay(title: String, items: List<MenuItem>) {
        val overlay = binding.root.findViewById<View>(R.id.menu_overlay)
        val menuTitle = overlay.findViewById<TextView>(R.id.menu_title)
        val recyclerView = overlay.findViewById<RecyclerView>(R.id.menu_items)

        menuTitle.text = title
        recyclerView.layoutManager = LinearLayoutManager(this)
        recyclerView.adapter = MenuAdapter(items) { item ->
            if (item.url == "javascript:logout") {
                // Full logout — Firebase + markers + native bridge, then clear
                // WebView cookies/storage so the next session cannot revive auth.
                binding.webview.evaluateJavascript(
                    """
                    (async function() {
                        try {
                            try {
                              const m = await import('/assets/js/auth-utils.js');
                              if (m && m.safeSignOut) { await m.safeSignOut(); }
                            } catch (e1) {
                              try {
                                const { getAuth, signOut } = await import('https://www.gstatic.com/firebasejs/9.22.0/firebase-auth.js');
                                await signOut(getAuth());
                              } catch (e2) {}
                              try { localStorage.removeItem('redsracing_user'); } catch (e3) {}
                              try { localStorage.removeItem('rr_auth_uid'); } catch (e3) {}
                              try { localStorage.removeItem('rr_user_name'); } catch (e3) {}
                              try { localStorage.removeItem('rr_user_role'); } catch (e3) {}
                              try { localStorage.removeItem('rr_guest_ok'); } catch (e3) {}
                              try { if (window.FirebaseAuthBridge) window.FirebaseAuthBridge.clearAllAuth(); } catch (e3) {}
                            }
                            try { if (window.AndroidAuth) window.AndroidAuth.onLogout(); } catch (e4) {}
                            window.location.href = 'https://www.redsracing.org/login.html';
                        } catch(e) {
                            console.error('Logout error:', e);
                            window.location.href = 'https://www.redsracing.org/login.html';
                        }
                    })();
                    """.trimIndent()
                ) { _ ->
                    try {
                        CookieManager.getInstance().removeAllCookies(null)
                        CookieManager.getInstance().flush()
                        android.webkit.WebStorage.getInstance().deleteAllData()
                    } catch (_: Throwable) {}
                    firebaseAuthBridge.clearAllAuth()
                    if (!isFinishing && !isDestroyed) {
                        startActivity(Intent(this@MainActivity, LoginActivity::class.java))
                        finish()
                    }
                }
                hideMenuOverlay()
            } else if (item.url == "login.html") {
                startActivity(Intent(this, LoginActivity::class.java))
                hideMenuOverlay()
            } else {
                binding.webview.loadUrl(siteUrl(item.url))
                hideMenuOverlay()
            }
        }

        overlay.visibility = View.VISIBLE
        val fadeIn = AnimationUtils.loadAnimation(this, android.R.anim.fade_in)
        overlay.startAnimation(fadeIn)
    }

    private fun hideMenuOverlay() {
        val overlay = binding.root.findViewById<View>(R.id.menu_overlay) ?: return
        val fadeOut = AnimationUtils.loadAnimation(this, android.R.anim.fade_out)
        overlay.startAnimation(fadeOut)
        overlay.visibility = View.GONE
    }

    private fun clearCacheIfVersionChanged() {
        val prefs = getSharedPreferences("app_prefs", Context.MODE_PRIVATE)
        val savedVersion = prefs.getInt("app_version_code", -1)
        val currentVersion = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0)).longVersionCode.toInt()
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(packageName, 0).versionCode
            }
        } catch (e: Exception) {
            -1
        }

        if (savedVersion != currentVersion && currentVersion > 0) {
            // Flush WebView disk/HTTP cache whenever the APK version changes. Hosted
            // pages (admin-console.html, mobile-app.css, etc.) otherwise stay stale
            // until the user clears app data. Does not clear localStorage or cookies.
            try {
                binding.webview.clearCache(true)
                binding.webview.clearHistory()
            } catch (e: Exception) {
                android.util.Log.w("MainActivity", "WebView cache clear failed", e)
            }
            prefs.edit().putInt("app_version_code", currentVersion).apply()
            android.util.Log.d("MainActivity", "Version changed $savedVersion -> $currentVersion; WebView cache cleared")
        }
    }

    @Suppress("SetJavaScriptEnabled")
    private fun setupWebView(webView: WebView) {
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        with(webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = false
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = false
            loadWithOverviewMode = true
            useWideViewPort = true
            cacheMode = WebSettings.LOAD_DEFAULT
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = true
            // Safe browsing adds latency on navigations; content is mostly same-origin / asset-pack.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                safeBrowsingEnabled = false
            }
        }

        // Opaque backing + HW layer reduces "white horizontal scan lines" during scroll (GPU tile seams).
        val bg = ContextCompat.getColor(this, R.color.website_background)
        webView.setBackgroundColor(bg)
        webView.overScrollMode = View.OVER_SCROLL_NEVER
        binding.webviewContainer.setBackgroundColor(bg)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
            } catch (_: Throwable) {
            }
        }

        CookieManager.getInstance().setAcceptCookie(true)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)
        }

        // Match iOS: append app id so login-page.js treats this as in-app WebView
        // (Google redirect flow, device credential hints) without replacing Chrome's UA.
        try {
            val base = WebSettings.getDefaultUserAgent(this)
            webView.settings.userAgentString = "$base RedsRacingApp/1.0 Android"
        } catch (_: Throwable) {
        }

        // Mark native shell before page scripts run so mobile-menu-tabs.js / detector
        // skip browser hamburger UX on hosted weblink pages.
        try {
            WebViewCompat.addDocumentStartJavaScript(
                webView,
                """
                try {
                  window.__RR_NATIVE_APP__ = 'android';
                  document.documentElement.classList.add('rr-native-app');
                } catch (e) {}
                """.trimIndent(),
                setOf("*"),
            )
        } catch (_: Throwable) {
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url
                if (NativeAuthAssets.shouldServeFromBundle(url.host, url.path)) {
                    NativeAuthAssets.load(this@MainActivity, url.path ?: "")?.let { return it }
                }
                if (url.host == "appassets.androidplatform.net") {
                    val path = url.encodedPath ?: "/"
                    if (path == "/favicon.ico") {
                        val favicon = Uri.parse("https://appassets.androidplatform.net/assets/www/favicon.svg")
                        assetLoader.shouldInterceptRequest(favicon)?.let { return it }
                    }
                    if (!path.startsWith("/assets/")) {
                        val fixed = Uri.parse("https://appassets.androidplatform.net/assets/www" + (if (path.startsWith("/")) path else "/$path"))
                        assetLoader.shouldInterceptRequest(fixed)?.let { return it }
                    }
                    if (path.startsWith("/assets/") && !path.startsWith("/assets/www/")) {
                        val fixed = Uri.parse("https://appassets.androidplatform.net/assets/www$path")
                        assetLoader.shouldInterceptRequest(fixed)?.let { return it }
                    }
                    return assetLoader.shouldInterceptRequest(url)
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean {
                // The renderer crashed/was killed (usually low memory). Returning
                // true here tells the framework we handled it (default behavior
                // otherwise kills the whole app process). Reload the current page
                // instead of leaving a dead/blank WebView on screen.
                android.util.Log.w("MainActivity", "WebView render process gone: didCrash=${detail?.didCrash()}")
                if (isFinishing || isDestroyed) return true
                try {
                    view?.reload()
                } catch (e: Exception) {
                    android.util.Log.e("MainActivity", "Failed to reload after render process gone", e)
                }
                return true
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url ?: return false
                val urlStr = url.toString()

                // Only kick *specific* Google domains out to the system browser:
                // Play Store + Maps. Sign-in/reCAPTCHA/AdMob consent must stay
                // in the WebView or OAuth round-trips break.
                val host = url.host?.lowercase()
                val openExternally = host == "play.google.com" ||
                    host == "maps.google.com" ||
                    host == "www.google.com" && url.path?.startsWith("/maps") == true ||
                    urlStr.startsWith("intent:") ||
                    urlStr.startsWith("market:")

                if (openExternally) {
                    return try {
                        startActivity(Intent(Intent.ACTION_VIEW, url))
                        true
                    } catch (_: Exception) {
                        false
                    }
                }

                // Handle relative URLs (internal navigation)
                if (!urlStr.startsWith("http") && !urlStr.startsWith("file") && 
                    (urlStr.endsWith(".html") || urlStr.contains(".html"))) {
                    // Extract just the filename from the URL
                    val fileName = url.path?.split("/")?.lastOrNull() ?: urlStr
                    view?.loadUrl(siteUrl(fileName))
                    return true
                }

                return when {
                    urlStr.startsWith("http://") || urlStr.startsWith("https://") || urlStr.startsWith("file://") -> false
                    urlStr.startsWith("tel:") || urlStr.startsWith("mailto:") -> {
                        try { startActivity(Intent(Intent.ACTION_VIEW, url)) } catch (_: Exception) {}
                        true
                    }
                    else -> false
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                ensureBottomNavVisible()

                // Hide website navigation and add bottom padding for bottom nav
                val hideNavJS = """
                    (function(){
                        requestAnimationFrame(function() {
                            var isAdmin = window.location.href.indexOf('admin-console') !== -1;
                            try {
                              document.documentElement.classList.add('rr-native-app');
                              if (document.body) document.body.classList.add('mobile-app');
                            } catch (eMark) {}
                            var header = document.querySelector('header');
                            if (header) {
                                header.style.display = 'none';
                                header.style.visibility = 'hidden';
                                header.style.height = '0';
                                header.style.overflow = 'hidden';
                            }
                            // Homepage web pill strip / any leftover browser nav chrome
                            try {
                              document.querySelectorAll('.home-mobile-bar, nav.home-mobile-bar').forEach(function(el) {
                                el.style.display = 'none';
                                el.style.visibility = 'hidden';
                                el.setAttribute('hidden', 'true');
                                el.setAttribute('aria-hidden', 'true');
                              });
                            } catch (eHome) {}
                            // Remove browser hamburger / tab drawer if page scripts painted them
                            try {
                              var orphan = document.getElementById('mobile-menu-button');
                              if (orphan && orphan.getAttribute('data-rr-orphan') === '1') orphan.remove();
                              var tabs = document.getElementById('mobile-menu-tabs');
                              if (tabs) tabs.remove();
                              var classic = document.getElementById('mobile-menu');
                              if (classic) { classic.style.display = 'none'; classic.setAttribute('hidden','true'); }
                            } catch (eNav) {}
                            // On admin console: show the admin menu bar (admin keeps its own UI)
                            if (isAdmin) {
                                var adminBar = document.getElementById('admin-menu-bar');
                                if (adminBar) {
                                    adminBar.style.display = 'flex';
                                    adminBar.style.visibility = 'visible';
                                }
                            }
                            document.body.style.paddingTop = '0';
                            document.body.style.marginTop = '0';
                            // Native bottom nav (+ optional ad) sit outside the WebView —
                            // keep only a small scroll cushion, not a large empty pad.
                            document.body.style.paddingBottom = '20px';
                            var mainElements = document.querySelectorAll('main');
                            mainElements.forEach(function(main) {
                                main.style.marginTop = '0';
                                main.style.paddingTop = '0';
                                main.style.paddingBottom = '20px';
                            });
                            try {
                              document.documentElement.style.setProperty('--rr-native-bottom-pad', '20px');
                              document.querySelectorAll('.container').forEach(function(c) {
                                c.style.minHeight = 'auto';
                                c.style.justifyContent = 'flex-start';
                                c.style.paddingTop = '1.15rem';
                                c.style.paddingBottom = '1rem';
                              });
                              document.querySelectorAll('.race-info').forEach(function(el) {
                                el.style.margin = '0 auto 1.65rem';
                                el.style.lineHeight = '1.5';
                                el.style.position = 'relative';
                                el.style.zIndex = '5';
                              });
                              document.querySelectorAll('.feature-carousel').forEach(function(el) {
                                el.style.margin = '0.75rem auto 1.35rem';
                              });
                              document.querySelectorAll('.fc-viewport').forEach(function(el) {
                                el.style.minHeight = '320px';
                                el.style.aspectRatio = 'auto';
                                el.style.maxHeight = 'none';
                              });
                            } catch (ePad) {}
                            var countdownLabels = document.querySelectorAll('.countdown-label');
                            countdownLabels.forEach(function(label) {
                                label.style.display = 'block';
                                label.style.visibility = 'visible';
                                label.style.opacity = '1';
                                label.style.color = '#ffffff';
                            });
                        });
                    })();
                """.trimIndent()
                view?.evaluateJavascript(hideNavJS, null)
                
                // Restore auth markers from native storage into localStorage
                // This runs AFTER guest-gate.js (which is a <script> tag in the HTML head),
                // but guest-gate.js itself also checks the native bridge synchronously.
                // This ensures localStorage stays populated for subsequent JS that checks it.
                val restoreAuthJS = """
                    (function() {
                        try {
                            if (window.FirebaseAuthBridge) {
                                var uid = window.FirebaseAuthBridge.getAuthUid();
                                if (uid && uid.length > 0) {
                                    localStorage.setItem('rr_auth_uid', uid);
                                }
                            }
                        } catch(e) { console.warn('Auth restore error:', e); }
                    })();
                """.trimIndent()
                view?.evaluateJavascript(restoreAuthJS, null)
                view?.evaluateJavascript(
                    "try{window.__RR_NATIVE_APP__='android';}catch(e){}",
                    null,
                )
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onCreateWindow(view: WebView?, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message?): Boolean {
                val context = view?.context ?: return false
                val tempWebView = WebView(context)
                tempWebView.settings.javaScriptEnabled = true
                tempWebView.webViewClient = object : WebViewClient() {
                    override fun onPageStarted(v: WebView?, url: String?, favicon: Bitmap?) {
                        if (url != null && view != null) {
                            view.loadUrl(url)
                        }
                        // The temp WebView only exists to capture the popup's target
                        // URL; once redirected into the main WebView it must be torn
                        // down or it leaks (still attached via the JS window handle).
                        Handler(Looper.getMainLooper()).post {
                            try {
                                v?.destroy()
                            } catch (_: Throwable) {
                            }
                        }
                    }
                }
                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                transport.webView = tempWebView
                resultMsg.sendToTarget()
                return true
            }

            override fun onCloseWindow(window: WebView?) {
                try {
                    window?.destroy()
                } catch (_: Throwable) {
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback = filePathCallback
                ensureMediaAndCameraPermissions()
                val captureIntent = createCameraIntent()
                val contentIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "image/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                }
                val intentArray = arrayOfNulls<Intent>(if (captureIntent != null) 1 else 0)
                captureIntent?.let { intentArray[0] = it }
                val chooser = Intent(Intent.ACTION_CHOOSER).apply {
                    putExtra(Intent.EXTRA_INTENT, contentIntent)
                    if (intentArray.isNotEmpty()) putExtra(Intent.EXTRA_INITIAL_INTENTS, intentArray)
                    putExtra(Intent.EXTRA_TITLE, "Select or capture image")
                }
                fileChooserLauncher.launch(chooser)
                return true
            }
        }

        firebaseAuthBridge = FirebaseAuthBridge(this)
        appLockBridge = AppLockBridge(this, firebaseAuthBridge)
        appLockBridge.attachWebView(webView)
        webView.addJavascriptInterface(firebaseAuthBridge, "FirebaseAuthBridge")
        webView.addJavascriptInterface(NotificationsBridge(this), "AndroidNotifications")
        webView.addJavascriptInterface(AuthBridge(this, firebaseAuthBridge), "AndroidAuth")
        webView.addJavascriptInterface(appLockBridge, "AppLockBridge")
    }

    private fun ensureMediaAndCameraPermissions() {
        val needed = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.CAMERA)
        }
        if (Build.VERSION.SDK_INT >= 33) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_IMAGES) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.READ_MEDIA_IMAGES)
            }
        } else {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.READ_EXTERNAL_STORAGE)
            }
        }
        if (needed.isNotEmpty()) {
            permissionLauncher.launch(needed.toTypedArray())
        }
    }

    private fun createCameraIntent(): Intent? {
        val takePictureIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
        if (takePictureIntent.resolveActivity(packageManager) == null) return null
        val photoFile = try {
            createImageFile()
        } catch (ex: IOException) {
            null
        }
        return if (photoFile != null) {
            val photoURI = FileProvider.getUriForFile(this, "com.redsracing.app.fileprovider", photoFile)
            cameraPhotoUri = photoURI
            takePictureIntent.putExtra(MediaStore.EXTRA_OUTPUT, photoURI)
            takePictureIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            takePictureIntent
        } else {
            null
        }
    }

    @Throws(IOException::class)
    private fun createImageFile(): File {
        val timeStamp: String = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
        val storageDir: File? = getExternalFilesDir(Environment.DIRECTORY_PICTURES)
        return File.createTempFile("JPEG_${timeStamp}_", ".jpg", storageDir)
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // Use the same channel id as the FCM service and the manifest's
            // default_notification_channel_id meta-data so user-facing
            // notification settings show one entry (not two competing channels
            // with different importance + sound).
            val channelId = getString(R.string.default_notification_channel_id)
            val channel = NotificationChannel(
                channelId,
                "RedsRacing Notifications",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Race updates, predictions, and app announcements"
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    private fun initializeFirebaseMessaging() {
        FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            if (!task.isSuccessful) {
                android.util.Log.w("MainActivity", "FCM token fetch failed", task.exception)
                return@addOnCompleteListener
            }

            val token = task.result
            android.util.Log.d("MainActivity", "FCM Token: $token")
            lastFcmToken = token

            // Subscribe to topics
            subscribeDefaultFcmTopics()
            if (areNotificationsEnabled()) {
                subscribeRaceAlertTopics()
            }
            
            // Report app version and device info to Firestore
            reportAppUsage(token)
        }
    }

    private fun subscribeDefaultFcmTopics() {
        FirebaseMessaging.getInstance().subscribeToTopic("all_users")
            .addOnSuccessListener {
                android.util.Log.d("MainActivity", "Subscribed to all_users topic")
            }
            .addOnFailureListener { e ->
                android.util.Log.w("MainActivity", "Failed to subscribe to all_users topic", e)
            }
        FirebaseMessaging.getInstance().subscribeToTopic("android_users")
            .addOnSuccessListener {
                android.util.Log.d("MainActivity", "Subscribed to android_users topic")
            }
            .addOnFailureListener { e ->
                android.util.Log.w("MainActivity", "Failed to subscribe to android_users topic", e)
            }
    }

    private fun subscribeRaceAlertTopics() {
        listOf("race_reminders", "schedule_updates").forEach { topic ->
            FirebaseMessaging.getInstance().subscribeToTopic(topic)
                .addOnCompleteListener { topicTask ->
                    if (topicTask.isSuccessful) {
                        android.util.Log.d("MainActivity", "Subscribed to $topic topic")
                    } else {
                        android.util.Log.w("MainActivity", "Failed to subscribe to $topic", topicTask.exception)
                    }
                }
        }
    }

    fun areNotificationsEnabled(): Boolean {
        return try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (!nm.areNotificationsEnabled()) return false
            if (Build.VERSION.SDK_INT >= 33) {
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) ==
                    PackageManager.PERMISSION_GRANTED
            } else {
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    fun notificationPermissionStatus(): String {
        return when {
            areNotificationsEnabled() -> "granted"
            Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_DENIED -> "denied"
            else -> "default"
        }
    }

    fun enableNotificationsFromWeb() {
        runOnUiThread {
            if (areNotificationsEnabled()) {
                completeNotificationEnableFromWeb(already = true)
                return@runOnUiThread
            }
            if (Build.VERSION.SDK_INT >= 33) {
                pendingWebNotificationEnable = true
                notificationPermissionLauncher.launch(arrayOf(Manifest.permission.POST_NOTIFICATIONS))
            } else {
                // Pre-33: open system settings; complete when the user returns (onResume).
                pendingWebNotificationSettings = true
                try {
                    val intent = Intent().apply {
                        action = android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS
                        putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, packageName)
                    }
                    startActivity(intent)
                } catch (_: Exception) {
                    pendingWebNotificationSettings = false
                    deliverNativeNotifResult(
                        """{"status":"denied","platform":"android","message":"Open Settings → Apps → RedsRacing → Notifications"}"""
                    )
                    return@runOnUiThread
                }
                deliverNativeNotifResult(
                    """{"status":"settings","platform":"android","message":"Turn on notifications for RedsRacing in Settings, then return to the app."}"""
                )
            }
        }
    }

    private fun completeNotificationEnableFromWeb(already: Boolean) {
        subscribeDefaultFcmTopics()
        subscribeRaceAlertTopics()
        try {
            val token = lastFcmToken
            if (!token.isNullOrEmpty()) reportAppUsage(token)
        } catch (_: Exception) {}
        try {
            NotificationsBridge(this).notify(
                "RedsRacing",
                "Notifications on — you'll get race reminders and schedule updates."
            )
        } catch (_: Exception) {}
        val status = if (already) "already" else "granted"
        deliverNativeNotifResult(
            """{"status":"$status","platform":"android"}"""
        )
    }

    fun deliverNativeNotifResult(json: String) {
        runOnUiThread {
            try {
                // json is already a JSON object literal
                binding.webview.evaluateJavascript(
                    "window.__rrNativeNotifResult && window.__rrNativeNotifResult($json)",
                    null
                )
            } catch (e: Exception) {
                android.util.Log.w("MainActivity", "deliverNativeNotifResult failed", e)
            }
        }
    }
    
    private fun reportAppUsage(fcmToken: String) {
        try {
            val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0)).longVersionCode.toInt()
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(packageName, 0).versionCode
            }
            
            val versionName = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0)).versionName
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(packageName, 0).versionName
            }
            
            // Prefer identity saved by WebView (FirebaseAuthBridge) since most auth happens in JS.
            val bridgeUid = try { firebaseAuthBridge.getAuthUid().trim() } catch (_: Exception) { "" }
            val bridgeEmail = try { firebaseAuthBridge.getAuthEmail().trim() } catch (_: Exception) { "" }
            val currentUser = try { com.google.firebase.auth.FirebaseAuth.getInstance().currentUser } catch (_: Exception) { null }
            val uid = if (bridgeUid.isNotEmpty()) bridgeUid else (currentUser?.uid ?: "")
            val email = if (bridgeEmail.isNotEmpty()) bridgeEmail else (currentUser?.email ?: "")
            val usageData = hashMapOf(
                "platform" to "android",
                "app_version" to versionCode,
                "app_version_code" to versionCode,
                "app_version_name" to (versionName ?: ""),
                "fcm_token" to fcmToken,
                "device_manufacturer" to Build.MANUFACTURER,
                "device_brand" to Build.BRAND,
                "device_model" to Build.MODEL,
                "device" to Build.DEVICE,
                "android_version" to Build.VERSION.RELEASE,
                "os_version" to Build.VERSION.RELEASE,
                "os_sdk" to Build.VERSION.SDK_INT,
                // Optional identity fields (present only when signed in)
                "auth_uid" to uid,
                "auth_email" to email,
                "last_seen" to com.google.firebase.Timestamp.now()
            )
            
            // Use FCM token as document ID for upsert behavior
            FirebaseFirestore.getInstance()
                .collection("app_usage")
                .document(fcmToken)
                .set(usageData)
                .addOnSuccessListener {
                    android.util.Log.d("MainActivity", "App usage reported successfully")
                }
                .addOnFailureListener { e ->
                    android.util.Log.w("MainActivity", "Failed to report app usage", e)
                }
        } catch (e: Exception) {
            android.util.Log.e("MainActivity", "Error reporting app usage", e)
        }
    }

    override fun onResume() {
        super.onResume()
        AppMemoryTrimmer.onActivityResume(binding.webview, binding.adView)
        // Re-assert tab bar after background/resume (edge-to-edge inset + trim races).
        ensureBottomNavVisible(clearStuckOverlay = true)
        // Second pass after the next layout pass — catches late inset / AdView measure.
        binding.bottomNav.post { ensureBottomNavVisible(clearStuckOverlay = true) }
        // After Settings (pre-33 Enable) or system toggles, finish web opt-in if now allowed.
        try {
            if (pendingWebNotificationSettings && areNotificationsEnabled()) {
                pendingWebNotificationSettings = false
                completeNotificationEnableFromWeb(already = false)
            } else if (areNotificationsEnabled()) {
                subscribeRaceAlertTopics()
            }
        } catch (_: Exception) {}
        // Refresh app_usage on resume so "who updated / last seen" stays current after login/navigation.
        try {
            val token = lastFcmToken
            if (!token.isNullOrEmpty()) {
                reportAppUsage(token)
            }
        } catch (_: Exception) {}
        // Re-check store config so a newly published build shows "Update available" without relaunch.
        checkAppVersion(promptDialog = pendingUpdateForced)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) ensureBottomNavVisible(clearStuckOverlay = true)
    }

    private fun currentInstalledVersionCode(): Int {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0)).longVersionCode.toInt()
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(packageName, 0).versionCode
            }
        } catch (e: Exception) {
            android.util.Log.e("MainActivity", "Failed to get version code", e)
            0
        }
    }

    private fun checkAppVersion(promptDialog: Boolean) {
        val currentVersionCode = currentInstalledVersionCode()
        if (currentVersionCode <= 0) return

        FirebaseFirestore.getInstance()
            .collection("app_config")
            .document("android_version")
            .get()
            .addOnSuccessListener { document ->
                if (!document.exists()) {
                    hideUpdateBanner()
                    return@addOnSuccessListener
                }
                val latestVersion = document.getLong("latest_version")?.toInt() ?: 0
                val minimumVersion = document.getLong("minimum_version")?.toInt() ?: 0
                val versionName = (
                    document.getString("version_name")
                        ?: document.getString("latest_version_name")
                        ?: ""
                ).trim()
                val updateMessage = (document.getString("update_message") ?: "").trim()
                val storeUrl = (document.getString("store_url") ?: "").trim().ifEmpty { null }

                pendingUpdateLatest = latestVersion
                pendingUpdateName = versionName
                pendingUpdateMessage = updateMessage
                pendingStoreUrl = storeUrl

                when {
                    minimumVersion > 0 && currentVersionCode < minimumVersion -> {
                        pendingUpdateForced = true
                        showUpdateBanner(true, latestVersion, versionName)
                        showUpdateDialog(true, latestVersion, versionName, updateMessage)
                    }
                    latestVersion > 0 && currentVersionCode < latestVersion -> {
                        pendingUpdateForced = false
                        showUpdateBanner(false, latestVersion, versionName)
                        val shouldPrompt = promptDialog && optionalUpdateDismissedForBuild != latestVersion
                        if (shouldPrompt) {
                            showUpdateDialog(false, latestVersion, versionName, updateMessage)
                        }
                    }
                    else -> {
                        pendingUpdateForced = false
                        hideUpdateBanner()
                    }
                }
            }
            .addOnFailureListener { e ->
                android.util.Log.w("MainActivity", "Failed to check app version", e)
            }
    }

    private fun showUpdateBanner(isForced: Boolean, latestVersion: Int, versionName: String) {
        runOnUiThread {
            val label = if (versionName.isNotEmpty()) {
                "Update available · v$latestVersion ($versionName)"
            } else {
                "Update available · v$latestVersion"
            }
            binding.updateAvailableText.text = if (isForced) "Update required · v$latestVersion" else label
            binding.updateAvailableAction.text = "Update"
            binding.updateAvailableBanner.visibility = View.VISIBLE
        }
    }

    private fun hideUpdateBanner() {
        runOnUiThread {
            binding.updateAvailableBanner.visibility = View.GONE
        }
    }

    private fun openStoreForUpdate() {
        val url = pendingStoreUrl
            ?: "https://play.google.com/store/apps/details?id=$packageName"
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        } catch (e: Exception) {
            Toast.makeText(this, "Unable to open Play Store", Toast.LENGTH_SHORT).show()
        }
        if (pendingUpdateForced) {
            finish()
        }
    }

    private fun checkAuthAndRoute() {
        if (firebaseAuthBridge.hasValidSession()) {
            android.util.Log.d("MainActivity", "Valid auth session found, loading home page")
            binding.webview.loadUrl(siteUrl("index.html"))
        } else {
            if (firebaseAuthBridge.hasAuthUid()) {
                android.util.Log.w("MainActivity", "Stored UID present but session invalid; clearing auth")
                firebaseAuthBridge.clearAllAuth()
            } else {
                android.util.Log.d("MainActivity", "No saved auth, opening standalone native login")
            }
            startActivity(Intent(this, LoginActivity::class.java))
            finish()
        }
    }

    private fun showUpdateDialog(
        isForced: Boolean,
        latestVersion: Int,
        versionName: String,
        updateMessage: String
    ) {
        if (updateDialogShowing) return
        val versionLabel = if (versionName.isNotEmpty()) "v$latestVersion ($versionName)" else "v$latestVersion"
        val message = when {
            updateMessage.isNotEmpty() -> updateMessage
            isForced -> "A required update ($versionLabel) is available. Please update to continue using the app."
            else -> "A new version ($versionLabel) is available. Would you like to update?"
        }

        val builder = androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle(if (isForced) "Update Required" else "Update Available")
            .setMessage(message)
            .setPositiveButton("Update") { _, _ ->
                updateDialogShowing = false
                openStoreForUpdate()
            }
            .setCancelable(!isForced)
            .setOnDismissListener {
                updateDialogShowing = false
            }

        if (!isForced) {
            builder.setNegativeButton("Later") { dialog, _ ->
                optionalUpdateDismissedForBuild = latestVersion
                dialog.dismiss()
            }
        } else {
            builder.setOnCancelListener {
                finish()
            }
        }

        runOnUiThread {
            if (isFinishing || isDestroyed) return@runOnUiThread
            updateDialogShowing = true
            builder.create().show()
        }
    }
}

data class MenuItem(val icon: String, val title: String, val url: String, val isHeader: Boolean = false)

class MenuAdapter(
    private val items: List<MenuItem>,
    private val onClick: (MenuItem) -> Unit
) : RecyclerView.Adapter<RecyclerView.ViewHolder>() {

    companion object {
        private const val TYPE_HEADER = 0
        private const val TYPE_ITEM = 1
    }

    class ItemViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val icon: TextView = view.findViewById(R.id.item_icon)
        val title: TextView = view.findViewById(R.id.item_title)
    }

    class HeaderViewHolder(val textView: TextView) : RecyclerView.ViewHolder(textView)

    override fun getItemViewType(position: Int): Int {
        return if (items[position].isHeader) TYPE_HEADER else TYPE_ITEM
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
        return if (viewType == TYPE_HEADER) {
            val tv = TextView(parent.context).apply {
                layoutParams = ViewGroup.MarginLayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply {
                    topMargin = 16
                    bottomMargin = 4
                }
                setPadding(4, 0, 0, 0)
                setTextColor(0xFF64748b.toInt())
                textSize = 11f
                isAllCaps = true
                letterSpacing = 0.08f
                typeface = android.graphics.Typeface.DEFAULT_BOLD
            }
            HeaderViewHolder(tv)
        } else {
            val view = LayoutInflater.from(parent.context)
                .inflate(R.layout.menu_item_card, parent, false)
            ItemViewHolder(view)
        }
    }

    override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
        val item = items[position]
        if (holder is HeaderViewHolder) {
            holder.textView.text = item.title
        } else if (holder is ItemViewHolder) {
            holder.icon.text = item.icon
            holder.title.text = item.title
            holder.itemView.setOnClickListener { onClick(item) }
        }
    }

    override fun getItemCount() = items.size
}

class AuthBridge(
    private val context: Context,
    private val firebaseAuthBridge: FirebaseAuthBridge = FirebaseAuthBridge(context),
    private val onLoginSuccessExtra: (() -> Unit)? = null,
    private val onGuestContinueExtra: (() -> Unit)? = null,
) {
    private val prefs by lazy { context.getSharedPreferences("app_prefs", Context.MODE_PRIVATE) }

    @android.webkit.JavascriptInterface
    fun onLoginSuccess() {
        prefs.edit().putBoolean("remember_choice", true).putString("mode", "signin").apply()
        onLoginSuccessExtra?.invoke()
    }

    /** Web "Continue as Guest" on standalone LoginActivity → open Main with guest flag. */
    @android.webkit.JavascriptInterface
    fun onGuestContinue() {
        prefs.edit().putBoolean("remember_choice", true).putString("mode", "guest").apply()
        onGuestContinueExtra?.invoke()
    }

    @android.webkit.JavascriptInterface
    fun onLogout() {
        prefs.edit().remove("remember_choice").remove("mode").apply()
        AppLockBridge.clear(context)
        firebaseAuthBridge.clearAllAuth()
    }
}

class NotificationsBridge(private val activity: MainActivity) {
    @android.webkit.JavascriptInterface
    fun getStatus(): String {
        return try {
            activity.notificationPermissionStatus()
        } catch (_: Exception) {
            "default"
        }
    }

    @android.webkit.JavascriptInterface
    fun enable() {
        try {
            activity.enableNotificationsFromWeb()
        } catch (e: Exception) {
            android.util.Log.e("NotificationsBridge", "enable failed", e)
            activity.deliverNativeNotifResult(
                """{"status":"error","platform":"android","message":"${e.message?.replace("\"", "") ?: "error"}"}"""
            )
        }
    }

    @android.webkit.JavascriptInterface
    fun notify(title: String, text: String) {
        // Unified with MainActivity.createNotificationChannel() and FCM service —
        // single user-visible channel, single importance level.
        val channelId = activity.getString(R.string.default_notification_channel_id)
        val nm = activity.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val builder = androidx.core.app.NotificationCompat.Builder(activity, channelId)
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setAutoCancel(true)
        nm.notify((System.currentTimeMillis() and 0x7FFFFFFF).toInt(), builder.build())
    }
}
