import { Switch } from "@/components/ui/switch"

/** Lets Claude do anything in one run. */
export function NoLimits({
  checked,
  onChange,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex shrink-0 cursor-pointer items-center gap-2 px-2 text-sm">
      <Switch checked={checked} onCheckedChange={onChange} />
      No limits
    </label>
  )
}

export const noLimitsMeans =
  "Claude runs any command and changes any file without asking you."
