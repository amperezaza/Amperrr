/**
 * Firebase project for cloud save (Google sign-in + Firestore).
 * Paste the values from Firebase console > Project settings > Your apps > Web app (SDK setup and configuration > Config).
 * These values are public by design (every Firebase web app ships them); the Firestore security rules in
 * firestore.rules are what keep each player's save private. Leave apiKey empty to hide cloud save.
 */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyC7E0ku87NzuESYXgTziYi3-ZrNM6284bo',
  authDomain: 'ironline-e66ab.firebaseapp.com',
  projectId: 'ironline-e66ab',
  appId: '1:185202112538:web:6b6e02ae0b9c9964cb79a3',
};

export const cloudConfigured = (): boolean => !!(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.authDomain);
