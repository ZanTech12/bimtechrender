
const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/roleMiddleware");

const resellerController = require("../controllers/resellerController");

// Protect all reseller routes
router.use(authMiddleware);
router.use(requireRole("reseller"));

// RESELLER DASHBOARD
router.get("/dashboard", resellerController.getDashboard);

// RESELLER PROFILE
router.get("/profile", resellerController.getProfile);

// RESELLER TRANSACTIONS
router.get("/transactions", resellerController.getTransactions);

// RESELLER COMMISSIONS
router.get("/commissions", resellerController.getCommissions);

// RESELLER PAYOUT HISTORY
router.get("/payouts", resellerController.getPayouts);

module.exports = router;
