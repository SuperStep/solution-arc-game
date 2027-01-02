// Firebase account and the cloud mirror of js/progress.js.
// See spec player-accounts and spec progress-sync.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import { getAuth, setPersistence, browserLocalPersistence, onAuthStateChanged, signOut, GoogleAuthProvider, signInWithPopup, createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';

const BURST = 1500; // a run ends in several writes; send one
const MSG = {
  'auth/email-already-in-use': 'That address already has an account. Sign in instead.',
  'auth/weak-password': 'Use a password of at least 6 characters.',
  'auth/invalid-email': 'That does not look like an email address.',
  'auth/missing-password': 'Enter your password.',
  'auth/invalid-credential': 'Email or password is wrong.',
  'auth/wrong-password': 'Email or password is wrong.',
  'auth/user-not-found': 'Email or password is wrong.',
  'auth/user-disabled': 'This account is disabled.',
  'auth/too-many-requests': 'Too many attempts. Wait a little and try again.',
  'auth/network-request-failed': 'No connection to the sign-in service.',
  'auth/account-exists-with-different-credential': 'That address already has a password account. Sign in with it first.',
  'auth/unauthorized-domain': 'Sign-in is not allowed from this address.',
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups for this site.',
  'auth/operation-not-supported-in-this-environment': 'Sign-in needs the page served over http, not opened as a file.',
};
const QUIET = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'];
// A connection left idle long enough to be dropped fails before the request is sent,
// so the first call after a pause dies instantly and the next one succeeds.
const DROPPED = ['auth/network-request-failed', 'unavailable'];
const once = async call => {
  try { return await call(); } catch (e) { if (!DROPPED.includes(e?.code)) throw e; }
  return call();
};
const fail = e => { throw new Error(MSG[e?.code] || 'Something went wrong. Try again.'); };
const filled = p => ['m', 'studied', 'won'].some(f => Object.keys(p[f] || {}).length);

const cfg = CR.firebaseConfig;
if (!cfg?.apiKey) CR.account.unavailable('No Firebase project is configured. Progress is saved in this browser only.');
else start(cfg);

function start(cfg) {
  let auth, db;
  try {
    const app = initializeApp(cfg);
    auth = getAuth(app);
    db = getFirestore(app);
  } catch {
    return CR.account.unavailable('Sign-in unavailable. Progress is saved in this browser only.');
  }
  setPersistence(auth, browserLocalPersistence).catch(() => { /* the default already is local */ });

  let uid = null, timer = null, paused = false;
  const ref = () => doc(db, 'players', uid);
  const pause = () => { if (!paused) { paused = true; CR.account.notice('Cloud saving is paused. Progress is still saved in this browser.'); } };
  const push = async () => {
    timer = null;
    if (!uid) return;
    try { await once(() => setDoc(ref(), CR.progress.state())); paused = false; } catch { pause(); }
  };
  // A failed write is not queued: the next change sends the whole state again.
  CR.progress.watch(() => { if (uid) { clearTimeout(timer); timer = setTimeout(push, BURST); } });

  // Never rebuild a level the player is in the middle of.
  const redraw = () => { if (location.hash.startsWith('#/play/')) CR.refresh(); else CR.route(); };

  onAuthStateChanged(auth, async u => {
    clearTimeout(timer);
    timer = null;
    if (!u) { uid = null; CR.account.signedOut(); return; }
    uid = u.uid;
    CR.account.signedIn({ name: u.displayName || u.email });

    const local = CR.progress.state();
    let cloud;
    try { const snap = await once(() => getDoc(ref())); cloud = snap.exists() ? snap.data() : {}; } catch { return pause(); }
    const merged = CR.mergeProgress(local, cloud);
    if (CR.progress.adopt(merged)) redraw();
    if (!CR.sameProgress(merged, cloud)) await push();
    if (filled(local) && filled(cloud)) CR.account.notice('Progress from this browser was merged into your account.');
  });

  CR.account.ready({
    google: () => once(() => signInWithPopup(auth, new GoogleAuthProvider())).then(() => {}, e => { if (!QUIET.includes(e?.code)) fail(e); }),
    register: (mail, pw) => once(() => createUserWithEmailAndPassword(auth, mail, pw)).then(() => {}, fail),
    signIn: (mail, pw) => once(() => signInWithEmailAndPassword(auth, mail, pw)).then(() => {}, fail),
    signOut: async () => {
      if (timer) { clearTimeout(timer); await push(); } // flush while the rules still allow it
      await signOut(auth);
      CR.progress.clear();
      redraw();
    },
  });
}
