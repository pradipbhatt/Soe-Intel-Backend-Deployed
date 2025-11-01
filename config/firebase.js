const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

// Initialize Firebase Admin SDK (service account if available, fallback to application default)
const initializeFirebase = () => {
  try {
    const serviceAccountPath = path.join(__dirname, 'serviceAccountKey.json');
    if (process.env.FIREBASE_USE_SERVICE_ACCOUNT === '1' && fs.existsSync(serviceAccountPath)) {
      const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
      });
      console.log('Firebase Admin initialized with service account.');
    } else {
      admin.initializeApp({
        credential: admin.credential.applicationDefault(),
        projectId: process.env.FIREBASE_PROJECT_ID,
      });
      console.log('Firebase Admin initialized with application default credentials.');
    }
  } catch (error) {
    console.error('Firebase initialization error:', error.message);
    console.log('Continuing without Firebase Admin. Some features may not work.');
  }
};

module.exports = { admin, initializeFirebase };
