"use client"

import { useMyOrgs, useSwitchOrg } from "@/lib/query/hooks/useUser"
import { Button } from "@/components/ui/button"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Building2, Check, ChevronsUpDown, Loader2 } from "lucide-react"
import { toast } from "sonner"

export function OrgSwitcher() {
    const { data: orgs, isLoading } = useMyOrgs()
    const { mutate: switchOrg, isPending } = useSwitchOrg()

    // Most users belong to a single org — don't clutter the header for them.
    if (isLoading || !orgs || orgs.length < 2) return null

    const current = orgs.find((o) => o.isCurrent)

    const handleSwitch = (organizationId: string) => {
        if (organizationId === current?.organizationId || isPending) return
        switchOrg(organizationId, {
            onSuccess: () => {
                // Full reload so every org-scoped query/cache refetches under the new session
                window.location.href = "/dashboard"
            },
            onError: (err: any) => {
                toast.error(err.message ?? "Failed to switch organization")
            },
        })
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2 max-w-[220px]" disabled={isPending}>
                    {isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    ) : (
                        <Building2 className="h-4 w-4 shrink-0" />
                    )}
                    <span className="truncate">{current?.orgName ?? "Select organization"}</span>
                    <ChevronsUpDown className="h-3.5 w-3.5 opacity-50 shrink-0" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64">
                <DropdownMenuLabel>Your organizations</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {orgs.map((org) => (
                    <DropdownMenuItem
                        key={org.organizationId}
                        onClick={() => handleSwitch(org.organizationId)}
                        className="flex items-center justify-between gap-2 cursor-pointer"
                    >
                        <div className="flex flex-col overflow-hidden">
                            <span className="truncate text-sm">{org.orgName}</span>
                            <span className="text-[10px] text-muted-foreground capitalize">{org.role.toLowerCase()}</span>
                        </div>
                        {org.isCurrent && <Check className="h-4 w-4 text-primary shrink-0" />}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
