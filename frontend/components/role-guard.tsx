"use client";

import { useCurrentRole } from "@/lib/hooks/useCurrentRole";
import { Loader2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";

interface RoleGuardProps {
    children: React.ReactNode;
    allowedRoles: Array<"OWNER" | "ADMIN" | "MEMBER">;
    // If true, render a full-screen/full-page "Access Denied" UI on failure
    pageLevel?: boolean;
}

export default function RoleGuard({ children, allowedRoles, pageLevel = false }: RoleGuardProps) {
    const { role, isLoading } = useCurrentRole();

    if (isLoading) {
        return (
            <div className="flex min-h-[400px] items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        );
    }

    if (!role || !allowedRoles.includes(role)) {
        if (pageLevel) {
            return (
                <div className="flex min-h-[400px] flex-col items-center justify-center text-center p-6 space-y-4">
                    <div className="h-12 w-12 rounded-full bg-destructive/10 flex items-center justify-center text-destructive">
                        <ShieldAlert className="h-6 w-6" />
                    </div>
                    <div className="space-y-2">
                        <h3 className="text-xl font-bold tracking-tight">Access Denied</h3>
                        <p className="text-muted-foreground max-w-sm">
                            You do not have the required permissions to access this page. Please contact your organization administrator.
                        </p>
                    </div>
                    <Button asChild variant="outline">
                        <Link href="/dashboard">Return to Dashboard</Link>
                    </Button>
                </div>
            );
        }
        return null;
    }

    return <>{children}</>;
}
