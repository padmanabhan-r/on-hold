---
inclusion: always
---
# Safety

These rules outrank features, demos and deadlines. If a design can't meet one, stop and ask.

## Who can be called
- Business customer-service numbers only: a company on the server's list, or a toll-free US or Canada number the
  user types. For a listed company the server dials its own list's number, never the text it was sent.
- Never an emergency number, a premium-rate number or a private person.
- A number typed by a user is dialled only if it is toll-free (800, 833, 844, 855, 866, 877, 888) and passes every
  dial rule. Check the rules at the moment of dialling, not only when the request arrives.
- No numbers in India for now (see `tech.md`).
- Never flood a helpline. A user has at most one live call at a time, and calls to the same company at the same time are capped at a small number (the `call-engine` spec sets it).

## Whose phone can be rung
- Only a number its owner has verified with a code.
- The code is never read out over a voice call.

## The assistant is honest
- It never claims to be a person. If asked, it says it is an automated assistant calling for a customer.
- It shares nothing about the user beyond what the user typed for this call.
- Talking voice assistants (owner's decision, 1 Dec 2026). On a real company's line, a talking voice assistant (a phone
  bot) may be handed to On Hold's ElevenLabs voice agent, which talks with it in the assistant's voice. The same rules
  bind it: it never claims to be a person and says it is an automated assistant if asked, answers only from what the
  user typed for this call, and gives no personal details. It is told only whether an account number exists, never the
  number, which the engine keys or says itself. Its language model is never a Claude model, and ElevenLabs keeps no
  recording or transcript of it (zero retention). The engine keeps listening the whole time and takes the line back
  for the queue, an account number, or a person: to a person the agent says nothing beyond "One moment, please."
  before the engine plays the Notice and rings the user, as below.

## The account or reference number
The user may type an optional account or reference number beside the reason (owner's decision, 1 Dec 2026).
- It is keyed or said only when the phone menu asks for an account, reference, customer or membership number, and
  only on this call. A menu that asks for anything else gets nothing from it.
- Never for a card number, PIN, password, date of birth, ID or Social Security number, phone number or payment. The
  field refuses anything shaped like a card number (13 to 19 digits that pass the Luhn check), a phone number or a
  Social Security number.
- It is never stored: not in the Call_Record, the menu tree, a table, the Call_Events, the run files or a saved
  route. It is never logged, never in a transcript line or the summary (a menu that reads it back shows
  "[account number]"), and never sent to a model as text: the model is told only that one was given. The server
  holds it in memory for the call alone and lets it go when the call ends.
- A spoken number is made for that one call and kept in memory only, never in the stored clips.

## Notice to the person who answers
- Before the user is connected, the assistant tells the person who picked up that an automated assistant placed this call for a customer, and that the call may be transcribed. The wording is short and said once (owner, 2 Dec 2026): "Hi, I'm an automated assistant calling for a customer, who'll join in a moment. This call may be transcribed."
- A notice played to the menu at the start of the call reaches no one, so it does not count.
- Transcription stops when the user joins, unless a later spec decides otherwise and says how both people are told.
- Take over and hand back (owner's request, 1 Dec 2026). Before a person answers, the user may take the line
  themselves: listening and transcription stop first, before their leg is rung, and the engine presses no key while
  they have it. No Notice is played then, because no person is on the line yet and nobody was transcribed; a person who
  answers talks with the customer directly. Their own key presses go straight down their leg and are never sent to the
  server, transcribed or saved (they could be an account number), so the call's map gets no step while they have the line.
  Transcription stays off while they have the line and starts again only after their leg has ended, when they hand the
  call back. A person who answers after that gets the Notice before the user is rung again, as above. Only the caller's
  own page can take over or hand back, never after a person-answered join, and at most three times a call.

## If the user doesn't join
- After a person answers, the user has a short, stated time to join (the `call-engine` spec sets the number of seconds).
- If they don't join in time, the assistant apologises to the person and ends the call. It never leaves someone waiting on an empty line.

## Personal data
- Phone numbers and transcripts are personal data. Store the minimum needed.
- Keep no call audio by default.
- Transcripts have a retention period, enforced with DynamoDB TTL (the `call-engine` spec sets it).
- Never write a full phone number to a log. Mask it, keeping at most the last two digits.

## Real helplines have real people
- Automated tests never call a real company. They use the demo helpline and recorded fixtures.
- Calls to real helplines are made by hand, are few, and carry a real question from the caller.
- Each one is logged in `docs/runs.md`: date, company, reason, result. No phone numbers.

## Our Twilio account
- The account also holds a phone number that belongs to another live project.
- Code looks up only the numbers named in `.env`, by exact match, and re-checks a number before every write.
- It never lists the account's numbers in order to update them, and never changes, releases or calls through any number not named in `.env`. If a task seems to need that, stop and ask.
