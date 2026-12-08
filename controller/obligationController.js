import mongoose from "mongoose";
import Obligation from "../models/Obligation.js";
import ObligationAssignment from "../models/ObligationAssignment.js";
import { getCurrentNosaYear } from "../utils/nosaYear.js";
import Payment from "../models/Payment.js";

import {
  assignIndividualObligationToMembers,
  assignCollectiveObligationToGroups,

} from "../services/obligationAssignmentService.js";

import YearSet from "../models/YearSet.js";
import Chapter from "../models/Chapter.js";
import { createAuditLog } from "../services/auditLog.service.js";
import { createNotification } from "../services/notificationService.js";
import { processObligationReminders } from "../services/obligationReminder.service.js";
import { processMembershipSuspensions } from "../services/membershipStatus.service.js";
import { queueObligationEmails } from "../services/obligationEmail.service.js";






// CREATE OBLIGATION
export const createObligation = async (req, res) => {
  try {
    const {
      name,
      description,
      category,
      amount,
      paymentPlans,
      year,
      dueDate,
      isOptional,
    } = req.body;
    // VALIDATION
    if (!name || !category || amount === undefined || !year) {
      return res.status(400).json({
        success: false,
        message: "Name, category, amount and year are required.",
      });
    }

    if (amount < 0) {
      return res.status(400).json({
        success: false,
        message: "Amount cannot be negative.",
      });
    }

    if (paymentPlans?.length) {
      for (const plan of paymentPlans) {
        if (!plan.frequency || plan.amount === undefined) {
          return res.status(400).json({
            success: false,
            message:
              "Each payment plan must have a frequency and amount.",
          });
        }

        if (plan.amount < 0) {
          return res.status(400).json({
            success: false,
            message: "Payment plan amount cannot be negative.",
          });
        }
      }
    }

    // CREATE OBLIGATION
    const obligation = await Obligation.create({
      name,
      description,
      category,
      amount,
      paymentPlans: paymentPlans || [],
      year,
      dueDate: dueDate || null,
      isOptional: isOptional === true,
      createdBy: req.user._id,
    });

    // ASSIGN OBLIGATION TO THE APPROPRIATE RECIPIENTS
    let obligationsAssigned = 0;

    if (category === "individual") {
      const result = await assignIndividualObligationToMembers(
        obligation._id,
        req.user._id
      );

      obligationsAssigned = result.assigned;
    } else if (category === "yearSet" || category === "chapter") {
      const result = await assignCollectiveObligationToGroups(
        obligation._id,
        req.user._id
      );

      obligationsAssigned = result.assigned;
    }

    // ========================================
    // NOTIFY THE APPROPRIATE RECIPIENTS
    // ========================================

    try {
      if (category === "individual") {
        const assignments = await ObligationAssignment.find({
          obligation: obligation._id,
          user: { $exists: true, $ne: null },
        })
          .select("user")
          .lean();

        // IN-APP NOTIFICATIONS
        await Promise.allSettled(
          assignments
            .filter((assignment) => assignment.user)
            .map((assignment) =>
              createNotification({
                userId: assignment.user,
                type: "obligation",
                title: "New Payment Obligation",
                message: `A new payment obligation, ${obligation.name}, of ₦${Number(
                  obligation.amount
                ).toLocaleString()} has been added to your account. Please review the obligation details.`,
                link: "/portal/member/dashboard/my-obligation",
              })
            )
        );

      } else if (category === "yearSet" || category === "chapter") {
        const ownerField =
          category === "yearSet" ? "yearSet" : "chapter";

        const GroupModel =
          category === "yearSet" ? YearSet : Chapter;

        const assignments = await ObligationAssignment.find({
          obligation: obligation._id,
          [ownerField]: { $exists: true, $ne: null },
        })
          .select(ownerField)
          .lean();

        const groupIds = [
          ...new Set(
            assignments
              .map((assignment) =>
                assignment[ownerField]?.toString()
              )
              .filter(Boolean)
          ),
        ];

        const groups = await GroupModel.find({
          _id: { $in: groupIds },
          isActive: true,
          leader: { $exists: true, $ne: null },
        })
          .select("leader")
          .lean();

        const leaderIds = [
          ...new Set(
            groups
              .map((group) => group.leader?.toString())
              .filter(Boolean)
          ),
        ];

        // IN-APP NOTIFICATIONS
        await Promise.allSettled(
          leaderIds.map((userId) =>
            createNotification({
              userId,
              type: "obligation",
              title: "New Payment Obligation",
              message: `A new ${category === "yearSet" ? "Year Set" : "Chapter"
                } payment obligation, ${obligation.name}, of ₦${Number(
                  obligation.amount
                ).toLocaleString()} has been added. Please review your group's obligation details.`,
              link: "/portal/member/dashboard/my-obligation",
            })
          )
        );
      }

      // EMAIL NOTIFICATIONS THROUGH THE QUEUE
      const emailQueueResult = await queueObligationEmails(obligation);

      

    } catch (notificationError) {
      console.error(
        "Obligation creation notification error:",
        notificationError
      );
    }
    // ========================================
    // AUDIT LOG
    // ========================================

    await createAuditLog({
      actor: req.user._id,
      action: "obligation.created",
      resource: "Obligation",
      resourceId: obligation._id,
      details: {
        name: obligation.name,
        description: obligation.description,
        category: obligation.category,
        amount: obligation.amount,
        paymentPlans: obligation.paymentPlans,
        year: obligation.year,
        dueDate: obligation.dueDate,
        obligationsAssigned,
      },
      req,
    });

    return res.status(201).json({
      success: true,
      message: "Obligation created successfully.",
      obligation,
      obligationsAssigned,
    });
  } catch (error) {
    console.error("Create obligation error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to create obligation.",
    });
  }
};


// GET ALL OBLIGATIONS
export const getObligations = async (req, res) => {
  try {
    const { category, year, isActive } = req.query;

    const filter = {};

    if (category) filter.category = category;
    if (year) filter.year = Number(year);
    if (isActive !== undefined) {
      filter.isActive = isActive === "true";
    }

    const obligations = await Obligation.find(filter)
      .populate("createdBy", "firstName lastName email")
      .sort({ year: -1, createdAt: -1 });


      

    return res.status(200).json({
      success: true,
      count: obligations.length,
      obligations,
    });
  } catch (error) {
    console.error("Get obligations error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch obligations.",
    });
  }
};



// get single obligation 
export const getObligation = async (req, res) => {
  try {
    const { id } = req.params;

    const obligation = await Obligation.findById(id).populate(
      "createdBy",
      "firstName lastName email"
    );

    if (!obligation) {
      return res.status(404).json({
        success: false,
        message: "Obligation not found.",
      });
    }

    return res.status(200).json({
      success: true,
      obligation,
    });
  } catch (error) {
    console.error("Get obligation error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch obligation.",
    });
  }
};



export const updateObligation = async (req, res) => {
  try {
    const { id } = req.params;

    const allowedFields = [
      "name",
      "description",
      "category",
      "amount",
      "paymentPlans",
      "year",
      "dueDate",
      "isOptional",
    ];

    const updates = {};

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    // ========================================
    // VALIDATE UPDATE FIELDS
    // ========================================

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid fields were provided for update.",
      });
    }

    // ========================================
    // VALIDATE AMOUNT
    // ========================================

    if (
      updates.amount !== undefined &&
      updates.amount < 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Amount cannot be negative.",
      });
    }

    // ========================================
    // VALIDATE PAYMENT PLANS
    // ========================================

    if (updates.paymentPlans?.length) {
      for (const plan of updates.paymentPlans) {
        if (
          !plan.frequency ||
          plan.amount === undefined
        ) {
          return res.status(400).json({
            success: false,
            message:
              "Each payment plan must have a frequency and amount.",
          });
        }

        if (plan.amount < 0) {
          return res.status(400).json({
            success: false,
            message:
              "Payment plan amount cannot be negative.",
          });
        }
      }
    }

    // ========================================
    // FIND OBLIGATION
    // ========================================

    const obligation = await Obligation.findById(id);

    if (!obligation) {
      return res.status(404).json({
        success: false,
        message: "Obligation not found.",
      });
    }

    // ========================================
    // CAPTURE BEFORE STATE FOR AUDIT
    // ========================================

    const before = {
      name: obligation.name,
      description: obligation.description,
      category: obligation.category,
      amount: obligation.amount,
      paymentPlans: obligation.paymentPlans,
      year: obligation.year,
      dueDate: obligation.dueDate,
      isOptional: obligation.isOptional,
      isActive: obligation.isActive,
    };

    // ========================================
    // UPDATE OBLIGATION
    // ========================================

    Object.assign(obligation, updates);

    await obligation.save();

    // ========================================
    // SYNC ASSIGNMENT DUE DATES
    // ========================================
    // If the obligation due date changes,
    // update the due date on all existing
    // member assignments for this obligation.

    if (updates.dueDate !== undefined) {
      await ObligationAssignment.updateMany(
        {
          obligation: obligation._id,
        },
        {
          $set: {
            dueDate: obligation.dueDate,
          },
        }
      );
    }

    // ========================================
    // NOTIFY ASSIGNED MEMBERS
    // ========================================

    if (Object.keys(updates).length > 0) {
      try {
        const assignments = await ObligationAssignment.find({
          obligation: obligation._id,
        }).select("user");

        if (assignments.length > 0) {
          await Promise.all(
            assignments.map((assignment) =>
              createNotification({
                userId: assignment.user,
                type: "obligation",
                title: "Payment Obligation Updated",
                message: `The ${obligation.name} payment obligation has been updated. Please review the latest obligation details.`,
                link: "/portal/member/dashboard/my-obligation",
              })
            )
          );
        }
      } catch (notificationError) {
        console.error(
          "Obligation update notification error:",
          notificationError
        );
      }
    }

    // ========================================
    // AUDIT LOG
    // ========================================

    await createAuditLog({
      actor: req.user._id,
      action: "obligation.updated",
      resource: "Obligation",
      resourceId: obligation._id,
      details: {
        before,
        after: {
          name: obligation.name,
          description: obligation.description,
          category: obligation.category,
          amount: obligation.amount,
          paymentPlans: obligation.paymentPlans,
          year: obligation.year,
          dueDate: obligation.dueDate,
          isOptional: obligation.isOptional,
          isActive: obligation.isActive,
        },
      },
      req,
    });

    // ========================================
    // RESPONSE
    // ========================================

    return res.status(200).json({
      success: true,
      message: "Obligation updated successfully.",
      obligation,
    });
  } catch (error) {
    console.error("Update obligation error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update obligation.",
    });
  }
};



export const toggleObligationStatus = async (req, res) => {
  try {
    const { id } = req.params;

    const obligation = await Obligation.findById(id);

    if (!obligation) {
      return res.status(404).json({
        success: false,
        message: "Obligation not found.",
      });
    }

    const previousStatus = obligation.isActive;

    obligation.isActive = !obligation.isActive;

    await obligation.save();

    // AUDIT STATUS CHANGE
    await createAuditLog({
      actor: req.user._id,
      action: obligation.isActive
        ? "obligation.activated"
        : "obligation.deactivated",
      resource: "Obligation",
      resourceId: obligation._id,
      req,
      details: {
        name: obligation.name,
        previousStatus,
        newStatus: obligation.isActive,
      },
    });


    // NOTIFY ASSIGNED MEMBERS AND GROUP LEADERS
    try {
      const ownerField =
        obligation.category === "yearSet"
          ? "yearSet"
          : obligation.category === "chapter"
            ? "chapter"
            : null;

      const title = obligation.isActive
        ? "Payment Obligation Activated"
        : "Payment Obligation Deactivated";

      const message = obligation.isActive
        ? `The ${obligation.name} payment obligation is now active. Please review your obligation details.`
        : `The ${obligation.name} payment obligation has been deactivated. Please review your obligation details for the latest status.`;

      if (!ownerField) {
        // Individual obligation: notify assigned members.
        const assignments = await ObligationAssignment.find({
          obligation: obligation._id,
          user: { $exists: true, $ne: null },
        }).select("user");

        const userIds = [
          ...new Set(
            assignments
              .map((assignment) => assignment.user?.toString())
              .filter(Boolean)
          ),
        ];

        await Promise.all(
          userIds.map((userId) =>
            createNotification({
              userId,
              type: "obligation",
              title,
              message,
              link: "/portal/member/dashboard/my-obligation",
            })
          )
        );
      } else {
        // Collective obligation: notify current group leaders.
        const GroupModel =
          ownerField === "yearSet" ? YearSet : Chapter;

        const assignments = await ObligationAssignment.find({
          obligation: obligation._id,
          [ownerField]: { $exists: true, $ne: null },
        })
          .select(ownerField)
          .lean();

        const groupIds = [
          ...new Set(
            assignments
              .map((assignment) => assignment[ownerField]?.toString())
              .filter(Boolean)
          ),
        ];

        const groups = await GroupModel.find({
          _id: { $in: groupIds },
          isActive: true,
          leader: { $exists: true, $ne: null },
        })
          .select("leader")
          .lean();

        const leaderIds = [
          ...new Set(
            groups
              .map((group) => group.leader?.toString())
              .filter(Boolean)
          ),
        ];

        await Promise.all(
          leaderIds.map((userId) =>
            createNotification({
              userId,
              type: "obligation",
              title,
              message,
              link: "/portal/member/dashboard/my-obligation",
            })
          )
        );
      }
    } catch (notificationError) {
      console.error(
        "Obligation status notification error:",
        notificationError
      );
    }

    return res.status(200).json({
      success: true,
      message: obligation.isActive
        ? "Obligation activated successfully."
        : "Obligation deactivated successfully.",
      obligation,
    });
  } catch (error) {
    console.error("Toggle obligation status error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update obligation status.",
    });
  }
};






export const runDailyMembershipJob = async (req, res) => {
  try {
    const secret = req.headers["x-internal-secret"];

    if (
      !secret ||
      !process.env.INTERNAL_PAYMENT_SECRET ||
      secret !== process.env.INTERNAL_PAYMENT_SECRET
    ) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized.",
      });
    }

    const reminderResult = await processObligationReminders();
    const suspensionResult = await processMembershipSuspensions();

    await createAuditLog({
      actor: null,
      action: "membership.daily_job_completed",
      resource: "MembershipJob",
      req,
      details: {
        reminders: reminderResult,
        suspensions: suspensionResult,
        completedAt: new Date(),
      },
    });

    return res.status(200).json({
      success: true,
      reminders: reminderResult,
      suspensions: suspensionResult,
    });
  } catch (error) {
    console.error("Daily membership job error:", error);

    return res.status(500).json({
      success: false,
      message: "Daily membership job failed.",
    });
  }
};










export const deleteInactiveObligation = async (req, res) => {
    const session = await mongoose.startSession();

    try {


       const obligationId = req.params.id;

        // ========================================
        // VALIDATE OBLIGATION ID
        // ========================================

        if (!mongoose.Types.ObjectId.isValid(obligationId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid obligation ID.",
            });
        }

        let result = null;

        await session.withTransaction(async () => {

            // ========================================
            // FIND OBLIGATION
            // ========================================

            const obligation = await Obligation.findById(obligationId)
                .session(session);

            if (!obligation) {
                const error = new Error("Obligation not found.");
                error.statusCode = 404;
                throw error;
            }

            // ========================================
            // ONLY INACTIVE OBLIGATIONS CAN BE DELETED
            // ========================================

            if (obligation.isActive) {
                const error = new Error(
                    "Only inactive obligations can be deleted."
                );
                error.statusCode = 400;
                throw error;
            }

            // ========================================
            // FIND ALL ASSIGNMENTS
            // ========================================

            const assignments = await ObligationAssignment.find({
                obligation: obligation._id,
            })
                .select("_id amountPaid")
                .session(session);

            const assignmentIds = assignments.map(
                (assignment) => assignment._id
            );

            // ========================================
            // CHECK ASSIGNMENT PAYMENT HISTORY
            // ========================================

            const hasPaidAssignment = assignments.some(
                (assignment) => assignment.amountPaid > 0
            );

            if (hasPaidAssignment) {
                const error = new Error(
                    "This obligation cannot be deleted because its assignments contain payment history."
                );
                error.statusCode = 400;
                throw error;
            }

            // ========================================
            // CHECK PAYMENT RECORDS
            // ========================================

            const existingPayment = await Payment.findOne({
                $or: [
                    {
                        obligationAssignment: {
                            $in: assignmentIds,
                        },
                    },
                    {
                        "allocations.obligationAssignment": {
                            $in: assignmentIds,
                        },
                    },
                ],
            })
                .select("_id status")
                .session(session);

            if (existingPayment) {
                const error = new Error(
                    "This obligation cannot be deleted because payment records are associated with it."
                );
                error.statusCode = 400;
                throw error;
            }

            // ========================================
            // DELETE EMPTY ASSIGNMENTS
            // ========================================

            const deletedAssignments =
                await ObligationAssignment.deleteMany(
                    { obligation: obligation._id },
                    { session }
                );

            // ========================================
            // DELETE OBLIGATION
            // ========================================

            await Obligation.deleteOne(
                { _id: obligation._id },
                { session }
            );

            // ========================================
// AUDIT LOG
// ========================================

await createAuditLog({
    actor: req.user._id,
    action: "obligation.deleted",
    resource: "Obligation",
    resourceId: obligation._id,
    details: {
        name: obligation.name,
        category: obligation.category,
        amount: obligation.amount,
        year: obligation.year,
        deletedAssignments: deletedAssignments.deletedCount,
        reason: "Inactive obligation with no payment history.",
    },
    req,
});

            result = {
                obligationId: obligation._id,
                category: obligation.category,
                deletedAssignments: deletedAssignments.deletedCount,
            };
        });

        return res.status(200).json({
            success: true,
            message: "Inactive obligation deleted successfully.",
            data: result,
        });

    } catch (error) {
        console.error("Delete inactive obligation error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message:
                error.message || "Failed to delete inactive obligation.",
        });

    } finally {
        await session.endSession();
    }
};
