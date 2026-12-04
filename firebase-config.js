// Paste your Firebase web config here (Firebase console → Project settings → Your apps → Web app → Config).
// Leave apiKey empty to keep Doo local-only (localStorage). Web config values are public by design;
// your data is protected by firestore.rules, not by hiding these.
export const firebaseConfig = {
  apiKey: "AIzaSyD47-GlmvyfpboicDMuRmbJ8rhBMlc2R_Q",
  authDomain: "doo-task.firebaseapp.com",
  projectId: "doo-task",
  storageBucket: "doo-task.firebasestorage.app",
  messagingSenderId: "446280173486",
  appId: "1:446280173486:web:dca42fe2a62999bf33aa3f",
  measurementId: "G-J0RCZXEQZQ"
};

// Firebase JS SDK version loaded from the CDN (only when apiKey is set). Bump as needed.
export const FIREBASE_VERSION = '10.14.1';
