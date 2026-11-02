import {
  CONTACT_SOURCES,
  CONTACT_TYPES,
  label,
  LIFECYCLE_STAGES,
} from "@/lib/crm/shared";
import { JOB_LABELS, JOB_TYPES } from "@/lib/projects/jobs";
import { PROPERTY_LABELS, PROPERTY_TYPES } from "@/lib/properties/properties";
import { CHANNELS } from "./audiences";

// Choices for the audience builder, as plain values a client component can take.
export const audienceOptions = () => ({
  types: CONTACT_TYPES.map((v) => ({ value: v, label: label(v) })),
  stages: LIFECYCLE_STAGES.map((v) => ({ value: v, label: label(v) })),
  sources: CONTACT_SOURCES.map((v) => ({ value: v, label: label(v) })),
  jobTypes: JOB_TYPES.map((v) => ({ value: v, label: JOB_LABELS[v] })),
  channels: CHANNELS.map((c) => ({ value: c.key, label: c.label })),
  propertyTypes: PROPERTY_TYPES.map((v) => ({ value: v, label: PROPERTY_LABELS[v] })),
});
