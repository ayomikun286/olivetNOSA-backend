import mongoose from "mongoose";
import bcrypt from "bcrypt";
import crypto from "crypto";
import User from "../models/User.js";
import Payment from "../models/Payment.js";
import ObligationAssignment from "../models/ObligationAssignment.js";
import Obligation from "../models/Obligation.js";
import { approveMember } from "../services/memberApproval.service.js";
import { createAuditLog } from "../services/auditLog.service.js";
import Chapter from "../models/Chapter.js";
import YearSet from "../models/YearSet.js";
import { memberApprovalTemplate } from "../utils/member-approval.template.js";
import generateAlumniId from "../utils/generateAlumniId.js";

import { assignIndividualObligationsToUser, } from "../services/obligationAssignmentService.js";

import { sendEmail } from "../services/email.service.js";


// notifications // 
import { createNotification } from "../services/notificationService.js";
import { NOTIFICATION_MESSAGES } from "../constants/notificationMessages.js";



const escapeRegex = (value = "") => {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

export const approveMemberController = async (req, res) => {
  try {
    const { userId } = req.params;

    const result = await approveMember(
      userId,
      req.user._id,
      req.user.role
    );



    // SEND ACCOUNT APPROVAL EMAIL
    try {
      await sendEmail({
        to: result.user.email,
        subject: "Your OlivetNOSA Account Has Been Approved",
        html: memberApprovalTemplate({
          name: result.user.firstName,
          alumniId: result.user.alumniId,

        }),
      });

    } catch (err) {
      console.error("Error sending account approval email:", err);
    }

    // OBLIGATION NOTIFICATIONS
    if (result.obligationAssignments?.length > 0) {
      await createNotification({
        userId,
        type: "obligation",
        title: "New Payment Obligation",
        message:
          "Payment obligations have been assigned to your account. Please review them for the current year.",
        link: "/portal/member/dashboard/my-obligation",
      });
    }
    // ACCOUNT APPROVED NOTIFICATION
    const notification = NOTIFICATION_MESSAGES.account.approved;

    await createNotification({
      userId: userId,
      type: "account",
      title: notification.title,
      message: notification.message,
      link: notification.link,
    });

    return res.status(200).json({
      success: true,
      message: "Member approved successfully.",
      data: {
        user: result.user,
        alumniId: result.alumniId,
        obligationsAssigned: result.obligationsAssigned,
      },
    });
  } catch (error) {
    console.error("Approve member error:", error);

    return res.status(400).json({
      success: false,
      message: error.message || "Failed to approve member.",
    });
  }
};



export const getPendingDuplicateMembersController = async (req, res) => {
  try {
    const members = await User.find({
      role: "member",
      "possibleDuplicate.isDuplicate": true,
      "possibleDuplicate.reviewStatus": "pending",
    })
      .select(
        "firstName middleName lastName email phone enrollmentYear graduationYear alumniId status isEmailVerified yearSet chapter createdAt possibleDuplicate"
      )
      .populate(
        "yearSet",
        "year name"
      )
      .populate(
        "chapter",
        "name code"
      )
      .populate({
        path: "possibleDuplicate.matchedUserIds",
        select:
          "firstName middleName lastName email phone enrollmentYear graduationYear alumniId status yearSet chapter",
        populate: [
          {
            path: "yearSet",
            select: "year name",
          },
          {
            path: "chapter",
            select: "name code",
          },
        ],
      })
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      total: members.length,
      members,
    });
  } catch (error) {
    console.error(
      "Get pending duplicate members error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Failed to load pending identity conflicts.",
    });
  }
};



export const resolveDuplicateMemberController = async (req, res) => {
  try {
    const { userId } = req.params;
    const { decision } = req.body;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid member ID.",
      });
    }

    if (!["cleared", "confirmed"].includes(decision)) {
      return res.status(400).json({
        success: false,
        message: "Decision must be either cleared or confirmed.",
      });
    }

    const member = await User.findOne({
      _id: userId,
      role: "member",
    });

    if (!member) {
      return res.status(404).json({
        success: false,
        message: "Member not found.",
      });
    }

    if (
      !member.possibleDuplicate?.isDuplicate ||
      member.possibleDuplicate.reviewStatus !== "pending"
    ) {
      return res.status(400).json({
        success: false,
        message: "This member has no pending identity conflict to resolve.",
      });
    }

    member.possibleDuplicate.isDuplicate = decision === "confirmed";
    member.possibleDuplicate.reviewStatus = decision;
    member.possibleDuplicate.reviewedBy = req.user._id;
    member.possibleDuplicate.reviewedAt = new Date();

    await member.save();

    await createAuditLog({
      actor: req.user._id,
      action:
        decision === "cleared"
          ? "member.duplicate_cleared"
          : "member.duplicate_confirmed",
      resource: "User",
      resourceId: member._id,
      targetUser: member._id,
      details: {
        decision,
        matchedUserIds: member.possibleDuplicate.matchedUserIds,
      },
      req,
    });

    return res.status(200).json({
      success: true,
      message:
        decision === "cleared"
          ? "Identity conflict cleared successfully."
          : "Identity conflict confirmed successfully.",
      data: {
        userId: member._id,
        possibleDuplicate: member.possibleDuplicate,
      },
    });
  } catch (error) {
    console.error("Resolve duplicate member error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to resolve identity conflict.",
    });
  }
};


// ========================================
// SUSPEND MEMBER
// ========================================

export const suspendMemberController = async (req, res) => {
  try {
    const { userId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid member ID.",
      });
    }

    const member = await User.findOne({
      _id: userId,
       role: { $ne: "owner" },
    });;

    if (!member) {
      return res.status(404).json({
        success: false,
        message: "Member not found.",
      });
    }

    if (member.status !== "active") {
      return res.status(400).json({
        success: false,
        message: "Only active members can be suspended.",
      });
    }

    member.status = "suspended";
    await member.save();

    await createAuditLog({
      actor: req.user._id,
      action: "member.suspended",
      resource: "User",
      resourceId: member._id,
      targetUser: member._id,
      details: {
        previousStatus: "active",
        newStatus: "suspended",
      },
      req,
    });

    return res.status(200).json({
      success: true,
      message: "Member suspended successfully.",
      data: { user: member },
    });
  } catch (error) {
    console.error("Suspend member error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to suspend member.",
    });
  }
};


// ========================================
// REACTIVATE MEMBER
// ========================================

export const reactivateMemberController = async (req, res) => {
  try {
    const { userId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid member ID.",
      });
    }

    const member = await User.findOne({
      _id: userId,
       role: { $ne: "owner" },
    });
    if (!member) {
      return res.status(404).json({
        success: false,
        message: "Member not found.",
      });
    }

    if (member.status !== "suspended") {
      return res.status(400).json({
        success: false,
        message: "Only suspended members can be reactivated.",
      });
    }

    member.status = "active";
    await member.save();

    await createAuditLog({
      actor: req.user._id,
      action: "member.reactivated",
      resource: "User",
      resourceId: member._id,
      targetUser: member._id,
      details: {
        previousStatus: "suspended",
        newStatus: "active",
      },
      req,
    });

    return res.status(200).json({
      success: true,
      message: "Member reactivated successfully.",
      data: { user: member },
    });
  } catch (error) {
    console.error("Reactivate member error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to reactivate member.",
    });
  }
};


export const deleteMemberController = async (req, res) => {
  try {
    const { userId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid member ID.",
      });
    }

    const member = await User.findOne({
      _id: userId,
      role: "member",
    });

    if (!member) {
      return res.status(404).json({
        success: false,
        message: "Member not found.",
      });
    }

    // Only unapproved members can be permanently deleted.
    if (member.status !== "pending" || member.alumniId) {
      return res.status(400).json({
        success: false,
        message:
          "Only pending applicants who have not been assigned an Alumni ID can be deleted.",
      });
    }

    const memberId = member._id;

    // Preserve an audit record before removing the account.
    await createAuditLog({
      actor: req.user._id,
      action: "member.deleted",
      resource: "User",
      resourceId: memberId,
      targetUser: memberId,
      details: {
        email: member.email,
        previousStatus: member.status,
        reason: "Pending applicant deleted by administrator",
      },
      req,
    });

    await User.deleteOne({ _id: memberId });

    return res.status(200).json({
      success: true,
      message: "Pending member deleted successfully.",
    });
  } catch (error) {
    console.error("Delete member error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete member.",
    });
  }
};


export const getAdminDashboard = async (req, res) => {
  try {
    const now = new Date();
    const currentYear = now.getFullYear();

    const startOfMonth = new Date(
      currentYear,
      now.getMonth(),
      1
    );

    const startOfNextMonth = new Date(
      currentYear,
      now.getMonth() + 1,
      1
    );

    const alumniRoleFilter = {
      role: {
    $ne: "owner",
},
    };


    const [
      totalMembers,
      activeMembers,
      pendingMembers,
      suspendedMembers,
      monthlyRegistrations,
      pendingDuplicates,
    ] = await Promise.all([
      User.countDocuments({
        ...alumniRoleFilter,
      }),

      User.countDocuments({
        ...alumniRoleFilter,
        status: "active",
      }),

      User.countDocuments({
        ...alumniRoleFilter,
        status: "pending",
      }),

      User.countDocuments({
        ...alumniRoleFilter,
        status: "suspended",
      }),

      User.countDocuments({
        ...alumniRoleFilter,
        createdAt: {
          $gte: startOfMonth,
          $lt: startOfNextMonth,
        },
      }),

      User.countDocuments({
        role: "member",
        "possibleDuplicate.isDuplicate": true,
        "possibleDuplicate.reviewStatus": "pending",
      }),

    ]);

    const financialResult = await ObligationAssignment.aggregate([
      {
        $lookup: {
          from: "obligations",
          localField: "obligation",
          foreignField: "_id",
          as: "obligation",
        },
      },
      {
        $unwind: "$obligation",
      },
      {
        $match: {
          "obligation.isActive": true,
          "obligation.isOptional": { $ne: true },
        },
      },
      {
        $group: {
          _id: null,
          totalObligations: {
            $sum: "$amountDue",
          },
          totalOutstanding: {
            $sum: {
              $max: [
                {
                  $subtract: [
                    "$amountDue",
                    "$amountPaid",
                  ],
                },
                0,
              ],
            },
          },
        },
      },
    ]);

    const financialSummary = financialResult[0] || {};

    const totalObligations = financialSummary.totalObligations || 0;

    const totalOutstanding =
      financialSummary.totalOutstanding || 0;




    const successfulPaymentResult =
      await Payment.aggregate([
        {
          $match: {
            status: "successful",
          },
        },
        {
          $group: {
            _id: null,
            total: {
              $sum: "$amount",
            },
          },
        },
      ]);

    const totalCollected =
      successfulPaymentResult[0]?.total || 0;



    const startOfYear = new Date(
      currentYear,
      0,
      1
    );

    const startOfNextYear = new Date(
      currentYear + 1,
      0,
      1
    );

    const monthlyPaymentResult = await Payment.aggregate([
      {
        $match: {
          status: "successful",
          paidAt: {
            $gte: startOfYear,
            $lt: startOfNextYear,
          },
        },
      },
      {
        $group: {
          _id: {
            $month: "$paidAt",
          },
          amount: {
            $sum: "$amount",
          },
        },
      },
      {
        $sort: {
          _id: 1,
        },
      },
    ]);

    const monthNames = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];

    const collectionTrend = monthNames.map((month, index) => {
      const monthNumber = index + 1;

      const found = monthlyPaymentResult.find(
        (item) => item._id === monthNumber
      );

      return {
        month,
        amount: found?.amount || 0,
      };
    });

    const yearlyPaymentResult =
      await Payment.aggregate([
        {
          $match: {
            status: "successful",
            paidAt: {
              $gte: startOfYear,
              $lt: startOfNextYear,
            },
          },
        },
        {
          $group: {
            _id: null,
            total: {
              $sum: "$amount",
            },
          },
        },
      ]);

    const yearlyCollected =
      yearlyPaymentResult[0]?.total || 0;



  const collectionByCategory = await Payment.aggregate([
  {
    $match: {
      status: "successful",
    },
  },

  // Support both combined and single payments
  {
    $project: {
      allocationItems: {
        $cond: [
          {
            $and: [
              { $eq: ["$metadata.paymentType", "combined"] },
              {
                $gt: [
                  { $size: { $ifNull: ["$allocations", []] } },
                  0,
                ],
              },
            ],
          },
          {
            $map: {
              input: "$allocations",
              as: "allocation",
              in: {
                assignmentId: "$$allocation.obligationAssignment",
                amount: "$$allocation.amount",
              },
            },
          },
          {
            $cond: [
              { $ne: ["$obligationAssignment", null] },
              [
                {
                  assignmentId: "$obligationAssignment",
                  amount: "$amount",
                },
              ],
              [],
            ],
          },
        ],
      },
    },
  },

  { $unwind: "$allocationItems" },

  {
    $lookup: {
      from: ObligationAssignment.collection.name,
      localField: "allocationItems.assignmentId",
      foreignField: "_id",
      as: "assignment",
    },
  },

  { $unwind: "$assignment" },

  {
    $lookup: {
      from: Obligation.collection.name,
      localField: "assignment.obligation",
      foreignField: "_id",
      as: "obligation",
    },
  },

  { $unwind: "$obligation" },

  {
    $group: {
      _id: {
        category: "$obligation.category",
        type: {
          $cond: [
            { $eq: ["$obligation.isOptional", true] },
            "optional",
            "mandatory",
          ],
        },
      },
      amount: {
        $sum: "$allocationItems.amount",
      },
    },
  },

  {
    $project: {
      _id: 0,
      category: "$_id.category",
      type: "$_id.type",
      amount: 1,
    },
  },
]);



    const pendingPayments =
      await Payment.countDocuments({
        status: "pending",
      });




    const recentMembers = await User.find(alumniRoleFilter)
      .select(
        "firstName middleName lastName email role status yearSet chapter alumniId createdAt"
      )
      .populate(
        "yearSet",
        "year name"
      )
      .populate(
        "chapter",
        "name code"
      )
      .sort({
        createdAt: -1,
      })
      .limit(5)
      .lean();




    const recentPayments = await Payment.find()
      .populate(
        "user",
        "firstName middleName lastName email"
      )
      .populate({
        path: "obligationAssignment",
        select:
          "amountDue amountPaid status",
        populate: {
          path: "obligation",
          select: "name category year isActive",
        },
      })
      .sort({
        createdAt: -1,
      })
      .limit(5)
      .lean();




    return res.status(200).json({
      success: true,

      members: {
        total: totalMembers,
        active: activeMembers,
        pending: pendingMembers,
        suspended: suspendedMembers,
        monthlyRegistrations,
        pendingDuplicates,
      },

      finance: {
        totalObligations,
        totalCollected,
        yearlyCollected,
        totalOutstanding,
        pendingPayments,
      },

      charts: {
        collectionTrend,
        collectionByCategory
      },

      recentMembers,
      recentPayments,
    });

  } catch (error) {
    console.error(
      "Get admin dashboard error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to load admin dashboard.",
    });
  }
}


export const getAdminMembersController = async (req, res) => {
  try {

    const page = Math.max(
      Number(req.query.page) || 1,
      1
    );

    const limit = Math.min(
      Math.max(Number(req.query.limit) || 20, 1),
      100
    );

    const skip = (page - 1) * limit;


    const search = String(
      req.query.search || ""
    ).trim();

    const status = String(
      req.query.status || ""
    ).trim();


    const filter = {
      role: {
    $ne: "owner",
},
    };

    // ========================================
    // STATUS FILTER
    // ========================================

    if (status) {
      const allowedStatuses = [
        "pending",
        "active",
        "suspended",
        "inactive",
        "deactivated",
      ];

      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid member status.",
        });
      }

      filter.status = status;
    }

    // ========================================
    // SEARCH
    // ========================================

    if (search) {
      const regex = new RegExp(
        escapeRegex(search),
        "i"
      );

      // ----------------------------------------
      // SEARCH CHAPTER
      // ----------------------------------------

      const matchingChapters = await Chapter.find({
        $or: [
          { name: regex },
          { code: regex },
        ],
      })
        .select("_id")
        .lean();

      const chapterIds = matchingChapters.map(
        (chapter) => chapter._id
      );

      // ----------------------------------------
      // SEARCH YEAR SET
      // ----------------------------------------

      const yearSetSearch = {
        $or: [
          { name: regex },
        ],
      };

      // If search is a number, also search
      // the numeric YearSet.year field.
      const numericSearch = Number(search);

      if (!Number.isNaN(numericSearch)) {
        yearSetSearch.$or.push({
          year: numericSearch,
        });
      }

      const matchingYearSets = await YearSet.find(
        yearSetSearch
      )
        .select("_id")
        .lean();

      const yearSetIds = matchingYearSets.map(
        (yearSet) => yearSet._id
      );

      // ----------------------------------------
      // MEMBER SEARCH
      // ----------------------------------------

      filter.$or = [
        {
          firstName: regex,
        },
        {
          middleName: regex,
        },
        {
          lastName: regex,
        },
        {
          email: regex,
        },
        {
          alumniId: regex,
        },
      ];

      // Add chapter matches
      if (chapterIds.length > 0) {
        filter.$or.push({
          chapter: {
            $in: chapterIds,
          },
        });
      }

      // Add year set matches
      if (yearSetIds.length > 0) {
        filter.$or.push({
          yearSet: {
            $in: yearSetIds,
          },
        });
      }
    }

    // ========================================
    // FETCH MEMBERS
    // ========================================



    const [members, total] = await Promise.all([
      User.find(filter)
        .select(
          "firstName middleName lastName email phone enrollmentYear graduationYear alumniId status isEmailVerified role yearSet chapter createdAt updatedAt approvedBy approvedAt approvalAuthority"
        )
        .populate(
          "yearSet",
          "year name"
        )
        .populate(
          "chapter",
          "name code"
        )
        .populate(
          "approvedBy",
          "firstName middleName lastName alumniId role"
        )
        .sort({
          createdAt: -1,
        })
        .skip(skip)
        .limit(limit)
        .lean(),

      User.countDocuments(filter),
    ]);

    // ========================================
    // PAGINATION
    // ========================================

    const totalPages = Math.ceil(
      total / limit
    );

    // ========================================
    // RESPONSE
    // ========================================

    return res.status(200).json({
      success: true,
      members,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    });
  } catch (error) {
    console.error(
      "Get admin members error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Failed to load members.",
    });
  }
};





export const createAdminMemberController = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const {
      firstName,
      middleName,
      lastName,
      email,
      phone,
      enrollmentYear,
      graduationYear,
      chapter,
    } = req.body;



    if (
      !firstName?.trim() ||
      !lastName?.trim() ||
      !email?.trim() ||
      !enrollmentYear ||
      !graduationYear ||
      !chapter
    ) {
      return res.status(400).json({
        success: false,
        emailSent: false,
        message:
          "First name, last name, email, enrollment year, graduation year and chapter are required.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const enrollmentYearNumber = Number(enrollmentYear);
    const graduationYearNumber = Number(graduationYear);

    if (
      !Number.isInteger(enrollmentYearNumber) ||
      !Number.isInteger(graduationYearNumber) ||
      enrollmentYearNumber < 1900 ||
      graduationYearNumber < 1900 ||
      enrollmentYearNumber > graduationYearNumber
    ) {
      return res.status(400).json({
        success: false,
        emailSent: false,
        message:
          "Enrollment year and graduation year must be valid years.",
      });
    }



    const existingMember = await User.findOne({
      email: normalizedEmail,
    });

    if (existingMember) {
      return res.status(409).json({
        success: false,
        emailSent: false,
        message:
          "A member with this email address already exists.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(chapter)) {
      return res.status(400).json({
        success: false,
        emailSent: false,
        message: "Invalid chapter selected.",
      });
    }



    const [chapterDoc, yearSetDoc] = await Promise.all([
      Chapter.findById(chapter).select("_id code name"),

      YearSet.findOne({
        year: graduationYearNumber,
      }).select("_id year name"),
    ]);

    if (!chapterDoc) {
      return res.status(400).json({
        success: false,
        emailSent: false,
        message: "Selected chapter was not found.",
      });
    }

    if (!yearSetDoc) {
      return res.status(400).json({
        success: false,
        emailSent: false,
        message:
          `No year set was found for graduation year ${graduationYearNumber}.`,
      });
    }



    session.startTransaction();

    const alumniId = await generateAlumniId(
      yearSetDoc._id,
      chapterDoc._id,
      graduationYear,
      session
    );



    const [member] = await User.create(
      [
        {
          firstName: firstName.trim(),

          middleName:
            middleName?.trim() || undefined,

          lastName: lastName.trim(),

          email: normalizedEmail,

          phone:
            phone?.trim() || undefined,

          enrollmentYear:
            enrollmentYearNumber,

          graduationYear:
            graduationYearNumber,

          yearSet:
            yearSetDoc._id,

          chapter:
            chapterDoc._id,

          alumniId,


          password: undefined,

          role: "member",

          // Waiting for account activation.
          status: "pending",

          isEmailVerified: false,
        },
      ],
      {
        session,
      }
    );



    const obligationResult =
      await assignIndividualObligationsToUser(
        member._id,
        req.user?._id || null,
        session
      );











    const rawToken = crypto
      .randomBytes(32)
      .toString("hex");

    const hashedToken = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");

    const setupExpires = new Date(
      Date.now() + 72 * 60 * 60 * 1000
    );

    member.accountSetupToken = hashedToken;
    member.accountSetupExpires = setupExpires;

    await member.save({
      session,
    });

    // AUDIT ADMIN-CREATED MEMBER
    await createAuditLog({
      actor: req.user?._id || null,
      action: "member.admin_created",
      resource: "User",
      resourceId: member._id,
      targetUser: member._id,
      session,
      req,
      details: {
        alumniId,
        email: member.email,
        chapter: chapterDoc._id,
        yearSet: yearSetDoc._id,
        enrollmentYear: enrollmentYearNumber,
        graduationYear: graduationYearNumber,
        status: member.status,
        obligationsAssigned: obligationResult.assigned,
      },
    });

    await session.commitTransaction();


    const frontendUrl =
      process.env.FRONTEND_URL ||
      "http://localhost:5173";

    const activationLink =
      `${frontendUrl}/set-password?token=${rawToken}`;



    try {
      await sendEmail({
        to: normalizedEmail,

        subject: "Welcome to OlivetNOSA – Activate Your Account",

        html: `
      <div style="
        margin: 0;
        padding: 40px 16px;
        background-color: #f4f7fb;
        font-family: Arial, Helvetica, sans-serif;
        color: #333333;
      ">

        <div style="
          max-width: 620px;
          margin: 0 auto;
          background: #ffffff;
          border-radius: 12px;
          overflow: hidden;
          border: 1px solid #e3e8ef;
          box-shadow: 0 4px 16px rgba(18, 59, 109, 0.08);
        ">

          <!-- HEADER -->
          <div style="
            background: #123B6D;
            padding: 28px 30px;
            text-align: center;
          ">

            <div style="
              display: inline-block;
              width: 64px;
              height: 64px;
              background: #ffffff;
              border-radius: 50%;
              padding: 6px;
              box-sizing: border-box;
            ">
              <img
                src="https://res.cloudinary.com/bx4pnrek/image/upload/v1792582571/onw-gosa/website-content/ob1t3jspsuqz8wvxnkba.png"
                alt="Olivet Baptist High School Crest"
                width="52"
                height="52"
                style="
                  display: block;
                  width: 52px;
                  height: 52px;
                  object-fit: contain;
                  margin: 0 auto;
                "
              />
            </div>

            <h1 style="
              margin: 14px 0 4px;
              color: #ffffff;
              font-size: 24px;
              line-height: 1.3;
              font-weight: 700;
            ">
              OlivetNOSA
            </h1>

            <p style="
              margin: 0;
              color: #dbe8f5;
              font-size: 13px;
            ">
              National Old Students' Association
            </p>

          </div>


          <!-- CONTENT -->
          <div style="
            padding: 38px 36px;
          ">

            <p style="
              margin: 0 0 18px;
              font-size: 16px;
              line-height: 1.6;
              color: #333333;
            ">
              Dear <strong>${firstName}</strong>,
            </p>

            <p style="
              margin: 0 0 18px;
              font-size: 15px;
              line-height: 1.7;
              color: #555555;
            ">
              Welcome to <strong style="color: #123B6D;">OlivetNOSA</strong>.
              Your member account has been created successfully by the
              association administration.
            </p>

            <p style="
              margin: 0 0 24px;
              font-size: 15px;
              line-height: 1.7;
              color: #555555;
            ">
              To access your account and complete your registration,
              please activate your account by setting a secure password.
            </p>


            <!-- ALUMNI ID BOX -->
            <div style="
              margin: 26px 0;
              padding: 18px 20px;
              background: #f4f7fb;
              border-left: 4px solid #C9A227;
              border-radius: 6px;
            ">

              <p style="
                margin: 0 0 6px;
                font-size: 12px;
                font-weight: 700;
                color: #6b7280;
                text-transform: uppercase;
                letter-spacing: 0.5px;
              ">
                Your Alumni ID
              </p>

              <p style="
                margin: 0;
                font-size: 21px;
                font-weight: 700;
                color: #123B6D;
                letter-spacing: 0.5px;
              ">
                ${alumniId}
              </p>

            </div>


            <!-- CTA -->
            <div style="
              text-align: center;
              margin: 32px 0;
            ">

              <a
                href="${activationLink}"
                style="
                  display: inline-block;
                  background: #123B6D;
                  color: #ffffff;
                  text-decoration: none;
                  padding: 14px 30px;
                  border-radius: 7px;
                  font-size: 15px;
                  font-weight: 700;
                "
              >
                Activate My Account
              </a>

            </div>


            <!-- EXPIRY NOTICE -->
            <div style="
              margin: 28px 0;
              padding: 14px 16px;
              background: #fff9e8;
              border: 1px solid #f0dfaa;
              border-radius: 6px;
            ">

              <p style="
                margin: 0;
                font-size: 13px;
                line-height: 1.6;
                color: #6b5a20;
              ">
                <strong>Important:</strong>
                This activation link will expire in
                <strong>72 hours</strong>.
              </p>

            </div>


            <p style="
              margin: 24px 0 0;
              font-size: 14px;
              line-height: 1.7;
              color: #666666;
            ">
              If you did not expect this email or believe your account was
              created in error, please contact the OlivetNOSA administration.
            </p>

            <p style="
              margin: 30px 0 0;
              font-size: 14px;
              line-height: 1.6;
              color: #555555;
            ">
              Warm regards,<br />
              <strong style="color: #123B6D;">
                OlivetNOSA Administration
              </strong>
            </p>

          </div>


          <!-- FOOTER -->
          <div style="
            background: #0B294D;
            padding: 22px 30px;
            text-align: center;
          ">

            <p style="
              margin: 0 0 6px;
              color: #ffffff;
              font-size: 13px;
              font-weight: 700;
            ">
              OlivetNOSA
            </p>

            <p style="
              margin: 0;
              color: #b9c9da;
              font-size: 12px;
              line-height: 1.6;
            ">
              National Old Students' Association
            </p>

            <p style="
              margin: 10px 0 0;
              color: #8fa7bf;
              font-size: 11px;
            ">
              This is an automated account notification.
              Please do not reply directly to this email.
            </p>

          </div>

        </div>

      </div>
    `,
      });
    } catch (emailError) {
      console.error(
        "Admin member created but welcome email failed:",
        emailError
      );

      return res.status(201).json({
        success: true,
        emailSent: false,

        message:
          "Member was created successfully, but the activation email could not be sent.",

        member: {
          _id: member._id,
          firstName: member.firstName,
          lastName: member.lastName,
          email: member.email,
          alumniId: member.alumniId,
        },

        obligationsAssigned:
          obligationResult.assigned,
      });
    }



    return res.status(201).json({
      success: true,
      emailSent: true,

      message:
        "Member created successfully. An activation email has been sent.",

      member: {
        _id: member._id,

        firstName:
          member.firstName,

        middleName:
          member.middleName,

        lastName:
          member.lastName,

        email:
          member.email,

        phone:
          member.phone,

        enrollmentYear:
          member.enrollmentYear,

        graduationYear:
          member.graduationYear,

        alumniId:
          member.alumniId,

        status:
          member.status,

        isEmailVerified:
          member.isEmailVerified,

        yearSet:
          yearSetDoc,

        chapter:
          chapterDoc,
      },

      obligationsAssigned:
        obligationResult.assigned,
    });

  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }

    console.error(
      "Create admin member error:",
      error
    );

    return res.status(500).json({
      success: false,

      message:
        error.message ||
        "Failed to create member.",
    });

  } finally {
    await session.endSession();
  }
};










export const createAdminMemberWithoutEmailController = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const {
      firstName,
      middleName,
      lastName,
      phone,
      enrollmentYear,
      graduationYear,
      chapter,
    } = req.body;

    // ========================================
    // VALIDATION
    // ========================================

    if (
      !firstName?.trim() ||
      !lastName?.trim() ||
      !enrollmentYear ||
      !graduationYear ||
      !chapter
    ) {
      return res.status(400).json({
        success: false,
        message:
          "First name, last name, enrollment year, graduation year and chapter are required.",
      });
    }

    const enrollmentYearNumber = Number(enrollmentYear);
    const graduationYearNumber = Number(graduationYear);

    if (
      !Number.isInteger(enrollmentYearNumber) ||
      !Number.isInteger(graduationYearNumber) ||
      enrollmentYearNumber < 1900 ||
      graduationYearNumber < 1900 ||
      enrollmentYearNumber > graduationYearNumber
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide valid enrollment and graduation years.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(chapter)) {
      return res.status(400).json({
        success: false,
        message: "Invalid chapter selected.",
      });
    }

    // ========================================
    // VERIFY CHAPTER AND YEAR SET
    // ========================================

    const [chapterDoc, yearSetDoc] = await Promise.all([
      Chapter.findById(chapter).select("_id code name"),

      YearSet.findOne({
        year: graduationYearNumber,
      }).select("_id year name"),
    ]);

    if (!chapterDoc) {
      return res.status(400).json({
        success: false,
        message: "Selected chapter was not found.",
      });
    }

    if (!yearSetDoc) {
      return res.status(400).json({
        success: false,
        message:
          `No year set was found for graduation year ${graduationYearNumber}.`,
      });
    }

    // ========================================
    // GENERATE TEMPORARY PASSWORD
    // ========================================

    const temporaryPassword = crypto
      .randomBytes(12)
      .toString("hex");

    const hashedPassword = await bcrypt.hash(
      temporaryPassword,
      12
    );

    // ========================================
    // CREATE MEMBER
    // ========================================

    session.startTransaction();

    const alumniId = await generateAlumniId(
      yearSetDoc._id,
      chapterDoc._id,
      graduationYearNumber,
      session
    );



    const memberData = {
      firstName: firstName.trim(),
      middleName: middleName?.trim() || undefined,
      lastName: lastName.trim(),
      phone: phone?.trim() || undefined,
      enrollmentYear: enrollmentYearNumber,
      graduationYear: graduationYearNumber,
      yearSet: yearSetDoc._id,
      chapter: chapterDoc._id,
      alumniId,
      password: hashedPassword,
      role: "member",
      status: "active",
      isEmailVerified: false,
      mustChangePassword: true,
    };

    console.log("EMAIL FIELD CHECK:", {
      hasEmailProperty: Object.hasOwn(memberData, "email"),
      emailValue: memberData.email,
    });

    const [member] = await User.create(
      [memberData],
      { session }
    );

    // ========================================
    // ASSIGN INDIVIDUAL OBLIGATIONS
    // ========================================

    const obligationResult =
      await assignIndividualObligationsToUser(
        member._id,
        req.user?._id || null,
        session
      );

    // ========================================
    // AUDIT LOG
    // ========================================

    await createAuditLog({
      actor: req.user?._id || null,
      action: "member.admin_created_without_email",
      resource: "User",
      resourceId: member._id,
      targetUser: member._id,
      session,
      req,
      details: {
        alumniId,
        chapter: chapterDoc._id,
        yearSet: yearSetDoc._id,
        enrollmentYear: enrollmentYearNumber,
        graduationYear: graduationYearNumber,
        status: member.status,
        emailProvided: false,
        obligationsAssigned: obligationResult.assigned,
      },
    });

    await session.commitTransaction();

    // ========================================
    // RESPONSE
    // Return temporary password only once.
    // Never store it in plain text.
    // ========================================

    return res.status(201).json({
      success: true,
      message:
        "Member created successfully. Provide the temporary login details to the member.",

      member: {
        _id: member._id,
        firstName: member.firstName,
        middleName: member.middleName,
        lastName: member.lastName,
        phone: member.phone,
        enrollmentYear: member.enrollmentYear,
        graduationYear: member.graduationYear,
        alumniId: member.alumniId,
        status: member.status,
        isEmailVerified: member.isEmailVerified,
        mustChangePassword: member.mustChangePassword,
        yearSet: yearSetDoc,
        chapter: chapterDoc,
      },

      credentials: {
        alumniId: member.alumniId,
        temporaryPassword,
      },

      obligationsAssigned: obligationResult.assigned,
    });

  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }

    console.error(
      "Create member without email error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        error.message ||
        "Failed to create member without email.",
    });

  } finally {
    await session.endSession();
  }
};
