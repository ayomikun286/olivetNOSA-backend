
import mongoose from "mongoose";
import YearSet from "../../models/YearSet.js";
import User from "../../models/User.js";
import ObligationAssignment from "../../models/ObligationAssignment.js";
import Payment from "../../models/Payment.js";
import { updateMemberFinancialStatus } from "../../services/memberFinancialStatus.service.js";
import { createAuditLog } from "../../services/auditLog.service.js";
import Obligation from "../../models/Obligation.js";
const escapeRegex = (value) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

import { getCurrentNosaYear } from "../../utils/nosaYear.js";




// individual ///


export const getTreasurerMembers = async (req, res) => {
    try {
        const currentYear = getCurrentNosaYear();

        // ========================================
        // NOSA YEAR DATE BOUNDARIES
        // November - October
        // ========================================

        const startOfCurrentNosaYear = new Date(
            `${currentYear - 1}-11-01T00:00:00+01:00`
        );

        const startOfPreviousNosaYear = new Date(
            `${currentYear - 2}-11-01T00:00:00+01:00`
        );

        const startOfNextNosaYear = new Date(
            `${currentYear}-11-01T00:00:00+01:00`
        );

        const page = Math.max(Number(req.query.page) || 1, 1);

        const limit = Math.min(
            Math.max(Number(req.query.limit) || 20, 1),
            100
        );



        const skip = (page - 1) * limit;

        const search = String(req.query.search || "").trim();

        const financialStatus = String(
            req.query.financialStatus || ""
        ).trim();

        // ========================================
        // ACTIVE USERS
        // Exclude owner, include all other roles.
        // ========================================

        const activeUserFilter = {
            role: { $nin: ["owner"] },
            status: "active",
        };

        const filter = { ...activeUserFilter };

        // ========================================
        // FINANCIAL STATUS FILTER
        // ========================================

        const allowedFinancialStatuses = [
            "financial",
            "non_financial",
        ];

        if (financialStatus) {
            if (!allowedFinancialStatuses.includes(financialStatus)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid financial status.",
                });
            }

            filter.financialStatus = financialStatus;
        }

        // ========================================
        // MEMBER SEARCH
        // ========================================

        if (search) {
            const regex = new RegExp(escapeRegex(search), "i");

            filter.$or = [
                { firstName: regex },
                { middleName: regex },
                { lastName: regex },
                { email: regex },
                { alumniId: regex },
                { phone: regex },
            ];
        }

        // ========================================
        // MAIN QUERIES
        // ========================================

        const [
            members,
            total,
            totalMembers,
            nonFinancialMembersCount,
            totalCollectedResult,
            outstandingResult,
        ] = await Promise.all([

            // ========================================
            // PAGINATED MEMBERS
            // ========================================

            User.find(filter)
                .select(
                    "firstName middleName lastName email phone alumniId enrollmentYear graduationYear status financialStatus yearSet chapter createdAt"
                )
                .populate("yearSet", "year name")
                .populate("chapter", "name code")
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),

            User.countDocuments(filter),

            // All active non-owner users.
            User.countDocuments(activeUserFilter),

            // All active non-owner non-financial users.
            User.countDocuments({
                ...activeUserFilter,
                financialStatus: "non_financial",
            }),

            // ========================================
            // DASHBOARD TOTAL COLLECTED
            // Current NOSA year only.
            // Successful individual payments.
            // Active and inactive obligations count.
            // Count payment amount only once.
            // ========================================

            Payment.aggregate([
                {
                    $match: {
                        status: "successful",
                        user: { $ne: null },
                        paidAt: {
                            $gte: startOfCurrentNosaYear,
                            $lt: startOfNextNosaYear,
                        },
                    },
                },
                {
                    $set: {
                        assignmentIds: {
                            $setUnion: [
                                {
                                    $cond: [
                                        {
                                            $ne: [
                                                "$obligationAssignment",
                                                null,
                                            ],
                                        },
                                        ["$obligationAssignment"],
                                        [],
                                    ],
                                },
                                {
                                    $map: {
                                        input: {
                                            $ifNull: [
                                                "$allocations",
                                                [],
                                            ],
                                        },
                                        as: "allocation",
                                        in: "$$allocation.obligationAssignment",
                                    },
                                },
                            ],
                        },
                    },
                },
                {
                    $lookup: {
                        from: ObligationAssignment.collection.name,
                        let: {
                            assignmentIds: "$assignmentIds",
                        },
                        pipeline: [
                            {
                                $match: {
                                    $expr: {
                                        $in: [
                                            "$_id",
                                            "$$assignmentIds",
                                        ],
                                    },
                                },
                            },
                            {
                                $lookup: {
                                    from: Obligation.collection.name,
                                    localField: "obligation",
                                    foreignField: "_id",
                                    as: "obligationDetails",
                                },
                            },
                            {
                                $match: {
                                    "obligationDetails.category": "individual",
                                },
                            },
                            {
                                $limit: 1,
                            },
                        ],
                        as: "individualAssignments",
                    },
                },
                {
                    $match: {
                        "individualAssignments.0": {
                            $exists: true,
                        },
                    },
                },
                {
                    $group: {
                        _id: null,
                        totalCollected: {
                            $sum: "$amount",
                        },
                    },
                },
                {
                    $project: {
                        _id: 0,
                        totalCollected: 1,
                    },
                },
            ]),

            // ========================================
            // DASHBOARD OUTSTANDING BALANCE
            // Previous + current NOSA years.
            // Active individual obligations only.
            // Exclude inactive obligations.
            // ========================================

            ObligationAssignment.aggregate([
                {
                    $lookup: {
                        from: User.collection.name,
                        localField: "user",
                        foreignField: "_id",
                        as: "treasurerUser",
                    },
                },
                {
                    $unwind: "$treasurerUser",
                },
                {
                    $match: {
                        "treasurerUser.role": {
                            $nin: ["owner"],
                        },
                        "treasurerUser.status": "active",
                    },
                },
                {
                    $lookup: {
                        from: Obligation.collection.name,
                        localField: "obligation",
                        foreignField: "_id",
                        as: "obligationDetails",
                    },
                },
                {
                    $unwind: "$obligationDetails",
                },
                {
                    $match: {
                        "obligationDetails.category": "individual",
                        "obligationDetails.isActive": true,
                        "obligationDetails.year": {
                            $in: [
                                currentYear - 1,
                                currentYear,
                            ],
                        },
                    },
                },
                {
                    $group: {
                        _id: null,
                        outstandingBalance: {
                            $sum: {
                                $max: [
                                    0,
                                    {
                                        $subtract: [
                                            {
                                                $ifNull: [
                                                    "$amountDue",
                                                    0,
                                                ],
                                            },
                                            {
                                                $ifNull: [
                                                    "$amountPaid",
                                                    0,
                                                ],
                                            },
                                        ],
                                    },
                                ],
                            },
                        },
                    },
                },
                {
                    $project: {
                        _id: 0,
                        outstandingBalance: 1,
                    },
                },
            ]),
        ]);

        // ========================================
        // MEMBER TABLE FINANCIAL SUMMARIES
        // ========================================

        const memberIds = members.map((member) => member._id);

        let paidSummaries = [];
        let obligationSummaries = [];

        if (memberIds.length) {
            [
                paidSummaries,
                obligationSummaries,
            ] = await Promise.all([

                // ========================================
                // TOTAL PAID PER MEMBER
                // Previous + current NOSA years.
                // Successful individual payments only.
                // Includes inactive obligations.
                // Counts each payment once.
                // ========================================

                Payment.aggregate([
                    {
                        $match: {
                            status: "successful",
                            user: { $in: memberIds },
                            paidAt: {
                                $gte: startOfPreviousNosaYear,
                                $lt: startOfNextNosaYear,
                            },
                        },
                    },
                    {
                        $set: {
                            assignmentIds: {
                                $setUnion: [
                                    {
                                        $cond: [
                                            {
                                                $ne: [
                                                    "$obligationAssignment",
                                                    null,
                                                ],
                                            },
                                            ["$obligationAssignment"],
                                            [],
                                        ],
                                    },
                                    {
                                        $map: {
                                            input: {
                                                $ifNull: [
                                                    "$allocations",
                                                    [],
                                                ],
                                            },
                                            as: "allocation",
                                            in: "$$allocation.obligationAssignment",
                                        },
                                    },
                                ],
                            },
                        },
                    },
                    {
                        $lookup: {
                            from: ObligationAssignment.collection.name,
                            let: {
                                assignmentIds: "$assignmentIds",
                            },
                            pipeline: [
                                {
                                    $match: {
                                        $expr: {
                                            $in: [
                                                "$_id",
                                                "$$assignmentIds",
                                            ],
                                        },
                                    },
                                },
                                {
                                    $lookup: {
                                        from: Obligation.collection.name,
                                        localField: "obligation",
                                        foreignField: "_id",
                                        as: "obligationDetails",
                                    },
                                },
                                {
                                    $match: {
                                        "obligationDetails.category": "individual",
                                    },
                                },
                                {
                                    $limit: 1,
                                },
                            ],
                            as: "individualAssignments",
                        },
                    },
                    {
                        $match: {
                            "individualAssignments.0": {
                                $exists: true,
                            },
                        },
                    },
                    {
                        $group: {
                            _id: "$user",
                            totalPaid: {
                                $sum: "$amount",
                            },
                        },
                    },
                ]),

                // ========================================
                // OBLIGATIONS PER MEMBER
                // Previous + current NOSA years.
                // Active individual obligations only.
                // ========================================

                ObligationAssignment.aggregate([
                    {
                        $match: {
                            user: { $in: memberIds },
                        },
                    },
                    {
                        $lookup: {
                            from: Obligation.collection.name,
                            localField: "obligation",
                            foreignField: "_id",
                            as: "obligationDetails",
                        },
                    },
                    {
                        $unwind: "$obligationDetails",
                    },
                    {
                        $match: {
                            "obligationDetails.category": "individual",
                            "obligationDetails.isActive": true,
                            "obligationDetails.year": {
                                $in: [
                                    currentYear - 1,
                                    currentYear,
                                ],
                            },
                        },
                    },
                    {
                        $group: {
                            _id: "$user",

                            totalAssignments: {
                                $sum: 1,
                            },

                            totalDue: {
                                $sum: {
                                    $ifNull: ["$amountDue", 0],
                                },
                            },

                            outstandingBalance: {
                                $sum: {
                                    $max: [
                                        0,
                                        {
                                            $subtract: [
                                                {
                                                    $ifNull: [
                                                        "$amountDue",
                                                        0,
                                                    ],
                                                },
                                                {
                                                    $ifNull: [
                                                        "$amountPaid",
                                                        0,
                                                    ],
                                                },
                                            ],
                                        },
                                    ],
                                },
                            },
                        },
                    },
                ]),
            ]);
        }

        // ========================================
        // MAP PAYMENT TOTALS
        // ========================================

        const paidMap = new Map(
            paidSummaries.map((summary) => [
                summary._id.toString(),
                summary.totalPaid,
            ])
        );

        // ========================================
        // MAP ACTIVE OBLIGATION TOTALS
        // ========================================

        const obligationMap = new Map(
            obligationSummaries.map((summary) => [
                summary._id.toString(),
                summary,
            ])
        );

        // ========================================
        // COMBINE MEMBER SUMMARIES
        // ========================================

        const summaryMap = new Map();

        for (const member of members) {
            const memberId = member._id.toString();

            const obligationSummary = obligationMap.get(memberId);

            summaryMap.set(memberId, {
                totalAssignments:
                    obligationSummary?.totalAssignments || 0,

                totalDue:
                    obligationSummary?.totalDue || 0,

                totalPaid:
                    paidMap.get(memberId) || 0,

                outstandingBalance:
                    obligationSummary?.outstandingBalance || 0,
            });
        }

        // ========================================
        // FORMAT MEMBERS
        // Preserve existing API response structure.
        // ========================================

        const formattedMembers = members.map((member) => {
            const summary = summaryMap.get(member._id.toString());

            return {
                ...member,

                financialSummary: {
                    totalAssignments: summary?.totalAssignments || 0,

                    totalDue: summary?.totalDue || 0,

                    totalPaid: summary?.totalPaid || 0,

                    outstandingBalance:
                        summary?.outstandingBalance || 0,

                    paidAssignments: 0,
                    partialAssignments: 0,
                    pendingAssignments: 0,
                    overdueAssignments: 0,
                },
            };
        });

        // ========================================
        // DASHBOARD TOTALS
        // ========================================

        const totalCollected =
            totalCollectedResult[0]?.totalCollected || 0;

        const outstandingBalance =
            outstandingResult[0]?.outstandingBalance || 0;

        // ========================================
        // RESPONSE
        // ========================================

        return res.status(200).json({
            success: true,

            members: formattedMembers,

            dashboardSummary: {
                totalMembers,
                totalCollected,
                outstandingBalance,
                nonFinancialMembersCount,
            },

            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        });

    } catch (error) {
        console.error("Get treasurer members error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to load Treasurer members.",
        });
    }
};




export const getTreasurerMemberDetails = async (req, res) => {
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
            role: { $nin: ["owner"] },
            status: "active",
        })
            .select(
                "firstName middleName lastName email phone alumniId enrollmentYear graduationYear yearSet chapter status financialStatus"
            )
            .populate("yearSet", "year name")
            .populate("chapter", "name code");

        if (!member) {
            return res.status(404).json({
                success: false,
                message: "Member not found.",
            });
        }

        // ========================================
        // NOSA YEAR RANGE: PREVIOUS + CURRENT
        // ========================================

        const currentYear = getCurrentNosaYear();

        const startOfPreviousNosaYear = new Date(
            `${currentYear - 2}-11-01T00:00:00+01:00`
        );

        const startOfNextNosaYear = new Date(
            `${currentYear}-11-01T00:00:00+01:00`
        );

        // ========================================
        // ALL MEMBER ASSIGNMENTS
        // Keep inactive assignments for history.
        // ========================================

        const assignments = await ObligationAssignment.find({
            user: userId,
        })
            .populate({
                path: "obligation",
                select:
                    "name description category amount year dueDate isOptional isActive",
            })
            .sort({ createdAt: -1 });

        // ========================================
        // IDENTIFY INDIVIDUAL ASSIGNMENTS
        // WITHIN PREVIOUS + CURRENT NOSA YEARS
        // ========================================

        const reportingAssignments = assignments.filter((item) => {
            const obligation = item.obligation;

            if (!obligation) return false;

            return (
                obligation.category === "individual" &&
                obligation.year >= currentYear - 1 &&
                obligation.year <= currentYear
            );
        });

        // Only active obligations contribute to
        // current outstanding and assignment count.

        const activeAssignments = reportingAssignments.filter(
            (item) => item.obligation.isActive === true
        );

        // Inactive assignments remain available
        // for historical display.

        const inactiveAssignments = assignments.filter(
            (item) => item.obligation?.isActive === false
        );

        // ========================================
        // PAYMENT HISTORY
        // Return ALL statuses for the drawer.
        // ========================================

        const payments = await Payment.find({
            user: userId,
        })
            .populate({
                path: "obligationAssignment",
                populate: {
                    path: "obligation",
                    select:
                        "name category year dueDate isActive",
                },
            })
            .populate({
                path: "allocations.obligationAssignment",
                populate: {
                    path: "obligation",
                    select:
                        "name category year dueDate isActive",
                },
            })
            .sort({ createdAt: -1 });

        // ========================================
        // SUCCESSFUL INDIVIDUAL PAYMENTS
        // Count each Payment document ONCE.
        // ========================================

        const reportingAssignmentIds = new Set(
            reportingAssignments.map((item) => String(item._id))
        );

        const successfulIndividualPayments = payments.filter((payment) => {
            if (payment.status !== "successful") return false;

            if (
                !payment.paidAt ||
                payment.paidAt < startOfPreviousNosaYear ||
                payment.paidAt >= startOfNextNosaYear
            ) {
                return false;
            }

            const linkedAssignmentIds = new Set();

            if (payment.obligationAssignment) {
                linkedAssignmentIds.add(
                    String(
                        payment.obligationAssignment._id ||
                        payment.obligationAssignment
                    )
                );
            }

            for (const allocation of payment.allocations || []) {
                if (allocation.obligationAssignment) {
                    linkedAssignmentIds.add(
                        String(
                            allocation.obligationAssignment._id ||
                            allocation.obligationAssignment
                        )
                    );
                }
            }

            return [...linkedAssignmentIds].some((id) =>
                reportingAssignmentIds.has(id)
            );
        });

        const totalPaid = successfulIndividualPayments.reduce(
            (sum, payment) => sum + (payment.amount || 0),
            0
        );

        // ========================================
        // ACTIVE OBLIGATION FINANCIAL SUMMARY
        // ========================================

        const totalDue = activeAssignments.reduce(
            (sum, item) => sum + (item.amountDue || 0),
            0
        );

        const outstandingBalance = activeAssignments.reduce(
            (sum, item) =>
                sum +
                Math.max(
                    0,
                    (item.amountDue || 0) - (item.amountPaid || 0)
                ),
            0
        );

        const financialSummary = {
            reportingYears: [
                currentYear - 1,
                currentYear,
            ],

            totalAssignments: activeAssignments.length,

            totalDue,

            totalPaid,

            outstandingBalance,

            paidAssignments: activeAssignments.filter(
                (item) => item.status === "paid"
            ).length,

            partialAssignments: activeAssignments.filter(
                (item) => item.status === "partial"
            ).length,

            pendingAssignments: activeAssignments.filter(
                (item) => item.status === "pending"
            ).length,

            overdueAssignments: activeAssignments.filter(
                (item) => item.status === "overdue"
            ).length,

            inactiveAssignments: inactiveAssignments.length,
        };

        // ========================================
        // RESPONSE
        // ========================================

        return res.status(200).json({
            success: true,

            member,

            financialSummary,

            // All records are returned.
            // Frontend can separate active and inactive.
            assignments,

            payments,
        });

    } catch (error) {
        console.error(
            "Get Treasurer Member Details Error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Failed to load member financial details.",
        });
    }
};


export const recordOfflinePayment = async (req, res) => {
    const session = await mongoose.startSession();

    try {
        const {
            userId,
            assignmentId,
            amount,
            paymentMethod,
            paidAt,
            reference,
            notes,
        } = req.body;

        // Validate required fields.
        if (!userId || !assignmentId || amount === undefined || !paymentMethod) {
            return res.status(400).json({
                success: false,
                message: "Member, obligation, amount and payment method are required.",
            });
        }

        const paymentAmount = Number(amount);

        if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid payment amount.",
            });
        }

        if (!["cash", "bank_transfer"].includes(paymentMethod)) {
            return res.status(400).json({
                success: false,
                message: "Invalid offline payment method.",
            });
        }

        if (
            (reference !== undefined && typeof reference !== "string") ||
            (notes !== undefined && typeof notes !== "string")
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment reference or notes.",
            });
        }

        if (
            !mongoose.Types.ObjectId.isValid(userId) ||
            !mongoose.Types.ObjectId.isValid(assignmentId)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid member or assignment ID.",
            });
        }

        const paymentDate = paidAt ? new Date(paidAt) : new Date();

        if (Number.isNaN(paymentDate.getTime())) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment date.",
            });
        }

        let createdPayment;
        let updatedAssignment;
        let financialStatus;

        await session.withTransaction(async () => {
            // Confirm that this assignment belongs to this member.
            const assignment = await ObligationAssignment.findOne({
                _id: assignmentId,
                user: userId,
            })
                .populate("obligation")
                .session(session);

            if (!assignment) {
                throw new Error("Obligation assignment not found for this member.");
            }

            if (!assignment.obligation) {
                throw new Error("The obligation linked to this assignment was not found.");
            }

            if (assignment.obligation.category !== "individual") {
                throw new Error("This endpoint only supports individual obligations.");
            }

            const outstandingBalance =
                Number(assignment.amountDue) - Number(assignment.amountPaid || 0);

            if (outstandingBalance <= 0) {
                throw new Error("This obligation has already been fully paid.");
            }

            if (paymentAmount > outstandingBalance) {
                throw new Error(
                    `Payment exceeds the outstanding balance of ₦${outstandingBalance.toLocaleString()}.`
                );
            }

            const newAmountPaid =
                Number(assignment.amountPaid || 0) + paymentAmount;

            const newStatus =
                newAmountPaid >= Number(assignment.amountDue)
                    ? "paid"
                    : "partial";

            // Create the successful manual payment record.
            const [payment] = await Payment.create(
                [
                    {
                        user: userId,
                        obligationAssignment: assignmentId,
                        amount: paymentAmount,
                        currency: "NGN",
                        status: "successful",
                        paymentMethod,
                        gateway: "manual",
                        paidAt: paymentDate,
                        metadata: {
                            manualReference: reference?.trim() || null,
                            notes: notes?.trim() || "",
                            recordedBy: req.user._id,
                        },
                    },
                ],
                { session }
            );

            // Update the assignment.
            updatedAssignment = await ObligationAssignment.findByIdAndUpdate(
                assignmentId,
                {
                    $set: {
                        amountPaid: newAmountPaid,
                        status: newStatus,
                    },
                },
                {
                    new: true,
                    runValidators: true,
                    session,
                }
            ).populate("obligation");


            if (!updatedAssignment) {
                throw new Error("Failed to update obligation assignment.");
            }


            // Recalculate the member's financial standing.
            financialStatus = await updateMemberFinancialStatus(
                userId,
                assignment.obligation.year,
                session,
                {
                    actor: req.user._id,
                    req,
                    source: "manual_payment",
                    paymentId: payment._id,
                    reference: reference?.trim() || null,
                }
            );

            // Record which Treasurer performed the action.
            await createAuditLog({
                actor: req.user._id,
                action: "payment.manual_recorded",
                resource: "Payment",
                resourceId: payment._id,
                targetUser: userId,
                req,
                session,
                details: {
                    amount: paymentAmount,
                    currency: "NGN",
                    paymentMethod,
                    gateway: "manual",
                    assignmentId,
                    previousAmountPaid: Number(assignment.amountPaid || 0),
                    newAmountPaid,
                    amountDue: Number(assignment.amountDue),
                    outstandingBalance: Math.max(
                        0,
                        Number(assignment.amountDue) - newAmountPaid
                    ),
                    reference: reference?.trim() || null,
                    notes: notes?.trim() || "",
                },
            });

            createdPayment = payment;
        });

        return res.status(201).json({
            success: true,
            message: "Offline payment recorded successfully.",
            payment: createdPayment,
            assignment: updatedAssignment,
            financialStatus,
        });
    } catch (error) {
        console.error("Record Offline Payment Error:", error);

        const clientErrors = [
            "Obligation assignment not found for this member.",
            "The obligation linked to this assignment was not found.",
            "This endpoint only supports individual obligations.",
            "This obligation has already been fully paid.",
        ];

        const isClientError =
            clientErrors.includes(error.message) ||
            error.message.startsWith("Payment exceeds the outstanding balance");

        return res.status(isClientError ? 400 : 500).json({
            success: false,
            message: isClientError
                ? error.message
                : "Failed to record offline payment.",
        });
    } finally {
        await session.endSession();
    }
};







// ========================================
// YEAR SET TREASURER
// GET ALL YEAR SETS WITH FINANCIAL SUMMARY
// ========================================


export const getTreasurerYearSets = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 10,
            search = "",
        } = req.query;

        const currentPage = Math.max(1, Number(page) || 1);
        const pageLimit = Math.min(100, Math.max(1, Number(limit) || 10));
        const skip = (currentPage - 1) * pageLimit;

        // ========================================
        // REPORTING PERIOD
        // ========================================

        const currentYear = getCurrentNosaYear();
        const previousYear = currentYear - 1;

        const startOfCurrentNosaYear = new Date(
            `${currentYear - 1}-11-01T00:00:00+01:00`
        );

        const startOfNextNosaYear = new Date(
            `${currentYear}-11-01T00:00:00+01:00`
        );

        // ========================================
        // SEARCH FILTER
        // ========================================

        const searchFilter = {};

        if (search.trim()) {
            const safeSearch = escapeRegex(search.trim());

            searchFilter.$or = [
                { name: { $regex: safeSearch, $options: "i" } },
                ...(Number.isNaN(Number(search))
                    ? []
                    : [{ year: Number(search) }]),
            ];
        }

        // ========================================
        // OVERALL YEAR SET FINANCIAL SUMMARY
        // ========================================

        const [
            overviewResult,
            totalAllYearSets,
            totalCollectedResult,
        ] = await Promise.all([

            // Active obligations: previous + current NOSA years
            ObligationAssignment.aggregate([
                {
                    $match: {
                        yearSet: { $exists: true, $ne: null },
                    },
                },
                {
                    $lookup: {
                        from: "obligations",
                        localField: "obligation",
                        foreignField: "_id",
                        as: "obligationDetails",
                    },
                },
                {
                    $unwind: "$obligationDetails",
                },
                {
                    $match: {
                        "obligationDetails.category": "yearSet",
                        "obligationDetails.year": {
                            $gte: previousYear,
                            $lte: currentYear,
                        },
                    },
                },
                {
                    $group: {
                        _id: null,

                        totalDue: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$obligationDetails.isActive", true] },
                                    "$amountDue",
                                    0,
                                ],
                            },
                        },

                        outstandingBalance: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$obligationDetails.isActive", true] },
                                    {
                                        $max: [
                                            0,
                                            {
                                                $subtract: [
                                                    "$amountDue",
                                                    "$amountPaid",
                                                ],
                                            },
                                        ],
                                    },
                                    0,
                                ],
                            },
                        },

                        totalObligations: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$obligationDetails.isActive", true] },
                                    1,
                                    0,
                                ],
                            },
                        },
                    },
                },
            ]),

            // All registered Year Sets
            YearSet.countDocuments(),

            // ========================================
            // TOTAL COLLECTED - CURRENT NOSA YEAR
            // Includes Year Set payments made through
            // Paystack and manual payments.
            // Includes active and inactive obligations.
            // ========================================

            Payment.aggregate([
                {
                    $match: {
                        status: "successful",
                        paidAt: {
                            $gte: startOfCurrentNosaYear,
                            $lt: startOfNextNosaYear,
                        },
                    },
                },
                {
                    $lookup: {
                        from: ObligationAssignment.collection.name,
                        localField: "obligationAssignment",
                        foreignField: "_id",
                        as: "assignment",
                    },
                },
                {
                    $unwind: {
                        path: "$assignment",
                        preserveNullAndEmptyArrays: true,
                    },
                },
                {
                    $lookup: {
                        from: Obligation.collection.name,
                        localField: "assignment.obligation",
                        foreignField: "_id",
                        as: "obligation",
                    },
                },
                {
                    $unwind: {
                        path: "$obligation",
                        preserveNullAndEmptyArrays: true,
                    },
                },
                {
                    $match: {
                        $or: [
                            {
                                yearSet: {
                                    $exists: true,
                                    $ne: null,
                                },
                            },
                            {
                                "assignment.yearSet": {
                                    $exists: true,
                                    $ne: null,
                                },
                            },
                            {
                                "obligation.category": "yearSet",
                            },
                        ],
                    },
                },
                {
                    $group: {
                        _id: null,
                        totalCollected: {
                            $sum: "$amount",
                        },
                    },
                },
            ]),
        ]);

        const overview = overviewResult[0] || {
            totalDue: 0,
            outstandingBalance: 0,
            totalObligations: 0,
        };

        const totalCollected =
            totalCollectedResult[0]?.totalCollected || 0;

        // ========================================
        // OVERVIEW DEBUG LOG
        // ========================================

       
        // ========================================
        // GET YEAR SETS
        // ========================================

        const [yearSets, totalYearSets] = await Promise.all([
            YearSet.find(searchFilter)
                .populate("leader", "firstName lastName email")
                .sort({ year: -1 })
                .skip(skip)
                .limit(pageLimit)
                .lean(),

            YearSet.countDocuments(searchFilter),
        ]);

        const yearSetIds = yearSets.map(
            (yearSet) => yearSet._id
        );

        // ========================================
        // GET COLLECTIVE ASSIGNMENTS
        // ========================================

        const assignments = yearSetIds.length
            ? await ObligationAssignment.aggregate([
                {
                    $match: {
                        yearSet: { $in: yearSetIds },
                    },
                },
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
                        "obligation.category": "yearSet",
                        "obligation.year": {
                            $gte: previousYear,
                            $lte: currentYear,
                        },
                    },
                },
            ])
            : [];

        // ========================================
        // CALCULATE EACH YEAR SET SUMMARY
        // ========================================

        const yearSetSummaries = yearSets.map((yearSet) => {
            const yearSetAssignments = assignments.filter(
                (assignment) =>
                    String(assignment.yearSet) === String(yearSet._id)
            );

            const activeAssignments = yearSetAssignments.filter(
                (assignment) => assignment.obligation.isActive === true
            );

            const totalDue = activeAssignments.reduce(
                (sum, assignment) =>
                    sum + Number(assignment.amountDue || 0),
                0
            );

            const totalPaid = yearSetAssignments.reduce(
                (sum, assignment) =>
                    sum + Number(assignment.amountPaid || 0),
                0
            );

            const outstandingBalance = activeAssignments.reduce(
                (sum, assignment) =>
                    sum + Math.max(
                        0,
                        Number(assignment.amountDue || 0) -
                        Number(assignment.amountPaid || 0)
                    ),
                0
            );

            const totalObligations = activeAssignments.length;

            const paidObligations = activeAssignments.filter(
                (assignment) => assignment.status === "paid"
            ).length;


            const currentYearActiveAssignments = yearSetAssignments.filter(
                (assignment) =>
                    assignment.obligation.isActive === true &&
                    assignment.obligation.year === currentYear
            );

            const currentYearDue = currentYearActiveAssignments.reduce(
                (sum, assignment) =>
                    sum + Number(assignment.amountDue || 0),
                0
            );

            const currentYearPaid = currentYearActiveAssignments.reduce(
                (sum, assignment) =>
                    sum + Number(assignment.amountPaid || 0),
                0
            );

            const paymentProgress =
                currentYearDue > 0
                    ? Math.min(100, (currentYearPaid / currentYearDue) * 100)
                    : 0;

            return {
                ...yearSet,

                financialSummary: {
                    reportingYears: [previousYear, currentYear],
                    totalDue,
                    totalPaid,
                    outstandingBalance,
                    totalObligations,
                    paidObligations,
                    paymentProgress: Number(
                        paymentProgress.toFixed(2)
                    ),
                },
            };
        });

        // ========================================
        // RESPONSE
        // ========================================

        return res.status(200).json({
            success: true,

            overview: {
                reportingYears: [previousYear, currentYear],
                totalYearSets: totalAllYearSets,
                totalDue: overview.totalDue,
                totalPaid: totalCollected,
                outstandingBalance: overview.outstandingBalance,
                totalObligations: overview.totalObligations,
            },

            yearSets: yearSetSummaries,

            pagination: {
                total: totalYearSets,
                page: currentPage,
                limit: pageLimit,
                totalPages: Math.ceil(totalYearSets / pageLimit),
            },
        });

    } catch (error) {
        console.error("Get Treasurer Year Sets Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve Year Sets.",
        });
    }
};





export const getTreasurerYearSetDetails = async (req, res) => {
    try {
        const { yearSetId } = req.params;

        // ========================================
        // VALIDATE YEAR SET ID
        // ========================================

        if (!mongoose.Types.ObjectId.isValid(yearSetId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid Year Set ID.",
            });
        }

        // ========================================
        // GET YEAR SET AND LEADER
        // ========================================

        const yearSet = await YearSet.findById(yearSetId)
            .populate(
                "leader",
                "firstName middleName lastName email phone alumniId"
            );

        if (!yearSet) {
            return res.status(404).json({
                success: false,
                message: "Year Set not found.",
            });
        }

        // ========================================
        // NOSA YEAR RANGE: PREVIOUS + CURRENT
        // ========================================

        const currentYear = getCurrentNosaYear();

        const previousYear = currentYear - 1;

        const startOfPreviousNosaYear = new Date(
            `${currentYear - 2}-11-01T00:00:00+01:00`
        );

        const startOfNextNosaYear = new Date(
            `${currentYear}-11-01T00:00:00+01:00`
        );

        // ========================================
        // GET ALL COLLECTIVE ASSIGNMENTS
        // Keep inactive assignments for history.
        // ========================================

        const assignments = await ObligationAssignment.find({
            yearSet: yearSetId,
        })
            .populate({
                path: "obligation",
                select:
                    "name description category amount year dueDate isOptional isActive",
            })
            .sort({ createdAt: -1 });

        const assignmentIds = assignments.map(
            (assignment) => assignment._id
        );

        // ========================================
        // REPORTING ASSIGNMENTS
        // PREVIOUS + CURRENT NOSA YEARS
        // ========================================

        const reportingAssignments = assignments.filter((item) => {
            const obligation = item.obligation;

            if (!obligation) return false;

            return (
                obligation.category === "yearSet" &&
                obligation.year >= previousYear &&
                obligation.year <= currentYear
            );
        });

        // ========================================
        // ACTIVE AND INACTIVE ASSIGNMENTS
        // ========================================

        const activeAssignments = reportingAssignments.filter(
            (item) => item.obligation.isActive === true
        );

        const inactiveAssignments = assignments.filter(
            (item) => item.obligation?.isActive !== true
        );

        // ========================================
        // GET YEAR SET PAYMENT HISTORY
        // Return ALL payment statuses.
        // ========================================

        const payments = await Payment.find({
            $or: [
                { yearSet: yearSetId },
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
            .populate(
                "user",
                "firstName middleName lastName email"
            )
            .populate({
                path: "obligationAssignment",
                populate: {
                    path: "obligation",
                    select:
                        "name category year dueDate isActive",
                },
            })
            .populate({
                path: "allocations.obligationAssignment",
                populate: {
                    path: "obligation",
                    select:
                        "name category year dueDate isActive",
                },
            })
            .sort({ createdAt: -1 });

        // ========================================
        // SUCCESSFUL COLLECTIVE PAYMENTS
        // PREVIOUS + CURRENT NOSA YEARS
        //
        // Count each Payment document ONCE.
        // ========================================

        const reportingAssignmentIds = new Set(
            reportingAssignments.map(
                (item) => String(item._id)
            )
        );

        const successfulCollectivePayments = payments.filter(
            (payment) => {
                if (payment.status !== "successful") {
                    return false;
                }

                if (
                    !payment.paidAt ||
                    payment.paidAt < startOfPreviousNosaYear ||
                    payment.paidAt >= startOfNextNosaYear
                ) {
                    return false;
                }

                const linkedAssignmentIds = new Set();

                if (payment.obligationAssignment) {
                    linkedAssignmentIds.add(
                        String(
                            payment.obligationAssignment._id ||
                            payment.obligationAssignment
                        )
                    );
                }

                for (const allocation of payment.allocations || []) {
                    if (allocation.obligationAssignment) {
                        linkedAssignmentIds.add(
                            String(
                                allocation.obligationAssignment._id ||
                                allocation.obligationAssignment
                            )
                        );
                    }
                }

                return [...linkedAssignmentIds].some((id) =>
                    reportingAssignmentIds.has(id)
                );
            }
        );

        const totalPaid = successfulCollectivePayments.reduce(
            (sum, payment) =>
                sum + Number(payment.amount || 0),
            0
        );

        // ========================================
        // ACTIVE OBLIGATION FINANCIAL SUMMARY
        // ========================================

        const totalDue = activeAssignments.reduce(
            (sum, item) =>
                sum + Number(item.amountDue || 0),
            0
        );

        const outstandingBalance = activeAssignments.reduce(
            (sum, item) =>
                sum + Math.max(
                    0,
                    Number(item.amountDue || 0) -
                    Number(item.amountPaid || 0)
                ),
            0
        );

        // ========================================
        // CURRENT NOSA YEAR PAYMENT PROGRESS
        // Active obligations ONLY.
        // ========================================

        const currentYearActiveAssignments = activeAssignments.filter(
            (item) => item.obligation.year === currentYear
        );

        const currentYearDue = currentYearActiveAssignments.reduce(
            (sum, item) =>
                sum + Number(item.amountDue || 0),
            0
        );

        const currentYearPaid = currentYearActiveAssignments.reduce(
            (sum, item) =>
                sum + Number(item.amountPaid || 0),
            0
        );

        const paymentProgress = currentYearDue > 0
            ? Math.min(
                100,
                (currentYearPaid / currentYearDue) * 100
            )
            : 0;

        // ========================================
        // FINANCIAL SUMMARY
        // ========================================

        const financialSummary = {
            reportingYears: [
                previousYear,
                currentYear,
            ],

            totalAssignments: activeAssignments.length,

            totalDue,

            totalPaid,

            outstandingBalance,

            paidAssignments: activeAssignments.filter(
                (item) => item.status === "paid"
            ).length,

            partialAssignments: activeAssignments.filter(
                (item) => item.status === "partial"
            ).length,

            pendingAssignments: activeAssignments.filter(
                (item) => item.status === "pending"
            ).length,

            overdueAssignments: activeAssignments.filter(
                (item) => item.status === "overdue"
            ).length,

            inactiveAssignments: inactiveAssignments.length,

            currentYearDue,
            currentYearPaid,

            paymentProgress: Number(
                paymentProgress.toFixed(2)
            ),
        };

        // ========================================
        // FORMAT ASSIGNMENTS
        // Preserve inactive records.
        // ========================================

        const formattedAssignments = assignments.map((item) => {
            const isActive = item.obligation?.isActive === true;

            const balance = Math.max(
                0,
                Number(item.amountDue || 0) -
                Number(item.amountPaid || 0)
            );

            return {
                ...item.toObject(),

                isActive,
                isInactive: !isActive,

                balance,

                canRecordPayment: isActive && balance > 0,
            };
        });

        // ========================================
        // RESPONSE
        // ========================================

        return res.status(200).json({
            success: true,

            yearSet,

            financialSummary,

            assignments: formattedAssignments,

            payments,
        });

    } catch (error) {
        console.error(
            "Get Treasurer Year Set Details Error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Failed to load Year Set financial details.",
        });
    }
};




export const recordYearSetOfflinePayment = async (req, res) => {
    let session;

    try {
        const { yearSetId } = req.params;

        const {
            assignmentId,
            amount,
            paymentMethod,
            paidAt,
            reference,
            notes,
        } = req.body;

        // ========================================
        // VALIDATE YEAR SET ID
        // ========================================

        if (!mongoose.Types.ObjectId.isValid(yearSetId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid Year Set ID.",
            });
        }

        // ========================================
        // VALIDATE ASSIGNMENT ID
        // ========================================

        if (!mongoose.Types.ObjectId.isValid(assignmentId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid obligation assignment ID.",
            });
        }

        // ========================================
        // VALIDATE AMOUNT
        // ========================================

        const paymentAmount = Number(amount);

        if (
            !Number.isFinite(paymentAmount) ||
            paymentAmount <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid payment amount.",
            });
        }

        // ========================================
        // VALIDATE PAYMENT METHOD
        // ========================================

        const allowedMethods = ["cash", "bank_transfer"];

        if (!allowedMethods.includes(paymentMethod)) {
            return res.status(400).json({
                success: false,
                message: "Payment method must be cash or bank transfer.",
            });
        }

        // ========================================
        // VALIDATE PAYMENT DATE
        // ========================================

        const paymentDate = paidAt ? new Date(paidAt) : new Date();

        if (Number.isNaN(paymentDate.getTime())) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment date.",
            });
        }

        // ========================================
        // START TRANSACTION
        // ========================================

        session = await mongoose.startSession();

        let payment;
        let updatedAssignment;
        let yearSet;

        await session.withTransaction(async () => {

            // ========================================
            // GET YEAR SET
            // ========================================

            yearSet = await YearSet.findById(yearSetId)
                .session(session);

            if (!yearSet) {
                const error = new Error("Year Set not found.");
                error.statusCode = 404;
                throw error;
            }

            // ========================================
            // GET COLLECTIVE ASSIGNMENT
            // ========================================

            const assignment = await ObligationAssignment.findOne({
                _id: assignmentId,
                yearSet: yearSetId,
            }).session(session);

            if (!assignment) {
                const error = new Error(
                    "Obligation assignment not found for this Year Set."
                );
                error.statusCode = 404;
                throw error;
            }

            // ========================================
            // CHECK OUTSTANDING BALANCE
            // ========================================

            const remainingBalance = Math.max(
                0,
                Number(assignment.amountDue || 0) -
                Number(assignment.amountPaid || 0)
            );

            if (remainingBalance <= 0) {
                const error = new Error(
                    "This obligation has already been fully paid."
                );
                error.statusCode = 400;
                throw error;
            }

            if (paymentAmount > remainingBalance) {
                const error = new Error(
                    `Payment exceeds the outstanding balance of ₦${remainingBalance.toLocaleString()}.`
                );
                error.statusCode = 400;
                throw error;
            }

            // ========================================
            // GET YEAR SET LEADER
            // ========================================

            const leaderId = yearSet.leader || null;

            // ========================================
            // CREATE PAYMENT RECORD
            // ========================================

            const [newPayment] = await Payment.create(
                [
                    {
                        // Leader is recorded as payer when available.
                        // Otherwise, payment.user remains null.
                        user: leaderId,

                        // Payment belongs to the collective Year Set.
                        yearSet: yearSet._id,

                        obligationAssignment: assignment._id,

                        amount: paymentAmount,
                        currency: "NGN",

                        status: "successful",

                        paymentMethod,

                        gateway: "manual",

                        paidAt: paymentDate,

                        metadata: {
                            reference: reference?.trim() || null,
                            notes: notes?.trim() || null,
                            recordedBy: req.user._id,
                        },
                    },
                ],
                { session }
            );

            payment = newPayment;

            // ========================================
            // UPDATE COLLECTIVE ASSIGNMENT
            // ========================================

            const newAmountPaid =
                Number(assignment.amountPaid || 0) + paymentAmount;

            assignment.amountPaid = newAmountPaid;

            assignment.status =
                newAmountPaid >= Number(assignment.amountDue)
                    ? "paid"
                    : "partial";

            await assignment.save({ session });

            updatedAssignment = assignment;
        });

        // ========================================
        // END TRANSACTION
        // ========================================

        await session.endSession();
        session = null;

        // ========================================
        // CREATE AUDIT LOG
        // ========================================

        try {
            await createAuditLog({
                actor: req.user._id,
                action: "payment.manual_recorded",
                resource: "Payment",
                resourceId: payment._id,

                targetUser: yearSet.leader || null,

                details: {
                    ownerType: "yearSet",
                    yearSetId: yearSet._id,
                    assignmentId: updatedAssignment._id,
                    amount: paymentAmount,
                    paymentMethod,
                    reference: reference?.trim() || null,
                },

                req,
            });
        } catch (auditError) {
            console.error(
                "Year Set Payment Audit Log Error:",
                auditError
            );
        }

        // ========================================
        // RESPONSE
        // ========================================

        return res.status(201).json({
            success: true,
            message: "Year Set offline payment recorded successfully.",

            payment,

            assignment: updatedAssignment,

            financialSummary: {
                amountDue: updatedAssignment.amountDue,
                amountPaid: updatedAssignment.amountPaid,

                outstandingBalance: Math.max(
                    0,
                    updatedAssignment.amountDue -
                    updatedAssignment.amountPaid
                ),

                status: updatedAssignment.status,
            },
        });

    } catch (error) {
        console.error(
            "Record Year Set Offline Payment Error:",
            error
        );

        return res.status(error.statusCode || 500).json({
            success: false,
            message:
                error.statusCode
                    ? error.message
                    : "Failed to record Year Set offline payment.",
        });

    } finally {
        if (session) {
            await session.endSession();
        }
    }
};