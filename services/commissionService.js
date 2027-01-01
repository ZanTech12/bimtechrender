
const mongoose = require("mongoose");

const Commission = require("../models/Commission");
const Reseller = require("../models/Reseller");
const Payment = require("../models/Payment");

const configuredDelay = Number(
  process.env.COMMISSION_PAYOUT_DELAY_MINUTES || 5
);

const PAYOUT_DELAY_MINUTES =
  Number.isFinite(configuredDelay) && configuredDelay >= 0
    ? configuredDelay
    : 5;

/**
 * Round monetary values to two decimal places.
 */
const roundMoney = (amount) => {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
};

/**
 * Calculate commission from a verified payment.
 *
 * Fixed commission:
 * Uses the configured fixed commission amount.
 *
 * Percentage commission:
 * Calculates the configured percentage of amountPaid.
 *
 * Commission is only calculated when the payment has a reseller
 * and a promo code.
 */
const calculateCommission = (payment) => {
  if (!payment || !payment.resellerId || !payment.promoCode) {
    return 0;
  }

  const amountPaid = Number(payment.amountPaid || 0);
  const commissionValue = Number(payment.commissionValue || 0);

  if (
    !Number.isFinite(amountPaid) ||
    !Number.isFinite(commissionValue) ||
    amountPaid <= 0 ||
    commissionValue <= 0
  ) {
    return 0;
  }

  let commission = 0;

  if (payment.commissionType === "fixed") {
    commission = commissionValue;
  } else if (payment.commissionType === "percentage") {
    // Prevent invalid commission percentages.
    if (commissionValue > 100) {
      throw new Error(
        "Commission percentage cannot exceed 100%."
      );
    }

    commission = (amountPaid * commissionValue) / 100;
  } else {
    throw new Error("Invalid commission type.");
  }

  // Commission must never exceed the amount actually paid.
  return roundMoney(
    Math.min(Math.max(0, commission), amountPaid)
  );
};

/**
 * Create a commission after payment verification.
 *
 * IMPORTANT:
 * This uses a MongoDB transaction to ensure that:
 * 1. Only one commission is created per payment.
 * 2. Reseller totals are updated once.
 * 3. Payment commission and admin share are saved together.
 *
 * MongoDB transactions require a replica set or sharded cluster.
 * MongoDB Atlas supports this.
 */
const createCommission = async (payment) => {
  if (!payment || !payment._id) {
    throw new Error("A valid payment record is required.");
  }

  if (payment.status !== "successful") {
    throw new Error(
      "Commission can only be created for successful payments."
    );
  }

  if (!payment.resellerId || !payment.promoCode) {
    return null;
  }

  const commissionAmount = calculateCommission(payment);

  if (commissionAmount <= 0) {
    return null;
  }

  const paymentId = payment._id;
  const resellerId = payment.resellerId;

  const paidAt = payment.paidAt
    ? new Date(payment.paidAt)
    : payment.verifiedAt
      ? new Date(payment.verifiedAt)
      : new Date();

  if (Number.isNaN(paidAt.getTime())) {
    throw new Error("Invalid payment date for commission calculation.");
  }

  const eligibleAt = new Date(
    paidAt.getTime() + PAYOUT_DELAY_MINUTES * 60 * 1000
  );

  const adminAmount = roundMoney(
    Math.max(0, Number(payment.amountPaid) - commissionAmount)
  );

  const session = await mongoose.startSession();

  let createdCommission = null;

  try {
    await session.withTransaction(async () => {
      // Check again inside the transaction.
      const existingCommission = await Commission.findOne({
        paymentId,
      }).session(session);

      if (existingCommission) {
        createdCommission = existingCommission;
        return;
      }

      // Confirm that the payment still exists and is successful.
      const currentPayment = await Payment.findOne({
        _id: paymentId,
        status: "successful",
      }).session(session);

      if (!currentPayment) {
        throw new Error(
          "Successful payment record was not found."
        );
      }

      // Create the commission record.
      const commissions = await Commission.create(
        [
          {
            resellerId,
            paymentId,
            paymentReference: currentPayment.reference,
            amount: commissionAmount,
            status: "pending",
            eligibleAt,
          },
        ],
        { session }
      );

      createdCommission = commissions[0];

      // Update reseller totals in the same transaction.
      //
      // totalSales represents the monetary value of successful
      // reseller-attributed payments, not the number of transactions.
      const resellerUpdate = await Reseller.updateOne(
        { _id: resellerId },
        {
          $inc: {
            totalSales: Number(currentPayment.amountPaid),
            totalCommission: commissionAmount,
          },
        },
        { session }
      );

      if (resellerUpdate.matchedCount !== 1) {
        throw new Error(
          "Reseller account was not found. Commission transaction cancelled."
        );
      }

      // Save the commission breakdown on the payment.
      const paymentUpdate = await Payment.updateOne(
        {
          _id: paymentId,
          status: "successful",
        },
        {
          $set: {
            commissionAmount,
            adminAmount,
          },
        },
        { session }
      );

      if (paymentUpdate.matchedCount !== 1) {
        throw new Error(
          "Payment could not be updated with its commission breakdown."
        );
      }
    });

    // Return the commission created or found inside the transaction.
    return createdCommission;
  } catch (error) {
    // A concurrent request may have created the commission first.
    // The unique paymentId index protects against duplicate records.
    if (error.code === 11000) {
      const existingCommission = await Commission.findOne({
        paymentId,
      });

      if (existingCommission) {
        return existingCommission;
      }
    }

    console.error("Create commission error:", error);

    throw error;
  } finally {
    await session.endSession();
  }
};

/**
 * Make commissions eligible once their waiting period ends.
 *
 * This does not initiate bank transfers.
 * The payout service handles eligible commissions separately.
 *
 * Call this from a recurring background job.
 */
const makeDueCommissionsEligible = async () => {
  const now = new Date();

  const result = await Commission.updateMany(
    {
      status: "pending",
      eligibleAt: { $lte: now },
    },
    {
      $set: {
        status: "eligible",
      },
    }
  );

  return {
    matched: result.matchedCount ?? 0,
    modified: result.modifiedCount ?? 0,
    checkedAt: now,
  };
};

module.exports = {
  calculateCommission,
  createCommission,
  makeDueCommissionsEligible,
  PAYOUT_DELAY_MINUTES,
};
