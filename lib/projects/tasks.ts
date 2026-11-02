import { and, asc, eq, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { getDeal } from "@/lib/boards/deals";
import { addActivity } from "@/lib/crm/activities";
import { getContact } from "@/lib/crm/contacts";
import { contactName } from "@/lib/crm/shared";
import type { Subject } from "@/lib/crm/tags";
import { contacts, jobPhases, jobs, opportunities, profiles, tasks } from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";
import { todayISO } from "@/lib/format";
import { getJob, jobNo } from "./jobs";

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TaskSubject = Subject & { type: "contact" | "opportunity" | "job" };

export const taskInput = z.object({
  title: z.string().trim().min(1, "What needs doing?").max(300),
  dueDate: z
    .string()
    .trim()
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Pick a date.")
    .transform((v) => v || null),
  assigneeId: z
    .string()
    .trim()
    .refine((v) => !v || z.uuid().safeParse(v).success, "Pick from the list.")
    .transform((v) => v || null),
  priority: z.enum(PRIORITIES),
  phaseId: z
    .string()
    .trim()
    .refine((v) => !v || z.uuid().safeParse(v).success, "Pick from the list.")
    .transform((v) => v || null),
});
export type TaskInput = z.infer<typeof taskInput>;

async function subjectOk(tx: Tx, s: TaskSubject) {
  if (s.type === "contact") return !!(await getContact(tx, s.id));
  if (s.type === "opportunity") return !!(await getDeal(tx, s.id));
  if (s.type === "job") return !!(await getJob(tx, s.id));
  return false;
}

export async function createTask(tx: Tx, ctx: TenantContext, subject: TaskSubject, input: TaskInput) {
  if (!(await subjectOk(tx, subject))) return null;
  if (input.phaseId) {
    // A phase must belong to the same job.
    const [p] = await tx.select({ jobId: jobPhases.jobId }).from(jobPhases).where(eq(jobPhases.id, input.phaseId));
    if (subject.type !== "job" || p?.jobId !== subject.id) return null;
  }
  const [row] = await tx
    .insert(tasks)
    .values({
      ...input,
      organizationId: ctx.organizationId,
      subjectType: subject.type,
      subjectId: subject.id,
      assigneeId: input.assigneeId ?? ctx.profileId,
      createdBy: ctx.profileId,
    })
    .returning({ id: tasks.id });
  await audit(tx, ctx, "task.create", { type: "task", id: row.id });
  return row.id;
}

const taskFields = {
  id: tasks.id,
  title: tasks.title,
  status: tasks.status,
  priority: tasks.priority,
  dueDate: tasks.dueDate,
  completedAt: tasks.completedAt,
  subjectType: tasks.subjectType,
  subjectId: tasks.subjectId,
  phaseId: tasks.phaseId,
  phaseName: jobPhases.name,
  assigneeId: tasks.assigneeId,
  assigneeName: profiles.fullName,
};

// Open tasks first by due date, then the most recently finished.
const order = [sql`(${tasks.status} = 'done')`, sql`${tasks.dueDate} asc nulls last`, sql`${tasks.completedAt} desc nulls last`, asc(tasks.createdAt)];

export const tasksFor = (tx: Tx, subject: TaskSubject) =>
  tx
    .select(taskFields)
    .from(tasks)
    .leftJoin(profiles, eq(profiles.id, tasks.assigneeId))
    .leftJoin(jobPhases, eq(jobPhases.id, tasks.phaseId))
    .where(
      and(
        eq(tasks.subjectType, subject.type),
        eq(tasks.subjectId, subject.id),
        isNull(tasks.deletedAt),
        // Finished tasks stay visible for two weeks.
        or(ne(tasks.status, "done"), sql`${tasks.completedAt} > now() - interval '14 days'`),
      ),
    )
    .orderBy(...order)
    .limit(300);

// Everything assigned to one person that is still open, with the record it belongs to.
export async function myOpenTasks(tx: Tx, profileId: string) {
  const rows = await tx
    .select({
      ...taskFields,
      contactFirst: contacts.firstName,
      contactLast: contacts.lastName,
      dealTitle: opportunities.title,
      jobName: jobs.name,
      jobNumber: jobs.jobNumber,
    })
    .from(tasks)
    .leftJoin(profiles, eq(profiles.id, tasks.assigneeId))
    .leftJoin(jobPhases, eq(jobPhases.id, tasks.phaseId))
    .leftJoin(contacts, and(eq(tasks.subjectType, "contact"), eq(contacts.id, tasks.subjectId)))
    .leftJoin(opportunities, and(eq(tasks.subjectType, "opportunity"), eq(opportunities.id, tasks.subjectId)))
    .leftJoin(jobs, and(eq(tasks.subjectType, "job"), eq(jobs.id, tasks.subjectId)))
    .where(and(eq(tasks.assigneeId, profileId), ne(tasks.status, "done"), isNull(tasks.deletedAt)))
    .orderBy(...order)
    .limit(500);
  return rows.map(({ contactFirst, contactLast, dealTitle, jobName, jobNumber, ...t }) => ({
    ...t,
    subjectLabel:
      t.subjectType === "job"
        ? `${jobNo(jobNumber ?? 0)} ${jobName ?? ""}`.trim()
        : t.subjectType === "opportunity"
          ? (dealTitle ?? "Deal")
          : contactFirst
            ? contactName({ firstName: contactFirst, lastName: contactLast })
            : "Contact",
  }));
}

export async function setTaskDone(tx: Tx, ctx: TenantContext, id: string, done: boolean) {
  const rows = await tx
    .update(tasks)
    .set({ status: done ? "done" : "todo", completedAt: done ? new Date() : null, updatedAt: new Date() })
    .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
    .returning({ subjectType: tasks.subjectType, subjectId: tasks.subjectId, title: tasks.title });
  const r = rows[0];
  if (!r) return null;
  if (done) await addActivity(tx, ctx, { type: r.subjectType, id: r.subjectId }, { type: "system", body: `Task done: ${r.title}`, metadata: { taskId: id } });
  await audit(tx, ctx, done ? "task.complete" : "task.reopen", { type: "task", id });
  return r;
}

export async function trashTask(tx: Tx, ctx: TenantContext, id: string) {
  const rows = await tx
    .update(tasks)
    .set({ deletedAt: new Date() })
    .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
    .returning({ subjectType: tasks.subjectType, subjectId: tasks.subjectId });
  if (rows.length) await audit(tx, ctx, "task.trash", { type: "task", id });
  return rows[0] ?? null;
}

// Groups open tasks the way people plan a day.
export function bucket(dueDate: string | null, today = todayISO()) {
  if (!dueDate) return "later";
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  const week = new Date(`${today}T12:00:00Z`);
  week.setUTCDate(week.getUTCDate() + 7);
  return dueDate <= week.toISOString().slice(0, 10) ? "week" : "later";
}
