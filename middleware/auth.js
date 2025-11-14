const { admin } = require('../config/firebase');
const User = require('../models/User');

/**
 * Middleware to verify Firebase ID token
 */
const verifyFirebaseToken = async (req, res, next) => {
  try {
    // Get token from header
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'No token provided. Authorization header must be in format: Bearer <token>'
      });
    }

    const idToken = authHeader.split('Bearer ')[1];

    // Development bypass (use with caution)
    if (process.env.DEV_AUTH_BYPASS === '1') {
      console.log('Auth bypass enabled (development mode).');
      req.user = { uid: 'dev-user', email: 'dev@test.com', id: 'dev-user-id', role: 'admin' };
      return next();
    }

    // SEO Development bypass
    if (process.env.DEV_SEO_BYPASS === '1' && req.originalUrl.includes('/seo')) {
      console.log('SEO Auth bypass enabled (development mode).');
      req.user = { uid: 'seo-dev-user', email: 'seo-dev@test.com', id: 'seo-dev-user-id', role: 'admin' };
      return next();
    }

    // Verify the Firebase ID token
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    
    // Get or create user in database
    const user = await User.findOne({ uid: decodedToken.uid });
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found. Please sign up first.'
      });
    }

    // Attach user to request
    req.user = user;
    req.firebaseUser = decodedToken;
    
    next();
  } catch (error) {
    console.error('Auth middleware error:', error.message);
    
    if (error.code === 'auth/id-token-expired') {
      return res.status(401).json({
        success: false,
        message: 'Token expired. Please login again.'
      });
    }
    
    if (error.code === 'auth/argument-error') {
      return res.status(401).json({
        success: false,
        message: 'Invalid token format'
      });
    }
    
    return res.status(401).json({
      success: false,
      message: 'Authentication failed',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * Middleware to check if user is admin or superadmin
 */
const isAdmin = (req, res, next) => {
  // Development bypass for SEO testing
  if (process.env.DEV_SEO_BYPASS === '1') {
    console.log('SEO Admin bypass enabled (development mode).');
    return next();
  }

  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required'
    });
  }

  if (req.user.role !== 'admin' && req.user.role !== 'superadmin') {
    return res.status(403).json({
      success: false,
      message: 'Admin access required'
    });
  }

  next();
};

/**
 * Middleware to check if user is moderator or admin
 */
const isModerator = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required'
    });
  }

  if (req.user.role !== 'moderator' && req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Moderator or Admin access required'
    });
  }

  next();
};

/**
 * Optional auth - doesn't fail if no token provided
 */
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }

    const idToken = authHeader.split('Bearer ')[1];
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    const user = await User.findOne({ uid: decodedToken.uid });
    
    if (user) {
      req.user = user;
      req.firebaseUser = decodedToken;
    }
    
    next();
  } catch (error) {
    // Continue without authentication
    next();
  }
};

module.exports = {
  verifyFirebaseToken,
  isAdmin,
  isModerator,
  optionalAuth
};
