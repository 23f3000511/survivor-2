function buildEmergencyEmail(userName) {
  const safeName = userName || "Unknown User";
  const timestamp = new Date().toLocaleString();
  const subject = `EMERGENCY: ${safeName} Needs Help`;

  const text = [
    "This is an automated EMERGENCY alert from the Safety Check-In app.",
    "",
    `${safeName} failed to check in within the required period.`,
    "",
    "This could indicate:",
    "- They are in danger",
    "- They need immediate help",
    "- Something has gone wrong",
    "",
    "PLEASE CONTACT THEM IMMEDIATELY.",
    "",
    "If you reach them and confirm they are safe, you can disregard this message.",
    "",
    "---",
    "Sent by Safety Check-In App",
    `Time: ${timestamp}`
  ].join("\n");

  const html = `
    <h2>EMERGENCY ALERT</h2>
    <p>This is an automated <strong>EMERGENCY</strong> alert from the Safety Check-In app.</p>
    <p><strong>${safeName}</strong> failed to check in within the required period.</p>
    <p>This could indicate:</p>
    <ul>
      <li>They are in danger</li>
      <li>They need immediate help</li>
      <li>Something has gone wrong</li>
    </ul>
    <p><strong>PLEASE CONTACT THEM IMMEDIATELY.</strong></p>
    <p>If you reach them and confirm they are safe, you can disregard this message.</p>
    <hr />
    <p>Sent by Safety Check-In App<br/>Time: ${timestamp}</p>
  `;

  return { subject, text, html };
}

module.exports = {
  buildEmergencyEmail
};
