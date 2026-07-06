"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/hooks/useAuth";
import { useInviteDetails, useAcceptInvite } from "@/lib/query/hooks/useMembers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ShieldAlert, Users, ArrowRight, LogIn, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Input } from "@/components/ui/input";
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form";

interface InvitePageProps {
    params: Promise<{ token: string }>;
}

const signupSchema = z
    .object({
        name: z.string().min(3, "Name must be at least 3 characters"),
        password: z.string().min(8, "Password must be at least 8 characters"),
    });

type SignupValues = z.infer<typeof signupSchema>;

export default function InvitePage({ params }: InvitePageProps) {
    const { token } = use(params);
    const router = useRouter();
    const { user, isAuthenticated, isLoading: isLoadingAuth, signup, logout } = useAuth();
    const { data: invite, isLoading: isLoadingInvite, error } = useInviteDetails(token);
    const { mutate: acceptInvite, isPending: isAccepting } = useAcceptInvite();

    const form = useForm<SignupValues>({
        resolver: zodResolver(signupSchema),
        defaultValues: {
            name: "",
            password: "",
        },
    });

    const handleAccept = () => {
        acceptInvite(token, {
            onSuccess: (result) => {
                toast.success(`You've joined ${result.orgName}`);
                // Force a full reload to ensure all middleware/caches refresh their user state
                window.location.href = "/dashboard";
            },
            onError: (err: any) => {
                toast.error(err.message ?? "Failed to accept invitation");
            },
        });
    };

    const handleSignupSubmit = async (values: SignupValues) => {
        try {
            if (!invite) return;
            await signup(values.name, invite.email, values.password, token);
            toast.success(`You've joined ${invite.orgName}`);
            // Note: useAuth signup handles redirect to /dashboard
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Failed to create account");
        }
    };

    const handleLoginRedirect = () => {
        router.push(`/login?invite_token=${token}`);
    };

    const handleSignupRedirect = () => {
        router.push(`/signup?invite_token=${token}&email=${encodeURIComponent(invite?.email || "")}`);
    };

    const isLoading = isLoadingAuth || isLoadingInvite;

    return (
        <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background via-muted/50 to-background px-4 py-12">
            <div className="w-full max-w-md">
                {isLoading ? (
                    <Card className="border border-muted/50 shadow-xl">
                        <CardHeader className="space-y-2 text-center">
                            <Skeleton className="mx-auto h-12 w-12 rounded-full" />
                            <Skeleton className="mx-auto h-6 w-48" />
                            <Skeleton className="mx-auto h-4 w-64" />
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <Skeleton className="h-10 w-full" />
                            <Skeleton className="h-10 w-full" />
                        </CardContent>
                    </Card>
                ) : error || !invite ? (
                    <Card className="border-destructive/30 shadow-xl">
                        <CardHeader className="space-y-2 text-center">
                            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                                <ShieldAlert className="h-6 w-6" />
                            </div>
                            <CardTitle className="text-xl font-bold">Invitation Error</CardTitle>
                            <CardDescription>
                                We couldn't validate this invitation.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Alert variant="destructive">
                                <AlertTitle>Invalid or Expired Link</AlertTitle>
                                <AlertDescription>
                                    This invitation link may have expired, been revoked, or already consumed. Please check with your administrator for a new invite.
                                </AlertDescription>
                            </Alert>
                        </CardContent>
                        <CardFooter>
                            <Button onClick={() => router.push("/")} className="w-full" variant="outline">
                                Go to Homepage
                            </Button>
                        </CardFooter>
                    </Card>
                ) : (
                    <Card className="border border-muted/50 shadow-2xl overflow-hidden backdrop-blur-sm bg-card/90">
                        {/* Premium Gradient Top Border */}
                        <div className="h-1.5 w-full bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500" />
                        
                        <CardHeader className="space-y-2 text-center pb-8 pt-8">
                            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary mb-2 shadow-inner">
                                <Users className="h-7 w-7" />
                            </div>
                            <CardTitle className="text-2xl font-extrabold tracking-tight">
                                Join Organization
                            </CardTitle>
                            <CardDescription className="text-sm">
                                You have been invited to join a workspace
                            </CardDescription>
                        </CardHeader>

                        <CardContent className="space-y-6 px-6">
                            <div className="rounded-xl border bg-muted/30 p-5 text-center space-y-3">
                                <p className="text-sm text-muted-foreground leading-relaxed">
                                    You have been invited to join
                                </p>
                                <h3 className="text-xl font-bold tracking-tight text-foreground">
                                    {invite.orgName}
                                </h3>
                                <div className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold bg-primary/10 text-primary border border-primary/20 capitalize">
                                    Role: {invite.role.toLowerCase()}
                                </div>
                            </div>

                            {isAuthenticated && user?.email === invite.email ? (
                                <div className="text-center text-xs text-muted-foreground leading-relaxed">
                                    You are currently logged in as <strong className="text-foreground">{user?.email}</strong>.
                                    Accepting this invite will add you to <strong className="text-foreground">{invite.orgName}</strong>.
                                </div>
                            ) : isAuthenticated && user?.email !== invite.email ? (
                                <div className="text-center text-xs text-muted-foreground leading-relaxed text-destructive">
                                    This invitation was sent to <strong className="font-bold">{invite.email}</strong>, but you are currently logged in as <strong className="font-bold">{user?.email}</strong>.
                                    <br /><br />
                                    Please log out to accept this invitation.
                                </div>
                            ) : invite.userExists === false ? (
                                <div className="space-y-4">
                                    <div className="text-center text-xs text-muted-foreground leading-relaxed">
                                        Create an account for <strong className="text-foreground">{invite.email}</strong> to accept this invite.
                                    </div>
                                    <Form {...form}>
                                        <form onSubmit={form.handleSubmit(handleSignupSubmit)} className="space-y-4">
                                            <FormField
                                                control={form.control}
                                                name="name"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Name</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="John Doe" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormItem>
                                                <FormLabel>Email</FormLabel>
                                                <FormControl>
                                                    <Input type="email" value={invite.email} readOnly className="bg-muted" />
                                                </FormControl>
                                            </FormItem>
                                            <FormField
                                                control={form.control}
                                                name="password"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Password</FormLabel>
                                                        <FormControl>
                                                            <Input type="password" placeholder="••••••••" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <Button
                                                type="submit"
                                                className="w-full h-11 bg-primary text-primary-foreground hover:bg-primary/95 transition-all shadow-md flex items-center justify-center gap-2 group mt-2"
                                                disabled={form.formState.isSubmitting}
                                            >
                                                {form.formState.isSubmitting ? "Creating Account..." : "Create Account & Join"}
                                                {!form.formState.isSubmitting && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
                                            </Button>
                                        </form>
                                    </Form>
                                    <div className="text-center text-sm text-muted-foreground mt-4">
                                        Already have an account?{" "}
                                        <button type="button" onClick={handleLoginRedirect} className="text-primary underline-offset-4 hover:underline">
                                            Log in
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="text-center text-xs text-muted-foreground leading-relaxed">
                                    This invitation was sent to <strong className="text-foreground">{invite.email}</strong>.
                                    Please log in to accept this invitation.
                                </div>
                            )}
                        </CardContent>

                        {isAuthenticated && user?.email === invite.email ? (
                            <CardFooter className="flex flex-col gap-3 px-6 pb-8 pt-4">
                                <Button
                                    onClick={handleAccept}
                                    className="w-full h-11 bg-primary text-primary-foreground hover:bg-primary/95 transition-all shadow-md flex items-center justify-center gap-2 group"
                                    disabled={isAccepting}
                                >
                                    {isAccepting ? "Joining..." : "Accept Invitation"}
                                    {!isAccepting && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
                                </Button>
                            </CardFooter>
                        ) : isAuthenticated && user?.email !== invite.email ? (
                            <CardFooter className="flex flex-col gap-3 px-6 pb-8 pt-4">
                                <Button
                                    onClick={() => logout(`/login?invite_token=${token}`)}
                                    className="w-full h-11 flex items-center justify-center gap-2"
                                    variant="outline"
                                >
                                    Log Out
                                </Button>
                            </CardFooter>
                        ) : !isAuthenticated && invite?.userExists !== false ? (
                            <CardFooter className="flex flex-col gap-3 px-6 pb-8 pt-4">
                                <Button
                                    onClick={handleLoginRedirect}
                                    className="w-full h-11 flex items-center justify-center gap-2"
                                    variant="default"
                                >
                                    <LogIn className="h-4 w-4" />
                                    Log In to Accept
                                </Button>
                                <Button
                                    onClick={handleSignupRedirect}
                                    className="w-full h-11 flex items-center justify-center gap-2"
                                    variant="outline"
                                >
                                    <UserPlus className="h-4 w-4" />
                                    Sign Up to Accept
                                </Button>
                            </CardFooter>
                        ) : null}
                    </Card>
                )}
            </div>
        </div>
    );
}
