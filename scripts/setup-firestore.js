/**
 * Initial Store Bootstrap Script for Jewellery ERP
 * Run with: node scripts/setup-firestore.js
 *
 * Initializes only core store configuration (owner profile, shop, Main Branch,
 * tax settings, and zero-based numbering sequences) without any demo records.
 */

require('dotenv').config({ path: '.env.local' });

const OWNER_EMAIL = process.env.SEED_OWNER_EMAIL;
const OWNER_PASSWORD = process.env.SEED_OWNER_PASSWORD;

if (!OWNER_EMAIL || !OWNER_PASSWORD) {
  console.error('Missing SEED_OWNER_EMAIL or SEED_OWNER_PASSWORD in .env.local');
  process.exit(1);
}

function convertDates(obj, toTimestamp) {
  if (obj instanceof Date) return toTimestamp(obj);
  if (Array.isArray(obj)) return obj.map((item) => convertDates(item, toTimestamp));
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = convertDates(v, toTimestamp);
    }
    return out;
  }
  return obj;
}

function buildInitialConfig(uid) {
  const now = new Date();
  return {
    users: [
      {
        id: uid,
        uid,
        email: OWNER_EMAIL,
        displayName: process.env.SEED_OWNER_NAME || 'Store Owner',
        role: 'owner',
        branchIds: ['branch_1'],
        isActive: true,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      },
    ],
    shops: [
      {
        id: 'shop_1',
        name: process.env.NEXT_PUBLIC_APP_NAME || 'Sandeep Jewellers',
        logoUrl: '',
        address: '',
        phone: '',
        email: OWNER_EMAIL,
        website: '',
        invoiceFooter: 'Thank you for your business!',
        terms: '',
        createdAt: now,
        updatedAt: now,
      },
    ],
    settings: [
      {
        id: 'tax_config',
        gstRates: {
          gold: { cgst: 1.5, sgst: 1.5, igst: 3 },
          silver: { cgst: 1.5, sgst: 1.5, igst: 3 },
          diamond: { cgst: 0.75, sgst: 0.75, igst: 1.5 },
          making: { cgst: 9, sgst: 9, igst: 18 },
        },
        hsnCodes: {
          gold: '7113',
          silver: '7113',
          diamond: '7102',
          making: '9988',
        },
        placeOfSupply: '27',
        updatedAt: now,
      },
    ],
    branches: [
      {
        id: 'branch_1',
        name: 'Main Branch',
        address: '',
        city: '',
        state: '',
        stateCode: '27',
        phone: '',
        email: '',
        gstin: '',
        invoicePrefix: 'GST',
        estimatePrefix: 'EST',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    numberSequences: [
      { id: 'ns_1', branchId: 'branch_1', series: 'gst_invoice', prefix: 'GST', lastNumber: 0, updatedAt: now },
      { id: 'ns_2', branchId: 'branch_1', series: 'rough_estimate', prefix: 'EST', lastNumber: 0, updatedAt: now },
      { id: 'ns_3', branchId: 'branch_1', series: 'order', prefix: 'ORD', lastNumber: 0, updatedAt: now },
      { id: 'ns_4', branchId: 'branch_1', series: 'kitty_token', prefix: 'KTK', lastNumber: 0, updatedAt: now },
      { id: 'ns_5', branchId: 'branch_1', series: 'girvi', prefix: 'GV', lastNumber: 0, updatedAt: now },
      { id: 'ns_6', branchId: 'branch_1', series: 'payment', prefix: 'PAY', lastNumber: 0, updatedAt: now },
    ],
  };
}

async function initWithAdmin() {
  const { initializeApp, cert, getApps } = require('firebase-admin/app');
  const { getFirestore, Timestamp } = require('firebase-admin/firestore');
  const { getAuth } = require('firebase-admin/auth');

  if (!getApps().length) {
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
        clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY.replace(/\\n/g, '\n'),
      }),
    });
  }

  const adminAuth = getAuth();
  const db = getFirestore();
  let uid = '';
  try {
    const userRecord = await adminAuth.getUserByEmail(OWNER_EMAIL);
    uid = userRecord.uid;
  } catch {
    const created = await adminAuth.createUser({
      email: OWNER_EMAIL,
      password: OWNER_PASSWORD,
      displayName: process.env.SEED_OWNER_NAME || 'Store Owner',
    });
    uid = created.uid;
  }

  const collections = buildInitialConfig(uid);
  for (const [colName, docsList] of Object.entries(collections)) {
    const batch = db.batch();
    for (const item of docsList) {
      batch.set(db.collection(colName).doc(item.id), convertDates(item, (d) => Timestamp.fromDate(d)), { merge: true });
    }
    await batch.commit();
    console.log(`Initialized ${colName}: ${docsList.length} docs`);
  }
}

async function initWithClient() {
  const { initializeApp } = require('firebase/app');
  const { getAuth, signInWithEmailAndPassword } = require('firebase/auth');
  const { getFirestore, doc, writeBatch, Timestamp } = require('firebase/firestore');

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
  const cred = await signInWithEmailAndPassword(auth, OWNER_EMAIL, OWNER_PASSWORD);
  const uid = cred.user.uid;

  const collections = buildInitialConfig(uid);
  for (const [colName, docsList] of Object.entries(collections)) {
    const batch = writeBatch(db);
    for (const item of docsList) {
      batch.set(doc(db, colName, item.id), convertDates(item, (d) => Timestamp.fromDate(d)), { merge: true });
    }
    await batch.commit();
    console.log(`Initialized ${colName}: ${docsList.length} docs`);
  }
}

async function main() {
  const hasAdminKey =
    process.env.FIREBASE_ADMIN_PRIVATE_KEY &&
    !process.env.FIREBASE_ADMIN_PRIVATE_KEY.includes('YOUR_PRIVATE_KEY');

  if (hasAdminKey) {
    await initWithAdmin();
  } else {
    await initWithClient();
  }
  console.log('Store setup complete (clean production configuration, no demo records).');
}

main().catch((err) => {
  console.error('Setup failed:', err);
  process.exit(1);
});
