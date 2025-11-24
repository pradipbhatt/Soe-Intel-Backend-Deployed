const { admin } = require('../config/firebase');
const User = require('../models/User');
const { validationResult } = require('express-validator');
const Otp = require('../models/Otp');
const { sendOtpEmail } = require('../utils/emailService');


// Added endpoints to mirror Reference auth (google/email/user/users/stats/update/delete)
// while keeping existing signup/login/profile endpoints intact.

/**
 * @route   POST /api/auth/signup
 * @desc    Register new user with Firebase
 * @access  Public
 */
const signup = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        errors: errors.array()
      });
    }

    const { idToken } = req.body;

    // Verify Firebase ID token
    const decodedToken = await admin.auth().verifyIdToken(idToken);

    // Check if user already exists
    let user = await User.findOne({ uid: decodedToken.uid });

    if (user) {
      return res.status(400).json({
        success: false,
        message: 'User already exists'
      });
    }

    // Get Firebase user details
    const firebaseUser = await admin.auth().getUser(decodedToken.uid);

    // Create new user
    user = await User.create({
      uid: firebaseUser.uid,
      email: firebaseUser.email,
      displayName: firebaseUser.displayName || firebaseUser.email.split('@')[0],
      photoURL: firebaseUser.photoURL,
      role: 'user'
    });

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      data: {
        user: {
          id: user._id,
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          photoURL: user.photoURL,
          role: user.role
        }
      }
    });
  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({
      success: false,
      message: 'Error during signup',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * @route   POST /api/auth/login
 * @desc    Login user with Firebase token
 * @access  Public
 */
const login = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        errors: errors.array()
      });
    }

    const { idToken } = req.body;

    // Verify Firebase ID token
    const decodedToken = await admin.auth().verifyIdToken(idToken);

    // Find or create user
    let user = await User.findOne({ uid: decodedToken.uid });

    if (!user) {
      user = await User.create({
        uid: decodedToken.uid,
        email: decodedToken.email,
        displayName: decodedToken.name || decodedToken.email?.split('@')[0] || 'User',
        photoURL: decodedToken.picture || '',
        role: 'user'
      });
    }

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        user: {
          id: user._id,
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          photoURL: user.photoURL,
          role: user.role
        }
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Error during login',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * @route   GET /api/auth/me
 * @desc    Get current user profile
 * @access  Private
 */
const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-__v');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.status(200).json({
      success: true,
      data: { user }
    });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching user profile',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * @route   PUT /api/auth/profile
 * @desc    Update user profile
 * @access  Private
 */
const updateProfile = async (req, res) => {
  try {
    const { displayName, bio, phone, phoneNumber, batch, semester, department, address, interests, preferences } = req.body;

    const updateFields = {};
    if (displayName !== undefined) updateFields.displayName = displayName;
    if (bio !== undefined) updateFields.bio = bio;
    // Handle both 'phone' and 'phoneNumber' for compatibility
    if (phone !== undefined) updateFields.phone = phone;
    if (phoneNumber !== undefined) updateFields.phone = phoneNumber;
    if (batch !== undefined) updateFields.batch = batch;
    if (semester !== undefined) updateFields.semester = semester;
    if (department !== undefined) updateFields.department = department;
    if (address !== undefined) updateFields.address = address;
    if (interests !== undefined) updateFields.interests = interests;
    if (preferences !== undefined) updateFields.preferences = preferences;

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updateFields },
      { new: true, runValidators: true }
    ).select('-__v');

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      data: { user }
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating profile',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * @route   DELETE /api/auth/account
 * @desc    Delete user account
 * @access  Private
 */
const deleteAccount = async (req, res) => {
  try {
    // Try to delete from Firebase, but don't block if it fails (e.g. missing service account)
    try {
      await admin.auth().deleteUser(req.user.uid);
    } catch (firebaseError) {
      console.warn('Warning: Failed to delete user from Firebase:', firebaseError.message);
      // Continue to delete from MongoDB
    }

    // Delete from database
    await User.findByIdAndDelete(req.user._id);

    res.status(200).json({
      success: true,
      message: 'Account deleted successfully'
    });
  } catch (error) {
    console.error('Delete account error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting account',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * @route   POST /api/auth/verify-token
 * @desc    Verify if Firebase token is valid
 * @access  Public
 */
const verifyToken = async (req, res) => {
  try {
    const { idToken } = req.body;

    if (!idToken) {
      return res.status(400).json({
        success: false,
        message: 'Token is required'
      });
    }

    const decodedToken = await admin.auth().verifyIdToken(idToken);

    res.status(200).json({
      success: true,
      message: 'Token is valid',
      data: {
        uid: decodedToken.uid,
        email: decodedToken.email,
        emailVerified: decodedToken.email_verified
      }
    });
  } catch (error) {
    res.status(401).json({
      success: false,
      message: 'Invalid or expired token',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * @route   POST /api/auth/send-otp
 * @desc    Send OTP for email verification
 * @access  Public
 */
const sendOtp = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email is required'
      });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User already exists'
      });
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    // Save OTP to database
    await Otp.create({ email, otp });

    // Send email
    const emailSent = await sendOtpEmail(email, otp);

    if (!emailSent) {
      return res.status(500).json({
        success: false,
        message: 'Failed to send OTP email'
      });
    }

    res.status(200).json({
      success: true,
      message: 'OTP sent successfully'
    });
  } catch (error) {
    console.error('Send OTP error:', error);
    res.status(500).json({
      success: false,
      message: 'Error sending OTP',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * @route   POST /api/auth/verify-otp
 * @desc    Verify OTP
 * @access  Public
 */
const verifyOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Email and OTP are required'
      });
    }

    // Find OTP
    const otpRecord = await Otp.findOne({ email, otp });

    if (!otpRecord) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired OTP'
      });
    }

    // Delete OTP after successful verification (optional, but good for security)
    // await Otp.deleteOne({ _id: otpRecord._id });

    res.status(200).json({
      success: true,
      message: 'OTP verified successfully'
    });
  } catch (error) {
    console.error('Verify OTP error:', error);
    res.status(500).json({
      success: false,
      message: 'Error verifying OTP',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

module.exports = {
  signup,
  login,
  getMe,
  updateProfile,
  deleteAccount,
  verifyToken,
  sendOtp,
  verifyOtp,

  getUserCount: async (req, res) => {
    try {
      const count = await User.countDocuments();
      return res.status(200).json({
        success: true,
        count
      });
    } catch (error) {
      console.error('Get user count failed:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch user count',
        count: 0
      });
    }
  },
  // New: Reference-style endpoints
  googleAuth: async (req, res) => {
    try {
      console.log('🔵 Backend: Google auth request received');
      const { idToken, name, email: requestEmail } = req.body;
      console.log('📦 Backend: Request data:', { hasToken: !!idToken, name, email: requestEmail });

      // Try token verification with fallback
      let decodedToken;
      try {
        console.log('🔐 Backend: Verifying Firebase token...');
        decodedToken = await admin.auth().verifyIdToken(idToken);
        console.log('✅ Backend: Token verified successfully');
        console.log('👤 Backend: Decoded token UID:', decodedToken.uid);
        console.log('📧 Backend: Decoded token email:', decodedToken.email);
      } catch (error) {
        if (process.env.DEV_AUTH_BYPASS === '1') {
          console.warn('⚠️  Firebase unavailable, using dev bypass mode');
          decodedToken = {
            uid: 'dev-admin-' + Date.now(),
            email: 'admin@dev.com',
            name: name || 'Dev Admin',
            picture: ''
          };
        } else {
          console.error('❌ Backend: Token verification failed:', error.message);
          throw error;
        }
      }

      const { uid, email, picture } = decodedToken;

      // Try MongoDB with error handling
      let user;
      try {
        console.log('🔍 Backend: Looking up user in database...');
        user = await User.findOne({ uid });
        if (!user) {
          console.log('➕ Backend: User not found, creating new user...');
          user = await User.create({
            uid,
            displayName: name || decodedToken.name || (email ? email.split('@')[0] : 'User'),
            email,
            photoURL: picture || '',
            role: 'student' // Default role for new users
          });
          console.log('✅ Backend: New user created with ID:', user._id);
        } else {
          console.log('✅ Backend: Existing user found with ID:', user._id);
        }
        console.log('👤 Backend: User role:', user.role);
      } catch (dbError) {
        if (dbError.message.includes('buffering timed out') || process.env.DEV_AUTH_BYPASS === '1') {
          console.warn('⚠️  MongoDB unavailable, using mock user');
          user = {
            _id: 'mock-id',
            uid,
            email,
            displayName: name || 'Dev User',
            photoURL: picture || '',
            role: 'student'
          };
        } else {
          console.error('❌ Backend: Database error:', dbError.message);
          throw dbError;
        }
      }

      console.log('🎉 Backend: Google authentication successful');
      return res.status(200).json({ message: 'User authenticated', user });
    } catch (error) {
      console.error('❌ Backend: Google auth error:', error);
      return res.status(401).json({ message: 'Authentication failed', error: error.message });
    }
  },

  emailAuth: async (req, res) => {
    try {
      console.log('📧 Backend: Email auth request received');
      const { idToken, name } = req.body;
      console.log('📦 Backend: Request data:', { hasToken: !!idToken, name });

      console.log('🔐 Backend: Verifying Firebase token...');
      const decodedToken = await admin.auth().verifyIdToken(idToken);
      console.log('✅ Backend: Token verified successfully');

      const uid = decodedToken.uid;
      console.log('👤 Backend: User UID:', uid);
      console.log('📧 Backend: User email:', decodedToken.email);

      const userData = {
        uid,
        displayName: name || decodedToken.name || 'User',
        email: decodedToken.email,
        photoURL: decodedToken.picture || ''
      };

      console.log('🔍 Backend: Looking up user in database...');
      let user = await User.findOne({ uid });
      if (!user) {
        console.log('➕ Backend: Creating new user...');
        user = new User(userData);
        await user.save();
        console.log('✅ Backend: New user created with ID:', user._id);
      } else {
        console.log('✅ Backend: Existing user found with ID:', user._id);
        if (name) {
          console.log('📝 Backend: Updating user display name...');
          user.displayName = name;
          await user.save();
        }
      }
      console.log('👤 Backend: User role:', user.role);
      console.log('🎉 Backend: Email authentication successful');
      return res.status(200).json({ user });
    } catch (error) {
      console.error('❌ Backend: Email auth error:', error);
      return res.status(500).json({ message: 'Authentication failed', error });
    }
  },

  getCurrentUser: async (req, res) => {
    try {
      const { idToken } = req.body;

      // Try token verification with fallback
      let decodedToken;
      try {
        decodedToken = await admin.auth().verifyIdToken(idToken);
      } catch (error) {
        if (process.env.DEV_AUTH_BYPASS === '1') {
          console.warn('⚠️  Firebase unavailable, using dev bypass mode');
          decodedToken = {
            uid: 'dev-admin-user',
            email: 'admin@dev.com',
            name: 'Dev Admin',
            picture: ''
          };
        } else {
          throw error;
        }
      }

      // Try MongoDB with error handling
      let user;
      try {
        user = await User.findOne({ uid: decodedToken.uid });
        if (!user) {
          user = await User.create({
            uid: decodedToken.uid,
            email: decodedToken.email,
            displayName: decodedToken.name || 'Anonymous',
            photoURL: decodedToken.picture || '',
            role: 'student' // Default role for new users
          });
        }
      } catch (dbError) {
        if (dbError.message.includes('buffering timed out') || process.env.DEV_AUTH_BYPASS === '1') {
          console.warn('⚠️  MongoDB unavailable, using mock user');
          user = {
            _id: 'mock-user-id',
            uid: decodedToken.uid,
            email: decodedToken.email,
            displayName: decodedToken.name || 'Dev User',
            photoURL: decodedToken.picture || '',
            role: 'student'
          };
        } else {
          throw dbError;
        }
      }

      return res.status(200).json({ user });
    } catch (error) {
      console.error('Fetch current user failed:', error);
      return res.status(401).json({ message: 'Invalid or expired token' });
    }
  },

  getAllUsers: async (req, res) => {
    try {
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 20;
      const skip = (page - 1) * limit;
      const { role, search } = req.query;
      const query = {};
      if (role) query.role = role;
      if (search) {
        query.$or = [
          { displayName: { $regex: search, $options: 'i' } },
          { email: { $regex: search, $options: 'i' } }
        ];
      }

      const [users, total] = await Promise.all([
        User.find(query).skip(skip).limit(limit).lean(),
        User.countDocuments(query)
      ]);

      const totalPages = Math.ceil(total / limit);
      return res.status(200).json({
        users,
        pagination: {
          currentPage: page,
          totalPages,
          totalUsers: total,
          hasNext: page < totalPages,
          hasPrev: page > 1
        }
      });
    } catch (error) {
      console.error('Fetch users failed:', error);
      return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
  },

  getStats: async (req, res) => {
    try {
      const now = new Date();
      const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const totalUsers = await User.countDocuments();
      const newUsersThisWeek = await User.countDocuments({ createdAt: { $gte: oneWeekAgo } });
      return res.status(200).json({ totalUsers, newUsersThisWeek });
    } catch (error) {
      console.error('Fetch stats failed:', error);
      return res.status(500).json({ message: 'Failed to fetch statistics' });
    }
  },

  updateUser: async (req, res) => {
    const { uid, newRole } = req.body;
    if (!uid || !newRole) {
      return res.status(400).json({ message: 'UID and role update are required' });
    }
    try {
      const user = await User.findOneAndUpdate(
        { uid },
        { role: newRole },
        { new: true }
      );
      if (!user) return res.status(404).json({ message: 'User not found' });
      return res.status(200).json({ message: 'User updated successfully', user });
    } catch (error) {
      console.error('Update user failed:', error.message);
      return res.status(500).json({ message: 'Internal server error during user update' });
    }
  },

  deleteUser: async (req, res) => {
    try {
      const { uid } = req.body;
      const requester = req.user;
      if (!uid) return res.status(400).json({ message: 'UID is required' });
      if (!requester) return res.status(401).json({ message: 'Unauthorized' });
      const isSelf = requester.uid === uid;
      const isAdmin = requester.role === 'admin';
      if (!isSelf && !isAdmin) return res.status(403).json({ message: 'Forbidden' });

      await User.findOneAndDelete({ uid });
      try { await admin.auth().deleteUser(uid); } catch (_) { }
      return res.status(200).json({ message: 'User deleted successfully' });
    } catch (error) {
      console.error('Delete user failed:', error.message);
      return res.status(500).json({ message: 'Failed to delete user' });
    }
  },

  // Send password reset email
  forgotPassword: async (req, res) => {
    try {
      const { email } = req.body;

      if (!email) {
        return res.status(400).json({
          success: false,
          message: 'Email is required'
        });
      }

      // Check if user exists
      const user = await User.findOne({ email });

      // For security, always return success even if user doesn't exist
      // This prevents email enumeration attacks

      if (user) {
        // Generate password reset link using Firebase
        const resetLink = await admin.auth().generatePasswordResetLink(email, {
          url: process.env.FRONTEND_URL || 'http://localhost:3000',
        });

        // Send email with reset link
        const { sendPasswordResetEmail } = require('../utils/emailService');
        await sendPasswordResetEmail(email, resetLink);

        console.log(`✅ Password reset email sent to: ${email}`);
      } else {
        console.log(`⚠️ Password reset requested for non-existent email: ${email}`);
      }

      // Always return success to prevent email enumeration
      return res.status(200).json({
        success: true,
        message: 'If an account exists with this email, a password reset link has been sent.'
      });

    } catch (error) {
      console.error('Forgot password error:', error);

      if (error.codePrefix === 'app' && error.errorInfo?.code === 'app/invalid-credential') {
        return res.status(500).json({
          success: false,
          message: 'Server configuration error: Missing Firebase Service Account. Please contact support.',
          error: process.env.NODE_ENV === 'development' ? 'Missing serviceAccountKey.json or invalid credentials' : undefined
        });
      }

      return res.status(500).json({
        success: false,
        message: 'Failed to process password reset request',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  },

  // Verify password reset token (optional - Firebase handles this on frontend)
  verifyResetToken: async (req, res) => {
    try {
      const { oobCode } = req.body;

      if (!oobCode) {
        return res.status(400).json({
          success: false,
          message: 'Reset code is required'
        });
      }

      // Verify the password reset code
      const email = await admin.auth().verifyPasswordResetCode(oobCode);

      return res.status(200).json({
        success: true,
        message: 'Reset code is valid',
        email
      });

    } catch (error) {
      console.error('Verify reset token error:', error);
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset code'
      });
    }
  },

  // Confirm password reset (optional - Firebase handles this on frontend)
  confirmPasswordReset: async (req, res) => {
    try {
      const { oobCode, newPassword } = req.body;

      if (!oobCode || !newPassword) {
        return res.status(400).json({
          success: false,
          message: 'Reset code and new password are required'
        });
      }

      // Confirm the password reset
      await admin.auth().confirmPasswordReset(oobCode, newPassword);

      return res.status(200).json({
        success: true,
        message: 'Password has been reset successfully'
      });

    } catch (error) {
      console.error('Confirm password reset error:', error);
      return res.status(400).json({
        success: false,
        message: 'Failed to reset password. The code may be invalid or expired.'
      });
    }
  }
};
