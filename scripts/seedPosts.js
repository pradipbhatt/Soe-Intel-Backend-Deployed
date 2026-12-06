/**
 * Seed the managed news feed with starter posts.
 * Run from the backend folder: node scripts/seedPosts.js
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Post = require('../models/Post');

const posts = [
  {
    title: 'Welcome to SOE Intel News',
    slug: 'welcome-to-soe-intel-news',
    excerpt: 'One managed feed for tech, AI, research papers and NEC updates.',
    content:
      'This feed is stored in our own database, so posts stay available even when the upstream APIs change.\n\n- **Tech** and **AI** stories are collected from public sources.\n- **Papers** come from open research indexes.\n- **NEC** posts track license exam notices.\n\nAdmins can collect fresh items from the dashboard; older posts load lazily as you scroll.',
    category: 'tech',
    tags: ['SOE Intel', 'Announcement'],
    source: 'SOE Intel',
  },
  {
    title: 'How to prepare for the NEC license exam',
    slug: 'how-to-prepare-for-the-nec-license-exam',
    excerpt: 'A practical plan: syllabus first, then timed practice, then review.',
    content:
      'The Nepal Engineering Council license exam rewards breadth and speed.\n\n1. **Map the syllabus** to your notes and mark weak topics.\n2. **Practice timed sets** with the MCQ section here.\n3. **Review mistakes** - keep an error log and revisit it weekly.\n4. **Follow official notices** for exam dates, centers and deadlines; the Notices page has a tracker.\n\nRegistration and exam details are published on nec.gov.np.',
    category: 'nec',
    tags: ['NEC', 'Exam', 'Preparation'],
    source: 'SOE Intel',
  },
  {
    title: 'What is Retrieval-Augmented Generation (RAG)?',
    slug: 'what-is-retrieval-augmented-generation',
    excerpt: 'Grounding an LLM in your own documents with retrieval before generation.',
    content:
      'A RAG pipeline has four steps:\n\n1. **Ingest** - split documents into chunks.\n2. **Embed** - turn chunks into vectors and store them.\n3. **Retrieve** - for a question, fetch the most similar chunks.\n4. **Generate** - pass the question plus retrieved context to the model.\n\nThe result is an answer grounded in your data instead of the model’s memory, which is why citations matter.',
    category: 'ai',
    tags: ['RAG', 'LLM', 'Vector Search'],
    source: 'SOE Intel',
  },
  {
    title: 'Reading a research paper efficiently',
    slug: 'reading-a-research-paper-efficiently',
    excerpt: 'Abstract, figures, conclusion - then the method, only if needed.',
    content:
      'A repeatable pass:\n\n1. Read the **title and abstract** and decide if it is relevant.\n2. Skim **figures and tables** - they usually carry the result.\n3. Read the **conclusion** to see the claim.\n4. Only then dive into **methods** and reproduce the numbers.\n\nTake notes in your own words; if you cannot restate the claim, you have not understood it yet.',
    category: 'papers',
    tags: ['Research', 'Study Tips'],
    source: 'SOE Intel',
  },
  {
    title: 'Git habits that save you hours',
    slug: 'git-habits-that-save-you-hours',
    excerpt: 'Small commits, clear messages, and a branch for everything.',
    content:
      '- Commit often with messages that explain **why**, not what.\n- Keep one concern per branch.\n- Pull with `--rebase` to keep history linear.\n- Review your own diff before pushing: `git diff --staged`.\n- Use `git stash` instead of committing half-finished work.',
    category: 'tech',
    tags: ['Git', 'Workflow'],
    source: 'SOE Intel',
  },
  {
    title: 'Using AI as a study partner, not a shortcut',
    slug: 'using-ai-as-a-study-partner',
    excerpt: 'Ask for explanations, examples and quizzes - check the answers.',
    content:
      'Good prompts for learning:\n\n- "Explain this concept with a simple analogy, then a technical definition."\n- "Give me 5 MCQs on this topic and grade my answers."\n- "Find the mistake in my reasoning below."\n\nAlways verify against a textbook or official source - models can be confidently wrong.',
    category: 'ai',
    tags: ['AI', 'Study Tips'],
    source: 'SOE Intel',
  },
];

async function main() {
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is not set');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI);
  let created = 0;
  for (const post of posts) {
    const exists = await Post.findOne({ slug: post.slug });
    if (exists) continue;
    await Post.create({ ...post, publishedAt: new Date(Date.now() - created * 3_600_000) });
    created += 1;
  }
  console.log(`Seed complete: ${created} posts inserted, ${posts.length - created} already existed.`);
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('Seed failed:', error.message);
  process.exit(1);
});
