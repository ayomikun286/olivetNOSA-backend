
import User from "../../models/User.js";
import Obligation from "../../models/Obligation.js";
import ObligationAssignment from "../../models/ObligationAssignment.js";

// Existing superAdmin accounts exempt from individual obligations
const EXEMPT_USER_IDS = [
    "6adc15745a3960dfd38d23f5",
    "6ae0082b093a68788aca0238",
];

import {
    assignIndividualObligationsToUser,
    getCurrentNosaYear,
} from "../../services/obligationAssignmentService.js";


// GET USERS WITH MISSING INDIVIDUAL OBLIGATIONS
const getMissingObligations = async () => {
    const currentYear = getCurrentNosaYear();

    // Get active individual obligations for the current NOSA year
    const obligations = await Obligation.find({
        category: "individual",
        year: currentYear,
        isActive: true,
    })
        .select("_id name amount year isOptional")
        .lean();

    if (!obligations.length) {
        return {
            currentYear,
            obligations: [],
            members: [],
            totalUsersChecked: 0,
        };
    }

    // Get all active users except owner
    const users = await User.find({
        _id: { $nin:EXEMPT_USER_IDS },
        role: { $nin: ["owner"] },
        status: "active",
    })
        .select("_id firstName lastName email alumniId role")
        .lean();

    if (!users.length) {
        return {
            currentYear,
            obligations,
            members: [],
            totalUsersChecked: 0,
        };
    }

    const userIds = users.map(user => user._id);
    const obligationIds = obligations.map(item => item._id);

    // Fetch existing user-obligation assignments
    const existingAssignments = await ObligationAssignment.find({
        user: { $in: userIds },
        obligation: { $in: obligationIds },
    })
        .select("user obligation")
        .lean();

    // Build lookup of existing assignments
    const existingSet = new Set(
        existingAssignments.map(item =>
            `${item.user.toString()}_${item.obligation.toString()}`
        )
    );

    // Identify users missing one or more obligations
    const members = users
        .map(user => {
            const missing = obligations.filter(obligation =>
                !existingSet.has(
                    `${user._id.toString()}_${obligation._id.toString()}`
                )
            );

            return {
                user,
                missing,
            };
        })
        .filter(item => item.missing.length > 0);

    return {
        currentYear,
        obligations,
        members,
        totalUsersChecked: users.length,
    };
};


// PREVIEW MISSING OBLIGATION ASSIGNMENTS
export const previewMissingObligations = async (req, res) => {
    try {
        const result = await getMissingObligations();

        const preview = result.members.map(item => ({
            userId: item.user._id,
            name: `${item.user.firstName || ""} ${item.user.lastName || ""}`.trim(),
            email: item.user.email,
            alumniId: item.user.alumniId,
            role: item.user.role,
            missingCount: item.missing.length,

            missingObligations: item.missing.map(obligation => ({
                id: obligation._id,
                name: obligation.name,
                amount: obligation.amount,
                year: obligation.year,
                isOptional: obligation.isOptional,
            })),
        }));

        const totalMissingAssignments = preview.reduce(
            (total, item) => total + item.missingCount,
            0
        );

        return res.status(200).json({
            success: true,
            year: result.currentYear,
            totalUsersChecked: result.totalUsersChecked,
            totalObligations: result.obligations.length,
            affectedMembers: preview.length,
            totalMissingAssignments,
            members: preview,
        });

    } catch (error) {
        console.error("Obligation preview error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to preview missing obligation assignments.",
        });
    }
};


// EXECUTE MISSING OBLIGATION ASSIGNMENTS
export const reconcileMissingObligations = async (req, res) => {
    try {
        const result = await getMissingObligations();

        if (!result.obligations.length) {
            return res.status(400).json({
                success: false,
                message: `No active individual obligations found for NOSA year ${result.currentYear}.`,
            });
        }

        if (!result.members.length) {
            return res.status(200).json({
                success: true,
                message: "All active users already have their individual obligations.",
                year: result.currentYear,
                membersChecked: result.totalUsersChecked,
                affectedMembers: 0,
                membersProcessed: 0,
                membersSkipped: 0,
                assignmentsCreated: 0,
                errors: [],
            });
        }

        let membersProcessed = 0;
        let membersSkipped = 0;
        let assignmentsCreated = 0;

        const errors = [];

        // Assign only missing obligations to affected users
        for (const item of result.members) {
            try {
                const assignmentResult =
                    await assignIndividualObligationsToUser(
                        item.user._id,
                        req.user._id
                    );

                assignmentsCreated += assignmentResult.assigned;
                membersProcessed++;

            } catch (error) {
                membersSkipped++;

                errors.push({
                    userId: item.user._id,
                    name: `${item.user.firstName || ""} ${item.user.lastName || ""}`.trim(),
                    message: error.message,
                });

                console.error(
                    `Failed to reconcile obligations for ${item.user._id}:`,
                    error
                );
            }
        }

        return res.status(200).json({
            success: errors.length === 0,
            message: errors.length === 0
                ? "Obligation reconciliation completed."
                : "Obligation reconciliation completed with some errors.",
            year: result.currentYear,
            membersChecked: result.totalUsersChecked,
            affectedMembers: result.members.length,
            membersProcessed,
            membersSkipped,
            assignmentsCreated,
            errors,
        });

    } catch (error) {
        console.error("Obligation reconciliation error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to reconcile missing obligation assignments.",
        });
    }
};




// export const verifyIndividualAssignments = async (req, res) => {
//     try {
//         const userIds = [
//             "6abc8c3c3a1643b4e33eeca8",
//             "6b09fbfd55a9a717deb3f977",
//         ];

//         const obligations = await Obligation.find({
//             category: "individual",
//             year: 2027,
//             isActive: true,
//         }).select("_id name amount").lean();

//         const obligationIds = obligations.map(
//             obligation => obligation._id
//         );

//         const assignments = await ObligationAssignment.find({
//             user: { $in: userIds },
//             obligation: { $in: obligationIds },
//         })
//             .populate("obligation", "name amount category year isOptional")
//             .populate("user", "firstName lastName email role")
//             .lean();

//         return res.json({
//             success: true,
//             totalAssignments: assignments.length,
//             assignments,
//         });

//     } catch (error) {
//         console.error(error);

//         return res.status(500).json({
//             success: false,
//             message: error.message,
//         });
//     }
// };