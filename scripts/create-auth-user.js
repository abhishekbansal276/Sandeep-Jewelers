/**
 * Create Firebase Auth User for Owner
 * Run with: node scripts/create-auth-user.js
 *
 * This creates the owner user in Firebase Authentication
 * Requires Firebase Admin SDK credentials
 */

require('dotenv').config({ path: '.env.local' });
const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

// Initialize Firebase Admin
if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    }),
  });
}

const auth = getAuth();

async function createOwnerUser() {
  const email = process.env.SEED_OWNER_EMAIL;
  const password = process.env.SEED_OWNER_PASSWORD;
  const displayName = process.env.SEED_OWNER_NAME || 'Store Owner';

  if (!email || !password) {
    console.error('Missing SEED_OWNER_EMAIL or SEED_OWNER_PASSWORD in .env.local');
    process.exit(1);
  }

  try {
    console.log('Creating owner user in Firebase Authentication...');
    console.log(`Email: ${email}`);
    console.log(`Display Name: ${displayName}`);

    // Check if user already exists
    try {
      const existingUser = await auth.getUserByEmail(email);
      console.log(`⚠️ User already exists with UID: ${existingUser.uid}`);
      console.log('You can use this UID to update Firestore documents.');
      return existingUser.uid;
    } catch (error) {
      if (error.code !== 'auth/user-not-found') {
        throw error;
      }
      // User doesn't exist, continue to create
    }

    // Create the user
    const userRecord = await auth.createUser({
      email,
      password,
      displayName,
      emailVerified: false,
      disabled: false,
    });

    console.log(`\n✅ Owner user created successfully!`);
    console.log(`UID: ${userRecord.uid}`);
    console.log(`Email: ${userRecord.email}`);
    console.log(`Display Name: ${userRecord.displayName}`);

    // Set custom claims for role-based access
    await auth.setCustomUserClaims(userRecord.uid, {
      role: 'owner',
      branchIds: ['branch_1', 'branch_2'],
    });
    console.log('✅ Custom claims set (role: owner, branchIds: [branch_1, branch_2])');

    console.log('\nNext steps:');
    console.log('1. Ensure SEED_OWNER_EMAIL & SEED_OWNER_PASSWORD match in .env.local');
    console.log('2. Run the setup script: node scripts/setup-firestore.js');

    return userRecord.uid;

  } catch (error) {
    console.error('❌ Error creating user:', error);
    process.exit(1);
  }
}

createOwnerUser().then(() => {
  process.exit(0);
}).catch(err => {
  console.error('❌ Failed:', err);
  process.exit(1);
});