"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/app/form-bits";
import { tenantQuery } from "@/lib/auth/session";
import {
  CRM_EDITORS,
  CRM_NOTE_TAKERS,
  formAddress,
  isUuid,
} from "@/lib/crm/shared";
import { formValues, zodFieldErrors } from "@/lib/forms";
import {
  addPhase,
  createJob,
  createJobFromDeal,
  JOB_TYPES,
  jobInput,
  moveJob,
  removePhase,
  setPhaseStatus,
  trashJob,
  updateJob,
} from "@/lib/projects/jobs";
import {
  applyInsurance,
  insuranceFieldName,
  insuranceFromForm,
} from "@/lib/projects/insurance";

// Who runs jobs: the sales roles plus managers. Field crews update phases and tasks.
const JOB_EDITORS = CRM_EDITORS;

// The job and its insurance claim come from one form and save together.
function parse(form: FormData) {
  const job = jobInput.safeParse({
    ...Object.fromEntries(form),
    siteAddress: formAddress(form),
  });
  const insurance = insuranceFromForm(form);
  if (job.success && insurance.success)
    return { ok: true as const, job: job.data, insurance: insurance.data };
  const fieldErrors: Record<string, string> = job.success
    ? {}
    : zodFieldErrors(job.error);
  if (!insurance.success)
    for (const i of insurance.error.issues)
      fieldErrors[insuranceFieldName(i.path)] ??= i.message;
  return {
    ok: false as const,
    state: { fieldErrors, values: formValues(form) } satisfies FormState,
  };
}

const refErrors = (e: unknown, form: FormData): FormState => {
  if ((e as { cause?: { code?: string } }).cause?.code === "23503")
    return {
      error: "That client or owner no longer exists. Pick again.",
      values: formValues(form),
    };
  throw e;
};

export async function createJobAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = parse(form);
  if (!parsed.ok) return parsed.state;
  let id: string | null;
  try {
    id = await tenantQuery(async (tx, s) => {
      const jobId = await createJob(tx, s, parsed.job);
      if (jobId) await applyInsurance(tx, s, jobId, parsed.insurance);
      return jobId;
    }, JOB_EDITORS);
  } catch (e) {
    return refErrors(e, form);
  }
  if (!id)
    return {
      error: "That client was removed. Pick another.",
      values: formValues(form),
    };
  revalidatePath("/jobs");
  redirect(`/jobs/${id}`);
}

export async function updateJobAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = parse(form);
  if (!parsed.ok) return parsed.state;
  try {
    if (
      !(await tenantQuery(async (tx, s) => {
        if (!(await updateJob(tx, s, id, parsed.job))) return false;
        await applyInsurance(tx, s, id, parsed.insurance);
        return true;
      }, JOB_EDITORS))
    )
      return { error: "This job was removed." };
  } catch (e) {
    return refErrors(e, form);
  }
  revalidatePath("/jobs");
  revalidatePath("/boards", "layout");
  redirect(`/jobs/${id}`);
}

export async function createJobFromDealAction(dealId: string, type: string) {
  if (!isUuid(dealId)) return;
  const t = (JOB_TYPES as readonly string[]).includes(type)
    ? (type as (typeof JOB_TYPES)[number])
    : "other";
  const id = await tenantQuery(
    (tx, s) => createJobFromDeal(tx, s, dealId, t),
    JOB_EDITORS,
  );
  if (!id) return;
  revalidatePath(`/deals/${dealId}`);
  revalidatePath("/jobs");
  redirect(`/jobs/${id}`);
}

export async function moveJobAction(id: string, stageId: string) {
  if (!isUuid(id) || !isUuid(stageId))
    return {
      ok: false as const,
      error: "Something went wrong. Refresh and try again.",
    };
  const r = await tenantQuery(
    (tx, s) => moveJob(tx, s, id, stageId),
    JOB_EDITORS,
  );
  revalidatePath("/boards", "layout");
  revalidatePath(`/jobs/${id}`);
  return r;
}

export async function trashJobAction(id: string) {
  await tenantQuery((tx, s) => trashJob(tx, s, id), JOB_EDITORS);
  revalidatePath("/jobs");
  redirect("/jobs");
}

export async function addPhaseAction(
  jobId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const name = String(form.get("name") ?? "")
    .trim()
    .slice(0, 120);
  if (!name) return { fieldErrors: { name: "Name the phase." } };
  if (!isUuid(jobId)) return { error: "Unknown job." };
  await tenantQuery((tx, s) => addPhase(tx, s, jobId, name), CRM_NOTE_TAKERS);
  revalidatePath(`/jobs/${jobId}`);
  return { ok: "Added." };
}

export async function setPhaseStatusAction(id: string, status: string) {
  if (!isUuid(id) || !["not_started", "in_progress", "done"].includes(status))
    return;
  const jobId = await tenantQuery(
    (tx, s) => setPhaseStatus(tx, s, id, status as "not_started"),
    CRM_NOTE_TAKERS,
  );
  if (jobId) revalidatePath(`/jobs/${jobId}`);
}

export async function removePhaseAction(id: string) {
  if (!isUuid(id)) return;
  const jobId = await tenantQuery((tx) => removePhase(tx, id), JOB_EDITORS);
  if (jobId) revalidatePath(`/jobs/${jobId}`);
}
