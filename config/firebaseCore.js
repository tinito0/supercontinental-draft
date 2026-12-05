// Firebase app + Firestore only. The public league site (hooks/useLeagueData.js) imports this module so it never
// downloads the Auth or Storage SDKs. The draft imports config/firebase.js, which adds both on top of this.
//
// Firestore keeps the persistent multi-tab cache for everyone: there is one Firestore instance per page, the
// league and the draft share the same origin and IndexedDB, and the league's offline guard
// (listenWithOfflineGuard) and the installed PWA read from that cache when the connection drops.
import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";

const FIREBASE_API_KEY = import.meta.env.VITE_FIREBASE_API_KEY;
const FIREBASE_PROJECT_ID = import.meta.env.VITE_FIREBASE_PROJECT_ID;
const FIREBASE_MESSAGING_SENDER_ID = import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID;
const FIREBASE_AUTH_DOMAIN = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;
const FIREBASE_STORAGE_BUCKET = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET;
const FIREBASE_APP_ID = import.meta.env.VITE_FIREBASE_APP_ID;
// App Check (OWASP audit, Dec 2026): Firestore only answers requests that carry a token proving they come from this
// site, so a script holding the public config can't drain the Spark read quota. reCAPTCHA v3 key from the Firebase
// console → App Check; without it the site runs as before (App Check off). On localhost, VITE_APPCHECK_DEBUG=true
// prints a debug token to register in the console.
const APPCHECK_SITE_KEY = import.meta.env.VITE_APPCHECK_SITE_KEY;
const APPCHECK_DEBUG = import.meta.env.VITE_APPCHECK_DEBUG === 'true';

let app;
let db;
let firebaseInitializationError = null;

try {
  const firebaseConfig = {
    apiKey: FIREBASE_API_KEY,
    authDomain: FIREBASE_AUTH_DOMAIN,
    projectId: FIREBASE_PROJECT_ID,
    storageBucket: FIREBASE_STORAGE_BUCKET,
    messagingSenderId: FIREBASE_MESSAGING_SENDER_ID,
    appId: FIREBASE_APP_ID,
  };

  if (!firebaseConfig.apiKey || firebaseConfig.apiKey.includes("TU_")) {
    throw new Error("Las credenciales de Firebase no están configuradas correctamente.");
  }

  app = initializeApp(firebaseConfig);
  if (APPCHECK_SITE_KEY) {
    try {
      if (APPCHECK_DEBUG && typeof self !== 'undefined') self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
      initializeAppCheck(app, { provider: new ReCaptchaV3Provider(APPCHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
    } catch (e) {
      // Without App Check the reads still go out; once enforcement is on they fail, which shows up as load errors.
      console.error("No se pudo iniciar App Check.", e);
    }
  }
  db = initializeFirestore(app, {
    cache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  });
} catch (e) {
  console.error("Error al inicializar Firebase.", e);
  firebaseInitializationError = e;
}

export { app, db, firebaseInitializationError };
