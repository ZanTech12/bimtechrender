
const mongoose = require("mongoose");
const crypto = require("crypto");

const Payment = require("../models/Payment");
const Commission = require("../models/Commission");
const PromoCode = require("../models/PromoCode");

const flutterwaveService = require("../services/flutterwaveService");
const commissionService = require("../services/commissionService");
const activationService = require("../services/activationService");

const DEFAULT_CURRENCY = "NGN";
const CBT_PRICE = 2000;

// ============================================
// HELPER FUNCTIONS
// ============================================

const escapeRegex = (value) => {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

const roundMoney = (amount) => {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
};

const getFrontendUrl = () => {
  const url = (
    process.env.FRONTEND_URL ||
    "http://localhost:3000"
  ).trim();

  return url.replace(/\/+$/, "");
};

const generatePaymentReference = () => {
  return `BIMTECH-${Date.now()}-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
};

// ============================================
// STUDENT: INITIALISE PAYMENT
// ============================================

exports.initializePayment = async (req, res) => {
  try {
    const {
      studentName,
      studentEmail,
      studentPhone,
      deviceId,
      promoCode,
    } = req.body || {};

    // ----------------------------------------
    // VALIDATE STUDENT DETAILS
    // ----------------------------------------

    if (
      !studentName ||
      !studentEmail ||
      !studentPhone ||
      !deviceId
    ) {
      return res.status(400).json({
        success: false,
        message: "Student name, email, phone number and device ID are required.",
      });
    }

    const normalizedName = String(studentName).trim();
    const normalizedEmail = String(studentEmail).trim().toLowerCase();
    const normalizedPhone = String(studentPhone).trim();
    const normalizedDeviceId = String(deviceId).trim();

    if (
      normalizedName.length < 2 ||
      normalizedName.length > 120
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid student name.",
      });
    }

    if (
      normalizedEmail.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address.",
      });
    }

    if (
      normalizedPhone.length < 7 ||
      normalizedPhone.length > 25
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid phone number.",
      });
    }

    if (
      normalizedDeviceId.length < 3 ||
      normalizedDeviceId.length > 200
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid CBT device ID.",
      });
    }

    // ----------------------------------------
    // DEFAULT PAYMENT VALUES
    // ----------------------------------------

    let discountAmount = 0;
let resellerId = null;
let promoCodeId = null;
let normalizedPromoCode = "";
let commissionType = "fixed";
let commissionValue = 0;
    // ----------------------------------------
    // VALIDATE PROMO CODE ON THE SERVER
    // ----------------------------------------

    if (promoCode && String(promoCode).trim()) {
      normalizedPromoCode = String(promoCode)
        .trim()
        .toUpperCase();

      const promo = await PromoCode.findOne({
        code: normalizedPromoCode,
        isActive: true,
      }).populate("resellerId");

      if (
        !promo ||
        !promo.resellerId ||
        promo.resellerId.status !== "active" ||
        promo.resellerId.isDeleted
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid or inactive promo code.",
        });
      }

      if (
        promo.expiresAt &&
        new Date(promo.expiresAt) <= new Date()
      ) {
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

      const configuredDiscount = Number(promo.discountAmount);

      if (
        !Number.isFinite(configuredDiscount) ||
        configuredDiscount < 0 ||
        configuredDiscount >= CBT_PRICE
      ) {
        return res.status(400).json({
          success: false,
          message: "The promo code has an invalid discount configuration.",
        });
      }

   discountAmount = roundMoney(configuredDiscount);

promoCodeId = promo._id;
resellerId = promo.resellerId._id;

      // Save a snapshot of the reseller commission settings.
      // Later admin changes will not alter this payment.
      commissionType = promo.resellerId.commissionType;
      commissionValue = Number(
        promo.resellerId.commissionValue || 0
      );

      if (
        !["fixed", "percentage"].includes(commissionType) ||
        !Number.isFinite(commissionValue) ||
        commissionValue < 0 ||
        (commissionType === "percentage" && commissionValue > 100)
      ) {
        return res.status(400).json({
          success: false,
          message: "The reseller commission configuration is invalid.",
        });
      }
    }

    // ----------------------------------------
    // CALCULATE PAYMENT
    // ----------------------------------------

    const amountPaid = roundMoney(
      CBT_PRICE - discountAmount
    );

    if (amountPaid <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment amount.",
      });
    }

    // ----------------------------------------
    // CREATE UNIQUE PAYMENT REFERENCE
    // ----------------------------------------

    const reference = generatePaymentReference();

const countPromoUsageOnce = async (paymentId) => {
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      // Atomically claim the right to count this payment's promo.
      const claimedPayment = await Payment.findOneAndUpdate(
        {
          _id: paymentId,
          promoCodeId: { $ne: null },
          promoUsageCountedAt: null,
          status: "successful",
        },
        {
          $set: {
            promoUsageCountedAt: new Date(),
          },
        },
        {
          new: true,
          session,
        }
      );

      // Already counted, or no promo was used.
      if (!claimedPayment) {
        return;
      }

      // Increment the exact promo code used at checkout.
      const result = await PromoCode.updateOne(
        {
          _id: claimedPayment.promoCodeId,
        },
        {
          $inc: {
            usageCount: 1,
          },
        },
        {
          session,
        }
      );

      if (result.matchedCount !== 1) {
        throw new Error(
          "Promo code could not be found while recording its usage."
        );
      }
    });
  } finally {
    await session.endSession();
  }
};

    

    // ----------------------------------------
    // CREATE PENDING PAYMENT RECORD
    // ----------------------------------------

const payment = await Payment.create({
  reference,

  studentName: normalizedName,
  studentEmail: normalizedEmail,
  studentPhone: normalizedPhone,

  deviceId: normalizedDeviceId,

  product: "BIMTECH_JAMB_CBT",

  baseAmount: CBT_PRICE,
  discountAmount,
  amountPaid,

  resellerId,
  promoCodeId,
  promoCode: normalizedPromoCode || null,

  commissionType,
  commissionValue,

  commissionAmount: 0,
  adminAmount: 0,

  promoUsageCountedAt: null,

  status: "pending",
  activationStatus: "pending",
});
    // ----------------------------------------
    // INITIALISE FLUTTERWAVE CHECKOUT
    // ----------------------------------------

    const redirectUrl =
      `${getFrontendUrl()}/checkout`;

    try {
      const flutterwavePayment =
        await flutterwaveService.initializePayment({
          amount: amountPaid,
          currency: DEFAULT_CURRENCY,
          reference,

          redirectUrl,

          customer: {
            name: normalizedName,
            email: normalizedEmail,
            phone: normalizedPhone,
          },

          meta: {
            paymentReference: reference,
            deviceId: normalizedDeviceId,
            product: "BIMTECH_JAMB_CBT",
          },

          title: "BimTech SOLUTIONS",
          description: "BimTech JAMB CBT Software Purchase",
        });

      return res.status(201).json({
        success: true,
        message: "Payment initialised successfully.",

        checkoutUrl: flutterwavePayment.checkoutUrl,

        payment: {
          reference,
          amount: amountPaid,
          currency: DEFAULT_CURRENCY,
          baseAmount: CBT_PRICE,
          discountAmount,
          promoCode: normalizedPromoCode || null,
          status: payment.status,
        },
      });
    } catch (flutterwaveError) {
      // Mark the payment failed if Flutterwave did not
      // successfully initialise its checkout session.

      await Payment.updateOne(
        {
          _id: payment._id,
          status: "pending",
        },
        {
          $set: {
            status: "failed",
          },
        }
      );

      throw flutterwaveError;
    }
  } catch (error) {
    console.error("Initialise payment error:", error);

    return res.status(500).json({
      success: false,
      message:
        error.message ||
        "Unable to initialise payment. Please try again.",
    });
  }
};

// ============================================
// PROCESS VERIFIED PAYMENT
// ============================================

const processVerifiedPayment = async (
  reference,
  transactionId,
  options = {}
) => {
  if (!reference || !transactionId) {
    throw new Error(
      "Payment reference and transaction ID are required."
    );
  }

  const payment = await Payment.findOne({ reference });

  if (!payment) {
    throw new Error("Payment record not found.");
  }

if (
  ["cancelled", "refunded", "reversed"].includes(payment.status)
) {
    throw new Error(
      `This payment is already ${payment.status} and cannot be activated.`
    );
  }

  if (
    payment.flutterwaveTransactionId &&
    String(payment.flutterwaveTransactionId) !== String(transactionId)
  ) {
    throw new Error(
      "This payment reference is already linked to another transaction."
    );
  }

  const verification =
    await flutterwaveService.verifyTransaction({
      transactionId,
      expectedReference: payment.reference,
      expectedAmount: payment.amountPaid,
      expectedCurrency: DEFAULT_CURRENCY,
    });

  if (!verification.success) {
    return {
      success: false,
      message: verification.message,
      payment,
    };
  }

  const transaction = verification.transaction;

  const update = {
    status: "successful",
    flutterwaveTransactionId: String(transaction.id),
    paidAt: payment.paidAt || new Date(),
    verifiedAt: new Date(),
  };

  const updatedPayment = await Payment.findOneAndUpdate(
    {
      _id: payment._id,
      status: { $nin: ["refunded", "reversed"] },
      $or: [
        { flutterwaveTransactionId: null },
        { flutterwaveTransactionId: { $exists: false } },
        {
          flutterwaveTransactionId: String(transaction.id),
        },
      ],
    },
    {
      $set: update,
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!updatedPayment) {
    const latestPayment = await Payment.findById(payment._id);

    if (
      !latestPayment ||
      latestPayment.status !== "successful" ||
      String(latestPayment.flutterwaveTransactionId) !==
        String(transaction.id)
    ) {
      throw new Error(
        "Payment could not be safely updated. Please retry verification."
      );
    }
  }

  const finalPayment =
    updatedPayment || await Payment.findById(payment._id);

    // ----------------------------------------
// COUNT PROMO USAGE EXACTLY ONCE
// ----------------------------------------

try {
  await countPromoUsageOnce(finalPayment._id);
} catch (error) {
  console.error("Promo usage tracking error:", error);

  throw new Error(
    "Payment was verified, but promo usage tracking needs to be retried."
  );
}

  // ----------------------------------------
  // CREATE RESELLER COMMISSION
  // ----------------------------------------

  try {
    await commissionService.createCommission(finalPayment);
  } catch (error) {
    console.error("Commission creation error:", error);

    throw new Error(
      "Payment was verified, but commission processing needs to be retried."
    );
  }

  // ----------------------------------------
  // CBT ACTIVATION
  // ----------------------------------------

  let activationError = null;

  if (finalPayment.activationStatus !== "activated") {
    try {
      await activationService.activatePayment(finalPayment._id);
    } catch (error) {
      activationError = error.message;

      console.error("CBT activation error:", error);
    }
  }

  const refreshedPayment = await Payment.findById(
    finalPayment._id
  );

  let activationKey = null;

  if (options.returnActivationKey && refreshedPayment) {
    try {
      const activation =
        await activationService.getPaymentActivation(
          refreshedPayment._id
        );

      activationKey = activation?.activationKey || null;
    } catch (error) {
      console.error(
        "Retrieve activation key error:",
        error
      );
    }
  }

  return {
    success: true,
    message: "Payment successfully verified.",
    payment: refreshedPayment,
    activationKey,
    activationError,
  };
};

// ============================================
// CUSTOMER: VERIFY PAYMENT
// ============================================

exports.verifyPayment = async (req, res) => {
  try {
    const {
      reference,
      transaction_id: transactionId,
    } = req.body || {};

    if (!reference || !transactionId) {
      return res.status(400).json({
        success: false,
        message:
          "Payment reference and transaction ID are required.",
      });
    }

    const result = await processVerifiedPayment(
      String(reference).trim(),
      String(transactionId).trim(),
      {
        returnActivationKey: true,
      }
    );

    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: result.message,
      });
    }

    return res.status(200).json({
      success: true,
      message: result.message,

      payment: {
        reference: result.payment.reference,
        status: result.payment.status,
        amountPaid: result.payment.amountPaid,
        currency: DEFAULT_CURRENCY,
        activationStatus: result.payment.activationStatus,
      },

      activationKey: result.activationKey,
      activationError: result.activationError,
    });
  } catch (error) {
    console.error("Verify payment error:", error);

    return res.status(500).json({
      success: false,
      message:
        error.message ||
        "Unable to verify payment. Please contact support if you have been debited.",
    });
  }
};

// ============================================
// FLUTTERWAVE: PAYMENT WEBHOOK
// ============================================

exports.flutterwaveWebhook = async (req, res) => {
  try {
    const receivedHash = req.headers["verif-hash"];

    const isValid =
      flutterwaveService.verifyWebhookSignature(
        receivedHash
      );

    if (!isValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid webhook signature.",
      });
    }

    const payload = req.body || {};

    const event = payload.event;
    const transaction = payload.data;

    if (event !== "charge.completed") {
      return res.status(200).json({
        success: true,
        message: "Webhook event acknowledged.",
      });
    }

    if (!transaction?.id || !transaction?.tx_ref) {
      return res.status(400).json({
        success: false,
        message: "Webhook transaction details are incomplete.",
      });
    }

    if (
      String(transaction.status).toLowerCase() !== "successful"
    ) {
      return res.status(200).json({
        success: true,
        message: "Non-successful payment event acknowledged.",
      });
    }

    const result = await processVerifiedPayment(
      String(transaction.tx_ref),
      String(transaction.id),
      {
        returnActivationKey: false,
      }
    );

    if (!result.success) {
      console.error(
        "Flutterwave webhook transaction mismatch:",
        result.message,
        transaction.tx_ref
      );

      return res.status(200).json({
        success: true,
        message: "Webhook received. Payment was not confirmed.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Payment webhook processed successfully.",
    });
  } catch (error) {
    console.error("Flutterwave webhook error:", error);

    return res.status(500).json({
      success: false,
      message: "Webhook processing failed. Please retry.",
    });
  }
};

// ============================================
// ADMIN: GET ALL PAYMENTS
// ============================================

exports.getAllPayments = async (req, res) => {
  try {
    const {
      status,
      page = 1,
      limit = 20,
      search,
    } = req.query;

    const filter = {};

    const allowedStatuses = [
      "pending",
      "successful",
      "failed",
      "cancelled",
      "refunded",
      "reversed",
    ];

    if (status) {
      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid payment status filter.",
        });
      }

      filter.status = status;
    }

    if (search && String(search).trim()) {
      const searchRegex = new RegExp(
        escapeRegex(String(search).trim()),
        "i"
      );

      filter.$or = [
        { reference: searchRegex },
        { studentName: searchRegex },
        { studentEmail: searchRegex },
        { studentPhone: searchRegex },
      ];
    }

    const pageNumber = Math.max(
      1,
      parseInt(page, 10) || 1
    );

    const pageLimit = Math.min(
      100,
      Math.max(1, parseInt(limit, 10) || 20)
    );

    const [payments, total] = await Promise.all([
      Payment.find(filter)
        .populate(
          "resellerId",
          "firstName lastName email"
        )
        .sort({ createdAt: -1 })
        .skip((pageNumber - 1) * pageLimit)
        .limit(pageLimit)
        .lean(),

      Payment.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      payments,

      pagination: {
        total,
        page: pageNumber,
        limit: pageLimit,
        totalPages: Math.ceil(total / pageLimit),
      },
    });
  } catch (error) {
    console.error("Get all payments error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve payments.",
    });
  }
};

// ============================================
// ADMIN: GET SINGLE PAYMENT
// ============================================

exports.getPayment = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment ID.",
      });
    }

    const payment = await Payment.findById(req.params.id)
      .populate(
        "resellerId",
        "firstName lastName email"
      )
      .lean();

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: "Payment not found.",
      });
    }

    const commission = await Commission.findOne({
      paymentId: payment._id,
    }).lean();

    return res.status(200).json({
      success: true,
      payment,
      commission,
    });
  } catch (error) {
    console.error("Get payment error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve payment.",
    });
  }
};

// ============================================
// ADMIN: PAYMENT STATISTICS
// ============================================

exports.getPaymentStatistics = async (req, res) => {
  try {
    const statistics = await Payment.aggregate([
      {
        $group: {
          _id: "$status",
          totalTransactions: { $sum: 1 },
          totalAmount: { $sum: "$amountPaid" },
          totalDiscount: { $sum: "$discountAmount" },
          totalCommission: { $sum: "$commissionAmount" },
          totalAdminAmount: { $sum: "$adminAmount" },
        },
      },
    ]);

    const summary = {
      pending: 0,
      successful: 0,
      failed: 0,
      cancelled: 0,
      refunded: 0,
      reversed: 0,
    };

    let totalTransactions = 0;
    let totalRevenue = 0;
    let totalCommission = 0;
    let totalDiscount = 0;
    let totalAdminAmount = 0;

    for (const item of statistics) {
      if (
        Object.prototype.hasOwnProperty.call(
          summary,
          item._id
        )
      ) {
        summary[item._id] = item.totalTransactions;
      }

      totalTransactions += item.totalTransactions;

      if (item._id === "successful") {
        totalRevenue = item.totalAmount;
        totalCommission = item.totalCommission;
        totalDiscount = item.totalDiscount;
        totalAdminAmount = item.totalAdminAmount;
      }
    }

    return res.status(200).json({
      success: true,
      summary,
      totalTransactions,
      totalRevenue,
      totalCommission,
      totalDiscount,
      totalAdminAmount,
      currency: DEFAULT_CURRENCY,
    });
  } catch (error) {
    console.error("Payment statistics error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve payment statistics.",
    });
  }
};

// ============================================
// ADMIN: CANCEL PENDING PAYMENT
// ============================================

exports.cancelPayment = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment ID.",
      });
    }

    const payment = await Payment.findOneAndUpdate(
      {
        _id: req.params.id,
        status: "pending",
      },
      {
        $set: {
          status: "cancelled",
        },
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!payment) {
      const existingPayment = await Payment.findById(
        req.params.id
      );

      if (!existingPayment) {
        return res.status(404).json({
          success: false,
          message: "Payment not found.",
        });
      }

      return res.status(400).json({
        success: false,
        message: "Only pending payments can be cancelled.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Payment cancelled successfully.",
      payment,
    });
  } catch (error) {
    console.error("Cancel payment error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to cancel payment.",
    });
  }
};
