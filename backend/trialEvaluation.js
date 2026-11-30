import { requestAiJson, isAiConfigured } from './aiClient.js';
import { LEVEL_EVALUATION_CRITERIA } from './proficiencyEvaluation.js';

export const MAX_TRIAL_NOTES_LENGTH = 4000;
const keys = LEVEL_EVALUATION_CRITERIA.map(({ key }) => key);

export function normalizeSuggestedScores(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The assessment response was invalid.');
  return Object.fromEntries(keys.map(key => {
    const score = value[key];
    if (score !== null && (!Number.isInteger(score) || score < 1 || score > 5)) throw new Error('The assessment response contained an invalid score.');
    return [key, score];
  }));
}

export async function suggestTrialScores(notes, request = requestAiJson) {
  const text = typeof notes === 'string' ? notes.trim() : '';
  if (!text || text.length > MAX_TRIAL_NOTES_LENGTH) throw new Error('Enter trial notes of up to 4,000 characters.');
  if (request === requestAiJson && !isAiConfigured()) throw new Error('AI assessment is not configured. Use manual scoring or configure an AI provider.');
  const properties = Object.fromEntries(keys.map(key => [key, { type: 'INTEGER', nullable: true }]));
  const payload = {
    systemInstruction: { parts: [{ text: 'Suggest student assessment scores using only evidence in the trial notes. Return null when evidence for a criterion is insufficient. Never infer scores from age, identity, accent, or unrelated information. Scores are suggestions for an evaluator to review.' }] },
    contents: [{ role: 'user', parts: [{ text: `Score each criterion from 1 (lowest) to 5 (highest). Use null when the notes do not support a score. Speaking/pronunciation is intelligibility, not accent. Reading/comprehension is understanding a passage; structure is logical organization; sentence/grammar is sentence accuracy; vocabulary is range and accuracy. Do not estimate an overall level.\n\nTrial notes:\n${text}` }] }],
    generationConfig: { temperature: 0.1, responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties, required: keys } },
  };
  const response = await request({ payload, timeoutMs: 30000, label: 'trial assessment' });
  const raw = response?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('');
  let parsed;
  try { parsed = JSON.parse(String(raw || '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()); }
  catch { throw new Error('The AI returned an unreadable assessment. Try again or use manual scoring.'); }
  return normalizeSuggestedScores(parsed);
}
