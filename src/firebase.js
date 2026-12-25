// Public demo builds need no cloud project or credentials. `import.meta.env` is
// missing only in the Node tests, which use the SDK's own data types.
const inApp = !!import.meta.env;
const isDemo = !inApp || import.meta.env.VITE_DEMO_MODE !== 'false';
const firebaseConfig = inApp ? {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
} : {};
if (!isDemo && (!firebaseConfig.apiKey || !firebaseConfig.authDomain || !firebaseConfig.projectId || !firebaseConfig.appId)) {
  throw new Error('Cloud mode requires an explicitly configured Firebase project.');
}
// Load the optional SDK only for an explicitly configured cloud build. Public
// demo visitors do not download or execute Firebase authentication/Firestore.
let firestore;
let authentication;
let cloudDb = null;
let cloudAuth = null;
if (!inApp) firestore = await import('firebase/firestore');
else if (!isDemo) {
  const [{ initializeApp }, store, identity] = await Promise.all([
    import('firebase/app'), import('firebase/firestore'), import('firebase/auth'),
  ]);
  firestore = store;
  authentication = identity;
  const app = initializeApp(firebaseConfig);
  try {
    // Keeps data on the device, so the app still opens without a network.
    cloudDb = store.initializeFirestore(app, {
      localCache: store.persistentLocalCache({ tabManager: store.persistentMultipleTabManager() }),
    });
  } catch {
    cloudDb = store.initializeFirestore(app, { localCache: store.memoryLocalCache() });
  }
  cloudAuth = identity.getAuth(app);
}

export const db = cloudDb;
export const auth = cloudAuth;
export const Timestamp = firestore?.Timestamp;
const call = (sdk, name) => (...args) => {
  if (!sdk) throw new Error('Cloud operations are unavailable in the public sample.');
  return sdk[name](...args);
};
export const collection = call(firestore, 'collection');
export const onSnapshot = call(firestore, 'onSnapshot');
export const addDoc = call(firestore, 'addDoc');
export const setDoc = call(firestore, 'setDoc');
export const updateDoc = call(firestore, 'updateDoc');
export const deleteDoc = call(firestore, 'deleteDoc');
export const doc = call(firestore, 'doc');
export const getDocsFromServer = call(firestore, 'getDocsFromServer');
export const runTransaction = call(firestore, 'runTransaction');
export const serverTimestamp = call(firestore, 'serverTimestamp');
export const writeBatch = call(firestore, 'writeBatch');
export const query = call(firestore, 'query');
export const where = call(firestore, 'where');
export const onAuthStateChanged = call(authentication, 'onAuthStateChanged');
export const signOut = call(authentication, 'signOut');
export const signInWithEmailAndPassword = call(authentication, 'signInWithEmailAndPassword');
