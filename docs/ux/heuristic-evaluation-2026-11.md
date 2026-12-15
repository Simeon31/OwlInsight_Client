# Heuristic Evaluation — OwlInsight Client (Baseline)

| | |
|---|---|
| **Date** | 2026-11-30 |
| **Version evaluated** | `develop` @ `9b7855c` (+ fixes listed below) |
| **Method** | Heuristic evaluation against Nielsen's 10 Usability Heuristics |
| **Evaluators** | 1 (expert review of UI and source). Re-run with 2–4 independent evaluators to reach the recommended coverage (~75% of issues). |
| **Scope** | Home (`/`), Language choice (`/language-choice`), Human language analysis (`/human-language-analysis`), Programming language analysis (`/programming-language-analysis`), shared header/footer |

## Severity scale (Nielsen)

| Rating | Meaning |
|---|---|
| 0 | Not a usability problem |
| 1 | Cosmetic — fix if time allows |
| 2 | Minor — low priority |
| 3 | Major — high priority |
| 4 | Catastrophe — must fix before release |

## Heuristics reference

| ID | Heuristic |
|---|---|
| H1 | Visibility of system status |
| H2 | Match between system and the real world |
| H3 | User control and freedom |
| H4 | Consistency and standards |
| H5 | Error prevention |
| H6 | Recognition rather than recall |
| H7 | Flexibility and efficiency of use |
| H8 | Aesthetic and minimalist design |
| H9 | Help users recognize, diagnose, and recover from errors |
| H10 | Help and documentation |

## Summary

| Severity | Found | Fixed | Partially fixed | Open |
|---|---|---|---|---|
| 4 | 2 | 1 | 1 | 0 |
| 3 | 6 | 4 | 1 | 1 |
| 2 | 12 | 4 | 3 | 5 |
| 1 | 4 | 0 | 0 | 4 |
| **Total** | **24** | **9** | **5** | **10** |

## Findings

| ID | Heuristic | Location | Issue | Sev | Recommendation | Status |
|---|---|---|---|---|---|---|
| HE-01 | H1 | Human / Programming analysis — results panel | After a successful request, results are never shown; only the small status text changes to "Analysis complete". | 4 | Render the response in the results panel. | **Fixed (Human)** — corrected text and suggestions from the English Language Analysis service, with Accept / Reject / Undo. **Partial (Programming)** — raw response display until its service is connected. |
| HE-02 | H1 | Analysis pages — Start button | No loading indicator; Start stays clickable during a request, allowing duplicate submissions. | 3 | Disable the button, change its label, show a loading state in the results panel. | **Fixed** |
| HE-03 | H1, H4 | Analysis pages — "Recent analysis" bar | Cards are hard-coded; clicking them only changes the status text, so they look functional but do nothing. | 3 | Hide the bar until history exists, or wire it to real data. | Open |
| HE-04 | H2 | Language choice — title | "Choose your profile" suggests an account profile; the choice is actually the type of content to analyze. | 2 | Rename, e.g. "What do you want to analyze?". | Open |
| HE-05 | H2 | Analysis pages — shortcut tip | Tip shows ⌘ to every user, including Windows/Linux users. | 2 | Show Ctrl or ⌘ based on platform. | **Fixed** |
| HE-06 | H2 | Programming analysis | Copy is reused from the human page: placeholder/aria-label say "text", empty state promises "tone, sentiment, readability", "Your text stays private". | 2 | Rewrite copy for code (e.g. "Paste or type the code…", "complexity, bugs, security"). | Open |
| HE-07 | H3 | Analysis pages | A running analysis cannot be cancelled. | 2 | Add a Cancel button backed by `AbortController`. | **Fixed (Human)** — Cancel button during analysis. Open (Programming). |
| HE-08 | H3 | Analysis pages — editor | No quick way to clear the editor. | 1 | Add a Clear action. | Open |
| HE-09 | H3 | Analysis pages | No back link or breadcrumb to change the analysis type; only the logo leads home. | 2 | Add "← Change analysis type" link to `/language-choice`. | Open |
| HE-10 | H4 | Header — Log in, Register, Get started | Links point to `#login`, `#register`, `#contact` and do nothing. | 3 | Hide until implemented, or point to real pages. | **Partially fixed** — Log in / Log out now use Keycloak. Register and Get started remain placeholders (kept as-is by decision, 2026-11-30). |
| HE-11 | H4 | Language choice — options | `<button>` nested inside `<a>` (invalid HTML, two tab stops per option); the "selected" state is never visible because navigation happens immediately. | 2 | Use a single `<a routerLink>` styled as the card. | **Fixed** — each option is a single link (`appAuthLink`); the unused "selected" state was removed. |
| HE-12 | H4 | Analysis pages | Section `aria-labelledby="human-language-analysis-title"` referenced a non-existent id. | 2 | Add the id to the page `<h1>`. | **Fixed** |
| HE-13 | H4 | Analysis pages | Site footer is missing, unlike Home and Language choice. | 1 | Add `<app-site-footer />` or document the intentional difference. | Open |
| HE-14 | H5 | Analysis pages — Start | Start is enabled with an empty editor; the problem is reported only after clicking. | 2 | Disable Start (with an explanatory hint) until content exists. | Open |
| HE-15 | H5 | Analysis pages — Paste / Upload | Paste and upload silently replace existing content. | 2 | Confirm before overwriting, or offer Undo. | Open |
| HE-16 | H5 | Analysis pages — Upload | No file-size check; Programming page accepts only `.txt`, so `.java`/`.cs` files are greyed out in the picker. | 2 | Validate size against the 12,000-char limit; accept source-code extensions on the Programming page. | **Partially fixed (Human)** — over-limit check (5,000 chars) with message and highlighted counter. Open for Programming (size check, source-code extensions). |
| HE-17 | H5, H9 | Programming analysis — Upload | File input called `updateCode` instead of `uploadCodeFile`, inserting a fake path (`C:\fakepath\…`) instead of the file contents. | 4 | Call the upload handler. | **Fixed** |
| HE-18 | H6 | Analysis pages — language selector | The selector silently toggles between two values; users can't see the available languages. | 2 | Use a dropdown/listbox that shows all options. | **Resolved (Human)** — English-only, toggle replaced by a fixed "English" label. Open (Programming: Java/C# toggle). |
| HE-19 | H7 | Analysis pages | "Press ⌘ + Enter to start" was advertised but not implemented. | 3 | Implement Ctrl/⌘+Enter in the editor. | **Fixed** |
| HE-20 | H8 | Home — eyebrow text | Eyebrow is a long question in uppercase, competing with the title. | 1 | Shorten to a few words. | Open |
| HE-21 | H9 | Analysis pages | Every failure showed the same "Analysis request failed", with no cause or next step. | 3 | Map failures (network, 400/422, 413, 429, 5xx) to plain-language messages with a Try again action. | **Fixed** |
| HE-22 | H10 | Home — "See how it works" | Link scrolled to the footer tagline; no explanation existed. | 3 | Add a "How it works" section. | **Fixed** |
| HE-23 | H10 | Analysis pages — category chips | Chips (Overview, Lexicon, Security…) have no explanation of what each covers. | 1 | Add tooltips or short descriptions. | Open |
| HE-24 | H1, H9 | Language choice → analysis pages (logged out) | Analysis pages require login; logged-out users who pick an option are redirected to Home with no explanation. | 2 | Show a message on Home ("Log in to start an analysis") or offer Log in from the language-choice cards. | **Fixed** — logged-out users who pick an option are sent to Keycloak and land directly on the chosen analysis page after login. Direct URL access while logged out still redirects to Home (route guard). |

## Fix log

| Date | Findings | Change |
|---|---|---|
| 2026-11-30 | HE-01 (partial), HE-02, HE-05, HE-12, HE-17, HE-19, HE-21, HE-22 | Loading/disabled state, response display, error mapping with retry, Ctrl/⌘+Enter shortcut with platform-aware tip, upload handler fix, heading id, "How it works" section on Home. |
| 2026-12-02 | HE-01 (Human), HE-07 (Human), HE-10 (partial), HE-16 (Human), HE-18 (Human); new HE-24 | Keycloak login/logout (realm `owlinsight-security`), analysis pages require login, Human page connected to the English Language Analysis service via the API Gateway: suggestions with Accept/Reject/Undo, corrected text with Copy, 5,000-char limit, staged wait messages with elapsed time, Cancel, locked editor, 3.5-minute timeout (above the service's 180s model limit). |
| 2026-12-02 | HE-11, HE-24 | Shared `AuthService` + `appAuthLink` directive for protected navigation (login then return to the chosen page); analyses also require login inside both analysis components; all error messages centralized in `AnalysisError` (`src/app/Models/analysis-error.ts`). |

## Next steps

1. Remaining severity-3 item: **HE-03** (placeholder recent history, kept as-is by decision); **HE-10** Register / Get started are likewise kept as placeholders for now.
2. Connect the Programming analysis page to its microservice and close the Programming halves of HE-01, HE-07, HE-16 and HE-18.
3. Re-run this evaluation with 2–4 independent evaluators; merge findings into a new dated report (`heuristic-evaluation-YYYY-MM.md`).
4. Follow up with a task-based usability test (~5 participants) and a SUS questionnaire; document it in the ISO/IEC 25062 (Common Industry Format) structure.
