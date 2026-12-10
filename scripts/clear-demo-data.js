/**
 * Clear All Demo / Transactional Data Script
 * Run with: npm run clear:demo
 *
 * Removes operational collections (customers, karigars, products, bills, payments,
 * ledger, kitty, girvi, orders, repairs, goldRates, notifications, branch_2)
 * while preserving user accounts, shops, settings, and branch_1 (Main Branch),
 * and resets numberSequences counters to 0.
 */

require('dotenv').config({ path: '.env.local' });

const COLLECTIONS_TO_CLEAR = [
  'customers',
  'karigars',
  'products',
  'stockMovements',
  'goldRates',
  'bills',
  'billItems',
  'payments',
  'paymentAllocations',
  'customerLedger',
  'kittySchemes',
  'kittyMembers',
  'kittyTransactions',
  'girviRecords',
  'girviTransactions',
  'orders',
  'orderItems',
  'repairs',
  'notifications',
  'auditLogs',
];

async function clearWithAdmin() {
  const { initializeApp, cert, getApps } = require('firebase-admin/app');
  const { getFirestore, Timestamp } = require('firebase-admin/firestore');

  if (!getApps().length) {
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
        clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY.replace(/\\n/g, '\n'),
      }),
    });
  }

  const db = getFirestore();

  for (const colName of COLLECTIONS_TO_CLEAR) {
    const snap = await db.collection(colName).get();
    if (snap.empty) continue;
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = db.batch();
      for (const d of docs.slice(i, i + 400)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
    console.log(`Cleared ${colName}: ${docs.length} docs`);
  }

  // Remove demo branch_2 if present
  const branch2Ref = db.collection('branches').doc('branch_2');
  if ((await branch2Ref.get()).exists) {
    await branch2Ref.delete();
    console.log('Removed demo branch_2');
  }

  // Reset numbering sequences to 0
  const seqSnap = await db.collection('numberSequences').get();
  if (!seqSnap.empty) {
    const batch = db.batch();
    for (const d of seqSnap.docs) {
      batch.update(d.ref, { lastNumber: 0, updatedAt: Timestamp.now() });
    }
    await batch.commit();
    console.log(`Reset ${seqSnap.size} numberSequences to 0`);
  }

  // Clear sync manifest so connected clients fetch fresh empty state
  const syncRef = db.collection('settings').doc('sync_versions');
  if ((await syncRef.get()).exists) {
    await syncRef.delete();
    console.log('Cleared sync_versions manifest');
  }
}

async function clearWithClient() {
  const email = process.env.SEED_OWNER_EMAIL;
  const password = process.env.SEED_OWNER_PASSWORD;
  if (!email || !password) {
    console.error(
      'Set FIREBASE_ADMIN_* (recommended, clears all collections including immutable bills/payments/ledger) OR set SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD in .env.local.'
    );
    process.exit(1);
  }

  const { initializeApp } = require('firebase/app');
  const { getAuth, signInWithEmailAndPassword } = require('firebase/auth');
  const { getFirestore, collection, getDocs, deleteDoc, doc, updateDoc, Timestamp } = require('firebase/firestore');

  const app = initializeApp({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  });

  const auth = getAuth(app);
  const db = getFirestore(app);
  await signInWithEmailAndPassword(auth, email, password);

  const clientBlocked = [];
  for (const colName of COLLECTIONS_TO_CLEAR) {
    try {
      const snap = await getDocs(collection(db, colName));
      if (snap.empty) continue;
      let count = 0;
      for (const d of snap.docs) {
        await deleteDoc(d.ref);
        count++;
      }
      console.log(`Cleared ${colName}: ${count} docs`);
    } catch {
      clientBlocked.push(colName);
    }
  }

  try {
    await deleteDoc(doc(db, 'branches', 'branch_2'));
    console.log('Removed demo branch_2');
  } catch {
    // Ignore if absent
  }

  try {
    const seqSnap = await getDocs(collection(db, 'numberSequences'));
    for (const d of seqSnap.docs) {
      await updateDoc(d.ref, { lastNumber: 0, updatedAt: Timestamp.now() });
    }
    console.log(`Reset ${seqSnap.size} numberSequences to 0`);
  } catch {
    // Ignore if rule blocks
  }

  try {
    await deleteDoc(doc(db, 'settings', 'sync_versions'));
    console.log('Cleared sync_versions manifest');
  } catch {
    // Ignore if absent
  }

  if (clientBlocked.length > 0) {
    console.log(
      `\nNote: These append-only collections block client deletes in security rules: ${clientBlocked.join(', ')}.`
    );
    console.log(
      'To wipe them completely, add your Firebase Admin SDK key (FIREBASE_ADMIN_*) to .env.local and run `npm run clear:demo` again, or delete those collections in Firebase Console -> Firestore.'
    );
  }
}

async function main() {
  const hasAdminKey =
    process.env.FIREBASE_ADMIN_PRIVATE_KEY &&
    !process.env.FIREBASE_ADMIN_PRIVATE_KEY.includes('YOUR_PRIVATE_KEY');

  if (hasAdminKey) {
    console.log('Clearing all operational/demo data via Admin SDK...');
    await clearWithAdmin();
  } else {
    console.log('Clearing operational/demo data via Client SDK...');
    await clearWithClient();
  }
  console.log('Done.');
}

main().catch((err) => {
  console.error('Clear failed:', err);
  process.exit(1);
});
