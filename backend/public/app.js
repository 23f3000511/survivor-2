function formatOutputMessage(data) {
  if (typeof data === "string") return data;
  if (!data || typeof data !== "object") return "Completed.";

  if (data.ok && data.service) {
    return `Server is healthy. Service: ${data.service}`;
  }

  if (data.success === true) {
    const base = data.message || "Completed successfully.";
    const name = data.userNameUsed ? `\nPerson in danger: ${data.userNameUsed}` : "";
    return `${base}${name}`;
  }

  if (data.error) {
    return `Error: ${data.error}`;
  }

  return "Completed.";
}

function showOutput(elementId, data) {
  const el = document.getElementById(elementId);
  el.textContent = formatOutputMessage(data);
}

const CLOCK_KEYS = {
  deadline: "checkin_deadline",
  lastReset: "checkin_last_reset",
  alertSentFor: "checkin_alert_sent_for",
  alertFormCache: "checkin_alert_form_cache"
};

const CLOCK_DURATION_MS = 24 * 60 * 60 * 1000;
const DEMO_DURATION_MS = 2 * 60 * 1000;

let clockIntervalId = null;
let alertTriggerInProgress = false;

function setMethodFields(methodSelectId, gmailClass, resendClass) {
  const method = document.getElementById(methodSelectId).value;
  const showGmail = method === "gmail";

  document.querySelectorAll(gmailClass).forEach((el) => {
    el.classList.toggle("hidden", !showGmail);
  });

  document.querySelectorAll(resendClass).forEach((el) => {
    el.classList.toggle("hidden", showGmail);
  });
}

async function callApi(path, payload) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  let result;
  try {
    result = await response.json();
  } catch (_error) {
    result = { success: false, error: "Non-JSON response from server" };
  }

  if (!response.ok) {
    throw new Error(result.error || "Request failed");
  }

  return result;
}

function formatDuration(ms) {
  const safe = Math.max(0, ms);
  const totalSeconds = Math.floor(safe / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((x) => String(x).padStart(2, "0")).join(":");
}

function buildAlertPayloadFromForm(formData) {
  const payload = {
    method: formData.get("method"),
    dangerUserName: formData.get("userName"),
    userName: formData.get("userName"),
    userEmail: formData.get("userEmail"),
    userEmailPassword: formData.get("userEmailPassword"),
    resendApiKey: formData.get("resendApiKey"),
    fromEmail: formData.get("fromEmail"),
    contacts: [
      {
        name: formData.get("contact1Name"),
        email: formData.get("contact1Email")
      }
    ]
  };

  const contact2Email = (formData.get("contact2Email") || "").trim();
  const contact2Name = (formData.get("contact2Name") || "").trim();
  if (contact2Email.length > 0) {
    payload.contacts.push({ name: contact2Name || "Contact 2", email: contact2Email });
  }

  return payload;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((email || "").trim());
}

function validateAlertPayload(payload) {
  if (!payload.userName || !payload.userName.trim()) {
    return "Person in danger name is required.";
  }

  if (!Array.isArray(payload.contacts) || payload.contacts.length === 0) {
    return "At least one contact is required.";
  }

  const emails = payload.contacts.map((c) => (c.email || "").trim().toLowerCase()).filter(Boolean);
  if (emails.length === 0) {
    return "At least one valid contact email is required.";
  }

  if (emails.some((e) => !isValidEmail(e))) {
    return "One or more contact emails are invalid.";
  }

  const uniqueEmails = new Set(emails);
  if (uniqueEmails.size !== emails.length) {
    return "Contact emails must be unique.";
  }

  const sender = (payload.userEmail || "").trim().toLowerCase();
  if (sender && emails.includes(sender)) {
    return "Do not use your sender Gmail as an emergency contact email.";
  }

  return null;
}

function saveAlertFormToStorage() {
  const form = document.getElementById("sendAlertForm");
  const data = Object.fromEntries(new FormData(form).entries());
  localStorage.setItem(CLOCK_KEYS.alertFormCache, JSON.stringify(data));
}

function hydrateAlertFormFromStorage() {
  const raw = localStorage.getItem(CLOCK_KEYS.alertFormCache);
  if (!raw) return;

  let cached;
  try {
    cached = JSON.parse(raw);
  } catch (_error) {
    return;
  }

  const form = document.getElementById("sendAlertForm");
  Object.entries(cached).forEach(([key, value]) => {
    const input = form.elements.namedItem(key);
    if (input && typeof value === "string") {
      input.value = value;
    }
  });
}

function resetClock(durationMs = CLOCK_DURATION_MS) {
  const now = Date.now();
  const deadline = now + durationMs;
  localStorage.setItem(CLOCK_KEYS.deadline, String(deadline));
  localStorage.setItem(CLOCK_KEYS.lastReset, String(now));
  localStorage.removeItem(CLOCK_KEYS.alertSentFor);
  showOutput("clockOutput", "Check-in timer reset.");
}

function getClockDeadline() {
  const raw = localStorage.getItem(CLOCK_KEYS.deadline);
  if (!raw) return null;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : null;
}

function getLastReset() {
  const raw = localStorage.getItem(CLOCK_KEYS.lastReset);
  if (!raw) return null;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : null;
}

async function triggerAutoAlert(deadline) {
  if (alertTriggerInProgress) return;
  if (localStorage.getItem(CLOCK_KEYS.alertSentFor) === String(deadline)) return;

  alertTriggerInProgress = true;
  showOutput("clockOutput", "Timer expired. Sending automatic emergency alert...");

  try {
    const form = document.getElementById("sendAlertForm");
    const payload = buildAlertPayloadFromForm(new FormData(form));
    const validationError = validateAlertPayload(payload);
    if (validationError) throw new Error(validationError);

    const data = await callApi("/send-alert", payload);
    localStorage.setItem(CLOCK_KEYS.alertSentFor, String(deadline));
    showOutput("alertOutput", data);
    showOutput("clockOutput", "Automatic alert sent because no check-in happened within 24 hours.");
  } catch (error) {
    showOutput("clockOutput", `Auto alert failed: ${error.message}`);
  } finally {
    alertTriggerInProgress = false;
  }
}

function updateClockUi(msRemaining) {
  const display = document.getElementById("clockDisplay");
  const status = document.getElementById("clockStatus");

  display.textContent = formatDuration(msRemaining);
  display.classList.toggle("urgent", msRemaining <= 5 * 60 * 1000);

  const lastReset = getLastReset();
  if (msRemaining > 0) {
    const lastResetText = lastReset ? new Date(lastReset).toLocaleString() : "unknown";
    status.textContent = `Next check-in deadline active. Last reset: ${lastResetText}`;
  } else {
    status.textContent = "Deadline passed. Emergency alert is being handled.";
  }
}

async function tickClock() {
  let deadline = getClockDeadline();
  if (!deadline) {
    resetClock(CLOCK_DURATION_MS);
    deadline = getClockDeadline();
  }

  const remaining = (deadline || 0) - Date.now();
  updateClockUi(remaining);

  if (remaining <= 0) {
    await triggerAutoAlert(deadline);
  }
}

function startClockLoop() {
  if (clockIntervalId) {
    clearInterval(clockIntervalId);
  }

  tickClock();
  clockIntervalId = window.setInterval(() => {
    tickClock();
  }, 1000);
}

document.getElementById("healthBtn").addEventListener("click", async () => {
  try {
    const response = await fetch("/health");
    const data = await response.json();
    showOutput("healthOutput", data);
  } catch (error) {
    showOutput("healthOutput", `Health check failed: ${error.message}`);
  }
});

document.getElementById("testMethod").addEventListener("change", () => {
  setMethodFields("testMethod", ".gmail-field", ".resend-field");
});

document.getElementById("alertMethod").addEventListener("change", () => {
  setMethodFields("alertMethod", ".gmail-field-alert", ".resend-field-alert");
});

document.getElementById("testEmailForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const form = new FormData(event.target);
  const entries = Object.fromEntries(form.entries());
  const payload = {
    ...entries,
    dangerUserName: entries.name,
    userName: entries.name
  };

  if (!payload.userName || !payload.userName.trim()) {
    showOutput("testOutput", "Person in danger name is required.");
    return;
  }

  try {
    const data = await callApi("/test-email", payload);
    showOutput("testOutput", data);
  } catch (error) {
    showOutput("testOutput", `Error: ${error.message}`);
  }
});

document.getElementById("sendAlertForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const form = new FormData(event.target);
  const payload = buildAlertPayloadFromForm(form);
  const validationError = validateAlertPayload(payload);
  if (validationError) {
    showOutput("alertOutput", validationError);
    return;
  }

  try {
    const data = await callApi("/send-alert", payload);
    showOutput("alertOutput", data);
    saveAlertFormToStorage();
  } catch (error) {
    showOutput("alertOutput", `Error: ${error.message}`);
  }
});

document.getElementById("resetClockBtn").addEventListener("click", () => {
  saveAlertFormToStorage();
  resetClock(CLOCK_DURATION_MS);
  tickClock();
});

document.getElementById("startDemoBtn").addEventListener("click", () => {
  saveAlertFormToStorage();
  resetClock(DEMO_DURATION_MS);
  tickClock();
  showOutput("clockOutput", "2-minute demo started. Auto-alert will trigger on expiry.");
});

document.querySelectorAll("#sendAlertForm input, #sendAlertForm select").forEach((el) => {
  el.addEventListener("change", saveAlertFormToStorage);
});

hydrateAlertFormFromStorage();
setMethodFields("testMethod", ".gmail-field", ".resend-field");
setMethodFields("alertMethod", ".gmail-field-alert", ".resend-field-alert");
startClockLoop();
