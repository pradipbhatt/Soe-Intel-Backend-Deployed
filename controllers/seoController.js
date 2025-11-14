const SEO = require('../models/SEO');
const { validationResult } = require('express-validator');

// @desc    Get all SEO configurations
// @route   GET /api/seo
// @access  Public (for frontend to fetch SEO data)
const getAllSEO = async (req, res) => {
  try {
    const { page, active } = req.query;
    
    let query = {};
    if (page) query.page = page.toLowerCase();
    if (active !== undefined) query.isActive = active === 'true';
    
    const seoConfigs = await SEO.find(query)
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email')
      .sort({ priority: -1, createdAt: -1 });
    
    res.json({
      success: true,
      count: seoConfigs.length,
      data: seoConfigs
    });
  } catch (error) {
    console.error('Error fetching SEO configurations:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching SEO configurations'
    });
  }
};

// @desc    Get SEO configuration for a specific page
// @route   GET /api/seo/:page
// @access  Public
const getSEOByPage = async (req, res) => {
  try {
    const { page } = req.params;
    
    const seoData = await SEO.getPageSEO(page);
    
    if (!seoData) {
      return res.status(404).json({
        success: false,
        message: 'SEO configuration not found for this page'
      });
    }
    
    res.json({
      success: true,
      data: seoData
    });
  } catch (error) {
    console.error('Error fetching page SEO:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching page SEO'
    });
  }
};

// @desc    Create new SEO configuration
// @route   POST /api/seo
// @access  Private (Admin only)
const createSEO = async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      console.error('SEO Validation Errors:', JSON.stringify(errors.array(), null, 2));
      console.error('Request Body:', JSON.stringify(req.body, null, 2));
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }
    
    const {
      page,
      title,
      description,
      keywords,
      ogTitle,
      ogDescription,
      ogImage,
      ogUrl,
      twitterTitle,
      twitterDescription,
      twitterImage,
      canonicalUrl,
      robots,
      structuredData,
      priority,
      changeFrequency
    } = req.body;
    
    // Check if SEO config for this page already exists
    const existingSEO = await SEO.findOne({ page: page.toLowerCase() });
    if (existingSEO) {
      return res.status(400).json({
        success: false,
        message: 'SEO configuration for this page already exists'
      });
    }
    
    const seoConfig = new SEO({
      page: page.toLowerCase(),
      title,
      description,
      keywords: Array.isArray(keywords) ? keywords : [],
      ogTitle: ogTitle || title,
      ogDescription: ogDescription || description,
      ogImage,
      ogUrl,
      twitterTitle: twitterTitle || title,
      twitterDescription: twitterDescription || description,
      twitterImage,
      canonicalUrl,
      robots: robots || 'index,follow',
      structuredData,
      priority: priority || 0.5,
      changeFrequency: changeFrequency || 'weekly',
      createdBy: req.user.id
    });
    
    await seoConfig.save();
    
    await seoConfig.populate('createdBy', 'name email');
    
    res.status(201).json({
      success: true,
      message: 'SEO configuration created successfully',
      data: seoConfig
    });
  } catch (error) {
    console.error('Error creating SEO configuration:', error);
    
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'SEO configuration for this page already exists'
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Server error while creating SEO configuration'
    });
  }
};

// @desc    Update SEO configuration
// @route   PUT /api/seo/:id
// @access  Private (Admin only)
const updateSEO = async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }
    
    const { id } = req.params;
    const updateData = { ...req.body };
    
    // Add updatedBy field
    updateData.updatedBy = req.user.id;
    updateData.lastModified = new Date();
    
    // If page is being updated, convert to lowercase
    if (updateData.page) {
      updateData.page = updateData.page.toLowerCase();
    }
    
    const seoConfig = await SEO.findByIdAndUpdate(
      id,
      updateData,
      { new: true, runValidators: true }
    ).populate('createdBy updatedBy', 'name email');
    
    if (!seoConfig) {
      return res.status(404).json({
        success: false,
        message: 'SEO configuration not found'
      });
    }
    
    res.json({
      success: true,
      message: 'SEO configuration updated successfully',
      data: seoConfig
    });
  } catch (error) {
    console.error('Error updating SEO configuration:', error);
    
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'SEO configuration for this page already exists'
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Server error while updating SEO configuration'
    });
  }
};

// @desc    Delete SEO configuration
// @route   DELETE /api/seo/:id
// @access  Private (Admin only)
const deleteSEO = async (req, res) => {
  try {
    const { id } = req.params;
    
    const seoConfig = await SEO.findByIdAndDelete(id);
    
    if (!seoConfig) {
      return res.status(404).json({
        success: false,
        message: 'SEO configuration not found'
      });
    }
    
    res.json({
      success: true,
      message: 'SEO configuration deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting SEO configuration:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while deleting SEO configuration'
    });
  }
};

// @desc    Toggle SEO configuration active status
// @route   PATCH /api/seo/:id/toggle
// @access  Private (Admin only)
const toggleSEOStatus = async (req, res) => {
  try {
    const { id } = req.params;
    
    const seoConfig = await SEO.findById(id);
    
    if (!seoConfig) {
      return res.status(404).json({
        success: false,
        message: 'SEO configuration not found'
      });
    }
    
    seoConfig.isActive = !seoConfig.isActive;
    seoConfig.updatedBy = req.user.id;
    await seoConfig.save();
    
    await seoConfig.populate('createdBy updatedBy', 'name email');
    
    res.json({
      success: true,
      message: `SEO configuration ${seoConfig.isActive ? 'activated' : 'deactivated'} successfully`,
      data: seoConfig
    });
  } catch (error) {
    console.error('Error toggling SEO status:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while toggling SEO status'
    });
  }
};

// @desc    Generate sitemap XML
// @route   GET /api/seo/sitemap.xml
// @access  Public
const generateSitemap = async (req, res) => {
  try {
    const sitemapData = await SEO.getSitemapData();
    
    let sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n';
    sitemap += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
    
    for (const page of sitemapData) {
      const url = page.canonicalUrl || `https://sikaiverse.vercel.app/${page.page === 'home' ? '' : page.page}`;
      const lastmod = page.lastModified ? page.lastModified.toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
      
      sitemap += '  <url>\n';
      sitemap += `    <loc>${url}</loc>\n`;
      sitemap += `    <lastmod>${lastmod}</lastmod>\n`;
      sitemap += `    <changefreq>${page.changeFrequency}</changefreq>\n`;
      sitemap += `    <priority>${page.priority}</priority>\n`;
      sitemap += '  </url>\n';
    }
    
    sitemap += '</urlset>';
    
    res.set('Content-Type', 'application/xml');
    res.send(sitemap);
  } catch (error) {
    console.error('Error generating sitemap:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while generating sitemap'
    });
  }
};

// @desc    Bulk create default SEO configurations
// @route   POST /api/seo/bulk-create
// @access  Private (Admin only)
const bulkCreateDefaultSEO = async (req, res) => {
  try {
    const defaultPages = [
      {
        page: 'home',
        title: 'Sikaiverse - AI-Powered Learning Platform',
        description: 'Transform your learning experience with Sikaiverse\'s AI-powered educational platform. Interactive lessons, personalized content, and advanced analytics.',
        keywords: ['AI learning', 'education', 'online courses', 'sikaiverse', 'artificial intelligence'],
        priority: 1.0,
        changeFrequency: 'daily'
      },
      {
        page: 'about',
        title: 'About Sikaiverse - Revolutionary AI Education',
        description: 'Learn about Sikaiverse\'s mission to revolutionize education through AI. Discover our innovative approach to personalized learning.',
        keywords: ['about sikaiverse', 'AI education', 'learning platform', 'educational technology'],
        priority: 0.8,
        changeFrequency: 'monthly'
      },
      {
        page: 'reviews',
        title: 'Student Reviews - Sikaiverse Success Stories',
        description: 'Read authentic reviews from Sikaiverse students. Discover how our AI-powered platform has transformed their learning journey.',
        keywords: ['sikaiverse reviews', 'student testimonials', 'learning success stories', 'AI education reviews'],
        priority: 0.7,
        changeFrequency: 'weekly'
      },
      {
        page: 'contact',
        title: 'Contact Sikaiverse - Get in Touch',
        description: 'Contact Sikaiverse for support, partnerships, or inquiries. We\'re here to help you on your AI-powered learning journey.',
        keywords: ['contact sikaiverse', 'support', 'help', 'customer service'],
        priority: 0.6,
        changeFrequency: 'monthly'
      }
    ];
    
    const createdConfigs = [];
    const skippedConfigs = [];
    
    for (const pageData of defaultPages) {
      const existingSEO = await SEO.findOne({ page: pageData.page });
      
      if (existingSEO) {
        skippedConfigs.push(pageData.page);
        continue;
      }
      
      const seoConfig = new SEO({
        ...pageData,
        createdBy: req.user.id
      });
      
      await seoConfig.save();
      createdConfigs.push(seoConfig);
    }
    
    res.json({
      success: true,
      message: 'Bulk SEO creation completed',
      data: {
        created: createdConfigs.length,
        skipped: skippedConfigs.length,
        createdPages: createdConfigs.map(config => config.page),
        skippedPages: skippedConfigs
      }
    });
  } catch (error) {
    console.error('Error in bulk SEO creation:', error);
    res.status(500).json({
      success: false,
      message: 'Server error during bulk SEO creation'
    });
  }
};

module.exports = {
  getAllSEO,
  getSEOByPage,
  createSEO,
  updateSEO,
  deleteSEO,
  toggleSEOStatus,
  generateSitemap,
  bulkCreateDefaultSEO
};
