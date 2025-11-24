const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const {
  signup,
  login,
  getMe,
  updateProfile,
  deleteAccount,
  verifyToken,
  getUserCount,
  googleAuth,
  emailAuth,
  getCurrentUser,
  getAllUsers,
  getStats,
  updateUser,
  deleteUser,
  forgotPassword,
  verifyResetToken,

  confirmPasswordReset,
  sendOtp,
  verifyOtp
} = require('../controllers/authController');
const { verifyFirebaseToken, isAdmin } = require('../middleware/auth');
const verifyTokenMiddleware = require('../middleware/verifyToken');

/**
 * @route   POST /api/auth/signup
 * @desc    Register new user
 * @access  Public
 */
router.post(
  '/signup',
  [
    body('idToken').notEmpty().withMessage('Firebase ID token is required')
  ],
  signup
);

/**
 * @route   POST /api/auth/login
 * @desc    Login user
 * @access  Public
 */
router.post(
  '/login',
  [
    body('idToken').notEmpty().withMessage('Firebase ID token is required')
  ],
  login
);

/**
 * @route   POST /api/auth/verify-token
 * @desc    Verify Firebase token
 * @access  Public
 */
router.post(
  '/verify-token',
  [
    body('idToken').notEmpty().withMessage('Token is required')
  ],
  verifyToken
);

/**
 * @route   GET /api/auth/me
 * @desc    Get current user profile
 * @access  Private
 */
router.get('/me', verifyFirebaseToken, getMe);

/**
 * @route   PUT /api/auth/profile
 * @desc    Update user profile
 * @access  Private
 */
router.put(
  '/profile',
  verifyFirebaseToken,
  [
    body('displayName').optional().trim().isLength({ min: 2, max: 50 })
      .withMessage('Display name must be between 2 and 50 characters'),
    body('bio').optional().isLength({ max: 500 })
      .withMessage('Bio must not exceed 500 characters'),
    body('phoneNumber').optional().isMobilePhone()
      .withMessage('Invalid phone number format')
  ],
  updateProfile
);

/**
 * @route   DELETE /api/auth/account
 * @desc    Delete user account
 * @access  Private
 */
router.delete('/account', verifyFirebaseToken, deleteAccount);

module.exports = router;

// Reference-style routes (added at bottom to avoid interfering with existing ones)
// 🔐 Google Sign-In or Sign-Up
router.post('/google', googleAuth);

// 📧 Email/Password Sign-In or Sign-Up
router.post('/email', emailAuth);

// 👤 Get current user info
router.post('/user', getCurrentUser);

// Get all users with pagination (Admin only)
router.get('/users', verifyFirebaseToken, isAdmin, getAllUsers);

// Get basic stats (Admin only)
router.get('/stats', verifyFirebaseToken, isAdmin, getStats);

// Get user count (public endpoint for homepage)
router.get('/user-count', getUserCount);

// 📝 Update user role (Admin only)
router.put('/user', verifyFirebaseToken, isAdmin, updateUser);

// 📝 Update own profile (requires token verification)
router.put('/user/profile', verifyTokenMiddleware, updateProfile);

// 🗑 Delete user account (Admin only)
router.delete('/user', verifyFirebaseToken, isAdmin, deleteUser);

// 🔐 Password Reset Routes
// Send password reset email
router.post(
  '/forgot-password',
  [
    body('email').isEmail().withMessage('Valid email is required')
  ],
  forgotPassword
);

// Verify password reset token
router.post(
  '/verify-reset-token',
  [
    body('oobCode').notEmpty().withMessage('Reset code is required')
  ],
  verifyResetToken
);

// Confirm password reset
router.post(
  '/confirm-password-reset',
  [
    body('oobCode').notEmpty().withMessage('Reset code is required'),
    body('newPassword').isLength({ min: 6 }).withMessage('Password must be at least 6 characters')
  ],
  confirmPasswordReset
);

// OTP Routes
router.post('/send-otp', sendOtp);
router.post('/verify-otp', verifyOtp);

module.exports = router;
