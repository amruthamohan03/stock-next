import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { listStudyMaterials } from "@/lib/study-material-queries";
import StudyMaterialList from "./study-material-list";

// Study materials — lab manuals, notes, previous question papers.
export default async function StudyMaterialPage() {
  const rows = await listStudyMaterials();

  return (
    <StudyMaterialList
      rows={rows}
      actions={
        <Link href="/study-material/new" className={buttonClasses({ size: "sm" })}>
          <Plus className="h-4 w-4" /> New
        </Link>
      }
    />
  );
}
