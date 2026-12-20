# Cadence — Keystroke Dynamics Authenticator

A browser-based keystroke dynamics demo built with Vanilla HTML5, CSS3, and JavaScript (ES6+).

![Cadence live demo showing the Verify tab with the live cadence chart](./live_demo.png)

## Run locally

Open `index.html` in a modern browser, or serve this folder with a local static server.

## Features

- Enroll a typing rhythm over three attempts
- Store the averaged interval profile in browser `localStorage`
- Verify the passphrase and its inter-key timing pattern
- Adjust the timing tolerance
- Visualize expected and actual intervals
- Ignore held-key repeats and handle Backspace corrections
- Block paste and drag-and-drop input

## Security note

This is an educational prototype, not production-grade authentication. The profile is stored in localStorage and should not be used to protect real accounts or sensitive data.
