#!/usr/bin/env node
/**
 * RaisedCurious.com — Nightly Content Generator
 * Runs at 1am ET via GitHub Actions
 * Produces a review-only artifact. Never changes site data or publishes.
 */

const { createProviders, validateDraft } = require('./draft-providers');
const fs = require('fs');
const path = require('path');


const now = new Date();
const local = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
}).formatToParts(now);
const datePart = type => local.find(part => part.type === type).value;
const TODAY = [datePart('year'), datePart('month'), datePart('day')].join('-');
const DAY = new Date(TODAY + 'T12:00:00Z').getUTCDay();
const month = Number(datePart('month'));
const SEASON = month >= 3 && month <= 5 ? 'spring'
  : month >= 6 && month <= 8 ? 'summer'
  : month >= 9 && month <= 11 ? 'fall' : 'winter';

function isRecent(record) {
  const date = Date.parse(record?.dateAdded || record?.dateGenerated || '');
  return Number.isFinite(date) && date <= now.getTime() &&
    date >= now.getTime() - 7 * 24 * 60 * 60 * 1000;
}

function log(msg) {
  console.log(msg);
}

let providers;
async function generate(systemPrompt, userPrompt) {
  return providers.draft(systemPrompt, userPrompt);
}

// ── MONDAY: New experiment ────────────────────────────────────────────────────
async function generateExperiment() {
  log('Generating new experiment...');
  const raw = await generate(
    `You generate science experiment content for raisedcurious.com, a family science website. Output ONLY valid JSON matching the schema exactly. No markdown, no commentary.`,
    `Generate a new, creative science experiment that is NOT one of the classic 250 already on the site. Pick a tier randomly (Beginner, Explorer, or Scientist).

Return ONLY this JSON:
{
  "id": "auto-${TODAY}",
  "name": "Experiment name",
  "tier": "Beginner|Explorer|Scientist",
  "cat": "Chemistry|Physics|Biology|Earth Science|Engineering|Math & Patterns",
  "materials": "comma-separated materials list",
  "steps": ["step 1", "step 2", "step 3", "step 4"],
  "why": "2-3 sentence clear scientific explanation",
  "safety": "safety note or empty string",
  "next": "Try This Next extension idea"
}`
  );
  return raw;
}

// ── TUESDAY: Weekend checklist ────────────────────────────────────────────────
async function generateWeekendList() {
  log('Generating weekend checklist...');
  const raw = await generate(
    `You generate weekend activity content for raisedcurious.com. Output ONLY valid JSON. No markdown, no commentary.`,
    `Generate a new weekend activity checklist for ${SEASON}. Make it specific, practical, and genuinely interesting. Not generic.

Return ONLY this JSON:
{
  "title": "Catchy list title",
  "season": "${SEASON}",
  "intro": "2-3 sentences setting up the list",
  "items": [
    {"t": "Activity title", "s": "Specific how-to tip"},
    {"t": "Activity title", "s": "Specific how-to tip"},
    {"t": "Activity title", "s": "Specific how-to tip"},
    {"t": "Activity title", "s": "Specific how-to tip"},
    {"t": "Activity title", "s": "Specific how-to tip"},
    {"t": "Activity title", "s": "Specific how-to tip"},
    {"t": "Activity title", "s": "Specific how-to tip"},
    {"t": "Activity title", "s": "Specific how-to tip"},
    {"t": "Activity title", "s": "Specific how-to tip"},
    {"t": "Activity title", "s": "Specific how-to tip"}
  ],
  "tags": ["Ages X-Y", "Duration", "Indoor/Outdoor"]
}`
  );
  return raw;
}

// ── WEDNESDAY: Social posts ───────────────────────────────────────────────────
async function generateSocialPosts() {
  log('Generating social posts...');

  // Read this week's new content to reference
  let weekContent = 'science experiments for families';
  try {
    const expPath = path.join('data', 'new-experiments.json');
    if (fs.existsSync(expPath)) {
      const exps = JSON.parse(fs.readFileSync(expPath, 'utf8'));
      const latest = exps.filter(isRecent).at(-1);
      if (latest) weekContent = `${latest.name} — ${latest.why}`;
    }
  } catch(e) {}

  const raw = await generate(
    `You write social media content for raisedcurious.com, a family science/activity website. Tone: confident, warm, direct. Not salesy, not preachy. No hashtag spam. Output ONLY valid JSON.`,
    `Write social content inspired by this week's theme: "${weekContent}" for the ${SEASON} season.

Return ONLY this JSON:
{
  "instagram": [
    {"caption": "Post 1 caption (2-4 sentences, ends with a question to drive comments)", "hashtags": "#science #kidsactivities #homeschool #raisedcurious"},
    {"caption": "Post 2 caption (experiment or activity tip, specific and useful)", "hashtags": "#familyscience #weekendactivities #scienceforkids"},
    {"caption": "Post 3 caption (inspiring/thoughtful, about curiosity or learning)", "hashtags": "#parentingtips #raisecuriousnkids #familytime"}
  ],
  "pinterest": [
    {"title": "Pin title (SEO-friendly, describes the content)", "description": "2-3 sentence pin description"},
    {"title": "Pin title", "description": "2-3 sentence pin description"}
  ],
  "twitter": [
    {"text": "Tweet 1 (under 240 chars, punchy science fact or tip)"},
    {"text": "Tweet 2 (under 240 chars, weekend idea or experiment prompt)"}
  ]
}`
  );
  return raw;
}

// ── THURSDAY: Printable activity ─────────────────────────────────────────────
async function generatePrintable() {
  log('Generating printable activity...');
  const raw = await generate(
    `You write printable activity content for raisedcurious.com. Output ONLY valid JSON. No markdown.`,
    `Generate a printable activity for ${SEASON}. Could be a scavenger hunt, word search, crossword, activity sheet, observation log, or checklist. Be specific and genuinely useful.

Return ONLY this JSON:
{
  "type": "Scavenger Hunt|Word Search|Activity Sheet|Observation Log|Checklist",
  "title": "Printable title",
  "ageRange": "Ages X-Y",
  "season": "${SEASON}",
  "timeNeeded": "time estimate",
  "description": "2-3 sentence description of what the printable contains",
  "content": {
    "instructions": "Brief instructions for the activity",
    "items": ["item 1", "item 2", "item 3", "item 4", "item 5", "item 6", "item 7", "item 8", "item 9", "item 10"]
  }
}`
  );
  return raw;
}

// ── FRIDAY: Newsletter draft ──────────────────────────────────────────────────
async function generateNewsletter() {
  log('Generating newsletter draft...');

  let weekSummary = '';
  try {
    const paths = ['data/new-experiments.json','data/new-weekend-lists.json','data/new-printables.json'];
    paths.forEach(p => {
      if (fs.existsSync(p)) {
        const items = JSON.parse(fs.readFileSync(p, 'utf8'));
        const latest = items.filter(isRecent).at(-1);
        if (latest) weekSummary += `\n- ${latest.title || latest.name || 'New content'}`;
      }
    });
  } catch(e) {}

  const raw = await generate(
    `You write a weekly email newsletter for raisedcurious.com. Voice: warm, smart, direct. Like a message from a thoughtful parent who reads a lot. Not corporate, not salesy. Output ONLY valid JSON.`,
    `Write this week's newsletter for ${SEASON}. This week's new content includes:${weekSummary || '\n- New experiment\n- Weekend checklist\n- Free printable'}

Return ONLY this JSON:
{
  "subject": "Email subject line (compelling, not clickbait)",
  "preview": "Preview text (shown before open, 90 chars max)",
  "greeting": "Opening line (1 sentence, conversational)",
  "intro": "2-3 sentences setting up the week",
  "sections": [
    {"emoji": "🧪", "heading": "This week in The Lab", "body": "2-3 sentences about the new experiment"},
    {"emoji": "📋", "heading": "Weekend idea", "body": "2-3 sentences about the weekend list"},
    {"emoji": "🖨️", "heading": "Free printable", "body": "1-2 sentences about the printable"},
    {"emoji": "💡", "heading": "Something to think about", "body": "A short observation or science fact relevant to the season. Not preachy."}
  ],
  "closing": "1-2 sentence warm sign-off"
}`
  );
  return raw;
}

// ── SATURDAY: Outside guide ───────────────────────────────────────────────────
async function generateOutsideGuide() {
  log('Generating outside guide...');
  const raw = await generate(
    `You write outdoor nature content for raisedcurious.com. Specific, scientifically accurate, genuinely useful for families. Output ONLY valid JSON.`,
    `Generate an outdoor activity guide for ${SEASON}. Should involve observation, science, or a specific outdoor challenge.

Return ONLY this JSON:
{
  "title": "Guide title",
  "season": "${SEASON}",
  "label": "Season + context (e.g. 'Spring · Outdoors')",
  "ageRange": "Ages X+",
  "timeNeeded": "duration estimate",
  "location": "where to do it",
  "intro": "2-3 sentences. Why this is interesting right now.",
  "items": [
    {"t": "Activity or observation", "s": "Specific tip or detail"},
    {"t": "Activity or observation", "s": "Specific tip or detail"},
    {"t": "Activity or observation", "s": "Specific tip or detail"},
    {"t": "Activity or observation", "s": "Specific tip or detail"},
    {"t": "Activity or observation", "s": "Specific tip or detail"},
    {"t": "Activity or observation", "s": "Specific tip or detail"},
    {"t": "Activity or observation", "s": "Specific tip or detail"},
    {"t": "Activity or observation", "s": "Specific tip or detail"}
  ]
}`
  );
  return raw;
}

// ── SUNDAY: Weekly report ─────────────────────────────────────────────────────
async function generateWeeklyReport() {
  log('Generating weekly report...');
  const dataFiles = ['new-experiments.json','new-weekend-lists.json','new-printables.json','newsletters.json','new-outside-guides.json','social-posts.json'];
  const report = {
    weekEnding: TODAY,
    season: SEASON,
    generated: {}
  };
  dataFiles.forEach(f => {
    const p = path.join('data', f);
    if (fs.existsSync(p)) {
      const items = JSON.parse(fs.readFileSync(p, 'utf8'));
      const thisWeek = items.filter(i => {
        const d = new Date(i.dateAdded || i.dateGenerated || '');
        const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        return d > weekAgo;
      });
      report.generated[f] = thisWeek.length;
    }
  });
  return report;
}

const calendar = ['weekly-report', 'experiment', 'weekend', 'social', 'printable', 'newsletter', 'outside'];
const jobs = {
  'weekly-report': generateWeeklyReport,
  experiment: generateExperiment,
  weekend: generateWeekendList,
  social: generateSocialPosts,
  printable: generatePrintable,
  newsletter: generateNewsletter,
  outside: generateOutsideGuide
};

async function main(env = process.env, fetchImpl = globalThis.fetch) {
  const requested = env.RC_DRAFT_TASK || 'auto';
  const task = requested === 'auto' ? calendar[DAY] : requested;
  if (!Object.hasOwn(jobs, task)) throw new Error('Unrecognized draft task');
  const outDir = path.resolve('review-output');
  const file = path.join(outDir, TODAY + '-' + task + '.json');
  if (fs.existsSync(file)) throw new Error('Draft already exists: move it out of review-output before regenerating');
  if (task !== 'weekly-report') providers = createProviders(env, fetchImpl);
  const draft = await jobs[task]();
  if (task !== 'weekly-report') validateDraft(task, draft);
  const review = task === 'weekly-report' ? null : await providers.review(task, draft);
  const result = { date: TODAY, task, status: 'pending_human_review', draft, review };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  log('Created a review-only file: ' + path.basename(file));
  return result;
}

if (require.main === module) {
  main().catch(error => {
    console.error('Draft run stopped: ' + error.message);
    process.exitCode = 1;
  });
}
module.exports = { main };
