# Changelog

## 2.6.0 (2027-01-01)

- **Templates sit beside the brief.** Choose one of the six looks, a colour, a background and a logo, and the brief on the screen changes at once. On phones they open from the bottom. The separate step before printing is gone.
- **Export as PDF** is one button at the far right and goes straight to the print window.
- **Add deliverable and Add section** are smaller, centred buttons where the new part will appear. Add section now sits just above the approvals.
- **Shorter walkthroughs:** one step for Paste, two for Check, three for Ask, one for the reply, one for the call sheet and two for the brief. The last Ask step explains the client link and the copied message side by side.
- Removed: the JSON export on the brief, and the dark page, which the Midnight template replaces.
- The Cream template's small text is easier to read.

## 2.5.0 (2027-01-01)

- **Save the brief in six looks:** Classic, Cream, Midnight, Bold cover, Side panel and Letter. "Print / PDF" opens a new step that shows the real A4 pages. Choose one of five colours and four backgrounds, add your own logo, and leave out what the client does not need. The choice is kept with the project.
- Pages have numbers, colour reaches the edges, and no line is cut in half.
- **Bold, italic and bullets work on every line of the brief,** by mouse, keyboard and on phones. They used to work only in the summary and in sections you add. The buttons show when they are on, and the copied text and the PDF keep the formatting.

## 2.4.1 (2027-01-01)

- **A fairer accuracy test.** Ten new messages that were never used while building, and the same AI asked directly, for comparison. Over all 34 messages, 4.4% of confirmed points should not have been, against 16.5% for the AI on its own. On the ten new ones it was 10.8% against 20.9%.
- The app itself is unchanged.

## 2.4.0 (2027-01-01)

- **Waiting is always visible.** While the AI reads, a light passes over the client's words and a note says so until it is done. Buttons that work in the background show a turning ring, a reply being read and a client link being opened show where text will appear, and an open link shows that it is waiting for answers.
- **Faster AI reading:** three free models stand in for each other, the quickest first, and the app waits longer for its turn when they are busy.
- **Friendlier questions again:** the AI is asked more firmly to reword, and another model is tried when one only copies.
- "Sometime in March" stays open instead of counting as a date.
- Animations stand still for people who ask their device for less motion.

## 2.3.0 (2027-01-01)

- **A walkthrough on every screen.** The first time a screen opens, the page goes dark and out of focus except for one part at a time, with a short note and an arrow. It can be skipped, and the **?** button at the top shows it again.
- **A brief that explains itself.** It starts with how much is clear and what is still open, each heading says in plain words what it holds, and clashes and exclusions are full sentences. No answer is printed twice, and it says when "I" is the client.

## 2.2.3 (2027-01-01)

- **Call notes are never lost:** a note that fits no point of the brief is always kept under Remarks.
- "We need online payments" no longer settles how customers pay, and "I will tell you the date on Monday" is not taken for a deadline.

## 2.2.2 (2027-01-01)

Fixes from testing on a real Android phone.

- **AI reading is checked harder.** A price is never taken for what is being made, words written to steer the AI are thrown away, and a product, date, budget, style or booking choice is only settled when the words really hold one.
- **Timing clash:** real dates are compared, so a launch on 20 January with photos next month is pointed out. "The photographer comes next month" is no longer read as the deadline.
- **Check:** Back returns to the point that was just skipped, and the next point moves clear of the Undo message.
- **Phones:** every button is tall enough for a finger.

## 2.2.1 (2027-01-01)

A full pass of bug finding and fixing.

- **The line on Check** now joins every lit sentence to the open point, scrolls to the words when they are out of view, and no longer crosses the text.
- **Reading:** fewer wrong "confirmed" points. Doubts, "maybe later", prices the client charges and "not needed" are read more carefully. Page lists, page ranges, crores and more ways of naming the approver are understood.
- **Clashes:** a yes and a no to the same thing is shown as a clash. Clashes are listed under "Needed before you quote", as in the brief. A client's "not sure" stays open.
- **AI reading** can also question a point the built-in reader was too sure of.
- **Nothing typed is lost** when leaving the brief, moving between points or using two tabs.
- **Client link:** two topics in one question get a box each.
- **Brief:** nothing is listed twice. On paper, rows stay whole, empty fields say "To be confirmed" and typing hints are not printed.
- Undo is no longer pushed away by other messages, and project names read better.

## 2.2.0 (2026-12-31)

- **Friendlier client questions.** AI rewords the questions; rules decide what is asked. A question that adds a number, a name or advice, or drops the client's own words, is not used. The original words are one tap away.
- **Fewer questions.** When there are more than five, closely related topics share one question, and the answer counts for both.
- **Sketches that suit the project.** Three new ones (a calendar, a product grid and a long page), and rules that pick the best three for a clinic, shop, restaurant, portfolio, app or booking business.
- Screen readers hear a description of every sketch.

## 2.1.0 (2026-12-31)

- **Two readers together.** The built-in reader shows its result at once. The AI reads in the background and adds what was missed, without undoing an answer already given.
- When the AI model is busy, the server tries a second one before giving up.
- The AI also reads messages that mix English with Hindi or Tamil.
- `npm run eval` measures the reading on 24 made-up messages with known answers.
- **Brief:** a number or date that goes against the client's words is pointed out while typing.
- **Phones:** "Ask queries to client" is also under "Whole message".

## 2.0.0 (2026-12-31)

BriefReady now has a server.

- **AI reading:** pasted messages, client replies and call notes are read by an AI model. It only finds phrases. The app's own rules still check every quote and decide what is confirmed.
- **Always a result:** if the AI is slow, down, switched off or over its daily limit, the built-in reader takes over and the app says so.
- **Client links work on any device.** Answers appear on the Ask screen by themselves.
- **Private by design:** links are stored only as fingerprints, can be answered once, and are erased after 14 days, when deleted, or when their project is deleted. The secret part of a link never reaches a server log.
- **Text with a password, key, card number or one-time code** is never sent to the AI.
- If a client loses their connection while sending, their answers stay on the page.
- Any AI provider that accepts the OpenAI chat format can be used, through settings.

## 1.1.0 (2026-12-31)

New in this version:

- **Paste:** a simpler first page with three samples.
- **Client's page:** numbered choices, a budget range, a page counter, a date picker, one tap to choose a layout, and "Skip rest & request a call".
- **Ask:** answers are checked first, any question can go straight to the call, and the call sheet has its own answer boxes.
- **Brief:** remarks from the call, and the client's original wording at the end.

Fixes:

- Answers typed on the call sheet are kept when another step is opened or the page is reloaded.
- "Move to call instead" opens the point again and puts it on the call sheet.
- A reply that answers nothing, such as "ok thanks", no longer ends the question round.
- A client link can be answered once. Deleted and expired links refuse answers, even if the page was already open.
- An answered link can be deleted, and its answers stay.
- Budgets must be amounts and dates cannot be in the past. A named currency is kept as typed.
- "Budget is 60000 rupees" and "Budget is 70000" are found.
- Call notes no longer appear under the client's original wording.
- A pasted reply that contains a password, key, card number or one-time code cannot be checked until it is removed.
- Deleting a project also clears its link and unsaved typing from the tab.
- A client who refreshes the page keeps the answers typed so far.
- Quick check lists only what the client answered, including the layout they chose.
- Long answers, step labels and small links fit and can be tapped on phones.

## 1.0.0 (2026-12-30)

A new way through the app, in the original near-black and gold.

- **Paste:** the message box and a live example sit side by side.
- **Check:** the client's words stay beside the brief, and one blank opens at a time. A line joins the words to the blank they belong to. Answers take one tap where the message or the topic offers them, and every answer can be undone.
- **All points:** every topic, every status and marking by hand open over the page. Closing returns to the same place.
- **Ask:** the staged flow (quick questions, then the reply, then a call sheet) is part of the app. Questions chosen while checking always get a place in it.
- **Brief:** long answers are no longer cut off on screen or in print, and every quote is shown.
- **Client's page:** if answers cannot be saved, the client is told and can copy them.
- Pasted text can no longer carry hidden code into the brief.
- Browser protections (security headers) are switched on.
- Every screen was checked on phone, tablet and desktop sizes, at 320 pixels wide and with enlarged text.

## 0.1.1 (2026-12-30)

Fixes, before the redesign.

- "We don't need a blog, booking, or payments" now rules out all three. Curly apostrophes, typed on phones, work too.
- "I would like a form" counts as a request, not a maybe. A list that could be read either way becomes a question.
- Dates such as 15/01/2027 and 15th January are found, and the same day or amount written two ways is no longer a conflict.
- Logo, packaging and print jobs are recognised.
- An answer typed into the brief settles that line and appears in the copied brief.
- Every agreed feature appears in the brief, not only the first.
- Items ruled out by hand are listed as out of scope.
- A client's answer settles an earlier disagreement. A later message that disagrees opens it again.
- Opening a saved project file adds to the projects already there instead of replacing them.
- Damaged saved work is moved aside and kept until it is downloaded or dismissed. Intact projects still open.
- An answer given in another tab is no longer overwritten.
- A project file can no longer run code when its brief is copied.
- The page no longer reports a loading mismatch for returning visitors.
- The test tool was updated to clear three known security warnings.
