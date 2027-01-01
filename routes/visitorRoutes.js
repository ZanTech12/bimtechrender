
const express = require("express");
const Visitor = require("../models/Visitor");

const router = express.Router();

// POST: Track a website visitor
router.post("/track", async (req, res) => {
  try {
    const { visitorId } = req.body;

    if (
      !visitorId ||
      typeof visitorId !== "string" ||
      visitorId.length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid visitor ID is required.",
      });
    }

    const now = new Date();

    try {
      await Visitor.findOneAndUpdate(
        { visitorId },
        {
          $set: {
            lastVisit: now,
          },
          $setOnInsert: {
            visitorId,
            firstVisit: now,
          },
        },
        {
          upsert: true,
          new: true,
          runValidators: true,
        }
      );
    } catch (error) {
      // Handle simultaneous first-time requests safely.
      if (error.code === 11000) {
        await Visitor.updateOne(
          { visitorId },
          { $set: { lastVisit: now } }
        );
      } else {
        throw error;
      }
    }

    return res.status(200).json({
      success: true,
      message: "Visitor tracked successfully.",
    });
  } catch (error) {
    console.error("Visitor tracking error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to track visitor.",
    });
  }
});

// GET: Retrieve total unique visitors
router.get("/count", async (req, res) => {
  try {
    const totalVisitors = await Visitor.countDocuments();

    return res.status(200).json({
      success: true,
      totalVisitors,
    });
  } catch (error) {
    console.error("Visitor count error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve visitor count.",
    });
  }
});

module.exports = router;
