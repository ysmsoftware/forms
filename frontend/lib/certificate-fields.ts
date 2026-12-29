export const CERTIFICATE_FIELD_LABELS: Record<string, string> = {
  name: "Participant Name",
  date: "Issue Date",
  achievementTitle: "Achievement Title",
  description: "Description",
  position: "Position / Role",
  startDate: "Start Date",
  endDate: "End Date",
  probation: "Training Duration",
  location: "Work Location",
  eventTitle: "Course / Program Title",
  workshopTitle: "Workshop Title",
  domain: "Domain / Technology",
  signatoryName: "Signatory Name",
  signatoryTitle: "Signatory Title",
  salary: "Salary",
  companyName: "Company Name",
}

export const CERTIFICATE_FIELD_PLACEHOLDERS: Record<string, string> = {
  name: "e.g. Roshani Sonawane",
  date: "e.g. December 29, 2026",
  achievementTitle: "e.g. Excellence in Web Development",
  description: "e.g. For demonstrating outstanding problem-solving skills",
  position: "e.g. Software Developer Intern",
  startDate: "e.g. January 1, 2025",
  endDate: "e.g. June 30, 2025",
  probation: "e.g. 6 months",
  location: "e.g. Nashik, Maharashtra",
  eventTitle: "e.g. Full Stack Development Bootcamp",
  workshopTitle: "e.g. React & Node.js Workshop",
  domain: "e.g. React.js, Node.js, TypeScript",
  signatoryName: "e.g. Mr. Nilesh Sonawane",
  signatoryTitle: "e.g. Authorized Signatory",
  salary: "e.g. Unpaid / ₹10,000 per month",
  companyName: "e.g. YSM Info Solution",
}

export interface ResolvedCertificateParamsData {
  resolved: Record<string, string>
  missing: string[]
  templateType?: string
}

export function mergeCertificateOverrides(
  resolved: Record<string, string> | undefined,
  overrides: Record<string, string>
): Record<string, string> {
  const merged: Record<string, string> = {}
  for (const [k, v] of Object.entries(resolved ?? {})) {
    if (v && v.trim()) merged[k] = v.trim()
  }
  for (const [k, v] of Object.entries(overrides)) {
    if (v && v.trim()) merged[k] = v.trim()
  }
  return merged
}

export function hasMissingRequiredCertificateParams(
  params: ResolvedCertificateParamsData | null | undefined,
  overrides: Record<string, string>
): boolean {
  if (!params) return false
  return params.missing.some((field) => {
    const value = overrides[field] ?? params.resolved[field] ?? ""
    return !value.trim()
  })
}
