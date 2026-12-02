# Requirements Document

> **Decision, 2 Dec 2026 (the owner):** "We dont need to save menus - we just need to see past call - we'll take off the whole saved menu angle." Earlier the same day: "It cannot just press based on the previous interaction." Each call's map is now its own: its path merged into an empty tree, on the page. No tree is stored, and no saved route is looked up before a call. The library, its route lookup and its properties stay as they are, with their tests; nothing in the apps uses the route lookup any more.

## Introduction

`@on-hold/menu-map` (folder `packages/menu-map`) is a pure TypeScript library that models one company's phone menu as a tree. The call engine records each call as a path, merges the path into the company's stored tree, and asks the tree for a saved route before the next call. The web app draws the tree as the live menu map.

The library does no I/O. It reads no clock, uses no randomness, and opens no network or file. Callers pass in every time value. The server stores trees in DynamoDB and the app draws them with React Flow; both of those live outside this package. The package depends on nothing else in the repository.

This spec also sets up the repository's pnpm workspace, TypeScript, Vitest with fast-check, the lint rules from `structure.md`, and a GitHub Actions workflow that runs the tests on every push with no keys.

Property-based tests with fast-check are the main evidence that the library is correct (`testing.md`). Criteria written as "FOR ALL ..." are meant to become correctness properties in the design.

Out of scope: database code, server code, UI code, phone calls, and pruning a tree that has reached its limits.

## Glossary

- **Menu_Map**: the library `@on-hold/menu-map` as a whole.
- **Company_Id**: a made-up identifier for a company on the allow-list, for example `demo-haunted-helpline` or `company-a`. A valid Company_Id is 1 to Max_Text_Length characters long, made only of lowercase letters `a`–`z`, digits `0`–`9` and single hyphens, starts with a letter and does not end with a hyphen (Requirement 1, criterion 12). Never a phone number.
- **Time_Value**: a whole number of milliseconds since the Unix epoch, passed in by the caller. A valid Time_Value is a whole number from 0 to 9,007,199,254,740,991 inclusive.
- **Confidence**: a number from 0 to 1 inclusive giving how sure speech-to-text (or the model that judged an outcome) was about a Heard_Item.
- **Menu_Tree**: one company's menu. It holds a Company_Id, one Start_Node, and the Nodes and Edges below it.
- **Empty_Tree_Function**: the exported function that takes a Company_Id and returns a Menu_Tree holding only the Start_Node.
- **Node**: a point in the Menu_Tree. A Node is the Start_Node, a Prompt_Node or an Outcome_Node. Each Node has a Node_Id.
- **Node_Id**: an identifier for a Node, unique within its Menu_Tree.
- **Start_Node**: the root of the Menu_Tree. It stands for the moment the call connects, before anything is heard.
- **Prompt_Node**: a Node for something the menu said, stored as text from speech-to-text.
- **Outcome_Node**: a Node for how a branch ended. Its Outcome_Kind is one of `queue` (reached a queue and put on hold), `person` (a person answered), `message` (the line said to call back or visit a website), `cut_off` (the call ended without warning) or `unknown`.
- **Known_Outcome**: an Outcome_Node whose Outcome_Kind is `queue`, `person` or `message`.
- **Edge**: a link from a parent Node to a child Node, labelled with the Action that led from one to the other.
- **Branch**: an Edge together with the child Node it leads to.
- **Action**: what the caller did. An Action is a Key_Action, a Speech_Action, a Wait_Action, or the Connect_Action.
- **Key_Action**: one or more key presses, each one of `0`–`9`, `*` or `#`, in order.
- **Speech_Action**: a phrase the assistant said to the menu.
- **Wait_Action**: the caller waited without giving any input.
- **Connect_Action**: the Action on every Edge that leaves the Start_Node; it stands for the call connecting.
- **Heard_Item**: a prompt or an outcome heard after an Action, with its text (for prompts and `message` outcomes), its Confidence, the Time_Value it was heard, and any Goal_Labels.
- **Goal_Label**: a short department label, such as `refunds`, that the call engine attaches to a Heard_Item it believes serves that department. The Merge stores Goal_Labels trimmed of spaces and in lower case (Requirement 4, criterion 5). A valid Goal_Label is 1 to Max_Text_Length characters long after trimming spaces (Requirement 6, criterion 9).
- **Path_Step**: one Action, the Time_Value at which it was taken, and the Heard_Item that followed it. Path_Steps in a Call_Path are counted from index 0.
- **Call_Path**: the record of one call (finished or still in progress): a Company_Id and an ordered list of Path_Steps. The Path_Step at index 0 has the Connect_Action. Only the last Path_Step may hold an outcome.
- **Valid_Call_Path**: a Call_Path that breaks none of Requirement 2, criteria 5 to 13, for the Menu_Tree it is merged into.
- **Path_Prefix**: a Call_Path made of the first n Path_Steps of another Call_Path, for n of at least 1.
- **Diverging_Paths**: two Call_Paths whose Path_Steps match, as judged by the Merge, at every index from 0 up to some index k, and whose Actions at index k + 1 are different Actions.
- **Normal_Form**: the text produced from a text by the normalisation the Design_Document defines (Requirement 3, criteria 2, 11, 14 and 16 to 22). The normalisation ignores letter case, punctuation other than `*`, `#` and apostrophes, extra white space, and any apostrophe (`'` or `’`) that is not part of a listed contraction. It turns the whole-word number words zero to nine into digits, turns key names into `*` and `#`, and writes the listed contractions in full. A word with no apostrophe, such as "were", is never treated as a contraction. Any rule the Design_Document adds leaves the digits `0`–`9` exactly as they are (Requirement 3, criterion 22).
- **Text_Matcher**: the exported function that judges whether two prompt texts, two `message` texts, or two Speech_Action phrases are the same, by comparing their Normal_Forms.
- **Merge**: the exported function that takes a Menu_Tree and a Call_Path and returns a Merge_Result.
- **Merge_Result**: either the new Menu_Tree plus a list of Limit_Reports (possibly empty) and a separate `collision` field holding a Collision_Report or null (Requirement 11, criterion 9), or a Path_Error.
- **Collision_Report**: a value naming the Node_Id that two different Nodes would share and the index of the Path_Step where the Merge found it. A Node_Id collision is not a Limit, so a Collision_Report is never a Limit_Report.
- **Path_Error**: a value naming why a Call_Path was rejected and which Path_Step caused it.
- **Last_Confirmed**: the latest Path_Step Time_Value (the time the Action was taken, not the time its Heard_Item was heard) among the merged Path_Steps that passed through a Branch (Requirement 4, criterion 3).
- **First_Heard**: the earliest Path_Step Time_Value (the time the Action was taken) among the merged Path_Steps that passed through a Branch (Requirement 4, criterion 3).
- **Current_Branch**: for a given parent Node and Action, the Branch that the Menu_Map treats as what the menu does today.
- **Superseded_Branch**: a Branch that is kept in the Menu_Tree but is not the Current_Branch for its parent Node and Action.
- **Branch_Status_Function**: the exported function that takes a Menu_Tree and the Node_Id of a Branch's child Node and reports whether that Branch is the Current_Branch or a Superseded_Branch (Requirement 5, criterion 6).
- **Route_Finder**: the exported function that takes a Menu_Tree, a Goal_Label and a Time_Value for "now", and returns a Route_Result.
- **Route_Result**: either a Saved_Route or a No_Route.
- **Saved_Route**: the ordered Actions from the Start_Node to a Node carrying the requested Goal_Label, the route's Last_Confirmed, and its Trust_Score.
- **No_Route**: a result saying no route is known, with a reason.
- **Trust_Score**: a number from 0 to 1 inclusive saying how far the call engine should rely on a Saved_Route.
- **Active_Path**: the Call_Path of the call in progress, already merged into the Menu_Tree being drawn.
- **Map_View**: plain, JSON-safe data listing the Nodes and Edges the web app needs to draw the menu map.
- **Map_View_Builder**: the exported function that takes a Menu_Tree and an optional Active_Path and returns a Map_View.
- **Serializer**: the exported function that turns a Menu_Tree into JSON text.
- **Loader**: the exported function that turns JSON text into a Menu_Tree or a Load_Error.
- **Load_Error**: a value naming why JSON text could not be loaded and where in the text the problem is.
- **Schema_Version**: a whole number stored in the saved JSON that names the shape of the saved Menu_Tree.
- **Current_Schema_Version**: the Schema_Version the Serializer writes.
- **Limits**: the exported constants Max_Depth, Max_Children, Max_Text_Length, Max_Labels and Max_Nodes.
- **Max_Depth**: the largest number of Edges between the Start_Node and any Node.
- **Max_Children**: the largest number of child Nodes any one Node may have, Superseded_Branches included.
- **Max_Text_Length**: the largest number of characters, counted as Unicode code points, in any stored text: prompt text, `message` text, Speech_Action phrase or Goal_Label. It also bounds the number of keys in a Key_Action (Requirement 11, criterion 8) and the length of a Company_Id (Requirement 1, criterion 12, and Requirement 10, criterion 5).
- **Max_Labels**: the largest number of Goal_Labels on any one Node.
- **Max_Nodes**: the largest number of Nodes in one Menu_Tree.
- **Limit_Report**: a value naming which Limit was reached, its value, and the Path_Step index where it was reached.
- **Tree_Equality**: two Menu_Trees are equal when they have the same Company_Id, the same Nodes with the same Node_Ids and field values, and the same Edges.
- **Workspace**: the pnpm workspace at the repository root.
- **CI_Workflow**: the GitHub Actions workflow that checks the repository on every push.
- **Lint_Check**: the lint set-up run by `pnpm lint` and by the CI_Workflow.
- **Phone_Number_Check**: a script, run by the CI_Workflow, that looks for phone numbers in committed files.
- **Developer**: the person or agent writing code for this spec.
- **User**: the project owner, who reviews spec changes and decides on disputed properties.
- **Design_Document**: `design.md` for this spec, written after these requirements are approved.
- **Regression_Test**: a test in `packages/menu-map/test/regressions/` that replays one shrunk counterexample found by fast-check.

## Requirements

### Requirement 1: Menu tree model

**User Story:** As the call engine, I want a company's menu held as a tree of prompts, actions and outcomes, so that I can store what each call learned and plan the next call.

#### Acceptance Criteria

1. THE Menu_Map SHALL export types for Menu_Tree, Node, Edge, Action, Heard_Item, Path_Step and Call_Path.
2. WHEN the Empty_Tree_Function is given a valid Company_Id, THE Menu_Map SHALL return a Menu_Tree that holds that Company_Id, exactly one Node (the Start_Node) and no Edges, and two calls with the same Company_Id SHALL return Menu_Trees that meet Tree_Equality.
3. THE Menu_Tree SHALL hold exactly one Start_Node, which has no parent Node, SHALL give every other Node exactly one parent Node, and SHALL give no two Nodes the same Node_Id.
4. THE Menu_Tree SHALL use the Connect_Action on every Edge that leaves the Start_Node and on no other Edge.
5. THE Menu_Tree SHALL keep every Outcome_Node as a leaf with no child Nodes.
6. THE Menu_Tree SHALL store on each Branch exactly two Time_Values, its First_Heard and its Last_Confirmed, and SHALL store no count of the calls that passed through the Branch.
7. THE Menu_Tree SHALL store on each Prompt_Node the prompt text, the Confidence and the Time_Value of the merged Heard_Item with the latest Time_Value for that Prompt_Node.
8. THE Menu_Tree SHALL store on each Outcome_Node its Outcome_Kind and the Confidence and Time_Value of the merged Heard_Item with the latest Time_Value for that Outcome_Node, and SHALL store text on an Outcome_Node only when its Outcome_Kind is `message`.
9. THE Menu_Tree SHALL store on each Node the Goal_Labels attached to it by merged Call_Paths, with no Goal_Label repeated on the same Node, and SHALL store no Goal_Labels on the Start_Node.
10. FOR ALL Menu_Trees produced by the Menu_Map, every Branch SHALL have a First_Heard that is earlier than or equal to its Last_Confirmed.
11. FOR ALL Menu_Trees produced by the Menu_Map, THE Menu_Tree SHALL have at most Max_Nodes Nodes, no Node more than Max_Depth Edges from the Start_Node, no Node with more than Max_Children child Nodes, no Node with more than Max_Labels Goal_Labels, and no stored text longer than Max_Text_Length characters.
12. IF the Empty_Tree_Function is given a Company_Id, the Merge is given a Call_Path whose Company_Id, or the Loader reads JSON text whose Company_Id, breaks one or more of these rules: (a) it is at least 1 character long; (b) it is at most Max_Text_Length characters long; (c) every character is a lowercase letter `a`–`z`, a digit `0`–`9` or a hyphen; (d) its first character is a letter; (e) its last character is not a hyphen; (f) it has no two hyphens in a row, THEN THE Menu_Map SHALL return an error value without throwing, SHALL return no Menu_Tree, and SHALL make that error value the same for any two Company_Ids that break the same first rule, so that the error holds no part of the given Company_Id. The error SHALL say that the Company_Id is invalid. Except for the Loader, it SHALL also name the first rule broken, taking the rules in order (a) to (f). For the Merge, this error is the Path_Error with code `invalid_company_id` from Requirement 2, criterion 13, and Requirement 2, criterion 15, sets which Path_Error the Merge returns first. For the Loader, this error is the Load_Error with code `invalid_shape` from Requirement 10, criterion 5. It names the Company_Id field rather than the rule, and Requirement 10, criterion 15, sets which Load_Error the Loader returns first. This criterion does not check the Company_Id of the Menu_Tree given to the Merge; Requirement 2, criterion 13, covers that Company_Id.

### Requirement 2: Recording a call as a path

**User Story:** As the call engine, I want to record a call as an ordered list of what was heard and what was done, with times and confidence, so that the call can be merged into the stored tree.

#### Acceptance Criteria

1. THE Call_Path SHALL hold its Company_Id and its Path_Steps in the order they happened, with the first Path_Step at index 0.
2. THE Path_Step SHALL hold its Action, the Time_Value at which the Action was taken, and the Heard_Item that followed the Action. (1 Dec 2026: a voice assistant's whole spoken exchange is recorded by the callers as one Prompt_Node with the reserved text "Voice assistant", its next stage reached by a Wait_Action; see the design's "A voice assistant is one Prompt_Node".)
3. THE Heard_Item SHALL hold whether it is a prompt or an outcome, its Outcome_Kind when it is an outcome, its Time_Value, its Confidence, and zero or more Goal_Labels. It SHALL hold text when it is a prompt or a `message` outcome, and no text otherwise.
4. WHEN a Valid_Call_Path whose last Path_Step holds a prompt is merged, THE Merge SHALL return a Menu_Tree and no Path_Error. This includes a Call_Path of exactly one Path_Step, so that a call still in progress can be merged.
5. IF a Call_Path has no Path_Steps, THEN THE Merge SHALL return a Path_Error saying the Call_Path is empty and naming no Path_Step.
6. IF the Action of the Path_Step at index 0 is not the Connect_Action, or the Action of any Path_Step at index 1 or later is the Connect_Action, THEN THE Merge SHALL return a Path_Error naming that Path_Step's index.
7. IF a Path_Step other than the last holds an outcome, THEN THE Merge SHALL return a Path_Error naming that Path_Step's index.
8. IF a Key_Action holds no keys, or holds any character other than `0` to `9`, `*` or `#` (a space counts as another character), THEN THE Merge SHALL return a Path_Error naming that Path_Step's index.
9. IF a Speech_Action phrase, a prompt text, a `message` text or a Goal_Label is empty after trimming spaces, THEN THE Merge SHALL return a Path_Error naming that Path_Step's index. Text longer than Max_Text_Length is not a Path_Error. Requirement 11 handles it.
10. IF a Confidence is not a number, is NaN, is below 0 or is above 1, THEN THE Merge SHALL return a Path_Error naming that Path_Step's index.
11. IF a Time_Value is negative, is not a whole number (NaN and infinite values count as not whole), or is larger than 9,007,199,254,740,991, THEN THE Merge SHALL return a Path_Error naming that Path_Step's index.
12. IF a Heard_Item's Time_Value is earlier than its own Path_Step's Time_Value, or a Path_Step's Time_Value is earlier than the previous Path_Step's Heard_Item Time_Value, THEN THE Merge SHALL return a Path_Error naming that Path_Step's index. Equal Time_Values SHALL be accepted.
13. IF the Call_Path's Company_Id breaks a rule of Requirement 1, criterion 12, or is not character-for-character equal to the Menu_Tree's Company_Id, THEN THE Merge SHALL return a Path_Error that names no Path_Step and holds no part of either Company_Id. That Path_Error SHALL be the same for any two inputs that get the same code and the same named rule. The code SHALL be `invalid_company_id` when the Call_Path's Company_Id breaks a rule of Requirement 1, criterion 12, and the Path_Error SHALL then name the first rule broken in that criterion's order (a) to (f). The code SHALL be `company_mismatch` when the Call_Path's Company_Id is valid and differs from the Menu_Tree's.
14. IF the Merge returns a Path_Error, THEN THE Merge SHALL return no Menu_Tree and no Limit_Report, and SHALL leave the given Menu_Tree equal under Tree_Equality to what it was before the call, with the given Call_Path unchanged.
15. IF a Call_Path has more than one fault under criteria 5 to 13, counting two different criteria broken and one criterion broken at more than one Path_Step as more than one fault, THEN THE Merge SHALL return exactly one Path_Error. The Merge SHALL choose it in this order: first an empty Call_Path (criterion 5), then an invalid Company_Id (`invalid_company_id`, criterion 13), then a Company_Id mismatch (`company_mismatch`, criterion 13), then the lowest-index Path_Step at fault, and within that Path_Step the lowest-numbered criterion it breaks.
16. FOR ALL Menu_Trees T that are returned by the Empty_Tree_Function, returned by the Loader, or returned by the Merge from such a tree (so T's Company_Id is valid), and FOR ALL Call_Paths P whose Company_Id is character-for-character equal to T's, THE Merge SHALL return a Path_Error exactly when P breaks at least one of criteria 5 to 12. A Call_Path that breaks none of criteria 5 to 13 for the Menu_Tree it is merged into is a Valid_Call_Path.

### Requirement 3: Judging the same prompt

**User Story:** As the call engine, I want two hearings of the same prompt to count as one prompt even when speech-to-text words them slightly differently, so that the tree does not fill with near-copies.

#### Acceptance Criteria

1. THE Menu_Map SHALL export the Text_Matcher as a function that takes two texts and returns only a judgement of "same" or "not same", so that it can be tested on its own.
2. THE Text_Matcher SHALL judge as the same any two texts that differ only in the following ways, alone or together: letter case (at least for the letters `A`–`Z`); punctuation marks other than `*`, `#`, `'` and `’`, where a punctuation mark is any character in a Unicode punctuation category (general category P); leading or trailing white space; the number or kind of white-space characters at a place where both texts have at least one white-space character between words, where a white-space character is any character with the Unicode White_Space property; an apostrophe (`'` or `’`) that is not part of a contraction the Design_Document lists under criterion 18, so that "company's" and "companys" are the same; and the differences listed in criteria 16, 17 and 18. The punctuation and apostrophe clauses do not apply to a mark directly before or after a whole-word number word (criterion 16) or key name (criterion 17), nor to a mark whose adding or removing would make or unmake such a word. Criterion 2 sets no judgement for a pair that differs in such a mark, and criteria 11 and 14 to 18 decide that pair instead. So "one-two" (digit sequence `12`) and "onetwo" (no digits) are not the same, and neither are "one" (digit sequence `1`) and "'one" (no digits). Criteria 19 to 22 set how the Design_Document may judge further pairs the same.
3. FOR ALL pairs of texts, THE Text_Matcher SHALL give the same judgement for (a, b) as for (b, a).
4. FOR ALL texts a, THE Text_Matcher SHALL judge a and a as the same.
5. FOR ALL pairs of texts, including empty texts, texts longer than Max_Text_Length characters, and texts holding any Unicode characters, THE Text_Matcher SHALL return a judgement without raising an error, and SHALL give the same judgement each time it is called with the same pair, whatever calls came before it.
6. WHEN a Path_Step's Heard_Item is a prompt and the parent Node already has, through an Edge with the same Action, a child Prompt_Node whose stored text the Text_Matcher judges the same as the Heard_Item's text, THE Merge SHALL reuse that Prompt_Node by keeping its Node_Id, adding no new Node or Edge for that Path_Step, and continuing the rest of the Call_Path from that Prompt_Node.
7. FOR ALL Menu_Trees produced by the Menu_Map, THE Menu_Tree SHALL hold no parent Node with two child Nodes, reached through the same Action, that the Merge would judge as matching each other under criterion 6 or criterion 10.
8. WHEN the Merge reuses a child Node under criterion 6 or criterion 10 through an existing Edge whose Action is a Speech_Action, THE Merge SHALL store on that Edge the first of two phrases after sorting them from latest Time_Value to earliest, and by UTF-16 code-unit order where the Time_Values are equal: the Edge's stored phrase, taken at the Branch's Last_Confirmed before this Path_Step, and the Path_Step's phrase, taken at the Path_Step's Time_Value, so that the stored phrase does not depend on which Call_Path was merged first.
9. THE Merge SHALL treat two Actions as the same Action if and only if one of these holds: both are Key_Actions holding the same keys in the same order (so `1` and `12` are different Actions), both are Speech_Actions whose phrases the Text_Matcher judges the same, both are Wait_Actions, or both are the Connect_Action.
10. WHEN a Path_Step's Heard_Item is an outcome and the parent Node already has, through an Edge with the same Action, an Outcome_Node of the same Outcome_Kind, THE Merge SHALL reuse that Outcome_Node in the way criterion 6 describes. For `message`, the Text_Matcher must also judge the two texts the same. For `queue`, `person`, `cut_off` and `unknown`, the Outcome_Kind alone decides.
11. FOR ALL pairs of texts whose digit sequences differ, THE Text_Matcher SHALL judge them as not the same. A text's digit sequence is the digits `0`–`9` it holds, in order, after each whole-word number word from criterion 16 has been written as its digit and before any other change is made. So "press one" and "press 2" are not the same, and "press 1 2" and "press 21" are not the same.
12. THE Merge SHALL never reuse an Outcome_Node for a Heard_Item that is a prompt, and SHALL never reuse a Prompt_Node for a Heard_Item that is an outcome.
13. FOR ALL Menu_Trees T1 and T2 that meet Tree_Equality, and all Call_Paths P, THE Merge SHALL return for (T1, P) and (T2, P) either Merge_Results whose Menu_Trees meet Tree_Equality, or the same Path_Error.
14. THE Text_Matcher SHALL judge two texts as the same exactly when their Normal_Forms are equal, and THE Design_Document SHALL define the normalisation that produces the Normal_Form.
15. FOR ALL texts a, b and c, WHEN the Text_Matcher judges a and b the same and judges b and c the same, THE Text_Matcher SHALL judge a and c the same (transitivity).
16. THE Text_Matcher SHALL judge as the same any two texts that differ only in writing a number from zero to nine as a whole word (`zero`, `one`, `two`, `three`, `four`, `five`, `six`, `seven`, `eight`, `nine`, in any letter case) or as the matching digit, so that "press one for sales" and "Press 1 for sales." are the same. A whole word is a run of letters with no letter, digit, `'` or `’` directly before or after it, so the "one" in "someone" or "one's" is not a whole word and is never written as a digit.
17. THE Text_Matcher SHALL judge as the same any two texts that differ only in writing a key as a whole word, as criterion 16 defines it, or as its symbol: `star` and `*`, and `pound`, `hash` and `#`. So "press star" and "press *" are the same, and "press pound", "press hash" and "press #" are the same.
18. THE Text_Matcher SHALL judge as the same any two texts that differ only in writing a common contraction in short or full form, with the apostrophe written as `'` or `’`. The contractions SHALL include at least "you've" and "you have", and "we're" and "we are", so that "you've reached" and "you have reached" are the same. A word that holds no apostrophe, such as "were", is never treated as a contraction, so "were" and "we are" are not the same. The Design_Document SHALL list the full set of contractions.
19. WHERE the Design_Document judges further pairs of texts the same, for example for plurals, filler words or homophones such as "there" for "their", THE Text_Matcher SHALL do so only through a step of the normalisation that produces the Normal_Form.
20. WHERE the Design_Document judges further pairs of texts the same, THE Design_Document SHALL list each extra normalisation rule with the reason for it.
21. THE Text_Matcher SHALL base its judgement only on its two texts, using no other input, stored state or setting.
22. WHERE the Design_Document adds a normalisation rule beyond criteria 2, 16, 17 and 18, THE Design_Document SHALL make sure the rule adds, removes, reorders or changes no digit `0`–`9`. Homophone rules such as "for" to "four", "to" to "two" or "won" to "one", and rules that turn other digit characters or words such as "first" into `0`–`9`, are therefore not allowed.

### Requirement 4: Merging a path into the tree

**User Story:** As the call engine, I want to merge each call's path into the company's stored tree, so that everything learned on every call is kept in one place.

#### Acceptance Criteria

1. WHEN the Merge returns no Path_Error for a Call_Path and a Menu_Tree, returns no Limit_Report naming Max_Depth, Max_Children or Max_Nodes, and returns a `collision` field that is null, and no Path_Step of the Call_Path holds a Key_Action of more than Max_Text_Length keys, THE Merge SHALL return a Menu_Tree that holds one Branch for each Path_Step. The Branch for Path_Step i SHALL have the Action of Path_Step i and a child Node that matches the Heard_Item of Path_Step i (as judged in Requirement 3.6 and 3.10). Its parent Node SHALL be the child Node of the Branch for Path_Step i − 1, or the Start_Node when i is 0.
2. WHEN the parent Node for a Path_Step has no Branch with the same Action (as judged in Requirement 3.8 and 3.9) whose child Node matches the Path_Step's Heard_Item (as judged in Requirement 3.6 and 3.10), THE Merge SHALL add one new Branch under that parent Node, with the Path_Step's Action, leading to a new Node built from the Heard_Item, with both First_Heard and Last_Confirmed set to the Path_Step's Time_Value.
3. WHEN a Path_Step passes through an existing Branch, THE Merge SHALL set that Branch's Last_Confirmed to the later of its stored Last_Confirmed and the Path_Step's Time_Value, and its First_Heard to the earlier of its stored First_Heard and the Path_Step's Time_Value.
4. WHEN a Path_Step reuses an existing Node, THE Merge SHALL keep the stored text (for a Prompt_Node or a `message` Outcome_Node) and the Confidence from whichever hearing has the later Heard_Item Time_Value, comparing the Path_Step's Heard_Item with the stored hearing. When the two Time_Values are equal, the Merge SHALL choose by a fixed rule that depends only on the two hearings' text and Confidence and not on which was merged first. The phrase stored on a Speech_Action Edge follows Requirement 3, criterion 8, not this criterion.
5. WHEN a Path_Step's Heard_Item carries Goal_Labels, THE Merge SHALL add each of them, trimmed of spaces and in lower case, to the child Node of that Path_Step's Branch, unless the Node already carries an equal Goal_Label.
6. THE Merge SHALL give each new Node a Node_Id computed only from its parent Node's Node_Id, the Action of the Branch that leads to it, and its Heard_Item. Two Nodes with the same parent Node_Id, the same Action (as judged in Requirement 3.9) and Heard_Items that match under Requirement 3.6 or 3.10 SHALL get the same Node_Id. Two Nodes that differ in any of those three SHALL get different Node_Ids. The only exception is a computation that gives two different Nodes the same Node_Id. The Merge does not store both of those Nodes; it reports the case as a Collision_Report under Requirement 11, criterion 9.
7. FOR ALL Menu_Trees T and Call_Paths P for which the Merge returns no Path_Error with T, merging P into the Menu_Tree that results from merging P into T SHALL give a Menu_Tree equal under Tree_Equality to the result of merging P into T (idempotence).
8. FOR ALL Menu_Trees T and Call_Paths P for which the Merge returns no Path_Error with T, the Menu_Tree that results from merging P into T SHALL hold every Node of T with the same Node_Id, Node kind and Outcome_Kind. It SHALL also hold every Edge of T with the same parent Node_Id, child Node_Id and Action (the same Action as judged in Requirement 3, criterion 9, so a Speech_Action phrase replaced under Requirement 3, criterion 8 still counts as the same Action), and every Goal_Label that each Node of T carries (no known branch is lost).
9. FOR ALL Menu_Trees T and Call_Paths P for which the Merge returns no Path_Error with T, every Branch of T SHALL have, in the result of merging P into T, a Last_Confirmed later than or equal to its Last_Confirmed in T and a First_Heard earlier than or equal to its First_Heard in T.
10. FOR ALL Menu_Trees T and Diverging_Paths P and Q for which the Merge returns no Path_Error with T, WHERE none of the four merges below produces a Limit_Report, merging P into T and then Q into the result SHALL give a Menu_Tree equal under Tree_Equality to merging Q into T and then P into the result (order does not matter).
11. FOR ALL Menu_Trees T, Call_Paths P for which the Merge returns no Path_Error with T, and Path_Prefixes R of P, merging P into the result of merging R into T SHALL give a Menu_Tree equal under Tree_Equality to merging P into T. It follows that merging the Path_Prefixes of length 1, 2, … n in turn ends where merging P once ends (step by step equals once).
12. FOR ALL Menu_Trees T and Call_Paths P, calling the Merge twice with T and P SHALL give equal Merge_Results. Equal means either Menu_Trees equal under Tree_Equality with identical lists of Limit_Reports in the same order and identical `collision` fields, or identical Path_Errors (deterministic).
13. FOR ALL Menu_Trees T and Call_Paths P for which the Merge returns no Path_Error with T, every Branch of T that P does not pass through SHALL keep its First_Heard and Last_Confirmed. Every Node of T that P does not reach SHALL keep its text, Confidence and Goal_Labels in the result of merging P into T (a merge changes only what the call passed through).

### Requirement 5: Menus that change

**User Story:** As the call engine, I want the tree to keep what it knew when a company changes its menu, and to show what it heard most recently, so that old knowledge is kept and the next call follows today's menu.

#### Acceptance Criteria

1. WHEN a Path_Step's Action from a parent Node leads to a Heard_Item that matches none of that parent Node's existing children for the same Action (judged for prompts and `message` text by the Text_Matcher, and for outcomes by Outcome_Kind), THE Merge SHALL add the Heard_Item as a new Branch whose First_Heard and Last_Confirmed both equal the Path_Step's Time_Value, and SHALL keep every existing Branch for that Action with its child Node, First_Heard and Last_Confirmed unchanged.
2. THE Menu_Map SHALL take the Current_Branch for a parent Node and Action to be the Branch with the latest Last_Confirmed among Branches leading to a Prompt_Node or a Known_Outcome, even when a Branch leading to a `cut_off` or `unknown` Outcome_Node has a later Last_Confirmed. When Last_Confirmed values are equal, it SHALL choose by a tie rule that the Design_Document defines and that uses only the Branches' stored values and Node_Ids, so that the order in which Branches are stored never changes the result.
3. IF every Branch for a parent Node and Action leads to a `cut_off` or `unknown` Outcome_Node, THEN THE Menu_Map SHALL take the Current_Branch to be the one of those Branches with the latest Last_Confirmed, using the tie rule from criterion 2 when Last_Confirmed values are equal.
4. THE Menu_Map SHALL treat exactly one Branch as the Current_Branch for each parent Node and Action that has at least one Branch, and every other Branch for that parent Node and Action as a Superseded_Branch.
5. THE Menu_Map SHALL compute Current_Branch and Superseded_Branch status from the Branches' stored Last_Confirmed values, Outcome_Kinds and Node_Ids each time the status is asked for, and SHALL store no such status in the Menu_Tree or in the JSON text the Serializer writes.
6. THE Menu_Map SHALL export the Branch_Status_Function, which takes a Menu_Tree and the Node_Id of a Branch's child Node and returns whether that Branch is the Current_Branch or a Superseded_Branch, together with its First_Heard and Last_Confirmed.
7. FOR ALL Menu_Trees T and Valid_Call_Paths P whose Time_Values are all later than every Time_Value in T, WHERE the merge produces no Limit_Report, every Branch that P passes through and that leads to a Prompt_Node or a Known_Outcome SHALL be the Current_Branch in the result of merging P into T.
8. IF the Branch_Status_Function is given a Node_Id that is not in the Menu_Tree, or the Node_Id of the Start_Node, THEN THE Branch_Status_Function SHALL return an error naming that Node_Id and SHALL leave the Menu_Tree unchanged.
9. IF adding a new Branch under criterion 1 would give the parent Node more than Max_Children child Nodes, THEN THE Merge SHALL add no Branch, SHALL keep every existing Branch, Superseded_Branches included, unchanged, and SHALL return a Limit_Report naming Max_Children and the Path_Step index.
10. FOR ALL Menu_Trees T and Valid_Call_Paths P whose Time_Values are all earlier than every Time_Value in T, WHERE the merge produces no Limit_Report, every parent Node and Action that has in T a Branch leading to a Prompt_Node or a Known_Outcome SHALL have the same Current_Branch in the result of merging P into T as in T (a late-recorded older call never replaces today's menu).

### Requirement 6: Finding a saved route

**User Story:** As the call engine, I want to ask the tree for the actions that reached a department before, how recently they worked and how far to trust them, so that I can go straight there or, when no route is known, listen to the menu live.

#### Acceptance Criteria

1. WHEN the Route_Finder is called with a valid Goal_Label, THE Route_Finder SHALL treat a Node as carrying that Goal_Label if any of the Node's Goal_Labels equals it after trimming spaces from both ends of each and ignoring letter case.
2. THE Route_Finder SHALL build a Saved_Route only to a Node reachable through Current_Branches only, meaning that every Branch between the Start_Node and that Node is a Current_Branch, including the Branch that leaves the Start_Node.
3. WHEN at least one Node carrying the requested Goal_Label is reachable through Current_Branches only, THE Route_Finder SHALL return a Saved_Route to one of those Nodes, choosing in this order: first the route with the latest Last_Confirmed (as defined in criterion 5); if Last_Confirmed values are equal, the route with more Actions; if those are also equal, the route picked by a fixed rule that depends only on the Menu_Tree.
4. THE Saved_Route SHALL list the Actions in order from the Start_Node, leaving out the Connect_Action. A route to a child of the Start_Node therefore holds no Actions, and no route holds more than Max_Depth − 1 Actions.
5. THE Saved_Route SHALL give as its Last_Confirmed the earliest Last_Confirmed among all the Branches it passes through, including the Branch that leaves the Start_Node.
6. THE Saved_Route SHALL hold a flag that is true when every Action in the route is a Key_Action or a Wait_Action, including a route with no Actions, and false when the route holds any Speech_Action.
7. IF no Node in the Menu_Tree carries the requested Goal_Label, THEN THE Route_Finder SHALL return a No_Route with reason `no_matching_goal` and no Actions.
8. IF at least one Node carries the requested Goal_Label and every such Node has at least one Superseded_Branch between it and the Start_Node, THEN THE Route_Finder SHALL return a No_Route with reason `only_superseded` and no Actions.
9. IF the requested Goal_Label is empty after trimming spaces, or longer than Max_Text_Length characters after trimming spaces, THEN THE Route_Finder SHALL return an error naming the Goal_Label as invalid instead of a Route_Result.
10. FOR ALL Menu_Trees T, valid Goal_Labels G and Time_Values N for which the Route_Finder returns a Saved_Route, THE Route_Finder SHALL return a route that can be followed in T: start at the Start_Node and take the Current_Branch for the Connect_Action, then take, for each of the Saved_Route's Actions in order, the Current_Branch for the reached Node and that Action, with Speech_Actions matched by the Text_Matcher. Every step SHALL find such a Branch, the last Node reached SHALL carry G, and the earliest Last_Confirmed among the Branches taken SHALL equal the Saved_Route's Last_Confirmed (a saved route exists in the tree).
11. FOR ALL Menu_Trees T and valid Goal_Labels G, THE Route_Finder SHALL return a No_Route with reason `no_matching_goal` exactly when no Node in T carries G. It SHALL return a No_Route with reason `only_superseded` exactly when at least one Node carries G but none of them is reachable through Current_Branches only. In every other case it SHALL return a Saved_Route.
12. FOR ALL Menu_Trees T and Valid_Call_Paths P that end in a Known_Outcome carrying a valid Goal_Label G, WHERE every Time_Value in P is later than every Time_Value in T and the merge produces no Limit_Report, THE Route_Finder SHALL return for G on the merged tree a Saved_Route that meets two conditions. Its Actions SHALL equal P's Actions without the Connect_Action, with Speech_Action phrases judged the same by the Text_Matcher. Its Last_Confirmed SHALL equal the Time_Value of P's first Path_Step (a merged route can be found).
13. FOR ALL Menu_Trees T, valid Goal_Labels G and Time_Values N1 and N2, THE Route_Finder SHALL return equal Route_Results when called twice with T, G and N1, and SHALL leave T equal under Tree_Equality to what it was before the call. Called with N2 instead of N1, it SHALL return the same Actions and Last_Confirmed, or the same No_Route reason, so that "now" changes only the Trust_Score (deterministic, with no side effects).

### Requirement 7: Trusting a saved route

**User Story:** As the call engine, I want a number saying how far to rely on a saved route, so that I can decide whether to play it straight away or listen first.

#### Acceptance Criteria

1. WHEN the Route_Finder returns a Saved_Route, THE Route_Finder SHALL compute the Saved_Route's Trust_Score using only three inputs: the Saved_Route's Last_Confirmed, the given Time_Value for "now", and the lowest Confidence among the Heard_Items on the Nodes of the route. The Design_Document states the formula.
2. FOR ALL Menu_Trees, Goal_Labels and valid Time_Values for "now" for which the Route_Finder returns a Saved_Route, THE Trust_Score SHALL be a number from 0 to 1 inclusive.
3. FOR ALL Menu_Trees T, Goal_Labels G and valid Time_Values N1 earlier than N2 for which the Route_Finder returns Saved_Routes with the same ordered Actions at N1 and at N2, THE Trust_Score returned for N2 SHALL be lower than or equal to the Trust_Score returned for N1.
4. FOR ALL pairs of Saved_Routes R1 and R2 computed for the same valid Time_Value for "now", where R1's Last_Confirmed is earlier than or equal to R2's and R1's lowest Confidence is lower than or equal to R2's, THE Trust_Score of R1 SHALL be lower than or equal to the Trust_Score of R2.
5. FOR ALL Menu_Trees T, Goal_Labels G and valid Time_Values N, THE Route_Finder SHALL return the same Trust_Score each time it is called with T, G and N.
6. IF the given Time_Value for "now" is earlier than the Saved_Route's Last_Confirmed, THEN THE Route_Finder SHALL return the Trust_Score it would return if "now" equalled the Saved_Route's Last_Confirmed.
7. IF the given Time_Value for "now" is not a whole number from 0 to 9,007,199,254,740,991 inclusive, THEN THE Route_Finder SHALL return an error naming the Time_Value as invalid, return no Route_Result, and leave the given Menu_Tree unchanged.

### Requirement 8: Feeding the live menu map

**User Story:** As the web app, I want the tree as plain data with the current call's branch marked, so that I can draw the menu map and highlight where the call is now.

#### Acceptance Criteria

1. THE Map_View_Builder SHALL return a Map_View that holds the Menu_Tree's Company_Id and lists every Node of the Menu_Tree exactly once. Each Node is listed after its parent Node, and each entry has:
   - its Node_Id;
   - its kind (Start_Node, Prompt_Node or Outcome_Node);
   - its Outcome_Kind, for Outcome_Nodes only;
   - its stored text: the prompt text for a Prompt_Node, the message text for a `message` Outcome_Node, and null for every other Node;
   - its Confidence, for Prompt_Nodes only;
   - its Goal_Labels;
   - its depth, which is the number of Edges between the Start_Node and the Node (0 for the Start_Node).
2. THE Map_View_Builder SHALL list every Edge of the Menu_Tree exactly once, in the same order as the child Nodes they lead to. Each entry has:
   - its parent Node_Id and child Node_Id;
   - its Action, given as the Action's kind (key, speech, wait or connect), plus the keys in order for a Key_Action or the phrase for a Speech_Action;
   - its First_Heard and Last_Confirmed;
   - whether the Branch is the Current_Branch or a Superseded_Branch, equal to what the Branch_Status_Function returns for the Edge's child Node_Id.
3. WHEN given an Active_Path of n Path_Steps, THE Map_View_Builder SHALL match each Path_Step to a Branch by the same matching the Merge uses (Requirement 3). It SHALL then:
   - mark as active the Start_Node and each Node and Edge the Active_Path passes through, whether the Branch is a Current_Branch or a Superseded_Branch, so that exactly n + 1 Nodes and n Edges are active;
   - mark the Node reached by the last Path_Step as the one Node the call is at now.
4. WHEN given no Active_Path, THE Map_View_Builder SHALL mark no Node or Edge as active and no Node as the one the call is at now.
5. IF the Active_Path's Company_Id differs from the Menu_Tree's Company_Id, or the Active_Path is a Call_Path the Merge would reject (Requirement 2), THEN THE Map_View_Builder SHALL return the Path_Error the Merge would return and no Map_View.
6. IF a Path_Step of the Active_Path matches no Branch under the Node reached by the step before it, THEN THE Map_View_Builder SHALL return a Path_Error naming the first such Path_Step and no Map_View.
7. THE Map_View_Builder SHALL leave the given Menu_Tree and Active_Path unchanged.
8. FOR ALL Menu_Trees T and Active_Paths A, the Map_View of T and A SHALL hold only strings, finite numbers, booleans, null, arrays and plain objects, with no undefined values. Turning it into JSON text and reading that text back SHALL give a value equal to the Map_View.
9. FOR ALL Menu_Trees T and Valid_Call_Paths P, every Node_Id in the Map_View of T SHALL appear in the Map_View of the result of merging P into T with the same parent Node_Id and the same kind, so that the web app can keep drawn Nodes in place as the tree grows.
10. FOR ALL Menu_Trees T1 and T2 that are equal under Tree_Equality, and any Active_Path A, THE Map_View_Builder SHALL return equal Map_Views, with Nodes and Edges in the same order, for T1 with A and T2 with A.

### Requirement 9: Saving a tree

**User Story:** As the server, I want to turn a tree into JSON text, so that I can store it.

#### Acceptance Criteria

1. WHEN the Serializer is given a Menu_Tree produced by the Menu_Map, THE Serializer SHALL return, without throwing, JSON text that parses as one JSON object. That object SHALL hold the Current_Schema_Version, the Company_Id, every Node with its Node_Id and field values, and every Edge with its Action, First_Heard and Last_Confirmed. Superseded_Branches SHALL be included.
2. THE Serializer SHALL write only the Current_Schema_Version and the fields of the Menu_Tree it was given, so the JSON text holds no time of saving and nothing that differs between two calls with the same Menu_Tree.
3. WHEN the Serializer is given a Menu_Tree, THE Serializer SHALL leave that Menu_Tree unchanged, field for field.
4. FOR ALL Menu_Trees T1 and T2 equal under Tree_Equality, THE Serializer SHALL write identical JSON text. This SHALL hold whatever order the Nodes and Edges of T1 and T2 were added in, and on every call to the Serializer.
5. FOR ALL Menu_Trees T produced by the Menu_Map, loading the Serializer's output for T with the Loader SHALL give a Menu_Tree equal to T under Tree_Equality, with no Load_Error (round trip). The generated trees SHALL include:
   - a Menu_Tree that holds only the Start_Node;
   - Outcome_Nodes of every Outcome_Kind;
   - Superseded_Branches;
   - every kind of Action;
   - texts and Goal_Labels of any characters, from 1 to Max_Text_Length characters long, including quotes, backslashes, line breaks and non-English letters;
   - Menu_Trees at Max_Depth, Max_Children, Max_Labels and Max_Nodes.

   Every Time_Value and every Confidence SHALL load back as exactly the same number.
6. FOR ALL Menu_Trees T produced by the Menu_Map, saving T, loading it and saving it again SHALL give JSON text identical to the first save.

### Requirement 10: Loading a tree

**User Story:** As the server, I want to turn stored JSON back into a tree, including trees saved by older versions, and to get a clear error for anything else, so that a bad record never becomes a half-loaded tree.

#### Acceptance Criteria

1. WHEN given JSON text whose top-level value is an object with a Schema_Version from 1 up to the Current_Schema_Version inclusive, and which describes a valid Menu_Tree for that Schema_Version, THE Loader SHALL return the Menu_Tree in the shape of the Current_Schema_Version, keeping every Node_Id and every stored value from the text.
2. IF the JSON text's top-level value is not an object, or has no Schema_Version, or has a Schema_Version that is not a whole number (a string such as `"1"` counts as not a whole number), THEN THE Loader SHALL return a Load_Error with code `missing_version`.
3. IF the Schema_Version is a whole number higher than the Current_Schema_Version or lower than 1, THEN THE Loader SHALL return a Load_Error with code `unsupported_version` that names the version found.
4. IF the text is not valid JSON, including the empty string and text that has anything other than white space after the JSON value, THEN THE Loader SHALL return a Load_Error with code `invalid_json`.
5. IF the JSON does not have the shape of a Menu_Tree for its Schema_Version, meaning a required field is missing, a field has the wrong type, a field is not part of that shape, or a value is outside what Requirements 1 and 2 allow (for example a Confidence outside 0 to 1, a Time_Value that Requirement 2 rejects, a Key_Action that is empty or holds a character other than `0`–`9`, `*` or `#`, a Speech_Action phrase that is empty after trimming spaces, an Outcome_Kind other than the five in the Glossary, or a Company_Id that breaks a rule of Requirement 1, criterion 12), THEN THE Loader SHALL return a Load_Error with code `invalid_shape`. The Load_Error SHALL name the first bad field, in the order fields appear in the text, as the chain of field names and list positions from the top-level value.
6. IF the JSON describes a structure that breaks a rule of Requirement 1 (more than one Start_Node, a Node with no parent or two parents, a cycle, an Outcome_Node with children, duplicate Node_Ids, a misplaced Connect_Action, or First_Heard later than Last_Confirmed) or the rule of Requirement 3, criterion 7 (two child Nodes of one parent Node, reached through the same Action, that the Merge would judge as matching each other), THEN THE Loader SHALL return a Load_Error with code `invalid_tree` that names the rule broken and the Node_Id of one Node involved.
7. IF the JSON describes a Menu_Tree that breaks any Limit, THEN THE Loader SHALL return a Load_Error with code `limit_exceeded` that names the Limit and its value.
8. WHEN the Loader returns a Load_Error, THE Loader SHALL return no Menu_Tree, not even a partial one.
9. THE Loader SHALL report invalid input by returning a Load_Error value rather than by throwing, including for JSON nested deeper than Max_Depth.
10. THE Menu_Map test suite SHALL keep, for every Schema_Version that has been released, one saved JSON sample and the Menu_Tree that sample must load as, and THE Loader SHALL load each sample without a Load_Error into a Menu_Tree equal under Tree_Equality to the expected Menu_Tree.
11. WHEN the saved shape of a Menu_Tree changes, THE Menu_Map SHALL raise the Current_Schema_Version by 1, keep a reader for every earlier Schema_Version, and add a saved sample for the new Schema_Version as criterion 10 requires.
12. FOR ALL strings S, THE Loader SHALL return either a Menu_Tree or a Load_Error, SHALL finish without throwing, and SHALL return equal results each time it is called with S.
13. THE Menu_Map SHALL set the Current_Schema_Version to 1 in its first release.
14. FOR ALL strings S for which the Loader returns a Menu_Tree, THE Menu_Tree SHALL meet every rule of Requirement 1, the rule of Requirement 3, criterion 7, and every Limit (a loaded tree is never half-valid).
15. IF the JSON text has problems that match more than one Load_Error code, THEN THE Loader SHALL return the first code that applies in this order: `invalid_json`, `missing_version`, `unsupported_version`, `invalid_shape`, `invalid_tree`, `limit_exceeded`.

### Requirement 11: Limits on tree growth

**User Story:** As the operator, I want hard limits on how large a tree can grow, so that a hostile or broken call cannot make a stored tree grow without bound.

#### Acceptance Criteria

1. THE Menu_Map SHALL export Max_Depth, Max_Children, Max_Text_Length, Max_Labels and Max_Nodes as named constants, each a whole number of at least 1.
2. THE Design_Document SHALL give the value of each Limit and the reason for it, SHALL state in bytes the largest stored item size the server can afford, and SHALL show that the Serializer's JSON text for a Menu_Tree at every Limit at once fits within that size, with a test in the Menu_Map test suite that checks it.
3. IF a Path_Step matches no existing Branch, and the new Node it needs would be more than Max_Depth Edges from the Start_Node, would give its parent Node more than Max_Children child Nodes (counting Superseded_Branches), or would make the Menu_Tree hold more than Max_Nodes Nodes, THEN THE Merge SHALL return a Merge_Result whose Menu_Tree holds the Path_Steps before that Path_Step merged and no part of that Path_Step or any later one, plus one Limit_Report for each of those Limits the Path_Step would break, with the first Path_Step counted as index 0.
4. IF a prompt text, `message` text, Speech_Action phrase or Goal_Label in a Path_Step is longer than Max_Text_Length characters after its leading and trailing white space is trimmed, counted as Unicode code points, THEN THE Merge SHALL trim that white space first, store and match on only the first Max_Text_Length characters of the trimmed text, and go on merging the later Path_Steps. It SHALL return exactly one Limit_Report naming Max_Text_Length and that Path_Step's index, however many texts in that Path_Step were shortened.
5. IF adding a Path_Step's Goal_Labels would give a Node more than Max_Labels Goal_Labels, THEN THE Merge SHALL keep every Goal_Label the Node already carries, add the Goal_Labels it does not yet carry (after any shortening under criterion 4) in a fixed order that depends only on the Goal_Label texts until the Node carries Max_Labels, leave out the rest, go on merging the later Path_Steps, and return one Limit_Report naming Max_Labels and that Path_Step's index.
6. FOR ALL Menu_Trees T that satisfy every Limit, including a Menu_Tree that holds only the Start_Node, and all sequences of Call_Paths merged one after another into T (keeping the tree unchanged after a Path_Error), the resulting Menu_Tree SHALL satisfy every Limit, and the Loader SHALL load the Serializer's JSON text for it without a Load_Error.
7. FOR ALL Menu_Trees T that satisfy every Limit and Valid_Call_Paths P, WHEN merging P into T returns a Limit_Report, merging P again into the result SHALL give a Menu_Tree equal to that result under Tree_Equality, and the same list of Limit_Reports.
8. IF a Key_Action holds more keys than Max_Text_Length, THEN THE Merge SHALL keep the Path_Steps before that Path_Step merged, merge no part of that Path_Step or any later one, and return exactly one Limit_Report naming Max_Text_Length and that Path_Step's index, even when a text in that Path_Step is also longer than Max_Text_Length. Example tests check this criterion with a key string built at test time. The fast-check generators never produce such a Key_Action, because Requirement 17, criterion 11 limits them to 1 to 6 key presses.
9. WHEN the Merge returns a Merge_Result with a Menu_Tree, THE Merge SHALL:
   - list its Limit_Reports in rising Path_Step index, with reports for the same Path_Step in a fixed order of Limit that the Design_Document gives, and with none for any Path_Step after the one where the merge stopped;
   - return an empty list when no Path_Step broke a Limit, even when the Menu_Tree is exactly at a Limit;
   - give no Limit_Report for a Node_Id collision;
   - set the `collision` field to null when no Path_Step would give two different Nodes the same Node_Id;
   - otherwise set the `collision` field to a Collision_Report naming the shared Node_Id and the index of the first such Path_Step, keep the earlier Path_Steps merged, merge no part of that Path_Step or any later one, and list no Limit_Report for that Path_Step or any later one.

### Requirement 12: Pure functions

**User Story:** As a developer, I want every function in the package to be pure, so that the same input always gives the same output and the property tests mean something.

#### Acceptance Criteria

1. THE Menu_Map SHALL take every time value it uses only from a Time_Value argument passed in by the caller.
2. FOR ALL exported functions and inputs, THE Menu_Map SHALL leave every argument unchanged, checked by comparing a deep copy of each argument taken before the call with the argument after the call. This includes calls that return a Path_Error, a Load_Error or a No_Route.
3. IF source in `packages/menu-map/src` reads the clock (`Date.now`, `Date()` or `new Date()` with no arguments, `performance.now`), uses `Math.random`, uses `crypto` as a global or as an import, or imports a Node.js built-in module (with or without the `node:` prefix, by static `import`, dynamic `import()` or `require`), THEN THE Lint_Check SHALL fail and report one error for each such use, naming its file and line.
4. IF source in `packages/menu-map/src` uses `fetch`, `XMLHttpRequest`, `WebSocket`, `process`, `console`, `setTimeout`, `setInterval`, `setImmediate` or `queueMicrotask`, whether directly or through `globalThis`, THEN THE Lint_Check SHALL fail and report one error for each such use, naming its file and line.
5. FOR ALL exported functions and pairs of deep-equal inputs, THE Menu_Map SHALL return equal results for the two calls, judged by Tree_Equality for Menu_Trees and by deep equality for every other result. This holds whatever other exported functions were called before or between the two calls.
6. WHEN the Lint_Check runs on source in `packages/menu-map/src` that uses none of the forms listed in criteria 3 and 4, including source that calls `new Date` with a Time_Value argument, THE Lint_Check SHALL report none of the errors in criteria 3 and 4.

### Requirement 13: Workspace set-up

**User Story:** As a developer, I want the repository set up as a pnpm workspace with TypeScript, Vitest and fast-check, so that this package and the ones after it build and test the same way.

#### Acceptance Criteria

1. THE Workspace SHALL be a pnpm workspace at the repository root whose packages are exactly the folders matching `apps/*` and `packages/*` that contain a `package.json`, and SHALL NOT list, install dependencies for, build, test, type-check or lint any folder under `spikes/`, including the spike folders that hold their own `package.json` and lockfile.
2. THE Workspace SHALL declare Node.js 24 LTS (major version 24 only) as the required Node.js version, and SHALL pin pnpm to one exact version written as major.minor.patch.
3. IF a Developer runs `pnpm install` at the repository root with a Node.js major version other than 24, THEN THE Workspace SHALL stop the install, exit with a non-zero code, and print an error naming the required Node.js version.
4. WHEN a Developer runs `pnpm install --frozen-lockfile` at the root of a fresh clone that has no `.env` file and no keys, THE Workspace SHALL install every workspace package from the single lockfile at the repository root and exit with code 0.
5. THE Workspace SHALL type-check every TypeScript file in every workspace package, test files included, with the TypeScript `strict` option on, and no package SHALL turn off any check that `strict` enables.
6. THE Menu_Map SHALL be the workspace package named `@on-hold/menu-map` in `packages/menu-map`.
7. WHEN a Developer runs `pnpm test` at the repository root, THE Workspace SHALL run every `*.test.ts`, `*.property.test.ts` and `*.replay.test.ts` file in every workspace package once, with no watch mode and with no `.env` file, keys or network access, and exit with code 0 if every test passes, or with a non-zero code if any test fails, any test file fails to load, or no test file is found.
8. WHEN a Developer runs `pnpm typecheck` or `pnpm lint` at the repository root, THE Workspace SHALL check every workspace package and exit with code 0 only if the check reports no errors and no warnings, and with a non-zero code otherwise.
9. THE Menu_Map SHALL keep example tests in `test/*.test.ts`, fast-check properties in `test/*.property.test.ts`, and Regression_Tests in `test/regressions/`, one shrunk counterexample per Regression_Test, and `pnpm test` SHALL run all three groups.
10. IF a fast-check property fails, THEN THE Workspace SHALL print in the `pnpm test` output the name of the property, the seed, the shrink path and the shrunk counterexample, such that running that property again with the printed seed and shrink path produces the same shrunk counterexample.
11. THE Menu_Map's fast-check properties SHALL each run the same fixed number of cases, at least 100, taken from one shared setting in `packages/menu-map`, and no property SHALL set its own number of cases.

### Requirement 14: Continuous integration

**User Story:** As a developer, I want every push checked by GitHub Actions with no keys, so that broken code is caught before anyone relies on it.

#### Acceptance Criteria

1. WHEN a commit is pushed to any branch, THE CI_Workflow SHALL start one run for that commit. The run installs dependencies from the committed lockfile without changing it, then runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and the Phone_Number_Check as four separate steps, and the run shows each step's own pass or fail result.
2. THE CI_Workflow SHALL use the Node.js 24 LTS version and the pnpm version that the Workspace declares (Requirement 13, criterion 2), and SHALL print both versions in the run log.
3. THE CI_Workflow SHALL reference no repository secrets, no organisation secrets and no environment variables holding keys, and SHALL pass on a copy of the repository that has no secrets set.
4. THE CI_Workflow SHALL run the `pnpm test` step with outbound network access blocked, so that any test that tries to open a network connection fails that step.
5. IF the install step finds that the lockfile does not match the Workspace's package manifests, or if any step exits with a non-zero code, THEN THE CI_Workflow SHALL mark the run as failed.
6. IF one of the four check steps fails, THEN THE CI_Workflow SHALL still run the remaining check steps in the same run, so that one run reports every failing check.
7. IF a run lasts longer than 15 minutes, THEN THE CI_Workflow SHALL stop the run and mark it as failed.

### Requirement 15: Import boundaries

**User Story:** As a developer, I want lint rules that keep spikes out of product code and keep the menu map free of other repository code, so that the package stays pure and throwaway code never ships.

#### Acceptance Criteria

1. THE Lint_Check SHALL count each of the following, in any `.ts`, `.tsx`, `.js`, `.mjs` or `.cjs` file it checks, as an import: a static `import` (including `import type`), an `export ... from`, a dynamic `import()` with a string literal, and a `require()` with a string literal.
2. IF a file outside the `spikes/` folder at the repository root has an import whose relative or absolute path resolves to a file or folder inside `spikes/`, THEN THE Lint_Check SHALL fail.
3. IF a file in `packages/menu-map` has an import of any `@on-hold/` package other than `@on-hold/menu-map`, or of any subpath of such a package, THEN THE Lint_Check SHALL fail.
4. IF a file in `packages/menu-map` has an import whose relative or absolute path resolves to a file or folder outside `packages/menu-map`, THEN THE Lint_Check SHALL fail.
5. IF the `package.json` of `packages/menu-map` lists one or more entries under `dependencies`, `peerDependencies` or `optionalDependencies`, THEN THE Lint_Check SHALL fail; entries under `devDependencies` SHALL NOT cause a failure.
6. WHEN the Lint_Check fails under criterion 2, 3, 4 or 5, THE Lint_Check SHALL exit with a non-zero status and report the file path and line number of each import or entry that breaks the rule, together with the rule it breaks.
7. THE Lint_Check SHALL leave every file inside the `spikes/` folder out of the files it checks, so that a file in `spikes/` with any lint problem, including an import between two spikes, does not change the Lint_Check's exit status.

### Requirement 16: Regression tests from counterexamples

**User Story:** As a developer, I want every shrunk counterexample kept as a test, so that a bug fast-check found once stays fixed.

#### Acceptance Criteria

1. WHEN a fast-check property in the Menu_Map reports a counterexample, THE Developer SHALL add a Regression_Test that holds the shrunk counterexample, in the same commit as the fix to the Menu_Map code.
2. THE Regression_Test SHALL hold exactly one shrunk counterexample, written in the test file as a literal value, and SHALL name in its test title the property it came from and the seed fast-check reported.
3. THE Regression_Test SHALL check the same condition as the property it names, on its own counterexample only, with no generated values and no randomness, so that it gives the same result on every run.
4. WHEN `pnpm test` runs at the repository root, locally or in the CI_Workflow, THE Workspace SHALL run every Regression_Test with no keys and no network access.
5. IF any Regression_Test fails, THEN THE CI_Workflow SHALL report the run as failed.
6. IF a Regression_Test fails, THEN THE Developer SHALL fix the Menu_Map code, and SHALL NOT skip, weaken or delete the Regression_Test or change its counterexample.
7. IF a property fails and the Developer believes the property itself is wrong, THEN THE Developer SHALL show the User the shrunk counterexample, the property's name and the reason the property is believed wrong, and SHALL leave the property and its tests unchanged until the User decides.

### Requirement 17: No phone numbers

**User Story:** As the operator, I want no phone number in this package's source, tests or test data, so that no real number is ever committed.

#### Acceptance Criteria

1. THE Menu_Map SHALL identify companies only by Company_Id in source, tests, test data and Regression_Tests, and SHALL accept no phone number in place of a Company_Id.
2. WHEN the CI_Workflow runs the Phone_Number_Check, THE Phone_Number_Check SHALL scan every file tracked by git in the pushed commit that holds no NUL byte, including files under `.kiro`, `spikes` and `docs` and the `.env.example` file.
3. IF a scanned file holds `+` followed by 8 to 15 digits, where a single space, hyphen, dot or pair of parentheses may sit between any two digits, THEN THE Phone_Number_Check SHALL fail.
4. IF a scanned file holds 10 digits written as groups of 3, 3 and 4 digits separated by a space, hyphen or dot, with or without parentheses around the first group, THEN THE Phone_Number_Check SHALL fail.
5. WHEN a scanned file holds a run of digits that matches neither form in criteria 3 and 4, such as a Time_Value, a count or a date, THE Phone_Number_Check SHALL pass that run.
6. IF the Phone_Number_Check fails, THEN THE Phone_Number_Check SHALL exit with a failing status and list the file path and line number of every match, showing each match with every digit masked except at most the last two.
7. THE Phone_Number_Check SHALL have no allow-list and no way to skip a file or line, so a reserved fictional number in the 555-01XX range fails the same as any other number.
8. WHEN a committed file needs to show the format of a phone number, THE Developer SHALL write the example with the letter `X` in place of every digit after the country code, for example `+1XXXXXXXXXX`.
9. WHEN a test of the Phone_Number_Check needs a sample phone number, THE Developer SHALL build the sample at test time from pieces that, as committed, match neither form in criteria 3 and 4.
10. THE Developer SHALL write fast-check generators that produce Company_Ids that are kebab-case and start with a letter.
11. THE Developer SHALL write fast-check generators that produce Key_Actions of 1 to 6 key presses, which is shorter than a 7-digit local number.

## Decisions for review

These choices are written into the requirements above. Confirm or change each before the design starts.

- **No counters on branches.** A Branch stores only First_Heard and Last_Confirmed. A count would break "merging the same path twice changes nothing". Trust comes from recency and Confidence instead (Requirement 1.6, Requirement 7).
- **Current branch is derived from time.** The Branch with the latest Last_Confirmed is current, and the status is never stored (Requirement 5.2, 5.5).
- **A dropped call never hides a working route.** A `cut_off` or `unknown` ending never replaces a prompt or a Known_Outcome as current (Requirement 5.2, 5.3).
- **A late-recorded older call never changes the current branch** (Requirement 5.10).
- **Routes use current branches only.** If the only way to a department goes through a Superseded_Branch, the Route_Finder returns `only_superseded` and the call engine listens live (Requirement 6.8).
- **Route tie rule:** latest Last_Confirmed first, then the longer route, then a fixed rule on the tree (Requirement 6.3).
- **Text matching is by Normal_Form.** Fuzzy matching (edit distance) is ruled out because it is not transitive, and transitivity is what makes content-based Node_Ids and order independence work (Requirement 3.14, 3.15, 4.6, 4.10). Besides case, punctuation and spacing, the Normal_Form turns the whole-word number words zero to nine into digits, `star`, `pound` and `hash` into `*` and `#`, and the listed contractions into full words (Requirement 3.16 to 3.18). Plurals, filler words and homophones are left to the design, which may add rules only inside the Normal_Form and must give each one's reason (Requirement 3.19 to 3.22).
- **Apostrophes are kept where they mark a listed contraction and ignored elsewhere.** So "company's" matches "companys", but "were" never matches "we are": a word with no apostrophe is never read as a contraction (Requirement 3.2, 3.18).
- **Decided by the User: digits win over punctuation.** Punctuation and apostrophes are ignored except where the mark touches a whole-word number word or key name, or would make or unmake one. There the digit rule decides, so "one-two" and "onetwo" are not the same (Requirement 3.2, 3.11).
- **Decided by the User: a speech Edge keeps the latest phrase.** The phrase from the hearing with the latest Path_Step Time_Value is stored, with ties broken by UTF-16 code-unit order, so merge order never changes the tree (Requirement 3.8, 4.4, 4.8, 4.10).
- **Prompts that differ in digits never match,** comparing the digits after whole-word number words become digits and before any other change, so a saved route can't press the wrong key (Requirement 3.11). Design rules may never add, remove, reorder or change a digit, which rules out homophones such as "for" to "four" and words such as "first" (Requirement 3.22).
- **Goal_Labels are stored trimmed and lower case** (Requirement 4.5).
- **Decided by the User: over-long text is trimmed, then cut and reported.** The Merge trims leading and trailing white space first and counts length after trimming, so a cut never leaves only white space. A long recorded message still draws on the map (Requirement 11.4).
- **Decided by the User: over-long Key_Actions stop the merge** instead of being cut, since a shortened key sequence is a different Action. Example tests build the long key string at test time; generators stay at 1 to 6 presses (Requirement 11.8, 17.11).
- **Decided by the User: a Node_Id collision is reported apart from limits.** The Merge stops at that Path_Step and fills the Merge_Result's `collision` field, which is null otherwise. The Limit_Report list is unchanged (Requirement 4.1, 11.9).
- **Structural limits stop the merge, and only when a new Node is needed.** Steps before the limit are kept. Superseded_Branches count towards Max_Children. Nothing is dropped to make room (Requirement 5.9, 11.3).
- **Max_Labels and Max_Nodes are added** to the three limits asked for. Depth and children alone allow a tree far larger than one stored item can hold.
- **No pruning.** Once a tree reaches Max_Nodes, new branches are reported and not stored. Pruning old Superseded_Branches is left to a later spec.
- **Step-by-step merging is allowed.** The server can merge a call in progress after each step to drive the live map, and the end result matches merging once (Requirement 4.11).
- **Decided by the User: invalid Company_Id errors leave the given value out,** in case it is a phone number. For the Merge, an invalid Company_Id gives `invalid_company_id` with the broken rule, checked just before the Company_Id mismatch and before any Path_Step fault (Requirement 1.12, 2.13, 2.15).
- **The phone-number check has no allow-list.** The example number in the comment in `.env.example` must be rewritten as `+1XXXXXXXXXX`. That is done in the tasks, not now (Requirement 17.2, 17.7, 17.8).
- **Generators keep Key_Actions to 1 to 6 presses** (Requirement 17.11).
- **CI blocks network during the test step,** with the method left to the design, and stops a run after 15 minutes. The 15 minutes is a chosen value, not a measured one (Requirement 14.4, 14.7).
- **Current_Schema_Version starts at 1.** Every released version keeps a saved sample and a reader (Requirement 10.10, 10.11, 10.13).
