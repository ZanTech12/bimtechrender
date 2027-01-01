const Commission = require("../models/Commission");
const Reseller = require("../models/Reseller");

// ADMIN: GET ALL COMMISSIONS
exports.getAllCommissions = async (req, res) => {
  try {
    const {
      status,
      resellerId,
      page = 1,
      limit = 20,
    } = req.query;

    const filter = {};

    if (status) {
      filter.status = status;
    }

    if (resellerId) {
      filter.resellerId = resellerId;
    }

    const pageNumber = Math.max(1, Number(page) || 1);
    const pageLimit = Math.min(100, Math.max(1, Number(limit) || 20));

    const [commissions, total] = await Promise.all([
      Commission.find(filter)
        .populate("resellerId", "firstName lastName email")
        .populate("paymentId", "reference studentName amountPaid status")
        .populate("payoutId", "reference status")
        .sort({ createdAt: -1 })
        .skip((pageNumber - 1) * pageLimit)
        .limit(pageLimit),

      Commission.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      commissions,
      pagination: {
        total,
        page: pageNumber,
        limit: pageLimit,
        totalPages: Math.ceil(total / pageLimit),
      },
    });
  } catch (error) {
    console.error("Get commissions error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve commissions.",
    });
  }
};

// ADMIN: GET COMMISSION STATISTICS
exports.getCommissionStatistics = async (req, res) => {
  try {
    const statistics = await Commission.aggregate([
      {
        $group: {
          _id: "$status",
          totalAmount: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]);

    const summary = {
      pending: 0,
      eligible: 0,
      processing: 0,
      paid: 0,
      failed: 0,
      reversed: 0,
    };

    const counts = { ...summary };

    statistics.forEach((item) => {
      summary[item._id] = item.totalAmount;
      counts[item._id] = item.count;
    });

    return res.status(200).json({
      success: true,
      amounts: summary,
      counts,
      totalCommission: Object.values(summary).reduce(
        (total, amount) => total + amount,
        0
      ),
    });
  } catch (error) {
    console.error("Commission statistics error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve commission statistics.",
    });
  }
};

// ADMIN: GET ONE RESELLER'S COMMISSIONS
exports.getResellerCommissions = async (req, res) => {
  try {
    const { resellerId } = req.params;

    const reseller = await Reseller.findById(resellerId).select(
      "firstName lastName email"
    );

    if (!reseller) {
      return res.status(404).json({
        success: false,
        message: "Reseller not found.",
      });
    }

    const commissions = await Commission.find({ resellerId })
      .populate("paymentId", "reference studentName amountPaid paidAt")
      .populate("payoutId", "reference status")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      reseller,
      commissions,
    });
  } catch (error) {
    console.error("Reseller commissions error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve reseller commissions.",
    });
  }
};

// ADMIN: MARK A COMMISSION AS ELIGIBLE
exports.markCommissionEligible = async (req, res) => {
  try {
    const commission = await Commission.findById(req.params.id);

    if (!commission) {
      return res.status(404).json({
        success: false,
        message: "Commission not found.",
      });
    }

    if (commission.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: "Only pending commissions can be made eligible.",
      });
    }

    commission.status = "eligible";
    commission.eligibleAt = new Date();

    await commission.save();

    return res.status(200).json({
      success: true,
      message: "Commission marked as eligible.",
      commission,
    });
  } catch (error) {
    console.error("Mark commission eligible error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update commission.",
    });
  }
};