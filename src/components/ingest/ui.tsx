export const selectCls = "h-9 w-full rounded-md border border-[#d9d3c7] bg-white px-2 text-sm";
export const inputCls = "h-9 w-full rounded-md border border-[#d9d3c7] bg-white px-2 text-sm";

export function FieldError({ errors, name }: { errors: Record<string, string>; name: string }) {
  return errors[name] ? <p role="alert" className="text-xs text-[#b5654a]">{errors[name]}</p> : null;
}

export function FormError({ errors }: { errors: Record<string, string> }) {
  return errors.form ? (
    <p role="alert" className="rounded-md border border-[#e3c4b9] bg-[#fbf1ed] px-3 py-2 text-sm text-[#8a4a36]">{errors.form}</p>
  ) : null;
}

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
