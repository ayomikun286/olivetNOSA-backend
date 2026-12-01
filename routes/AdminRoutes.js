import express from "express";


import {
  approveMemberController,
  resolveDuplicateMemberController,
  suspendMemberController,
  reactivateMemberController,
  getAdminDashboard,
  getAdminMembersController,
  createAdminMemberController,
  deleteMemberController,
  createAdminMemberWithoutEmailController,
  getPendingDuplicateMembersController,
} from "../controller/adminController.js";

import {
  getTreasurerMembers,
  getTreasurerMemberDetails,
  recordOfflinePayment
} from "../controller/treasurer/treasurer.controller.js";


import {
  createAlbum,
  getAdminAlbums,
  getAdminAlbumById,
  updateAlbum,
  deleteAlbum,
} from "../controller/admin/album.controller.js";

import {
  getEmailQueueSummary,
  getAdminEmailJobs,
  getEmailQueueRuns,
  retryFailedEmailJob,
  getEmailJobDetails,
  cancelEmailJob,
  markUncertainEmailAsSent,
  retryUncertainEmailJob,
} from "../controller/admin/emailQueue.controller.js";



import {
  getAdminDonations,
  getAdminDonationSummary,
  getAdminDonationById,
} from "../controller/admin/adminDonation.controller.js";

import {
  getAdminNOSALeaders,
  getAdminNOSALeaderById,
  createNOSALeader,
  updateNOSALeader,
  deleteNOSALeader,
} from "../controller/admin/nosaLeadership.controller.js";


import { createNewsEvent, getAdminNewsEvents, updateNewsEvent, deleteNewsEvent, } from "../controller/newsEvent.controller.js"

import {
  getAdminLegacyLeaders,
  getAdminLegacyLeaderById,
  createLegacyLeader,
  updateLegacyLeader,
  deleteLegacyLeader,
} from "../controller/admin/legacyLeader.controller.js";

import { createYearSet } from "../controller/yearSet.controller.js";

import {
  getAdminWebsiteContent,
  saveWebsiteContentDraft,
  publishWebsiteContent,
  uploadWebsiteContentImage,
} from "../controller/admin/websiteContent.controller.js";


import { createTeam, getTeamMembers, suspendTeamRole, assignPresident, } from "../controller/teamController.js";
import {
  getAdminGallery,
  createGalleryImage,
  updateGalleryImage,
  deleteGalleryImage,
} from "../controller/admin/galleryController.js";


import {
  getGeneralSettings,
  updateGeneralSettings,
} from "../controller/admin/adminSettings.controller.js";

import {
  previewMissingObligations,
  reconcileMissingObligations,
} from "../controller/admin/obligationReconciliation.controller.js";



import galleryUpload from "../middleware/galleryUpload.middleware.js";

import {
  getAdminPayments,
  getAdminPaymentById,
  recoverFailedPayment,
  getAdminPaymentHistoryExport,
  verifyAdminPendingPayment
} from "../controller/paymentController.js";
import upload from "../middleware/upload.middleware.js";
import { protect } from "../middleware/authmiddleware.js";
import requireRole from "../middleware/roleMiddleware.js";
import {
  getAdminMemorials,
  getAdminMemorialById,
  createMemorial,
  updateMemorial,
  deleteMemorial,
} from "../controller/memorial.controller.js";
import {
  getAdminMemorialSubmissions,
  getAdminMemorialSubmissionById,
  reviewMemorialSubmission,
} from "../controller/memorialSubmission.controller.js";
import memorialUpload from "../middleware/memorialUpload.middleware.js";
import { getAdminAuditLogs } from "../controller/auditLog.controller.js";
import {
  getAdminCalendarEvents,
  getAdminCalendarEventById,
  createCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
} from "../controller/calendar.controller.js";



const router = express.Router();
// MEMORIAL SUBMISSIONS

router.get(
  "/memorial-submissions",
  protect,
  requireRole(
    "admin",
    "superAdmin",
     "owner"
  ),
  getAdminMemorialSubmissions
);


router.get(
  "/memorial-submissions/:id",
  protect,
  requireRole(
    "admin",
    "superAdmin",
     "owner"
  ),
  getAdminMemorialSubmissionById
);


router.patch(
  "/memorial-submissions/:id/review",
  protect,
  requireRole(
    "admin",
    "superAdmin",
     "owner"
  ),
  reviewMemorialSubmission
);
// ========================================










// ADMIN DASHBOARD

router.get(
  "/dashboard",
  protect,
  requireRole(
    "admin",
    "treasurer",
    "secretary",
    "superAdmin",
     "owner"
  ),
  getAdminDashboard
);
// ===============================================//








// MEMBER MANAGEMENT  //

router.patch(
  "/members/:userId/approve",
  protect,
  requireRole(
    "admin",
    "superAdmin",
    "president",
    "assistantGeneralSecretary",
    "treasurer",
    "secretary",
     "owner"

  ),
  approveMemberController
);

router.patch(
  "/members/:userId/suspend",
  protect,
  requireRole("admin", "superAdmin", "treasurer","secretary", "owner"),
  suspendMemberController
);

router.patch(
  "/members/:userId/reactivate",
  protect,
  requireRole("admin", "superAdmin", "treasurer","secretary", "owner"),
  reactivateMemberController
);


router.delete(
  "/members/:userId",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  deleteMemberController
);



router.get(
  "/members/",
  protect,
  requireRole(
    "admin",
    "superAdmin",
    "president",
    "assistantGeneralSecretary",
    "treasurer",
    "secretary",
     "owner"
  ),
  getAdminMembersController
);

router.patch(
  "/members/:userId/duplicate-review",
  protect,
  requireRole("superAdmin", "treasurer","secretary", "owner"),
  resolveDuplicateMemberController
);

router.get(
  "/members/duplicate-review",
  protect,
  requireRole("superAdmin", "treasurer","secretary", "owner"),
  getPendingDuplicateMembersController
);


router.post(
  "/members",
  protect,
  requireRole("admin", "superAdmin", "treasurer","secretary", "owner"),
  createAdminMemberController
);

router.post(
  "/members/without-email",
  protect,
  requireRole("admin", "superAdmin", "treasurer","secretary", "owner"),
  createAdminMemberWithoutEmailController
);

// ============================================================================= //











// news-events//

router.get(
  "/news-events",
  protect,
  requireRole(
    "admin",
    "treasurer",
    "secretary",
    "superAdmin",
     "owner"
  ),
  getAdminNewsEvents
);

router.post(
  "/news-events",
  protect,
  upload.single("image"),
  requireRole(
    "admin",
    "treasurer",
    "secretary",
    "superAdmin",
     "owner"
  ),
  createNewsEvent
);


router.patch(
  "/news-events/:id",
  protect,
  upload.single("image"),
  requireRole(
    "admin",
    "treasurer",
    "secretary",
    "superAdmin",
     "owner"
  ),
  updateNewsEvent
);

router.delete(
  "/news-events/:id",
  protect,
  requireRole(
    "admin",
    "superAdmin",
     "owner"
  ),
  deleteNewsEvent
);
// =================================================//










// MEMORIAL MANAGEMENT


router.get(
  "/memorials",
  protect,
  requireRole(
    "admin",
    "superAdmin",
     "owner"
  ),
  getAdminMemorials
);

router.get(
  "/memorials/:id",
  protect,
  requireRole(
    "admin",
    "superAdmin",
     "owner"
  ),
  getAdminMemorialById
);

router.post(
  "/memorials",
  protect,
  requireRole(
    "admin",
    "superAdmin",
     "owner"
  ),
  memorialUpload.fields([
    {
      name: "photograph",
      maxCount: 1,
    },
    {
      name: "additionalPhotos",
      maxCount: 10,
    },
  ]),
  createMemorial
);





router.get(
  "/obligations/reconciliation/preview",
  protect,
  requireRole("superAdmin", "owner"),
  previewMissingObligations
);

router.post(
  "/obligations/reconciliation/run",
  protect,
  requireRole("superAdmin", "owner"),
  reconcileMissingObligations
);









router.patch(
  "/memorials/:id",
  protect,
  requireRole(
    "admin",
    "superAdmin",
    "owner"
  ),
  memorialUpload.fields([
    {
      name: "photograph",
      maxCount: 1,
    },
    {
      name: "additionalPhotos",
      maxCount: 10,
    },
  ]),
  updateMemorial
);

router.delete(
  "/memorials/:id",
  protect,
  requireRole(
    "admin",
    "superAdmin",
    "owner"
  ),
  deleteMemorial
);
// ============================================================//












// CALENDAR MANAGEMENT //

router.get(
  "/calendar",
  protect,
  requireRole(
    "admin",
    "superAdmin",
     "owner"
  ),
  getAdminCalendarEvents
);

router.get(
  "/calendar/:id",
  protect,
  requireRole(
    "admin",
    "superAdmin",
     "owner"
  ),
  getAdminCalendarEventById
);

router.post(
  "/calendar",
  protect,
  requireRole(
    "admin",
    "superAdmin",
     "owner"
  ),
  createCalendarEvent
);

router.patch(
  "/calendar/:id",
  protect,
  requireRole(
    "admin",
    "superAdmin",
     "owner"
  ),
  updateCalendarEvent
);

router.delete(
  "/calendar/:id",
  protect,
  requireRole(
    "admin",
    "superAdmin",
     "owner"
  ),
  deleteCalendarEvent
);
// =========================================================//









// PAYMENT MANAGEMENT  //


router.get(
  "/payments",
  protect,
  requireRole(
    "admin",
    "treasurer",
    "secretary",
    "superAdmin",
     "owner"
  ),
  getAdminPayments
);

router.get(
  "/payments/export-history",
  protect,
  requireRole(
    "admin",
    "treasurer",
    "secretary",
    "superAdmin",
     "owner"
  ),
  getAdminPaymentHistoryExport
);


router.get(
  "/payments/:paymentId",
  protect,
  requireRole(
    "admin",
    "treasurer",
    "superAdmin",
    "secretary",
     "owner"
  ),
  getAdminPaymentById
);



router.post(
  "/payments/:paymentId/recover",
  protect,
  requireRole("superAdmin", "owner"),
  recoverFailedPayment
);


router.patch(
  "/payments/:paymentId/verify",
  protect,
  requireRole(
    "admin",
    "treasurer",
    "secretary",
    "superAdmin",
     "owner"
  ),
  verifyAdminPendingPayment
);


// ===========================================//









// AUDIT LOGS //
router.get(
  "/audit-logs",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  getAdminAuditLogs
);
// ===========================================//







// GALLERY MANAGEMENT  //

router.get(
  "/gallery",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  getAdminGallery
);

router.post(
  "/gallery",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  galleryUpload.array("images", 50),
  createGalleryImage
);

router.patch(
  "/gallery/:id",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  galleryUpload.single("image"),
  updateGalleryImage
);

router.delete(
  "/gallery/:id",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  deleteGalleryImage
);



// ALBUM MANAGEMENT

router.get(
  "/albums",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  getAdminAlbums
);

router.get(
  "/albums/:albumId",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  getAdminAlbumById
);

router.post(
  "/albums",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  createAlbum
);

router.patch(
  "/albums/:albumId",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  updateAlbum
);

router.delete(
  "/albums/:albumId",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  deleteAlbum
);
// =========================================================//










// team route .. //

router.get(
  "/team",
  protect,
  requireRole("admin", "superAdmin",  "owner"),
  getTeamMembers
);

router.post(
  "/team",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  createTeam
);

router.patch(
  "/team/:id/suspend",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  suspendTeamRole
);


router.patch(
  "/team/president",
  protect,
  requireRole("superAdmin", "owner"),
  assignPresident
);
// ===================================================///









// ADMIN GENERAL SETTINGS
// ========================================

router.get(
  "/settings/general",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  getGeneralSettings
);

router.patch(
  "/settings/general",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  updateGeneralSettings
);
// ==========================================================//











// content management routes // 
router.get(
  "/website-content/:pageKey",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  getAdminWebsiteContent
);

router.put(
  "/website-content/:pageKey/draft",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  saveWebsiteContentDraft
);

router.post(
  "/website-content/:pageKey/publish",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  publishWebsiteContent
);

router.post(
  "/website-content/upload-image",
  protect,
  requireRole("admin", "superAdmin",  "owner"),
  galleryUpload.single("image"),
  uploadWebsiteContentImage
);
// ===================================================//








// LEGACY LEADERSHIP MANAGEMENT
router.get(
  "/legacy-leaders",
  protect,
  requireRole("admin", "superAdmin",  "owner"),
  getAdminLegacyLeaders
);

router.get(
  "/legacy-leaders/:id",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  getAdminLegacyLeaderById
);

router.post(
  "/legacy-leaders",
  protect,
  requireRole("admin", "superAdmin",  "owner"),
  galleryUpload.single("portrait"),
  createLegacyLeader
);

router.patch(
  "/legacy-leaders/:id",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  galleryUpload.single("portrait"),
  updateLegacyLeader
);

router.delete(
  "/legacy-leaders/:id",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  deleteLegacyLeader
);
// ===========================================================//



// YEAR SET MANAGEMENT

router.post(
  "/year-sets",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  createYearSet
);





// NOSA LEADERSHIP MANAGEMENT

router.get(
  "/nosa-leaders",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  getAdminNOSALeaders
);

router.get(
  "/nosa-leaders/:id",
  protect,
  requireRole("admin", "superAdmin",  "owner"),
  getAdminNOSALeaderById
);

router.post(
  "/nosa-leaders",
  protect,
  requireRole("admin", "superAdmin",  "owner"),
  galleryUpload.single("image"),
  createNOSALeader
);

router.patch(
  "/nosa-leaders/:id",
  protect,
  requireRole("admin", "superAdmin", "owner"),
  galleryUpload.single("image"),
  updateNOSALeader
);

router.delete(
  "/nosa-leaders/:id",
  protect,
  requireRole("admin", "superAdmin",  "owner"),
  deleteNOSALeader
);

// ===========================================================




router.get(
  "/donations/summary",
  protect,
  requireRole("admin", "superAdmin", "treasurer",  "owner"),
  getAdminDonationSummary
);

router.get(
  "/donations",
  protect,
  requireRole("admin", "superAdmin", "treasurer",  "owner"),
  getAdminDonations
);

router.get(
  "/donations/:donationId",
  protect,
  requireRole("admin", "superAdmin", "treasurer",  "owner"),
  getAdminDonationById
);


router.get(
  "/treasurer/members",
  protect,
  requireRole("admin", "treasurer", "superAdmin", "owner"),
  getTreasurerMembers
);

router.get(
  "/treasurer/members/:userId",
  protect,
  requireRole("admin", "treasurer", "superAdmin", "owner"),
  getTreasurerMemberDetails
);


router.post(
  "/treasurer/payments/offline",
  protect,
  requireRole("admin", "treasurer", "superAdmin",  "owner"),
  recordOfflinePayment
);



// EMAIL QUEUE MONITORING

router.get(
  "/email-queue/summary",
  protect,
  requireRole("admin", "superAdmin",  "owner"),
  getEmailQueueSummary
);

router.get(
  "/email-queue/jobs",
  protect,
  requireRole("admin", "superAdmin",  "owner"),
  getAdminEmailJobs
);

router.get(
  "/email-queue/runs",
  protect,
  requireRole("admin", "superAdmin",  "owner"),
  getEmailQueueRuns
);


router.patch(
  "/email-queue/jobs/:jobId/retry",
  protect,
  requireRole("superAdmin",  "owner"),
  retryFailedEmailJob
);

router.get(
  "/email-queue/jobs/:jobId",
  protect,
  requireRole("admin", "superAdmin",  "owner"),
  getEmailJobDetails
);

router.patch(
  "/email-queue/jobs/:jobId/cancel",
  protect,
  requireRole("superAdmin",  "owner"),
  cancelEmailJob
);


router.patch(
  "/email-queue/jobs/:jobId/mark-sent",
  protect,
  requireRole("superAdmin",  "owner"),
  markUncertainEmailAsSent
);

router.patch(
  "/email-queue/jobs/:jobId/retry-uncertain",
  protect,
  requireRole("superAdmin",  "owner"),
  retryUncertainEmailJob
);

export default router;