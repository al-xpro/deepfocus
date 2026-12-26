"use client";

import { useEffect, useState } from "react";

/** Copies the address, and says so. */
export default function CopyEmail({ email }: { email: string }) {
  const [state, setState] = useState<"ready" | "copied" | "failed">("ready");
  useEffect(() => {
    if (state === "ready") return;
    const back = setTimeout(() => setState("ready"), 2400);
    return () => clearTimeout(back);
  }, [state]);
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard.writeText(email).then(() => setState("copied"), () => setState("failed"))}
      className="cursor-pointer rounded-sm text-[0.875rem] font-light text-white/70 hover:text-white"
    >
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Select it to copy" : "Copy"}</span>
      {state === "ready" ? <span className="sr-only"> the email address</span> : null}
    </button>
  );
}
