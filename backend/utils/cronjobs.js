// utils/cronJobs.js
// Import and call startCronJobs() once in index.js:
//   import { startCronJobs } from "./utils/cronJobs.js";
//   startCronJobs();
import cron from "node-cron";
import Employee from "../model/employeeSchema.js";
import Notification from "../model/notificationSchema.js";

// Delete pending sign-ups whose 3-day approval window has passed,
// plus the notifications that point at them.
const cleanupExpiredAccounts = async () => {
  console.log("[CRON] Running expired pending account cleanup...");

  try {
    // Find all accounts that are still pending AND whose expiry has passed
    const expiredAccounts = await Employee.find({
      status: "pending",
      approvalExpiresAt: { $lt: new Date() }, // $lt = less than = before now
    });

    if (expiredAccounts.length === 0) {
      console.log("[CRON] No expired pending accounts found.");
      return;
    }

    const expiredIds = expiredAccounts.map((e) => e._id);

    // Delete the expired employee documents
    await Employee.deleteMany({ _id: { $in: expiredIds } });

    // Clean up their notifications
    await Notification.deleteMany({ relatedId: { $in: expiredIds } });

    console.log(
      `[CRON] Deleted ${expiredAccounts.length} expired pending account(s):`,
      expiredAccounts.map((e) => e.email),
    );

    // TODO: email each expired employee that their request window has
    // closed and they need to re-register.
  } catch (error) {
    console.error("[CRON] Error during cleanup:", error);
  }
};

const startCronJobs = () => {
  // WHY "0 0 * * *" in Toronto time: midnight at the café, not midnight UTC
  // (which is 7–8 pm in Toronto). Format: minute hour day month weekday
  cron.schedule("0 0 * * *", cleanupExpiredAccounts, {
    timezone: "America/Toronto",
  });

  // WHY also run on startup: on Render's free tier the server sleeps when
  // idle, and a sleeping server misses its midnight run. Catching up on
  // every boot means cleanup still happens. Safe to run repeatedly.
  // (Mongoose buffers the queries until the connection is open.)
  cleanupExpiredAccounts();

  console.log(
    "[CRON] Jobs registered: expired pending account cleanup (daily midnight Toronto + on startup)",
  );
};

export { startCronJobs };
