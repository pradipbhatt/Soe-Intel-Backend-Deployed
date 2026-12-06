/**
 * Bulk collector: pulls ~500 posts (GitHub, dev.to, OpenAlex) into MongoDB.
 * Run from the backend folder: node scripts/collectPosts.js
 *
 * Everything is upserted by sourceUrl, so re-running never duplicates rows.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Post = require('../models/Post');

const TARGETS = { github: 100, devto: 200, openalex: 200 };

const slugify = (value) =>
  String(value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 180);

async function collectGithub() {
  const items = [];
  for (let page = 1; items.length < TARGETS.github; page += 1) {
    const res = await fetch(
      `https://api.github.com/search/repositories?q=AI+in:name,description&sort=stars&order=desc&per_page=100&page=${page}`,
      { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'soe-intel' } }
    );
    if (!res.ok) {
      console.warn('GitHub stopped:', res.status);
      break;
    }
    const json = await res.json();
    const batch = json.items ?? [];
    for (const repo of batch) {
      items.push({
        title: repo.full_name,
        slug: slugify(`github ${repo.full_name}`),
        excerpt: repo.description ?? '',
        content: [
          `**${repo.full_name}**${repo.language ? ` · ${repo.language}` : ''}`,
          '',
          repo.description ?? 'No description provided.',
          '',
          `⭐ ${repo.stargazers_count ?? 0} stars · 🍴 ${repo.forks_count ?? 0} forks · 👀 ${repo.watchers_count ?? 0} watchers`,
          '',
          `[View repository](${repo.html_url})`,
        ].join('\n'),
        category: 'tech',
        tags: [repo.language, ...(repo.topics ?? []).slice(0, 4), 'GitHub'].filter(Boolean),
        image: repo.owner?.avatar_url ?? '',
        source: 'GitHub',
        sourceUrl: repo.html_url,
        author: repo.owner?.login ?? 'GitHub',
        publishedAt: repo.pushed_at ? new Date(repo.pushed_at) : new Date(),
      });
    }
    if (batch.length < 100) break;
  }
  return items.slice(0, TARGETS.github);
}

async function collectDevto() {
  const items = [];
  for (let page = 1; items.length < TARGETS.devto; page += 1) {
    const res = await fetch(`https://dev.to/api/articles?tag=ai&per_page=100&page=${page}`);
    if (!res.ok) {
      console.warn('dev.to stopped:', res.status);
      break;
    }
    const batch = await res.json();
    for (const article of batch) {
      items.push({
        title: article.title,
        slug: slugify(`devto ${article.id} ${article.title}`),
        excerpt: article.description ?? '',
        content: article.description ?? '',
        category: 'ai',
        tags: (article.tag_list ?? []).slice(0, 6),
        image: article.cover_image ?? article.social_image ?? '',
        source: 'dev.to',
        sourceUrl: article.url,
        author: article.user?.name ?? 'dev.to author',
        publishedAt: article.published_at ? new Date(article.published_at) : new Date(),
      });
    }
    if (batch.length < 100) break;
  }
  return items.slice(0, TARGETS.devto);
}

async function collectOpenAlex() {
  const items = [];
  let cursor = '*';
  while (items.length < TARGETS.openalex) {
    const res = await fetch(
      `https://api.openalex.org/works?search=artificial%20intelligence&filter=type:article&sort=publication_date:desc&per-page=200&cursor=${encodeURIComponent(cursor)}&mailto=info@soeintel.com`
    );
    if (!res.ok) {
      console.warn('OpenAlex stopped:', res.status);
      break;
    }
    const json = await res.json();
    const batch = json.results ?? [];
    for (const work of batch) {
      const url =
        work.primary_location?.landing_page_url ??
        (work.doi ? work.doi.replace('http://', 'https://') : work.id);
      const abstract = work.abstract_inverted_index
        ? Object.entries(work.abstract_inverted_index)
            .flatMap(([word, positions]) => positions.map((position) => [position, word]))
            .sort((a, b) => a[0] - b[0])
            .map(([, word]) => word)
            .join(' ')
        : '';
      items.push({
        title: work.display_name ?? 'Untitled paper',
        slug: slugify(`paper ${work.id} ${work.display_name ?? ''}`),
        excerpt: abstract.slice(0, 280),
        content: [
          abstract || 'Abstract not available.',
          '',
          `Published ${work.publication_date ?? 'unknown'} · ${work.cited_by_count ?? 0} citations`,
          '',
          `[Read the paper](${url})`,
        ].join('\n'),
        category: 'papers',
        tags: ['OpenAlex', 'Research', ...(work.concepts ?? []).slice(0, 3).map((c) => c.display_name)],
        image: '',
        source: 'OpenAlex',
        sourceUrl: url,
        author: work.authorships?.[0]?.author?.display_name ?? 'Researchers',
        publishedAt: work.publication_date ? new Date(work.publication_date) : new Date(),
      });
    }
    cursor = json.meta?.next_cursor;
    if (!batch.length || !cursor) break;
  }
  return items.slice(0, TARGETS.openalex);
}

async function main() {
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is not set');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI);
  console.log('MongoDB connected:', mongoose.connection.name);

  const items = [...(await collectGithub()), ...(await collectDevto()), ...(await collectOpenAlex())];
  console.log('Fetched items:', items.length);

  // De-duplicate inside the batch, then upsert by sourceUrl.
  const unique = new Map();
  for (const item of items) {
    if (item.sourceUrl && !unique.has(item.sourceUrl)) unique.set(item.sourceUrl, item);
  }

  const ops = [...unique.values()].map((item) => ({
    updateOne: {
      filter: { sourceUrl: item.sourceUrl },
      update: { $setOnInsert: item },
      upsert: true,
    },
  }));

  const result = await Post.bulkWrite(ops, { ordered: false });
  console.log(`Inserted: ${result.upsertedCount}, already present: ${ops.length - result.upsertedCount}`);
  console.log('Total posts in DB:', await Post.countDocuments());

  const byCategory = await Post.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]);
  console.log('By category:', Object.fromEntries(byCategory.map((row) => [row._id, row.count])));

  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('Collector failed:', error.message);
  process.exit(1);
});
