import "./app.js";

/**
 * Login Page Controller
 * Centralized login flow management with deferred UI enablement, MFA support, and reCAPTCHA Enterprise
 */

import { getFriendlyAuthError } from "./auth-errors.js";
import { navigateToInternal, validateRedirectUrl } from "./navigation-helpers.js";
import { resolveAppRoleForUser, defaultDashboardPath } from "./roles.js";
import {
  applyNativeAppLock,
  finishStandaloneAppLogin,
  finishStandaloneAppGuest,
  getNativeSession,
  isNativeAppWebView,
  nativeAppLockAvailable,
  persistNativeAuth,
  requestNativeBiometricUnlock,
  restoreNativeAuthMarkers,
} from "./native-app-auth.js";
import { isEmailIdentifier, resolveLoginEmail } from "./username-auth.js";
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/9.22.0/firebase-app.js";
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/9.22.0/firebase-auth.js";

/**
 * Login Page Controller Class
 * Manages the complete login lifecycle with proper initialization sequence
 */
class LoginPageController {
  constructor() {
    this.auth = null;
    this.googleProvider = null;
    this.confirmationResult = null;
    this.isInitialized = false;
    this.elements = {};

    // UI state management
    this.uiState = {
      buttonsEnabled: false,
      loadingButton: null,
    };
  }

  /**
   * Persist auth marker for guest gate checks + native secure storage (Android/iOS apps).
   */
  async setAuthMarker(user) {
    if (!user?.uid) return;
    await persistNativeAuth(user);
    try {
      if (window.AndroidAuth?.onLoginSuccess) {
        window.AndroidAuth.onLoginSuccess();
      }
    } catch (_) {}
  }

  isInAppWebView() {
    return isNativeAppWebView();
  }

  applyNativeAppLockFromCheckbox(user) {
    if (!nativeAppLockAvailable()) return;
    const cb = document.getElementById("enable-app-biometric");
    if (!cb?.checked) return;
    applyNativeAppLock(user || this.auth?.currentUser, true);
  }

  async routeAfterLogin(user, returnTo) {
    if (finishStandaloneAppLogin()) {
      this.showMessage("Login successful! Opening app…", false);
      return;
    }
    if (returnTo) {
      navigateToInternal(returnTo);
      return;
    }
    const appRole = await resolveAppRoleForUser(user, { forceTokenRefresh: true });
    navigateToInternal(defaultDashboardPath(appRole));
  }

  async initialize() {
    try {
      console.info("[Login] Initializing controller");
      console.info("[Login] User Agent:", navigator.userAgent);
      console.info("[Login] In-app WebView:", this.isInAppWebView());

      // Get DOM elements
      this.cacheElements();

      // Disable UI initially
      this.disableUI();

      // Initialize Firebase via CDN if needed and get auth
      const cfg = {
        apiKey: "AIzaSyARFiFCadGKFUc_s6x3qNX8F4jsVawkzVg",
        authDomain: "redsracing-a7f8b.firebaseapp.com",
        projectId: "redsracing-a7f8b",
        storageBucket: "redsracing-a7f8b.firebasestorage.app",
        messagingSenderId: "517034606151",
        appId: "1:517034606151:web:24cae262e1d98832757b62"
      };
      if (getApps().length === 0) initializeApp(cfg);
      this.auth = getAuth();
      try { await setPersistence(this.auth, browserLocalPersistence); } catch(_) {}
      this.googleProvider = new GoogleAuthProvider();
      console.info("[Login] Firebase auth ready:", !!this.auth);

      // Check for redirect result (from signInWithRedirect on iOS/Android WebView)
      try {
        const result = await getRedirectResult(this.auth);
        if (result?.user) {
          console.info("[Login] Redirect sign-in completed for:", result.user.email);
          await this.setAuthMarker(result.user);
          this.applyNativeAppLockFromCheckbox(result.user);
          this.showMessage("Sign-in successful! Redirecting...", false);
          const returnTo = this.getReturnTo();
          setTimeout(async () => {
            await this.routeAfterLogin(result.user, returnTo);
          }, 800);
          return; // Don't initialize rest of UI — we're redirecting
        }
      } catch (redirectError) {
        // Only show error if it's not just "no redirect result"
        if (redirectError.code && redirectError.code !== 'auth/null-user') {
          console.error("[Login] Redirect result error:", redirectError);
          this.showMessage(getFriendlyAuthError(redirectError));
        }
      }

      // Bind event listeners
      this.bindEvents();

      // Enable UI after initialization
      this.enableUI();
      this.updateDeviceSignInVisibility();
      await this.setupNativeAppLoginUI();
      this.isInitialized = true;
      console.info("[Login] UI enabled");
    } catch (error) {
      console.error("[Login] Initialization failed:", error);
      this.showMessage(
        "Failed to initialize authentication system. Please refresh the page.",
      );
    }
  }

  /**
   * Cache DOM elements
   */
  cacheElements() {
    this.elements = {
      // Form inputs
      emailInput: document.getElementById("email"),
      passwordInput: document.getElementById("password"),

      // Buttons
      signinButton: document.getElementById("signin-button"),
      googleSigninButton: document.getElementById("google-signin-button"),
      deviceSigninButton: document.getElementById("device-signin-button"),
      forgotPasswordLink: document.getElementById("forgot-password-link"),
      continueGuestButton: document.getElementById("continue-guest-button"),
      deviceUnlockCheckbox: document.getElementById("enable-device-unlock"),

      // UI containers
      errorBox: document.getElementById("error-box"),
      errorText: document.getElementById("error-text"),
      loginForm: document.getElementById("login-form"),
    };

    // Validate required elements exist
    for (const [name, element] of Object.entries(this.elements)) {
      if (!element) {
        console.debug(`[Login] Element not found: ${name}`);
      }
    }
  }

  /**
   * Bind event listeners to UI elements
   */
  bindEvents() {
    // Form submit (Enter key)
    this.elements.loginForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      this.handleEmailSignIn();
    });

    // Email/password sign in
    this.elements.signinButton?.addEventListener("click", () => {
      console.info("[Login] Sign-in button clicked");
      this.handleEmailSignIn();
    });

    // Google sign in
    this.elements.googleSigninButton?.addEventListener("click", () => {
      console.info("[Login] Google sign-in clicked");
      this.handleGoogleSignIn();
    });

    // Password reset
    this.elements.forgotPasswordLink?.addEventListener("click", (e) => {
      console.info("[Login] Forgot password clicked");
      this.handleForgotPassword(e);
    });

    // Continue as guest
    this.elements.continueGuestButton?.addEventListener("click", () => {
      console.info("[Login] Continue as guest clicked");
      this.handleContinueAsGuest();
    });

    this.elements.deviceSigninButton?.addEventListener("click", () => {
      console.info("[Login] Device / biometric sign-in clicked");
      if (this.isInAppWebView()) {
        this.handleNativeAppUnlock();
        return;
      }
      this.handleDeviceCredentialSignIn();
    });

    document.getElementById("app-native-unlock-button")?.addEventListener("click", () => {
      this.handleNativeAppUnlock();
    });
    document.getElementById("app-use-password-button")?.addEventListener("click", () => {
      this.showPasswordLoginForm();
    });

    // Input validation and error clearing
    this.elements.emailInput?.addEventListener("input", () =>
      this.hideMessage(),
    );
    this.elements.passwordInput?.addEventListener("input", () =>
      this.hideMessage(),
    );
    this.elements.emailInput?.addEventListener("blur", () =>
      this.validateEmailField(),
    );
  }

  /**
   * Enable UI interactions after Firebase initialization
   */
  supportsDeviceCredential() {
    if (this.isInAppWebView()) return false;
    try {
      return !!(
        window.isSecureContext &&
        navigator.credentials &&
        typeof window.PasswordCredential !== "undefined"
      );
    } catch (_) {
      return false;
    }
  }

  updateDeviceSignInVisibility() {
    const wrap = document.getElementById("device-signin-wrap");
    const browserRow = document.getElementById("browser-unlock-row");
    const appRow = document.getElementById("app-biometric-row");
    const deviceBtn = document.getElementById("device-signin-button");
    const deviceHint = document.getElementById("device-signin-hint");
    if (!wrap) return;

    const inApp = this.isInAppWebView();
    const useNativeAppLock = inApp && nativeAppLockAvailable();

    // In the Android/iOS app, never expose browser PasswordCredential (WebView cannot use it).
    if (inApp) {
      wrap.classList.add("hidden");
      wrap.classList.remove("flex");
      browserRow?.classList.add("hidden");
      deviceBtn?.classList.add("hidden");
      deviceHint?.classList.add("hidden");
      appRow?.classList.remove("hidden");
      appRow?.classList.add("flex");
      const bioCb = document.getElementById("enable-app-biometric");
      if (bioCb && !bioCb.dataset.touched) {
        bioCb.checked = true;
        bioCb.dataset.touched = "1";
      }
      return;
    }

    if (useNativeAppLock) {
      wrap.classList.add("hidden");
      wrap.classList.remove("flex");
      browserRow?.classList.add("hidden");
      deviceBtn?.classList.add("hidden");
      deviceHint?.classList.add("hidden");
      appRow?.classList.remove("hidden");
      appRow?.classList.add("flex");
      const bioCb = document.getElementById("enable-app-biometric");
      if (bioCb && !bioCb.dataset.touched) {
        bioCb.checked = true;
        bioCb.dataset.touched = "1";
      }
      return;
    }

    appRow?.classList.add("hidden");
    appRow?.classList.remove("flex");
    browserRow?.classList.remove("hidden");
    deviceBtn?.classList.remove("hidden");
    deviceHint?.classList.remove("hidden");

    if (this.supportsDeviceCredential()) {
      wrap.classList.remove("hidden");
      wrap.classList.add("flex");
    } else {
      wrap.classList.add("hidden");
      wrap.classList.remove("flex");
    }
  }

  async maybeStoreDeviceCredential(email, password) {
    if (!this.elements.deviceUnlockCheckbox?.checked) return;
    if (this.isInAppWebView()) return;
    if (!this.supportsDeviceCredential() || !email || !password) return;
    try {
      const c = new PasswordCredential({
        id: email,
        password,
        name: email,
      });
      await navigator.credentials.store(c);
      try {
        localStorage.setItem("rr_device_unlock_enabled", "1");
      } catch (_) {}
      console.info("[Login] Stored device credential for faster sign-in");
    } catch (e) {
      console.warn("[Login] Device credential storage skipped:", e);
    }
  }

  async handleDeviceCredentialSignIn() {
    if (!this.isInitialized) {
      this.showMessage("Please wait for the page to load completely.");
      return;
    }
    this.hideMessage();
    if (this.isInAppWebView()) {
      await this.handleNativeAppUnlock();
      return;
    }
    if (!this.supportsDeviceCredential()) {
      this.showMessage(
        "Device sign-in is not available in this browser or context. Use email and password, or open the site over HTTPS.",
      );
      return;
    }
    try {
      const cred = await navigator.credentials.get({
        password: true,
        mediation: "required",
      });
      if (!cred || cred.type !== "password") return;
      const pc = /** @type {PasswordCredential} */ (cred);
      if (this.elements.emailInput) this.elements.emailInput.value = pc.id || "";
      if (this.elements.passwordInput) this.elements.passwordInput.value = pc.password || "";
      await this.handleEmailSignIn();
    } catch (e) {
      if (e && e.name === "AbortError") return;
      if (e && e.name === "NotSupportedError") {
        this.showMessage(
          "Device sign-in is not supported in this browser. Try the latest Chrome or Edge on HTTPS, or sign in with email or Google.",
        );
        return;
      }
      console.warn("[Login] Device credential sign-in failed:", e);
      this.showMessage(
        "Could not use device sign-in. Enter your email and password, or sign in with Google.",
      );
    }
  }

  async setupNativeAppLoginUI() {
    if (!this.isInAppWebView()) return;

    document.body.classList.add("native-app-login");

    const session = await getNativeSession();
    const canUnlock =
      session.hasSession &&
      session.biometricEnabled &&
      nativeAppLockAvailable();

    if (!canUnlock) return;

    const panel = document.getElementById("app-native-unlock-panel");
    const form = document.getElementById("login-form");
    const hint = document.getElementById("app-native-email-hint");
    if (hint && session.email) {
      hint.textContent = session.email;
    } else if (hint && session.uid) {
      hint.textContent = "Saved account on this device";
    }

    panel?.classList.remove("hidden");
    panel?.classList.add("flex");
    form?.classList.add("hidden");
  }

  showPasswordLoginForm() {
    document.getElementById("app-native-unlock-panel")?.classList.add("hidden");
    document.getElementById("app-native-unlock-panel")?.classList.remove("flex");
    document.getElementById("login-form")?.classList.remove("hidden");
  }

  waitForAuthUser(timeoutMs = 6000) {
    return new Promise((resolve) => {
      if (!this.auth) {
        resolve(null);
        return;
      }
      if (this.auth.currentUser) {
        resolve(this.auth.currentUser);
        return;
      }
      let settled = false;
      const done = (user) => {
        if (settled) return;
        settled = true;
        try {
          unsub();
        } catch (_) {}
        clearTimeout(timer);
        resolve(user || null);
      };
      const unsub = onAuthStateChanged(this.auth, (user) => {
        if (user) done(user);
      });
      const timer = setTimeout(() => done(this.auth.currentUser), timeoutMs);
    });
  }

  async handleNativeAppUnlock() {
    if (!this.isInitialized) {
      this.showMessage("Please wait for the page to load completely.");
      return;
    }
    this.hideMessage();
    const session = await getNativeSession();
    if (!session.hasSession) {
      this.showMessage("No saved app session. Sign in with email or Google first.");
      this.showPasswordLoginForm();
      return;
    }

    const btn = document.getElementById("app-native-unlock-button");
    const original = btn?.textContent;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Verifying…";
    }

    try {
      const ok = await requestNativeBiometricUnlock();
      if (!ok) {
        this.showMessage("Unlock cancelled or failed. Try again or use your password.");
        return;
      }

      restoreNativeAuthMarkers(session);
      const user = await this.waitForAuthUser();
      if (user) {
        await this.setAuthMarker(user);
      }

      this.showMessage("Unlocked! Redirecting…", false);
      if (finishStandaloneAppLogin()) return;
      const returnTo = this.getReturnTo();
      if (returnTo) {
        navigateToInternal(returnTo);
        return;
      }
      if (user) {
        const appRole = await resolveAppRoleForUser(user, { forceTokenRefresh: true });
        navigateToInternal(defaultDashboardPath(appRole));
        return;
      }
      if (session.uid) {
        navigateToInternal("/follower/index.html");
        return;
      }
      this.showMessage("Session expired. Sign in again with your password.");
      this.showPasswordLoginForm();
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = original || "Unlock with Face ID / Touch ID";
      }
    }
  }

  enableUI() {
    const buttons = [
      this.elements.signinButton,
      this.elements.googleSigninButton,
      this.elements.deviceSigninButton,
    ];

    buttons.forEach((button) => {
      if (button) {
        button.disabled = false;
        button.classList.remove("opacity-50", "cursor-not-allowed");
      }
    });

    this.uiState.buttonsEnabled = true;
  }

  /**
   * Disable UI interactions during initialization
   */
  disableUI() {
    const buttons = [
      this.elements.signinButton,
      this.elements.googleSigninButton,
      this.elements.deviceSigninButton,
    ];

    buttons.forEach((button) => {
      if (button) {
        button.disabled = true;
        button.classList.add("opacity-50", "cursor-not-allowed");
      }
    });

    this.uiState.buttonsEnabled = false;
  }

  /**
   * Set loading state for a specific button
   */
  setLoadingState(button, isLoading, originalText) {
    if (!button) return;

    if (isLoading) {
      button.disabled = true;
      button.textContent = "Processing...";
      button.classList.add("opacity-50", "cursor-not-allowed");
      this.uiState.loadingButton = button;
    } else {
      button.disabled = false;
      button.textContent = originalText;
      button.classList.remove("opacity-50", "cursor-not-allowed");
      if (this.uiState.loadingButton === button) {
        this.uiState.loadingButton = null;
      }
    }
  }

  /**
   * Show message to user
   */
  showMessage(message, isError = true) {
    if (!this.elements.errorText || !this.elements.errorBox) return;

    const resolvedMessage =
      typeof message === "string"
        ? message
        : message?.userMessage || message?.message || "An error occurred.";

    this.elements.errorText.textContent = resolvedMessage;
    this.elements.errorBox.className = isError
      ? "error-message p-4 rounded-md mb-4"
      : "bg-green-800 text-green-300 border-l-4 border-green-500 p-4 rounded-md mb-4";
    this.elements.errorBox.classList.remove("hidden");
  }

  /**
   * Hide message display
   */
  hideMessage() {
    if (this.elements.errorBox) {
      this.elements.errorBox.classList.add("hidden");
    }
  }

  /**
   * Validate email-or-username field in real-time
   */
  validateEmailField() {
    const value = this.elements.emailInput?.value.trim();
    const looksOk =
      !value ||
      isEmailIdentifier(value) ||
      /^@?[A-Za-z0-9_]{3,20}$/.test(value);

    if (value && !looksOk) {
      this.elements.emailInput.classList.add("border-red-500");
      this.elements.emailInput.classList.remove("border-gray-300");
    } else {
      this.elements.emailInput.classList.remove("border-red-500");
      this.elements.emailInput.classList.add("border-gray-300");
    }
  }

  /**
   * Validate login form inputs (identifier may be email or username)
   */
  validateLoginForm(identifier, password) {
    if (!identifier || !password) {
      this.showMessage("Please fill in all required fields.");
      return false;
    }

    const looksOk =
      isEmailIdentifier(identifier) || /^@?[A-Za-z0-9_]{3,20}$/.test(identifier);
    if (!looksOk) {
      this.showMessage("Please enter a valid email address or username.");
      return false;
    }

    if (password.length < 6) {
      this.showMessage("Password must be at least 6 characters long.");
      return false;
    }

    return true;
  }

  /**
   * Handle email/username + password sign in
   */
  async handleEmailSignIn() {
    if (!this.isInitialized) {
      console.warn("[Login] handleEmailSignIn called before init");
      this.showMessage("Please wait for the page to load completely.");
      return;
    }

    // If already signed in (stale session), sign out both contexts first so user can log in fresh
    try {
      if (this.auth?.currentUser) {
        try { await this.auth.signOut(); } catch(_) {}
        try {
          const { getAuth } = await import('https://www.gstatic.com/firebasejs/9.22.0/firebase-auth.js');
          const cdnAuth = getAuth();
          if (cdnAuth?.currentUser) { try { await cdnAuth.signOut(); } catch(_) {} }
        } catch(_) {}
      }
    } catch(_) {}

    const identifier = this.elements.emailInput?.value.trim();
    const password = this.elements.passwordInput?.value;

    this.hideMessage();

    if (!this.validateLoginForm(identifier, password)) {
      return;
    }

    if (!this.auth) {
      console.error("[Login] Firebase auth not ready");
      this.showMessage("Authentication not ready. Please refresh the page.");
      return;
    }

    this.setLoadingState(this.elements.signinButton, true, "Sign In");

    try {
      let email;
      try {
        email = await resolveLoginEmail(identifier);
      } catch (lookupErr) {
        this.showMessage(lookupErr?.message || "Unable to look up that username.");
        return;
      }
      await signInWithEmailAndPassword(this.auth, email, password);
      console.info("[Login] Email sign-in success");
      await this.maybeStoreDeviceCredential(email, password);
      // Force refresh to get latest custom claims
      const user = this.auth.currentUser;
      await this.setAuthMarker(user);
      this.applyNativeAppLockFromCheckbox(user);
      try {
        const tokenResult = await user.getIdTokenResult(true);
        console.info("[Login] Claims role:", tokenResult?.claims?.role || null);
      } catch (e) {
        console.warn("[Login] Failed to refresh token for claims:", e);
      }

      this.showMessage("Login successful! Redirecting...", false);
      await this.routeAfterLogin(user, this.getReturnTo());
    } catch (error) {
      console.error("[Login] Email sign-in failed:", error);
      this.showMessage(getFriendlyAuthError(error));
    } finally {
      this.setLoadingState(this.elements.signinButton, false, "Sign In");
    }
  }

  /**
   * Handle Google sign in
   */
  async handleGoogleSignIn() {
    if (!this.isInitialized) {
      this.showMessage("Please wait for the page to load completely.");
      return;
    }

    this.setLoadingState(
      this.elements.googleSigninButton,
      true,
      "Sign in with Google",
    );

    try {
      // Use redirect mode inside native app WebViews (popup doesn't work in WKWebView/Android WebView)
      if (this.isInAppWebView()) {
        console.info("[Login] Using signInWithRedirect (in-app WebView detected)");
        await signInWithRedirect(this.auth, this.googleProvider);
        // Page will reload after redirect — getRedirectResult handles the rest in initialize()
        return;
      }

      // Use popup mode on regular browsers
      console.info("[Login] Using signInWithPopup (regular browser)");
      await signInWithPopup(this.auth, this.googleProvider);
      this.showMessage("Google sign-in successful! Redirecting...", false);
      await this.setAuthMarker(this.auth.currentUser);
      this.applyNativeAppLockFromCheckbox(this.auth.currentUser);
      const returnTo = this.getReturnTo();
      if (returnTo) {
        navigateToInternal(returnTo);
      } else {
        this.handleSuccess();
      }
    } catch (error) {
      if (error.code !== "auth/popup-closed-by-user" && error.code !== "auth/redirect-cancelled-by-user") {
        console.error("[Login] Google sign-in error:", error.code, error.message);
        this.showMessage(getFriendlyAuthError(error));
      }
    } finally {
      this.setLoadingState(
        this.elements.googleSigninButton,
        false,
        "Sign in with Google",
      );
    }
  }

  /**
   * Handle forgot password
   */
  async handleForgotPassword(e) {
    e.preventDefault();

    const identifier = this.elements.emailInput?.value.trim();

    if (!identifier) {
      this.showMessage(
        "Please enter your email or username above, then click 'Forgot password?'.",
      );
      this.elements.emailInput?.focus();
      return;
    }

    try {
      const email = await resolveLoginEmail(identifier);
      await sendPasswordResetEmail(this.auth, email);
      this.showMessage(
        "Password reset email sent! Please check your inbox and spam folder.",
        false,
      );
    } catch (error) {
      this.showMessage(
        error?.message && !error?.code
          ? error.message
          : getFriendlyAuthError(error),
      );
    }
  }

  /**
   * Get a safe returnTo target from query params (same-origin only)
   */
  getReturnTo() {
    try {
      const params = new URLSearchParams(window.location.search);
      const rt = params.get('returnTo');
      if (!rt) return null;
      const safeReturnTo = validateRedirectUrl(rt, null);
      if (safeReturnTo) {
        return safeReturnTo;
      }
    } catch (_) {}
    return null;
  }

  /**
   * Handle successful authentication
   */
  handleSuccess() {
    const returnTo = this.getReturnTo();
    const user = this.auth?.currentUser;
    setTimeout(async () => {
      if (returnTo) {
        navigateToInternal(returnTo);
        return;
      }
      if (!user) {
        navigateToInternal("/follower/index.html");
        return;
      }
      const appRole = await resolveAppRoleForUser(user, { forceTokenRefresh: true });
      navigateToInternal(defaultDashboardPath(appRole));
    }, 800);
  }

  /**
   * Continue as guest handler
   */
  handleContinueAsGuest() {
    try { localStorage.setItem('rr_guest_ok', '1'); } catch(_) {}
    if (finishStandaloneAppGuest()) return;
    const returnTo = this.getReturnTo();
    navigateToInternal(returnTo || "/");
  }
}

// Initialize login controller when DOM is ready
document.addEventListener("DOMContentLoaded", async () => {
  console.info("[Login] DOMContentLoaded");
  try {
    const params = new URLSearchParams(window.location.search);
    const rt = params.get("returnTo");
    const safeReturnTo = rt ? validateRedirectUrl(rt, null) : null;
    const inApp = isNativeAppWebView();

    if (inApp) {
      const session = await getNativeSession();
      if (session.hasSession && session.biometricEnabled) {
        console.info("[Login] Native app: show biometric unlock (skip auto-redirect)");
      } else if (localStorage.getItem("rr_auth_uid")) {
        console.info("[Login] Native app: auth marker present, opening main shell");
        if (finishStandaloneAppLogin()) return;
        navigateToInternal(safeReturnTo || "/follower/index.html");
        return;
      }
    } else if (localStorage.getItem("rr_auth_uid")) {
      console.info("[Login] User already authenticated, redirecting...");
      navigateToInternal(safeReturnTo || "/team.html");
      return;
    }

    if (localStorage.getItem("rr_guest_ok") === "1" && safeReturnTo) {
      navigateToInternal(safeReturnTo);
      return;
    }
  } catch (_) {}
  const loginController = new LoginPageController();
  await loginController.initialize();
});
