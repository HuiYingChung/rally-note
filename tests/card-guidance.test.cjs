'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { guidanceByCardId, teachingCategories } = require('../src/lib/card-guidance');
const { checkCoachQuestion, learningTopics, reviewedTeachingCards } = require('../src/lib/knowledge');

test('every stable teaching card has one category, a distinct learner question and a supported use case', () => {
  const expectedCounts = {
    doubles: 15, forecourt: 11, rearcourt: 16, footwork: 12,
    service: 11, grip: 9, singles: 13, drills: 13,
  };
  const expectedLicenses = {
    'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
    'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
    'OGL v3.0': 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
  };
  const counts = Object.fromEntries(Object.keys(teachingCategories).map(category => [category, 0]));
  const topics = new Set(learningTopics.map(topic => topic.id));
  const ids = reviewedTeachingCards.map(card => card.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(Object.keys(guidanceByCardId).sort(), ids.slice().sort());
  const questions = new Set();
  for (const card of reviewedTeachingCards) {
    assert.ok(topics.has(card.id), card.id);
    assert.ok(Object.hasOwn(counts, card.category), card.id);
    counts[card.category]++;
    assert.match(card.learnerQuestion, /^[A-Z].+\?$/, card.id);
    assert.ok(!questions.has(card.learnerQuestion), card.learnerQuestion);
    questions.add(card.learnerQuestion);
    assert.ok(card.appliesWhen.trim().length > 0, card.id);
    assert.ok(Object.hasOwn(expectedLicenses, card.license), card.id);
    assert.equal(card.licenseUrl, expectedLicenses[card.license], card.id);
  }
  assert.deepEqual(counts, expectedCounts);
});

test('each canonical learner question can be checked against its own reviewed passage and citation', () => {
  for (const card of reviewedTeachingCards) {
    const result = checkCoachQuestion(card.learnerQuestion);
    assert.equal(result.outcome, 'supported', card.id);
    assert.equal(result.answer, card.passage, card.id);
    assert.equal(result.citations.length, 1, card.id);
    assert.equal(result.citations[0].cardId, card.id);
    assert.equal(result.citations[0].contentVersion, card.contentVersion);
    assert.equal(result.citations[0].sourceUrl, card.sourceUrl);
  }
});
