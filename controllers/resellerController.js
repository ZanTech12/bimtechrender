
const Reseller = require("../models/Reseller");
const Payment = require("../models/Payment");
const Commission = require("../models/Commission");
const Payout = require("../models/Payout");
const PromoCode = require("../models/PromoCode");

// RESELLER PROFILE
exports.getProfile = async (req, res) => {
  try {
    const resellerId = req.user.id;

    const reseller = await Reseller.findOne({
      _id: resellerId,
      isDeleted: { $ne: true },
    });

    if (!reseller) {
      return res.status(404).json({
        success: false,
        message: "Reseller account not found.",
      });
    }

    // Get the reseller's active promo code, if available.
    const promo = await PromoCode.findOne({
      resellerId: reseller._id,
      isActive: true,
    }).sort({ createdAt: -1 });

    const bankDetails = reseller.bankDetails || {};
    const accountNumber = bankDetails.accountNumber || "";

    return res.status(200).json({
      success: true,
      reseller: {
        id: reseller._id,
        firstName: reseller.firstName,
        lastName: reseller.lastName,
        email: reseller.email,
        phone: reseller.phone || "",
        status: reseller.status,
        createdAt: reseller.createdAt,

        commissionType: reseller.commissionType,
        commissionValue: Number(reseller.commissionValue || 0),

        // Backwards-compatible field for percentage commissions.
        commissionRate:
          reseller.commissionType === "percentage"
            ? Number(reseller.commissionValue || 0)
            : null,

        promoCode: promo?.code || "",
        discountAmount: Number(
          promo?.discountAmount ?? reseller.discountAmount ?? 0
        ),

        bankDetails: {
          bankName: bankDetails.bankName || "",
          accountName: bankDetails.accountName || "",
          accountNumber: accountNumber
            ? `****${String(accountNumber).slice(-4)}`
            : "",
        },
      },
    });
  } catch (error) {
    console.error("Reseller profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve reseller profile.",
    });
  }
};

// RESELLER DASHBOARD
exports.getDashboard = async (req, res) => {
  try {
    const resellerId = req.user.id;

    const reseller = await Reseller.findOne({
      _id: resellerId,
      isDeleted: { $ne: true },
    });

    if (!reseller) {
      return res.status(404).json({
        success: false,
        message: "Reseller account not found.",
      });
    }

    const [
      totalSales,
      commissions,
      payouts,
      promoCodes,
    ] = await Promise.all([
      Payment.countDocuments({
        resellerId,
        status: "successful",
      }),

      Commission.aggregate([
        { $match: { resellerId: reseller._id } },
        {
          $group: {
            _id: "$status",
            total: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ]),

      Payout.find({ resellerId })
        .sort({ createdAt: -1 })
        .limit(10)
        .select("-bankDetailsSnapshot"),

      PromoCode.find({ resellerId }),
    ]);

    const commissionSummary = {
      pending: 0,
      eligible: 0,
      processing: 0,
      paid: 0,
      failed: 0,
      reversed: 0,
    };

    commissions.forEach((item) => {
      commissionSummary[item._id] = item.total;
    });

    const bankDetails = reseller.bankDetails || {};
    const accountNumber = bankDetails.accountNumber || "";

    return res.status(200).json({
      success: true,

      reseller: {
        id: reseller._id,
        firstName: reseller.firstName,
        lastName: reseller.lastName,
        email: reseller.email,
        phone: reseller.phone,
        status: reseller.status,

        bankDetails: {
          bankName: bankDetails.bankName || "",
          accountName: bankDetails.accountName || "",
          accountNumber: accountNumber
            ? `****${String(accountNumber).slice(-4)}`
            : "",
        },
      },

      summary: {
        totalSales,
        commissionSummary,
      },

      promoCodes,

      recentPayouts: payouts,
    });
  } catch (error) {
    console.error("Reseller dashboard error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load reseller dashboard.",
    });
  }
};

// RESELLER TRANSACTIONS
exports.getTransactions = async (req, res) => {
  try {
    const transactions = await Payment.find({
      resellerId: req.user.id,
    })
      .select(
        "reference studentName studentEmail amountPaid discountAmount commissionAmount status paidAt createdAt"
      )
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: transactions.length,
      transactions,
    });
  } catch (error) {
    console.error("Reseller transactions error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve transactions.",
    });
  }
};

// RESELLER COMMISSIONS
exports.getCommissions = async (req, res) => {
  try {
    const commissions = await Commission.find({
      resellerId: req.user.id,
    })
      .populate("paymentId", "reference studentName studentEmail paidAt")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      commissions,
    });
  } catch (error) {
    console.error("Reseller commissions error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve commissions.",
    });
  }
};

// RESELLER PAYOUT HISTORY
exports.getPayouts = async (req, res) => {
  try {
    const payouts = await Payout.find({
      resellerId: req.user.id,
    })
      .select("-bankDetailsSnapshot")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      payouts,
    });
  } catch (error) {
    console.error("Reseller payout history error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve payout history.",
    });
  }
};
