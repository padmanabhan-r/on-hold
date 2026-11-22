---
inclusion: always
---
# Workflow

## Specs
- Features come from specs: requirements, then design, then tasks.
- Three specs are planned: `call-engine`, `menu-map`, `pwa`. Don't start one until the user asks.
- Run spec tasks a few at a time, never all at once. Stop and report after each batch.
- When a fact about an outside service matters, read its current documentation instead of relying on memory, and give the link in the design.

## Spikes
- Quick experiments live in `spikes/` and are labelled throwaway.
- Product code never imports from `spikes/`.
- A spike records its measured result in `docs/runs.md`. `tech.md` and the other steering files change only after the user has reviewed the result and asked for the change.

## Commits
- The repository's first commit waits for the user's review of the foundations. After that, commit and push regularly.
- Commit after every completed spec task, after every spec phase, and after any other meaningful change. Push to `origin main` right after.
- Each commit is small and does one thing, with a short plain message in the imperative ("Add menu tree merge"). No co-author or tool trailers.
- Before each commit, run the tests that cover the change. Never commit with failing tests unless the message says so and why.
- Never commit secrets, `.env` files, real phone numbers, recordings of real people or large binaries. Read the staged diff before committing.
- The `.kiro` directory is committed and never ignored. It is part of the submission.
