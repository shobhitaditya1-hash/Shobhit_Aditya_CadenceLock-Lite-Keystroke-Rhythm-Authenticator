(() => {
      "use strict";
      const STORAGE_KEY = "cadence.keystroke-profile.v1";
      const $ = (id) => document.getElementById(id);
      const state = {
        mode: "enroll",
        samples: [],
        profile: null,
        active: { text: "", times: [], intervals: [], lastTime: null },
        lastAttempt: null
      };

      const enrollInput = $("enrollInput");
      const verifyInput = $("verifyInput");

      function setStatus(id, message, kind = "") {
        const el = $(id);
        el.textContent = message;
        el.className = "status" + (kind ? " " + kind : "");
      }

      function resetActive() {
        state.active = { text: "", times: [], intervals: [], lastTime: null };
        updateMetrics();
        renderBars([], currentExpected());
      }

      function currentExpected() {
        if (state.mode === "verify" && state.profile) return state.profile.intervals;
        if (state.mode === "enroll" && state.samples.length) return averageProfiles(state.samples).intervals;
        return [];
      }

      function averageProfiles(profiles) {
        const length = Math.min(...profiles.map(p => p.intervals.length));
        const intervals = Array.from({ length }, (_, i) =>
          profiles.reduce((sum, p) => sum + p.intervals[i], 0) / profiles.length
        );
        return { intervals };
      }

      function setMode(mode) {
        state.mode = mode;
        $("enrollPanel").classList.toggle("hidden", mode !== "enroll");
        $("verifyPanel").classList.toggle("hidden", mode !== "verify");
        $("enrollTab").setAttribute("aria-selected", String(mode === "enroll"));
        $("verifyTab").setAttribute("aria-selected", String(mode === "verify"));
        resetActive();
        refreshProfileUI();
      }

      function inputForMode() { return state.mode === "enroll" ? enrollInput : verifyInput; }

      function handleKeydown(event) {
        const input = event.currentTarget;
        if (event.ctrlKey || event.metaKey) {
          if (["v", "x"].includes(event.key.toLowerCase())) event.preventDefault();
        }
        if (event.key === "Insert" && event.shiftKey) event.preventDefault();
        if (event.key === "Backspace") {
          event.preventDefault();
          const active = state.active;
          if (active.text.length) {
            active.text = active.text.slice(0, -1);
            active.times.pop();
            active.intervals.pop();
            active.lastTime = active.times.length ? active.times[active.times.length - 1] : null;
            input.value = active.text;
            updateMetrics();
            renderBars(active.intervals, currentExpected());
            updateSubmitState();
          }
          return;
        }
        if (event.key === "Enter") {
          event.preventDefault();
          return;
        }
        if (event.repeat || event.isComposing || event.key.length !== 1) {
          if (event.key.length === 1 || event.isComposing) event.preventDefault();
          return;
        }
        // Do not let browser shortcuts or non-text modifier combinations enter the sample.
        if (event.altKey || event.ctrlKey || event.metaKey) {
          event.preventDefault();
          return;
        }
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
        updateMetrics();
        renderBars(active.intervals, currentExpected());
        updateSubmitState();
      }

      function blockPaste(event) { event.preventDefault(); setStatus(state.mode === "enroll" ? "enrollStatus" : "verifyStatus", "Paste is disabled — type the phrase manually.", "warn"); }
      function blockDrop(event) { event.preventDefault(); }

      function updateMetrics() {
        const a = state.active;
        $("keyCount").textContent = a.text.length;
        $("intervalCount").textContent = a.intervals.length;
        const mean = a.intervals.length ? a.intervals.reduce((s, n) => s + n, 0) / a.intervals.length : null;
        $("meanInterval").textContent = mean === null ? "—" : Math.round(mean) + " ms";
      }

      function renderBars(actual, expected) {
        const bars = $("bars");
        const count = Math.max(actual.length, expected.length, 12);
        bars.style.setProperty("--count", Math.min(count, 40));
        bars.innerHTML = "";
        const maxValue = Math.max(350, ...actual, ...expected) * 1.08;
        for (let i = 0; i < Math.min(count, 40); i++) {
          const pair = document.createElement("div");
          pair.className = "bar-pair";
          const exp = document.createElement("div");
          exp.className = "bar exp";
          const act = document.createElement("div");
          act.className = "bar act";
          const e = expected[i] ?? null;
          const a = actual[i] ?? null;
          exp.style.height = e === null ? "2px" : Math.max(2, e / maxValue * 78) + "px";
          act.style.height = a === null ? "2px" : Math.max(2, a / maxValue * 78) + "px";
          exp.title = e === null ? "No expected interval" : `Expected ${Math.round(e)} ms`;
          act.title = a === null ? "Waiting for key" : `Actual ${Math.round(a)} ms`;
          const label = document.createElement("span");
          label.className = "bar-label";
          label.textContent = i + 1;
          pair.append(exp, act, label);
          bars.append(pair);
        }
        $("cadenceNote").textContent = actual.length
          ? `${actual.length} interval${actual.length === 1 ? "" : "s"} captured · purple = enrolled average, cyan = live input`
          : "Bars appear as you type. Each pair represents one inter-key interval.";
      }

      function updateSubmitState() {
        const a = state.active;
        if (state.mode === "enroll") $("recordBtn").disabled = a.text.length < 4 || a.intervals.length < 3;
        else $("verifyBtn").disabled = !state.profile || a.text.length < 4 || a.intervals.length < 3;
      }

      function saveProfile(profile) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
        state.profile = profile;
        refreshProfileUI();
      }

      function loadProfile() {
        try {
          const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
          if (parsed && typeof parsed.passphrase === "string" && Array.isArray(parsed.intervals) &&
              parsed.intervals.length === parsed.passphrase.length - 1 &&
              parsed.intervals.every(n => Number.isFinite(n) && n > 0)) state.profile = parsed;
        } catch (_) { state.profile = null; }
        refreshProfileUI();
      }

      function refreshProfileUI() {
        const exists = Boolean(state.profile);
        verifyInput.disabled = !exists;
        $("verifyBtn").disabled = !exists;
        $("profileState").textContent = exists ? "Profile ready" : "No profile found";
        $("profileState").style.color = exists ? "var(--green)" : "var(--muted)";
        if (!exists) setStatus("verifyStatus", "Enroll a profile to enable verification.");
      }

      function recordEnrollment() {
        const a = state.active;
        if (a.text.length < 4 || a.intervals.length < 3) return;
        if (state.samples.length && a.text !== state.samples[0].text) {
          setStatus("enrollStatus", "All three enrollment attempts must use the same passphrase.", "bad");
          return;
        }
        state.samples.push({ text: a.text, intervals: [...a.intervals] });
        for (let i = 0; i < 3; i++) $("dot" + i).classList.toggle("done", i < state.samples.length);
        $("enrollStep").textContent = state.samples.length < 3 ? `Attempt ${state.samples.length + 1} of 3` : "Enrollment complete";
        if (state.samples.length === 3) {
          const avg = averageProfiles(state.samples);
          saveProfile({
            version: 1,
            passphrase: state.samples[0].text,
            intervals: avg.intervals,
            enrolledAt: new Date().toISOString()
          });
          setStatus("enrollStatus", "Profile saved locally. Switch to Verify to test it.", "good");
          $("recordBtn").disabled = true;
        } else {
          setStatus("enrollStatus", `Attempt ${state.samples.length} recorded. Type the same phrase again.`, "good");
        }
        enrollInput.value = "";
        resetActive();
      }

      function compareTiming(actual, expected, tolerancePercent) {
        if (actual.length !== expected.length || !actual.length) return { pass: false, score: 0, error: Infinity };
        const errors = actual.map((value, i) => Math.abs(value - expected[i]) / Math.max(expected[i], 1));
        const meanError = errors.reduce((s, n) => s + n, 0) / errors.length;
        const within = errors.filter(error => error <= tolerancePercent / 100).length;
        const score = Math.max(0, Math.round((1 - meanError) * 100));
        return { pass: errors.every(error => error <= tolerancePercent / 100), score, error: meanError * 100, within };
      }

      function verifyAttempt() {
        const a = state.active;
        if (!state.profile) return;
        if (a.text !== state.profile.passphrase) {
          setStatus("verifyStatus", "Access denied — passphrase does not match.", "bad");
          return;
        }
        const result = compareTiming(a.intervals, state.profile.intervals, Number($("tolerance").value));
        if (result.pass) {
          setStatus("verifyStatus", `Access granted · cadence similarity ${result.score}%`, "good");
        } else {
          setStatus("verifyStatus", `Access denied · ${Math.round(result.error)}% average timing deviation; ${result.within}/${a.intervals.length} intervals within tolerance.`, "bad");
        }
      }

      enrollInput.addEventListener("keydown", handleKeydown);
      verifyInput.addEventListener("keydown", handleKeydown);
      [enrollInput, verifyInput].forEach(input => {
        input.addEventListener("paste", blockPaste);
        input.addEventListener("drop", blockDrop);
        input.addEventListener("beforeinput", event => {
          // Reject insertion paths that do not originate from accepted keydown events.
          if (event.inputType && event.inputType !== "deleteContentBackward") event.preventDefault();
        });
        input.addEventListener("contextmenu", event => event.preventDefault());
      });

      $("enrollTab").addEventListener("click", () => setMode("enroll"));
      $("verifyTab").addEventListener("click", () => setMode("verify"));
      $("recordBtn").addEventListener("click", recordEnrollment);
      $("verifyBtn").addEventListener("click", verifyAttempt);
      $("clearEnrollBtn").addEventListener("click", () => {
        enrollInput.value = ""; resetActive(); updateSubmitState();
        setStatus("enrollStatus", "Field cleared.");
      });
      $("clearVerifyBtn").addEventListener("click", () => {
        verifyInput.value = ""; resetActive(); updateSubmitState();
        setStatus("verifyStatus", "Field cleared.");
      });
      $("tolerance").addEventListener("input", event => $("toleranceValue").textContent = event.target.value + "%");

      loadProfile();
      updateMetrics();
      renderBars([], []);
      updateSubmitState();
    })();
