
const express = require("express");
const { Resend } = require("resend");
const rateLimit = require("express-rate-limit");

const router = express.Router();

const resend = new Resend(process.env.RESEND_API_KEY);

// Limit repeated contact submissions
const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many messages. Please try again later.",
  },
});

router.post("/", contactLimiter, async (req, res) => {
  try {
    const {
      name,
      email,
      school,
      service,
      message,
    } = req.body;

    // Validate required fields
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof message !== "string" ||
      !name.trim() ||
      !email.trim() ||
      !message.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide your name, email and message.",
      });
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanSchool =
      typeof school === "string" ? school.trim() : "";
    const cleanService =
      typeof service === "string" ? service.trim() : "";
    const cleanMessage = message.trim();

    // Length validation
    if (
      cleanName.length > 150 ||
      cleanEmail.length > 254 ||
      cleanSchool.length > 200 ||
      cleanService.length > 100 ||
      cleanMessage.length > 5000
    ) {
      return res.status(400).json({
        success: false,
        message: "One or more fields exceed the allowed length.",
      });
    }

    // Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    if (!process.env.RESEND_API_KEY) {
      console.error("RESEND_API_KEY is missing.");

      return res.status(500).json({
        success: false,
        message: "Email service is not configured.",
      });
    }

    if (
      !process.env.RECIPIENT_EMAIL ||
      !process.env.SENDER_EMAIL
    ) {
      console.error("Email configuration is incomplete.");

      return res.status(500).json({
        success: false,
        message: "Email service is not properly configured.",
      });
    }

    // Escape HTML to prevent injected markup
    const escapeHtml = (value) =>
      String(value).replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[char]);

    const safeName = escapeHtml(cleanName);
    const safeEmail = escapeHtml(cleanEmail);
    const safeSchool = escapeHtml(cleanSchool || "Not provided");
    const safeService = escapeHtml(cleanService || "Not specified");
    const safeMessage = escapeHtml(cleanMessage).replace(/\n/g, "<br>");

    // Send email through Resend
    const { data, error } = await resend.emails.send({
      from: `BimTech SOLUTIONS <${process.env.SENDER_EMAIL}>`,
      to: [process.env.RECIPIENT_EMAIL],
      replyTo: cleanEmail,
      subject: `New Website Enquiry - ${cleanName}`,

      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        </head>

        <body style="margin:0;padding:30px;background:#f1f5f9;font-family:Arial,sans-serif;">

          <div style="max-width:650px;margin:auto;background:#ffffff;border-radius:12px;overflow:hidden;">

            <div style="background:#102B55;padding:35px;text-align:center;">
              <h1 style="color:#ffffff;margin:0;">
                BimTech SOLUTIONS
              </h1>

              <p style="color:#cbd5e1;margin-bottom:0;">
                New Website Contact Enquiry
              </p>
            </div>

            <div style="padding:30px;color:#172554;">

              <h2>Contact Details</h2>

              <p><strong>Full Name:</strong> ${safeName}</p>

              <p><strong>Email:</strong> ${safeEmail}</p>

              <p><strong>School:</strong> ${safeSchool}</p>

              <p><strong>Service Interest:</strong> ${safeService}</p>

              <hr style="border:0;border-top:1px solid #e2e8f0;margin:25px 0;" />

              <h3>Message</h3>

              <p style="line-height:1.8;color:#475569;">
                ${safeMessage}
              </p>

              <div style="margin-top:30px;padding:15px;background:#eff6ff;border-radius:8px;">
                <p style="margin:0;font-size:13px;color:#1e40af;">
                  Reply directly to this email to respond to the enquiry.
                </p>
              </div>

            </div>

            <div style="background:#f8fafc;padding:20px;text-align:center;">
              <p style="font-size:12px;color:#64748b;">
                BimTech SOLUTIONS<br />
                bimtechsolutions.com.ng
              </p>
            </div>

          </div>

        </body>
        </html>
      `,
    });

    if (error) {
      console.error("Resend delivery error:", error);

      return res.status(502).json({
        success: false,
        message: "Unable to send your message. Please try again.",
      });
    }

    console.log("\n======================================");
console.log("       RESEND EMAIL DELIVERY");
console.log("======================================");
console.log("Status: SUCCESS");
console.log("Recipient:", process.env.RECIPIENT_EMAIL);
console.log("Sender:", process.env.SENDER_EMAIL);
console.log("Customer:", cleanName);
console.log("Customer Email:", cleanEmail);
console.log("Service:", cleanService || "Not specified");
console.log("Resend Email ID:", data.id);
console.log("Timestamp:", new Date().toISOString());
console.log("======================================\n");

    return res.status(200).json({
      success: true,
      message: "Your message has been sent successfully.",
      id: data.id,
    });

  } catch (error) {
    console.error("Contact route error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong. Please try again.",
    });
  }
});

module.exports = router;
