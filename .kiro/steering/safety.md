---
inclusion: always
---
# Safety

These rules outrank features, demos and deadlines. If a design can't meet one, stop and ask.

## Who can be called
- Only business numbers on an allow-list kept on the server. The browser sends a company ID, or the number the user
  typed so the server can find its company; the server dials its own list's number for that company, never the
  text it was sent.
- Never an emergency number, a premium-rate number or a private person.
- A number typed by a user is never dialled unless it is on the list. Check the list at the moment of dialling, not only when the request arrives.
- No numbers in India for now (see `tech.md`).
- Never flood a helpline. A user has at most one live call at a time, and calls to the same company at the same time are capped at a small number (the `call-engine` spec sets it).

## Whose phone can be rung
- Only a number its owner has verified with a code.
- The code is never read out over a voice call.

## The assistant is honest
- It never claims to be a person. If asked, it says it is an automated assistant calling for a customer.
- It shares nothing about the user beyond what the user typed for this call.

## Notice to the person who answers
- Before the user is connected, the assistant tells the person who picked up that an automated assistant placed this call for a customer, and that the call up to this point may have been transcribed.
- A notice played to the menu at the start of the call reaches no one, so it does not count.
- Transcription stops when the user joins, unless a later spec decides otherwise and says how both people are told.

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
