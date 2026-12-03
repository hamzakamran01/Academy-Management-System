"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { useMutation } from "@/lib/use-mutation";

export function DeleteDraftButton({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { run, busy } = useMutation();
  return (
    <>
      <Button variant="ghost" size="icon-sm" aria-label="Delete draft" onClick={() => setOpen(true)}>
        <Trash2 />
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        size="sm"
        title="Delete this draft test?"
        description="Any marks entered so far are deleted. Published tests can't be deleted."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={async () => {
                const r = await run(() => api(`/assessments/${id}`, { method: "DELETE" }), { success: "Draft deleted", refresh: false });
                if (r !== undefined) router.replace("/results");
              }}
            >
              Delete
            </Button>
          </>
        }
      />
    </>
  );
}
