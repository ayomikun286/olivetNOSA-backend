import express from "express";

import User from "../models/User.js";

import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableRow,
  TableCell,
  TextRun,
  HeadingLevel,
  WidthType,
  AlignmentType,
  BorderStyle,
  ShadingType,
} from "docx";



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
  recordOfflinePayment,

  // Year Set Treasurer
  getTreasurerYearSets,
  getTreasurerYearSetDetails,
  recordYearSetOfflinePayment,
} from "../controller/treasurer/treasurer.controller.js";

import {
  createAlbum,
  getAdminAlbums,
  getAdminAlbumById,
  updateAlbum,
  deleteAlbum,
} from "../controller/admin/album.controller.js";

import { getInsuranceRecords ,getInsuranceRecordDetails, } from "../controller/admin/insurance.controller.js";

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



// ========================================
// NOSA ALUMNI EMAIL DIRECTORY EXPORT
// SUPER ADMIN ONLY
// ========================================

const escapeHTML = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);


const escapeCSV = (value) => {
  let safeValue = String(value ?? "");

  // Prevent spreadsheet formula injection
  if (/^[\s]*[=+\-@\t\r]/.test(safeValue)) {
    safeValue = `'${safeValue}`;
  }

  return `"${safeValue.replace(/"/g, '""')}"`;
};


router.get(
  "/export-email-directory",
  protect,
  requireRole("superAdmin"),
  async (req, res) => {
    try {
      const { format } = req.query;

      if (!["csv", "word"].includes(format)) {
        return res.status(400).json({
          success: false,
          message: "Invalid format. Choose csv or word.",
        });
      }

      // Retrieve active, verified accounts
      const users = await User.find({
        status: "active",
        isEmailVerified: true,
        email: {
          $type: "string",
          $regex: /\S/,
        },
      })
        .select("firstName lastName email")
        .lean();

      // Validate and remove duplicate email addresses
      const emailMap = new Map();

      for (const user of users) {
        const email = user.email?.trim().toLowerCase();

        const validEmail =
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "");

        if (
          validEmail &&
          user.firstName?.trim() &&
          user.lastName?.trim()
        ) {
          if (!emailMap.has(email)) {
            emailMap.set(email, {
              firstName: user.firstName.trim(),
              lastName: user.lastName.trim(),
              email,
            });
          }
        }
      }

      const alumni = [...emailMap.values()].sort((a, b) =>
        a.lastName.localeCompare(b.lastName)
      );

      if (!alumni.length) {
        return res.status(404).json({
          success: false,
          message: "No eligible alumni records found.",
        });
      }

      const date = new Date().toISOString().slice(0, 10);

      res.set({
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });

      // ========================================
      // CSV DOWNLOAD
      // ========================================

      if (format === "csv") {
        const csvRows = [
          ["First Name", "Last Name", "Email"]
            .map(escapeCSV)
            .join(","),

          ...alumni.map((person) =>
            [
              person.firstName,
              person.lastName,
              person.email,
            ]
              .map(escapeCSV)
              .join(",")
          ),
        ];

        const csvContent =
          "\uFEFF" + csvRows.join("\r\n");

        res.set({
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition":
            `attachment; filename="NOSA_Alumni_Email_List_${date}.csv"`,
        });

        return res.status(200).send(csvContent);
      }

      // ========================================
      // WORD-COMPATIBLE DOCUMENT DOWNLOAD
      // ========================================

      const tableRows = alumni.map((person, index) => `
        <tr>
          <td>${index + 1}</td>
          <td>${escapeHTML(person.firstName)}</td>
          <td>${escapeHTML(person.lastName)}</td>
          <td>${escapeHTML(person.email)}</td>
        </tr>
      `).join("");

      const wordDocument = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8">
          <title>NOSA Alumni Email Directory</title>

          <style>
            body {
              font-family: Arial, sans-serif;
              padding: 25px;
            }

            h1 {
              text-align: center;
              color: #123B6D;
            }

            p {
              text-align: center;
            }

            table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 25px;
            }

            th, td {
              border: 1px solid #cccccc;
              padding: 9px;
              text-align: left;
            }

            th {
              background-color: #123B6D;
              color: white;
            }
          </style>
        </head>

        <body>

          <h1>NOSA Alumni Email Directory</h1>

          <p>
            Total Alumni Records: ${alumni.length}
          </p>

          <p>
            Active and verified NOSA accounts
          </p>

          <table>
            <thead>
              <tr>
                <th>S/N</th>
                <th>First Name</th>
                <th>Last Name</th>
                <th>Email Address</th>
              </tr>
            </thead>

            <tbody>
              ${tableRows}
            </tbody>
          </table>

        </body>
        </html>
      `;

      res.set({
        "Content-Type": "application/msword; charset=utf-8",
        "Content-Disposition":
          `attachment; filename="NOSA_Alumni_Email_List_${date}.doc"`,
      });

      return res.status(200).send(
        "\uFEFF" + wordDocument
      );

    } catch (error) {
      console.error("NOSA email directory export error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to export NOSA alumni email directory.",
      });
    }
  }
);

// ============================================================================= //






// ========================================
// NOSA ALUMNI EMAIL DIRECTORY
// NATIVE WORD (DOCX) EXPORT
// SUPER ADMIN ONLY
// ========================================

router.get(
  "/export-email-directory/word",
  protect,
  requireRole("superAdmin"),
  async (req, res) => {
    try {
      // Retrieve active and verified accounts
      const users = await User.find({
        status: "active",
        isEmailVerified: true,
        email: {
          $type: "string",
          $regex: /\S/,
        },
      })
        .select("firstName lastName email")
        .lean();

      // Validate email addresses and remove duplicates
      const emailMap = new Map();

      for (const user of users) {
        const email = user.email?.trim().toLowerCase();

        const validEmail =
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "");

        if (
          validEmail &&
          user.firstName?.trim() &&
          user.lastName?.trim()
        ) {
          if (!emailMap.has(email)) {
            emailMap.set(email, {
              firstName: user.firstName.trim(),
              lastName: user.lastName.trim(),
              email,
            });
          }
        }
      }

      // Sort alumni alphabetically by last name
      const alumni = [...emailMap.values()].sort((a, b) =>
        a.lastName.localeCompare(b.lastName)
      );

      if (!alumni.length) {
        return res.status(404).json({
          success: false,
          message: "No eligible alumni records found.",
        });
      }

      // Table borders
      const border = {
        style: BorderStyle.SINGLE,
        size: 1,
        color: "CCCCCC",
      };

      const borders = {
        top: border,
        bottom: border,
        left: border,
        right: border,
      };

      // Header cells
      const headerCell = (text) =>
        new TableCell({
          borders,
          shading: {
            type: ShadingType.CLEAR,
            fill: "123B6D",
          },
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text,
                  bold: true,
                  color: "FFFFFF",
                  size: 20,
                }),
              ],
            }),
          ],
        });

      // Body cells
      const bodyCell = (text) =>
        new TableCell({
          borders,
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: String(text),
                  size: 18,
                }),
              ],
            }),
          ],
        });

      // Build table rows
      const rows = [
        new TableRow({
          tableHeader: true,
          children: [
            headerCell("S/N"),
            headerCell("First Name"),
            headerCell("Last Name"),
            headerCell("Email Address"),
          ],
        }),

        ...alumni.map((person, index) =>
          new TableRow({
            children: [
              bodyCell(index + 1),
              bodyCell(person.firstName),
              bodyCell(person.lastName),
              bodyCell(person.email),
            ],
          })
        ),
      ];

      // Build Word document
      const wordDoc = new Document({
        sections: [
          {
            properties: {
              page: {
                size: {
                  orientation: "landscape",
                },
                margin: {
                  top: 720,
                  right: 720,
                  bottom: 720,
                  left: 720,
                },
              },
            },

            children: [
              new Paragraph({
                heading: HeadingLevel.TITLE,
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: "NOSA Alumni Email Directory",
                    color: "123B6D",
                    bold: true,
                  }),
                ],
              }),

              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `Total Alumni Records: ${alumni.length}`,
                    bold: true,
                  }),
                ],
              }),

              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: {
                  after: 300,
                },
                children: [
                  new TextRun({
                    text: "Active and verified NOSA accounts",
                    color: "666666",
                    size: 18,
                  }),
                ],
              }),

              new Table({
                width: {
                  size: 100,
                  type: WidthType.PERCENTAGE,
                },
                rows,
              }),
            ],
          },
        ],
      });

      // Generate DOCX buffer
      const buffer = await Packer.toBuffer(wordDoc);

      const date = new Date().toISOString().slice(0, 10);

      // Download response
      res.set({
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition":
          `attachment; filename="NOSA_Alumni_Email_List_${date}.docx"`,
        "Content-Length": buffer.length,
      });

      return res.status(200).send(buffer);

    } catch (error) {
      console.error("NOSA Word directory export error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to generate NOSA Word directory.",
      });
    }
  }
);

// ========================================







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


// ========================================
// TREASURER - INDIVIDUAL MEMBERS
// ========================================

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

// ========================================
// TREASURER - YEAR SETS
// ========================================

// Get all Year Sets with financial overview
router.get(
  "/treasurer/year-sets",
  protect,
  requireRole("admin", "treasurer", "superAdmin", "owner"),
  getTreasurerYearSets
);

// Get individual Year Set financial details
router.get(
  "/treasurer/year-sets/:yearSetId",
  protect,
  requireRole("admin", "treasurer", "superAdmin", "owner"),
  getTreasurerYearSetDetails
);

// Record offline Year Set payment
router.post(
  "/treasurer/year-sets/:yearSetId/offline-payment",
  protect,
  requireRole("admin", "treasurer", "superAdmin", "owner"),
  recordYearSetOfflinePayment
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




// insurance records route for admin and treasurer


router.get(
  "/insurance",
  protect,
  requireRole("treasurer", "superAdmin"),
  getInsuranceRecords
);

router.get(
  "/insurance/:userId",
  protect,
  requireRole("treasurer", "superAdmin"),
  getInsuranceRecordDetails
);
export default router;
