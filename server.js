
require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

// Existing website routes
const visitorRoutes = require("./routes/visitorRoutes");
const contactRoutes = require("./routes/contactRoutes");

// Reseller platform routes
const authRoutes = require("./routes/authRoutes");
const adminRoutes = require("./routes/adminRoutes");
const resellerRoutes = require("./routes/resellerRoutes");
const promoRoutes = require("./routes/promoRoutes");
const paymentRoutes = require("./routes/paymentRoutes");

const app = express();

const PORT = process.env.PORT || 5000;

// ========================================
// CORS CONFIGURATION
// ========================================

const allowedOrigins = [
  "https://bimtechsolutions.com.ng",
  "https://www.bimtechsolutions.com.ng",
  "http://localhost:3000",
];

app.use(
  cors({
    origin: function (origin, callback) {
      // Allow server-to-server requests and tools without an Origin header.
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Origin not allowed by CORS"));
    },

    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS",
    ],

    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "verif-hash",
    ],
  })
);

// ========================================
// BODY PARSING
// ========================================

// Flutterwave webhook authentication uses the verif-hash header.
// JSON parsing is therefore sufficient for this V3 webhook setup.
app.use(express.json({ limit: "20kb" }));

app.use(
  express.urlencoded({
    extended: true,
    limit: "20kb",
  })
);

// ========================================
// MAIN HEALTH CHECK
// ========================================

app.get("/", (req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;

  res.status(databaseConnected ? 200 : 503).json({
    success: databaseConnected,
    message: "BimTech SOLUTIONS Backend is running.",
    server: "running",
    database: databaseConnected ? "connected" : "disconnected",
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// ========================================
// UPTIMEROBOT HEALTH CHECK
// ========================================

app.get("/health", (req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;

  res.status(databaseConnected ? 200 : 503).json({
    success: databaseConnected,
    status: databaseConnected ? "healthy" : "unhealthy",
    message: "BimTech SOLUTIONS Backend Health Check",
    server: "running",
    database: databaseConnected ? "connected" : "disconnected",
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// ========================================
// EXISTING WEBSITE ROUTES
// ========================================

app.use("/api/visitors", visitorRoutes);

app.use("/api/contact", contactRoutes);

// ========================================
// RESELLER PLATFORM ROUTES
// ========================================

// Authentication:
// Login, invitations and password recovery
app.use("/api/auth", authRoutes);

// Administrator:
// Reseller management, commissions, promo codes and payouts
app.use("/api/admin", adminRoutes);

// Reseller:
// Dashboard, transactions, earnings and payout history
app.use("/api/reseller", resellerRoutes);

// Public promo-code validation
app.use("/api/promos", promoRoutes);

// ========================================
// PAYMENT ROUTES
// ========================================

// Customer payment verification
// Flutterwave webhook
// Payment administration endpoints
app.use("/api/payments", paymentRoutes);

// ========================================
// 404 HANDLER
// ========================================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "API endpoint not found.",
    path: req.originalUrl,
  });
});

// ========================================
// GLOBAL ERROR HANDLER
// ========================================

app.use((error, req, res, next) => {
  console.error("Backend error:", error.message);

  if (res.headersSent) {
    return next(error);
  }

  if (error.message === "Origin not allowed by CORS") {
    return res.status(403).json({
      success: false,
      message: "Access denied by CORS policy.",
    });
  }

  res.status(error.status || 500).json({
    success: false,
    message:
      process.env.NODE_ENV === "production"
        ? "An internal server error occurred."
        : error.message,
  });
});

// ========================================
// MONGODB CONNECTION AND SERVER START
// ========================================

if (!process.env.MONGODB_URI) {
  console.error(
    "MONGODB_URI is missing from the backend .env file."
  );

  process.exit(1);
}

let httpServer;

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("MongoDB connected successfully.");

    httpServer = app.listen(PORT, () => {
      console.log("-----------------------------------");
      console.log("BimTech SOLUTIONS Backend Started");
      console.log("-----------------------------------");

      console.log(`Server: http://localhost:${PORT}`);
      console.log(`Health: http://localhost:${PORT}/health`);

      console.log(`Visitors: http://localhost:${PORT}/api/visitors`);
      console.log(`Contact: http://localhost:${PORT}/api/contact`);

      console.log(`Auth: http://localhost:${PORT}/api/auth`);
      console.log(`Admin: http://localhost:${PORT}/api/admin`);
      console.log(`Reseller: http://localhost:${PORT}/api/reseller`);
      console.log(`Promos: http://localhost:${PORT}/api/promos`);
      console.log(`Payments: http://localhost:${PORT}/api/payments`);

      console.log(
        `Flutterwave Webhook: http://localhost:${PORT}/api/payments/flutterwave/webhook`
      );

      console.log("MongoDB: Connected");
      console.log("Resend: Contact email service configured");

      console.log("-----------------------------------");
    });
  })
  .catch((error) => {
    console.error("MongoDB connection failed:", error);
    process.exit(1);
  });

// ========================================
// GRACEFUL SHUTDOWN
// ========================================

let isShuttingDown = false;

const shutdown = async (signal) => {
  if (isShuttingDown) return;

  isShuttingDown = true;

  console.log(`${signal} received. Shutting down backend...`);

  try {
    if (httpServer) {
      await new Promise((resolve, reject) => {
        httpServer.close((error) => {
          if (error) return reject(error);
          resolve();
        });
      });
    }

    await mongoose.connection.close();

    console.log("HTTP server closed.");
    console.log("MongoDB connection closed.");

    process.exit(0);
  } catch (error) {
    console.error("Shutdown error:", error);
    process.exit(1);
  }
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

module.exports = app;
