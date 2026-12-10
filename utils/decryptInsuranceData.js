
import { createDecipheriv } from "crypto";

const decryptInsuranceData = (encryptedValue) => {
  if (!encryptedValue) {
    throw new Error("Encrypted insurance data is missing.");
  }

  const key = Buffer.from(
    process.env.INSURANCE_ENCRYPTION_KEY,
    "base64"
  );

  if (key.length !== 32) {
    throw new Error(
      "Insurance encryption key must be a valid 32-byte key."
    );
  }

  const [version, ivString, authTagString, encryptedString] =
    encryptedValue.split(":");

  if (
    version !== "v1" ||
    !ivString ||
    !authTagString ||
    !encryptedString
  ) {
    throw new Error("Invalid encrypted insurance data.");
  }

  const iv = Buffer.from(ivString, "base64");
  const authTag = Buffer.from(authTagString, "base64");
  const encrypted = Buffer.from(encryptedString, "base64");

  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    iv
  );

  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
};

export default decryptInsuranceData;
