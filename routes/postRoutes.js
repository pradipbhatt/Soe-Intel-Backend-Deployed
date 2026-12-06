const express = require('express');
const Post = require('../models/Post');
const { verifyFirebaseToken, isAdmin } = require('../middleware/auth');

const router = express.Router();

const slugify = (value) =>
  String(value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 180) || `post-${Date.now()}`;

const parseCursor = (cursor) => {
  if (!cursor) return null;
  const [time, id] = String(cursor).split('_');
  const date = new Date(Number(time));
  if (Number.isNaN(date.getTime()) || !/^[a-f0-9]{24}$/i.test(id ?? '')) return null;
  return { date, id };
};

const encodeCursor = (post) => `${new Date(post.publishedAt).getTime()}_${post._id}`;

/**
 * GET /api/posts?limit=12&category=ai&q=search&before=<cursor>
 * Public, newest-first, cursor paginated.
 */
router.get('/', async (req, res) => {
  try {
    const limit = Math.min(24, Math.max(1, Number(req.query.limit) || 12));
    const filter = { status: 'published' };

    if (['tech', 'ai', 'papers', 'nec', 'politics'].includes(req.query.category)) {
      filter.category = req.query.category;
    }
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const rx = new RegExp(req.query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: rx }, { excerpt: rx }, { tags: rx }];
    }

    const cursor = parseCursor(req.query.before);
    if (cursor) {
      filter.$and = [
        {
          $or: [
            { publishedAt: { $lt: cursor.date } },
            { publishedAt: cursor.date, _id: { $lt: cursor.id } },
          ],
        },
      ];
    }

    const rows = await Post.find(filter)
      .sort({ publishedAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);

    res.json({
      items: page,
      hasMore,
      nextCursor: hasMore ? encodeCursor(page[page.length - 1]) : null,
    });
  } catch (error) {
    console.error('post list failed:', error.message);
    res.status(500).json({ message: 'Could not load posts' });
  }
});

// Public: grouped paper collections for the research section
router.get('/collections/papers', async (req, res) => {
  try {
    const groups = await Post.aggregate([
      { $match: { status: 'published', category: 'papers' } },
      { $sort: { publishedAt: -1 } },
      { $group: { _id: { $ifNull: ['$collectionName', ''] }, items: { $push: '$$ROOT' } } },
      {
        $project: {
          name: { $cond: [{ $eq: ['$_id', ''] }, 'More papers', '$_id'] },
          items: { $slice: ['$items', 8] },
        },
      },
      { $sort: { name: 1 } },
    ]);
    res.json(groups);
  } catch {
    res.status(500).json({ message: 'Could not load collections' });
  }
});

// Admin: every post, drafts included (must stay above /:slug)
router.get('/admin/all', verifyFirebaseToken, isAdmin, async (req, res) => {
  try {
    const posts = await Post.find().sort({ publishedAt: -1, _id: -1 }).limit(1000).lean();
    res.json(posts);
  } catch {
    res.status(500).json({ message: 'Could not load posts' });
  }
});

router.get('/:slug', async (req, res) => {
  try {
    const post = await Post.findOne({ slug: req.params.slug, status: 'published' }).lean();
    if (!post) return res.status(404).json({ message: 'Post not found' });
    res.json(post);
  } catch {
    res.status(500).json({ message: 'Could not load post' });
  }
});

// Public: on-demand AI summary for any post. Cached on the post.
function extractiveSummary(text, count = 3) {
  const clean = String(text || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return null;
  const sentences = clean.match(/[^.!?]+[.!?]+/g) || [clean];
  const stop = new Set(
    'the a an and or of to in on for with is are was were be been by at as from that this it its into has have had will would can could not'.split(' ')
  );
  const freq = new Map();
  for (const word of clean.toLowerCase().match(/[a-z']+/g) || []) {
    if (!stop.has(word)) freq.set(word, (freq.get(word) || 0) + 1);
  }
  const scored = sentences.map((sentence, index) => {
    const words = sentence.toLowerCase().match(/[a-z']+/g) || [];
    const score =
      words.reduce((sum, word) => sum + (freq.get(word) || 0), 0) / Math.max(8, words.length) +
      (index === 0 ? 2 : 0);
    return { sentence: sentence.trim(), score, index };
  });
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .sort((a, b) => a.index - b.index)
    .map((entry) => `- ${entry.sentence}`)
    .join('\n');
}

async function summarizeWithSubq(prompt) {
  const base = process.env.SUBQ_BASE_URL;
  const model = process.env.SUBQ_MODEL;
  if (!process.env.SUBQ_API_KEY || !base || !model) return null;
  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.SUBQ_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) {
      console.warn('SubQ summarize failed:', res.status);
      return null;
    }
    const json = await res.json();
    return json.choices?.[0]?.message?.content?.trim() || null;
  } catch (error) {
    console.warn('SubQ summarize error:', error.message);
    return null;
  }
}

async function summarizeWithGemini(prompt) {
  if (!process.env.GEMINI_API_KEY) return null;
  try {
    const { GoogleGenerativeAI } = require('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: process.env.GEMINI_MODEL || 'gemini-2.0-flash' });
    const result = await model.generateContent(prompt);
    return result.response.text().trim() || null;
  } catch (error) {
    console.warn('Gemini summarize failed:', String(error.message).slice(0, 90));
    return null;
  }
}

router.post('/:id/summarize', async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: 'Post not found' });
    if (post.summary) {
      return res.json({ summary: post.summary, provider: post.summaryProvider || 'ai', cached: true });
    }

    const prompt = [
      'Summarize this news article in 3 short bullet points.',
      'Keep names, numbers and dates. Return only the bullets.',
      '',
      `Title: ${post.title}`,
      '',
      (post.content || '').slice(0, 9000),
    ].join('\n');

    let summary = await summarizeWithSubq(prompt);
    let provider = 'subq';
    if (!summary) {
      summary = await summarizeWithGemini(prompt);
      provider = 'gemini';
    }
    if (!summary) {
      summary = extractiveSummary(post.content || post.excerpt || post.title);
      provider = 'local';
    }
    if (!summary) return res.status(502).json({ message: 'Could not generate a summary.' });

    // Cache only AI summaries; a local fallback retries the AI next time.
    if (provider !== 'local') {
      post.summary = summary;
      post.summaryProvider = provider;
      await post.save();
    }
    res.json({ summary, provider, cached: false });
  } catch (error) {
    console.error('summarize failed:', error.message);
    res.status(502).json({ message: 'Could not generate a summary right now.' });
  }
});

// Admin: create
router.post('/', verifyFirebaseToken, isAdmin, async (req, res) => {
  try {
    const { title, excerpt, content, category, tags, image, source, sourceUrl, status, publishedAt } = req.body;
    if (!title) return res.status(400).json({ message: 'Title is required' });
    const post = await Post.create({
      title,
      slug: slugify(req.body.slug || title),
      excerpt,
      content,
      category,
      tags,
      image,
      source,
      sourceUrl,
      status,
      publishedAt,
    });
    res.status(201).json(post);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// Admin: update
router.put('/:id', verifyFirebaseToken, isAdmin, async (req, res) => {
  try {
    const update = { ...req.body };
    if (update.title && !update.slug) update.slug = slugify(update.title);
    const post = await Post.findByIdAndUpdate(req.params.id, update, { new: true });
    if (!post) return res.status(404).json({ message: 'Post not found' });
    res.json(post);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// Admin: delete
router.delete('/:id', verifyFirebaseToken, isAdmin, async (req, res) => {
  const post = await Post.findByIdAndDelete(req.params.id);
  if (!post) return res.status(404).json({ message: 'Post not found' });
  res.json({ message: 'Deleted' });
});

/**
 * Admin: collect fresh posts from the public APIs and store them locally.
 * This is the "AI collector" step: it can run on a schedule or on demand.
 */
router.post('/ingest', verifyFirebaseToken, isAdmin, async (req, res) => {
  const collected = [];
  const errors = [];

  const upsert = async (post) => {
    if (!post.sourceUrl) return;
    const exists = await Post.findOne({ sourceUrl: post.sourceUrl }).lean();
    if (exists) return;
    collected.push(await Post.create(post));
  };

  try {
    const gh = await fetch(
      'https://api.github.com/search/repositories?q=AI+in:name,description&sort=stars&order=desc&per_page=6',
      { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'soe-intel' } }
    );
    if (gh.ok) {
      const json = await gh.json();
      for (const repo of json.items ?? []) {
        await upsert({
          title: repo.full_name,
          slug: slugify(`github ${repo.full_name}`),
          excerpt: repo.description ?? '',
          content: `**${repo.full_name}**${repo.language ? ` · ${repo.language}` : ''}\n\n${repo.description ?? ''}\n\n[View repository](${repo.html_url})`,
          category: 'tech',
          tags: [repo.language, 'GitHub'].filter(Boolean),
          image: repo.owner?.avatar_url ?? '',
          source: 'GitHub',
          sourceUrl: repo.html_url,
          author: 'AI Collector',
        });
      }
    }
  } catch (error) {
    errors.push(`GitHub: ${error.message}`);
  }

  try {
    const dev = await fetch('https://dev.to/api/articles?tag=ai&top=7&per_page=6');
    if (dev.ok) {
      const json = await dev.json();
      for (const article of json) {
        await upsert({
          title: article.title,
          slug: slugify(`devto ${article.id} ${article.title}`),
          excerpt: article.description ?? '',
          content: article.description ?? '',
          category: 'ai',
          tags: article.tag_list ?? [],
          image: article.cover_image ?? article.social_image ?? '',
          source: 'dev.to',
          sourceUrl: article.url,
          author: 'AI Collector',
        });
      }
    }
  } catch (error) {
    errors.push(`dev.to: ${error.message}`);
  }

  try {
    const oa = await fetch(
      'https://api.openalex.org/works?search=artificial%20intelligence&filter=type:article&sort=publication_date:desc&per-page=6'
    );
    if (oa.ok) {
      const json = await oa.json();
      for (const work of json.results ?? []) {
        const url =
          work.primary_location?.landing_page_url ??
          (work.doi ? work.doi.replace('http://', 'https://') : work.id);
        await upsert({
          title: work.display_name ?? 'Untitled paper',
          slug: slugify(`paper ${work.id} ${work.display_name}`),
          excerpt: `${work.cited_by_count ?? 0} citations`,
          content: `Published ${work.publication_date ?? ''} · ${work.cited_by_count ?? 0} citations\n\n[Read the paper](${url})`,
          category: 'papers',
          tags: ['OpenAlex', 'Research'],
          source: 'OpenAlex',
          sourceUrl: url,
          publishedAt: work.publication_date ? new Date(work.publication_date) : undefined,
          author: 'AI Collector',
        });
      }
    }
  } catch (error) {
    errors.push(`OpenAlex: ${error.message}`);
  }

  res.json({ collected: collected.length, errors });
});

module.exports = router;
