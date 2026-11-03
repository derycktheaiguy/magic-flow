import { ChevronDown, Mail, Phone, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { money } from "@/lib/boards/deals";
import { shortDate, telHref } from "@/lib/format";
import {
  ADJUSTER_ROLES,
  INSURANCE_LABELS,
  type Claim,
} from "@/lib/projects/insurance";
import { jobNo } from "@/lib/projects/jobs";

// Dials the extension too: phones wait at each comma, then send the digits.
const dial = (phone: string, ext: string | null) =>
  telHref(phone) + (ext ? `,,${ext.replace(/\D/g, "")}` : "");

// The claim behind an insurance job: tap "Insurance" to open it, then call any
// adjuster straight from the card instead of digging through paperwork.
export function InsuranceCard({
  claims,
  showJob = false,
}: {
  claims: Claim[];
  showJob?: boolean;
}) {
  if (!claims.length) return null;
  return (
    <Card className="py-0">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-2 p-6 font-semibold [&::-webkit-details-marker]:hidden">
          <ShieldCheck className="size-5 text-primary" aria-hidden />
          <span className="mr-auto">
            Insurance
            {claims.length > 1 && (
              <span className="font-normal text-muted-foreground">
                {" "}
                ({claims.length} claims)
              </span>
            )}
            {claims.length === 1 && claims[0].claimNumber && (
              <span className="font-normal text-muted-foreground">
                {" "}
                · Claim {claims[0].claimNumber}
              </span>
            )}
          </span>
          <ChevronDown
            className="size-5 text-muted-foreground transition-transform group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <CardContent className="grid gap-5 pb-6">
          {claims.map((c) => (
            <section key={c.jobId} className="grid gap-4 border-t pt-4 first:border-t-0 first:pt-0">
              {showJob && (
                <Link
                  href={`/jobs/${c.jobId}`}
                  className="text-sm font-medium hover:underline"
                >
                  <span className="text-muted-foreground">{jobNo(c.jobNumber)}</span>{" "}
                  {c.jobName}
                </Link>
              )}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <Item term="Insurance company">
                  {c.carrier &&
                    (c.carrier.phone ? (
                      <a href={telHref(c.carrier.phone)} className="hover:underline">
                        {c.carrier.name} · {c.carrier.phone}
                      </a>
                    ) : (
                      c.carrier.name
                    ))}
                </Item>
                <Item term="Claim number">{c.claimNumber}</Item>
                <Item term="Deductible">{c.deductible ? money(c.deductible) : null}</Item>
                <Item term="ACV or RCV">
                  {c.settlementBasis ? c.settlementBasis.toUpperCase() : null}
                </Item>
                <Item term="Policy number">{c.policyNumber}</Item>
                <Item term="Date of loss">{c.dateOfLoss ? shortDate(c.dateOfLoss) : null}</Item>
              </dl>
              <ul className="grid gap-2">
                {ADJUSTER_ROLES.map((role) => {
                  const a = c[role];
                  return (
                    <li key={role} className="rounded-lg border p-3 text-sm">
                      <p className="text-muted-foreground">{INSURANCE_LABELS[role]}</p>
                      {a ? (
                        <div className="mt-1 grid gap-1">
                          <p className="font-medium">{a.name}</p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1">
                            {a.phone && (
                              <a
                                href={dial(a.phone, a.phoneExt)}
                                className="inline-flex min-h-8 items-center gap-1.5 text-primary hover:underline"
                              >
                                <Phone className="size-4" aria-hidden />
                                {a.phone}
                                {a.phoneExt && ` ext. ${a.phoneExt}`}
                              </a>
                            )}
                            {a.email && (
                              <a
                                href={`mailto:${a.email}`}
                                className="inline-flex min-h-8 items-center gap-1.5 text-primary hover:underline"
                              >
                                <Mail className="size-4" aria-hidden />
                                {a.email}
                              </a>
                            )}
                          </div>
                        </div>
                      ) : (
                        <p className="mt-1 text-muted-foreground">—</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </CardContent>
      </details>
    </Card>
  );
}

function Item({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid min-w-0 gap-0.5">
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="break-words">{children || <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}
