# Contact-page AI helper

The Contact page has two tabs: **AI helper** (default) and **Write to the team** (the contact form).

## What it answers
* Only questions about VIMORA: services, prices, ordering, deposit/payment, deadlines, results,
  accounts, policies, local (Qarapchi) services and how to reach the team.
* Knowledge is built from the live database on every question: active catalog with prices,
  published FAQ, published policies (terms, refund, service policy, AI notice, about), configured
  payment methods, local areas — plus a short list of fixed platform facts in `app/ai/support.py`.
* Private data is never part of the knowledge (e.g. the owner's pickup address), so it cannot leak.
* Off-topic questions (homework, maths, essays, general questions, other companies...) get a fixed
  answer: "I only answer questions about the VIMORA platform...". A message that is only a maths
  expression is refused without calling the model at all.
* Service cards and links in answers are filtered against the real catalog and an allow-list of pages.
* When a person should answer (concrete order problem, refund, partnership, unsure), the reply shows a
  "Write to the team" button that opens the form with the question already filled in.

## Setup (Admin → AI)
1. Add a provider (Anthropic or OpenAI) with your API key. The key is stored encrypted and is never shown again.
2. Add a model with purpose `support` (or `default`) and enter the provider's prices per million tokens
   so cost tracking and the daily budget work.
3. Turn AI on with the switch at the top of Admin → AI (`ai.enabled`). `ai.support_enabled` (default on) and
   `ai.support_daily_limit_per_ip` (default 40, doubled for signed-in users) control the helper.

Without AI configured the helper still works in a basic mode: it answers from the FAQ when a question
matches and otherwise suggests writing to the team.
