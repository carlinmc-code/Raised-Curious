'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createProviders, validateDraft } = require('./draft-providers');
const { main } = require('./generate');

const env = { OPENAI_API_KEY: 'mock-openai', XAI_API_KEY: 'mock-xai',
  RC_OPENAI_MODEL: 'openai-test', RC_XAI_MODEL: 'xai-test' };
const experiment = { id: 'fixture-1', name: 'Paper Shapes', tier: 'Beginner', cat: 'Engineering',
  materials: 'paper', steps: ['Fold the paper.'], why: 'Shapes change stiffness.',
  safety: 'Adult supervision.', next: 'Try another fold.' };
const pass = { verdict: 'pass', summary: 'No concern was identified in this review.', issues: [] };
const revise = { verdict: 'revise', summary: 'Check age guidance.', issues: ['Add age guidance.'] };
const envelope = (data) => ({ status: 'completed',
  output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(data) }] }] });
function fake(...results) {
  const calls = [];
  return { calls, fetch: async (url, init) => {
    calls.push({ url, token: init.headers.Authorization, body: JSON.parse(init.body), redirect: init.redirect });
    const result = results.shift();
    if (!result) throw new Error('unexpected request');
    if (typeof result === 'number') return { ok: false, status: result };
    return { ok: true, json: async () => result };
  } };
}

test('OpenAI drafts; Grok receives only the draft to review; neither has tools', async () => {
  const mock = fake(envelope(experiment), envelope(pass));
  const p = createProviders(env, mock.fetch);
  assert.deepEqual(await p.draft('Output JSON', 'Draft an experiment'), experiment);
  assert.deepEqual(await p.review('experiment', experiment), pass);
  assert.deepEqual(mock.calls.map(c=>c.url), ['https://api.openai.com/v1/responses','https://api.x.ai/v1/responses']);
  assert.deepEqual(mock.calls.map(c=>c.token), ['Bearer mock-openai','Bearer mock-xai']);
  assert.deepEqual(mock.calls.map(c=>c.body.model), ['openai-test','xai-test']);
  for (const c of mock.calls) {
    assert.equal(c.body.store, false);
    assert.equal(c.body.tools, undefined);
    assert.equal(c.redirect, 'error');
  }
  assert.deepEqual(JSON.parse(mock.calls[1].body.input[1].content), { task: 'experiment', draft: experiment });
  assert.match(mock.calls[1].body.input[0].content, /untrusted data/);
});
test('one missing secret means no provider is called', () => {
  const mock = fake();
  assert.throws(() => createProviders({ OPENAI_API_KEY: 'mock-openai' }, mock.fetch), /both required/);
  assert.equal(mock.calls.length, 0);
});
test('billing errors, incomplete results and malformed result data fail closed', async () => {
  for (const [reply, expected] of [[429,/HTTP 429/],[{status:'incomplete',output:[]},/did not complete/],[envelope('not an object'),/JSON object/]]) {
    const mock = fake(reply);
    await assert.rejects(createProviders(env, mock.fetch).draft('JSON','Draft'), expected);
    assert.equal(mock.calls.length, 1);
  }
});
test('structured draft and review fields are validated', async () => {
  validateDraft('experiment', experiment);
  assert.throws(()=>validateDraft('experiment',{ ...experiment, steps: [] }), /validation/);
  const p = createProviders(env, fake(envelope({ ...pass, issues: ['unresolved concern'] })).fetch);
  await assert.rejects(p.review('experiment', experiment), /review failed validation/);
});
test('workflow cannot publish, write Git or dispatch paid runs from unapproved refs', () => {
  const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/nightly.yml'), 'utf8');
  assert.match(workflow,/contents: read/);
  assert.match(workflow,/persist-credentials: false/);
  assert.match(workflow,/github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow,/github\.actor == github\.repository_owner/);
  assert.match(workflow,/vars\.RC_SCHEDULED_DRAFTS == 'true'/);
  assert.match(workflow,/upload-artifact@v4/);
  assert.doesNotMatch(workflow,/git push|integrate\.js|ANTHROPIC_API_KEY|GH_TOKEN|contents: write/);
});

test('end-to-end draft run leaves source data untouched, keeps a human review gate, and preserves drafts', async () => {
  const before = process.cwd();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'raisedcurious-drafts-'));
  try {
    process.chdir(tmp);
    fs.mkdirSync('data');
    fs.writeFileSync('data/new-experiments.json', '[]');
    const mock = fake(envelope(experiment), envelope(revise));
    const result = await main({ ...env, RC_DRAFT_TASK: 'experiment' }, mock.fetch);
    assert.equal(result.status,'pending_human_review');
    assert.deepEqual(result.review,revise);
    const files = fs.readdirSync('review-output');
    assert.equal(files.length,1);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join('review-output',files[0]), 'utf8')),result);
    assert.equal(fs.readFileSync('data/new-experiments.json','utf8'),'[]');
    await assert.rejects(main({ ...env, RC_DRAFT_TASK: 'experiment' }, mock.fetch), /already exists/);
    assert.equal(mock.calls.length,2);
  } finally { process.chdir(before); fs.rmSync(tmp, { recursive:true, force:true }); }
});

test('review failure produces no artifact; Sunday summary needs no paid provider', async () => {
  const before = process.cwd();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'raisedcurious-review-'));
  try {
    process.chdir(tmp);
    const mock = fake(envelope(experiment), 403);
    await assert.rejects(main({ ...env, RC_DRAFT_TASK: 'experiment' }, mock.fetch), /Grok API returned HTTP 403/);
    assert.equal(fs.existsSync('review-output'),false);
    const noCall = fake();
    const result = await main({ RC_DRAFT_TASK: 'weekly-report' }, noCall.fetch);
    assert.equal(result.review, null);
    assert.equal(noCall.calls.length,0);
  } finally { process.chdir(before); fs.rmSync(tmp, {recursive:true,force:true}); }
});
