import Link from "next/link";
import { Plus, CalendarDays } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { listCommittees } from "@/lib/committee-queries";
import CommitteeList from "./committee-list";

// Committees constituted in the institution.
export default async function CommitteePage() {
  const rows = await listCommittees();

  return (
    <CommitteeList
      rows={rows}
      actions={
        <>
          <Link href="/event" className={buttonClasses({ variant: "outline", size: "sm" })}>
            <CalendarDays className="h-4 w-4" /> Events
          </Link>
          <Link href="/committee/new" className={buttonClasses({ size: "sm" })}>
            <Plus className="h-4 w-4" /> New
          </Link>
        </>
      }
    />
  );
}
