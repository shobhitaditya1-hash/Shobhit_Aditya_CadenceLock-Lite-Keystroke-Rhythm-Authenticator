# Cadence — Keystroke Dynamics Authenticator

A browser-based keystroke dynamics demo built with Vanilla HTML5, CSS3, and JavaScript (ES6+). You enroll a passphrase together with its natural typing rhythm, then verify both the phrase and the cadence.

## Live demo

![Cadence live demo showing the Verify tab with the live cadence chart](./live_demo.png)

The screenshot shows the **Verify** tab after a failed attempt. The passphrase was typed correctly (13 keystrokes, 12 intervals, 191 ms mean interval), but the status line reads `Access denied · 21% average timing deviation; 7/12 intervals within tolerance` because the tolerance slider was at 25% and five of the twelve intervals drifted further than that from the enrolled profile. In the **Live cadence** chart, purple bars are the enrolled average for each inter-key gap and cyan bars are what was just typed.

## Vercel Link
https://cadencelock-keystroke-rhythm-authen-zeta.vercel.app/

## Features

- Enroll a typing rhythm over three attempts
- Store the averaged interval profile in browser `localStorage`
- Verify the passphrase and its inter-key timing pattern
- Adjust the timing tolerance
- Visualize expected and actual intervals
- Ignore held-key repeats and handle Backspace corrections
- Block paste and drag-and-drop input

## How it works

All logic lives in `script.js`. Every keystroke is captured in one object, `state.active`, which holds four things that are always kept in step with each other:

```js
state.active = { text: "", times: [], intervals: [], lastTime: null };
```

- `text` is the phrase typed so far
- `times` has one `performance.now()` timestamp per character in `text`
- `intervals` has the gap between each pair of consecutive characters
- `lastTime` is the timestamp of the most recent surviving character

The invariant is `times.length === text.length` and `intervals.length === text.length - 1`. The input's visible value is always overwritten from `state.active.text`, so the browser never edits the field on its own.

### Question 1: 5 letters, Backspace twice, then hold Shift for a capital letter

**Where the code is:** the `handleKeydown` function in `script.js`, with three branches that matter: the Backspace branch, the "ignore non-printable keys" guard, and the printable-key branch.

**Step 1: typing 5 letters.** Each letter goes through the printable-key branch:

```js
const now = performance.now();
const active = state.active;
if (active.text.length >= 80) { event.preventDefault(); return; }
active.text += event.key;
active.times.push(now);
if (active.lastTime !== null) active.intervals.push(now - active.lastTime);
active.lastTime = now;
// Keep the DOM value in sync with accepted key events only.
event.preventDefault();
input.value = active.text;
```

After 5 letters: `text.length = 5`, `times.length = 5`, `intervals.length = 4`.

The handler calls `event.preventDefault()` and writes `input.value = active.text` itself. The browser never inserts the character, so the text and the timestamps can only change together. A `beforeinput` listener also cancels every input type except `deleteContentBackward`, which blocks insertion paths that did not come through `keydown`.

**Step 2: pressing Backspace twice.** Each press runs the Backspace branch, which removes the last character and its timing data together:

```js
if (event.key === "Backspace") {
  event.preventDefault();
  const active = state.active;
  if (active.text.length) {
    active.text = active.text.slice(0, -1);
    active.times.pop();
    active.intervals.pop();
    active.lastTime = active.times.length ? active.times[active.times.length - 1] : null;
    input.value = active.text;
    ...
  }
  return;
}
```

After two Backspaces: `text.length = 3`, `times.length = 3`, `intervals.length = 2`. Then `lastTime` is rewound to the timestamp of the 3rd character (`times[2]`), not the time of the Backspace presses. Backspace is never recorded as a keystroke, and the deleted characters leave no trace in the timing data.

**Step 3: holding Shift for a capital letter.** Pressing Shift fires its own `keydown` with `event.key === "Shift"`. Its key name is longer than one character, so it is dropped by this guard:

```js
if (event.repeat || event.isComposing || event.key.length !== 1) {
  if (event.key.length === 1 || event.isComposing) event.preventDefault();
  return;
}
```

Shift gets no timestamp and adds nothing to the text. The auto-repeat events fired while Shift (or any key) is held also have `event.repeat === true`, so they are ignored too. When the letter is pressed while Shift is down, the browser reports `event.key` as `"A"` (already capitalised), so the printable-key branch records `"A"` and the passphrase check later compares the correct case. A further guard rejects `Alt`, `Ctrl` and `Meta` combinations so shortcuts never enter a sample.

**Final state:** `text` has 4 characters (3 kept + the capital), `times` has 4 timestamps and `intervals` has 3, all consistent with the text on screen.

**One behaviour to be aware of:** because `lastTime` is rewound to the 3rd character, the interval recorded for the new 4th character is `now - times[2]`. That gap includes the time spent pressing Backspace twice and reaching for Shift, so it will be longer than a normal inter-key gap. This is a deliberate trade-off. The enrolled profile reflects the rhythm of clean entries, and a corrected entry simply scores worse on that gap.

### Question 2: saved gap of 200 ms, typed in 300 ms

**Where the code is:** the `compareTiming` function in `script.js`, called from `verifyAttempt` with the slider value.

```js
function compareTiming(actual, expected, tolerancePercent) {
  if (actual.length !== expected.length || !actual.length) return { pass: false, score: 0, error: Infinity };
  const errors = actual.map((value, i) => Math.abs(value - expected[i]) / Math.max(expected[i], 1));
  const meanError = errors.reduce((s, n) => s + n, 0) / errors.length;
  const within = errors.filter(error => error <= tolerancePercent / 100).length;
  const score = Math.max(0, Math.round((1 - meanError) * 100));
  return { pass: errors.every(error => error <= tolerancePercent / 100), score, error: meanError * 100, within };
}
```

**The exact score.** For each gap the error is relative to the *saved* value:

```
error = |300 - 200| / max(200, 1) = 100 / 200 = 0.5   (50%)
```

If that is the only gap, `meanError = 0.5` and

```
score = round((1 - 0.5) * 100) = 50
```

So the code gives a **score of 50** (reported as 50% average timing deviation). Typing it in 100 ms instead of 300 ms would also give 50%, because the error is always divided by the saved gap.

**What the slider changes.** The slider value is read only when you press **Verify identity** (`Number($("tolerance").value)`), and it is the `tolerancePercent` argument above. It does **not** change the score or the error, which depend only on the timings. It changes two things:

| Slider | `within` (gaps ≤ tolerance) | `pass` |
| --- | --- | --- |
| 25% (default) | 0 of 1 | `false`, access denied |
| 49% | 0 of 1 | `false`, access denied |
| 50% | 1 of 1 | `true`, access granted |
| 80% (max) | 1 of 1 | `true`, access granted |

The 300 ms gap becomes acceptable exactly when the slider reaches 50%, because the check is `error <= tolerancePercent / 100`.

**Real passphrases have many gaps.** `pass` uses `errors.every(...)`, so a single gap outside tolerance fails the whole attempt, even if the average looks good. For example, with 3 gaps where only the first is 300 ms against 200 ms saved and the others match exactly:

- `meanError = (0.5 + 0 + 0) / 3 = 16.7%`, so `score = 83`
- at tolerance 25%: `within = 2 of 3`, so access is **denied**
- at tolerance 50%: `within = 3 of 3`, so access is **granted**

The score (similarity) is shown only on success (`Access granted · cadence similarity 83%`). On failure the status shows the average deviation and the `within / total` count instead, as in the screenshot above.

## Security note

This is an educational prototype, not production-grade authentication. The profile is stored in localStorage and should not be used to protect real accounts or sensitive data. Do not use a real or reused password.
