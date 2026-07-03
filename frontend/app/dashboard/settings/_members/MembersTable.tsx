import { useState } from "react";
import { OrgMember, OrgRole } from "@/lib/types/members";
import { useRemoveMember, useUpdateMemberRole } from "@/lib/query/hooks/useMembers";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Trash2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface MembersTableProps {
    orgId: string | undefined;
    myUserId: string;
    myRole: OrgRole;
    members: OrgMember[] | undefined;
    isLoading: boolean;
}

export function MembersTable({ orgId, myUserId, myRole, members, isLoading }: MembersTableProps) {
    const { mutate: removeMember, isPending: isRemoving } = useRemoveMember(orgId);
    const { mutate: updateRole, isPending: isUpdating } = useUpdateMemberRole(orgId);

    const [userToRemove, setUserToRemove] = useState<OrgMember | null>(null);

    const getInitials = (name: string) => {
        return name
            .split(" ")
            .map((n) => n[0])
            .slice(0, 2)
            .join("")
            .toUpperCase() || "?";
    };

    const handleRoleChange = (userId: string, role: "ADMIN" | "MEMBER") => {
        updateRole({ userId, role });
    };

    const handleRemoveConfirm = () => {
        if (userToRemove) {
            removeMember(userToRemove.userId, {
                onSuccess: () => setUserToRemove(null),
            });
        }
    };

    if (isLoading) {
        return (
            <div className="space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="rounded-md border">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Member</TableHead>
                            <TableHead>Role</TableHead>
                            <TableHead>Joined</TableHead>
                            <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {members?.map((member) => {
                            const isMe = member.userId === myUserId;
                            const isOwner = member.role === "OWNER";
                            
                            // Permission checks:
                            // 1. Can change role? Only if caller is OWNER, and target is not OWNER or themselves.
                            const canChangeTargetRole =
                                myRole === "OWNER" && !isMe && !isOwner;

                            // 2. Can remove member?
                            // - OWNER can remove anyone except themselves.
                            // - ADMIN can remove MEMBERs only.
                            // - MEMBER cannot remove anyone.
                            const canRemoveTarget =
                                !isMe &&
                                ((myRole === "OWNER" && !isOwner) ||
                                 (myRole === "ADMIN" && member.role === "MEMBER"));

                            return (
                                <TableRow key={member.id}>
                                    <TableCell className="font-medium">
                                        <div className="flex items-center space-x-3">
                                            <Avatar className="h-9 w-9">
                                                <AvatarFallback>
                                                    {getInitials(member.name)}
                                                </AvatarFallback>
                                            </Avatar>
                                            <div>
                                                <p className="text-sm font-semibold leading-none">
                                                    {member.name} {isMe && <span className="text-xs text-muted-foreground">(You)</span>}
                                                </p>
                                                <p className="text-xs text-muted-foreground">
                                                    {member.email}
                                                </p>
                                            </div>
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        {canChangeTargetRole ? (
                                            <Select
                                                defaultValue={member.role}
                                                onValueChange={(val) =>
                                                    handleRoleChange(member.userId, val as "ADMIN" | "MEMBER")
                                                }
                                                disabled={isUpdating}
                                            >
                                                <SelectTrigger className="w-[110px] h-8 text-xs">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="ADMIN">Admin</SelectItem>
                                                    <SelectItem value="MEMBER">Member</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        ) : (
                                            <Badge variant={isOwner ? "default" : member.role === "ADMIN" ? "secondary" : "outline"} className="capitalize">
                                                {member.role.toLowerCase()}
                                            </Badge>
                                        )}
                                    </TableCell>
                                    <TableCell className="text-xs text-muted-foreground">
                                        {formatDistanceToNow(new Date(member.joinedAt), { addSuffix: true })}
                                    </TableCell>
                                    <TableCell className="text-right">
                                        {canRemoveTarget && (
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                                                onClick={() => setUserToRemove(member)}
                                                disabled={isRemoving}
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        )}
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </div>

            <AlertDialog open={!!userToRemove} onOpenChange={(open) => !open && setUserToRemove(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Remove Team Member</AlertDialogTitle>
                        <AlertDialogDescription>
                            Are you sure you want to remove <strong>{userToRemove?.name}</strong> from the organization? They will lose access to all projects, forms, and settings immediately.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleRemoveConfirm}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            Remove Member
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
