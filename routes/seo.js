const express = require('express');
const { body } = require('express-validator');
const {
  getAllSEO,
  getSEOByPage,
  createSEO,
  updateSEO,
  deleteSEO,
  toggleSEOStatus,
  generateSitemap,
  bulkCreateDefaultSEO
} = require('../controllers/seoController');

const router = express.Router();

// Middleware to check if user is authenticated
const { verifyFirebaseToken } = require('../middleware/auth');
const adminAuth = require('../middleware/adminAuth');

// Validation rules for SEO creation/update
const seoValidation = [
  body('page')
    .trim()
    .isLength({ min: 1, max: 50 })
    .withMessage('Page identifier must be between 1 and 50 characters')
    .matches(/^[a-zA-Z0-9-_]+$/)
    .withMessage('Page identifier can only contain letters, numbers, hyphens, and underscores'),
  
  body('title')
    .trim()
    .isLength({ min: 10, max: 60 })
    .withMessage('Title must be between 10 and 60 characters'),
  
  body('description')
    .trim()
    .isLength({ min: 50, max: 160 })
    .withMessage('Description must be between 50 and 160 characters'),
  
  body('keywords')
    .optional()
    .isArray()
    .withMessage('Keywords must be an array'),
  
  body('ogTitle')
    .optional()
    .trim()
    .isLength({ max: 60 })
    .withMessage('Open Graph title must not exceed 60 characters'),
  
  body('ogDescription')
    .optional()
    .trim()
    .isLength({ max: 160 })
    .withMessage('Open Graph description must not exceed 160 characters'),
  
  body('ogImage')
    .optional({ checkFalsy: true })
    .isURL()
    .withMessage('Open Graph image must be a valid URL'),
  
  body('ogUrl')
    .optional({ checkFalsy: true })
    .isURL()
    .withMessage('Open Graph URL must be a valid URL'),
  
  body('twitterTitle')
    .optional()
    .trim()
    .isLength({ max: 60 })
    .withMessage('Twitter title must not exceed 60 characters'),
  
  body('twitterDescription')
    .optional()
    .trim()
    .isLength({ max: 160 })
    .withMessage('Twitter description must not exceed 160 characters'),
  
  body('twitterImage')
    .optional({ checkFalsy: true })
    .isURL()
    .withMessage('Twitter image must be a valid URL'),
  
  body('canonicalUrl')
    .optional({ checkFalsy: true })
    .isURL()
    .withMessage('Canonical URL must be a valid URL'),
  
  body('robots')
    .optional()
    .isIn(['index,follow', 'noindex,follow', 'index,nofollow', 'noindex,nofollow'])
    .withMessage('Invalid robots directive'),
  
  body('priority')
    .optional()
    .isFloat({ min: 0, max: 1 })
    .withMessage('Priority must be a number between 0 and 1'),
  
  body('changeFrequency')
    .optional()
    .isIn(['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never'])
    .withMessage('Invalid change frequency')
];

// Public routes
// @route   GET /api/seo
// @desc    Get all SEO configurations (public for frontend)
// @access  Public
router.get('/', getAllSEO);

// @route   GET /api/seo/sitemap.xml
// @desc    Generate sitemap XML
// @access  Public
router.get('/sitemap.xml', generateSitemap);

// @route   GET /api/seo/:page
// @desc    Get SEO configuration for a specific page
// @access  Public
router.get('/:page', getSEOByPage);

// Protected routes (Admin only)
// @route   POST /api/seo
// @desc    Create new SEO configuration
// @access  Private (Admin)
router.post('/', verifyFirebaseToken, adminAuth, seoValidation, createSEO);

// @route   PUT /api/seo/:id
// @desc    Update SEO configuration
// @access  Private (Admin)
router.put('/:id', verifyFirebaseToken, adminAuth, seoValidation, updateSEO);

// @route   DELETE /api/seo/:id
// @desc    Delete SEO configuration
// @access  Private (Admin)
router.delete('/:id', verifyFirebaseToken, adminAuth, deleteSEO);

// @route   PATCH /api/seo/:id/toggle
// @desc    Toggle SEO configuration active status
// @access  Private (Admin)
router.patch('/:id/toggle', verifyFirebaseToken, adminAuth, toggleSEOStatus);

// @route   POST /api/seo/bulk-create
// @desc    Bulk create default SEO configurations
// @access  Private (Admin)
router.post('/bulk-create', verifyFirebaseToken, adminAuth, bulkCreateDefaultSEO);

// @route   POST /api/seo/debug
// @desc    Debug SEO creation data (TEMPORARY)
// @access  Private (Admin)
router.post('/debug', verifyFirebaseToken, adminAuth, (req, res) => {
  console.log('=== SEO DEBUG ===');
  console.log('Request body:', JSON.stringify(req.body, null, 2));
  console.log('User:', req.user);
  
  // Run validation manually
  const { validationResult } = require('express-validator');
  const errors = validationResult(req);
  
  if (!errors.isEmpty()) {
    console.log('Validation errors:', errors.array());
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array()
    });
  }
  
  res.json({
    success: true,
    message: 'Debug successful - no validation errors',
    data: req.body
  });
});

module.exports = router;
