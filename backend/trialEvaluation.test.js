import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSuggestedScores, suggestTrialScores } from './trialEvaluation.js';

const scores = { speakingPronunciation: 3, readingComprehension: null, structure: 2, sentenceGrammar: 4, vocabulary: 3 };

test('trial assessment keeps unsupported criteria unscored and rejects invalid values', () => {
  assert.deepEqual(normalizeSuggestedScores(scores), scores);
  assert.throws(() => normalizeSuggestedScores({ ...scores, vocabulary: 6 }));
  assert.throws(() => normalizeSuggestedScores({ ...scores, structure: '2' }));
  const { structure, ...missing } = scores;
  assert.throws(() => normalizeSuggestedScores(missing));
});

test('trial assessment sends notes and validates AI output', async () => {
  let request;
  const result = await suggestTrialScores('The student can explain a short passage.', async (args) => {
    request = args;
    return { candidates: [{ content: { parts: [{ text: JSON.stringify(scores) }] } }] };
  });
  assert.deepEqual(result, scores);
  assert.match(request.payload.contents[0].parts[0].text, /explain a short passage/);
  await assert.rejects(() => suggestTrialScores(' ', async () => ({})));
  await assert.rejects(() => suggestTrialScores('notes', async () => ({ candidates: [{ content: { parts: [{ text: '{}' }] } }] })));
});
