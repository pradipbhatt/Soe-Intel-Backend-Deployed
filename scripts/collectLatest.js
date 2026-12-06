/**
 * Collect only fresh items: AI/tech posts and papers from today and yesterday.
 * Run from the backend folder: node scripts/collectLatest.js
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Post = require('../models/Post');

const DAY = 24 * 60 * 60 * 1000;
const since = new Date(Date.now() - 2 * DAY);
const sinceDate = since.toISOString().slice(0, 10);
const todayDate = new Date().toISOString().slice(0, 10);

const slugify = (value) =>
  String(value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 180);

const fresh = (date) => date && new Date(date).getTime() >= since.getTime();

async function collectDevto() {
  const items = [];
  for (let page = 1; page <= 3; page += 1) {
    const res = await fetch(`https://dev.to/api/articles?tag=ai&per_page=100&page=${page}`);
    if (!res.ok) break;
    const batch = await res.json();
    if (!batch.length) break;
    for (const article of batch) {
      if (!fresh(article.published_at)) continue;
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
        publishedAt: new Date(article.published_at),
      });
    }
  }
  return items;
}

async function collectOpenAlex() {
  const res = await fetch(
    `https://api.openalex.org/works?search=artificial%20intelligence&filter=type:article,from_publication_date:${sinceDate},to_publication_date:${todayDate}&sort=publication_date:desc&per-page=200&mailto=info@soeintel.com`
  );
  if (!res.ok) return [];
  const json = await res.json();
  return (json.results ?? []).map((work) => {
    const abstract = work.abstract_inverted_index
      ? Object.entries(work.abstract_inverted_index)
          .flatMap(([word, positions]) => positions.map((position) => [position, word]))
          .sort((a, b) => a[0] - b[0])
          .map(([, word]) => word)
          .join(' ')
      : '';
    const url =
      work.primary_location?.landing_page_url ??
      (work.doi ? work.doi.replace('http://', 'https://') : work.id);
    return {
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
      tags: ['OpenAlex', 'Research'],
      image: '',
      source: 'OpenAlex',
      sourceUrl: url,
      author: work.authorships?.[0]?.author?.display_name ?? 'Researchers',
      publishedAt: work.publication_date ? new Date(work.publication_date) : new Date(),
    };
  });
}

async function collectGithub() {
  const res = await fetch(
    `https://api.github.com/search/repositories?q=AI+in:name,description+pushed:>${sinceDate}&sort=updated&order=desc&per_page=100`,
    { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'soe-intel' } }
  );
  if (!res.ok) return [];
  const json = await res.json();
  return (json.items ?? []).map((repo) => ({
    title: repo.full_name,
    slug: slugify(`github ${repo.full_name}`),
    excerpt: repo.description ?? '',
    content: [
      `**${repo.full_name}**${repo.language ? ` · ${repo.language}` : ''}`,
      '',
      repo.description ?? 'No description provided.',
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
  }));
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log(`Collecting items newer than ${since.toISOString()}…`);

  const items = [...(await collectDevto()), ...(await collectOpenAlex()), ...(await collectGithub())];
  const unique = new Map();
  const now = Date.now();
  const cjk = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g;
  for (const item of items) {
    // OpenAlex sometimes lists future publication dates; never store them.
    if (item.publishedAt && item.publishedAt.getTime() > now) continue;
    // Skip thin posts and non-English-dominant content.
    const body = item.content || '';
    if (body.replace(/\s/g, '').length < 400) continue;
    const cjkCount = (body.match(cjk) || []).length;
    if (cjkCount / (body.replace(/\s/g, '').length || 1) > 0.1) continue;
    if (item.sourceUrl && !unique.has(item.sourceUrl)) unique.set(item.sourceUrl, item);
  }
  console.log('fresh items fetched:', unique.size);

  const ops = [...unique.values()].map((item) => ({
    updateOne: {
      filter: { sourceUrl: item.sourceUrl },
      update: { $setOnInsert: item },
      upsert: true,
    },
  }));
  const result = await Post.bulkWrite(ops, { ordered: false });
  console.log(`Inserted: ${result.upsertedCount} | already present: ${ops.length - result.upsertedCount}`);

  const newest = await Post.find().sort({ publishedAt: -1 }).limit(5).select('title publishedAt source').lean();
  newest.forEach((post) => console.log(' -', post.publishedAt.toISOString().slice(0, 10), post.source, post.title.slice(0, 60)));
  console.log('Total posts:', await Post.countDocuments());

  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('Collector failed:', error.message);
  process.exit(1);
});
