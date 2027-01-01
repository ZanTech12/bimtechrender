const mongoose = require("mongoose");

const payoutSchema = new mongoose.Schema(
  {
    resellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Reseller",
      required: true,
      index: true,
    },

    commissionIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Commission",
      },
    ],

    amount: {
      type: Number,
      required: true,
      min: 0,
    },

    reference: {
      type: String,
      required: true,
      unique: true,
    },

    flutterwaveTransferId: {
      type: String,
      default: null,
    },

    bankDetailsSnapshot: {
      bankName: String,
      bankCode: String,
      accountNumber: String,
      accountName: String,
    },

    status: {
      type: String,
      enum: [
        "pending",
        "processing",
        "successful",
        "failed",
        "reversed",
      ],
      default: "pending",
      index: true,
    },

    failureReason: {
      type: String,
      default: "",
    },

    initiatedAt: Date,
    completedAt: Date,
  },
  { timestamps: true }
);

payoutSchema.index(
  { flutterwaveTransferId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      flutterwaveTransferId: { $type: "string" },
    },
  }
);

module.exports = mongoose.model("Payout", payoutSchema);