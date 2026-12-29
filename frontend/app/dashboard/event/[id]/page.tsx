"use client"

import { useMemo, useState, useEffect } from "react"
import { useParams } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"

import { Skeleton } from "@/components/ui/skeleton"
import {
    Users,
    MousePointer,
    CheckCircle,
    TrendingUp,
    Edit,
    BarChart3,
    Copy,
    ArrowLeft,
    ExternalLink,
    FileText,
    CreditCard,
    Award,
    Lock,
    MoreVertical,
} from "lucide-react"
import Link from "next/link"
import { toast } from "sonner"
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
} from "@/components/ui/dropdown-menu"

import { useEvent, useCloseEvent } from "@/lib/query/hooks/useEvents"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useEventAnalytics } from "@/lib/query/hooks/useAnalytics"
import { useSubmissionsByEvent } from "@/lib/query/hooks/useSubmissions"
import { EventBulkMessageButton } from "@/components/event-bulk-message-button"
import { useExportSubmissions, useExportLogs } from "@/lib/query/hooks/useExport"
import { format } from "date-fns"
import { SubmissionTable } from "@/components/submission-table"
import { ExportButton } from "@/components/export-button"
import { ExportLogTable } from "@/components/export-log-table"
import { useCurrentRole } from "@/lib/hooks/useCurrentRole"

const statusColor: Record<string, string> = {
    DRAFT: "bg-yellow-100 text-yellow-800 border-yellow-200",
    ACTIVE: "bg-green-100 text-green-800 border-green-200",
    CLOSED: "bg-gray-100 text-gray-800 border-gray-200",
}



export default function EventDetailPage() {
    const params = useParams()
    const id = params.id as string

    const [submissionPage, setSubmissionPage] = useState(0);
    const [isCloseDialogOpen, setIsCloseDialogOpen] = useState(false);
    const PAGE_SIZE = 20;

    const [search, setSearch] = useState("")
    const [debouncedSearch, setDebouncedSearch] = useState("")
    const [statusFilter, setStatusFilter] = useState("ALL")
    const [paymentStatusFilter, setPaymentStatusFilter] = useState("ALL")
    const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc")
    const [sortBy, setSortBy] = useState<string>("submittedAt")

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(search)
            setSubmissionPage(0)
        }, 300)
        return () => clearTimeout(timer)
    }, [search])

    const { role } = useCurrentRole()
    const canManage = role === "OWNER" || role === "ADMIN"

    const { data: event, isLoading: isLoadingEvent } = useEvent(id)
    const { mutate: closeEvent, isPending: isClosing } = useCloseEvent(id)
    const { data: analytics, isLoading: isLoadingAnalytics } = useEventAnalytics(id)
    const { data: submissionsResult, isLoading: isLoadingSubmissions, isFetching: isFetchingSubmissions } = useSubmissionsByEvent(id, {
        limit: PAGE_SIZE,
        offset: (submissionPage) * PAGE_SIZE,
        status: statusFilter,
        search: debouncedSearch || undefined,
        paymentStatus: paymentStatusFilter === "ALL" ? undefined : paymentStatusFilter,
        sortOrder,
        sortBy,
    })

    // Export
    const { mutate: triggerExport, isPending: isExporting } = useExportSubmissions(id)
    const { data: exportLogs = [], isLoading: isLoadingExportLogs } = useExportLogs(id, canManage)

    const totalCount = submissionsResult?.total ?? 0;

    const submissions = useMemo(
        () => submissionsResult?.items ?? [],
        [submissionsResult]
    )

    // Only show full page skeleton if we don't have event metadata yet
    const isInitialLoading = isLoadingEvent || (!event && isLoadingAnalytics)

    const conversionRate =
        analytics && analytics.totalVisits > 0
            ? ((((event?.paymentEnabled ? (analytics.totalPaid ?? 0) : analytics.totalSubmitted) ?? 0) / analytics.totalVisits) * 100).toFixed(1) + "%"
            : "0.0%"

    const handleCopyUrl = () => {
        if (!event) return
        const url = `${window.location.origin}/form/${event.slug}`
        navigator.clipboard.writeText(url)
        toast("Form URL copied to clipboard.")
    }

    const handleExport = () => {
        triggerExport(undefined, {
            onSuccess: ({ fileName }) => {
                toast.success(`Exported successfully — ${fileName}`)
            },
            onError: (err: Error) => {
                toast.error(err.message ?? "Export failed. Please try again.")
            },
        })
    }

    const handleCloseEvent = () => {
        closeEvent(undefined, {
            onSuccess: () => {
                toast.success("Event closed successfully.")
                setIsCloseDialogOpen(false)
            },
            onError: (err: any) => {
                toast.error(err.message ?? "Failed to close event. Please try again.")
            }
        })
    }

    /* ────────────────────── Loading state ────────────────────── */
    if (isInitialLoading) {
        return (
            <div className="space-y-8">
                {/* Header skeleton */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-center space-x-4">
                        <Skeleton className="h-10 w-10 rounded-md" />
                        <div className="space-y-2">
                            <Skeleton className="h-8 w-64" />
                            <Skeleton className="h-4 w-40" />
                        </div>
                    </div>
                    <div className="flex gap-2">
                        <Skeleton className="h-10 w-28" />
                        <Skeleton className="h-10 w-36" />
                        <Skeleton className="h-10 w-36" />
                    </div>
                </div>

                {/* Stats skeleton */}
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {Array.from({ length: 4 }).map((_, i) => (
                        <Skeleton key={i} className="h-[120px] rounded-xl" />
                    ))}
                </div>

                {/* Quick info skeleton */}
                <Skeleton className="h-[160px] rounded-xl" />

                {/* Table skeleton */}
                <Skeleton className="h-[320px] rounded-xl" />
            </div>
        )
    }

    /* ────────────────────── Rendered page ────────────────────── */
    return (
        <div className="space-y-8">
            {/* ─── SECTION A — Header ─────────────────────── */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center space-x-4">
                    <Button variant="ghost" size="icon" asChild>
                        <Link href="/dashboard/events">
                            <ArrowLeft className="h-4 w-4" />
                        </Link>
                    </Button>
                    <div>
                        <div className="flex items-center gap-3">
                            <h1 className="text-3xl font-bold tracking-tight">
                                {event?.title}
                            </h1>
                            <Badge className={statusColor[event?.status ?? "DRAFT"]}>
                                {event?.status
                                    ? event.status.charAt(0) + event.status.slice(1).toLowerCase()
                                    : "—"}
                            </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground mt-1">
                            Created{" "}
                            {event?.createdAt
                                ? format(new Date(event.createdAt), "MMM dd, yyyy")
                                : "—"}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="outline" size="icon" className="h-9 w-9">
                                <MoreVertical className="h-4 w-4" />
                                <span className="sr-only">Actions</span>
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuItem onClick={handleCopyUrl}>
                                <Copy className="mr-2 h-4 w-4" />
                                Copy Form URL
                            </DropdownMenuItem>
                            <EventBulkMessageButton eventId={id} eventTitle={event?.title} asDropdownItem />
                            <ExportButton
                                eventName={event?.title ?? "this event"}
                                onConfirm={handleExport}
                                isExporting={isExporting}
                                asDropdownItem
                            />
                            {event?.status === "ACTIVE" && (
                                <DropdownMenuItem
                                    className="text-destructive focus:text-destructive focus:bg-destructive/10"
                                    onSelect={(e) => {
                                        e.preventDefault()
                                        setIsCloseDialogOpen(true)
                                    }}
                                >
                                    <Lock className="mr-2 h-4 w-4" />
                                    Close Event
                                </DropdownMenuItem>
                            )}
                            <DropdownMenuItem asChild>
                                <Link href={`/dashboard/event/${id}/edit`}>
                                    <Edit className="mr-2 h-4 w-4" />
                                    Edit Form
                                </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                                <Link href={`/dashboard/event/${id}/analytics`}>
                                    <BarChart3 className="mr-2 h-4 w-4" />
                                    View Analytics
                                </Link>
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>

            {/* ─── SECTION B — Stats row ───────────────────── */}
            <Card>
                <CardContent className="p-3">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x divide-border">
                        <div className=" lg:px-4">
                            <div className="flex items-center gap-2">
                                <div className="text-xl font-bold">
                                    {analytics?.totalVisits ?? 0}
                                </div>
                                <div className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                                    Total Visitors
                                    <Users className="h-4 w-4 text-blue-600" />
                                </div>
                            </div>
                        </div>

                        <div className=" lg:px-4">
                            <div className="flex items-center gap-2">
                                <div className="text-xl font-bold">
                                    {analytics?.totalStarted ?? 0}
                                </div>
                                <div className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                                    Started
                                    <MousePointer className="h-4 w-4 text-yellow-600" />
                                </div>

                            </div>

                        </div>

                        <div className=" lg:px-4">
                            <div className="flex items-center gap-2">
                                <div className="text-xl font-bold">
                                    {event?.paymentEnabled
                                        ? (analytics?.totalPaid ?? 0)
                                        : (analytics?.totalSubmitted ?? 0)}
                                </div>
                                <div className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                                    {event?.paymentEnabled ? "Paid Registrations" : "Submitted"}
                                    <CheckCircle className="h-4 w-4 text-green-600" />
                                </div>

                            </div>
                        </div>

                        <div className=" lg:px-4">
                            <div className="flex items-center gap-2">
                                <div className="text-xl font-bold">{conversionRate}</div>
                                <div className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                                    Conversion Rate
                                    <TrendingUp className="h-4 w-4 text-purple-600" />
                                </div>
                            </div>

                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* ─── SECTION C — Quick Info ──────────────────── */}
            <Card>
                <CardHeader>
                    <CardTitle>Quick Info</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid gap-4 sm:grid-cols-3">
                        <div className="flex items-start gap-3">
                            <ExternalLink className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
                            <div className="min-w-0">
                                <p className="text-sm font-medium text-muted-foreground">
                                    Form URL
                                </p>
                                <a
                                    href={`/form/${event?.slug}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-sm text-primary underline underline-offset-4 break-all"
                                >
                                    {typeof window !== "undefined"
                                        ? `${window.location.origin}/form/${event?.slug}`
                                        : `/form/${event?.slug}`}
                                </a>
                            </div>
                        </div>

                        <div className="flex items-start gap-3">
                            <Award className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
                            <div>
                                <p className="text-sm font-medium text-muted-foreground">
                                    Certificate Template
                                </p>
                                <p className="text-sm">
                                    {event?.templateType
                                        ? event.templateType.charAt(0) +
                                        event.templateType.slice(1).toLowerCase()
                                        : "—"}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-start gap-3">
                            <CreditCard className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
                            <div>
                                <p className="text-sm font-medium text-muted-foreground">
                                    Payment Enabled
                                </p>
                                <p className="text-sm">
                                    {event?.paymentEnabled ? "Yes" : "No"}
                                </p>
                            </div>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* ─── SECTION D — Submissions ─────────── */}
            <SubmissionTable
                submissions={submissions}
                paymentEnabled={event?.paymentEnabled ?? false}
                paginated={true}
                title="All Submissions"
                totalCount={totalCount}
                currentPage={submissionPage}
                pageSize={PAGE_SIZE}
                onPageChange={setSubmissionPage}
                isLoading={isFetchingSubmissions || search !== debouncedSearch}
                search={search}
                onSearchChange={setSearch}
                statusFilter={statusFilter}
                onStatusFilterChange={(status) => {
                    setStatusFilter(status)
                    setSubmissionPage(0)
                }}
                paymentStatusFilter={paymentStatusFilter}
                onPaymentStatusFilterChange={(payStatus) => {
                    setPaymentStatusFilter(payStatus)
                    setSubmissionPage(0)
                }}
                sortOrder={sortOrder}
                onSortOrderChange={(order) => {
                    setSortOrder(order)
                    setSubmissionPage(0)
                }}
                sortBy={sortBy}
                onSortByChange={(field) => {
                    setSortBy(field)
                    setSubmissionPage(0)
                }}
            />

            {/* ─── SECTION E — Export History ──────── */}
            {canManage && (
                <ExportLogTable
                    logs={exportLogs}
                    isLoading={isLoadingExportLogs}
                />
            )}

            <AlertDialog
                open={isCloseDialogOpen}
                onOpenChange={setIsCloseDialogOpen}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Close Event?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Are you sure you want to close this event? Closing the event will stop accepting new form submissions. Users visiting the link will be notified that the event registration is closed. This action is irreversible.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isClosing}>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-red-600 hover:bg-red-700 text-white"
                            disabled={isClosing}
                            onClick={handleCloseEvent}
                        >
                            {isClosing ? "Closing..." : "Close Event"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}
