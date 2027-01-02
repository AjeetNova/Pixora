import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js";
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  sendPasswordResetEmail,
  updateProfile
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  setDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  collection,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js";
import {
  getStorage,
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-storage.js";

/**
 * ============================================================================
 * PIXORA — FIREBASE CONFIGURATION
 * ============================================================================
 * Replace the empty strings below with your actual Firebase Web App config
 * from: Firebase Console -> Project Settings -> Your Apps -> Web App.
 *
 * Note: Firebase client configuration is NOT a private server secret.
 * Data security is enforced by Firestore Security Rules (firestore.rules)
 * and Cloud Storage Security Rules (storage.rules) together with Firebase Auth.
 *
 * Never place Firebase Admin SDK service account keys in frontend code.
 * ============================================================================
 */
const FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

const RUNTIME_CONFIG_KEY = "pixora_firebase_config";
const REQUIRED_KEYS = ["apiKey", "authDomain", "projectId", "storageBucket", "appId"];

function loadEffectiveConfig() {
  try {
    const raw = localStorage.getItem(RUNTIME_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && hasRequiredFields(parsed)) {
        return { config: parsed, source: "localStorage" };
      }
    }
  } catch {
    // Ignore malformed localStorage config and fall back to FIREBASE_CONFIG.
  }
  return { config: FIREBASE_CONFIG, source: "file" };
}

function hasRequiredFields(cfg) {
  if (!cfg || typeof cfg !== "object") return false;
  return REQUIRED_KEYS.every((key) => typeof cfg[key] === "string" && cfg[key].trim().length > 0);
}

let resolveReady;
const ready = new Promise((resolve) => {
  resolveReady = resolve;
});

const api = {
  isConfigured: false,
  configSource: "file",
  initError: null,
  config: null,
  app: null,
  auth: null,
  db: null,
  storage: null,
  ready,
  authApi: {
    onAuthStateChanged,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signInWithPopup,
    GoogleAuthProvider,
    signOut,
    sendPasswordResetEmail,
    updateProfile
  },
  firestoreApi: {
    doc,
    setDoc,
    getDoc,
    getDocs,
    updateDoc,
    deleteDoc,
    collection,
    query,
    orderBy,
    onSnapshot,
    serverTimestamp,
    writeBatch
  },
  storageApi: {
    ref,
    uploadBytesResumable,
    getDownloadURL,
    deleteObject
  },
  saveRuntimeConfig(nextConfig) {
    if (!hasRequiredFields(nextConfig)) {
      throw new Error("Please provide apiKey, authDomain, projectId, storageBucket, and appId.");
    }
    const clean = {};
    for (const key of [...REQUIRED_KEYS, "messagingSenderId"]) {
      if (typeof nextConfig[key] === "string") clean[key] = nextConfig[key].trim();
    }
    localStorage.setItem(RUNTIME_CONFIG_KEY, JSON.stringify(clean));
  },
  clearRuntimeConfig() {
    localStorage.removeItem(RUNTIME_CONFIG_KEY);
  }
};

window.PixoraFirebase = api;

async function initFirebase() {
  const { config, source } = loadEffectiveConfig();
  api.configSource = source;
  api.config = config;

  if (!hasRequiredFields(config)) {
    api.isConfigured = false;
    resolveReady(api);
    window.dispatchEvent(new CustomEvent("pixora:firebase-ready", { detail: api }));
    return;
  }

  try {
    const app = getApps().length ? getApp() : initializeApp(config);
    const auth = getAuth(app);
    await setPersistence(auth, browserLocalPersistence).catch(() => {});

    let db;
    try {
      db = initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
      });
    } catch {
      db = getFirestore(app);
    }

    const storage = getStorage(app);

    api.app = app;
    api.auth = auth;
    api.db = db;
    api.storage = storage;
    api.isConfigured = true;
    api.initError = null;
  } catch (error) {
    console.error("PIXORA: Firebase initialization failed", error);
    api.isConfigured = false;
    api.initError = error;
  }

  resolveReady(api);
  window.dispatchEvent(new CustomEvent("pixora:firebase-ready", { detail: api }));
}

initFirebase();
