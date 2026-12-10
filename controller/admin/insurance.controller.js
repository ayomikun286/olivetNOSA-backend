
import mongoose from "mongoose";
import decryptInsuranceData from "../../utils/decryptInsuranceData.js";
import { createAuditLog } from "../../services/auditLog.service.js";
import User from "../../models/User.js";


// Escape special regex characters in search input.
const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");


// ========================================
// INSURANCE DASHBOARD
// Statistics + Searchable Table
// ========================================

export const getInsuranceRecords = async (req, res) => {
  try {
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.set("Pragma", "no-cache");

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 20)
    );

    const skip = (page - 1) * limit;

    const memberFilter = {
      role: "member",
      status: "active",
    };

    // Members with complete insurance details.
    const submittedFilter = {
      ...memberFilter,
      "insuranceDetails.isProvided": true,
      "insuranceDetails.nin": { $nin: [null, ""] },
      "insuranceDetails.dob": { $nin: [null, ""] },
    };

    // Search by name, email or Alumni ID.
    const search = String(req.query.search || "")
      .trim()
      .slice(0, 100);

    let searchFilter = {};

    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), "i");

      const nameTerms = search
        .split(/\s+/)
        .filter(Boolean)
        .map((term) => ({
          $or: [
            { firstName: { $regex: escapeRegex(term), $options: "i" } },
            { middleName: { $regex: escapeRegex(term), $options: "i" } },
            { lastName: { $regex: escapeRegex(term), $options: "i" } },
          ],
        }));

      searchFilter = {
        $or: [
          { email: searchRegex },
          { alumniId: searchRegex },
          { $and: nameTerms },
        ],
      };
    }

    const tableFilter = {
      ...submittedFilter,
      ...(search ? searchFilter : {}),
    };

    const [
      totalMembers,
      submitted,
      records,
      totalRecords,
    ] = await Promise.all([
      User.countDocuments(memberFilter),

      User.countDocuments(submittedFilter),

      User.find(tableFilter)
        .select(
          "firstName middleName lastName email alumniId phone status"
        )
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      User.countDocuments(tableFilter),
    ]);

    return res.status(200).json({
      success: true,

      statistics: {
        totalMembers,
        submitted,
        notSubmitted: totalMembers - submitted,
      },

      records,

      pagination: {
        currentPage: page,
        totalPages: Math.ceil(totalRecords / limit),
        totalRecords,
        limit,
      },
    });
  } catch (error) {
    console.error("Get insurance records error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve insurance records.",
    });
  }
};


// ========================================
// VIEW INDIVIDUAL INSURANCE DETAILS
// ========================================

export const getInsuranceRecordDetails = async (req, res) => {
  try {
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.set("Pragma", "no-cache");

    const { userId } = req.params;

    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid member ID.",
      });
    }

    const user = await User.findOne({
      _id: userId,
      role: "member",
      status: "active",
      "insuranceDetails.isProvided": true,
      "insuranceDetails.nin": { $nin: [null, ""] },
      "insuranceDetails.dob": { $nin: [null, ""] },
    })
      .select(
        "firstName middleName lastName email alumniId phone status yearSet +insuranceDetails.nin +insuranceDetails.dob"
      )
      .populate("yearSet", "_id year name")
      .lean();

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Insurance record not found.",
      });
    }

    // Decrypt only when an authorized administrator requests this member.
    const nin = decryptInsuranceData(user.insuranceDetails.nin);
    const dob = decryptInsuranceData(user.insuranceDetails.dob);

    // Record access without storing the sensitive values.
    await createAuditLog({
      actor: req.user._id,
      action: "VIEW_INSURANCE_DETAILS",
      resource: "Insurance",
      resourceId: user._id,
      targetUser: user._id,
      details: {
        accessMethod: "INSURANCE_MANAGEMENT_DETAILS",
      },
      req,
    });

    return res.status(200).json({
      success: true,

      record: {
        _id: user._id,
        firstName: user.firstName,
        middleName: user.middleName || "",
        lastName: user.lastName,
        fullName: [
          user.firstName,
          user.middleName,
          user.lastName,
        ]
          .filter(Boolean)
          .join(" "),
        email: user.email,
        alumniId: user.alumniId,
        phone: user.phone,
        status: user.status,

        yearSet: user.yearSet,

        insuranceDetails: {
          nin,
          dob,
        },
      },
    });
  } catch (error) {
    console.error("Get insurance record details error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve insurance details.",
    });
  }
};
