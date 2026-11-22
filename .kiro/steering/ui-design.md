---
inclusion: always
---
# UI design

## Use Impeccable at every step
The Impeccable skill (`.kiro/skills/impeccable`) is used for all user-interface design and build:
1. Before the first screen is designed, set up the design context with `/impeccable init`.
2. Shape every new screen or flow with `/impeccable shape` before writing its code.
3. Build with it.
4. After building, run `/impeccable critique` and `/impeccable audit`, then fix what they find.
5. Finish with `/impeccable polish`.

This applies to every UI spec. The design document says how Impeccable was used. The task list has the Impeccable steps (shape, build, critique and audit, polish) as required tasks, never optional ones.

## What the UI must do
- **The live menu map is the hero of the app.** Everything else on the live-call screen (transcript, hold timer, status) supports it.
- A first-time user reaches a live call to the demo helpline in under a minute, on a phone, with no instructions.
- The UI shows no other company's logo. Anything fictional or simulated is labelled.

## Visual direction
Decided during `/impeccable init`, not here. Don't design or build any screen before that.
