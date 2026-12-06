/**
 * Backfill full dev.to article bodies (and cover images) for stored posts.
 * dev.to URLs end in a base-36 slug, not the numeric id, so we first rebuild a
 * URL -> id map from the public listing, then fetch each article.
 * Run from the backend folder: node scripts/enrichPosts.js
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Post = require('../models/Post');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function mapArticleIds() {
  const byUrl = new Map();
  for (let page = 1; page <= 6; page += 1) {
    const res = await fetch(`https://dev.to/api/articles?tag=ai&per_page=100&page=${page}`);
    if (!res.ok) break;
    const batch = await res.json();
    if (!batch.length) break;
    for (const article of batch) byUrl.set(article.url, article.id);
  }
  return byUrl;
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);

  const idByUrl = await mapArticleIds();
  console.log('dev.to listing ids mapped:', idByUrl.size);

  const posts = await Post.find({ source: 'dev.to' })
    .select('_id sourceUrl content image')
    .lean();

  let updated = 0;
  let failed = 0;

  for (let index = 0; index < posts.length; index += 1) {
    const post = posts[index];
    const id = post.sourceUrl ? idByUrl.get(post.sourceUrl) : undefined;
    if (!id) {
      failed += 1;
      continue;
    }
    try {
      const res = await fetch(`https://dev.to/api/articles/${id}`);
      if (!res.ok) {
        failed += 1;
      } else {
        const article = await res.json();
        const set = {};
        if (article.body_markdown && article.body_markdown.length > (post.content?.length ?? 0)) {
          set.content = article.body_markdown;
        }
        const image = article.cover_image ?? article.social_image;
        if (image && !post.image) set.image = image;
        if (article.tag_list?.length) set.tags = article.tag_list.slice(0, 6);
        if (Object.keys(set).length) {
          await Post.updateOne({ _id: post._id }, { $set: set });
          updated += 1;
        }
      }
    } catch {
      failed += 1;
    }
    if (index % 25 === 0) console.log(`${index}/${posts.length} processed…`);
    await sleep(150);
  }

  console.log(`Enriched: ${updated}, failed/skipped: ${failed}`);
  const short = await Post.countDocuments({ content: { $regex: '^.{0,199}$' } });
  console.log(`Posts with content under 200 chars remaining: ${short}`);

  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('Enrich failed:', error.message);
  process.exit(1);
});
