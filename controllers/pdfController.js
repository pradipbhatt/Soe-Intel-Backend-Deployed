const Pdf = require('../models/Pdf');
const User = require('../models/User');
const admin = require('firebase-admin');
const axios = require('axios');

// Hosts we are willing to proxy files from (prevents SSRF through fileUrl).
const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'res.cloudinary.com',
  'drive.google.com',
  'docs.google.com',
  'lh3.googleusercontent.com'
]);

// Helper function to validate Google Drive URL
const validateGoogleDriveUrl = (url) => {
  const googleDrivePatterns = [
    /^https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)\/view/,
    /^https:\/\/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/,
    /^https:\/\/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/
  ];
  
  for (const pattern of googleDrivePatterns) {
    const match = url.match(pattern);
    if (match) {
      return {
        isValid: true,
        fileId: match[1]
      };
    }
  }
  
  return {
    isValid: false,
    fileId: null
  };
};

// Helper function to generate Google Drive preview URL
const generateGoogleDrivePreviewUrl = (fileId) => {
  return `https://drive.google.com/thumbnail?id=${fileId}&sz=w500-h700`;
};

// Helper function to generate Google Drive direct download URL
const generateGoogleDriveDownloadUrl = (fileId) => {
  return `https://drive.google.com/uc?export=download&id=${fileId}`;
};

// Upload PDF file
const uploadPdf = async (req, res) => {
  try {
    if (!req.file || !req.file.path) {
      console.error('No file or file path missing');
      return res.status(400).json({ 
        success: false,
        message: 'No PDF file uploaded or missing file path.' 
      });
    }

    const { title, semester, batch, label, type, category, subject, description, faculty } = req.body;
    
    // Get user from verifyToken middleware
    if (!req.user || !req.user._id) {
      console.error('User not authenticated');
      return res.status(401).json({ 
        success: false,
        message: 'Authentication required.' 
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      console.error('User not found');
      return res.status(404).json({ 
        success: false,
        message: 'User not found.' 
      });
    }

    const fileUrl = req.file.path;
    
    // Generate preview URL for Cloudinary
    let previewImageUrl;
    try {
      const urlParts = fileUrl.split('/');
      const publicId = urlParts.slice(urlParts.indexOf('upload') + 1).join('/').replace(/\..+$/, '');
      previewImageUrl = fileUrl.replace(/\.pdf$/, '.jpg').replace('/upload/', '/upload/w_500,h_700,c_fill,pg_1/');
    } catch (err) {
      console.error('Error generating preview URL:', err);
      previewImageUrl = fileUrl;
    }

    const newPdf = new Pdf({
      fileUrl,
      previewImage: previewImageUrl,
      title: title?.trim() || 'Untitled PDF',
      user: user._id,
      semester: semester?.trim() || '',
      batch: batch?.trim() || '',
      label: label?.trim() || 'Theory',
      type: type?.trim() || 'Notes',
      category: category?.trim() || '',
      faculty: faculty?.trim() || '',
      subject: subject?.trim() || '',
      description: description?.trim() || '',
      uploadType: 'file',
      isGoogleDrive: false
    });

    const savedPdf = await newPdf.save();
    await savedPdf.populate({
      path: 'user',
      select: 'displayName email photoURL _id uid'
    });

    console.log('✅ PDF uploaded successfully:', savedPdf._id);

    return res.status(201).json({
      success: true,
      message: 'PDF uploaded and saved successfully.',
      pdf: {
        ...savedPdf.toObject(),
        previewImage: previewImageUrl
      }
    });

  } catch (error) {
    console.error('Error in uploadPdf:', error);
    return res.status(500).json({ 
      success: false,
      message: 'Internal server error.',
      error: error.message 
    });
  }
};

// Upload PDF from Google Drive URL
const uploadPdfFromUrl = async (req, res) => {
  try {
    const { title, semester, batch, label, type, category, subject, description, googleDriveUrl, googleDriveId, faculty } = req.body;
    
    // Get user from verifyToken middleware
    if (!req.user || !req.user._id) {
      console.error('User not authenticated');
      return res.status(401).json({ 
        success: false,
        message: 'Authentication required.' 
      });
    }

    if (!googleDriveUrl) {
      console.error('Google Drive URL missing');
      return res.status(400).json({ 
        success: false,
        message: 'Google Drive URL is required.' 
      });
    }

    // Validate Google Drive URL
    const validation = validateGoogleDriveUrl(googleDriveUrl);
    if (!validation.isValid) {
      console.error('Invalid Google Drive URL');
      return res.status(400).json({ 
        success: false,
        message: 'Invalid Google Drive URL format.' 
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      console.error('User not found');
      return res.status(404).json({ 
        success: false,
        message: 'User not found.' 
      });
    }

    const fileId = googleDriveId || validation.fileId;
    const directDownloadUrl = generateGoogleDriveDownloadUrl(fileId);
    const previewImageUrl = generateGoogleDrivePreviewUrl(fileId);

    const newPdf = new Pdf({
      fileUrl: directDownloadUrl,
      previewImage: previewImageUrl,
      title: title?.trim() || 'Untitled PDF',
      user: user._id,
      semester: semester?.trim() || '',
      batch: batch?.trim() || '',
      label: label?.trim() || 'Theory',
      type: type?.trim() || 'Notes',
      category: category?.trim() || '',
      faculty: faculty?.trim() || '',
      subject: subject?.trim() || '',
      description: description?.trim() || '',
      uploadType: 'url',
      isGoogleDrive: true,
      googleDriveId: fileId,
      googleDriveUrl: googleDriveUrl
    });

    const savedPdf = await newPdf.save();
    await savedPdf.populate({
      path: 'user',
      select: 'displayName email photoURL _id uid'
    });

    console.log('✅ PDF from Google Drive saved successfully:', savedPdf._id);

    return res.status(201).json({
      success: true,
      message: 'PDF from Google Drive URL saved successfully.',
      pdf: {
        ...savedPdf.toObject(),
        previewImage: previewImageUrl
      }
    });

  } catch (error) {
    console.error('Error in uploadPdfFromUrl:', error);
    return res.status(500).json({ 
      success: false,
      message: 'Internal server error.',
      error: error.message 
    });
  }
};

// Get all PDFs with filters and pagination
const getAllPdfs = async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  const {
    search = '',
    semester = '',
    batch = '',
    label = '',
    type = '',
    category = '',
    faculty = '',
    subject = '',
    sortBy = 'uploadedAt',
    sortOrder = 'desc',
    minRating = 0
  } = req.query;

  try {
    const query = {};

    // Enhanced multi-field search
    if (search && search.trim()) {
      const searchRegex = { $regex: search.trim(), $options: 'i' };
      query.$or = [
        { title: searchRegex },
        { description: searchRegex },
        { subject: searchRegex },
        { label: searchRegex },
        { type: searchRegex },
        { batch: searchRegex },
        { category: searchRegex },
        { faculty: searchRegex }
      ];
    }

    // Specific filters
    if (semester) query.semester = semester;
    if (batch) query.batch = batch;
    if (label) query.label = label;
    if (type) query.type = type;
    if (category) query.category = category;
    if (faculty) query.faculty = faculty;
    if (subject) query.subject = { $regex: subject, $options: 'i' };
    if (minRating > 0) query.ratingAverage = { $gte: parseFloat(minRating) };

    // Sorting logic
    const sortOptions = {};
    const validSortFields = ['uploadedAt', 'title', 'ratingAverage', 'viewCount', 'popularityScore'];
    const sortField = validSortFields.includes(sortBy) ? sortBy : 'uploadedAt';
    sortOptions[sortField] = sortOrder === 'asc' ? 1 : -1;

    const total = await Pdf.countDocuments(query);

    const pdfs = await Pdf.find(query)
      .populate('user', 'displayName email photoURL _id uid')
      .sort(sortOptions)
      .skip(skip)
      .limit(limit)
      .lean();

    const totalPages = Math.ceil(total / limit);

    return res.status(200).json({
      success: true,
      pdfs,
      pagination: {
        totalPages,
        currentPage: page,
        total,
        hasNext: page < totalPages,
        hasPrev: page > 1
      },
      filters: {
        search,
        semester,
        batch,
        label,
        type,
        category,
        faculty,
        subject,
        sortBy,
        sortOrder
      }
    });
  } catch (error) {
    console.error("Error fetching filtered PDFs:", error.message);
    return res.status(500).json({ 
      success: false,
      message: "Internal server error." 
    });
  }
};

// Get filter metadata (available options)
const getFilterMetadata = async (req, res) => {
  try {
    const [semesters, batches, labels, types, categories, faculties, subjects] = await Promise.all([
      Pdf.distinct('semester'),
      Pdf.distinct('batch'),
      Pdf.distinct('label'),
      Pdf.distinct('type'),
      Pdf.distinct('category'),
      Pdf.distinct('faculty'),
      Pdf.distinct('subject')
    ]);

    const counts = {
      totalPdfs: await Pdf.countDocuments(),
      bySemester: await Pdf.aggregate([
        { $group: { _id: '$semester', count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]),
      byType: await Pdf.aggregate([
        { $group: { _id: '$type', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]),
      byCategory: await Pdf.aggregate([
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ])
    };

    res.status(200).json({
      success: true,
      filters: {
        semesters: semesters.filter(Boolean).sort(),
        batches: batches.filter(Boolean).sort((a, b) => b - a),
        labels: labels.filter(Boolean),
        types: types.filter(Boolean),
        categories: categories.filter(Boolean).filter(c => c !== ''),
        subjects: subjects.filter(Boolean).slice(0, 20)
      },
      counts
    });
  } catch (error) {
    console.error("Error fetching filter metadata:", error);
    res.status(500).json({ 
      success: false,
      message: "Failed to fetch filter options" 
    });
  }
};

// Get PDFs by semester
const getPdfsBySemester = async (req, res) => {
  const { semester } = req.params;
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  try {
    const total = await Pdf.countDocuments({ semester });

    const pdfs = await Pdf.find({ semester })
      .populate('user', 'displayName email photoURL _id uid')
      .select('title semester batch uploadedAt label type description fileUrl ratingAverage ratingCount previewImage')
      .sort({ uploadedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const totalPages = Math.ceil(total / limit);

    return res.status(200).json({
      success: true,
      pdfs,
      pagination: {
        totalPages,
        currentPage: page,
        total
      }
    });
  } catch (error) {
    console.error('Error fetching PDFs by semester:', error);
    return res.status(500).json({ 
      success: false,
      message: 'Server Error' 
    });
  }
};

// Get PDF by ID
const getPdfById = async (req, res) => {
  try {
    const { id } = req.params;
    const pdf = await Pdf.findById(id).populate({
      path: 'user',
      select: 'displayName email photoURL _id uid'
    });

    if (!pdf) {
      return res.status(404).json({ 
        success: false,
        message: 'PDF not found.' 
      });
    }

    // Increment view count
    pdf.viewCount = (pdf.viewCount || 0) + 1;
    pdf.lastViewed = new Date();
    await pdf.save();

    return res.status(200).json({
      success: true,
      pdf
    });
  } catch (error) {
    console.error('Error fetching PDF by ID:', error.message);
    return res.status(500).json({ 
      success: false,
      message: 'Internal server error.' 
    });
  }
};

// Proxy a PDF download through the API so it can be rate limited,
// CAPTCHA protected and counted. The raw file URL is never sent to the client.
const downloadPdf = async (req, res) => {
  let sourceUrl;
  try {
    const pdf = await Pdf.findById(req.params.id);
    if (!pdf) {
      return res.status(404).json({
        success: false,
        message: 'PDF not found.'
      });
    }

    sourceUrl =
      pdf.isGoogleDrive && pdf.googleDriveId
        ? generateGoogleDriveDownloadUrl(pdf.googleDriveId)
        : pdf.fileUrl;

    let parsedUrl;
    try {
      parsedUrl = new URL(sourceUrl);
    } catch {
      return res.status(400).json({
        success: false,
        message: 'This PDF has no downloadable file.'
      });
    }
    if (!ALLOWED_DOWNLOAD_HOSTS.has(parsedUrl.hostname)) {
      console.error('Blocked download from disallowed host:', parsedUrl.hostname);
      return res.status(400).json({
        success: false,
        message: 'This PDF file source is not supported.'
      });
    }

    const upstream = await axios.get(sourceUrl, {
      responseType: 'stream',
      maxRedirects: 5,
      timeout: 30000,
      headers: { 'User-Agent': 'SOE-Intel/1.0' },
      validateStatus: (status) => status >= 200 && status < 400
    });

    pdf.downloadCount = (pdf.downloadCount || 0) + 1;
    await pdf.save();

    const safeTitle =
      (pdf.title || 'document')
        .replace(/[^\w\s.-]/g, '')
        .trim()
        .slice(0, 100) || 'document';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}.pdf"`);
    res.setHeader('Cache-Control', 'private, no-store');

    upstream.data.on('error', (error) => {
      console.error('PDF stream error:', error.message);
      res.destroy(error);
    });
    upstream.data.pipe(res);
  } catch (error) {
    console.error('Error downloading PDF:', error.message);
    if (!res.headersSent) {
      return res.status(502).json({
        success: false,
        message: 'Could not fetch the PDF file. Please try again later.'
      });
    }
    res.destroy();
  }
};

// Delete PDF
const deletePdf = async (req, res) => {
  try {
    const pdfId = req.params.id;
    
    if (!pdfId) {
      return res.status(400).json({ 
        success: false,
        message: 'PDF ID is required.' 
      });
    }

    const pdf = await Pdf.findById(pdfId);
    if (!pdf) {
      return res.status(404).json({ 
        success: false,
        message: 'PDF not found.' 
      });
    }

    // Check authorization
    const uid = req.user?.uid;
    if (!uid) {
      return res.status(401).json({ 
        success: false,
        message: 'Unauthorized' 
      });
    }

    const user = await User.findOne({ uid });
    if (!user) {
      return res.status(404).json({ 
        success: false,
        message: 'User not found.' 
      });
    }

    // Only admin or the owner can delete
    if (user.role !== 'admin' && !pdf.user.equals(user._id)) {
      return res.status(403).json({ 
        success: false,
        message: 'Not authorized to delete this PDF.' 
      });
    }

    await pdf.deleteOne();

    console.log('🗑️ PDF deleted successfully:', pdfId);

    return res.status(200).json({ 
      success: true,
      message: 'PDF deleted successfully.' 
    });
  } catch (error) {
    console.error('Error deleting PDF:', error.message);
    return res.status(500).json({ 
      success: false,
      message: 'Internal server error.' 
    });
  }
};

// Update PDF
const updatePdf = async (req, res) => {
  try {
    const { title, semester, batch, label, type, category, subject, description, faculty } = req.body;
    const pdfId = req.params.id || req.body.pdfId;

    if (!pdfId) {
      return res.status(400).json({ 
        success: false,
        message: 'PDF ID is required.' 
      });
    }

    const uid = req.user?.uid;
    if (!uid) {
      return res.status(401).json({ 
        success: false,
        message: 'Unauthorized' 
      });
    }

    const user = await User.findOne({ uid });
    if (!user) {
      return res.status(404).json({ 
        success: false,
        message: 'User not found.' 
      });
    }

    const pdf = await Pdf.findById(pdfId);
    if (!pdf) {
      return res.status(404).json({ 
        success: false,
        message: 'PDF not found.' 
      });
    }

    // Only admin or the owner can update
    if (user.role !== 'admin' && !pdf.user.equals(user._id)) {
      return res.status(403).json({ 
        success: false,
        message: 'Not authorized to update this PDF.' 
      });
    }

    // If a new file is uploaded, replace fileUrl and regenerate preview
    if (req.file && req.file.path) {
      const newFileUrl = req.file.path;
      pdf.fileUrl = newFileUrl;
      try {
        pdf.previewImage = newFileUrl.replace(/\.pdf$/, '.jpg').replace('/upload/', '/upload/w_500,h_700,c_fill,pg_1/');
      } catch (_) {
        pdf.previewImage = newFileUrl;
      }
      pdf.isGoogleDrive = false;
      pdf.uploadType = 'file';
      pdf.googleDriveId = null;
      pdf.googleDriveUrl = null;
    }

    // Update fields if provided
    if (title) pdf.title = title.trim();
    if (semester) pdf.semester = semester.trim();
    if (batch) pdf.batch = batch.trim();
    if (label) pdf.label = label.trim();
    if (type) pdf.type = type.trim();
    if (category) pdf.category = category.trim();
    if (subject) pdf.subject = subject.trim();
    if (description) pdf.description = description.trim();

    const updatedPdf = await pdf.save();
    await updatedPdf.populate('user', 'displayName email photoURL _id uid');

    console.log('✏️ PDF updated successfully:', pdfId);

    return res.status(200).json({
      success: true,
      message: 'PDF updated successfully.',
      pdf: updatedPdf
    });
  } catch (error) {
    console.error('Error updating PDF:', error.message);
    return res.status(500).json({ 
      success: false,
      message: 'Internal server error.' 
    });
  }
};

// Get user's PDFs
const getUserPdfs = async (req, res) => {
  try {
    const { idToken } = req.body;

    if (!idToken) {
      return res.status(401).json({ 
        success: false,
        message: 'Authentication required' 
      });
    }

    // Verify Firebase token
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    const uid = decodedToken.uid;

    const user = await User.findOne({ uid });
    if (!user) {
      return res.status(404).json({ 
        success: false,
        message: 'User not found' 
      });
    }

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const total = await Pdf.countDocuments({ user: user._id });
    const pdfs = await Pdf.find({ user: user._id })
      .populate('user', 'displayName email photoURL _id uid')
      .sort({ uploadedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const totalPages = Math.ceil(total / limit);

    return res.status(200).json({
      success: true,
      pdfs,
      pagination: {
        totalPages,
        currentPage: page,
        total
      }
    });
  } catch (error) {
    console.error('Error fetching user PDFs:', error);
    return res.status(500).json({ 
      success: false,
      message: 'Internal server error' 
    });
  }
};

module.exports = {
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
};
