const express = require('express');
const router = express.Router();
const {
  createTestimonial,
  getApprovedTestimonials,
  getAllTestimonials,
  getUserTestimonials,
  updateTestimonialStatus,
  updateTestimonial,
  deleteTestimonial
} = require('../controllers/testimonialController');
const { verifyFirebaseToken, isAdmin } = require('../middleware/auth');

// Public routes
router.get('/approved', getApprovedTestimonials);

// Protected routes (authenticated users)
router.post('/', verifyFirebaseToken, createTestimonial);
router.get('/my-testimonials', verifyFirebaseToken, getUserTestimonials);
router.put('/:id', verifyFirebaseToken, updateTestimonial);

// Admin only routes
router.get('/all', verifyFirebaseToken, isAdmin, getAllTestimonials);
router.patch('/:id/status', verifyFirebaseToken, isAdmin, updateTestimonialStatus);
router.delete('/:id', verifyFirebaseToken, isAdmin, deleteTestimonial);

module.exports = router;
