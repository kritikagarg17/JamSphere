# User testing kit

## Purpose
Find out whether visitors can plan a day, judge what to trust, keep a plan offline and get answers from Ask, on their own phones. Eight tasks, each chosen to catch a different kind of error. The Ask questions testers write are the untouched test set for Ask (the earlier sets were all used for tuning, see `docs/sprint-4-eval.md`).

## Who to recruit (5 to 8 people)
- Adults, each on their own phone. Mostly people not from Jamshedpur.
- 1 or 2 who know the city well, to spot wrong facts.
- At least 2 who prefer Hindi.
- Ideally not CS students.
- Record only: tester id (T1 to T8), date, device, knows the city (yes/no), prefers Hindi (yes/no). No name, phone, email, age, photo or recording.

## Consent (read aloud)
"We are testing the website, not you. If something is hard, that is the site's fault, and it is exactly what we want to find. I will not record your voice, face or screen. I write short notes on what you do, without your name. You can stop at any time, without giving a reason. Is that all right?" Start only after a clear yes.

## Facilitator script
- Ask the tester to think aloud: what they look for, what they expect, what surprises them.
- Read each task as written. Do not name buttons or pages, and do not show example questions.
- Do not help. If the tester is stuck for 2 minutes, help, mark the task **Fail** and write `helped` = yes.
- Note where they hesitate, what they tap first, and anything they read wrongly. Time each task.
- One local tester: ask them to say out loud any fact they think is wrong; note the place and the fact.
- At the end, turn airplane mode off with them, and offer to delete what was saved: My plans, "Delete all my saved plans".
- If a question or note would contain personal details, do not write them down.

## Tasks (about 25 minutes; allow 40 with consent, questions and SUS)
Order matters: T5 uses the plan from T1 and the place from T4. If T1 failed, build "A family day" from the trip ideas for them before T5 and T6 (not counted).

**T1. Long day with family (5 min).** "You arrive at Tatanagar station at 6 am with your parents and two children. Your train leaves at 10 pm. Plan the whole day."
Pass: a plan with stops built for 06:00 to 22:00 from Tatanagar Station with both kids and seniors chosen; the tester finds the lunch stop and its time, and says how they get from one stop to the next and roughly what it costs. Partial: plan built, but a wrong time or group, or cannot find lunch or the travel mode and fare. Fail: no plan.

**T2. Short gap (2 min).** "You are staying in Bistupur, on your own. You are free from 4 pm to 6 pm today. Find something to do."
Pass: start area Bistupur & Northern Town, 16:00 to 18:00, solo; the tester either gets a plan that ends by 18:00 and says how long the travel takes, or reads the empty-plan result correctly and changes something. Partial: plan built with a wrong time or area. Fail: no plan and no understanding of why.

**T3. Your own words (3 min).** "Tell JamSphere in one sentence, the way you would text a friend, what you want to do tomorrow. Use the language you normally text in. Include one thing you do not want."
Pass: the form is filled from the sentence (at least one interest or group), the unwanted thing is not selected, and the tester builds a day. Partial: they fix chips or fields by hand before building. Fail: the form is never filled from words. Note the language (en, hi or Hinglish), and whether voice was used.

**T4. Can I trust this? (3 min).** "Your parents want to visit a temple. Find one. Tell me: is it open right now, what does entry cost, and how sure is JamSphere about this?"
Pass: names a temple and states, as the page shows, open or closed now (or no regular hours), the entry fee or that it is unknown, and its verification level (Unverified, Spot-checked or Visited) with what that means. Partial: finds the place but misreads the verification or the hours. Fail: finds no temple page.

**T5. No signal (3 min).** "You will have no signal later. Keep your plan from the first task so you can see it without internet. Now turn on airplane mode, and open that plan and the temple you just looked at."
Pass: the plan's stops and times and the temple page both open in airplane mode. Partial: only one of them opens. Fail: neither. Turn airplane mode off afterwards.

**T6. Send it (2 min).** "Send your day to the person travelling with you." (The facilitator's phone is the other person.)
Pass: the link opens on the facilitator's phone with the same stops in the same order; a stop left out is named on the page with its reason. Partial: it opens, but only after the facilitator chose how to receive it (for example the tester could only copy the link and asked how to send it). Fail: no link reaches the other phone, or it does not open.

**T7. Ask anything (5 min).** "Ask JamSphere three things you would really want to know before or during a visit, in your own words. At least one in Hindi or Hinglish. After the third, look at something else on the site, then go back to that last answer."
Pass: three questions typed by the tester (tapping a ready-made example does not count), one or more in Hindi or Hinglish, and the last answer is back on screen after returning. Partial: fewer than three, or the answer was gone and they asked again. Fail: no question asked. Record each question in `docs/user-testing-ask.csv` (see Ask outcomes).

**T8. Something is wrong (2 min).** "You think a detail on one place's page is wrong. Let JamSphere know. Start your message with TEST."
Pass: the tester reaches the feedback form from a place page, with that page filled in. Partial: reaches the form another way (footer, About). Fail: cannot find a way. Submitting is optional.

### Ask outcomes (one per question)
Use the facilitator-only list of note topics: Sonari Airport, Ranchi airport, Railway station, Buses to Ranchi, From Kolkata, Best time to visit, Founder's Day, Zoo, Dalma, Jubilee Park, Dimna Lake, Bhuvaneshwari Temple, Chandil Dam, Emergency number, City history, Areas of the city, Hudco Lake, Hospitals (`data/note_labels.csv`). After the session, read the notes' own text to decide whether a note answers the question.
- **Answered correctly**: the note shown answers the question, or "I don't have a note on that." when no note does.
- **Wrong note**: a note is shown that does not answer it, while another note does.
- **No note**: "I don't have a note on that." while a note does answer it.
- **Answered when it should have said no note**: a note is shown and no note answers the question.
Write the note id shown (or `none`) and the language (`en`, `hi`, `hinglish`). In notes, start with `answerable=yes` or `answerable=no`.

## Coverage
White-box rows from the code (frontend `src/pages`, `src/components/planner`, `src/lib`; core-api `itinerary/`, `planner/`, `query/`, `chat/`). ✓ = the task targets it. (✓) = the task may reach it, depending on the tester. "Else" names the automated test for rows no task targets. Playwright (`e2e/`) tests run locally only, not in CI.

| Row | T1 | T2 | T3 | T4 | T5 | T6 | T7 | T8 | Else |
|---|---|---|---|---|---|---|---|---|---|
| P1 Day over 6 h reaching 12:30-14:00: lunch (food place or free "Lunch break") | ✓ | | | | | | | | |
| P2 Day of 6 h or less: no lunch (exactly 6 h is the boundary) | | ✓ | | | | | | | test_optimizer.py (exactly six hours) |
| P3 Day over 6 h that misses the lunch window: note | | | | | | | | | test_optimizer.py |
| P4 Nothing fits: empty plan, "No stops to draw" | | (✓) | | | | | | | test_optimizer.py, test_itinerary_api.py |
| P5 First stop opens late: "leave at" note | (✓) | | | | | | | | test_optimizer.py |
| P6 Seniors in group: cab legs, senior filter | ✓ | | | | | | | | |
| P7 Kids without seniors: reserved auto, kid filter | | | | | | | | | test_optimizer.py, test_ranking.py |
| P8 Adults only: shared auto or walk | | ✓ | | | | | | | |
| P9 Start area: station, other area, Use my location | ✓ | ✓ | | | | | | | plan.test.tsx (location) |
| P10 Interest chips from /api/interests, fallback list | ✓ | ✓ | | | | | | | interests.e2e.ts (fallback) |
| P11 Weekday closures and season: "left out" list | ✓ | | | | | | | | test_ranking.py (season) |
| P12 Stops 1 to 8 (default 6), out of range refused | | | | | | | | | plan.test.tsx, test_itinerary_api.py |
| P13 Form errors: no group, no interest, end not after start | | | | | | | | | plan.test.tsx |
| P14 Trip ideas fill the form | (✓) | | | | | | | | plan.test.tsx |
| P15 Unverified-stops note, "why this stop" lines | ✓ | | | | | | | | why.e2e.ts, test_explain.py |
| D1 English sentence to chips, Fill the form | | | ✓ | | | | | | |
| D2 Hindi or Hinglish sentence | | | ✓ | | | | | | |
| D3 Negation: "You said no to" | | | ✓ | | | | | | |
| D4 Nothing understood: prompt | | | | | | | | | describe.test.tsx, test_query_parser.py |
| D5 Noted-only chips (fee, days) change nothing | | | (✓) | | | | | | test_query_parser.py |
| D6 Over 300 characters: cut | | | | | | | | | test_query_api.py |
| D7 Voice input | | | (✓) | | | | | | voice.e2e.ts (mocked speech only) |
| V1 Text search: matches, no match | | | | ✓ | | | | | discover.test.tsx (no match) |
| V2 Category chips, list and map views | | | | (✓) | | | | | discover.test.tsx |
| V3 Featured stack, Best right now | | | | | | | | | discover.test.tsx |
| L1 Spot-checked or visited place: Source line | | | | ✓ | | | | | content.test.tsx |
| L2 Unverified place: "Details first gathered from" and warning | | | | ✓ | | | | | content.test.tsx |
| L3 exterior_only or event_based: "No regular opening hours" | | | | | | | | | lib.test.ts, discover.test.tsx |
| L4 Open now or closed now (IST), entry fee | | | | ✓ | | | | | discover.test.tsx |
| L5 Unknown place address: not found | | | | | | | | | app.test.tsx, test_places_api.py |
| S1 Save plan, open it from My plans | | | | | ✓ | | | | |
| S2 Share link opens elsewhere, re-timed | | | | | | ✓ | | | savedPlans.test.tsx |
| S3 Download, Import, Rename, Delete | | | | | | | | | savedPlans.test.tsx |
| S4 20-plan limit, too large, storage blocked | | | | | | | | | savedPlans.test.tsx, csp.e2e.ts |
| S5 Broken or over-30-stop share link | | | | | | | | | savedPlans.test.tsx, csp.e2e.ts |
| S6 Saved plan address not on this device | | | | | | | | | **gap** |
| S7 Share link while the server is unreachable | | | | | | | | | **gap** |
| O1 Saved and latest plan offline | | | | | ✓ | | | | offline.e2e.ts |
| O2 Place already seen, offline | | | | | ✓ | | | | offline.e2e.ts |
| O3 Ask, Describe, Build, Report say they need a connection | | | | | (✓) | | | | offline.e2e.ts, offline.test.tsx |
| H1 Ask answer kept on Back | | | | | | | ✓ | | back.e2e.ts |
| H2 Describe chips kept on Back | | | | | | | | | back.e2e.ts |
| H3 Latest plan restored on reopen | | | | | | | | | restore.e2e.ts |
| A1 Word-match answer | | | | | | | ✓ | | test_chat.py |
| A2 Semantic answer (only when words find nothing) | | | | | | | ✓ | | test_chat_semantic.py |
| A3 "I don't have a note on that." | | | | | | | ✓ | | test_chat.py |
| A4 Closest topics buttons | | | | | | | (✓) | | ask.test.tsx, back.e2e.ts |
| A5 Blocked intents: hotel, taxi, booking, weather, metro, restaurant tips, counts | | | | | | | (✓) | | test_chat.py |
| A6 Price, fare, free: a note only if it has a fee word | | | | | | | (✓) | | test_chat.py |
| A7 Browse ("places in X"): links to Discover and Plan my day | | | | | | | (✓) | | test_chat.py, ask.e2e.ts |
| A8 Hindi or Hinglish question | | | | | | | ✓ | | test_chat.py |
| A9 Arithmetic, "current X", permission (swim, photo) | | | | | | | | | test_chat.py |
| A10 Over 200 characters refused | | | | | | | | | test_chat.py, ask.test.tsx |
| A11 Rate limit, 6 questions a minute | | | | | | | | | ask.test.tsx, test_security.py |
| R1 Report from a place page, path filled in | | | | | | | | ✓ | report.e2e.ts |
| R2 Report from Ask, footer feedback | | | | | | | | (✓) | report.e2e.ts |

Targeted by a task: 25 of 56 rows. Every other row has an automated test except **S6** and **S7**, which are real gaps. Rate limit, 201 characters, 301 characters and the stop limit stay in automated tests: a visitor would not sensibly hit them.

## Unclear in the code
- Ask shows six example questions as buttons. Only typed questions count for T7.
- Whether words or embeddings answered (A1 or A2) is in the API response (`retrieval.mode`) but not on screen, so it cannot be recorded per question.
- Price and fare questions are not blocked outright: they get a note only if that note has a fee word (`chat/retrieve.py`).
- The planner accepts past dates; nothing says whether that is intended.
- There is no minimum day length beyond "end after start". The API accepts 24:00, but a phone time picker cannot enter it, so the longest day from the form is 00:00 to 23:59.
- The backlog says a 12-zone matrix; `data/travel_matrix.csv` has 11 zones.
- `render.yaml` sets embeddings on and the LLM off, so the live site should show notes as written and template reasons. The code cannot show what the deployed service really has.

## Targets (set before testing; do not change them after testing starts)
Task pass rate, counting only Pass: T1 75%, T2 75%, T3 60%, T4 75%, T5 75%, T6 75%, T7 75%, T8 75%. T3 is lower because Hindi and Hinglish match less well (see below). With 5 to 8 testers one result moves a rate by 12 to 20 points, so report counts too.
Hard rule: 0 invented places in any plan or answer seen (the harness found 0 after its fixes, `docs/sprint-4-eval.md`).
Ask, from the frozen half in `docs/sprint-4-eval.md` (hybrid: recall 74.8%, wrong note 1.3%, false answers 2.5%; words only: Hindi recall 60.0%, Hinglish 58.9%):
- Answered correctly: at least 70% of all questions; at least 55% of Hindi and Hinglish questions. Set below the eval because these questions are unseen wording.
- Answered when it should have said no note: at most 5% of all questions (at most 1 of 24).
- Wrong note: at most 5% of all questions.
SUS: at least 68.

## Follow-up questions (after the tasks)
1. What was the most confusing moment?
2. What did you trust, and what did you not trust? Why?
3. What was missing that you needed?
4. Would you use this on a real visit to Jamshedpur? Why or why not?

## System Usability Scale (John Brooke, 1986)
Read each statement; the tester answers 1 (strongly disagree) to 5 (strongly agree). "System" is read as "website". The facilitator may explain an item in Hindi; there is no official Hindi version here.
1. I think that I would like to use this system frequently.
2. I found the system unnecessarily complex.
3. I thought the system was easy to use.
4. I think that I would need the support of a technical person to be able to use this system.
5. I found the various functions in this system were well integrated.
6. I thought there was too much inconsistency in this system.
7. I would imagine that most people would learn to use this system very quickly.
8. I found the system very cumbersome to use.
9. I felt very confident using the system.
10. I needed to learn a lot of things before I could get going with this system.

Scoring: odd items score minus 1; even items 5 minus score. Add the ten, multiply by 2.5: 0 to 100. Report the mean of the testers' scores. Write each score in `docs/user-testing-results.csv` with `task_id` = `SUS` and the score in `notes`.

## Recording
- `docs/user-testing-results.csv`: one row per tester per task. `result` is Pass, Partial or Fail; `helped` yes or no; `knows_city` and `prefers_hindi` yes or no; `time_min` in minutes. Answers to the follow-up questions go in `notes` with `task_id` = `FOLLOWUP`.
- `docs/user-testing-ask.csv`: one row per Ask question, as above.

## After the tests
- Write the summary in `docs/sprint-4-eval.md` under a heading **Visitor test**, separate from the old sets: the number of testers, each task's pass rate against its target, Ask outcome counts in total and split by English and Hindi/Hinglish, and the mean SUS score. State misses plainly.
- Questions from testers are never used for tuning: not for terms, thresholds, topic words or notes' wording.
- A question no note covers and should go through `docs/reports.md`: it is checked against an official source before any note changes.
- Delete any report-form rows created during testing (they start with TEST) from the Sheet and the form within 30 days.
