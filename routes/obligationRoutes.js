import express from "express";

import {
  createObligation,
  getObligations,
  getObligation,
  updateObligation,
  toggleObligationStatus,
  deleteInactiveObligation,

} from "../controller/obligationController.js";

import { protect } from "../middleware/authmiddleware.js";
import requireRole from "../middleware/roleMiddleware.js";

const router = express.Router();

// ========================================
// OBLIGATION ROUTES
// ========================================

router.use(protect);

// Admin / SuperAdmin only
router.post(
  "/",
  requireRole("admin", "superAdmin", "owner"),
  createObligation
);

router.get(
  "/",
  requireRole("admin", "superAdmin", "owner"),
  getObligations
);

router.get(
  "/:id",
  requireRole("admin", "superAdmin",  "owner"),
  getObligation
);

router.patch(
  "/:id",
  requireRole("admin", "superAdmin",  "owner"),
  updateObligation
);

router.patch(
  "/:id/status",
  requireRole("admin", "superAdmin", "owner"),
  toggleObligationStatus
);

// ========================================
// DELETE INACTIVE OBLIGATION
// ========================================

router.delete(
  "/:id",
  requireRole("admin", "superAdmin", "owner"),
  deleteInactiveObligation
);





export default router;