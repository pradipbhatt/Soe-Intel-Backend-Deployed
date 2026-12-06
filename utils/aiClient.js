/**
 * One place for text generation: SubQ first (working key), then Gemini,
 * then null so callers can fall back to a canned response.
 */
async function generateWithSubq(prompt) {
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
      body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }] }),
    });
    if (!res.ok) {
      console.warn('SubQ generation failed:', res.status);
      return null;
    }
    const json = await res.json();
    return json.choices?.[0]?.message?.content?.trim() || null;
  } catch (error) {
    console.warn('SubQ generation error:', error.message);
    return null;
  }
}

async function generateWithGemini(prompt) {
  if (!process.env.GEMINI_API_KEY) return null;
  try {
    const { GoogleGenerativeAI } = require('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({
      model: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
    });
    const result = await model.generateContent(prompt);
    return result.response.text().trim() || null;
  } catch (error) {
    console.warn('Gemini generation failed:', String(error.message).slice(0, 90));
    return null;
  }
}

async function generateText(prompt) {
  const subq = await generateWithSubq(prompt);
  if (subq) return subq;
  return generateWithGemini(prompt);
}

module.exports = { generateText };
