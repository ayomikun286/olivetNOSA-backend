
import mongoose from "mongoose";

const obligationConfigSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      default: "global",
    },

    activeObligationYear: {
      type: Number,
      required: true,
      default: 2026,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

const ObligationConfig =
  mongoose.models.ObligationConfig ||
  mongoose.model("ObligationConfig", obligationConfigSchema);

export default ObligationConfig;
