
import User from "../models/User.js";
import validateInsuranceDetails from "./validateInsuranceDetails.js";
import encryptInsuranceData from "./encryptInsuranceData.js";

const saveInsuranceDetails = async ({ userId, nin, dob }) => {
  if (!userId) {
    throw new Error("Member ID is required.");
  }

  // Validate the submitted information
  const validated = validateInsuranceDetails({
    nin,
    dob,
  });

  // Encrypt both sensitive values
  const encryptedNin = encryptInsuranceData(validated.nin);

  const encryptedDob = encryptInsuranceData(
    validated.dob.toISOString()
  );

  // Save encrypted information
  const result = await User.updateOne(
    { _id: userId },
    {
      $set: {
        "insuranceDetails.nin": encryptedNin,
        "insuranceDetails.dob": encryptedDob,
        "insuranceDetails.isProvided": true,
      },
    },
    { runValidators: true }
  );

  if (result.matchedCount === 0) {
    throw new Error("Member not found.");
  }

  return {
    success: true,
    isProvided: true,
  };
};

export default saveInsuranceDetails;
