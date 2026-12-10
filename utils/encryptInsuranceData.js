
import {
  createCipheriv,
  randomBytes,
} from "crypto";

const encryptInsuranceData = (value) => {
  const key = Buffer.from(
    process.env.INSURANCE_ENCRYPTION_KEY,
    "base64"
  );

  if (key.length !== 32) {
    throw new Error(
      "Insurance encryption key must be a valid 32-byte key."
    );
  }

  const iv = randomBytes(12);

  const cipher = createCipheriv(
    "aes-256-gcm",
    key,
    iv
  );

  const encrypted = Buffer.concat([
    cipher.update(String(value), "utf8"),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  return [
    "v1",
    iv.toString("base64"),
    authTag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
};

export default encryptInsuranceData;
