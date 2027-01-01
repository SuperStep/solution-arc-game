// Firebase web app config. These values are public identifiers, not secrets: access is
// limited by firestore.rules and by the authorized domains list in the Firebase console.
// Leave apiKey empty to run the site with no cloud sync at all.
globalThis.CR = globalThis.CR || {};
CR.firebaseConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  appId: '',
};
