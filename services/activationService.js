
const crypto = require("crypto");
const mongoose = require("mongoose");
const Payment = require("../models/Payment");

const PRODUCT_ID = "BIMTECH_JAMB_CBT";
const ACTIVATION_PREFIX = "BJC1";

let nobleModulesPromise;

async function getNobleModules() {
  if (!nobleModulesPromise) {
    nobleModulesPromise = Promise.all([
      import("@noble/ed25519"),
      import("@noble/hashes/sha2.js"),
      import("@noble/hashes/utils.js"),
    ]).then(([ed25519, sha2, utils]) => {
      ed25519.etc.sha512Async = async (...messages) => {
        const data = utils.concatBytes(...messages);
        return sha2.sha512(data);
      };

      return { ed25519, utils };
    });
  }

  return nobleModulesPromise;
}

function getPrivateKeySeed() {
  const key = process.env.BIMTECH_ACTIVATION_PRIVATE_KEY_HEX;

  if (!key || !/^[a-fA-F0-9]{64}$/.test(key)) {
    throw new Error(
      "BIMTECH_ACTIVATION_PRIVATE_KEY_HEX must be a 32-byte hexadecimal seed."
    );
  }

  return Uint8Array.from(Buffer.from(key, "hex"));
}

function base64UrlEncode(value) {
  return Buffer.from(value)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

async function generateActivationKey(deviceId) {
  if (!deviceId || typeof deviceId !== "string") {
    throw new Error("A valid device ID is required.");
  }

  const { ed25519, utils } = await getNobleModules();

  const payload = {
    d: deviceId.trim(),
    i: Math.floor(Date.now() / 1000),
    l: crypto.randomUUID(),
  };

  const encodedPayload = base64UrlEncode(
    Buffer.from(JSON.stringify(payload), "utf8")
  );

  const message = utils.utf8ToBytes(encodedPayload);
  const privateKey = getPrivateKeySeed();

  const signature = await ed25519.signAsync(message, privateKey);

  return {
    activationKey:
      `${ACTIVATION_PREFIX}.${encodedPayload}.${utils.bytesToHex(signature)}`,
    activationReference: payload.l,
    deviceId: payload.d,
    issuedAt: payload.i,
  };
}

async function activatePayment(paymentId) {
  const payment = await Payment.findOneAndUpdate(
    {
      _id: paymentId,
      status: "successful",
      activationStatus: "pending",
      product: PRODUCT_ID,
    },
    {
      $set: {
        activationStatus: "processing",
      },
    },
    { new: true }
  );

  if (!payment) {
    const existing = await Payment.findById(paymentId).select(
      "+activationKey"
    );

    if (existing?.activationStatus === "activated") {
      return existing;
    }

    throw new Error(
      "Payment is not eligible for activation or activation is already processing."
    );
  }

  try {
    if (!payment.deviceId) {
      throw new Error("Payment does not contain a device ID.");
    }

    const licence = await generateActivationKey(payment.deviceId);

    const updatedPayment = await Payment.findOneAndUpdate(
      {
        _id: paymentId,
        activationStatus: "processing",
      },
      {
        $set: {
          activationKey: licence.activationKey,
          activationReference: licence.activationReference,
          activationStatus: "activated",
        },
      },
      {
        new: true,
      }
    ).select("+activationKey");

    if (!updatedPayment) {
      throw new Error("Could not save the generated activation key.");
    }

    return updatedPayment;
  } catch (error) {
    await Payment.updateOne(
      {
        _id: paymentId,
        activationStatus: "processing",
      },
      {
        $set: {
          activationStatus: "failed",
        },
      }
    );

    throw error;
  }
}

async function getPaymentActivation(paymentId) {
  const payment = await Payment.findById(paymentId)
    .select("+activationKey");

  if (!payment || payment.activationStatus !== "activated") {
    return null;
  }

  return {
    activationKey: payment.activationKey,
    activationReference: payment.activationReference,
    deviceId: payment.deviceId,
  };
}

module.exports = {
  PRODUCT_ID,
  generateActivationKey,
  activatePayment,
  getPaymentActivation,
};
