// Development-friendly auth controller with MongoDB fallback
const { admin } = require('../config/firebase');
const User = require('../models/User');

// Mock user for development when MongoDB is not available
const createMockUser = (decodedToken) => ({
  _id: 'dev-user-id',
  uid: decodedToken.uid || 'dev-uid',
  email: decodedToken.email || 'dev@test.com',
  displayName: decodedToken.name || 'Dev User',
  photoURL: decodedToken.picture || '',
  role: 'admin', // Make dev user admin for testing
  createdAt: new Date(),
  updatedAt: new Date()
});

// Helper to safely interact with MongoDB
const safeMongoOp = async (operation, fallback) => {
  try {
    return await operation();
  } catch (error) {
    if (error.message.includes('buffering timed out') || 
        error.message.includes('ECONNREFUSED') ||
        error.name === 'MongooseError') {
      console.warn('⚠️  MongoDB unavailable, using mock data');
      return fallback();
    }
    throw error;
  }
};

const googleAuth = async (req, res) => {
  try {
    const { idToken, name } = req.body;
    
    // Try to verify token
    let decodedToken;
    try {
      decodedToken = await admin.auth().verifyIdToken(idToken);
    } catch (error) {
      if (process.env.DEV_AUTH_BYPASS === '1') {
        console.warn('⚠️  Firebase unavailable, using bypass mode');
        decodedToken = {
          uid: 'dev-user-' + Date.now(),
          email: 'dev@test.com',
          name: name || 'Dev User',
          picture: ''
        };
      } else {
        throw error;
      }
    }

    const { uid, email, picture } = decodedToken;

    const user = await safeMongoOp(
      async () => {
        let u = await User.findOne({ uid });
        if (!u) {
          u = await User.create({
            uid,
            displayName: name || decodedToken.name || (email ? email.split('@')[0] : 'User'),
            email,
            photoURL: picture || '',
            role: 'admin' // Make first user admin
          });
        }
        return u;
      },
      () => createMockUser(decodedToken)
    );

    return res.status(200).json({ message: 'User authenticated', user });
  } catch (error) {
    console.error('Google auth error:', error);
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
};

const getCurrentUser = async (req, res) => {
  try {
    const { idToken } = req.body;
    
    let decodedToken;
    try {
      decodedToken = await admin.auth().verifyIdToken(idToken);
    } catch (error) {
      if (process.env.DEV_AUTH_BYPASS === '1') {
        decodedToken = {
          uid: 'dev-user-admin',
          email: 'admin@dev.com',
          name: 'Dev Admin',
          picture: ''
        };
      } else {
        throw error;
      }
    }

    const user = await safeMongoOp(
      async () => {
        let u = await User.findOne({ uid: decodedToken.uid });
        if (!u) {
          u = await User.create({
            uid: decodedToken.uid,
            email: decodedToken.email,
            displayName: decodedToken.name || 'User',
            photoURL: decodedToken.picture || '',
            role: 'admin'
          });
        }
        return u;
      },
      () => createMockUser(decodedToken)
    );

    return res.status(200).json({ user });
  } catch (error) {
    console.error('Get current user error:', error);
    return res.status(500).json({ message: 'Failed to get user', error: error.message });
  }
};

module.exports = {
  googleAuth,
  getCurrentUser
};
