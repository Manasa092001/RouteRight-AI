/**
 * Purpose: Unit tests for centralized Gemini model name normalization.
 * Use cases: Ensures human-readable display names (e.g., "Gemini 3.1 Flash-Lite") and
 * aliases always resolve to valid `@google/genai` model identifiers.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGeminiModelName } from './appConfig';

test('normalizes display names and aliases to valid Gemini API model IDs', () => {
  assert.equal(normalizeGeminiModelName('Gemini 3.1 Flash-Lite'), 'gemini-3.1-flash-lite');
  assert.equal(normalizeGeminiModelName('gemini 3.1 flash lite'), 'gemini-3.1-flash-lite');
  assert.equal(normalizeGeminiModelName('models/gemini-3.1-flash-lite'), 'gemini-3.1-flash-lite');
  assert.equal(normalizeGeminiModelName('Gemini 4 Flash'), 'gemini-4-hydrogen');
  assert.equal(normalizeGeminiModelName('Gemini 4 Hydrogen'), 'gemini-4-hydrogen');
  assert.equal(normalizeGeminiModelName('gemini-4-hydrogen'), 'gemini-4-hydrogen');
  assert.equal(normalizeGeminiModelName('   '), 'gemini-4-hydrogen');
  assert.equal(normalizeGeminiModelName(undefined), 'gemini-4-hydrogen');
});

test('falls back safely when configured model value is invalid', () => {
  assert.equal(normalizeGeminiModelName('not a valid model!'), 'gemini-4-hydrogen');
});
