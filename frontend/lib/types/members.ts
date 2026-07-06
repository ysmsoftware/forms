export type OrgRole = "OWNER" | "ADMIN" | "MEMBER";

export interface OrgMember {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: OrgRole;
  joinedAt: string;
}

export interface PendingInvite {
  token: string;
  email: string;
  role: "ADMIN" | "MEMBER";
  expiresAt: string;
  invitedByName: string;
}

export interface InviteDetails {
  orgId: string;
  orgName: string;
  role: "ADMIN" | "MEMBER";
  email: string;
  invitedByName: string;
  expiresAt: string;
  userExists: boolean;
}
