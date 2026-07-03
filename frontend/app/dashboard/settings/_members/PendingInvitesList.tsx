import { PendingInvite } from "@/lib/types/members";
import { useRevokeInvite, useResendInvite } from "@/lib/query/hooks/useMembers";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Trash2, RefreshCw } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface PendingInvitesListProps {
    orgId: string | undefined;
    myRole: string;
    invites: PendingInvite[] | undefined;
    isLoading: boolean;
}

export function PendingInvitesList({ orgId, myRole, invites, isLoading }: PendingInvitesListProps) {
    const { mutate: revokeInvite, isPending: isRevoking } = useRevokeInvite(orgId);
    const { mutate: resendInvite, isPending: isResending } = useResendInvite(orgId);

    const canManage = myRole === "OWNER" || myRole === "ADMIN";

    if (isLoading) {
        return (
            <div className="space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-20 w-full" />
            </div>
        );
    }

    if (!invites || invites.length === 0) {
        return (
            <div className="text-center py-6 text-sm text-muted-foreground border rounded-lg border-dashed">
                No pending invitations.
            </div>
        );
    }

    return (
        <div className="rounded-md border">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Email</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Expires</TableHead>
                        {canManage && <TableHead className="text-right">Actions</TableHead>}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {invites.map((invite) => {
                        const isExpired = new Date(invite.expiresAt) < new Date();

                        return (
                            <TableRow key={invite.token}>
                                <TableCell className="font-medium">
                                    <div className="flex flex-col">
                                        <span>{invite.email}</span>
                                        {isExpired && (
                                            <span className="text-[10px] text-destructive font-semibold">
                                                Expired
                                            </span>
                                        )}
                                    </div>
                                </TableCell>
                                <TableCell>
                                    <Badge variant="outline" className="capitalize">
                                        {invite.role.toLowerCase()}
                                    </Badge>
                                </TableCell>
                                <TableCell className="text-xs text-muted-foreground">
                                    {formatDistanceToNow(new Date(invite.expiresAt), { addSuffix: true })}
                                </TableCell>
                                {canManage && (
                                    <TableCell className="text-right">
                                        <div className="flex justify-end gap-2">
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                                onClick={() => resendInvite(invite.token)}
                                                disabled={isResending || isRevoking}
                                                title="Resend invitation"
                                            >
                                                <RefreshCw className="h-4 w-4" />
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                                                onClick={() => revokeInvite(invite.token)}
                                                disabled={isRevoking || isResending}
                                                title="Revoke invitation"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </TableCell>
                                )}
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
        </div>
    );
}
