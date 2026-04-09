import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import axios from "axios";
import { StatusBar } from "expo-status-bar";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false
  })
});

const KEYS = {
  DEADLINE: "DEADLINE",
  GRACE_PERIOD_DEADLINE: "GRACE_PERIOD_DEADLINE",
  LAST_RESET: "LAST_RESET",
  RESET_COUNT: "RESET_COUNT",
  USER_NAME: "USER_NAME",
  CONTACT1: "CONTACT1",
  CONTACT1_NAME: "CONTACT1_NAME",
  CONTACT1_PHONE: "CONTACT1_PHONE",
  CONTACT2: "CONTACT2",
  CONTACT2_NAME: "CONTACT2_NAME",
  CONTACT2_PHONE: "CONTACT2_PHONE",
  USER_EMAIL: "USER_EMAIL",
  USER_EMAIL_PASSWORD: "USER_EMAIL_PASSWORD",
  EMAILJS_SERVICE_ID: "EMAILJS_SERVICE_ID",
  EMAILJS_TEMPLATE_ID: "EMAILJS_TEMPLATE_ID",
  EMAILJS_PUBLIC_KEY: "EMAILJS_PUBLIC_KEY",
  RESEND_API_KEY: "RESEND_API_KEY",
  GOOGLE_SCRIPT_URL: "GOOGLE_SCRIPT_URL",
  BACKEND_URL: "BACKEND_URL",
  EMAIL_METHOD: "EMAIL_METHOD"
};

const TIMER_DURATION_MS = 24 * 60 * 60 * 1000;
const GRACE_PERIOD_MS = 10 * 60 * 1000;

const initialSettings = {
  userName: "",
  contact1Name: "",
  contact1Email: "",
  contact1Phone: "",
  contact2Name: "",
  contact2Email: "",
  contact2Phone: "",
  userEmail: "",
  userEmailPassword: "",
  emailJsServiceId: "",
  emailJsTemplateId: "",
  emailJsPublicKey: "",
  resendApiKey: "",
  googleScriptUrl: "",
  backendUrl: "http://localhost:3000",
  emailMethod: "gmail"
};

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((value || "").trim());
}

function formatHMS(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatMS(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function safeJsonParse(value, fallback) {
  if (value == null) return fallback;
  const n = Number.parseInt(value, 10);
  return Number.isNaN(n) ? fallback : n;
}

export default function App() {
  const [settings, setSettings] = useState(initialSettings);
  const [deadline, setDeadline] = useState(null);
  const [graceDeadline, setGraceDeadline] = useState(null);
  const [timeRemaining, setTimeRemaining] = useState(TIMER_DURATION_MS);
  const [graceRemaining, setGraceRemaining] = useState(GRACE_PERIOD_MS);
  const [resetCount, setResetCount] = useState(0);
  const [lastReset, setLastReset] = useState(null);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [activeView, setActiveView] = useState("main");
  const [alertLog, setAlertLog] = useState("No alert attempts yet.");
  const [isSendingAlert, setIsSendingAlert] = useState(false);

  const alertSentRef = useRef(false);

  const contacts = useMemo(() => {
    const list = [];
    if (isEmail(settings.contact1Email)) {
      list.push({
        name: settings.contact1Name || "Contact 1",
        email: settings.contact1Email,
        phone: settings.contact1Phone || ""
      });
    }
    if (isEmail(settings.contact2Email)) {
      list.push({
        name: settings.contact2Name || "Contact 2",
        email: settings.contact2Email,
        phone: settings.contact2Phone || ""
      });
    }
    return list;
  }, [settings]);

  const timerColor = useMemo(() => {
    if (graceDeadline) return "#b80c09";
    if (timeRemaining <= 5 * 60 * 1000) return "#d62828";
    if (timeRemaining <= 60 * 60 * 1000) return "#f77f00";
    return "#0c7c59";
  }, [timeRemaining, graceDeadline]);

  const hasAutoEmailConfig = useMemo(() => {
    if (settings.emailMethod === "gmail") {
      return Boolean(settings.backendUrl && settings.userEmail && settings.userEmailPassword);
    }
    if (settings.emailMethod === "resend") {
      return Boolean(settings.backendUrl && settings.resendApiKey);
    }
    if (settings.emailMethod === "google_script") {
      return Boolean(settings.googleScriptUrl);
    }
    return false;
  }, [settings]);

  const requestNotificationPermission = useCallback(async () => {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    const enabled = finalStatus === "granted";
    setNotificationsEnabled(enabled);

    if (!enabled) {
      Alert.alert(
        "Notifications Disabled",
        "Timer still works, but reminders may not show. Enable notifications in device settings for full safety coverage."
      );
    }

    if (enabled) {
      await Notifications.setNotificationChannelAsync("safety-alerts", {
        name: "Safety Alerts",
        importance: Notifications.AndroidImportance.MAX,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        vibrationPattern: [0, 300, 300, 300],
        sound: "default"
      });
    }
  }, []);

  const scheduleAllNotifications = useCallback(async () => {
    if (!notificationsEnabled) return;

    await Notifications.cancelAllScheduledNotificationsAsync();

    const schedulePlan = [
      { atHours: 23, title: "You have 1 hour left to check in!" },
      { atHours: 23.5, title: "URGENT: Only 30 minutes remaining!" },
      { atHours: 23.75, title: "CRITICAL: 15 minutes left!" },
      { atHours: 23.9167, title: "FINAL WARNING: ONLY 5 MINUTES LEFT!" },
      { atHours: 24, title: "TIME EXPIRED - CHECK IN NOW! You have 10 minutes!" },
      { atHours: 24.0333, title: "URGENT: 8 Minutes Left!" },
      { atHours: 24.0833, title: "URGENT: 5 Minutes Left!" },
      { atHours: 24.1333, title: "LAST CHANCE: 2 Minutes!" }
    ];

    for (const item of schedulePlan) {
      const seconds = Math.floor(item.atHours * 60 * 60);
      await Notifications.scheduleNotificationAsync({
        content: {
          title: item.title,
          body: "Open Safety Check-In app and confirm you are safe.",
          sound: "default",
          priority: Notifications.AndroidNotificationPriority.MAX
        },
        trigger: {
          channelId: "safety-alerts",
          seconds
        }
      });
    }
  }, [notificationsEnabled]);

  const persistSettings = useCallback(async (next) => {
    await AsyncStorage.multiSet([
      [KEYS.USER_NAME, next.userName],
      [KEYS.CONTACT1_NAME, next.contact1Name],
      [KEYS.CONTACT1, next.contact1Email],
      [KEYS.CONTACT1_PHONE, next.contact1Phone],
      [KEYS.CONTACT2_NAME, next.contact2Name],
      [KEYS.CONTACT2, next.contact2Email],
      [KEYS.CONTACT2_PHONE, next.contact2Phone],
      [KEYS.USER_EMAIL, next.userEmail],
      [KEYS.USER_EMAIL_PASSWORD, next.userEmailPassword],
      [KEYS.EMAILJS_SERVICE_ID, next.emailJsServiceId],
      [KEYS.EMAILJS_TEMPLATE_ID, next.emailJsTemplateId],
      [KEYS.EMAILJS_PUBLIC_KEY, next.emailJsPublicKey],
      [KEYS.RESEND_API_KEY, next.resendApiKey],
      [KEYS.GOOGLE_SCRIPT_URL, next.googleScriptUrl],
      [KEYS.BACKEND_URL, next.backendUrl],
      [KEYS.EMAIL_METHOD, next.emailMethod]
    ]);
  }, []);

  const resetTimer = useCallback(
    async ({ keepCount = true } = {}) => {
      const nextDeadline = Date.now() + TIMER_DURATION_MS;
      const nextCount = keepCount ? resetCount + 1 : 0;
      const now = Date.now();

      setDeadline(nextDeadline);
      setGraceDeadline(null);
      setTimeRemaining(TIMER_DURATION_MS);
      setResetCount(nextCount);
      setLastReset(now);
      alertSentRef.current = false;

      await AsyncStorage.multiSet([
        [KEYS.DEADLINE, String(nextDeadline)],
        [KEYS.GRACE_PERIOD_DEADLINE, ""],
        [KEYS.RESET_COUNT, String(nextCount)],
        [KEYS.LAST_RESET, String(now)]
      ]);

      await scheduleAllNotifications();
    },
    [resetCount, scheduleAllNotifications]
  );

  const sendImmediateNotification = useCallback(async (title, body) => {
    if (!notificationsEnabled) return;
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: "default",
        priority: Notifications.AndroidNotificationPriority.MAX
      },
      trigger: null
    });
  }, [notificationsEnabled]);

  const openManualEmail = useCallback(async () => {
    if (contacts.length === 0) {
      Alert.alert("No contacts", "Please add at least one emergency contact in settings.");
      return;
    }

    const recipients = contacts.map((c) => c.email).join(",");
    const subject = encodeURIComponent(`EMERGENCY: ${settings.userName || "User"} Needs Help`);
    const body = encodeURIComponent(
      `This is an emergency alert. ${settings.userName || "The user"} failed to check in and may need immediate help.`
    );

    const url = `mailto:${recipients}?subject=${subject}&body=${body}`;
    const canOpen = await Linking.canOpenURL(url);
    if (canOpen) {
      await Linking.openURL(url);
    }

    Alert.alert(
      "Manual Contact Required",
      contacts
        .map((c) => `${c.name}: ${c.email}${c.phone ? ` | ${c.phone}` : ""}`)
        .join("\n")
    );
  }, [contacts, settings.userName]);

  const sendEmergencyAlert = useCallback(async (reason = "timeout") => {
    if (isSendingAlert || alertSentRef.current) return;
    alertSentRef.current = true;
    setIsSendingAlert(true);

    try {
      if (!settings.userName.trim()) {
        throw new Error("User name is required in settings.");
      }

      if (contacts.length === 0) {
        throw new Error("At least one valid emergency contact email is required.");
      }

      let responseMessage = "";

      if (settings.emailMethod === "gmail" || settings.emailMethod === "resend") {
        if (!hasAutoEmailConfig) {
          await openManualEmail();
          responseMessage = "Automatic credentials missing, manual notification opened.";
        } else {
          const payload = {
            method: settings.emailMethod,
            dangerUserName: settings.userName,
            userName: settings.userName,
            contacts,
            userEmail: settings.userEmail,
            userEmailPassword: settings.userEmailPassword,
            resendApiKey: settings.resendApiKey
          };

          if (settings.emailMethod === "resend") {
            payload.fromEmail = settings.userEmail;
          }

          const url = `${settings.backendUrl.replace(/\/$/, "")}/send-alert`;
          const { data } = await axios.post(url, payload, { timeout: 15000 });
          responseMessage = data?.message || "Emergency alert sent.";
        }
      } else if (settings.emailMethod === "google_script") {
        if (!settings.googleScriptUrl) {
          await openManualEmail();
          responseMessage = "Google Script URL missing; manual email opened.";
        } else {
          await axios.post(settings.googleScriptUrl, {
            userName: settings.userName,
            contacts,
            reason,
            time: new Date().toISOString()
          });
          responseMessage = "Alert sent through Google Apps Script.";
        }
      } else {
        await openManualEmail();
        responseMessage = "Selected method does not support auto-send here. Manual email opened.";
      }

      await AsyncStorage.setItem(KEYS.RESET_COUNT, "0");
      setResetCount(0);
      setAlertLog(`SUCCESS: ${responseMessage} | ${new Date().toLocaleString()}`);

      await sendImmediateNotification(
        "EMERGENCY ALERT SENT! Contacts are being notified",
        "Emergency flow is active. Reset timer when safe."
      );
      await sendImmediateNotification("Emergency Alert Active", "Reset timer when safe.");
    } catch (error) {
      alertSentRef.current = false;
      setAlertLog(`FAILED: ${error.message} | ${new Date().toLocaleString()}`);
      await sendImmediateNotification("Emergency alert failed", error.message);
    } finally {
      setIsSendingAlert(false);
    }
  }, [
    contacts,
    hasAutoEmailConfig,
    isSendingAlert,
    openManualEmail,
    sendImmediateNotification,
    settings
  ]);

  const startGracePeriod = useCallback(async () => {
    if (graceDeadline) return;
    const value = Date.now() + GRACE_PERIOD_MS;
    setGraceDeadline(value);
    setGraceRemaining(GRACE_PERIOD_MS);
    await AsyncStorage.setItem(KEYS.GRACE_PERIOD_DEADLINE, String(value));
  }, [graceDeadline]);

  const loadAllData = useCallback(async () => {
    const pairs = await AsyncStorage.multiGet(Object.values(KEYS));
    const map = Object.fromEntries(pairs);

    setSettings({
      userName: map[KEYS.USER_NAME] || "",
      contact1Name: map[KEYS.CONTACT1_NAME] || "",
      contact1Email: map[KEYS.CONTACT1] || "",
      contact1Phone: map[KEYS.CONTACT1_PHONE] || "",
      contact2Name: map[KEYS.CONTACT2_NAME] || "",
      contact2Email: map[KEYS.CONTACT2] || "",
      contact2Phone: map[KEYS.CONTACT2_PHONE] || "",
      userEmail: map[KEYS.USER_EMAIL] || "",
      userEmailPassword: map[KEYS.USER_EMAIL_PASSWORD] || "",
      emailJsServiceId: map[KEYS.EMAILJS_SERVICE_ID] || "",
      emailJsTemplateId: map[KEYS.EMAILJS_TEMPLATE_ID] || "",
      emailJsPublicKey: map[KEYS.EMAILJS_PUBLIC_KEY] || "",
      resendApiKey: map[KEYS.RESEND_API_KEY] || "",
      googleScriptUrl: map[KEYS.GOOGLE_SCRIPT_URL] || "",
      backendUrl: map[KEYS.BACKEND_URL] || "http://localhost:3000",
      emailMethod: map[KEYS.EMAIL_METHOD] || "gmail"
    });

    const loadedDeadline = safeJsonParse(map[KEYS.DEADLINE], null);
    const loadedGrace = safeJsonParse(map[KEYS.GRACE_PERIOD_DEADLINE], null);
    const loadedLastReset = safeJsonParse(map[KEYS.LAST_RESET], null);
    const loadedCount = safeJsonParse(map[KEYS.RESET_COUNT], 0);

    setDeadline(loadedDeadline);
    setGraceDeadline(loadedGrace);
    setLastReset(loadedLastReset);
    setResetCount(loadedCount);

    if (!loadedDeadline) {
      await resetTimer({ keepCount: false });
    }
  }, [resetTimer]);

  const handleSaveSettings = useCallback(async () => {
    if (!settings.userName.trim()) {
      Alert.alert("Validation", "User name is required.");
      return;
    }

    if (settings.contact1Email && !isEmail(settings.contact1Email)) {
      Alert.alert("Validation", "Contact 1 email format is invalid.");
      return;
    }

    if (settings.contact2Email && !isEmail(settings.contact2Email)) {
      Alert.alert("Validation", "Contact 2 email format is invalid.");
      return;
    }

    await persistSettings(settings);
    Alert.alert("Saved", "Settings saved successfully.");
    setActiveView("main");
  }, [persistSettings, settings]);

  const handleTestEmail = useCallback(async () => {
    try {
      if (!settings.backendUrl) {
        Alert.alert("Missing backend", "Please set backend URL in settings.");
        return;
      }

      const testEmail = settings.contact1Email || settings.contact2Email;
      if (!isEmail(testEmail)) {
        Alert.alert("Missing recipient", "Add at least one valid contact email.");
        return;
      }

      const url = `${settings.backendUrl.replace(/\/$/, "")}/test-email`;
      const payload = {
        method: settings.emailMethod,
        dangerUserName: settings.userName || "Test User",
        userName: settings.userName || "Test User",
        email: testEmail,
        userEmail: settings.userEmail,
        userEmailPassword: settings.userEmailPassword,
        resendApiKey: settings.resendApiKey,
        fromEmail: settings.userEmail
      };

      const { data } = await axios.post(url, payload, { timeout: 12000 });
      Alert.alert("Test Email", data?.message || "Test email sent.");
    } catch (error) {
      Alert.alert("Test Email Failed", error.message);
    }
  }, [settings]);

  const clearAllData = useCallback(async () => {
    Alert.alert("Clear all data?", "This will erase timer, contacts, and credentials.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: async () => {
          await AsyncStorage.multiRemove(Object.values(KEYS));
          setSettings(initialSettings);
          setDeadline(null);
          setGraceDeadline(null);
          setLastReset(null);
          setResetCount(0);
          setAlertLog("No alert attempts yet.");
          await resetTimer({ keepCount: false });
        }
      }
    ]);
  }, [resetTimer]);

  useEffect(() => {
    requestNotificationPermission();
    loadAllData();
  }, [loadAllData, requestNotificationPermission]);

  useEffect(() => {
    if (notificationsEnabled && deadline) {
      scheduleAllNotifications();
    }
  }, [deadline, notificationsEnabled, scheduleAllNotifications]);

  useEffect(() => {
    const id = setInterval(async () => {
      const now = Date.now();

      if (graceDeadline) {
        const remainingGrace = graceDeadline - now;
        setGraceRemaining(remainingGrace);
        if (remainingGrace <= 0) {
          await sendEmergencyAlert("grace-expired");
          await AsyncStorage.setItem(KEYS.GRACE_PERIOD_DEADLINE, "");
          setGraceDeadline(null);
        }
        return;
      }

      if (!deadline) return;
      const remaining = deadline - now;
      setTimeRemaining(remaining);

      if (remaining <= 0) {
        await startGracePeriod();
      }
    }, 1000);

    return () => clearInterval(id);
  }, [deadline, graceDeadline, sendEmergencyAlert, startGracePeriod]);

  const title = graceDeadline ? "URGENT CHECK-IN" : "Safety Check-In";

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.heading}>{title}</Text>

        <View style={styles.timerCard}>
          <Text style={styles.timerLabel}>{graceDeadline ? "Grace Period" : "Time Remaining"}</Text>
          <Text style={[styles.timerText, { color: timerColor }]}>
            {graceDeadline ? formatMS(graceRemaining) : formatHMS(timeRemaining)}
          </Text>
          <Text style={styles.metaText}>
            Last reset: {lastReset ? new Date(lastReset).toLocaleString() : "Not available"}
          </Text>
          <Text style={styles.metaText}>Check-ins: {resetCount}</Text>
        </View>

        <Pressable style={[styles.button, styles.primary]} onPress={() => resetTimer({ keepCount: true })}>
          <Text style={styles.buttonText}>I am Safe - Reset Timer</Text>
        </Pressable>

        <Pressable style={[styles.button, styles.sos]} onPress={() => {
          Alert.alert(
            "Send SOS now?",
            "This will immediately notify emergency contacts.",
            [
              { text: "Cancel", style: "cancel" },
              { text: "Send SOS", style: "destructive", onPress: () => sendEmergencyAlert("sos-button") }
            ]
          );
        }}>
          <Text style={styles.buttonText}>SOS</Text>
        </Pressable>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Emergency Contacts</Text>
          {contacts.length === 0 ? (
            <Text style={styles.helper}>No valid contacts configured yet.</Text>
          ) : (
            contacts.map((c) => (
              <Text key={c.email} style={styles.helper}>
                {`- ${c.name} (${c.email})${c.phone ? ` | ${c.phone}` : ""}`}
              </Text>
            ))
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Alert Log</Text>
          <Text style={styles.helper}>{alertLog}</Text>
        </View>

        <Pressable style={[styles.button, styles.secondary]} onPress={() => setActiveView("settings")}>
          <Text style={styles.buttonText}>Open Settings</Text>
        </Pressable>

        {activeView === "settings" && (
          <View style={styles.settingsPanel}>
            <Text style={styles.sectionTitle}>Settings</Text>

            <TextInput
              style={styles.input}
              value={settings.userName}
              placeholder="Person in danger name"
              onChangeText={(v) => setSettings((s) => ({ ...s, userName: v }))}
            />
            <TextInput
              style={styles.input}
              value={settings.contact1Name}
              placeholder="Contact 1 name"
              onChangeText={(v) => setSettings((s) => ({ ...s, contact1Name: v }))}
            />
            <TextInput
              style={styles.input}
              value={settings.contact1Email}
              placeholder="Contact 1 email"
              autoCapitalize="none"
              keyboardType="email-address"
              onChangeText={(v) => setSettings((s) => ({ ...s, contact1Email: v }))}
            />
            <TextInput
              style={styles.input}
              value={settings.contact1Phone}
              placeholder="Contact 1 phone (optional)"
              onChangeText={(v) => setSettings((s) => ({ ...s, contact1Phone: v }))}
            />
            <TextInput
              style={styles.input}
              value={settings.contact2Name}
              placeholder="Contact 2 name"
              onChangeText={(v) => setSettings((s) => ({ ...s, contact2Name: v }))}
            />
            <TextInput
              style={styles.input}
              value={settings.contact2Email}
              placeholder="Contact 2 email"
              autoCapitalize="none"
              keyboardType="email-address"
              onChangeText={(v) => setSettings((s) => ({ ...s, contact2Email: v }))}
            />
            <TextInput
              style={styles.input}
              value={settings.contact2Phone}
              placeholder="Contact 2 phone (optional)"
              onChangeText={(v) => setSettings((s) => ({ ...s, contact2Phone: v }))}
            />

            <View style={styles.methodRow}>
              {["gmail", "resend", "google_script", "emailjs"].map((method) => (
                <Pressable
                  key={method}
                  style={[styles.chip, settings.emailMethod === method && styles.chipActive]}
                  onPress={() => setSettings((s) => ({ ...s, emailMethod: method }))}
                >
                  <Text style={styles.chipText}>{method}</Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              style={styles.input}
              value={settings.backendUrl}
              placeholder="Backend URL (e.g., http://192.168.1.10:3000)"
              autoCapitalize="none"
              onChangeText={(v) => setSettings((s) => ({ ...s, backendUrl: v }))}
            />

            {settings.emailMethod === "gmail" && (
              <>
                <TextInput
                  style={styles.input}
                  value={settings.userEmail}
                  placeholder="Your Gmail address"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  onChangeText={(v) => setSettings((s) => ({ ...s, userEmail: v }))}
                />
                <TextInput
                  style={styles.input}
                  value={settings.userEmailPassword}
                  placeholder="Gmail app password"
                  secureTextEntry
                  onChangeText={(v) => setSettings((s) => ({ ...s, userEmailPassword: v }))}
                />
              </>
            )}

            {settings.emailMethod === "resend" && (
              <TextInput
                style={styles.input}
                value={settings.resendApiKey}
                placeholder="Resend API key"
                secureTextEntry
                autoCapitalize="none"
                onChangeText={(v) => setSettings((s) => ({ ...s, resendApiKey: v }))}
              />
            )}

            {settings.emailMethod === "google_script" && (
              <TextInput
                style={styles.input}
                value={settings.googleScriptUrl}
                placeholder="Google Apps Script URL"
                autoCapitalize="none"
                onChangeText={(v) => setSettings((s) => ({ ...s, googleScriptUrl: v }))}
              />
            )}

            {settings.emailMethod === "emailjs" && (
              <>
                <TextInput
                  style={styles.input}
                  value={settings.emailJsServiceId}
                  placeholder="EmailJS service ID"
                  onChangeText={(v) => setSettings((s) => ({ ...s, emailJsServiceId: v }))}
                />
                <TextInput
                  style={styles.input}
                  value={settings.emailJsTemplateId}
                  placeholder="EmailJS template ID"
                  onChangeText={(v) => setSettings((s) => ({ ...s, emailJsTemplateId: v }))}
                />
                <TextInput
                  style={styles.input}
                  value={settings.emailJsPublicKey}
                  placeholder="EmailJS public key"
                  onChangeText={(v) => setSettings((s) => ({ ...s, emailJsPublicKey: v }))}
                />
                <Text style={styles.helper}>EmailJS fields are stored, but manual fallback is used in this build.</Text>
              </>
            )}

            <Pressable style={[styles.button, styles.primary]} onPress={handleSaveSettings}>
              <Text style={styles.buttonText}>Save Settings</Text>
            </Pressable>

            <Pressable style={[styles.button, styles.secondary]} onPress={handleTestEmail}>
              <Text style={styles.buttonText}>Send Test Email</Text>
            </Pressable>

            <Pressable style={[styles.button, styles.warning]} onPress={clearAllData}>
              <Text style={styles.buttonText}>Clear All Data</Text>
            </Pressable>

            <Pressable style={[styles.button, styles.secondary]} onPress={() => setActiveView("main")}>
              <Text style={styles.buttonText}>Back to Main</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>

      <Modal visible={Boolean(graceDeadline)} transparent={false} animationType="slide" onRequestClose={() => {}}>
        <SafeAreaView style={styles.modalContainer}>
          <Text style={styles.modalTitle}>URGENT CHECK-IN</Text>
          <Text style={styles.modalSubtitle}>Your 24-hour timer has expired.</Text>
          <Text style={styles.modalTimer}>{formatMS(graceRemaining)}</Text>
          <Text style={styles.modalSubtitle}>Emergency contacts will be notified when this reaches zero.</Text>

          <Pressable
            style={[styles.button, styles.primary]}
            onPress={() => {
              resetTimer({ keepCount: true });
            }}
          >
            <Text style={styles.buttonText}>I am Safe - Reset Timer</Text>
          </Pressable>

          <Pressable style={[styles.button, styles.sos]} onPress={() => sendEmergencyAlert("grace-sos-now")}>
            <Text style={styles.buttonText}>{isSendingAlert ? "Sending..." : "Send SOS Now"}</Text>
          </Pressable>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#f4f9ff"
  },
  container: {
    padding: 18,
    gap: 12
  },
  heading: {
    fontSize: 28,
    fontWeight: "800",
    color: "#0d1f2d"
  },
  timerCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#dce7f3"
  },
  timerLabel: {
    fontSize: 14,
    color: "#4c667a",
    fontWeight: "700"
  },
  timerText: {
    fontSize: 52,
    fontWeight: "900",
    marginVertical: 8
  },
  metaText: {
    color: "#3f5669",
    fontSize: 14,
    marginTop: 2
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#dce7f3",
    padding: 14
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0d1f2d",
    marginBottom: 8
  },
  helper: {
    color: "#355068",
    fontSize: 14,
    lineHeight: 21
  },
  button: {
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
    alignItems: "center"
  },
  primary: {
    backgroundColor: "#0c7c59"
  },
  secondary: {
    backgroundColor: "#3a86ff"
  },
  sos: {
    backgroundColor: "#d62828"
  },
  warning: {
    backgroundColor: "#ff9f1c"
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "800"
  },
  settingsPanel: {
    marginTop: 8,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#dce7f3",
    padding: 14,
    gap: 10
  },
  input: {
    borderWidth: 1,
    borderColor: "#bfd1e2",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: "#f8fcff"
  },
  methodRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#e6eef8"
  },
  chipActive: {
    backgroundColor: "#0c7c59"
  },
  chipText: {
    color: "#0d1f2d",
    fontWeight: "700"
  },
  modalContainer: {
    flex: 1,
    backgroundColor: "#ffe8e8",
    padding: 22,
    justifyContent: "center",
    gap: 14
  },
  modalTitle: {
    fontSize: 34,
    fontWeight: "900",
    color: "#b80c09",
    textAlign: "center"
  },
  modalSubtitle: {
    fontSize: 16,
    color: "#802020",
    textAlign: "center"
  },
  modalTimer: {
    fontSize: 64,
    fontWeight: "900",
    color: "#b80c09",
    textAlign: "center"
  }
});
