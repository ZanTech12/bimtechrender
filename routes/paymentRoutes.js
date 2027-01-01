
const express = require("express");
const rateLimit = require("express-rate-limit");

const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/roleMiddleware");

const paymentController = require("../controllers/paymentController");

// ============================================
// PUBLIC PAYMENT RATE LIMITER
// ============================================

const publicPaymentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many payment requests. Please try again later.",
  },
});

// ============================================
// PUBLIC PAYMENT ROUTES
// ============================================

// Student initializes a Flutterwave payment.
router.post(
  "/initialize",
  publicPaymentLimiter,
  paymentController.initializePayment
);

// Student verifies a completed Flutterwave payment.
router.post(
  "/verify",
  publicPaymentLimiter,
  paymentController.verifyPayment
);

// Flutterwave webhook.
// Authentication is handled through Flutterwave's verif-hash.
router.post(
  "/flutterwave/webhook",
  paymentController.flutterwaveWebhook
);

// ============================================
// ADMIN-ONLY PAYMENT ROUTES
// ============================================

router.use(authMiddleware);
router.use(requireRole("admin"));

router.get("/statistics", paymentController.getPaymentStatistics);
router.get("/", paymentController.getAllPayments);
router.get("/:id", paymentController.getPayment);

// Admin cancels an eligible pending payment.
router.patch("/:id/cancel", paymentController.cancelPayment);

module.exports = router;
