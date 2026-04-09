# Complete Safety Check-In App Build Prompt

## Project Overview

Create a **Safety Check-In** mobile app (React Native with Expo) that helps users stay safe by requiring them to check in every 24 hours. If they fail to check in, emergency contacts are automatically notified.

## Core Requirements

### 1. Timer System (CRITICAL - Must Work Perfectly)

```
- 24-hour countdown timer that starts on first app launch
- Timer must persist across app restarts using AsyncStorage
- Calculate remaining time from stored deadline, NOT from stored remaining time
- Display format: "HH:MM:SS" (hours:minutes:seconds)
- Timer updates every second
- When timer reaches 00:00:00, automatically enter 10-minute grace period
- Timer must be accurate even if app is closed for hours/days
```

### 2. Grace Period System (10 Minutes)

```
- After 24h timer expires, user gets 10-minute grace period
- Show MODAL overlay (NOT dismissible) with urgent warning
- Display countdown for grace period: "MM:SS"
- Two actions available:
  1. "I'm Safe - Reset Timer" → Cancel grace period, reset 24h timer
  2. "Send SOS Now" → Immediately notify emergency contacts
- If grace period expires (10 min), automatically send emergency alert
- Show escalating urgency notifications during grace period
```

### 3. Push Notifications (Must Be Reliable)

```
Schedule ALL notifications when timer is reset:

BEFORE TIMER EXPIRES:
- 23 hours (1h before): "You have 1 hour left to check in!"
- 23.5 hours (30m before): "URGENT: Only 30 minutes remaining!"
- 23.75 hours (15m before): "CRITICAL: 15 minutes left!"
- 23.92 hours (5m before): "FINAL WARNING: ONLY 5 MINUTES LEFT!"

WHEN TIMER EXPIRES:
- 24 hours (0m): "⚠️ TIME EXPIRED - CHECK IN NOW! You have 10 minutes!"

DURING GRACE PERIOD (from timer start):
- 24h + 2m: "🚨 URGENT: 8 Minutes Left!"
- 24h + 5m: "🚨 URGENT: 5 Minutes Left!"
- 24h + 8m: "🆘 LAST CHANCE: 2 Minutes!"

WHEN ALERT SENT:
- Immediate: "🆘 EMERGENCY ALERT SENT! Contacts are being notified"
- After 30s: "🆘 Emergency Alert Active - Reset timer when safe"

Implementation:
- Use expo-notifications
- Request permissions on app launch
- Cancel ALL previous notifications before scheduling new ones
- All notifications must have sound + max priority
- Handle permission denials gracefully
```

### 4. Emergency Contact System

```
- Store up to 2 emergency contacts
- Each contact:
  * Name (required)
  * Email address (required, validate format)
  * Phone number (optional, for display only)
- Settings screen to add/edit contacts
- Validate email format before saving
- Show contacts in main screen when configured
```

### 5. Email Sending Methods (Support Multiple)

#### Option 1: Gmail + App Password (via Backend)

```
User provides:
- Their Gmail address
- Gmail App Password (16-character, no spaces)
Backend sends via nodemailer using Gmail SMTP
```

### 6. Emergency Alert Logic

```
When alert is triggered:
1. Check if ANY email credentials are configured
2. If YES → Auto-send emails to emergency contacts
3. If NO → Show dialog with manual options:
   - "Open Email App" → Pre-filled email draft
   - Show contact list for manual notification
4. Log all attempts (success/failure)
5. Show notification confirming alert was sent
6. Reset timer only after user confirms they're safe

Email Content:
Subject: "🆘 EMERGENCY: [User Name] Needs Help"
Body:
"This is an automated EMERGENCY alert from the Safety Check-In app.

[User Name] failed to check in within the required 24-hour period.

This could indicate:
- They are in danger
- They need immediate help
- Something has gone wrong

⚠️ PLEASE CONTACT THEM IMMEDIATELY ⚠️

If you reach them and confirm they're safe, you can disregard this message.

---
Sent by Safety Check-In App
Time: [Current Date/Time]
"
```

### 7. SOS Button (Immediate Emergency)

```
- Big red "SOS" button always visible on main screen
- On press:
  * Show confirmation dialog: "This will immediately notify your emergency contacts. Continue?"
  * If confirmed → Send emergency alert immediately
  * Bypass timer and grace period
  * Show success/failure feedback
```

### 8. Reset Counter & Stats

```
- Track total number of successful check-ins
- Display prominently: "Check-ins: X"
- Increment on each timer reset
- Reset to 0 only when emergency alert is sent
- Last reset timestamp
```

### 9. Settings Screen

```
Must include:
- User name (required, used in emergency messages)
- Emergency Contact 1 (name + email)
- Emergency Contact 2 (name + email)
- Email service selection:
  * Gmail + App Password
  * EmailJS
  * Resend
  * Google Apps Script
- Service-specific credentials (show based on selection)
- Test email button
- Clear all data button (with confirmation)
- About section with instructions
```

### 10. Data Persistence (AsyncStorage)

```
Store these keys:
- DEADLINE: Timestamp (ms) when 24h timer expires
- GRACE_PERIOD_DEADLINE: Timestamp when grace period expires (if active)
- LAST_RESET: Timestamp of last timer reset
- RESET_COUNT: Number of successful check-ins
- USER_NAME: User's name
- CONTACT1, CONTACT1_NAME: First emergency contact
- CONTACT2, CONTACT2_NAME: Second emergency contact
- USER_EMAIL, USER_EMAIL_PASSWORD: Gmail credentials
- EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, EMAILJS_PUBLIC_KEY
- RESEND_API_KEY
- GOOGLE_SCRIPT_URL
- BACKEND_URL: Backend server URL

Load ALL data on app startup
Calculate timer states from deadlines, not stored time values
```

## Technical Stack

```javascript
{
  "dependencies": {
    "expo": "~52.0.0",
    "react": "18.3.1",
    "react-native": "0.76.5",
    "expo-notifications": "~0.29.15",
    "@react-native-async-storage/async-storage": "2.1.0",
    "@emailjs/react-native": "^4.0.0",
    "axios": "^1.7.9"
  }
}
```

Backend (Node.js + Express):

```javascript
{
  "dependencies": {
    "express": "^4.21.2",
    "cors": "^2.8.5",
    "nodemailer": "^6.9.16",
    "resend": "^4.0.1"
  }
}
```

## Critical Implementation Details

### Timer Calculation (MOST IMPORTANT)

```javascript
// CORRECT WAY - Calculate from deadline
const updateTimer = async () => {
  const deadline = await AsyncStorage.getItem('DEADLINE');
  if (!deadline) return;
  
  const deadlineTime = parseInt(deadline, 10);
  const now = Date.now();
  const remaining = deadlineTime - now;
  
  if (remaining > 0) {
    setTimeRemaining(remaining);
    setIsExpired(false);
  } else {
    // Timer expired - start grace period
    startGracePeriod();
  }
};

// WRONG WAY - Never do this
// const remaining = timeRemaining - 1000; // NO!
```

### Grace Period Logic

```javascript
// When timer expires
const startGracePeriod = async () => {
  const gracePeriodDeadline = Date.now() + (10 * 60 * 1000); // 10 min
  await AsyncStorage.setItem('GRACE_PERIOD_DEADLINE', gracePeriodDeadline.toString());
  setInGracePeriod(true);
  setShowGracePeriodModal(true);
  // Schedule urgent notifications
};

// Check grace period in updateTimer
const gracePeriodDeadline = await AsyncStorage.getItem('GRACE_PERIOD_DEADLINE');
if (gracePeriodDeadline) {
  const graceTime = parseInt(gracePeriodDeadline, 10);
  const graceRemaining = graceTime - Date.now();
  
  if (graceRemaining > 0) {
    setGracePeriodRemaining(graceRemaining);
  } else {
    // Grace period expired - send alert
    sendEmergencyAlert();
  }
}
```

### Notification Scheduling

```javascript
const scheduleAllNotifications = async () => {
  // Cancel all previous notifications
  await Notifications.cancelAllScheduledNotificationsAsync();
  
  // Schedule each notification with absolute time
  const notifications = [
    { hours: 23, title: '1 Hour Left', priority: 'default' },
    { hours: 23.5, title: 'URGENT: 30 Min', priority: 'high' },
    { hours: 23.75, title: 'CRITICAL: 15 Min', priority: 'max' },
    { hours: 23.9167, title: 'FINAL: 5 Min', priority: 'max' },
    { hours: 24, title: '⚠️ EXPIRED - 10 MIN GRACE!', priority: 'max' },
    { hours: 24.0333, title: '🚨 8 Minutes Left!', priority: 'max' },
    { hours: 24.0833, title: '🚨 5 Minutes Left!', priority: 'max' },
    { hours: 24.1333, title: '🆘 LAST 2 MINUTES!', priority: 'max' },
  ];
  
  for (const notif of notifications) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: notif.title,
        body: 'Check in now!',
        sound: true,
        priority: notif.priority,
      },
      trigger: { seconds: notif.hours * 60 * 60 },
    });
  }
};
```

### Backend Email Service

```javascript
// server.js
const express = require('express');
const nodemailer = require('nodemailer');
const cors = require('cors');
const { Resend } = require('resend');

app.post('/send-alert', async (req, res) => {
  const { contacts, userName, userEmail, userEmailPassword, method } = req.body;
  
  try {
    if (method === 'gmail') {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: userEmail, pass: userEmailPassword }
      });
  
      for (const contact of contacts) {
        await transporter.sendMail({
          from: userEmail,
          to: contact.email,
          subject: `🆘 EMERGENCY: ${userName} Needs Help`,
          text: `This is an automated EMERGENCY alert...`,
          html: `<h1>🆘 EMERGENCY ALERT</h1><p>${userName} failed to check in...</p>`
        });
      }
    } else if (method === 'resend') {
      const resend = new Resend(req.body.resendApiKey);
      // Send via Resend...
    }
  
    res.json({ success: true, message: 'Alerts sent successfully' });
  } catch (error) {
    console.error('Email error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});
```

## UI/UX Requirements

### Main Screen Layout

```
┌─────────────────────────────┐
│     Safety Check-In         │
│                             │
│    ┌─────────────────┐     │
│    │   [Timer Icon]   │     │
│    │    23:45:30     │     │ ← Big, clear countdown
│    │  Hours remaining │     │
│    └─────────────────┘     │
│                             │
│  Last reset: 23 hours ago  │
│  Check-ins: 42             │
│                             │
│  [Reset Timer] (Blue)      │ ← Primary action
│                             │
│  Emergency Contacts:       │
│  • John (john@email.com)   │
│  • Mary (mary@email.com)   │
│                             │
│  [⚙️ Settings]  [🆘 SOS]    │ ← SOS is red/prominent
└─────────────────────────────┘
```

### Grace Period Modal (Full Screen)

```
┌─────────────────────────────┐
│  ⚠️  URGENT CHECK-IN  ⚠️   │
│                             │
│  Your 24-hour timer has     │
│  expired!                   │
│                             │
│    ┌─────────────────┐     │
│    │   [Alert Icon]   │     │
│    │     08:45       │     │ ← Grace timer
│    │  MINUTES LEFT   │     │
│    └─────────────────┘     │
│                             │
│  Emergency contacts will be │
│  notified when this timer   │
│  reaches zero!              │
│                             │
│  [✓ I'm Safe - Reset]      │ ← Green button
│                             │
│  [🆘 Send SOS Now]          │ ← Red button
└─────────────────────────────┘
```

### Visual Urgency States

```javascript
// Color coding based on time remaining
if (timeRemaining < 5 * 60 * 1000) {
  timerColor = '#FF3B30'; // Red - under 5 min
  backgroundColor = '#FFE5E5'; // Light red background
} else if (timeRemaining < 60 * 60 * 1000) {
  timerColor = '#FF9500'; // Orange - under 1 hour
  backgroundColor = '#FFF4E5';
} else {
  timerColor = '#007AFF'; // Blue - normal
  backgroundColor = '#FFFFFF';
}
```

## Error Handling & Edge Cases

### 1. No Internet Connection

```javascript
// Show user-friendly message
// Store failed alerts for retry
// Offer manual notification option
```

### 2. Email Sending Fails

```javascript
// Try fallback methods
// Show device email picker
// Log error details
// Don't reset timer until confirmed
```

### 3. App Permissions Denied

```javascript
// Notifications: Warn user, proceed anyway
// Work in degraded mode
// Show explanation with settings link
```

### 4. Background Mode / App Closed

```javascript
// Timer must work via scheduled notifications
// Notifications must trigger even when app closed
// On reopen, recalculate all states from stored deadlines
```

### 5. Clock Changes / Timezone

```javascript
// Always use Date.now() (UTC milliseconds)
// Calculate differences, not absolute times
// Handle device clock changes gracefully
```

### 6. Rapid App Restarts

```javascript
// Don't reset timer on every launch
// Load deadline from storage
// Only initialize timer on TRUE first launch
```

## Testing Scenarios

### Critical Tests (Must Pass)

```
✓ Timer persists after app restart
✓ Timer expires and grace period starts automatically
✓ Grace period expires and alert is sent
✓ SOS button sends immediate alert
✓ Reset button starts new 24h timer
✓ All notifications are scheduled correctly
✓ Notifications appear even when app is closed
✓ Email sending works with all methods
✓ No internet → fallback to manual notification
✓ Timer is accurate after hours/days closed
✓ Settings save and load correctly
✓ Grace period modal cannot be dismissed accidentally
```

### Testing with Short Timers (Development)

```javascript
// For testing, use shorter durations:
const TIMER_DURATION = 2 * 60 * 1000; // 2 minutes instead of 24 hours
const GRACE_PERIOD = 30 * 1000; // 30 seconds instead of 10 minutes

// Schedule notifications at:
// 1:00, 1:30, 1:45, 1:50, 2:00, 2:10, 2:20, 2:25
```

## Security Considerations

```
1. Email credentials stored in AsyncStorage (encrypted on device)
2. NEVER log passwords to console in production
3. Use HTTPS for all backend communication
4. Validate all user inputs (emails, names)
5. Backend should validate requests
6. Don't expose API keys in code
7. Use environment variables for sensitive backend config
```

## Deployment Checklist

### Frontend (Expo)

```
□ Remove all console.log for passwords
□ Set production timer durations (24h, 10min)
□ Configure app.json with correct bundleId/package
□ Request proper permissions in app.json
□ Build with EAS Build
□ Test on real device (not just simulator)
□ Submit to App Store / Play Store
```

### Backend (Node.js)

```
□ Use environment variables for secrets
□ Enable CORS only for app domain
□ Add rate limiting
□ Log all email attempts
□ Deploy to Render/Railway/Heroku
□ Set up monitoring/alerts
□ SSL/HTTPS required
```

## Success Criteria

The app is complete when:

1. ✅ Timer works accurately for 24+ hours while app is closed
2. ✅ All 8 scheduled notifications fire at correct times
3. ✅ Grace period appears automatically when timer expires
4. ✅ Emergency alert sends successfully via at least one method
5. ✅ SOS button works immediately
6. ✅ Settings persist across restarts
7. ✅ No crashes or freezes
8. ✅ Works offline (with degraded email sending)
9. ✅ User receives urgent notifications that wake them up
10. ✅ Emergency contacts receive clear, actionable emails

## Final Implementation Notes

```
CRITICAL PRIORITIES:
1. Timer accuracy (calculate from deadline, not decrement)
2. Notification reliability (schedule all at reset, with sound)
3. Grace period UX (modal overlay, cannot dismiss)
4. Email delivery (multiple fallback methods)
5. Data persistence (survive app restarts)

COMMON MISTAKES TO AVOID:
❌ Storing "remaining time" instead of "deadline timestamp"
❌ Forgetting to cancel old notifications before scheduling new ones
❌ Not handling app restart/background scenarios
❌ Using trigger: null for scheduled notifications (unreliable)
❌ Not requesting notification permissions
❌ Not testing with app completely closed
❌ Hardcoding timer values (use constants)
❌ Not validating email addresses
❌ Exposing credentials in logs
❌ Not handling errors in email sending
```

---

## Quick Start Command

```bash
# Frontend
npx create-expo-app survivor --template blank
cd survivor
npm install expo-notifications @react-native-async-storage/async-storage @emailjs/react-native axios

# Backend
mkdir backend && cd backend
npm init -y
npm install express cors nodemailer resend
```

This prompt should result in a fully functional, production-ready safety check-in app with no critical bugs.
