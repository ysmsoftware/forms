"use client"

import React from "react"
import { Check, RefreshCw } from "lucide-react"
import { Input } from "@/components/ui/input"
import {
  CERTIFICATE_FIELD_LABELS,
  CERTIFICATE_FIELD_PLACEHOLDERS,
  type ResolvedCertificateParamsData,
} from "@/lib/certificate-fields"

interface CertificateParamsPanelProps {
  resolvedParams: ResolvedCertificateParamsData | null
  isResolving: boolean
  paramOverrides: Record<string, string>
  onChangeOverride: (field: string, value: string) => void
}

export function CertificateParamsPanel({
  resolvedParams,
  isResolving,
  paramOverrides,
  onChangeOverride,
}: CertificateParamsPanelProps) {
  const autoResolvedEntries = resolvedParams
    ? Object.entries(resolvedParams.resolved).filter(
        ([k, v]) => !!v && !resolvedParams.missing.includes(k)
      )
    : []

  const optionalEmptyFields = resolvedParams
    ? Object.entries(resolvedParams.resolved)
        .filter(([k, v]) => !v && !resolvedParams.missing.includes(k))
        .map(([k]) => k)
    : []

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <label className="text-sm font-medium">Certificate Parameters</label>
        {isResolving && <RefreshCw className="h-3 w-3 animate-spin text-muted-foreground" />}
      </div>

      {resolvedParams && !isResolving && (
        <div className="rounded-md border bg-muted/30 p-3 space-y-2">
          {autoResolvedEntries.map(([key, value]) => (
            <div key={key} className="flex items-start gap-2 text-xs">
              <span className="text-muted-foreground min-w-[100px] shrink-0 pt-0.5">
                {CERTIFICATE_FIELD_LABELS[key] ?? key}
              </span>
              <span className="text-foreground font-medium break-all">{value}</span>
            </div>
          ))}

          {resolvedParams.missing.length > 0 && (
            <div className={autoResolvedEntries.length > 0 ? "border-t pt-2 mt-1 space-y-2" : "space-y-2"}>
              <p className="text-xs font-semibold text-amber-600 flex items-center gap-1">
                <span>⚠</span>
                {resolvedParams.missing.length} field{resolvedParams.missing.length !== 1 ? "s" : ""} required
              </p>
              {resolvedParams.missing.map((field) => (
                <div key={field} className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    {CERTIFICATE_FIELD_LABELS[field] ?? field}
                  </label>
                  <Input
                    className="h-7 text-xs"
                    placeholder={CERTIFICATE_FIELD_PLACEHOLDERS[field] ?? `Enter ${field}...`}
                    value={paramOverrides[field] ?? ""}
                    onChange={(e) => onChangeOverride(field, e.target.value)}
                  />
                </div>
              ))}
            </div>
          )}

          {optionalEmptyFields.length > 0 && (
            <div className="border-t pt-2 mt-1 space-y-2">
              <p className="text-xs text-muted-foreground">Optional fields</p>
              {optionalEmptyFields.map((field) => (
                <div key={field} className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    {CERTIFICATE_FIELD_LABELS[field] ?? field}
                  </label>
                  <Input
                    className="h-7 text-xs"
                    placeholder={CERTIFICATE_FIELD_PLACEHOLDERS[field] ?? `Enter ${field} (optional)...`}
                    value={paramOverrides[field] ?? ""}
                    onChange={(e) => onChangeOverride(field, e.target.value)}
                  />
                </div>
              ))}
            </div>
          )}

          {resolvedParams.missing.length === 0 && (
            <p className="text-xs text-green-600 flex items-center gap-1 pt-1 border-t">
              <Check className="h-3 w-3" /> All required params resolved
            </p>
          )}
        </div>
      )}
    </div>
  )
}
