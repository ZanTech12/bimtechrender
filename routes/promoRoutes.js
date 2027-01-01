const express = require("express");
const router = express.Router();

const promoController = require("../controllers/promoController");

const rateLimit = require("express-rate-limit");

const promoLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
});

router.post("/validate", promoLimiter, promoController.validatePromoCode);

module.exports = router;