import mongoose from 'mongoose';

const collegeSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    normalizedName: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    shortName: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true }
);

const College = mongoose.models.College || mongoose.model('College', collegeSchema);
export default College;
