const express = require('express');
const router = express.Router();
const mcqController = require('../controllers/mcqController');
const { verifyFirebaseToken: authenticateToken, isAdmin, optionalAuth } = require('../middleware/auth');

// Public routes (no authentication required)
router.get('/categories', mcqController.getCategories);
router.get('/categories/:category/subcategories', mcqController.getSubcategories);
router.get('/stats', mcqController.getMCQStats); // Alias for stats/overview
router.get('/stats/overview', mcqController.getMCQStats);
router.get('/all', mcqController.getAllMCQs); // PUBLIC - Returns only count, not actual data

// Secure quiz routes (fetch questions one at a time) - PUBLIC for maximum security
// Questions are fetched ONE BY ONE, answers encrypted until submission
router.post('/quiz/session/create', mcqController.createSecureQuizSession);
router.get('/quiz/session/:sessionId/question/:questionIndex', mcqController.getSecureQuestion);
router.post('/quiz/session/:sessionId/submit', mcqController.submitSecureQuiz);

// Alternative quiz routes (fetch all questions at once) - For authenticated users only
router.get('/quiz', authenticateToken, mcqController.getQuizMCQs);
router.post('/submit', authenticateToken, mcqController.submitQuiz);

// Offline download route - Includes all data (answers + explanations) for offline use
router.get('/quiz/offline-download', authenticateToken, mcqController.getOfflineQuizMCQs);

// Question Reviews & Issue Reporting (Public) - MUST BE BEFORE /:id routes
router.get('/questions/:questionId/reviews', mcqController.getQuestionReviews);
router.post('/questions/:questionId/reviews', mcqController.createQuestionReview);
router.post('/questions/:questionId/reviews/:reviewId/like', mcqController.likeReview);
router.delete('/questions/:questionId/reviews/:reviewId', mcqController.deleteReview);
router.post('/questions/:questionId/ai-assist', mcqController.getAIAssistance);
router.get('/admin/reviews', authenticateToken, isAdmin, mcqController.getAllReviews); // Admin view
router.put('/admin/reviews/:reviewId/respond', authenticateToken, isAdmin, mcqController.respondToReview); // Admin response

// Category management routes (Admin only)
router.post('/categories/create', authenticateToken, isAdmin, mcqController.createCategory);
router.get('/categories/metadata', authenticateToken, isAdmin, mcqController.getAllCategoryMetadata);
router.put('/categories/:id', authenticateToken, isAdmin, mcqController.updateCategory);
router.delete('/categories/:id', authenticateToken, isAdmin, mcqController.deleteCategory);

// Admin routes (protected) - Require authentication and admin role for management
router.get('/admin/all', authenticateToken, isAdmin, mcqController.getAdminMCQs); // ADMIN - Returns full MCQ data with pagination
router.post('/create', authenticateToken, isAdmin, mcqController.createMCQ);
router.post('/bulk-import', authenticateToken, isAdmin, mcqController.bulkImportMCQs);
// IMPORTANT: These generic /:id routes MUST be last to avoid conflicts
router.put('/:id', authenticateToken, isAdmin, mcqController.updateMCQ);
router.delete('/:id', authenticateToken, isAdmin, mcqController.deleteMCQ);

module.exports = router;
