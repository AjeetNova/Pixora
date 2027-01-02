(() => {
  "use strict";

  let currentUser = null;
  let authMode = "signin"; // "signin" | "signup" | "reset"
  let unsubscribeAuth = null;

  function getFirebase() {
    return window.PixoraFirebase || null;
  }

  function friendlyAuthError(error) {
    const code = error?.code || "";
    const map = {
      "auth/invalid-email": "Please enter a valid email address.",
      "auth/user-disabled": "This account has been disabled.",
      "auth/user-not-found": "No account found with that email address.",
      "auth/wrong-password": "Incorrect password. Please try again.",
      "auth/invalid-credential": "Invalid email or password. Please check and try again.",
      "auth/email-already-in-use": "An account with this email already exists.",
      "auth/weak-password": "Password should be at least 6 characters long.",
      "auth/too-many-requests": "Too many attempts. Please wait a moment and try again.",
      "auth/network-request-failed": "Network error. Check your internet connection.",
      "auth/popup-closed-by-user": "Google sign-in was cancelled.",
      "auth/popup-blocked": "Pop-up was blocked by your browser. Please allow pop-ups and try again.",
      "auth/unauthorized-domain": "This domain is not authorized in Firebase Console -> Authentication -> Settings -> Authorized domains."
    };
    return map[code] || error?.message || "Authentication failed. Please try again.";
  }

  function setAuthMessage(text = "", type = "error") {
    const el = document.getElementById("auth-message");
    if (!el) return;
    if (!text) {
      el.hidden = true;
      el.textContent = "";
      el.className = "auth-message";
      return;
    }
    el.hidden = false;
    el.textContent = text;
    el.className = `auth-message is-${type}`;
  }

  function setAuthBusy(busy) {
    const dialog = document.getElementById("auth-dialog");
    if (!dialog) return;
    dialog.querySelectorAll("button, input").forEach((el) => {
      if (!el.closest(".dialog-close-form")) el.disabled = busy;
    });
  }

  function setMode(mode) {
    authMode = mode;
    setAuthMessage("");
    const title = document.getElementById("auth-dialog-title");
    const copy = document.getElementById("auth-dialog-copy");
    const nameGroup = document.getElementById("auth-name-group");
    const passwordGroup = document.getElementById("auth-password-group");
    const submitBtn = document.getElementById("auth-submit-btn");
    const googleBtn = document.getElementById("auth-google-btn");
    const divider = document.getElementById("auth-divider");
    const nameInput = document.getElementById("auth-name");
    const passwordInput = document.getElementById("auth-password");

    document.querySelectorAll("[data-auth-tab]").forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.authTab === mode);
    });

    if (mode === "signup") {
      if (title) title.textContent = "Create your account";
      if (copy) copy.textContent = "Back up your memories privately to your personal cloud.";
      if (nameGroup) nameGroup.hidden = false;
      if (passwordGroup) passwordGroup.hidden = false;
      if (nameInput) nameInput.required = true;
      if (passwordInput) passwordInput.required = true;
      if (submitBtn) submitBtn.textContent = "Create Account";
      if (googleBtn) googleBtn.hidden = false;
      if (divider) divider.hidden = false;
    } else if (mode === "reset") {
      if (title) title.textContent = "Reset password";
      if (copy) copy.textContent = "Enter your email and we'll send a password reset link.";
      if (nameGroup) nameGroup.hidden = true;
      if (passwordGroup) passwordGroup.hidden = true;
      if (nameInput) nameInput.required = false;
      if (passwordInput) passwordInput.required = false;
      if (submitBtn) submitBtn.textContent = "Send Reset Email";
      if (googleBtn) googleBtn.hidden = true;
      if (divider) divider.hidden = true;
    } else {
      if (title) title.textContent = "Welcome back";
      if (copy) copy.textContent = "Sign in to sync your photos, albums, and favorites.";
      if (nameGroup) nameGroup.hidden = true;
      if (passwordGroup) passwordGroup.hidden = false;
      if (nameInput) nameInput.required = false;
      if (passwordInput) passwordInput.required = true;
      if (submitBtn) submitBtn.textContent = "Sign In";
      if (googleBtn) googleBtn.hidden = false;
      if (divider) divider.hidden = false;
    }
  }

  function updateUserUI() {
    const app = window.Pixora;
    const fb = getFirebase();
    const user = currentUser;
    const displayName = user?.displayName || user?.email?.split("@")[0] || "My space";
    const initial = (displayName[0] || "P").toUpperCase();

    const profileBtn = document.getElementById("profile-button");
    if (profileBtn) {
      const avatar = profileBtn.querySelector(".avatar");
      const nameEl = profileBtn.querySelector(".profile-name");
      if (avatar) {
        avatar.innerHTML = user?.photoURL
          ? `<img src="${app.escapeHtml(user.photoURL)}" alt="" class="avatar-img">`
          : app.escapeHtml(initial);
      }
      if (nameEl) {
        nameEl.textContent = user ? displayName : (fb?.isConfigured ? "Sign in" : "My space");
      }
    }

    const sidebarUser = document.getElementById("sidebar-user");
    if (sidebarUser) {
      const avatar = sidebarUser.querySelector(".avatar");
      const strong = sidebarUser.querySelector("strong");
      const small = sidebarUser.querySelector("small");
      if (avatar) {
        avatar.innerHTML = user?.photoURL
          ? `<img src="${app.escapeHtml(user.photoURL)}" alt="" class="avatar-img">`
          : app.escapeHtml(initial);
      }
      if (strong) strong.textContent = user ? displayName : "Photo space";
      if (small) small.textContent = user ? (user.email || "Signed in") : (fb?.isConfigured ? "Tap to sign in" : "Local library");
    }

    const profileName = document.getElementById("profile-display-name");
    const profileEmail = document.getElementById("profile-email");
    const profileAvatar = document.getElementById("profile-modal-avatar");
    const profileUid = document.getElementById("profile-uid");
    if (profileName) profileName.textContent = displayName;
    if (profileEmail) profileEmail.textContent = user?.email || "No email";
    if (profileUid) profileUid.textContent = user?.uid ? `UID: ${user.uid}` : "";
    if (profileAvatar) {
      profileAvatar.innerHTML = user?.photoURL
        ? `<img src="${app.escapeHtml(user.photoURL)}" alt="" class="avatar-img">`
        : app.escapeHtml(initial);
    }

    const authGateCard = document.getElementById("cloud-auth-gate");
    const cloudContent = document.getElementById("cloud-authenticated-view");
    const configNotice = document.getElementById("cloud-config-notice");
    const configured = Boolean(fb?.isConfigured);

    if (configNotice) configNotice.hidden = configured;
    if (authGateCard) authGateCard.hidden = !configured || Boolean(user);
    if (cloudContent) cloudContent.hidden = !configured || !user;

    const settingsAccountTitle = document.getElementById("settings-account-title");
    const settingsAccountDesc = document.getElementById("settings-account-desc");
    const settingsAccountBtn = document.getElementById("settings-account-btn");
    if (settingsAccountTitle && settingsAccountDesc && settingsAccountBtn) {
      if (!configured) {
        settingsAccountTitle.textContent = "Firebase Cloud not configured";
        settingsAccountDesc.textContent = "Add your Firebase project credentials in js/firebase.js or configure them below to enable cloud backup.";
        settingsAccountBtn.textContent = "Configure Firebase";
      } else if (user) {
        settingsAccountTitle.textContent = displayName;
        settingsAccountDesc.textContent = `Signed in as ${user.email || user.uid}. Cloud sync is enabled for your account.`;
        settingsAccountBtn.textContent = "Manage Account";
      } else {
        settingsAccountTitle.textContent = "Sign in to PIXORA Cloud";
        settingsAccountDesc.textContent = "Back up photos, albums, and favorites across devices with Firebase.";
        settingsAccountBtn.textContent = "Sign In";
      }
    }
  }

  function openAuthModal(mode = "signin") {
    const fb = getFirebase();
    if (!fb?.isConfigured) {
      openConfigModal();
      return;
    }
    if (currentUser) {
      openProfileModal();
      return;
    }
    setMode(mode);
    document.getElementById("auth-dialog")?.showModal();
  }

  function openProfileModal() {
    updateUserUI();
    document.getElementById("profile-dialog")?.showModal();
  }

  function openConfigModal() {
    const fb = getFirebase();
    const form = document.getElementById("firebase-config-form");
    if (form && fb?.config) {
      form.apiKey.value = fb.config.apiKey || "";
      form.authDomain.value = fb.config.authDomain || "";
      form.projectId.value = fb.config.projectId || "";
      form.storageBucket.value = fb.config.storageBucket || "";
      form.messagingSenderId.value = fb.config.messagingSenderId || "";
      form.appId.value = fb.config.appId || "";
    }
    document.getElementById("firebase-config-dialog")?.showModal();
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();
    const fb = getFirebase();
    if (!fb?.isConfigured) {
      setAuthMessage("Firebase is not configured yet.");
      return;
    }
    const email = document.getElementById("auth-email").value.trim();
    const password = document.getElementById("auth-password").value;
    const name = document.getElementById("auth-name").value.trim();

    if (!email) {
      setAuthMessage("Please enter your email address.");
      return;
    }

    setAuthBusy(true);
    setAuthMessage("");
    try {
      const { authApi, auth } = fb;
      if (authMode === "signup") {
        if (!name) throw new Error("Please enter your name.");
        if (password.length < 6) throw new Error("Password must be at least 6 characters.");
        const cred = await authApi.createUserWithEmailAndPassword(auth, email, password);
        await authApi.updateProfile(cred.user, { displayName: name });
        currentUser = auth.currentUser;
        updateUserUI();
        document.getElementById("auth-dialog")?.close();
        window.Pixora.showToast(`Welcome to PIXORA Cloud, ${name}!`);
      } else if (authMode === "reset") {
        await authApi.sendPasswordResetEmail(auth, email);
        setAuthMessage(`Password reset email sent to ${email}. Check your inbox.`, "success");
        window.Pixora.showToast("Password reset email sent.");
      } else {
        await authApi.signInWithEmailAndPassword(auth, email, password);
        document.getElementById("auth-dialog")?.close();
        window.Pixora.showToast("Signed in to PIXORA Cloud.");
      }
    } catch (error) {
      setAuthMessage(friendlyAuthError(error), "error");
    } finally {
      setAuthBusy(false);
    }
  }

  async function signInWithGoogle() {
    const fb = getFirebase();
    if (!fb?.isConfigured) return;
    setAuthBusy(true);
    setAuthMessage("");
    try {
      const provider = new fb.authApi.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      await fb.authApi.signInWithPopup(fb.auth, provider);
      document.getElementById("auth-dialog")?.close();
      window.Pixora.showToast("Signed in with Google.");
    } catch (error) {
      setAuthMessage(friendlyAuthError(error), "error");
    } finally {
      setAuthBusy(false);
    }
  }

  async function logout() {
    const fb = getFirebase();
    if (!fb?.isConfigured || !fb.auth) return;
    try {
      await fb.authApi.signOut(fb.auth);
      document.getElementById("profile-dialog")?.close();
      window.Pixora.showToast("Signed out of PIXORA Cloud.");
    } catch (error) {
      window.Pixora.showError(error, "Could not sign out.");
    }
  }

  async function sendResetForCurrentUser() {
    const fb = getFirebase();
    if (!fb?.isConfigured || !currentUser?.email) return;
    try {
      await fb.authApi.sendPasswordResetEmail(fb.auth, currentUser.email);
      window.Pixora.showToast(`Password reset email sent to ${currentUser.email}.`);
    } catch (error) {
      window.Pixora.showError(error, "Could not send password reset email.");
    }
  }

  function bindEvents() {
    document.getElementById("auth-form")?.addEventListener("submit", handleAuthSubmit);
    document.getElementById("auth-google-btn")?.addEventListener("click", signInWithGoogle);
    document.getElementById("logout-btn")?.addEventListener("click", logout);
    document.getElementById("profile-reset-password")?.addEventListener("click", sendResetForCurrentUser);

    document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
      btn.addEventListener("click", () => setMode(btn.dataset.authTab));
    });

    document.getElementById("firebase-config-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const fb = getFirebase();
      if (!fb) return;
      try {
        fb.saveRuntimeConfig({
          apiKey: form.apiKey.value,
          authDomain: form.authDomain.value,
          projectId: form.projectId.value,
          storageBucket: form.storageBucket.value,
          messagingSenderId: form.messagingSenderId.value,
          appId: form.appId.value
        });
        document.getElementById("firebase-config-dialog")?.close();
        window.Pixora.showToast("Firebase configuration saved. Reloading…");
        window.setTimeout(() => window.location.reload(), 600);
      } catch (error) {
        window.Pixora.showToast(error.message);
      }
    });

    document.getElementById("firebase-config-clear")?.addEventListener("click", () => {
      const fb = getFirebase();
      fb?.clearRuntimeConfig();
      document.getElementById("firebase-config-dialog")?.close();
      window.Pixora.showToast("Saved browser Firebase config cleared. Reloading…");
      window.setTimeout(() => window.location.reload(), 600);
    });
  }

  async function init() {
    bindEvents();
    const fb = await (window.PixoraFirebase?.ready || new Promise((resolve) => {
      window.addEventListener("pixora:firebase-ready", (e) => resolve(e.detail), { once: true });
    }));

    updateUserUI();

    if (fb?.isConfigured && fb.auth) {
      if (unsubscribeAuth) unsubscribeAuth();
      unsubscribeAuth = fb.authApi.onAuthStateChanged(fb.auth, async (user) => {
        currentUser = user || null;
        if (window.Pixora?.state) {
          window.Pixora.state.user = currentUser;
        }
        updateUserUI();
        if (window.PixoraSync?.onAuthChanged) {
          await window.PixoraSync.onAuthChanged(currentUser);
        }
        if (window.PixoraCloudGallery?.onAuthChanged) {
          window.PixoraCloudGallery.onAuthChanged(currentUser);
        }
      });
    } else {
      updateUserUI();
    }
  }

  window.PixoraAuth = Object.freeze({
    init,
    getUser: () => currentUser,
    openAuthModal,
    openProfileModal,
    openConfigModal,
    setMode,
    logout,
    updateUserUI
  });
})();
