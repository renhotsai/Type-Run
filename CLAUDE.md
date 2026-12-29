# Working in this repo

## Pull request review

Every pull request is reviewed on GitHub by the `Claude PR review` workflow
(`.github/workflows/claude-review.yml`), so the review stays on the PR as a record.

- Don't run `/code-review` or the pr-review-gate skill before opening or merging a PR here.
  Open the PR and let the workflow review it.
- The review is one English comment per head commit, with findings under Must fix,
  Should fix and Nice to have, QA steps, and a verdict (Ready to merge or Changes
  requested). Fix the Must fix items with new commits on the PR. Each new head commit
  is reviewed again; the `claude-reviewed` label shows that the current head has a review.
- Jeremy merges every PR himself. Don't merge, and don't approve.
