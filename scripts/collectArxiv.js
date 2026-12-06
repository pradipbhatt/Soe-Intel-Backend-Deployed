/**
 * Archive research papers from arXiv into MongoDB, grouped into collections:
 * Must read, AI Security, Transformers & LLMs, plus the latest from
 * cs.AI / cs.LG / cs.CR / cs.CL.
 * Run from the backend folder: node scripts/collectArxiv.js
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Post = require('../models/Post');

const API = 'https://export.arxiv.org/api/query';

const COLLECTIONS = [
  {
    name: 'Must read',
    queries: [
      'ti:"Attention Is All You Need"',
      'ti:"BERT"',
      'ti:"Language Models are Few-Shot Learners"',
      'ti:"LoRA"',
      'ti:"Retrieval-Augmented Generation"',
      'ti:"Chain-of-Thought Prompting"',
      'ti:"Training language models to follow instructions"',
      'ti:"Mamba"',
      'ti:"Denoising Diffusion Probabilistic Models"',
      'ti:"Learning Transferable Visual Models From Natural Language Supervision"',
      'ti:"An Image is Worth 16x16 Words"',
      'ti:"Exploring the Limits of Transfer Learning with a Unified Text-to-Text Transformer"',
      'ti:"Language Models are Unsupervised Multitask Learners"',
      'ti:"RoBERTa"',
      'ti:"XLNet"',
      'ti:"Longformer"',
      'ti:"Big Bird"',
      'ti:"FlashAttention"',
      'ti:"Reformer"',
      'ti:"Transformer-XL"',
      'ti:"LLaMA"',
      'ti:"Mistral"',
      'ti:"Training Compute-Optimal Large Language Models"',
      'ti:"PaLM"',
      'ti:"Swin Transformer"',
      'ti:"ELECTRA"',
      'ti:"GPT-4 Technical Report"',
      'ti:"Efficient Estimation of Word Representations"',
    ],
  },
  {
    name: 'AI Security',
    queries: [
      'ti:"adversarial examples"',
      'ti:"prompt injection"',
      'ti:"jailbreak"',
      'ti:"data poisoning"',
      'ti:"membership inference"',
      'ti:"backdoor attack"',
    ],
  },
  {
    name: 'Transformers & LLMs',
    queries: [
      'ti:"transformer" AND cat:cs.LG',
      'ti:"large language model" AND cat:cs.CL',
      'ti:"attention" AND cat:cs.LG',
    ],
  },
];

const LATEST_CATEGORIES = ['cs.AI', 'cs.LG', 'cs.CR', 'cs.CL'];

// Canonical IDs of the foundational papers (title search can match look-alikes).
const CLASSIC_IDS = [
  '1706.03762', // Attention Is All You Need
  '1810.04805', // BERT
  '1910.10683', // T5
  '2005.14165', // GPT-3
  '2010.11929', // ViT
  '1907.11692', // RoBERTa
  '1906.08237', // XLNet
  '2004.05150', // Longformer
  '2007.14062', // BigBird
  '2205.14135', // FlashAttention
  '2001.04451', // Reformer
  '1901.02860', // Transformer-XL
  '2302.13971', // LLaMA
  '2310.06825', // Mistral
  '2203.15556', // Chinchilla
  '2204.02311', // PaLM
  '2103.14030', // Swin Transformer
  '2003.10555', // ELECTRA
  '2106.09685', // LoRA
  '2005.11401', // RAG
  '2201.11903', // Chain-of-Thought
  '2203.02155', // InstructGPT
  '2103.00020', // CLIP
  '2006.11239', // DDPM
  '2312.00752', // Mamba
  '1512.03385', // ResNet
  '1412.6980', // Adam
];

const slugify = (value) =>
  String(value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 180);

const decode = (value) =>
  String(value || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

async function fetchArxiv(searchQuery, maxResults) {
  const url = `${API}?search_query=${encodeURIComponent(searchQuery)}&start=0&max_results=${maxResults}&sortBy=submittedDate&sortOrder=descending`;
  let res = await fetch(url);
  if (res.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    res = await fetch(url);
  }
  if (!res.ok) throw new Error(`arXiv ${res.status}`);
  const xml = await res.text();
  const entries = xml.split('<entry>').slice(1);
  return entries.map((entry) => {
    const get = (tag) => {
      const match = entry.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
      return match ? match[1] : '';
    };
    const id = decode(get('id'));
    const authors = [...entry.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/g)]
      .map((match) => decode(match[1]))
      .slice(0, 3);
    return {
      id,
      title: decode(get('title')),
      abstract: decode(get('summary')),
      published: decode(get('published')),
      authors,
    };
  }).filter((entry) => entry.id && entry.title);
}

function toPost(entry, collection) {
  const absUrl = entry.id.replace('http://', 'https://');
  const pdfUrl = absUrl.replace('/abs/', '/pdf/');
  return {
    title: entry.title,
    slug: slugify(`arxiv ${entry.id.split('/abs/').pop()} ${entry.title}`),
    excerpt: entry.abstract.slice(0, 280),
    content: [
      entry.abstract,
      '',
      `Authors: ${entry.authors.join(', ') || 'Unknown'}`,
      '',
      `[Read on arXiv](${absUrl}) · [PDF](${pdfUrl})`,
    ].join('\n'),
    category: 'papers',
    collectionName: collection,
    tags: ['arXiv', collection, 'Research'].filter(Boolean),
    source: 'arXiv',
    sourceUrl: absUrl,
    author: entry.authors[0] ?? 'arXiv authors',
    publishedAt: entry.published ? new Date(entry.published) : new Date(),
  };
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const items = [];
  const seen = new Set();

  const add = (entry, collection) => {
    if (seen.has(entry.id)) return;
    seen.add(entry.id);
    items.push(toPost(entry, collection));
  };

  for (const group of COLLECTIONS) {
    for (const query of group.queries) {
      try {
        const entries = await fetchArxiv(query, 2);
        entries.forEach((entry) => add(entry, group.name));
      } catch (error) {
        console.warn('query failed:', query, error.message);
      }
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }

  // One request for all foundational papers.
  try {
    const res = await fetch(`${API}?id_list=${CLASSIC_IDS.join(',')}&max_results=${CLASSIC_IDS.length}`);
    if (!res.ok) console.warn('classics request failed:', res.status);
    if (res.ok) {
      const xml = await res.text();
      for (const entry of xml.split('<entry>').slice(1)) {
        const get = (tag) => {
          const match = entry.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
          return match ? match[1] : '';
        };
        const id = decode(get('id'));
        const authors = [...entry.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/g)]
          .map((match) => decode(match[1]))
          .slice(0, 3);
        add(
          {
            id,
            title: decode(get('title')),
            abstract: decode(get('summary')),
            published: decode(get('published')),
            authors,
          },
          'Must read'
        );
      }
    }
  } catch (error) {
    console.warn('classics failed:', error.message);
  }

  for (const category of LATEST_CATEGORIES) {
    try {
      const entries = await fetchArxiv(`cat:${category}`, 15);
      entries.forEach((entry) => add(entry, 'Latest'));
    } catch (error) {
      console.warn('latest failed:', category, error.message);
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }

  console.log('papers fetched:', items.length);

  const ops = items.map((item) => ({
    updateOne: {
      filter: { sourceUrl: item.sourceUrl },
      update: { $setOnInsert: item },
      upsert: true,
    },
  }));
  const result = ops.length ? await Post.bulkWrite(ops, { ordered: false }) : { upsertedCount: 0 };
  console.log(`inserted: ${result.upsertedCount} | already present: ${ops.length - result.upsertedCount}`);

  const groups = await Post.aggregate([
    { $match: { category: 'papers', collectionName: { $ne: '' } } },
    { $group: { _id: '$collectionName', count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);
  console.log('collections:', Object.fromEntries(groups.map((group) => [group._id, group.count])));

  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('arXiv collector failed:', error.message);
  process.exit(1);
});
