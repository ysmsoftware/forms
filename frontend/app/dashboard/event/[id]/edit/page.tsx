"use client"

import { useState, useEffect, useRef } from "react"
import { useParams, useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { DragDropContext, Droppable, Draggable, type DropResult } from "@hello-pangea/dnd"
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
import {
    Plus,
    GripVertical,
    Type,
    Hash,
    Mail,
    Calendar,
    FileText,
    CheckSquare,
    Circle,
    ChevronDown,
    Upload,
    Trash2,
    Save,
    ArrowLeft,
    Globe,
    Lock,
    XCircle,
    AlertCircle,
    Image as ImageIcon,
    X,
    Loader2,
} from "lucide-react"
import Link from "next/link"
import { toast } from "sonner"
import { getEventById, updateEvent, publishEvent, closeEvent } from "@/lib/api/events"
import { useQueryClient } from "@tanstack/react-query"
import { queryKeys } from "@/lib/query/keys"
import { getFormByEventId, updateForm, publishForm, createForm } from "@/lib/api/forms"
import type { Event, Form, FormFieldInput } from "@/lib/types/api"
import { getStatusColor } from "@/lib/event-utils"
import { useFormBuilder, FIELD_TYPES, type LocalField, type LocalStep } from "@/lib/hooks/useFormBuilder"
import { PatternBuilder } from "@/components/pattern-builder"
import { useUploadFileAdmin } from "@/lib/query/hooks/useFiles"
import RoleGuard from "@/components/role-guard"


const TEMPLATE_TYPES = ["COMPLETION", "ACHIEVEMENT", "WORKSHOP", "INTERNSHIP", "APPOINTMENT"] as const

function EditEventPage() {
    const qc = useQueryClient()
    const params = useParams()
    const router = useRouter()
    const id = params.id as string

    const [isLoading, setIsLoading] = useState(true)
    const [isSaving, setIsSaving] = useState(false)
    const [isPublishing, setIsPublishing] = useState(false)
    const [isClosing, setIsClosing] = useState(false)
    const [showCloseConfirm, setShowCloseConfirm] = useState(false)
    const editRef = useRef<HTMLDivElement>(null)

    // Banner state
    const [bannerUrl, setBannerUrl] = useState<string | null>(null)   // current saved URL
    const [bannerFile, setBannerFile] = useState<File | null>(null)   // new file selected by user
    const [isUploadingBanner, setIsUploadingBanner] = useState(false)
    const { mutateAsync: uploadAdmin } = useUploadFileAdmin()

    const [event, setEvent] = useState<Event | null>(null)
    const [eventForm, setEventForm] = useState({
        title: "",
        description: "",
        templateType: "COMPLETION" as typeof TEMPLATE_TYPES[number],
        enablePayment: false,
        paymentAmount: "",
        paymentCurrency: "INR",
        paymentDescription: "",
        thankYouMessage: "",
    })

    const [form, setForm] = useState<Form | null>(null)
    const fb = useFormBuilder()
    const {
        formFields,
        selectedField,
        setSelectedField,
        isMultiStep,
        steps,
        activeStepId,
        setActiveStepId,
        editingStepId,
        setEditingStepId,
        handleToggleMultiStep,
        addStep,
        removeStep,
        updateStep,
        addField,
        updateField,
        removeField,
        onDragEnd,
        toBackendPayload,
        activeStepIndex,
        currentFields
    } = fb

    useEffect(() => {
        Promise.all([
            getEventById(id),
            getFormByEventId(id).catch(() => null),
        ])
            .then(([eventData, formData]) => {
                setEvent(eventData)
                setEventForm({
                    title: eventData.title,
                    description: eventData.description ?? "",
                    templateType: eventData.templateType ?? "COMPLETION",
                    enablePayment: eventData.paymentEnabled ?? false,
                    paymentAmount: String(eventData.paymentConfig?.amount ?? ""),
                    paymentCurrency: eventData.paymentConfig?.currency ?? "INR",
                    paymentDescription: eventData.paymentConfig?.description ?? "",
                    thankYouMessage: eventData.thankYouMessage ?? "We've received your submission for {eventTitle}. Our team will contact you soon with further details.",
                })
                // Initialise banner from existing event data
                setBannerUrl(eventData.bannerUrl ?? null)
                if (formData) {
                    setForm(formData)
                    fb.loadFromBackend(formData)
                }
            })
            .catch((err) => toast.error(err.message))
            .finally(() => setIsLoading(false))
    }, [id])


    const handleSaveEvent = async () => {
        if (!eventForm.title.trim()) { toast.error("Event title is required."); return }
        setIsSaving(true)
        try {
            // ── Banner handling ──────────────────────────────────────────────
            let resolvedBannerUrl: string | null | undefined = undefined // undefined = no change

            if (bannerFile) {
                // User selected a new image — upload it
                setIsUploadingBanner(true)
                try {
                    const result = await uploadAdmin({
                        file: bannerFile,
                        context: "EVENT_ASSET",
                        eventId: id,
                        eventSlug: event?.slug,
                    })
                    resolvedBannerUrl = result.url
                    setBannerUrl(result.url)
                    setBannerFile(null)
                } catch (uploadErr: any) {
                    toast.error("Banner upload failed", { description: uploadErr.message })
                    return // abort save if upload fails
                } finally {
                    setIsUploadingBanner(false)
                }
            } else if (bannerUrl === null) {
                // User explicitly removed the banner
                resolvedBannerUrl = null
            }

            const payload: any = {
                title: eventForm.title,
                description: eventForm.description,
                templateType: eventForm.templateType,
                paymentEnabled: eventForm.enablePayment,
                thankYouMessage: eventForm.thankYouMessage,
            }
            // Only include bannerUrl in payload when it was changed
            if (resolvedBannerUrl !== undefined) {
                payload.bannerUrl = resolvedBannerUrl
            }
            if (eventForm.enablePayment && eventForm.paymentAmount) {
                payload.paymentConfig = {
                    amount: Number(eventForm.paymentAmount),
                    currency: eventForm.paymentCurrency,
                    description: eventForm.paymentDescription || undefined,
                }
            }
            const updated = await updateEvent(id, payload)
            setEvent(updated)
            qc.invalidateQueries({ queryKey: queryKeys.events.detail(id) })
            qc.invalidateQueries({ queryKey: queryKeys.events.list() })
            toast.success("Event details saved.")
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setIsSaving(false)
        }
    }

    const handleSaveForm = async () => {
        // Guard: form fields cannot be edited on an Active event
        if (event?.status === "ACTIVE") {
            toast.error("Form fields cannot be edited while the event is Active. Close the event first to make changes.")
            return
        }

        if (!isMultiStep && formFields.length === 0) { toast.error("Add at least one field."); return }
        if (isMultiStep) {
            if (steps.length === 0) { toast.error("Add at least one step."); return }
            if (steps.some(s => s.fields.length === 0)) { toast.error("Each step must have at least one field."); return }
        }
        setIsSaving(true)
        try {
            const payload = toBackendPayload()
            if (form) {
                const updated = await updateForm(id, payload)
                setForm(updated)
            } else {
                const created = await createForm(id, payload)
                setForm(created)
            }
            toast.success("Form fields saved.")
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setIsSaving(false)
        }
    }

    const handlePublish = async () => {
        if (event?.status === "ACTIVE") {
            toast.error("This event is already Active and published.")
            return
        }

        if (!isMultiStep && formFields.length === 0) { toast.error("Add at least one form field before publishing."); return }
        if (isMultiStep) {
            if (steps.length === 0) { toast.error("Add at least one step before publishing."); return }
            if (steps.some(s => s.fields.length === 0)) { toast.error("Each step must have at least one field."); return }
        }
        setIsPublishing(true)
        try {
            const payload = toBackendPayload()
            let currentForm = form
            if (!currentForm) {
                currentForm = await createForm(id, payload)
                setForm(currentForm)
            } else {
                currentForm = await updateForm(id, payload)
                setForm(currentForm)
            }
            // Publish event first — backend requires event ACTIVE before form can be published
            const updatedEvent = await publishEvent(id)
            setEvent(updatedEvent)
            // Now publish form
            await publishForm(currentForm.id)
            qc.invalidateQueries({ queryKey: queryKeys.events.detail(id) })
            qc.invalidateQueries({ queryKey: queryKeys.events.list() })
            toast.success("Event is now live!")
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setIsPublishing(false)
        }
    }

    const handleClose = async () => {
        setIsClosing(true)
        try {
            const updated = await closeEvent(id)
            setEvent(updated)
            qc.invalidateQueries({ queryKey: queryKeys.events.detail(id) })
            qc.invalidateQueries({ queryKey: queryKeys.events.list() })
            toast.success("Event closed.")
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setIsClosing(false)
            setShowCloseConfirm(false)
        }
    }


    if (isLoading) {
        return (
            <div className="space-y-6 max-w-5xl mx-auto">
                <Skeleton className="h-10 w-64" />
                <Skeleton className="h-[300px] rounded-xl" />
                <Skeleton className="h-[400px] rounded-xl" />
            </div>
        )
    }

    return (
        <>
            <div className="max-w-5xl mx-auto space-y-8">

                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <Button variant="ghost" size="icon" asChild>
                            <Link href="/dashboard/events"><ArrowLeft className="h-4 w-4" /></Link>
                        </Button>
                        <div>
                            <h1 className="text-2xl font-bold">{event?.title ?? "Edit Event"}</h1>
                            <div className="flex items-center gap-2 mt-1">
                                <Badge className={getStatusColor(event?.status ?? "DRAFT")}>
                                    {event?.status ? event.status.charAt(0) + event.status.slice(1).toLowerCase() : "Draft"}
                                </Badge>
                                <span className="text-sm text-muted-foreground">/form/{event?.slug}</span>
                            </div>
                        </div>
                    </div>
                    <div className="flex gap-2">
                        {event?.status === "DRAFT" && (
                            <Button onClick={handlePublish} disabled={isPublishing} className="bg-green-600 hover:bg-green-700 text-white">
                                <Globe className="mr-2 h-4 w-4" />
                                {isPublishing ? "Publishing..." : "Publish Event"}
                            </Button>
                        )}
                        {event?.status === "ACTIVE" && (
                            <Button variant="outline" onClick={() => setShowCloseConfirm(true)} disabled={isClosing} className="border-orange-300 text-orange-600 hover:bg-orange-50">
                                <Lock className="mr-2 h-4 w-4" />
                                Close Event
                            </Button>
                        )}
                        {event?.status === "CLOSED" && (
                            <div className="flex items-center gap-1.5 text-sm text-gray-500 border border-gray-300 rounded-md px-3 py-1.5">
                                <XCircle className="h-4 w-4" /> Event Closed
                            </div>
                        )}
                        <Button variant="outline" asChild>
                            <Link href={`/dashboard/event/${id}`}>View Analytics</Link>
                        </Button>
                    </div>
                </div>

                {/* Event Details Card */}
                <Card>
                    <CardHeader>
                        <CardTitle>Event Details</CardTitle>
                        <CardDescription>Update title, description, certificate template and payment.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                        <div className="space-y-2">
                            <Label>Event Title</Label>
                            <Input value={eventForm.title} onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })} placeholder="e.g., Workshop on AI Trends" />
                        </div>
                        <div className="space-y-2">
                            <Label>Description</Label>
                            <Textarea value={eventForm.description} onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })} rows={3} placeholder="Brief description..." />
                        </div>
                        <div className="space-y-2">
                            <Label>Certificate Template</Label>
                            <Select value={eventForm.templateType} onValueChange={(v: any) => setEventForm({ ...eventForm, templateType: v })}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {TEMPLATE_TYPES.map((t) => (
                                        <SelectItem key={t} value={t}>{t.charAt(0) + t.slice(1).toLowerCase()}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="thankYouMessage">Custom Thank You Message</Label>
                            <Textarea
                                id="thankYouMessage"
                                placeholder="We've received your submission for {eventTitle}. Our team will contact you soon with further details."
                                value={eventForm.thankYouMessage}
                                onChange={(e) => setEventForm({ ...eventForm, thankYouMessage: e.target.value })}
                            />
                            <p className="text-xs text-muted-foreground">
                                Use <code>{"{eventTitle}"}</code> as a placeholder for the actual event title.
                            </p>
                        </div>

                        {/* ── Event Banner ───────────────────────────────────────────── */}
                        <div className="space-y-2">
                            <div className="flex flex-col space-y-1">
                                <Label>Event Banner (Optional)</Label>
                                <span className="text-[11px] text-muted-foreground">
                                    Recommended size: 1920x1080px (16:9 widescreen landscape format). Portrait or square images will be cropped to fit the header.
                                </span>
                            </div>

                            {/* Preview of saved URL (no new file selected yet) */}
                            {bannerUrl && !bannerFile ? (
                                <div className="relative rounded-lg border bg-card overflow-hidden">
                                    <div className="relative w-full h-36 bg-muted">
                                        <img
                                            src={bannerUrl}
                                            alt="Current event banner"
                                            className="w-full h-full object-cover"
                                        />
                                        {/* Edit overlay */}
                                        <label
                                            className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 hover:opacity-100 transition-opacity cursor-pointer"
                                            title="Change banner"
                                        >
                                            <input
                                                type="file"
                                                className="sr-only"
                                                accept="image/png, image/jpeg, image/jpg"
                                                onChange={(e) => {
                                                    const file = e.target.files?.[0]
                                                    if (!file) return
                                                    if (file.size > 5 * 1024 * 1024) {
                                                        toast.error("File too large", { description: "Max size is 5 MB." })
                                                        return
                                                    }
                                                    setBannerFile(file)
                                                }}
                                            />
                                            <div className="flex flex-col items-center gap-1 text-white">
                                                <Upload className="h-6 w-6" />
                                                <span className="text-xs font-medium">Replace banner</span>
                                            </div>
                                        </label>
                                    </div>
                                    <div className="flex items-center justify-between px-3 py-2">
                                        <p className="text-xs text-muted-foreground truncate">Current banner</p>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 px-2 text-muted-foreground hover:text-destructive"
                                            onClick={() => {
                                                setBannerUrl(null)
                                                setBannerFile(null)
                                            }}
                                        >
                                            <X className="h-3.5 w-3.5 mr-1" />
                                            Remove
                                        </Button>
                                    </div>
                                </div>
                            ) : bannerFile ? (
                                /* Preview of newly-selected (not-yet-uploaded) file */
                                <div className="relative rounded-lg border bg-card p-2 flex items-center space-x-3 overflow-hidden">
                                    <div className="w-16 h-16 relative rounded overflow-hidden flex-shrink-0 bg-muted">
                                        <img
                                            src={URL.createObjectURL(bannerFile)}
                                            alt="New banner preview"
                                            className="w-full h-full object-cover"
                                        />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium truncate">{bannerFile.name}</p>
                                        <p className="text-xs text-muted-foreground">{(bannerFile.size / 1024 / 1024).toFixed(2)} MB — will upload on save</p>
                                    </div>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 text-muted-foreground hover:text-destructive flex-shrink-0"
                                        onClick={() => setBannerFile(null)}
                                        title="Cancel new banner"
                                    >
                                        <X className="h-4 w-4" />
                                    </Button>
                                </div>
                            ) : (
                                /* No banner — upload drop zone */
                                <div className="relative border-2 border-dashed border-border rounded-lg p-6 hover:bg-muted/50 transition-colors flex flex-col items-center justify-center text-center">
                                    <input
                                        type="file"
                                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                        accept="image/png, image/jpeg, image/jpg"
                                        onChange={(e) => {
                                            const file = e.target.files?.[0]
                                            if (!file) return
                                            if (file.size > 5 * 1024 * 1024) {
                                                toast.error("File too large", { description: "Max size is 5 MB." })
                                                return
                                            }
                                            setBannerFile(file)
                                        }}
                                    />
                                    <div className="rounded-full bg-primary/10 p-3 mb-3">
                                        <ImageIcon className="h-6 w-6 text-primary" />
                                    </div>
                                    <p className="text-sm font-medium mb-1">Click to upload or drag and drop</p>
                                    <p className="text-xs text-muted-foreground">PNG, JPG, JPEG — max 5 MB</p>
                                </div>
                            )}
                        </div>

                        <Separator />

                        <div className="space-y-4">
                            <div className="flex items-center space-x-2">
                                <Checkbox id="payment" checked={eventForm.enablePayment} onCheckedChange={(c) => setEventForm({ ...eventForm, enablePayment: c as boolean })} />
                                <Label htmlFor="payment">Enable Payment Collection</Label>
                            </div>
                            {eventForm.enablePayment && (
                                <div className="space-y-4 pl-6 border-l-2 border-primary/20">
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label>Amount</Label>
                                            <Input type="number" value={eventForm.paymentAmount} onChange={(e) => setEventForm({ ...eventForm, paymentAmount: e.target.value })} placeholder="500" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>Currency</Label>
                                            <Select value={eventForm.paymentCurrency} onValueChange={(v) => setEventForm({ ...eventForm, paymentCurrency: v })}>
                                                <SelectTrigger><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="INR">INR</SelectItem>
                                                    <SelectItem value="USD">USD</SelectItem>
                                                    <SelectItem value="EUR">EUR</SelectItem>
                                                    <SelectItem value="GBP">GBP</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Payment Description</Label>
                                        <Input value={eventForm.paymentDescription} onChange={(e) => setEventForm({ ...eventForm, paymentDescription: e.target.value })} placeholder="e.g., Registration fee" />
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="flex justify-end">
                            <Button onClick={handleSaveEvent} disabled={isSaving || isUploadingBanner}>
                                {(isSaving || isUploadingBanner) ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        {isUploadingBanner ? "Uploading banner..." : "Saving..."}
                                    </>
                                ) : (
                                    <>
                                        <Save className="mr-2 h-4 w-4" />
                                        Save Event Details
                                    </>
                                )}
                            </Button>
                        </div>
                    </CardContent>
                </Card>

                {/* Form Builder Card */}
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <div className="space-y-1">
                            <CardTitle>Form Fields</CardTitle>
                            <CardDescription>
                                {event?.status === "CLOSED"
                                    ? "Event is closed. Fields are read-only."
                                    : event?.status === "ACTIVE"
                                        ? "Event is live. Form fields are locked to prevent mismatched submissions."
                                        : "Add, reorder or remove fields. Save when done."}
                            </CardDescription>
                        </div>
                        {event?.status !== "CLOSED" && (
                            <div className="flex items-center space-x-2">
                                <Label htmlFor="multi-step-mode" className="text-sm text-muted-foreground">Single-step</Label>
                                <Switch
                                    id="multi-step-mode"
                                    checked={isMultiStep}
                                    onCheckedChange={handleToggleMultiStep}
                                />
                                <Label htmlFor="multi-step-mode" className="text-sm font-medium">Multi-step</Label>
                            </div>
                        )}
                    </CardHeader>

                    {event?.status === "ACTIVE" && (
                        <div className="mx-6 mb-2 flex items-start gap-3 rounded-lg border border-yellow-200 bg-yellow-50 dark:border-yellow-800 dark:bg-yellow-950/30 px-4 py-3">
                            <AlertCircle className="h-4 w-4 text-yellow-600 dark:text-yellow-400 shrink-0 mt-0.5" />
                            <div className="text-sm text-yellow-800 dark:text-yellow-300">
                                <span className="font-semibold">Form locked.</span> Fields cannot be modified while the event is Active.
                                To edit the form, close the event first using the "Close Event" button above.
                            </div>
                        </div>
                    )}

                    <CardContent className="space-y-6">
                        {event?.status !== "CLOSED" && (
                            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                                {FIELD_TYPES.map((ft) => (
                                    <Button key={ft.type} variant="outline" size="sm" className="flex flex-col items-center gap-1 h-auto py-3 bg-transparent" onClick={() => addField(ft.type)}>
                                        <ft.icon className="h-4 w-4" />
                                        <span className="text-xs">{ft.label}</span>
                                    </Button>
                                ))}
                            </div>
                        )}

                        <div className={`grid gap-6 ${isMultiStep ? "grid-cols-1 lg:grid-cols-3" : "grid-cols-1 lg:grid-cols-2"}`}>
                            {isMultiStep && (
                                <div className="space-y-4 border-r pr-4">
                                    <h3 className="font-medium text-sm text-muted-foreground mb-3">Form Steps</h3>
                                    <DragDropContext onDragEnd={onDragEnd}>
                                        <Droppable droppableId="steps" type="step">
                                            {(provided) => (
                                                <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-2">
                                                    {steps.map((step, index) => (
                                                        <Draggable key={step.id} draggableId={step.id} index={index} isDragDisabled={event?.status === "CLOSED"}>
                                                            {(provided) => {
                                                                return (
                                                                    <div
                                                                        ref={(el) => {
                                                                            provided.innerRef(el);
                                                                            (editRef.current as any) = el;
                                                                        }}
                                                                        {...provided.draggableProps}
                                                                        onClick={() => {
                                                                            setActiveStepId(step.id)
                                                                            setSelectedField(null)
                                                                        }}
                                                                        className={`p-3 rounded-lg border cursor-pointer hover:bg-accent/50 ${activeStepId === step.id ? "ring-2 ring-primary border-primary bg-accent/30" : "bg-card"}`}
                                                                    >
                                                                    <div className="flex items-center gap-2 mb-2">
                                                                        <div {...provided.dragHandleProps} className="mt-1"><GripVertical className="h-4 w-4 text-muted-foreground" /></div>
                                                                        <div className="flex-1 min-w-0">
                                                                            {editingStepId === step.id && event?.status !== "CLOSED" ? (
                                                                                <Input autoFocus value={step.title} onChange={(e) => updateStep(step.id, { title: e.target.value })} onBlur={(e) => {
                                                                                    if (editRef.current && editRef.current.contains(e.relatedTarget as Node)) return;
                                                                                    setEditingStepId(null);
                                                                                }} onKeyDown={(e) => e.key === "Enter" && setEditingStepId(null)} className="h-7 text-sm font-medium px-2 py-1 mb-1" />
                                                                            ) : (
                                                                                <div className="font-medium text-sm truncate" onClick={(e) => {
                                                                                    if (event?.status === "CLOSED") return
                                                                                    e.stopPropagation()
                                                                                    setEditingStepId(step.id)
                                                                                }}>{step.title}</div>
                                                                            )}
                                                                        </div>
                                                                        {event?.status !== "CLOSED" && steps.length > 1 && (
                                                                            <Button variant="ghost" size="sm" className="h-6 w-6 p-0 flex-shrink-0" onClick={(e) => { e.stopPropagation(); removeStep(step.id) }}>
                                                                                <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" />
                                                                            </Button>
                                                                        )}
                                                                    </div>
                                                                    <div className="pl-6">
                                                                        {editingStepId === step.id && event?.status !== "CLOSED" ? (
                                                                            <Input value={step.description} onChange={(e) => updateStep(step.id, { description: e.target.value })} onBlur={(e) => {
                                                                                if (editRef.current && editRef.current.contains(e.relatedTarget as Node)) return;
                                                                                setEditingStepId(null);
                                                                            }} onKeyDown={(e) => e.key === "Enter" && setEditingStepId(null)} className="h-7 text-xs px-2 py-1 text-muted-foreground" placeholder="Optional description..." />
                                                                        ) : (
                                                                            <div className="text-xs text-muted-foreground truncate" onClick={(e) => {
                                                                                if (event?.status === "CLOSED") return
                                                                                e.stopPropagation()
                                                                                setEditingStepId(step.id)
                                                                            }}>
                                                                                {step.description || <span className="italic opacity-50">Add description...</span>}
                                                                            </div>
                                                                        )}
                                                                        <div className="text-[10px] text-muted-foreground/70 mt-1 uppercase tracking-wider">{step.fields.length} field{step.fields.length !== 1 ? 's' : ''}</div>
                                                                    </div>
                                                                </div>
                                                            );
                                                        }}
                                                        </Draggable>
                                                    ))}
                                                    {provided.placeholder}
                                                </div>
                                            )}
                                        </Droppable>
                                    </DragDropContext>
                                    {event?.status !== "CLOSED" && (
                                        <Button variant="outline" size="sm" className="w-full mt-2" onClick={addStep}>
                                            <Plus className="mr-2 h-4 w-4" /> Add Step
                                        </Button>
                                    )}
                                </div>
                            )}

                            <div className={isMultiStep ? "col-span-2 grid grid-cols-1 lg:grid-cols-2 gap-6" : ""}>
                                <DragDropContext onDragEnd={onDragEnd}>
                                    <Droppable droppableId={isMultiStep ? (activeStepId || "empty-step") : "edit-fields"} type="field">
                                        {(provided) => {
                                            return (
                                                <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-2 min-h-[200px] border-2 border-dashed border-muted-foreground/25 rounded-lg p-4 bg-muted/5">
                                                    {isMultiStep && activeStepIndex === -1 ? (
                                                        <div className="text-center text-muted-foreground py-8">
                                                            <CheckSquare className="h-10 w-10 mx-auto mb-3 opacity-40" />
                                                            <p className="text-sm">Select a step to see its fields.</p>
                                                        </div>
                                                    ) : currentFields.length === 0 ? (
                                                        <div className="text-center text-muted-foreground py-8">
                                                            <FileText className="h-10 w-10 mx-auto mb-3 opacity-40" />
                                                            <p className="text-sm">No fields yet. Add one above.</p>
                                                        </div>
                                                    ) : (
                                                        currentFields.map((field: LocalField, index: number) => (
                                                            <Draggable key={field.id} draggableId={field.id} index={index} isDragDisabled={event?.status === "CLOSED"}>
                                                                {(provided) => (
                                                                    <div
                                                                        ref={provided.innerRef}
                                                                        {...provided.draggableProps}
                                                                        className={`flex items-center space-x-3 p-3 bg-card border rounded-lg cursor-pointer hover:bg-accent/50 ${selectedField?.id === field.id ? "ring-2 ring-primary" : ""}`}
                                                                        onClick={() => setSelectedField(field)}
                                                                    >
                                                                        <div {...provided.dragHandleProps}><GripVertical className="h-4 w-4 text-muted-foreground" /></div>
                                                                        {FIELD_TYPES.find(f => f.type === field.type) && (() => { const Icon = FIELD_TYPES.find(f => f.type === field.type)!.icon; return <Icon className="h-4 w-4" /> })()}
                                                                        <div className="flex-1 min-w-0">
                                                                            <div className="font-medium text-sm truncate">{field.label}</div>
                                                                            <div className="text-xs text-muted-foreground">
                                                                                {field.type}
                                                                                {field.required ? " · Required" : ""}
                                                                                {field.validation?.minLength !== undefined && ` · min ${field.validation.minLength}`}
                                                                                {field.validation?.maxLength !== undefined && ` · max ${field.validation.maxLength}`}
                                                                                {field.validation?.min !== undefined && ` · ≥${field.validation.min}`}
                                                                                {field.validation?.max !== undefined && ` · ≤${field.validation.max}`}
                                                                                {field.validation?.pattern && ` · pattern`}
                                                                                {["radio", "checkbox", "select"].includes(field.type) && field.options?.length
                                                                                    ? ` · ${field.options.length} option${field.options.length !== 1 ? "s" : ""}`
                                                                                    : ""}
                                                                            </div>
                                                                        </div>
                                                                        {event?.status !== "CLOSED" && (
                                                                            <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); removeField(field.id) }}>
                                                                                <Trash2 className="h-4 w-4" />
                                                                            </Button>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </Draggable>
                                                        ))
                                                    )}
                                                    {provided.placeholder}
                                                </div>
                                            )
                                        }}
                                    </Droppable>
                                </DragDropContext>
                            </div>

                            {/* Field settings */}
                            <div>
                                {selectedField ? (
                                    <Card className="border-primary/20">
                                        <CardHeader className="pb-3"><CardTitle className="text-base">Field Settings</CardTitle></CardHeader>
                                        <CardContent className="space-y-4">
                                            <div className="space-y-2">
                                                <Label>Label</Label>
                                                <Input value={selectedField.label} onChange={(e) => updateField(selectedField.id, { label: e.target.value })} disabled={event?.status === "CLOSED"} />
                                            </div>
                                            {["text", "textarea", "number", "email"].includes(selectedField.type) && (
                                                <div className="space-y-2">
                                                    <Label>Placeholder</Label>
                                                    <Input value={selectedField.placeholder ?? ""} onChange={(e) => updateField(selectedField.id, { placeholder: e.target.value })} disabled={event?.status === "CLOSED"} />
                                                </div>
                                            )}
                                            <div className="flex items-center space-x-2">
                                                <Checkbox id="req" checked={selectedField.required} onCheckedChange={(c) => updateField(selectedField.id, { required: c as boolean })} disabled={event?.status === "CLOSED"} />
                                                <Label htmlFor="req">Required field</Label>
                                            </div>

                                            {/* ── Validation section ────────────────────────────────── */}
                                            {["text", "textarea", "email"].includes(selectedField.type) && (
                                                <div className="space-y-3 pt-2 border-t">
                                                    <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                                                        Validation
                                                    </Label>
                                                    <div className="grid grid-cols-2 gap-3">
                                                        <div className="space-y-1">
                                                            <Label className="text-xs">Min Length</Label>
                                                            <Input
                                                                type="number"
                                                                min={0}
                                                                placeholder="e.g. 3"
                                                                value={selectedField.validation?.minLength ?? ""}
                                                                onChange={(e) => updateField(selectedField.id, {
                                                                    validation: {
                                                                        ...selectedField.validation,
                                                                        minLength: e.target.value ? Number(e.target.value) : undefined
                                                                    }
                                                                })}
                                                                disabled={event?.status === "CLOSED"}
                                                                className="h-8 text-sm"
                                                            />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <Label className="text-xs">Max Length</Label>
                                                            <Input
                                                                type="number"
                                                                min={0}
                                                                placeholder="e.g. 100"
                                                                value={selectedField.validation?.maxLength ?? ""}
                                                                onChange={(e) => updateField(selectedField.id, {
                                                                    validation: {
                                                                        ...selectedField.validation,
                                                                        maxLength: e.target.value ? Number(e.target.value) : undefined
                                                                    }
                                                                })}
                                                                disabled={event?.status === "CLOSED"}
                                                                className="h-8 text-sm"
                                                            />
                                                        </div>
                                                    </div>
                                                    <PatternBuilder
                                                        value={selectedField.validation?.pattern}
                                                        onChange={(pattern) => updateField(selectedField.id, {
                                                            validation: {
                                                                ...selectedField.validation,
                                                                pattern,
                                                            }
                                                        })}
                                                        disabled={event?.status === "CLOSED"}
                                                    />
                                                </div>
                                            )}

                                            {["number", "range"].includes(selectedField.type) && (
                                                <div className="space-y-3 pt-2 border-t">
                                                    <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                                                        Validation
                                                    </Label>
                                                    <div className="grid grid-cols-2 gap-3">
                                                        <div className="space-y-1">
                                                            <Label className="text-xs">Min Value</Label>
                                                            <Input
                                                                type="number"
                                                                placeholder="e.g. 0"
                                                                value={selectedField.validation?.min ?? ""}
                                                                onChange={(e) => updateField(selectedField.id, {
                                                                    validation: {
                                                                        ...selectedField.validation,
                                                                        min: e.target.value ? Number(e.target.value) : undefined
                                                                    }
                                                                })}
                                                                disabled={event?.status === "CLOSED"}
                                                                className="h-8 text-sm"
                                                            />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <Label className="text-xs">Max Value</Label>
                                                            <Input
                                                                type="number"
                                                                placeholder="e.g. 100"
                                                                value={selectedField.validation?.max ?? ""}
                                                                onChange={(e) => updateField(selectedField.id, {
                                                                    validation: {
                                                                        ...selectedField.validation,
                                                                        max: e.target.value ? Number(e.target.value) : undefined
                                                                    }
                                                                })}
                                                                disabled={event?.status === "CLOSED"}
                                                                className="h-8 text-sm"
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                            {["radio", "checkbox", "select"].includes(selectedField.type) && (
                                                <div className="space-y-2">
                                                    <Label>Options</Label>
                                                    {selectedField.options?.map((opt, i) => (
                                                        <div key={i} className="flex items-center gap-2">
                                                            <Input value={opt} onChange={(e) => { const o = [...(selectedField.options ?? [])]; o[i] = e.target.value; updateField(selectedField.id, { options: o }) }} disabled={event?.status === "CLOSED"} />
                                                            {event?.status !== "CLOSED" && (
                                                                <Button variant="ghost" size="sm" onClick={() => { const o = selectedField.options?.filter((_, idx) => idx !== i); updateField(selectedField.id, { options: o }) }}><Trash2 className="h-4 w-4" /></Button>
                                                            )}
                                                        </div>
                                                    ))}
                                                    {event?.status !== "CLOSED" && (
                                                        <Button variant="outline" size="sm" onClick={() => { const o = [...(selectedField.options ?? []), `Option ${(selectedField.options?.length ?? 0) + 1}`]; updateField(selectedField.id, { options: o }) }}>
                                                            <Plus className="mr-2 h-4 w-4" />Add Option
                                                        </Button>
                                                    )}
                                                </div>
                                            )}
                                        </CardContent>
                                    </Card>
                                ) : (
                                    <div className="flex items-center justify-center h-full min-h-[200px] border-2 border-dashed border-muted-foreground/20 rounded-lg text-muted-foreground text-sm">
                                        Click a field to edit its settings
                                    </div>
                                )}
                            </div>
                        </div>

                        {event?.status !== "CLOSED" && (
                            <div className="flex justify-end gap-2 pt-2">
                                <Button variant="outline" onClick={handleSaveForm} disabled={isSaving}>
                                    <Save className="mr-2 h-4 w-4" />
                                    {isSaving ? "Saving..." : "Save Form Fields"}
                                </Button>
                                {event?.status === "DRAFT" && (
                                    <Button onClick={handlePublish} disabled={isPublishing} className="bg-green-600 hover:bg-green-700 text-white">
                                        <Globe className="mr-2 h-4 w-4" />
                                        {isPublishing ? "Publishing..." : "Save & Publish"}
                                    </Button>
                                )}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            <AlertDialog open={showCloseConfirm} onOpenChange={setShowCloseConfirm}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Close this event?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Closing stops new submissions. Existing data is preserved. This cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleClose} className="bg-orange-600 text-white hover:bg-orange-700">
                            Close Event
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    )
}

export default function EditEventPageGuarded() {
    return (
        <RoleGuard allowedRoles={["OWNER", "ADMIN"]} pageLevel>
            <EditEventPage />
        </RoleGuard>
    )
}
