
const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/roleMiddleware");

const adminController = require("../controllers/adminController");
const paymentController = require("../controllers/paymentController");
const commissionController = require("../controllers/commissionController");
const payoutController = require("../controllers/payoutController");
const promoController = require("../controllers/promoController");

// ============================================
// ADMIN AUTHENTICATION
// ============================================

router.use(authMiddleware);
router.use(requireRole("admin"));

// ============================================
// RESELLER MANAGEMENT
// ============================================

router.post(
  "/resellers",
  adminController.createReseller
);

router.get(
  "/resellers",
  adminController.getResellers
);

router.get(
  "/resellers/:id",
  adminController.getReseller
);

router.patch(
  "/resellers/:id",
  adminController.updateReseller
);

router.put(
  "/resellers/:id",
  adminController.updateReseller
);

router.patch(
  "/resellers/:id/suspend",
  adminController.suspendReseller
);

router.patch(
  "/resellers/:id/activate",
  adminController.activateReseller
);

router.delete(
  "/resellers/:id",
  adminController.deleteReseller
);

// ============================================
// PAYMENT MANAGEMENT
// ============================================

router.get(
  "/payments",
  paymentController.getAllPayments
);

router.get(
  "/payments/statistics",
  paymentController.getPaymentStatistics
);

router.get(
  "/payments/:id",
  paymentController.getPayment
);

router.patch(
  "/payments/:id/cancel",
  paymentController.cancelPayment
);

// ============================================
// COMMISSION MANAGEMENT
// ============================================

router.get(
  "/commissions",
  commissionController.getAllCommissions
);

router.get(
  "/commissions/statistics",
  commissionController.getCommissionStatistics
);

router.get(
  "/resellers/:resellerId/commissions",
  commissionController.getResellerCommissions
);

router.patch(
  "/commissions/:id/eligible",
  commissionController.markCommissionEligible
);

// ============================================
// PROMO CODE MANAGEMENT
// ============================================

router.get(
  "/promos",
  promoController.getPromoCodes
);

router.patch(
  "/promos/:id",
  promoController.updatePromoCode
);

// ============================================
// PAYOUT MANAGEMENT
// ============================================

router.get(
  "/payouts",
  payoutController.getAllPayouts
);

router.get(
  "/payouts/:id",
  payoutController.getPayout
);

router.post(
  "/payouts/:id/process",
  payoutController.processPayout
);

module.exports = router;
