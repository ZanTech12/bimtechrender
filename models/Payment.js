
const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
  {
    // ========================================
    // PAYMENT IDENTIFICATION
    // ========================================

    reference: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },

    flutterwaveTransactionId: {
      type: String,
      default: null,
      index: true,
    },

    // ========================================
    // STUDENT INFORMATION
    // ========================================

    studentName: {
      type: String,
      default: "",
      trim: true,
    },

    studentEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },

    studentPhone: {
      type: String,
      default: "",
      trim: true,
    },

    // ========================================
    // CBT DEVICE INFORMATION
    // ========================================

    deviceId: {
      type: String,
      default: "",
      trim: true,
      index: true,
    },

    product: {
      type: String,
      default: "BIMTECH_JAMB_CBT",
      trim: true,
    },

    // ========================================
    // PAYMENT AMOUNTS
    // ========================================

    baseAmount: {
      type: Number,
      required: true,
      min: 0,
    },

    discountAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    amountPaid: {
      type: Number,
      required: true,
      min: 0,
    },

    flutterwaveFee: {
      type: Number,
      default: 0,
      min: 0,
    },

    // ========================================
    // RESELLER INFORMATION
    // ========================================

    resellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Reseller",
      default: null,
      index: true,
    },

    // Snapshot of the exact promo document used.
    promoCodeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PromoCode",
      default: null,
      index: true,
    },

    promoCode: {
      type: String,
      default: null,
      trim: true,
      uppercase: true,
    },

    // Commission configuration snapshot at purchase time.
    commissionType: {
      type: String,
      enum: ["fixed", "percentage"],
      default: "fixed",
    },

    commissionValue: {
      type: Number,
      default: 0,
      min: 0,
    },

    commissionAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    adminAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    // ========================================
    // PROMO USAGE TRACKING
    // ========================================

    // Set once when a successful payment consumes its promo.
    // Prevents repeated webhooks from counting the same sale twice.
    promoUsageCountedAt: {
      type: Date,
      default: null,
    },

    // ========================================
    // PAYMENT STATUS
    // ========================================

    status: {
      type: String,
      enum: [
        "pending",
        "successful",
        "failed",
        "cancelled",
        "refunded",
        "reversed",
      ],
      default: "pending",
      index: true,
    },

    // ========================================
    // CBT ACTIVATION INFORMATION
    // ========================================

    activationStatus: {
      type: String,
      enum: [
        "pending",
        "processing",
        "activated",
        "failed",
      ],
      default: "pending",
      index: true,
    },

    activationReference: {
      type: String,
      default: null,
      index: true,
    },

    // Generated BJC1 activation key.
    // Excluded from normal queries by default.
    activationKey: {
      type: String,
      default: null,
      select: false,
    },

    // ========================================
    // PAYMENT TIMESTAMPS
    // ========================================

    paidAt: {
      type: Date,
      default: null,
    },

    verifiedAt: {
      type: Date,
      default: null,
    },

    refundedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// ========================================
// DATABASE INDEXES
// ========================================

// Prevent duplicate Flutterwave transaction IDs.
paymentSchema.index(
  { flutterwaveTransactionId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      flutterwaveTransactionId: {
        $type: "string",
      },
    },
  }
);

// Payment and activation administration.
paymentSchema.index({
  status: 1,
  activationStatus: 1,
  createdAt: -1,
});

// Reseller transaction reports.
paymentSchema.index({
  resellerId: 1,
  status: 1,
  createdAt: -1,
});

// Device-specific payment lookups.
paymentSchema.index({
  deviceId: 1,
  product: 1,
});

// Promo-code usage reports.
paymentSchema.index({
  promoCodeId: 1,
  status: 1,
  createdAt: -1,
});

// ========================================
// MODEL EXPORT
// ========================================

module.exports =
  mongoose.models.Payment ||
  mongoose.model("Payment", paymentSchema);
