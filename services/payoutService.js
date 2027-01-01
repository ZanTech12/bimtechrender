
const mongoose = require("mongoose");

const Commission = require("../models/Commission");
const Payout = require("../models/Payout");
const Reseller = require("../models/Reseller");

// Flutterwave transfer integration will be connected here.
const flutterwaveService = require("./flutterwaveService");

/**
 * Generate a unique transfer reference.
 */
const generateTransferReference = () => {
  return `BIM-PAYOUT-${Date.now()}-${Math.random()
    .toString(36)
    .substring(2, 10)
    .toUpperCase()}`;
};

/**
 * Process a payout for one reseller.
 *
 * Eligible commissions are claimed before transfer initiation
 * to prevent concurrent jobs from processing them twice.
 */
const processResellerPayout = async (resellerId) => {
  const reseller = await Reseller.findById(resellerId);

  if (!reseller) {
    throw new Error("Reseller account not found.");
  }

  if (reseller.status !== "active") {
    throw new Error("Cannot pay a suspended or inactive reseller.");
  }

  const bank = reseller.bankDetails || {};

  if (
    !bank.bankName ||
    !bank.bankCode ||
    !bank.accountNumber ||
    !bank.accountName
  ) {
    throw new Error("Reseller bank details are incomplete.");
  }

  const commissions = await Commission.find({
    resellerId,
    status: "eligible",
    eligibleAt: { $lte: new Date() },
  });

  if (!commissions.length) {
    return {
      success: true,
      message: "No eligible commissions found.",
      payout: null,
    };
  }

  const commissionIds = commissions.map((commission) => commission._id);

  const totalAmount = commissions.reduce(
    (total, commission) => total + Number(commission.amount || 0),
    0
  );

  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw new Error("Invalid payout amount.");
  }

  const reference = generateTransferReference();

  // Atomically claim commissions so another worker cannot claim them.
  const claimed = await Commission.updateMany(
    {
      _id: { $in: commissionIds },
      resellerId,
      status: "eligible",
    },
    {
      $set: {
        status: "processing",
      },
    }
  );

  if (claimed.modifiedCount !== commissionIds.length) {
    throw new Error(
      "Some commissions were already claimed. Please retry."
    );
  }

  let payout;

  try {
    payout = await Payout.create({
      resellerId,
      commissionIds,
      amount: totalAmount,
      reference,
      bankDetailsSnapshot: {
        bankName: bank.bankName,
        bankCode: bank.bankCode,
        accountNumber: bank.accountNumber,
        accountName: bank.accountName,
      },
      status: "processing",
      initiatedAt: new Date(),
    });

    // Expected interface to be implemented in flutterwaveService.js.
    const transfer = await flutterwaveService.initiateTransfer({
      amount: totalAmount,
      currency: "NGN",
      reference,
      accountBank: bank.bankCode,
      accountNumber: bank.accountNumber,
      beneficiaryName: bank.accountName,
      narration: "BimTech reseller commission payout",
    });

    if (!transfer || !transfer.success) {
      throw new Error(
        transfer?.message || "Flutterwave transfer initiation failed."
      );
    }

    payout.flutterwaveTransferId =
      transfer.transferId || undefined;

    // Initiation is not the same as confirmed bank settlement.
    // Keep payout processing until a verified webhook/status check.
    await payout.save();

    return {
      success: true,
      message: "Payout transfer initiated.",
      payout,
    };
  } catch (error) {
    if (payout) {
      payout.status = "failed";
      payout.failureReason = error.message;
      await payout.save();
    }

    await Commission.updateMany(
      {
        _id: { $in: commissionIds },
        status: "processing",
      },
      {
        $set: {
          status: "failed",
          failureReason: error.message,
        },
      }
    );

    throw error;
  }
};

/**
 * Process all resellers who have eligible commissions.
 */
const processEligiblePayouts = async () => {
  const resellerIds = await Commission.distinct("resellerId", {
    status: "eligible",
    eligibleAt: { $lte: new Date() },
  });

  const results = [];

  for (const resellerId of resellerIds) {
    try {
      const result = await processResellerPayout(resellerId);

      results.push({
        resellerId,
        success: true,
        result,
      });
    } catch (error) {
      results.push({
        resellerId,
        success: false,
        message: error.message,
      });
    }
  }

  return results;
};

/**
 * Confirm a payout after Flutterwave verification.
 *
 * Call this only after independently verifying the transfer
 * with Flutterwave, not merely receiving a webhook.
 */
const confirmPayout = async (reference, transferId) => {
  const session = await mongoose.startSession();

  try {
    let confirmedPayout;

    await session.withTransaction(async () => {
      const payout = await Payout.findOne({ reference }).session(session);

      if (!payout) {
        throw new Error("Payout record not found.");
      }

      if (payout.status === "successful") {
        confirmedPayout = payout;
        return;
      }

      if (payout.status !== "processing") {
        throw new Error("Payout is not awaiting confirmation.");
      }

      payout.status = "successful";
      payout.flutterwaveTransferId =
        transferId || payout.flutterwaveTransferId;
      payout.completedAt = new Date();

      await payout.save({ session });

      await Commission.updateMany(
        {
          _id: { $in: payout.commissionIds },
          status: "processing",
        },
        {
          $set: {
            status: "paid",
            paidAt: new Date(),
            payoutId: payout._id,
          },
        },
        { session }
      );

      await Reseller.findByIdAndUpdate(
        payout.resellerId,
        {
          $inc: {
            totalPaid: payout.amount,
          },
        },
        { session }
      );

      confirmedPayout = payout;
    });

    return confirmedPayout;
  } finally {
    await session.endSession();
  }
};

module.exports = {
  processResellerPayout,
  processEligiblePayouts,
  confirmPayout,
};
