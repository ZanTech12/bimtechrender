const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/roleMiddleware");

const payoutController = require("../controllers/payoutController");

router.use(authMiddleware);
router.use(requireRole("admin"));

router.get("/", payoutController.getAllPayouts);
router.get("/:id", payoutController.getPayout);
router.post("/:id/process", payoutController.processPayout);

module.exports = router;