/**
 * Nepal politics news from public RSS feeds (server-side, so CORS is no issue).
 * Run from the backend folder: node scripts/collectNepalPolitics.js
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Parser = require('rss-parser');
const Post = require('../models/Post');

const FEEDS = [
  { url: 'https://english.onlinekhabar.com/feed', source: 'OnlineKhabar' },
  { url: 'https://kathmandupost.com/rss', source: 'The Kathmandu Post' },
  { url: 'https://nepalitimes.com/feed', source: 'Nepali Times' },
  { url: 'https://english.khabarhub.com/feed/', source: 'Khabarhub' },
  { url: 'https://thehimalayantimes.com/rss', source: 'The Himalayan Times' },
  { url: 'https://english.ratopati.com/feed/', source: 'Ratopati English' },
  { url: 'https://www.nepalnews.com/rss', source: 'Nepalnews' },
  { url: 'https://risingnepaldaily.com/rss', source: 'Rising Nepal Daily' },
  { url: 'https://www.onlinekhabar.com/feed', source: 'OnlineKhabar (Nepali)' },
  { url: 'https://ratopati.com/feed', source: 'Ratopati (Nepali)' },
];

const POLITICS_RX =
  /\b(politic|government|minister|ministry|parliament|party|election|president|prime minister|pm\b|congress|uml|maoist|rmm?c|cpn|oligarch|protest|bill|constitution|mayor|chief minister|province|assembly|cabinet|embassy|diplomat|deuba|oli|prachanda|rabi|lamichhane|kathmandu|nepal government|supreme court|commission|economy|budget|bank|nrb|policy|law|verdict|court|police|corruption|ciaa|activists|students|education|university|health|hospital|earthquake|monsoon|flood|infrastructure|road|airport|energy|electricity|water|agriculture|farmer|trade|business|industry|technology|internet|telecom|nepali|nepal)\b/i;

const slugify = (value) =>
  String(value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 180);

const decodeEntities = (text) =>
  text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&hellip;/g, '…')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–');

const stripHtml = (html) =>
  decodeEntities(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<\/(div|h[1-6]|li|blockquote)>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
  )
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line, index, lines) => line !== '' || (index > 0 && lines[index - 1] !== ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const findImage = (item) => {
  if (item.enclosure?.url) return item.enclosure.url;
  const html = item['content:encoded'] || item.content || '';
  const match = String(html).match(/<img[^>]+src=["']([^"']+)["']/i);
  return match ? match[1] : '';
};

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const parser = new Parser({ customFields: { item: ['content:encoded', 'media:content'] } });

  const items = [];
  for (const feed of FEEDS) {
    try {
      const parsed = await parser.parseURL(feed.url);
      for (const item of parsed.items ?? []) {
        const title = item.title ?? '';
        const text = stripHtml(item['content:encoded'] || item.content || item.contentSnippet || '');
        const categories = (item.categories ?? []).join(' ');
        if (!POLITICS_RX.test(`${title} ${categories} ${text.slice(0, 600)}`)) continue;
        const url = item.link;
        if (!url) continue;
        items.push({
          title,
          slug: slugify(`nepal ${title}`),
          excerpt: text.slice(0, 280),
          content: [
            text || 'Read the full story at the source.',
            '',
            `[Read the full story](${url})`,
          ].join('\n'),
          category: 'politics',
          tags: ['Nepal', 'Politics', feed.source],
          image: findImage(item),
          source: feed.source,
          sourceUrl: url,
          author: item.creator ?? feed.source,
          publishedAt: item.isoDate ? new Date(item.isoDate) : new Date(),
        });
      }
    } catch (error) {
      console.warn(`${feed.source} failed:`, error.message);
    }
  }

  // Drop future dates and keep the newest 200.
  const valid = items
    .filter((item) => item.publishedAt.getTime() <= Date.now())
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .slice(0, 200);

  const ops = valid.map((item) => ({
    updateOne: {
      filter: { sourceUrl: item.sourceUrl },
      update: { $setOnInsert: item },
      upsert: true,
    },
  }));
  const result = ops.length ? await Post.bulkWrite(ops, { ordered: false }) : { upsertedCount: 0 };
  console.log(`Politics items fetched: ${items.length} | inserted: ${result.upsertedCount} | already present: ${ops.length - result.upsertedCount}`);
  console.log('Politics posts in DB:', await Post.countDocuments({ category: 'politics' }));
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('Collector failed:', error.message);
  process.exit(1);
});
