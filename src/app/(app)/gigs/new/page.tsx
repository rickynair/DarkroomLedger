import { requireSession } from "@/lib/auth";
import { GigForm } from "../GigForm";

export default async function NewGig() {
  await requireSession();
  return (
    <div className="grid gap-4 max-w-2xl">
      <h1 className="page-title">New freelance job</h1>
      <GigForm />
    </div>
  );
}
