const express = require('express');
const router = express.Router();
const { multerUpload } = require('../config/cloudinary');
const verifyToken = require('../middleware/verifyToken');
const { verifyFirebaseToken, isAdmin } = require('../middleware/auth');
const { uploadLimiter, apiLimiter, downloadLimiter } = require('../middleware/rateLimiter');
const { verifyRecaptcha } = require('../middleware/recaptcha');

const {
  uploadPdf,
  uploadPdfFromUrl,
  getAllPdfs,
  getFilterMetadata,
  getPdfById,
  getPdfsBySemester,
  downloadPdf,
  deletePdf,
  updatePdf,
  getUserPdfs
} = require('../controllers/pdfController');

// Logging middleware for all PDF routes
router.use((req, res, next) => {
  console.log(`📄 [PDF Route] ${req.method} ${req.path}`);
  next();
});

// Custom upload handler to catch Multer errors gracefully
const handleUpload = (req, res, next) => {
  multerUpload.single('pdf')(req, res, (err) => {
    if (err) {
      console.error('Multer upload error:', err);
      return res.status(400).json({
        success: false,
        message: err.message || 'File upload failed',
        error: err.message
      });
    }
    next();
  });
};

// Routes

// Download a PDF (rate limited + human verification, proxied through the API)
router.get(
  '/:id/download',
  downloadLimiter,
  verifyRecaptcha('download_pdf'),
  downloadPdf
);

// Upload new PDF file (admin only, with rate limiting and auth)
router.post('/upload', uploadLimiter, verifyFirebaseToken, isAdmin, handleUpload, uploadPdf);

// Upload PDF from Google Drive URL (admin only, with rate limiting and auth)
router.post('/upload-url', uploadLimiter, verifyFirebaseToken, isAdmin, uploadPdfFromUrl);

// Get user's own PDFs (protected)
router.post('/user/pdfs', getUserPdfs);

// Get filter metadata (available filter options)
router.get('/metadata/filters', apiLimiter, getFilterMetadata);

// Get all PDFs with filters and pagination
router.get('/', apiLimiter, getAllPdfs);

// Get PDFs by semester
router.get('/semester/:semester', apiLimiter, getPdfsBySemester);

// Get PDF by ID
router.get('/:id', apiLimiter, getPdfById);

// Update existing PDF (admin only, with rate limiting)
router.put('/:id', uploadLimiter, verifyFirebaseToken, isAdmin, handleUpload, updatePdf);

// Delete a PDF (admin only)
router.delete('/:id', verifyFirebaseToken, isAdmin, deletePdf);

module.exports = router;
