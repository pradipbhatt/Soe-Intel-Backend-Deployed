const express = require('express');
const router = express.Router();
const verifyToken = require('../middleware/verifyToken');
const { apiLimiter } = require('../middleware/rateLimiter');
const {
  listReviews,
  getReviewById,
  createReview,
  updateReview,
  deleteReview,
  voteReview,
  addReply,
  deleteReply
} = require('../controllers/reviewsController');

// Public: list reviews
router.get('/', listReviews);

// Public: get single review
router.get('/:id', getReviewById);

// Authenticated: create review (rate limited)
router.post('/', apiLimiter, verifyToken, createReview);

// Authenticated: update own review (admin can update any, rate limited)
router.put('/:id', apiLimiter, verifyToken, updateReview);

// Authenticated: delete own review (admin can delete any, rate limited)
router.delete('/:id', apiLimiter, verifyToken, deleteReview);

// Authenticated: upvote/downvote (value=1 or -1), toggle/switch supported, rate limited
router.post('/:id/vote', apiLimiter, verifyToken, voteReview);

// Authenticated: add reply to a review (rate limited)
router.post('/:id/replies', apiLimiter, verifyToken, addReply);

// Authenticated: delete a reply (owner or admin, rate limited)
router.delete('/:id/replies/:replyId', apiLimiter, verifyToken, deleteReply);

module.exports = router;
