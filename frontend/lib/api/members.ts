import { apiClient, publicClient } from "./client";
import { OrgMember, PendingInvite, InviteDetails } from "../types/members";

export async function getMembers(orgId: string): Promise<OrgMember[]> {
    return apiClient<OrgMember[]>(`/orgs/${orgId}/members`);
}

export async function removeMember(orgId: string, userId: string): Promise<void> {
    return apiClient<void>(`/orgs/${orgId}/members/${userId}`, {
        method: "DELETE",
    });
}

export async function updateMemberRole(
    orgId: string,
    userId: string,
    role: "ADMIN" | "MEMBER"
): Promise<OrgMember> {
    return apiClient<OrgMember>(`/orgs/${orgId}/members/${userId}`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
    });
}

export async function createInvite(
    orgId: string,
    data: { email: string; role: "ADMIN" | "MEMBER" }
): Promise<PendingInvite> {
    return apiClient<PendingInvite>(`/orgs/${orgId}/invites`, {
        method: "POST",
        body: JSON.stringify(data),
    });
}

export async function listInvites(orgId: string): Promise<PendingInvite[]> {
    return apiClient<PendingInvite[]>(`/orgs/${orgId}/invites`);
}

export async function revokeInvite(orgId: string, token: string): Promise<void> {
    return apiClient<void>(`/orgs/${orgId}/invites/${token}`, {
        method: "DELETE",
    });
}

export async function resendInvite(orgId: string, token: string): Promise<PendingInvite> {
    return apiClient<PendingInvite>(`/orgs/${orgId}/invites/${token}/resend`, {
        method: "POST",
    });
}

export async function getInviteByToken(token: string): Promise<InviteDetails> {
    return publicClient<InviteDetails>(`/invites/${token}`);
}

export async function acceptInvite(token: string): Promise<{ orgId: string; orgName: string }> {
    return apiClient<{ orgId: string; orgName: string }>(`/invites/${token}/accept`, {
        method: "POST",
    });
}
