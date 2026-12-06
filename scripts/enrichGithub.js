/**
 * Backfill real README bodies for stored GitHub posts using
 * raw.githubusercontent.com (no API rate limit).
 * Run from the backend folder: node scripts/enrichGithub.js
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Post = require('../models/Post');

const MAX_BODY = 12000;
const BRANCHES = ['main', 'master'];
const FILES = ['README.md', 'readme.md', 'README.markdown'];

async function fetchReadme(fullName) {
  for (const branch of BRANCHES) {
    for (const file of FILES) {
      const res = await fetch(`https://raw.githubusercontent.com/${fullName}/${branch}/${file}`);
      if (res.ok) {
        const text = await res.text();
        return text.length > MAX_BODY ? `${text.slice(0, MAX_BODY)}\n\n…` : text;
      }
    }
  }
  return null;
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);

  const posts = await Post.find({ source: 'GitHub' }).select('_id sourceUrl content').lean();
  let updated = 0;
  let failed = 0;

  for (let index = 0; index < posts.length; index += 1) {
    const post = posts[index];
    const fullName = post.sourceUrl?.replace(/^https?:\/\/github\.com\//, '').replace(/\/+$/, '');
    if (!fullName || fullName.split('/').length !== 2) {
      failed += 1;
      continue;
    }
    try {
      const readme = await fetchReadme(fullName);
      if (readme && readme.length > (post.content?.length ?? 0)) {
        await Post.updateOne({ _id: post._id }, { $set: { content: readme } });
        updated += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
    if (index % 20 === 0) console.log(`${index}/${posts.length} processed…`);
  }

  console.log(`GitHub READMEs enriched: ${updated}, skipped: ${failed}`);
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('Enrich failed:', error.message);
  process.exit(1);
});
