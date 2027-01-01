
const mongoose = require("mongoose");

const resellerSchema = new mongoose.Schema(
  {
    // ============================================
    // PERSONAL INFORMATION
    // ============================================

    firstName: {
      type: String,
      required: true,
      trim: true,
    },

    lastName: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    phone: {
      type: String,
      trim: true,
      default: "",
    },

    // ============================================
    // AUTHENTICATION
    // ============================================

    passwordHash: {
      type: String,
      select: false,
      default: null,
    },

    invitationTokenHash: {
      type: String,
      select: false,
      default: null,
    },

    invitationExpiresAt: Date,

    passwordResetTokenHash: {
      type: String,
      select: false,
      default: null,
    },

    passwordResetExpiresAt: Date,

    role: {
      type: String,
      default: "reseller",
      enum: ["reseller"],
    },

    // ============================================
    // ACCOUNT STATUS
    // ============================================

    status: {
      type: String,
      enum: ["pending", "active", "suspended"],
      default: "pending",
    },

    // Soft deletion: preserves financial records.
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },

    // ============================================
    // COMMISSION SETTINGS
    // ============================================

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

    // ============================================
    // DISCOUNT SETTINGS
    // ============================================

    discountAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    // ============================================
    // BANK DETAILS
    // Administrator controls these details.
    // ============================================

    bankDetails: {
      bankName: {
        type: String,
        default: "",
      },

      bankCode: {
        type: String,
        default: "",
      },

      accountNumber: {
        type: String,
        default: "",
      },

      accountName: {
        type: String,
        default: "",
      },
    },

    // ============================================
    // FINANCIAL STATISTICS
    // ============================================

    totalSales: {
      type: Number,
      default: 0,
    },

    totalCommission: {
      type: Number,
      default: 0,
    },

    totalPaid: {
      type: Number,
      default: 0,
    },

    // ============================================
    // LOGIN ACTIVITY
    // ============================================

    lastLoginAt: Date,
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Reseller", resellerSchema);
