const express = require("express");
const router = express.Router();

const {
  login,
  acceptInvitation,
  forgotPassword,
  resetPassword,
} = require("../controllers/authController");

const rateLimit = require("express-rate-limit");

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many attempts. Please try again later.",
  },
});

router.post("/login", authLimiter, login);
router.post("/accept-invitation", authLimiter, acceptInvitation);
router.post("/forgot-password", authLimiter, forgotPassword);
router.post("/reset-password", authLimiter, resetPassword);

module.exports = router;