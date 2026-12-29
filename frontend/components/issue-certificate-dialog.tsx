"use client"

import React, { useState, useMemo, useEffect } from "react"
import { useIssueCertificate } from "@/lib/query/hooks/useCertificate"
import { resolveCertificateParams } from "@/lib/api/certificate"
import { useEvents } from "@/lib/query/hooks/useEvents"
import { useSubmissionsByEvent } from "@/lib/query/hooks/useSubmissions"
import { matchesContactQuery } from "@/lib/search"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Checkbox } from "@/components/ui/checkbox"
import { Progress } from "@/components/ui/progress"
import { toast } from "sonner"
import { Award, RefreshCw, Check, ChevronsUpDown, Loader2 } from "lucide-react"

export interface IssueCertificateDialogProps {
    /** Pre-select an event in the Event combobox and lock it */
    defaultEventId?: string
    /** Label to show for the pre-selected event */
    defaultEventLabel?: string
    /** Open in single or bulk mode */
    defaultMode?: "single" | "bulk"
    /** Pre-populate the bulk selection with these contactIds */
    preSelectedContactIds?: string[]
    /** Map contactId → submissionId (critical for issuing) */
    submissionIdByContactId?: Record<string, string>
    /** List of contacts eligible to receive a certificate (those who submitted) */
    eligibleContacts?: { id: string; name: string; email?: string; phone?: string }[]
    /** Custom trigger element. Defaults to an "Issue Certificate" button */
    trigger?: React.ReactNode
    /** Called after a successful issue (single or bulk completion) */
    onSuccess?: () => void
}

export function IssueCertificateDialog({
    defaultEventId,
    defaultEventLabel,
    defaultMode,
    preSelectedContactIds,
    submissionIdByContactId,
    eligibleContacts = [],
    trigger,
    onSuccess,
}: IssueCertificateDialogProps) {

    const [open, setOpen] = useState(false)
    const [mode, setMode] = useState<"single" | "bulk">(defaultMode ?? "single")
    const [contactId, setContactId] = useState("")
    const [selectedContact, setSelectedContact] = useState<{ id: string; name: string; email?: string; phone?: string } | null>(null)
    const [contactSearchOpen, setContactSearchOpen] = useState(false)
    const [contactSearchVal, setContactSearchVal] = useState("")
    const [contactSearch, setContactSearch] = useState("")
    const [selectedContacts, setSelectedContacts] = useState<string[]>(preSelectedContactIds ?? [])
    const [cachedSubmissionMap, setCachedSubmissionMap] = useState<Record<string, string>>(submissionIdByContactId ?? {})
    const [eventId, setEventId] = useState(defaultEventId || "")
    const [selectedEventLabel, setSelectedEventLabel] = useState(defaultEventLabel || "")
    const [eventSearchOpen, setEventSearchOpen] = useState(false)
    const [bulkSearchVal, setBulkSearchVal] = useState("")
    const [bulkSearch, setBulkSearch] = useState("")
    const [bulkProgress, setBulkProgress] = useState<{ issued: number; total: number } | null>(null)

    const [paramOverrides, setParamOverrides] = useState<Record<string, string>>({})
    const [resolvedParams, setResolvedParams] = useState<{ resolved: Record<string, string>; missing: string[] } | null>(null)
    const [isResolvingParams, setIsResolvingParams] = useState(false)

    // Debounce single & bulk contact searches
    useEffect(() => {
        const timer = setTimeout(() => setContactSearch(contactSearchVal), 300)
        return () => clearTimeout(timer)
    }, [contactSearchVal])

    useEffect(() => {
        const timer = setTimeout(() => setBulkSearch(bulkSearchVal), 300)
        return () => clearTimeout(timer)
    }, [bulkSearchVal])

    // ── Data hooks ──────────────────────────────────────────────────────────
    const { data: events = [], isLoading: isLoadingEvents } = useEvents()

    const activeSearch = mode === "single" ? contactSearch : bulkSearch
    const {
        data: eventSubmissionsData,
        isLoading: isLoadingSubmissions,
        isFetching: isFetchingSubmissions,
    } = useSubmissionsByEvent(open ? eventId : "", {
        limit: 50,
        offset: 0,
        status: "SUBMITTED",
        search: activeSearch || undefined,
    })

    const isSearchingSingle =
        !!eventId && (isLoadingSubmissions || isFetchingSubmissions || contactSearchVal !== contactSearch)
    const isSearchingBulk =
        !!eventId && (isLoadingSubmissions || isFetchingSubmissions || bulkSearchVal !== bulkSearch)

    const queriedContacts = useMemo(() => {
        const items = eventSubmissionsData?.items ?? []
        const seen = new Set<string>()
        const list: { id: string; name: string; email?: string; phone?: string }[] = []
        for (const s of items) {
            if (!s.contact?.id || seen.has(s.contact.id)) continue
            seen.add(s.contact.id)
            list.push({
                id: s.contact.id,
                name: s.contact.name || "Unnamed",
                ...(s.contact.email && { email: s.contact.email }),
                ...(s.contact.phone && { phone: s.contact.phone }),
            })
        }
        return list
    }, [eventSubmissionsData])

    const queriedSubmissionMap = useMemo(() => {
        const map: Record<string, string> = {}
        for (const s of eventSubmissionsData?.items ?? []) {
            if (s.contact?.id && !map[s.contact.id]) {
                map[s.contact.id] = s.id
            }
        }
        return map
    }, [eventSubmissionsData])

    useEffect(() => {
        setCachedSubmissionMap((prev) => ({
            ...prev,
            ...(submissionIdByContactId ?? {}),
            ...queriedSubmissionMap,
        }))
    }, [submissionIdByContactId, queriedSubmissionMap])

    const effectiveSubmissionMap = useMemo(
        () => ({
            ...cachedSubmissionMap,
            ...(submissionIdByContactId ?? {}),
            ...queriedSubmissionMap,
        }),
        [cachedSubmissionMap, submissionIdByContactId, queriedSubmissionMap]
    )

    const singleContacts = useMemo(() => {
        if (queriedContacts.length > 0 || eventSubmissionsData) return queriedContacts
        if (!contactSearch) return eligibleContacts
        return eligibleContacts.filter((c) => matchesContactQuery(c, contactSearch))
    }, [queriedContacts, eventSubmissionsData, eligibleContacts, contactSearch])

    const bulkFilteredContacts = useMemo(() => {
        if (queriedContacts.length > 0 || eventSubmissionsData) return queriedContacts
        if (!bulkSearch) return eligibleContacts
        return eligibleContacts.filter((c) => matchesContactQuery(c, bulkSearch))
    }, [queriedContacts, eventSubmissionsData, eligibleContacts, bulkSearch])

    const issueSingle = useIssueCertificate(eventId)

    // ── Sync defaults ───────────────────────────────────────────────────────
    useEffect(() => {
        if (defaultEventId) {
            setEventId(defaultEventId)
            setSelectedEventLabel(defaultEventLabel ?? defaultEventId)
        }
    }, [defaultEventId, defaultEventLabel])

    useEffect(() => {
        if (open && preSelectedContactIds && preSelectedContactIds.length > 0) {
            setSelectedContacts(preSelectedContactIds)
            setMode("bulk")
        }
    }, [open, preSelectedContactIds])

    useEffect(() => {
        const submissionId = effectiveSubmissionMap[contactId]
        if (mode !== "single" || !contactId || !submissionId) {
            setResolvedParams(null)
            return
        }
        setIsResolvingParams(true)
        resolveCertificateParams(submissionId)
            .then(setResolvedParams)
            .catch(() => setResolvedParams(null))
            .finally(() => setIsResolvingParams(false))
    }, [contactId, mode, effectiveSubmissionMap])

    // ── Core logic ──────────────────────────────────────────────────────────
    async function handleIssue() {
        if (mode === "single") {
            const submissionId = effectiveSubmissionMap[contactId]
            if (!submissionId) {
                toast.error("No submission found for this contact.")
                return
            }

            const fullOverrides = {
                ...(resolvedParams?.resolved || {}),
                ...paramOverrides
            }

            issueSingle.mutate({ submissionId, paramOverrides: fullOverrides }, {
                onSuccess: () => {
                    const c = selectedContact ?? singleContacts.find(c => c.id === contactId)
                    toast.success(`Certificate queued for ${c?.name || "contact"}.`)
                    setOpen(false)
                    onSuccess?.()
                },
                onError: (err: Error) => {
                    toast.error(err.message || "Failed to issue certificate.")
                },
            })
        } else {
            // Bulk: loop sequentially
            const contactsWithSubmissions = selectedContacts.filter(cId => !!effectiveSubmissionMap[cId])
            const results: { contactId: string; success: boolean; error?: string }[] = []
            setBulkProgress({ issued: 0, total: contactsWithSubmissions.length })

            for (let i = 0; i < contactsWithSubmissions.length; i++) {
                const cId = contactsWithSubmissions[i]
                const submissionId = effectiveSubmissionMap[cId]
                try {
                    await issueSingle.mutateAsync(submissionId)
                    results.push({ contactId: cId, success: true })
                } catch (err: any) {
                    results.push({ contactId: cId, success: false, error: err.message })
                }
                setBulkProgress({ issued: i + 1, total: contactsWithSubmissions.length })
            }

            setBulkProgress(null)
            setOpen(false)
            setSelectedContacts([])

            const successCount = results.filter(r => r.success).length
            const failCount = results.filter(r => !r.success).length
            if (failCount === 0) {
                toast(`${successCount} certificate(s) queued.`)
                onSuccess?.()
            } else {
                toast.error(`${successCount} queued, ${failCount} failed.`)
                if (successCount > 0) onSuccess?.()
            }
        }
    }

    // ── Disabled logic ──────────────────────────────────────────────────────
    const hasUnfilledMissing = mode === "single" && resolvedParams
        ? resolvedParams.missing.some(field => !paramOverrides[field]?.trim())
        : false

    const issueDisabled =
        (mode === "single" && (!contactId || !effectiveSubmissionMap[contactId])) ||
        (mode === "bulk" && selectedContacts.filter(cId => !!effectiveSubmissionMap[cId]).length === 0) ||
        issueSingle.isPending ||
        bulkProgress !== null ||
        hasUnfilledMissing

    return (
        <Dialog open={open} onOpenChange={(val) => {
            setOpen(val)
            if (!val) {
                if (!defaultEventId) {
                    setEventId("")
                    setSelectedEventLabel("")
                }
                setContactId("")
                setSelectedContact(null)
                setContactSearchOpen(false)
                setContactSearchVal("")
                setContactSearch("")
                setSelectedContacts(preSelectedContactIds ?? [])
                setBulkSearchVal("")
                setBulkSearch("")
                setParamOverrides({})
                setResolvedParams(null)
                if (!defaultMode) setMode("single")
                setBulkProgress(null)
                issueSingle.reset()
            }
        }}>
            <DialogTrigger asChild>
                {trigger ?? (
                    <Button><Award className="h-4 w-4 mr-2" />Issue Certificate</Button>
                )}
            </DialogTrigger>
            <DialogContent className="max-w-3xl">
                <DialogHeader>
                    <DialogTitle>Issue Certificate</DialogTitle>
                    <DialogDescription>Issue a certificate to a contact based on their event submission</DialogDescription>
                </DialogHeader>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-4 max-h-[70vh] overflow-y-auto overflow-x-hidden p-1">
                    {/* Left Column - Settings */}
                    <div className="space-y-4 md:border-r md:pr-6">
                        <h3 className="font-semibold text-sm mb-3">Certificate Settings</h3>

                        {/* Toggle Mode */}
                        <div className="flex gap-2 mb-4 p-1 bg-muted rounded-lg w-max">
                            <Button variant={mode === "single" ? "secondary" : "ghost"} size="sm" onClick={() => setMode("single")}>Single</Button>
                            <Button variant={mode === "bulk" ? "secondary" : "ghost"} size="sm" onClick={() => setMode("bulk")}>Bulk</Button>
                        </div>

                        {/* Event combobox */}
                        <div className="space-y-2 flex flex-col">
                            <label className="text-sm font-medium">Event</label>
                            {defaultEventId ? (
                                <div className="flex items-center gap-2 px-3 py-2 border rounded-md bg-muted/50 text-sm">
                                    <span className="truncate flex-1">{selectedEventLabel}</span>
                                    <Badge variant="secondary" className="text-[10px] shrink-0">Locked</Badge>
                                </div>
                            ) : (
                                <Popover open={eventSearchOpen} onOpenChange={setEventSearchOpen}>
                                    <PopoverTrigger asChild>
                                        <Button variant="outline" role="combobox" aria-expanded={eventSearchOpen} className="w-full justify-between overflow-hidden">
                                            <span className="truncate">{eventId ? selectedEventLabel : "Search event..."}</span>
                                            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-[300px] p-0" align="start">
                                        <Command>
                                            <CommandInput placeholder="Search event..." />
                                            <CommandList>
                                                <CommandEmpty>No event found.</CommandEmpty>
                                                <CommandGroup>
                                                    {isLoadingEvents ? (
                                                        <div className="p-4 text-sm text-center text-muted-foreground">Loading events...</div>
                                                    ) : (
                                                        events.map((ev) => (
                                                            <CommandItem key={ev.id} value={ev.title} onSelect={() => {
                                                                setEventId(ev.id)
                                                                setSelectedEventLabel(ev.title)
                                                                setContactId("")
                                                                setSelectedContact(null)
                                                                setSelectedContacts([])
                                                                setParamOverrides({})
                                                                setResolvedParams(null)
                                                                setEventSearchOpen(false)
                                                            }}>
                                                                <Check className={cn("mr-2 h-4 w-4", eventId === ev.id ? "opacity-100" : "opacity-0")} />
                                                                <div className="flex flex-1 items-center justify-between overflow-hidden gap-2">
                                                                    <span className="truncate">{ev.title}</span>
                                                                    <Badge variant="secondary" className="flex-shrink-0 text-[10px]">{ev.status}</Badge>
                                                                </div>
                                                            </CommandItem>
                                                        ))
                                                    )}
                                                </CommandGroup>
                                            </CommandList>
                                        </Command>
                                    </PopoverContent>
                                </Popover>
                            )}
                        </div>

                        {/* Info note */}
                        <div className="rounded-md border bg-muted/30 p-3">
                            <p className="text-xs text-muted-foreground">
                                Certificates are issued per submission. Only contacts with a completed submission can receive one.
                            </p>
                        </div>

                        {/* ── Params Preview ─────────────────────── */}
                        {mode === "single" && contactId && (
                            <div className="space-y-3">
                                <div className="flex items-center gap-2">
                                    <label className="text-sm font-medium">Certificate Parameters</label>
                                    {isResolvingParams && <RefreshCw className="h-3 w-3 animate-spin text-muted-foreground" />}
                                </div>

                                {resolvedParams && !isResolvingParams && (
                                    <div className="rounded-md border bg-muted/30 p-3 space-y-2">
                                        {Object.entries(resolvedParams.resolved).map(([key, value]) => (
                                            <div key={key} className="flex items-start gap-2 text-xs">
                                                <span className="text-muted-foreground capitalize min-w-[80px] shrink-0 pt-0.5">
                                                    {key}
                                                </span>
                                                <span className="text-foreground font-medium break-all">
                                                    {value || <span className="text-muted-foreground italic">empty</span>}
                                                </span>
                                            </div>
                                        ))}

                                        {resolvedParams.missing.length > 0 && (
                                            <div className="border-t pt-2 mt-2">
                                                <p className="text-xs font-semibold text-amber-600 mb-2 flex items-center gap-1">
                                                    <span>⚠</span>
                                                    {resolvedParams.missing.length} field{resolvedParams.missing.length !== 1 ? "s" : ""} missing
                                                </p>
                                                {resolvedParams.missing.map((field) => (
                                                    <div key={field} className="space-y-1 mb-2">
                                                        <label className="text-xs font-medium capitalize text-muted-foreground">{field}</label>
                                                        <Input
                                                            className="h-7 text-xs"
                                                            placeholder={`Enter ${field}...`}
                                                            value={paramOverrides[field] ?? ""}
                                                            onChange={(e) => setParamOverrides(prev => ({ ...prev, [field]: e.target.value }))}
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {resolvedParams.missing.length === 0 && (
                                            <p className="text-xs text-green-600 flex items-center gap-1 pt-1 border-t">
                                                <Check className="h-3 w-3" /> All params resolved automatically
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Right Column - Recipients */}
                    <div className="space-y-4">
                        {mode === "single" ? (
                            <>
                                <h3 className="font-semibold text-sm mb-3">Recipient</h3>
                                <div className="space-y-2 flex flex-col">
                                    <label className="text-sm font-medium">Contact</label>
                                    <Popover open={contactSearchOpen} onOpenChange={setContactSearchOpen}>
                                        <PopoverTrigger asChild>
                                            <Button
                                                variant="outline"
                                                role="combobox"
                                                disabled={!eventId}
                                                className="w-full justify-between overflow-hidden"
                                            >
                                                <span className="truncate">
                                                    {!eventId
                                                        ? "Select an event first..."
                                                        : contactId && selectedContact
                                                            ? (selectedContact.name || selectedContact.email || selectedContact.phone || "Unknown")
                                                            : "Search contact..."}
                                                </span>
                                                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-[320px] p-0" align="start">
                                            <Command shouldFilter={false}>
                                                <CommandInput
                                                    placeholder="Search by name, email, or phone..."
                                                    value={contactSearchVal}
                                                    onValueChange={setContactSearchVal}
                                                />
                                                <CommandList>
                                                    {isSearchingSingle ? (
                                                        <div className="flex items-center justify-center gap-2 p-4 text-sm text-muted-foreground">
                                                            <Loader2 className="h-4 w-4 animate-spin" />
                                                            <span>Searching contacts...</span>
                                                        </div>
                                                    ) : singleContacts.length === 0 ? (
                                                        <div className="py-6 text-center text-sm text-muted-foreground">
                                                            No eligible submissions found.
                                                        </div>
                                                    ) : (
                                                        <CommandGroup>
                                                            {singleContacts.map((c) => (
                                                                <CommandItem
                                                                    key={c.id}
                                                                    value={c.id}
                                                                    onSelect={() => {
                                                                        setContactId(c.id)
                                                                        setSelectedContact(c)
                                                                        setContactSearchOpen(false)
                                                                        setContactSearchVal("")
                                                                        setContactSearch("")
                                                                    }}
                                                                >
                                                                    <Check className={cn("mr-2 h-4 w-4 shrink-0", contactId === c.id ? "opacity-100" : "opacity-0")} />
                                                                    <div className="flex flex-col overflow-hidden">
                                                                        <span className="font-medium truncate">{c.name || "Unnamed"}</span>
                                                                        <span className="text-xs text-muted-foreground truncate">
                                                                            {[c.email, c.phone].filter(Boolean).join(" • ") || "No email or phone"}
                                                                        </span>
                                                                    </div>
                                                                </CommandItem>
                                                            ))}
                                                        </CommandGroup>
                                                    )}
                                                </CommandList>
                                            </Command>
                                        </PopoverContent>
                                    </Popover>
                                </div>
                                {/* Single Contact Preview Card */}
                                {contactId && (() => {
                                    const c = (selectedContact?.id === contactId ? selectedContact : null) ?? singleContacts.find(x => x.id === contactId)
                                    if (!c) return null
                                    return (
                                        <div className="flex items-center gap-4 mt-4 p-4 border rounded-lg bg-muted/20">
                                            <div className="h-10 w-10 shrink-0 rounded-full bg-primary/10 flex items-center justify-center font-bold text-primary">
                                                {(c.name?.charAt(0) || "?").toUpperCase()}
                                            </div>
                                            <div className="flex flex-col overflow-hidden">
                                                <span className="font-bold truncate">{c.name || "Unnamed"}</span>
                                                <span className="text-xs text-muted-foreground truncate">
                                                    {[c.email, c.phone].filter(Boolean).join(" • ") || "—"}
                                                </span>
                                            </div>
                                            <Badge variant="secondary" className="ml-auto text-[10px] shrink-0">Eligible</Badge>
                                        </div>
                                    )
                                })()}
                            </>
                        ) : (
                            <div className="flex flex-col h-full">
                                <h3 className="font-semibold text-sm mb-3">Recipients ({selectedContacts.filter(cId => !!effectiveSubmissionMap[cId]).length} eligible selected)</h3>
                                <Input placeholder="Search by name, email, or phone..." value={bulkSearchVal} onChange={(e) => setBulkSearchVal(e.target.value)} />
                                <div className="flex items-center justify-between mt-2">
                                    <Button variant="ghost" size="sm" className="h-8 text-xs px-2" onClick={() => {
                                        const eligibleIds = bulkFilteredContacts
                                            .filter((c: any) => !!effectiveSubmissionMap[c.id])
                                            .map((c: any) => c.id)
                                        setSelectedContacts(eligibleIds)
                                    }}>Select All Eligible</Button>
                                    <Button variant="ghost" size="sm" className="h-8 text-xs px-2" onClick={() => setSelectedContacts([])}>Deselect All</Button>
                                </div>
                                <div className="max-h-64 overflow-y-auto border rounded-md mt-2 flex-1">
                                    {isSearchingBulk ? (
                                        <div className="flex items-center justify-center gap-2 p-4 text-sm text-muted-foreground">
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                            <span>Searching contacts...</span>
                                        </div>
                                    ) : bulkFilteredContacts.length === 0 ? (
                                        <div className="p-4 text-center text-sm text-muted-foreground">No eligible contacts found...</div>
                                    ) : null}
                                    {!isSearchingBulk && bulkFilteredContacts.map((c: any) => {
                                        const hasSubmission = !!effectiveSubmissionMap[c.id]
                                        return (
                                            <div
                                                key={c.id}
                                                className={cn(
                                                    "flex items-center gap-3 px-3 py-2 border-b last:border-0",
                                                    hasSubmission
                                                        ? "hover:bg-accent cursor-pointer"
                                                        : "opacity-50 cursor-not-allowed"
                                                )}
                                                onClick={() => {
                                                    if (!hasSubmission) return
                                                    setSelectedContacts(prev =>
                                                        prev.includes(c.id) ? prev.filter(id => id !== c.id) : [...prev, c.id]
                                                    )
                                                }}
                                            >
                                                <Checkbox
                                                    checked={selectedContacts.includes(c.id)}
                                                    disabled={!hasSubmission}
                                                    onCheckedChange={(checked) => {
                                                        if (!hasSubmission) return
                                                        if (checked) setSelectedContacts(prev => [...prev, c.id])
                                                        else setSelectedContacts(prev => prev.filter(id => id !== c.id))
                                                    }}
                                                />
                                                <div className="flex flex-col flex-1 overflow-hidden">
                                                    <span className="font-bold text-sm truncate">{c.name || "Unnamed"}</span>
                                                    <span className="text-xs text-muted-foreground truncate">
                                                        {[c.email, c.phone].filter(Boolean).join(" • ")}
                                                    </span>
                                                </div>
                                                {!hasSubmission && (
                                                    <span className="text-[10px] text-muted-foreground shrink-0">No submission</span>
                                                )}
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Footer */}
                <div className="border-t pt-4 mt-2 flex flex-col md:flex-row items-center justify-between gap-4">
                    <div className="flex-1 flex flex-col justify-center w-full">
                        {bulkProgress !== null ? (
                            <div className="w-full max-w-sm space-y-1">
                                <div className="text-sm font-medium">Issuing... {bulkProgress.issued}/{bulkProgress.total}</div>
                                <Progress value={(bulkProgress.issued / bulkProgress.total) * 100} className="h-2" />
                            </div>
                        ) : (
                            <div className="text-sm text-muted-foreground">
                                {mode === "single" ? (
                                    contactId
                                        ? effectiveSubmissionMap[contactId]
                                            ? "Ready to issue"
                                            : "No submission for this contact"
                                        : "No contact selected"
                                ) : (
                                    `Issuing to ${selectedContacts.filter(cId => !!effectiveSubmissionMap[cId]).length} contact(s)`
                                )}
                            </div>
                        )}
                    </div>
                    <div className="flex items-center gap-2 w-full md:w-auto">
                        <Button variant="outline" onClick={() => setOpen(false)} disabled={bulkProgress !== null || issueSingle.isPending}>Cancel</Button>
                        <Button
                            disabled={issueDisabled}
                            onClick={handleIssue}
                            className="w-full md:w-auto min-w-[140px]"
                        >
                            {(issueSingle.isPending || bulkProgress !== null) ? (
                                <><RefreshCw className="mr-2 h-4 w-4 animate-spin" />Issuing...</>
                            ) : (
                                <><Award className="mr-2 h-4 w-4" />{mode === "single" ? "Issue Certificate" : `Issue to ${selectedContacts.filter(cId => !!submissionIdByContactId?.[cId]).length} Contacts`}</>
                            )}
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    )
}
