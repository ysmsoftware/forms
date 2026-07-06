import { useState } from "react";
import { useCreateInvite } from "@/lib/query/hooks/useMembers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Send, CheckCircle2, AlertCircle } from "lucide-react";

interface InviteFormProps {
    orgId: string | undefined;
    myRole: string;
}

export function InviteForm({ orgId, myRole }: InviteFormProps) {
    const { mutate: createInvite, isPending } = useCreateInvite(orgId);
    const [email, setEmail] = useState("");
    const [role, setRole] = useState<"ADMIN" | "MEMBER">("MEMBER");
    const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

    const canInvite = myRole === "OWNER" || myRole === "ADMIN";

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!email.trim()) return;

        const sentEmail = email.trim();
        setFeedback(null);

        createInvite(
            { email: sentEmail, role },
            {
                onSuccess: () => {
                    setFeedback({ type: "success", message: `Invite sent to ${sentEmail}` });
                    setEmail("");
                    setRole("MEMBER");
                },
                onError: (err: any) => {
                    setFeedback({ type: "error", message: err.message ?? "Failed to send invitation" });
                },
            }
        );
    };

    if (!canInvite) {
        return null;
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <Send className="h-5 w-5" />
                    Invite Team Member
                </CardTitle>
                <CardDescription>
                    Send an email invitation to join your organization.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <form onSubmit={handleSubmit} className="flex flex-col md:flex-row gap-4 items-end">
                    <div className="flex-1 space-y-2 w-full">
                        <Label htmlFor="invite-email">Email Address</Label>
                        <Input
                            id="invite-email"
                            type="email"
                            placeholder="colleague@example.com"
                            value={email}
                            onChange={(e) => {
                                setEmail(e.target.value);
                                if (feedback) setFeedback(null);
                            }}
                            required
                            disabled={isPending}
                        />
                    </div>
                    <div className="w-full md:w-[150px] space-y-2">
                        <Label htmlFor="invite-role">Role</Label>
                        <Select
                            value={role}
                            onValueChange={(val) => setRole(val as "ADMIN" | "MEMBER")}
                            disabled={isPending}
                        >
                            <SelectTrigger id="invite-role">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ADMIN">Admin</SelectItem>
                                <SelectItem value="MEMBER">Member</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <Button type="submit" disabled={isPending} className="w-full md:w-auto">
                        {isPending ? "Sending..." : "Send Invite"}
                    </Button>
                </form>

                {feedback && (
                    <Alert variant={feedback.type === "error" ? "destructive" : "default"} className={feedback.type === "success" ? "border-green-500/50 text-green-700 dark:text-green-400 [&>svg]:text-green-600" : ""}>
                        {feedback.type === "success" ? (
                            <CheckCircle2 className="h-4 w-4" />
                        ) : (
                            <AlertCircle className="h-4 w-4" />
                        )}
                        <AlertDescription>{feedback.message}</AlertDescription>
                    </Alert>
                )}
            </CardContent>
        </Card>
    );
}
