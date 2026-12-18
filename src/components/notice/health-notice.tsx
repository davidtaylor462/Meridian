import { NOTICE_SHORT } from "@/lib/notice";

/** The subtle, persistent version of the Non-Diagnostic Health Notice. */
export function HealthNotice({ className = "text-xs text-[#7a746b]" }: { className?: string }) {
  return <p className={className}>{NOTICE_SHORT}</p>;
}
