# Raised-Curious
Foundation for a curious childhood

## Reviewed content drafts

ChatGPT (OpenAI API) drafts the content. Grok (xAI API) independently flags things to verify or revise. The workflow creates a dated GitHub Actions artifact, not a commit, website publication, social post, or email send. Every draft needs human approval even if Grok returns `pass`. Existing site content and Sprint 001's recovered backlog are not part of this change.

The cadence stays Monday experiment, Tuesday weekend, Wednesday social, Thursday printable, Friday newsletter, Saturday outdoor guide, and Sunday local summary. A summary counts existing repository records and costs no API calls; it is not a check of either provider.

### Set up the workflow

1. Add `OPENAI_API_KEY` and `XAI_API_KEY` as GitHub Actions **repository secrets** in the repository settings. Do not paste keys in chat, issues, or committed files. The API accounts need their own billing; app subscriptions do not supply these GitHub credentials.
2. On **Actions → RaisedCurious reviewed drafts**, run one owner-triggered test on `main` with **experiment** (or another content type). Confirm both providers respond and the artifact is downloadable. On missing keys, malformed data, API errors, or an invalid review, the job fails without creating an artifact.
3. After a successful manual run and approval of recurring API usage, set the nonsecret repository variable `RC_SCHEDULED_DRAFTS=true` to turn the daily schedule on. Delete that variable or set it to another value to pause the schedule. Optional nonsecret `RC_OPENAI_MODEL` and `RC_XAI_MODEL` override the defaults. The workflow is read-only and never uses a push token.

### Site maintenance

The comment-triggered `@claude` workflow is retired. Bring a specific issue or proposed change to ChatGPT/Codex to prepare a branch and tests. Use Grok for an independent review of the proposed change, not as an unattended issue-comment bot. Merge or publish only after the owner approves. No new workflow writes to main.

Run the mock provider and workflow tests locally with `npm test`. No API keys are needed for tests.
