
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");

const Admin = require("../models/Admin");
const Reseller = require("../models/Reseller");
const emailService = require("../services/emailService");

// HASH SECURITY TOKENS
const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

// GENERATE AUTHENTICATION TOKEN
const generateToken = (user) => {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured.");
  }

  return jwt.sign(
    {
      id: user._id,
      role: user.role,
      email: user.email,
    },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );
};

// ADMIN AND RESELLER LOGIN
exports.login = async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .toLowerCase()
      .trim();

    const password = req.body.password;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required.",
      });
    }

    let user = await Admin.findOne({
      email,
    }).select("+passwordHash");

    let role = "admin";

    if (!user) {
      user = await Reseller.findOne({
        email,
        isDeleted: { $ne: true },
      }).select("+passwordHash");

      role = "reseller";
    }

    if (!user || !user.passwordHash) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    if (
      user.status === "suspended" ||
      user.isActive === false
    ) {
      return res.status(403).json({
        success: false,
        message: "Your account is inactive or suspended.",
      });
    }

    if (role === "reseller" && user.status !== "active") {
      return res.status(403).json({
        success: false,
        message: "Your reseller account is not active.",
      });
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.passwordHash
    );

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = generateToken({
      _id: user._id,
      role,
      email: user.email,
    });

    return res.status(200).json({
      success: true,
      message: "Login successful.",
      token,
      user: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role,
      },
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to login.",
    });
  }
};

// ACCEPT RESELLER INVITATION AND SET PASSWORD
exports.acceptInvitation = async (req, res) => {
  try {
    const { token, password } = req.body;

    if (!token || !password) {
      return res.status(400).json({
        success: false,
        message: "Invitation token and password are required.",
      });
    }

    if (
      typeof password !== "string" ||
      password.length < 8
    ) {
      return res.status(400).json({
        success: false,
        message: "Password must contain at least 8 characters.",
      });
    }

    const reseller = await Reseller.findOne({
      invitationTokenHash: hashToken(token),
      invitationExpiresAt: { $gt: new Date() },
      status: "pending",
      isDeleted: { $ne: true },
    }).select("+invitationTokenHash");

    if (!reseller) {
      return res.status(400).json({
        success: false,
        message: "Invitation is invalid or has expired.",
      });
    }

    reseller.passwordHash = await bcrypt.hash(password, 12);
    reseller.invitationTokenHash = null;
    reseller.invitationExpiresAt = null;
    reseller.status = "active";

    await reseller.save();

    return res.status(200).json({
      success: true,
      message: "Your reseller account has been activated.",
    });
  } catch (error) {
    console.error("Invitation acceptance error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to activate reseller account.",
    });
  }
};

// REQUEST PASSWORD RESET
exports.forgotPassword = async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .toLowerCase()
      .trim();

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email is required.",
      });
    }

    if (!process.env.FRONTEND_URL) {
      throw new Error("FRONTEND_URL is not configured.");
    }

    const reseller = await Reseller.findOne({
      email,
      status: "active",
      isDeleted: { $ne: true },
    });

    // Do not disclose whether an account exists.
    if (!reseller) {
      return res.status(200).json({
        success: true,
        message:
          "If the account exists, password reset instructions will be sent.",
      });
    }

    // Generate a secure random reset token.
    const resetToken = crypto.randomBytes(32).toString("hex");

    reseller.passwordResetTokenHash = hashToken(resetToken);

    reseller.passwordResetExpiresAt = new Date(
      Date.now() + 15 * 60 * 1000
    );

    await reseller.save();

    const frontendUrl = process.env.FRONTEND_URL.replace(
      /\/+$/,
      ""
    );

    const resetUrl =
      `${frontendUrl}/reseller/reset-password?token=${encodeURIComponent(resetToken)}`;

    try {
      await emailService.sendPasswordResetEmail({
        email: reseller.email,
        firstName: reseller.firstName,
        resetUrl,
      });
    } catch (emailError) {
      // Invalidate the reset token if email delivery fails.
      reseller.passwordResetTokenHash = null;
      reseller.passwordResetExpiresAt = null;

      await reseller.save();

      throw emailError;
    }

    return res.status(200).json({
      success: true,
      message:
        "If the account exists, password reset instructions will be sent.",
    });
  } catch (error) {
    console.error("Forgot password error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to process password reset.",
    });
  }
};

// RESET RESELLER PASSWORD
exports.resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body;

    if (
      !token ||
      typeof token !== "string" ||
      typeof password !== "string" ||
      password.length < 8
    ) {
      return res.status(400).json({
        success: false,
        message:
          "A valid token and password of at least 8 characters are required.",
      });
    }

    const reseller = await Reseller.findOne({
      passwordResetTokenHash: hashToken(token),
      passwordResetExpiresAt: { $gt: new Date() },
      status: "active",
      isDeleted: { $ne: true },
    }).select("+passwordResetTokenHash");

    if (!reseller) {
      return res.status(400).json({
        success: false,
        message: "Password reset token is invalid or expired.",
      });
    }

    reseller.passwordHash = await bcrypt.hash(password, 12);

    // Make the reset token unusable after successful reset.
    reseller.passwordResetTokenHash = null;
    reseller.passwordResetExpiresAt = null;

    await reseller.save();

    return res.status(200).json({
      success: true,
      message: "Password reset successfully.",
    });
  } catch (error) {
    console.error("Reset password error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to reset password.",
    });
  }
};
