// middleware/auth.js
import jwt from "jsonwebtoken";
import Employee from "../model/employeeSchema.js";
import { sendServerError } from "../utils/serverError.js";

// ============================================
// MIDDLEWARE 1: verifyToken
// Checks that the request has a valid JWT, then loads the
// employee's CURRENT role + status from the database.
// Attaches { id, role, status, email } to req.user.
//
// WHY look up the database instead of trusting the token:
// the token lives for 7 days. If role/status came from the token,
// a deactivated or demoted co-admin would keep their old powers
// until it expired. One indexed findById per request is cheap.
//
// Only "accepted" accounts get past this point — pending and
// inactive accounts are rejected with 403 + their status, so the
// frontend can show the right screen.
//
// HOW TO USE:
//   router.get("/protected", verifyToken, (req, res) => {
//     res.json({ user: req.user }); // req.user = { id, role, status, email }
//   });
// ============================================
export const verifyToken = async (req, res, next) => {
  // WHY: Token comes in the Authorization header as "Bearer <token>"
  // We split on the space and take the second part.
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    req.log.warn(
      { event: "auth_error", userId: req.user?.id, id: req.ip },
      "Access denied. No token provided.",
    );
    return res.status(401).json({
      success: false,
      message: "Access denied. No token provided.",
    });
  }

  let decoded;
  try {
    // WHY: jwt.verify() both decodes AND checks the signature + expiry.
    // If the token is tampered with or expired, it throws an error.
    decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
  } catch (error) {
    req.log.warn({ event: "auth_error" }, "Invalid or expired token.");
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token.",
    });
  }

  try {
    const employee = await Employee.findById(decoded.id).select(
      "role status email",
    );

    // Account was deleted (rejected, or expired by the cleanup job)
    if (!employee) {
      req.log.warn(
        { event: "auth_error", userId: decoded.id, ip: req.ip },
        "Account no longer exists.",
      );
      return res.status(401).json({
        success: false,
        message: "Account no longer exists.",
      });
    }

    req.user = {
      id: employee._id.toString(),
      role: employee.role,
      status: employee.status,
      email: employee.email,
    };

    if (employee.status !== "accepted") {
      req.log.warn(
        {
          event: "access_denied",
          userId: req.user?.id,
          role: req.user?.role,
          path: req.originalUrl,
          ip: req.ip,
        },
        "access denied - owner privileges required",
      );
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_NOT_ACTIVE",
        status: employee.status,
        message:
          employee.status === "pending"
            ? "Account not yet approved by owner."
            : "Your account has been deactivated.",
      });
    }

    next(); // move on to the actual route handler
  } catch (error) {
    return sendServerError(res, error);
  }
};

// ============================================
// MIDDLEWARE 2: requireAdmin
// Must be used AFTER verifyToken (needs req.user).
// Blocks anyone who isn't role: "admin" (the owner).
//
// HOW TO USE:
//   router.patch("/approve/:id", verifyToken, requireAdmin, handler);
//   ↑ verifyToken runs first, then requireAdmin, then handler
// ============================================
export const requireAdmin = (req, res, next) => {
  if (req.user.role !== "admin") {
    req.log.warn(
      {
        event: "access_denied",

        userId: req.user?.id,
        role: req.user?.role,
        path: req.originalUrl,
        ip: req.ip,
      },
      "access denied - owner privileges required",
    );
    return res.status(403).json({
      success: false,
      // WHY 403 not 401: 401 = "who are you?", 403 = "I know who you are, you just can't do this"
      message: "Access denied. Owner privileges required.",
    });
  }

  next();
};

// ============================================
// MIDDLEWARE : coadmin or admin
// Blocks anyone who isn't role: "admin" or "coadmin" (managers).
//
// HOW TO USE:
//   router.get("/manager-data", verifyToken, requireManagerOrAdmin, handler);

export const requireCoAdminOrAdmin = (req, res, next) => {
  if (req.user.role !== "admin" && req.user.role !== "coadmin") {
    req.log.warn(
      {
        event: "access_denied",
        userId: req.user?.id || "unknown",
        role: req.user?.role || "unknown",
        path: req.originalUrl,
        ip: req.ip,
      },
      "Access denied. Manager or owner privileges required.",
    );
    return res.status(403).json({
      success: false,
      message: "Access denied. Manager or owner privileges required.",
    });
  }
  next();
};

// ============================================
// MIDDLEWARE 3: requireAccepted
// Blocks employees who are still pending or inactive
// from accessing dashboard-level routes.
//
// WHY: Even if a pending user has a valid JWT, they
// shouldn't be able to hit internal API routes.
// The frontend also blocks them, but defense-in-depth
// means the backend enforces it too.
//
// NOTE: verifyToken now enforces this for every protected
// route. Kept as an explicit, harmless second check.
// ============================================
export const requireAccepted = (req, res, next) => {
  if (req.user.status !== "accepted") {
    req.log.warn(
      {
        event: "access_denied",
        userId: req.user?.id || "unknown",
        role: req.user?.role || "unknown",
        path: req.originalUrl,
        ip: req.ip,
      },
      "Account is not accepted.",
    );
    return res.status(403).json({
      success: false,
      message: "Account not yet approved by owner.",
    });
  }
  next();
};
