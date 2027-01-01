
const crypto = require("crypto");

const FLW_BASE_URL = (
  process.env.FLW_BASE_URL || "https://api.flutterwave.com/v3"
).replace(/\/+$/, "");

const DEFAULT_TIMEOUT_MS = 30000;

const getSecretKey = () => {
  const secretKey = process.env.FLW_SECRET_KEY?.trim();

  if (!secretKey) {
    throw new Error("FLW_SECRET_KEY is not configured.");
  }

  return secretKey;
};

const validateAmount = (amount, fieldName = "amount") => {
  const value = Number(amount);

  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid ${fieldName}.`);
  }

  return value;
};

const safeCompare = (first, second) => {
  if (
    typeof first !== "string" ||
    typeof second !== "string" ||
    !first ||
    !second
  ) {
    return false;
  }

  const firstBuffer = Buffer.from(first, "utf8");
  const secondBuffer = Buffer.from(second, "utf8");

  if (firstBuffer.length !== secondBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(firstBuffer, secondBuffer);
};

const flutterwaveRequest = async (endpoint, options = {}) => {
  if (typeof endpoint !== "string" || !endpoint.startsWith("/")) {
    throw new Error("Invalid Flutterwave API endpoint.");
  }

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    DEFAULT_TIMEOUT_MS
  );

  try {
    const response = await fetch(`${FLW_BASE_URL}${endpoint}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${getSecretKey()}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        ...options.headers,
      },
      signal: controller.signal,
    });

    const result = await response.json().catch(() => null);

    if (!response.ok || result?.status !== "success") {
      const message =
        result?.message ||
        `Flutterwave request failed with HTTP ${response.status}.`;

      const error = new Error(message);
      error.statusCode = response.status;
      error.flutterwaveResponse = result;

      throw error;
    }

    return result;
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("Flutterwave request timed out. Please try again.");
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

// ============================================
// INITIALISE STUDENT PAYMENT
// ============================================

const initializePayment = async ({
  amount,
  currency = "NGN",
  reference,
  customer,
  redirectUrl,
  meta = {},
  title = "BimTech JAMB CBT",
  description = "BimTech JAMB CBT Software Purchase",
}) => {
  const paymentAmount = validateAmount(amount, "payment amount");

  if (!reference || !customer?.email || !customer?.name) {
    throw new Error("Required payment details are missing.");
  }

  if (!redirectUrl) {
    throw new Error("Payment redirect URL is required.");
  }

  const payload = {
    tx_ref: String(reference).trim(),
    amount: paymentAmount,
    currency: String(currency).trim().toUpperCase(),
    redirect_url: String(redirectUrl).trim(),

    customer: {
      email: String(customer.email).trim().toLowerCase(),
      name: String(customer.name).trim(),
      phonenumber: customer.phone
        ? String(customer.phone).trim()
        : undefined,
    },

    customizations: {
      title,
      description,
      logo: process.env.FLW_CHECKOUT_LOGO_URL || undefined,
    },

    meta,
  };

  const result = await flutterwaveRequest("/payments", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  const checkoutUrl = result.data?.link;

  if (!checkoutUrl) {
    throw new Error(
      "Flutterwave did not return a checkout link."
    );
  }

  return {
    success: true,
    checkoutUrl,
    reference,
    message: result.message || "Payment initialised successfully.",
  };
};

// ============================================
// VERIFY STUDENT PAYMENT
// ============================================

const verifyTransaction = async ({
  transactionId,
  expectedReference,
  expectedAmount,
  expectedCurrency = "NGN",
}) => {
  if (
    transactionId === undefined ||
    transactionId === null ||
    String(transactionId).trim() === "" ||
    !expectedReference ||
    expectedAmount === undefined ||
    expectedAmount === null
  ) {
    throw new Error("Transaction verification details are incomplete.");
  }

  const amount = validateAmount(expectedAmount, "expected payment amount");
  const currency = String(expectedCurrency).trim().toUpperCase();

  if (!currency) {
    throw new Error("Expected payment currency is required.");
  }

  const result = await flutterwaveRequest(
    `/transactions/${encodeURIComponent(String(transactionId))}/verify`,
    { method: "GET" }
  );

  const transaction = result.data;
  const transactionAmount = Number(transaction?.amount);

  const valid =
    transaction &&
    String(transaction.id) === String(transactionId) &&
    String(transaction.status).toLowerCase() === "successful" &&
    transaction.tx_ref === expectedReference &&
    String(transaction.currency).toUpperCase() === currency &&
    Number.isFinite(transactionAmount) &&
    transactionAmount >= amount;

  return {
    success: Boolean(valid),
    message: valid
      ? "Payment successfully verified."
      : "Payment verification failed. Transaction details did not match.",
    transaction: transaction || null,
  };
};

// ============================================
// INITIATE RESELLER BANK TRANSFER
// ============================================

const initiateTransfer = async ({
  amount,
  currency = "NGN",
  reference,
  accountBank,
  accountNumber,
  beneficiaryName,
  narration = "BimTech reseller commission payout",
}) => {
  const transferAmount = validateAmount(amount, "transfer amount");

  if (
    !reference ||
    !accountBank ||
    !accountNumber ||
    !beneficiaryName
  ) {
    throw new Error("Required bank transfer details are missing.");
  }

  const normalizedCurrency = String(currency).trim().toUpperCase();

  if (!normalizedCurrency) {
    throw new Error("Transfer currency is required.");
  }

  if (!Number.isInteger(transferAmount)) {
    throw new Error(
      "Transfer amount must be a whole number. Round the commission before initiating the payout."
    );
  }

  const payload = {
    account_bank: String(accountBank).trim(),
    account_number: String(accountNumber).trim(),
    amount: transferAmount,
    currency: normalizedCurrency,
    reference: String(reference).trim(),
    beneficiary_name: String(beneficiaryName).trim(),
    narration: String(narration).trim(),
  };

  if (process.env.FLW_TRANSFER_CALLBACK_URL) {
    payload.callback_url = process.env.FLW_TRANSFER_CALLBACK_URL.trim();
  }

  const result = await flutterwaveRequest("/transfers", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  const transfer = result.data;

  if (!transfer || !transfer.id) {
    throw new Error("Flutterwave did not return a valid transfer ID.");
  }

  return {
    success: true,
    transferId: transfer.id,
    reference: transfer.reference || reference,
    status: transfer.status || "PENDING",
    data: transfer,
    message: result.message || "Transfer request submitted.",
  };
};

// ============================================
// GET TRANSFER
// ============================================

const getTransfer = async (transferId) => {
  if (
    transferId === undefined ||
    transferId === null ||
    String(transferId).trim() === ""
  ) {
    throw new Error("Flutterwave transfer ID is required.");
  }

  const result = await flutterwaveRequest(
    `/transfers/${encodeURIComponent(String(transferId))}`,
    { method: "GET" }
  );

  if (!result.data) {
    throw new Error("Flutterwave returned no transfer details.");
  }

  return result.data;
};

const getTransferByReference = async (reference) => {
  if (!reference || !String(reference).trim()) {
    throw new Error("Transfer reference is required.");
  }

  const result = await flutterwaveRequest(
    `/transfers?reference=${encodeURIComponent(String(reference).trim())}`,
    { method: "GET" }
  );

  return result.data;
};

// ============================================
// VERIFY WEBHOOK
// ============================================

const verifyWebhookSignature = (receivedHash) => {
  const secretHash = process.env.FLW_SECRET_HASH?.trim();

  if (!secretHash || typeof receivedHash !== "string") {
    return false;
  }

  return safeCompare(receivedHash.trim(), secretHash);
};

module.exports = {
  flutterwaveRequest,
  initializePayment,
  verifyTransaction,
  initiateTransfer,
  getTransfer,
  getTransferByReference,
  verifyWebhookSignature,
};
