
const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const Reseller = require("../models/Reseller");
const PromoCode = require("../models/PromoCode");

const generatePromoCode = () =>
  `BIM${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

// ============================================
// HELPER: FORMAT RESELLER RESPONSE
// ============================================

const formatReseller = (reseller, promo = null) => {
  const data =
    typeof reseller.toObject === "function"
      ? reseller.toObject()
      : { ...reseller };

  return {
    ...data,
    id: String(data._id || data.id),

    // Support both frontend and backend commission names.
    commissionValue: Number(data.commissionValue || 0),
    commissionRate: Number(data.commissionValue || 0),

    promoCode: promo?.code || data.promoCode || "",
    promoCodeActive: promo
      ? Boolean(promo.isActive)
      : Boolean(data.promoCodeActive),
  };
};

// ============================================
// CREATE RESELLER
// ============================================

exports.createReseller = async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      email,
      password,
      phone,
      commissionType,
      commissionValue,
      commissionRate,
      discountAmount,
      promoCode,
      bankDetails,
      bankName,
      accountName,
      accountNumber,
    } = req.body;

    if (
      !firstName?.trim() ||
      !lastName?.trim() ||
      !email?.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "First name, last name and email are required.",
      });
    }

    if (
      !password ||
      typeof password !== "string" ||
      password.length < 8
    ) {
      return res.status(400).json({
        success: false,
        message: "A password of at least 8 characters is required.",
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    const existing = await Reseller.findOne({
      email: cleanEmail,
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        message: "A reseller with this email already exists.",
      });
    }

    const selectedCommissionType =
      commissionType || "percentage";

    const rawCommission =
      commissionValue !== undefined
        ? commissionValue
        : commissionRate;

    const selectedCommissionValue =
      rawCommission === undefined || rawCommission === ""
        ? 0
        : Number(rawCommission);

    const discount = Number(discountAmount ?? 0);

    if (
      !["fixed", "percentage"].includes(selectedCommissionType) ||
      !Number.isFinite(selectedCommissionValue) ||
      !Number.isFinite(discount) ||
      selectedCommissionValue < 0 ||
      discount < 0 ||
      discount > 2000
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid commission or discount configuration.",
      });
    }

    if (
      selectedCommissionType === "percentage" &&
      selectedCommissionValue > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Percentage commission cannot exceed 100%.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const selectedBankDetails = {
      bankName: bankDetails?.bankName || bankName || "",
      bankCode: bankDetails?.bankCode || "",
      accountName: bankDetails?.accountName || accountName || "",
      accountNumber:
        bankDetails?.accountNumber || accountNumber || "",
    };

    const cleanPromoCode = promoCode?.trim()
      ? promoCode.trim().toUpperCase()
      : generatePromoCode();

    const existingPromoCode = await PromoCode.findOne({
      code: cleanPromoCode,
    });

    if (existingPromoCode) {
      return res.status(409).json({
        success: false,
        message: "This promo code is already assigned. Choose another.",
      });
    }

    const reseller = await Reseller.create({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: cleanEmail,
      phone: phone || "",
      passwordHash,
      commissionType: selectedCommissionType,
      commissionValue: selectedCommissionValue,
      discountAmount: discount,
      bankDetails: selectedBankDetails,
      status: "active",
      isDeleted: false,
      invitationTokenHash: null,
      invitationExpiresAt: null,
    });

    try {
      const createdPromoCode = await PromoCode.create({
        code: cleanPromoCode,
        resellerId: reseller._id,
        discountAmount: discount,
        isActive: true,
      });

      return res.status(201).json({
        success: true,
        message: "Reseller account created successfully.",
        reseller: {
          ...formatReseller(reseller, createdPromoCode),
          bankDetails: {
            bankName: reseller.bankDetails.bankName,
            accountName: reseller.bankDetails.accountName,
            accountNumber: reseller.bankDetails.accountNumber
              ? `****${reseller.bankDetails.accountNumber.slice(-4)}`
              : "",
          },
        },
      });
    } catch (promoError) {
      await Reseller.findByIdAndDelete(reseller._id);
      throw promoError;
    }
  } catch (error) {
    console.error("Create reseller error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create reseller.",
    });
  }
};

// ============================================
// GET ALL RESELLERS
// ============================================

exports.getResellers = async (req, res) => {
  try {
    const resellers = await Reseller.find({
      isDeleted: { $ne: true },
    })
      .select(
        "-passwordHash -invitationTokenHash -passwordResetTokenHash"
      )
      .sort({ createdAt: -1 })
      .lean();

    const resellerIds = resellers.map((item) => item._id);

    const promoCodes = await PromoCode.find({
      resellerId: { $in: resellerIds },
    })
      .select("code resellerId discountAmount isActive")
      .sort({ createdAt: -1 })
      .lean();

    const promoCodeMap = new Map();

    for (const promo of promoCodes) {
      const id = String(promo.resellerId);
      const existing = promoCodeMap.get(id);

      if (
        !existing ||
        (promo.isActive && !existing.isActive)
      ) {
        promoCodeMap.set(id, promo);
      }
    }

    const result = resellers.map((reseller) => {
      const promo = promoCodeMap.get(String(reseller._id));

      return formatReseller(reseller, promo);
    });

    return res.status(200).json({
      success: true,
      count: result.length,
      resellers: result,
    });
  } catch (error) {
    console.error("Get resellers error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve resellers.",
    });
  }
};

// ============================================
// GET ONE RESELLER
// ============================================

exports.getReseller = async (req, res) => {
  try {
    const reseller = await Reseller.findOne({
      _id: req.params.id,
      isDeleted: { $ne: true },
    }).select(
      "-passwordHash -invitationTokenHash -passwordResetTokenHash"
    );

    if (!reseller) {
      return res.status(404).json({
        success: false,
        message: "Reseller not found.",
      });
    }

    const promoCodes = await PromoCode.find({
      resellerId: reseller._id,
    }).sort({ createdAt: -1 });

    const activePromo =
      promoCodes.find((item) => item.isActive) ||
      promoCodes[0] ||
      null;

    return res.status(200).json({
      success: true,
      reseller: formatReseller(reseller, activePromo),
      promoCodes,
    });
  } catch (error) {
    console.error("Get reseller error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve reseller.",
    });
  }
};

// ============================================
// UPDATE RESELLER
// ============================================

exports.updateReseller = async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      phone,
      commissionType,
      commissionValue,
      commissionRate,
      discountAmount,
      bankDetails,
      status,
    } = req.body;

    const reseller = await Reseller.findOne({
      _id: req.params.id,
      isDeleted: { $ne: true },
    });

    if (!reseller) {
      return res.status(404).json({
        success: false,
        message: "Reseller not found.",
      });
    }

    if (commissionType !== undefined) {
      if (!["fixed", "percentage"].includes(commissionType)) {
        return res.status(400).json({
          success: false,
          message: "Invalid commission type.",
        });
      }

      reseller.commissionType = commissionType;
    }

    const incomingCommission =
      commissionValue !== undefined
        ? commissionValue
        : commissionRate;

    if (incomingCommission !== undefined) {
      const value = Number(incomingCommission);

      if (
        !Number.isFinite(value) ||
        value < 0 ||
        (reseller.commissionType === "percentage" && value > 100)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid commission value.",
        });
      }

      reseller.commissionValue = value;
    }

    if (discountAmount !== undefined) {
      const discount = Number(discountAmount);

      if (
        !Number.isFinite(discount) ||
        discount < 0 ||
        discount > 2000
      ) {
        return res.status(400).json({
          success: false,
          message: "Discount must be between ₦0 and ₦2,000.",
        });
      }

      reseller.discountAmount = discount;

      await PromoCode.updateMany(
        { resellerId: reseller._id },
        { $set: { discountAmount: discount } }
      );
    }

    if (firstName !== undefined) {
      if (typeof firstName !== "string" || !firstName.trim()) {
        return res.status(400).json({
          success: false,
          message: "First name cannot be empty.",
        });
      }

      reseller.firstName = firstName.trim();
    }

    if (lastName !== undefined) {
      if (typeof lastName !== "string" || !lastName.trim()) {
        return res.status(400).json({
          success: false,
          message: "Last name cannot be empty.",
        });
      }

      reseller.lastName = lastName.trim();
    }

    if (phone !== undefined) {
      reseller.phone = phone;
    }

    if (bankDetails !== undefined) {
      reseller.bankDetails = {
        bankName: bankDetails.bankName || "",
        bankCode: bankDetails.bankCode || "",
        accountName: bankDetails.accountName || "",
        accountNumber: bankDetails.accountNumber || "",
      };
    }

    if (status !== undefined) {
      if (!["pending", "active", "suspended"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid reseller status.",
        });
      }

      reseller.status = status;
    }

    await reseller.save();

    const promoCodes = await PromoCode.find({
      resellerId: reseller._id,
    }).sort({ createdAt: -1 });

    const activePromo =
      promoCodes.find((item) => item.isActive) ||
      promoCodes[0] ||
      null;

    return res.status(200).json({
      success: true,
      message: "Reseller updated successfully.",
      reseller: formatReseller(reseller, activePromo),
    });
  } catch (error) {
    console.error("Update reseller error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update reseller.",
    });
  }
};

// ============================================
// SUSPEND RESELLER
// ============================================

exports.suspendReseller = async (req, res) => {
  try {
    const reseller = await Reseller.findOne({
      _id: req.params.id,
      isDeleted: { $ne: true },
    });

    if (!reseller) {
      return res.status(404).json({
        success: false,
        message: "Reseller not found.",
      });
    }

    reseller.status = "suspended";
    await reseller.save();

    await PromoCode.updateMany(
      { resellerId: reseller._id },
      { $set: { isActive: false } }
    );

    return res.status(200).json({
      success: true,
      message: "Reseller suspended successfully.",
    });
  } catch (error) {
    console.error("Suspend reseller error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to suspend reseller.",
    });
  }
};

// ============================================
// ACTIVATE RESELLER
// ============================================

exports.activateReseller = async (req, res) => {
  try {
    const reseller = await Reseller.findOne({
      _id: req.params.id,
      isDeleted: { $ne: true },
    });

    if (!reseller) {
      return res.status(404).json({
        success: false,
        message: "Reseller not found or has been deleted.",
      });
    }

    reseller.status = "active";
    await reseller.save();

    await PromoCode.updateMany(
      { resellerId: reseller._id },
      { $set: { isActive: true } }
    );

    return res.status(200).json({
      success: true,
      message: "Reseller activated successfully.",
    });
  } catch (error) {
    console.error("Activate reseller error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to activate reseller.",
    });
  }
};

// ============================================
// DELETE RESELLER (SOFT DELETE)
// ============================================

exports.deleteReseller = async (req, res) => {
  try {
    const reseller = await Reseller.findOne({
      _id: req.params.id,
      isDeleted: { $ne: true },
    });

    if (!reseller) {
      return res.status(404).json({
        success: false,
        message: "Reseller not found.",
      });
    }

    reseller.isDeleted = true;
    reseller.status = "suspended";

    await reseller.save();

    await PromoCode.updateMany(
      { resellerId: reseller._id },
      { $set: { isActive: false } }
    );

    return res.status(200).json({
      success: true,
      message:
        "Reseller removed successfully. Financial records have been preserved.",
    });
  } catch (error) {
    console.error("Delete reseller error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to delete reseller.",
    });
  }
};
