
const { Resend } = require("resend");

const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

// Escape HTML to prevent unsafe content in emails.
const escapeHtml = (value = "") => {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
};

// COMMON EMAIL SENDER
const sendEmail = async ({ to, subject, html }) => {
  if (!resend) {
    throw new Error("RESEND_API_KEY is not configured.");
  }

  if (!process.env.SENDER_EMAIL) {
    throw new Error("SENDER_EMAIL is not configured.");
  }

  if (!to || !subject || !html) {
    throw new Error(
      "Recipient, subject and email content are required."
    );
  }

  const result = await resend.emails.send({
    from: process.env.SENDER_EMAIL,
    to,
    subject,
    html,
  });

  if (result.error) {
    throw new Error(
      result.error.message || "Email delivery failed."
    );
  }

  return result.data;
};

// RESELLER INVITATION EMAIL
const sendInvitationEmail = async ({
  name,
  firstName,
  email,
  invitationUrl,
}) => {
  const recipientName = name || firstName || "Reseller";

  return sendEmail({
    to: email,
    subject: "Your BimTech Reseller Account Invitation",
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:20px">
        <h2>Welcome to BimTech SOLUTIONS</h2>

        <p>Hello ${escapeHtml(recipientName)},</p>

        <p>
          You have been invited to join the BimTech Reseller Platform.
        </p>

        <p>
          Use the link below to set up your password and activate your account.
        </p>

        <p>
          <a href="${escapeHtml(invitationUrl)}"
             style="display:inline-block;padding:12px 20px;background:#087443;color:#fff;text-decoration:none;border-radius:6px">
            Set Up My Account
          </a>
        </p>

        <p>This invitation link expires after 24 hours.</p>

        <p>
          If you were not expecting this invitation, you can ignore this email.
        </p>

        <p>BimTech SOLUTIONS</p>
      </div>
    `,
  });
};

// RESELLER PASSWORD RESET EMAIL
const sendPasswordResetEmail = async ({
  name,
  firstName,
  email,
  resetUrl,
}) => {
  const recipientName = name || firstName || "Reseller";

  return sendEmail({
    to: email,
    subject: "Reset Your BimTech Reseller Password",
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:20px">
        <h2>Password Reset Request</h2>

        <p>Hello ${escapeHtml(recipientName)},</p>

        <p>
          A password reset was requested for your BimTech reseller account.
        </p>

        <p>
          Click the button below to create a new password.
        </p>

        <p>
          <a href="${escapeHtml(resetUrl)}"
             style="display:inline-block;padding:12px 20px;background:#087443;color:#fff;text-decoration:none;border-radius:6px">
            Reset Password
          </a>
        </p>

        <p>
          This password reset link expires after 15 minutes.
        </p>

        <p>
          If you did not request this, you can safely ignore this email.
        </p>

        <p>BimTech SOLUTIONS</p>
      </div>
    `,
  });
};

module.exports = {
  sendEmail,
  sendInvitationEmail,
  sendPasswordResetEmail,
};
