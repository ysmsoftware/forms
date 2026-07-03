import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../keys";
import {
    getMembers,
    removeMember,
    updateMemberRole,
    createInvite,
    listInvites,
    revokeInvite,
    resendInvite,
    getInviteByToken,
    acceptInvite,
} from "@/lib/api/members";
import { toast } from "sonner";

export function useMembers(orgId: string | undefined) {
    return useQuery({
        queryKey: queryKeys.members.list(orgId ?? ""),
        queryFn: () => getMembers(orgId ?? ""),
        enabled: !!orgId,
    });
}

export function useInvites(orgId: string | undefined) {
    return useQuery({
        queryKey: queryKeys.members.invites(orgId ?? ""),
        queryFn: () => listInvites(orgId ?? ""),
        enabled: !!orgId,
    });
}

export function useCreateInvite(orgId: string | undefined) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (data: { email: string; role: "ADMIN" | "MEMBER" }) =>
            createInvite(orgId ?? "", data),
        onSuccess: () => {
            if (orgId) {
                queryClient.invalidateQueries({
                    queryKey: queryKeys.members.invites(orgId),
                });
            }
            // Toast intentionally omitted — InviteForm shows inline feedback
        },
        // Error intentionally not caught here — InviteForm handles inline error display
    });
}

export function useRevokeInvite(orgId: string | undefined) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (token: string) => revokeInvite(orgId ?? "", token),
        onSuccess: () => {
            if (orgId) {
                queryClient.invalidateQueries({
                    queryKey: queryKeys.members.invites(orgId),
                });
            }
            toast.success("Invitation revoked successfully");
        },
        onError: (err: any) => {
            toast.error(err.message ?? "Failed to revoke invitation");
        },
    });
}

export function useResendInvite(orgId: string | undefined) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (token: string) => resendInvite(orgId ?? "", token),
        onSuccess: () => {
            if (orgId) {
                queryClient.invalidateQueries({
                    queryKey: queryKeys.members.invites(orgId),
                });
            }
            toast.success("Invitation resent successfully");
        },
        onError: (err: any) => {
            toast.error(err.message ?? "Failed to resend invitation");
        },
    });
}

export function useRemoveMember(orgId: string | undefined) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (userId: string) => removeMember(orgId ?? "", userId),
        onSuccess: () => {
            if (orgId) {
                queryClient.invalidateQueries({
                    queryKey: queryKeys.members.list(orgId),
                });
            }
            toast.success("Member removed successfully");
        },
        onError: (err: any) => {
            toast.error(err.message ?? "Failed to remove member");
        },
    });
}

export function useUpdateMemberRole(orgId: string | undefined) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: ({ userId, role }: { userId: string; role: "ADMIN" | "MEMBER" }) =>
            updateMemberRole(orgId ?? "", userId, role),
        onSuccess: () => {
            if (orgId) {
                queryClient.invalidateQueries({
                    queryKey: queryKeys.members.list(orgId),
                });
            }
            toast.success("Member role updated successfully");
        },
        onError: (err: any) => {
            toast.error(err.message ?? "Failed to update member role");
        },
    });
}

export function useInviteDetails(token: string) {
    return useQuery({
        queryKey: queryKeys.invites.byToken(token),
        queryFn: () => getInviteByToken(token),
        enabled: !!token,
        retry: false,
    });
}

export function useAcceptInvite() {
    return useMutation({
        mutationFn: (token: string) => acceptInvite(token),
    });
}
