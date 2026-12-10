import { z } from "zod";
import { datesInOrder, resumeFields, validDates } from "./candidate";
import { resumeUploadSchema } from "./uploads";

export const applicationFields = z.strictObject({
  candidateName: z.string().trim().min(1, "Enter your full name.").max(160),
  email: z.string().trim().max(254).pipe(z.email("Enter a valid email address.")),
  positionApplying: resumeFields.shape.positionApplying.min(1, "Enter the position you’re applying for."),
  internshipStart: z.iso.date("Choose an internship start date."),
  internshipEnd: z.iso.date("Choose an internship end date."),
}).refine(validDates, datesInOrder);
export type ApplicationFields = z.infer<typeof applicationFields>;

export const applicationUploadSchema = z.strictObject({
  fields: applicationFields,
  resume: resumeUploadSchema.strict(),
  website: z.string().max(200).optional(),
});
export type ApplicationUpload = z.infer<typeof applicationUploadSchema>;
