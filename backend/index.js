import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import helmet from "helmet";

import router from "./routes/user.js";
import menuRouter from "./routes/menu.js";
import upload from "./routes/upload.js";
import reservationRouter from "./routes/reservations.js";
import settingsRouter from "./routes/settings.js";
import galleryRouter from "./routes/gallery.js";
import galleryPageRouter from "./routes/galleryPage.js";
import specialsRouter from "./routes/specials.js";

import pino from "pino";
import pinoHttp from "pino-http";

import notificationRouter from "./routes/notifications.js";

import { startCronJobs } from "./utils/cronjobs.js";

dotenv.config();

// WHY fail fast: without these the server would still boot and listen, then
// 500 on every request — a silent, confusing failure in production. Better to
// refuse to start with a clear message in the deploy log.
const REQUIRED_ENV = ["MONGO_URL", "JWT_SECRET"];
const missingEnv = REQUIRED_ENV.filter((key) => !process.env[key]);
if (missingEnv.length > 0) {
  console.error(
    `Missing required environment variable(s): ${missingEnv.join(", ")}. ` +
      `See .env.example.`,
  );
  process.exit(1);
}

const app = express();
// WHY: Render/Railway sit behind a reverse proxy. Without this,
// express-rate-limit keys every request on the proxy's single IP,
// so one abusive visitor exhausts the limit for ALL customers.
app.set("trust proxy", 1);

const logger = pino(
  {
    redact: {
      paths: ["req.headers.authorization", "req.headers.cookie"],
      censor: "[REDACTED]",
    },
  },
  pino.destination({ dest: "logs/backend.log", mkdir: true }),
);
app.use(pinoHttp({ logger }));

app.use(helmet());
app.use(express.json());
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    credentials: true,
  }),
);

const MONGO_URL = process.env.MONGO_URL;
mongoose
  .connect(MONGO_URL)
  .then(() => console.log("Connected to MongoDB"))
  .catch((err) => console.error("Error connecting to MongoDB:", err));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

startCronJobs(); // call this after mongoose connects

// ── HEALTH CHECK ──
// WHY: one cheap URL for uptime monitors (UptimeRobot) and Render's health
// check. Reports 503 when the database is down, so "site is up but broken"
// still triggers an alert. readyState 1 = connected.
app.get("/api/health", (req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  res
    .status(dbUp ? 200 : 503)
    .json({ success: dbUp, db: dbUp ? "up" : "down" });
});

app.use("/api", router);
app.use("/api/menu", menuRouter);
app.use("/api/upload", upload);
app.use("/api/notifications", notificationRouter);
app.use("/api/reservations", reservationRouter);
app.use("/api/settings", settingsRouter);
app.use("/api/gallery", galleryRouter);
app.use("/api/gallery-page", galleryPageRouter);
app.use("/api/specials", specialsRouter);
