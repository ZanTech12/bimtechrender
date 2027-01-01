const PromoCode = require("../models/PromoCode");
const Reseller = require("../models/Reseller");

const CBT_PRICE = 2000;

// VALIDATE PROMO CODE
exports.validatePromoCode = async (req, res) => {
  try {
    const { code } = req.body;

    if (!code) {
      return res.status(400).json({
        success: false,
        message: "Promo code is required.",
      });
    }

    const promo = await PromoCode.findOne({
      code: code.trim().toUpperCase(),
      isActive: true,
    }).populate("resellerId");

    if (
      !promo ||
      !promo.resellerId ||
      promo.resellerId.status !== "active"
    ) {
      return res.status(404).json({
        success: false,
        message: "Invalid or inactive promo code.",
      });
    }

    if (promo.expiresAt && promo.expiresAt <= new Date()) {
      return res.status(400).json({
        success: false,
        message: "This promo code has expired.",
      });
    }

    if (
      promo.usageLimit !== null &&
      promo.usageCount >= promo.usageLimit
    ) {
      return res.status(400).json({
        success: false,
        message: "This promo code has reached its usage limit.",
      });
    }

    const discount = Number(promo.discountAmount);

    if (
      !Number.isFinite(discount) ||
      discount < 0 ||
      discount > CBT_PRICE
    ) {
      return res.status(400).json({
        success: false,
        message: "Promo code configuration is invalid.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Promo code applied successfully.",
      promo: {
        code: promo.code,
        discountAmount: discount,
        originalPrice: CBT_PRICE,
        finalPrice: CBT_PRICE - discount,
      },
    });
  } catch (error) {
    console.error("Promo validation error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to validate promo code.",
    });
  }
};

// GET ALL PROMO CODES
exports.getPromoCodes = async (req, res) => {
  try {
    const promos = await PromoCode.find()
      .populate("resellerId", "firstName lastName email")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      promos,
    });
  } catch (error) {
    console.error("Get promo codes error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve promo codes.",
    });
  }
};

// UPDATE PROMO CODE
exports.updatePromoCode = async (req, res) => {
  try {
    const { discountAmount, isActive, expiresAt, usageLimit } = req.body;

    const promo = await PromoCode.findById(req.params.id);

    if (!promo) {
      return res.status(404).json({
        success: false,
        message: "Promo code not found.",
      });
    }

    if (discountAmount !== undefined) {
      const discount = Number(discountAmount);

      if (
        !Number.isFinite(discount) ||
        discount < 0 ||
        discount > CBT_PRICE
      ) {
        return res.status(400).json({
          success: false,
          message: "Discount must be between ₦0 and ₦2,000.",
        });
      }

      promo.discountAmount = discount;

      await Reseller.findByIdAndUpdate(promo.resellerId, {
        discountAmount: discount,
      });
    }

    if (isActive !== undefined) promo.isActive = Boolean(isActive);

    if (expiresAt !== undefined) {
      promo.expiresAt = expiresAt ? new Date(expiresAt) : null;
    }

    if (usageLimit !== undefined) {
      const limit = usageLimit === null ? null : Number(usageLimit);

      if (limit !== null && (!Number.isInteger(limit) || limit < 1)) {
        return res.status(400).json({
          success: false,
          message: "Usage limit must be a positive whole number.",
        });
      }

      promo.usageLimit = limit;
    }

    await promo.save();

    return res.status(200).json({
      success: true,
      message: "Promo code updated successfully.",
      promo,
    });
  } catch (error) {
    console.error("Update promo code error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update promo code.",
    });
  }
};