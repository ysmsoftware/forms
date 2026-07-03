"use client";

import { useAuth } from "@/lib/hooks/useAuth";
import { useMembers } from "@/lib/query/hooks/useMembers";

export function useCurrentRole() {
    const { user, isLoading: isAuthLoading } = useAuth();
    const { data: members, isLoading: isMembersLoading } = useMembers(user?.organizationId);
    
    const role = members?.find((m) => m.userId === user?.id)?.role;
    const isLoading = isAuthLoading || (!!user?.organizationId && isMembersLoading);

    return {
        role: role ?? null,
        isLoading,
    };
}
