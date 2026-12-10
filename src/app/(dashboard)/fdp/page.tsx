import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { listFdps } from "@/lib/fdp-queries";
import FdpList from "./fdp-list";

// Faculty Development Programmes attended by staff.
export default async function FdpPage() {
  const rows = await listFdps();

  return (
    <FdpList
      rows={rows}
      actions={
        <Link href="/fdp/new" className={buttonClasses({ size: "sm" })}>
          <Plus className="h-4 w-4" /> New
        </Link>
      }
    />
  );
}
