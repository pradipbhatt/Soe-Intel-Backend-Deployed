const mongoose = require('mongoose');

const seoSchema = new mongoose.Schema({
  page: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    index: true,
    description: 'Page identifier (e.g., home, about, contact, reviews, etc.)'
  },
  title: {
    type: String,
    required: true,
    maxlength: 60,
    description: 'SEO title tag (recommended: 50-60 characters)'
  },
  description: {
    type: String,
    required: true,
    maxlength: 160,
    description: 'Meta description (recommended: 150-160 characters)'
  },
  keywords: {
    type: [String],
    default: [],
    description: 'SEO keywords array'
  },
  ogTitle: {
    type: String,
    maxlength: 60,
    description: 'Open Graph title for social media sharing'
  },
  ogDescription: {
    type: String,
    maxlength: 160,
    description: 'Open Graph description for social media sharing'
  },
  ogImage: {
    type: String,
    description: 'Open Graph image URL for social media sharing'
  },
  ogUrl: {
    type: String,
    description: 'Canonical URL for the page'
  },
  twitterTitle: {
    type: String,
    maxlength: 60,
    description: 'Twitter card title'
  },
  twitterDescription: {
    type: String,
    maxlength: 160,
    description: 'Twitter card description'
  },
  twitterImage: {
    type: String,
    description: 'Twitter card image URL'
  },
  canonicalUrl: {
    type: String,
    description: 'Canonical URL to prevent duplicate content issues'
  },
  robots: {
    type: String,
    default: 'index,follow',
    description: 'Robots meta tag directive'
  },
  structuredData: {
    type: mongoose.Schema.Types.Mixed,
    description: 'JSON-LD structured data for rich snippets'
  },
  isActive: {
    type: Boolean,
    default: true,
    description: 'Whether this SEO configuration is active'
  },
  priority: {
    type: Number,
    default: 0.5,
    min: 0,
    max: 1,
    description: 'Sitemap priority (0.0 to 1.0)'
  },
  changeFrequency: {
    type: String,
    enum: ['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never'],
    default: 'weekly',
    description: 'How frequently the page content changes'
  },
  lastModified: {
    type: Date,
    default: Date.now,
    description: 'Last modification date for sitemap'
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    description: 'Admin user who created this SEO configuration'
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    description: 'Admin user who last updated this SEO configuration'
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes for better query performance (page already has unique index)
seoSchema.index({ isActive: 1 });
seoSchema.index({ priority: -1 });

// Virtual for full URL
seoSchema.virtual('fullUrl').get(function() {
  if (this.canonicalUrl) {
    return this.canonicalUrl;
  }
  return `https://sikaiverse.vercel.app/${this.page === 'home' ? '' : this.page}`;
});

// Pre-save middleware to update lastModified
seoSchema.pre('save', function(next) {
  if (this.isModified() && !this.isNew) {
    this.lastModified = new Date();
  }
  next();
});

// Static method to get SEO data for a specific page
seoSchema.statics.getPageSEO = async function(page) {
  try {
    const seoData = await this.findOne({ 
      page: page.toLowerCase(), 
      isActive: true 
    }).lean();
    
    if (!seoData) {
      // Return default SEO data if no specific configuration found
      return {
        title: 'Sikaiverse - AI-Powered Learning Platform',
        description: 'Transform your learning experience with Sikaiverse\'s AI-powered educational platform. Interactive lessons, personalized content, and advanced analytics.',
        keywords: ['AI learning', 'education', 'online courses', 'sikaiverse'],
        robots: 'index,follow'
      };
    }
    
    return seoData;
  } catch (error) {
    console.error('Error fetching SEO data:', error);
    return null;
  }
};

// Static method to generate sitemap data
seoSchema.statics.getSitemapData = async function() {
  try {
    return await this.find({ isActive: true })
      .select('page canonicalUrl priority changeFrequency lastModified')
      .sort({ priority: -1 })
      .lean();
  } catch (error) {
    console.error('Error generating sitemap data:', error);
    return [];
  }
};

module.exports = mongoose.model('SEO', seoSchema);
