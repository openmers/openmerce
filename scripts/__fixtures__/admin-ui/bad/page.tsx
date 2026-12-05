import { Slot } from "@radix-ui/react-slot"
import { Button } from "antd"
import { X } from "lucide-react"

// Deliberately broken fixture: every rule in check-admin-ui.mjs must fire here.
export function BadPage() {
  return (
    <div className="w-[42rem] bg-[#fff] text-[#123456] text-[rgb(10,10,10)]">
      <Button style={{ color: "red" }}>Close</Button>
      <style>{".x { color: oklch(0.5 0.1 20) }"}</style>
      <Slot>
        <X />
      </Slot>
    </div>
  )
}
