const validateInsuranceDetails = ({ nin, dob }) => {
  if (!nin || !dob) {
    throw new Error("NIN and DOB are required for insurance.");
  }

  if (!/^\d{11}$/.test(String(nin).trim())) {
    throw new Error("NIN must contain exactly 11 digits.");
  }

  const date = new Date(dob);

  if (Number.isNaN(date.getTime()) || date >= new Date()) {
    throw new Error("Please provide a valid date of birth.");
  }

  return {
    nin: String(nin).trim(),
    dob: date,
  };
};

export default validateInsuranceDetails;