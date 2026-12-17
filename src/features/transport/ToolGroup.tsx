import type { ReactNode } from 'react'

/** A captioned cluster of related toolbar buttons. */
export function ToolGroup({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`tool-group ${className}`} role="group" aria-label={label}>
      <span className="tool-group-label">{label}</span>
      <div className="tool-group-items">{children}</div>
    </div>
  )
}
