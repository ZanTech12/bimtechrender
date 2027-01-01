const Payout = require("../models/Payout");
const Commission = require("../models/Commission");
const payoutService = require("../services/payoutService");

// ADMIN: GET ALL PAYOUTS
exports.getAllPayouts = async (req, res) => {
  try {
    const payouts = await Payout.find()
      .populate("resellerId", "firstName lastName email")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: payouts.length,
      payouts,
    });
  } catch (error) {
    console.error("Get payouts error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve payouts.",
    });
  }
};

// ADMIN: GET ONE PAYOUT
exports.getPayout = async (req, res) => {
  try {
    const payout = await Payout.findById(req.params.id)
      .populate("resellerId", "firstName lastName email");

    if (!payout) {
      return res.status(404).json({
        success: false,
        message: "Payout not found.",
      });
    }

    return res.status(200).json({
      success: true,
      payout,
    });
  } catch (error) {
    console.error("Get payout error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve payout.",
    });
  }
};

// ADMIN: PROCESS A PAYOUT
exports.processPayout = async (req, res) => {
  try {
    const payout = await Payout.findById(req.params.id);

    if (!payout) {
      return res.status(404).json({
        success: false,
        message: "Payout not found.",
      });
    }

    if (!["pending", "failed"].includes(payout.status)) {
      return res.status(400).json({
        success: false,
        message: "This payout cannot be processed in its current state.",
      });
    }

    // The payout service must enforce idempotency and verify
    // transfer status with Flutterwave before changing records.
    const result = await payoutService.processPayout(payout._id);

    return res.status(200).json({
      success: true,
      message: "Payout processing request completed.",
      result,
    });
  } catch (error) {
    console.error("Process payout error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to process payout.",
    });
  }
};
