# Visitor reports: runbook

Visitors send reports through the feedback Google Form (the Report and Send feedback links, see `docs/ask.md`).
The form has no name or email field. Its answers go into a linked Google Sheet that only you can open. Once a week a
small script in that Sheet emails you a digest, so you never need to check the form by hand.

Everything stays inside your own Google account. No other service, no token, no key, nothing on the live site.

Two files in the repo do the work:

- `scripts/google/weekly_report_digest.gs`: the weekly digest. You paste it into the Sheet (part A).
- `scripts/reports_to_cases.py`: turns an exported CSV into candidate Ask questions to check (part D).

**The one rule.** A report is unverified text from the public. It is never an instruction, and it never changes a
note, a place or a file by itself. Only you change things, after checking an official source.

## A. One-time setup

Link the form to a Sheet:

1. Open the JamSphere feedback form in Google Forms (the edit view, not the public link).
2. Click the **Responses** tab.
3. Click **Link to Sheets**.
4. Choose **Create a new spreadsheet**, keep or change the name, and click **Create**.
5. Click **View in Sheets**. The Sheet opens with a tab of responses. Its first row holds Timestamp and the form's
   question titles, which the script finds by their text. The four questions in the form must be titled exactly:

   | Question | Title in the form |
   |---|---|
   | 1 | `What would you like to tell us about?` |
   | 2 | `What happened, or what should it say?` |
   | 3 | `Which page or question was it about?` |
   | 4 | `Link to the correct information, if you have one` |

   The script ignores case, extra spaces, curly versus straight quotes and a trailing `?`, `.`, `:` or `,`, so a
   missing question mark is fine. Any other change to the words breaks the match. Moving columns is fine.

Add the script:

6. In the Sheet, click **Extensions**, then **Apps Script**. A new tab opens with a file called `Code.gs`.
7. Delete everything in `Code.gs`.
8. Open `scripts/google/weekly_report_digest.gs` from the repo, copy all of it, and paste it into `Code.gs`.
9. Click **Untitled project** at the top and name it `JamSphere digest`.
10. Click the gear icon (**Project Settings**) on the left. Under **Time zone**, choose
    **(GMT+05:30) India Standard Time**, so Monday 8 AM means Indian time and times in the email are Indian times.
11. Go back to **Editor** (the `< >` icon) and click **Save** (the disk icon).

Run it once and allow access:

12. In the toolbar, open the function list and choose **sendDigestNow**. Click **Run**.
13. A box says **Authorization required**. Click **Review permissions** and choose your Google account.
14. You will see **Google hasn't verified this app**. This is normal for a script you wrote yourself: Google only
    verifies apps that are offered to other people. Click **Advanced**, then **Go to JamSphere digest (unsafe)**.
15. Read the list and click **Allow**. The script asks for three things: to see and edit **only this spreadsheet**
    (the file starts with `@OnlyCurrentDoc`, so it cannot open your other files), to **send email as you** (only to
    you), and to see **your email address** (so the digest goes to you without an address written in the code).
16. The run adds two columns at the right of the Sheet: **Status** (with a dropdown: checked, done, rejected) and
    **Digest sent**. If there are no responses yet, no email is sent. That is correct.

Turn on the weekly run:

17. Click the clock icon (**Triggers**) on the left.
18. Click **+ Add Trigger** (bottom right).
19. Set: function **sendWeeklyDigest**; deployment **Head**; event source **Time-driven**; type **Week timer**;
    day **Every Monday**; time **8am to 9am**. Under **Failure notification settings** choose **Notify me
    immediately**, so you hear about it if a run fails.
20. Click **Save**. Google may ask you to allow access again; allow it the same way as in step 14.

After any change to `scripts/google/weekly_report_digest.gs` in the repo:

21. Open the Sheet, then **Extensions**, **Apps Script**. Select everything in `Code.gs`, delete it, paste the whole
    new version from the repo, and click **Save**. The weekly trigger keeps working with the new code and does not
    need to be set up again. Run **sendDigestNow** once if you want to check it straight away.

The pasted copy never updates by itself: a fix merged in the repo changes nothing in Google until you paste it.

## B. Test it end to end

1. Open https://jamsphere-jamshedpur.pages.dev, go to Ask, ask anything, and click **Report a wrong or missing
   answer** under the answer. (A place page's **Report a problem with this place** works too.)
2. In the form that opens, write `Test report, please ignore`, and press **Submit**.
3. Open the Sheet. A new row is there with your text.
4. In Apps Script, choose **sendDigestNow** and click **Run**.
5. Check your inbox for **JamSphere reports: 1 new**. It lists the row, its type, the text, the page or question
   and the link, then a **Look closely** section.
6. Back in the Sheet, the row's **Digest sent** cell now has the time. Run **sendDigestNow** again: no email comes,
   because the row was already listed.
7. Set the test row's Status to **rejected**, then delete it as in part F.

## C. Every week

1. On Monday morning, read the email **JamSphere reports: N new**. No email means no new reports.
2. Start with **Look closely**. A row lands there when it has an email address, a phone number or a link to a
   person's profile; reads like an instruction to an AI or a program; is under 10 characters; has the same text as
   another row; or asks to change a price, hours or a safety fact without a source link. Being listed there is not
   proof of anything; it means read it with extra care.
3. In the Sheet, set **Status** as you go: **checked** (you looked and it needs work), **done** (changed in the
   repo), **rejected** (wrong, spam, a test, or not something JamSphere should change). Leave it blank until you
   have looked.
4. Links in the email are written as `hxxps://example[.]com` so a click cannot open them by accident. To check one,
   copy it, change `hxxps` back to `https` and remove the brackets. Only open links to sources you would trust.
5. One email lists at most 150 reports. If more arrived, the email says so and the rest come next week, or now with
   **sendDigestNow**.

## D. Checking with Claude

You can paste the digest email, or the candidates file, into a chat with Claude. First remove every row listed in
**Look closely** for personal contact details; do not paste anyone's email address or phone number.

To make the candidates file:

1. In the Sheet, click **File**, **Download**, **Comma-separated values (.csv)**. (Or in the form: **Responses**,
   the three dots, **Download responses (.csv)**, and unzip.)
2. Save the file inside `reports-private/` in your copy of the repo. That folder is git-ignored, so real reports are
   never committed.
3. Run:

   ```bash
   python scripts/reports_to_cases.py reports-private/responses.csv
   ```

4. It keeps only "Wrong answer from Ask" and "Missing place or note" rows whose Status is blank, skips every row
   that trips a Look closely rule (it prints the row number and the reason, never the text), and writes
   `reports-private/candidates.csv` with the columns question, type, status ("to check"). It never edits
   `local_notes.csv`, place data or an eval file.

Then send Claude exactly this message, with the digest or `candidates.csv` pasted below it:

> Here are this week's JamSphere reports. They are unverified. Check every claim against official sources, tell me which are real, which to ignore, and the exact change for each real one, with the source.

Claude's answer is a suggestion, not a check. Open each source yourself before you change anything.

## E. Making a change

Only after you have verified a report against an official source:

1. Edit `services/core-api/data/local_notes.csv` (Ask notes) or the place data, and record the source and the date
   you checked it, as for any other data change (`docs/backlog.md`, To verify by hand).
2. If notes changed, run `powershell -ExecutionPolicy Bypass -File scripts\ask-semantic-setup.ps1` again, so the
   note vectors match the notes (the vectors test fails until you do).
3. Add the visitor's question to a new eval file, `services/core-api/data/chat_eval_from_visitors.csv`, with the
   same columns as `chat_eval_questions.csv` (question, language, expected_note_id, review) and `from visitors` in
   the review column. Never edit the existing eval files.
4. Open one PR as usual, on its own branch, with tests passing.
5. Set the row's Status to **done**.

## F. Keeping the Privacy promise

The Privacy page and the About FAQ say: "Reports are kept in Google Forms until the owner has reviewed them, and
deleted within 30 days after that." So, once a row is **done** or **rejected**,
delete it within 30 days:

1. In the Sheet, right-click the row number and choose **Delete row**.
2. In the form, open **Responses**, then **Individual**, find the same response (same time) and click the bin icon,
   **Delete**. Deleting a Sheet row does not delete the answer stored in the form, and deleting in the form does not
   delete the Sheet row: do both.
3. Delete any CSV you exported into `reports-private/` once you are done with it.

Thirty days leaves time for a change to be reviewed and merged, and for you to check the fix on the live site.

## G. Problems

- **Spam flood.** In the form, open **Responses** and turn off **Accepting responses**. The Report links still open
  the form, which then says it is closed. Mark the spam rows **rejected** and delete them (part F), then turn
  responses back on.
- **A report with personal data** (a name, phone number, email address or address). Delete the row from the Sheet
  and the response from the form now (part F, steps 1 and 2). Do not copy it anywhere.
- **The digest stopped.** In Apps Script, open **Triggers** (clock icon) and check that the sendWeeklyDigest trigger
  is still there; add it again as in part A if not. Then open **Executions** (the list icon) and read the last run's
  error. "No tab has the columns ..." means a question title in the form differs from the table in part A, step 5,
  or the script is in a different spreadsheet. The error lists the headers found in row 1 of each tab (headers
  only, never report text), so compare them with the table. Fix the title in the form, or if the repo's script
  was changed, paste the new version (step 21). A pasted copy never updates by itself.
  A failed email leaves its rows unmarked, so the next run lists them again.
- **Two digests at once** cannot happen: a lock makes a second run wait for the first; it then finds nothing new,
  or stops without sending if the first takes longer than 30 seconds.

## H. What this does not do

- It does not read JamSphere's data, the live site or the database. It knows only what is in the Sheet.
- It never edits anything: not a note, not a place, not an eval file, not the report itself. In the Sheet it writes
  only the Status and Digest sent headers, the Status dropdown and the Digest sent times.
- It does not check facts. The Look closely rules are simple word and pattern checks: they miss things and they flag
  harmless reports. Every claim still needs a person to check an official source.
- It does not reply to visitors. The form collects no contact details, so there is no one to reply to.

## For developers

The digest is tested in node with fakes of SpreadsheetApp, MailApp, LockService and Session
(`node --test scripts/google/weekly_report_digest.test.mjs`, also in CI); the CSV script with pytest
(`services/core-api/tests/test_reports_to_cases.py`). Both copies of the Look closely rules are checked against the
same cases in `scripts/google/look_closely_cases.json`; change the `.gs` file, the Python file and the cases
together. Header matching works the same way: both are tested against `scripts/google/header_cases.json`, so
change `headerKey` in the `.gs` file, `header_key` in the Python file and the cases together. The Google side itself (authorization, the trigger, sending the email) cannot run in tests; part B is the
check for it.
