# How to ask

A short guide for working with Claude Code on this project.

## Before you press Enter

For anything that isn't tiny, answer four questions:

1. **Goal:** what do I want, and why?
2. **Context:** where does it happen, and what did I already see or try? Add a screenshot if it helps.
3. **Limits:** what must not change?
4. **Done when:** what can I check to know it works?

**Before:** "New games take too long to appear, get the agents on it."

**After:** "New games take too long to appear. I play in the iPhone app and review in Safari. No extra steps for me.
Done when a finished game shows up within 1 minute. Tell me the plan first."

## What to say

| Situation               | Say                                               |
| ----------------------- | ------------------------------------------------- |
| The idea is vague       | "Interview me before you plan anything."          |
| The change is big       | "Plan only, wait for my OK."                      |
| The fix is small        | "Just fix X."                                     |
| Something is broken     | "Find the cause and prove it before fixing it."   |
| I have to pick a design | "Describe 3 options in words before drawing any." |
| Claude says it is done  | "Show me the proof."                              |
| I said this before      | "Make this a rule", or "make this a skill".       |
| The task is finished    | `/wrap-up`, merge, then `/clear`                  |

## The flow

**Ask → plan → build → `/wrap-up` → merge → `/clear`.** Small fixes skip the plan.

## Spending fewer tokens

- One task per chat. Every step reads the whole chat again, so long chats cost more.
- Put the details in the first message. If two corrections in a row fail, `/clear` and write a better prompt.
- Ask for a result, not for a team. An agent is worth it for a big search or a review, where only the conclusion matters.
- `/model sonnet` for simple work, Opus for hard problems.
- `/context` shows what fills the chat, `/usage` how much of the plan is left.

## Rule, skill, agent or automatic check?

| I want…                                      | Ask for                               |
| -------------------------------------------- | ------------------------------------- |
| Claude to always know something              | a rule in `CLAUDE.md`                 |
| to stop retyping the same steps              | a skill                               |
| a big job done apart, with only a conclusion | an agent                              |
| something checked on every push              | a GitHub Action (`.github/workflows`) |

Francisco says which one; Claude writes the file.
