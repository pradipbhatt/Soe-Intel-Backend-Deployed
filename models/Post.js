const mongoose = require('mongoose');

const postSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true, unique: true, index: true },
    excerpt: { type: String, default: '', maxlength: 600 },
    content: { type: String, default: '' },
    category: {
      type: String,
      enum: ['tech', 'ai', 'papers', 'nec', 'politics'],
      default: 'tech',
      index: true,
    },
    tags: { type: [String], default: [] },
    image: { type: String, default: '' },
    source: { type: String, default: 'SOE Intel' },
    sourceUrl: { type: String, default: '' },
    author: { type: String, default: 'SOE Intel Team' },
    collectionName: { type: String, default: '', index: true },
    status: {
      type: String,
      enum: ['published', 'draft'],
      default: 'published',
      index: true,
    },
    publishedAt: { type: Date, default: Date.now },
    summary: { type: String, default: '' },
    summaryProvider: { type: String, default: '' },
  },
  { timestamps: true }
);

// Feed queries: newest published posts per category.
postSchema.index({ status: 1, category: 1, publishedAt: -1, _id: -1 });
// Search across the readable fields.
postSchema.index({ title: 'text', excerpt: 'text', content: 'text' });
// Dedupe ingested items by their origin URL.
postSchema.index({ sourceUrl: 1 }, { sparse: true });

module.exports = mongoose.models.Post || mongoose.model('Post', postSchema);
