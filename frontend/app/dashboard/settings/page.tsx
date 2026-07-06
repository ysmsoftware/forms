"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Separator } from "@/components/ui/separator"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
    AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { User as UserIcon, Key, CreditCard, Bell, Shield, Trash2, Save, Eye, EyeOff, Users } from "lucide-react"
import { toast } from "sonner"
import { useMe, useUpdateMe } from "@/lib/query/hooks/useUser"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { MembersTable } from "./_members/MembersTable"
import { InviteForm } from "./_members/InviteForm"
import { PendingInvitesList } from "./_members/PendingInvitesList"
import { useMembers, useInvites } from "@/lib/query/hooks/useMembers"

export default function Settings() {
    const { data: user, isLoading: isLoadingMe } = useMe()
    const { mutate: updateMe, isPending: saving } = useUpdateMe()

    const { data: members, isLoading: isLoadingMembers } = useMembers(user?.organizationId)
    const { data: invites, isLoading: isLoadingInvites } = useInvites(user?.organizationId)

    const [firstName, setFirstName] = useState("")
    const [lastName, setLastName] = useState("")
    const [phone, setPhone] = useState("")
    const [showApiKey, setShowApiKey] = useState(false)
    const [notifications, setNotifications] = useState({
        emailNotifications: true,
        smsNotifications: false,
        weeklyReports: true,
        marketingEmails: false,
    })

    // Sync form fields when user data loads
    useEffect(() => {
        if (!user) return
        const parts = (user.name ?? "").split(" ")
        setFirstName(parts[0] ?? "")
        setLastName(parts.slice(1).join(" "))
        setPhone(user.phone ?? "")
    }, [user])

    const initials = user
        ? (((user.name ?? "").split(" ")[0]?.[0] ?? "") + ((user.name ?? "").split(" ")[1]?.[0] ?? "")).toUpperCase() || "??"
        : "??"

    const handleSave = () => {
        const fullName = [firstName.trim(), lastName.trim()].filter(Boolean).join(" ")
        updateMe(
            { name: fullName, phone },
            {
                onSuccess: () => toast.success("Profile updated"),
                onError: (err: any) => toast.error(err.message),
            }
        )
    }

    const handleDeleteAccount = () => {
        toast.error("Account deletion request has been submitted. You will receive a confirmation email.")
    }

    const myMemberRecord = members?.find((m) => m.userId === user?.id)
    const myRole = myMemberRecord?.role || "MEMBER"

    return (
        <div className="max-w-4xl mx-auto space-y-8">
            <div>
                <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
                <p className="text-muted-foreground">Manage your account settings, organization, and preferences.</p>
            </div>

            <Tabs defaultValue="profile" className="space-y-6">
                <TabsList className="grid w-full grid-cols-2 max-w-[400px]">
                    <TabsTrigger value="profile" className="flex items-center gap-2">
                        <UserIcon className="h-4 w-4" />
                        Profile
                    </TabsTrigger>
                    <TabsTrigger value="team" className="flex items-center gap-2">
                        <Users className="h-4 w-4" />
                        Team
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="profile" className="space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <UserIcon className="h-5 w-5" />Profile Information
                            </CardTitle>
                            <CardDescription>Update your personal information and profile details.</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            {isLoadingMe ? (
                                <div className="space-y-4">
                                    <div className="flex items-center space-x-4">
                                        <Skeleton className="h-20 w-20 rounded-full" />
                                        <Skeleton className="h-8 w-28" />
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <Skeleton className="h-10 w-full" />
                                        <Skeleton className="h-10 w-full" />
                                    </div>
                                    <Skeleton className="h-10 w-full" />
                                    <Skeleton className="h-10 w-full" />
                                </div>
                            ) : (
                                <>
                                    <div className="flex items-center space-x-4">
                                        <Avatar className="h-20 w-20">
                                            <AvatarImage src="/placeholder-user.jpg" alt="Profile" />
                                            <AvatarFallback>{initials}</AvatarFallback>
                                        </Avatar>
                                        <div className="space-y-2">
                                            <Button variant="outline" size="sm">Change Photo</Button>
                                            <p className="text-xs text-muted-foreground">JPG, GIF or PNG. 1MB max.</p>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label htmlFor="firstName">First Name</Label>
                                            <Input id="firstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="lastName">Last Name</Label>
                                            <Input id="lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} />
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="email">Email Address</Label>
                                        <Input id="email" type="email" value={user?.email ?? ""} disabled />
                                        <p className="text-[0.8rem] text-muted-foreground">Email cannot be changed here.</p>
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="phone">Phone Number</Label>
                                        <Input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                                    </div>
                                </>
                            )}
                        </CardContent>
                    </Card>

                    <Card className="border-destructive">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-destructive">
                                <Trash2 className="h-5 w-5" />Danger Zone
                            </CardTitle>
                            <CardDescription>Irreversible and destructive actions.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <div className="p-4 border border-destructive/20 rounded-lg">
                                <h4 className="font-medium text-destructive mb-2">Delete Account</h4>
                                <p className="text-sm text-muted-foreground mb-4">Once you delete your account, there is no going back. All your data, forms, and responses will be permanently deleted.</p>
                                <AlertDialog>
                                    <AlertDialogTrigger asChild><Button variant="destructive">Delete Account</Button></AlertDialogTrigger>
                                    <AlertDialogContent>
                                        <AlertDialogHeader>
                                            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                                            <AlertDialogDescription>This action cannot be undone. This will permanently delete your account and remove your data from our servers.</AlertDialogDescription>
                                        </AlertDialogHeader>
                                        <AlertDialogFooter>
                                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                                            <AlertDialogAction onClick={handleDeleteAccount} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Yes, delete my account</AlertDialogAction>
                                        </AlertDialogFooter>
                                    </AlertDialogContent>
                                </AlertDialog>
                            </div>
                        </CardContent>
                    </Card>

                    <div className="flex justify-end">
                        <Button onClick={handleSave} size="lg" disabled={saving || isLoadingMe}>
                            <Save className="mr-2 h-4 w-4" />
                            {saving ? "Saving..." : "Save Changes"}
                        </Button>
                    </div>
                </TabsContent>

                <TabsContent value="team" className="space-y-6">
                    {user?.organizationId ? (
                        <>
                            <InviteForm orgId={user.organizationId} myRole={myRole} />

                            <Card>
                                <CardHeader>
                                    <CardTitle className="flex items-center gap-2">
                                        <Users className="h-5 w-5" />
                                        Active Members
                                    </CardTitle>
                                    <CardDescription>
                                        Manage your team members and their roles.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <MembersTable
                                        orgId={user.organizationId}
                                        myUserId={user.id}
                                        myRole={myRole}
                                        members={members}
                                        isLoading={isLoadingMembers}
                                    />
                                </CardContent>
                            </Card>

                            {(myRole === "OWNER" || myRole === "ADMIN") && (
                                <Card>
                                    <CardHeader>
                                        <CardTitle>Pending Invitations</CardTitle>
                                        <CardDescription>
                                            View and manage invitations sent to users who haven't joined yet.
                                        </CardDescription>
                                    </CardHeader>
                                    <CardContent>
                                        <PendingInvitesList
                                            orgId={user.organizationId}
                                            myRole={myRole}
                                            invites={invites}
                                            isLoading={isLoadingInvites}
                                        />
                                    </CardContent>
                                </Card>
                            )}
                        </>
                    ) : (
                        <Card>
                            <CardHeader>
                                <CardTitle>No Organization</CardTitle>
                                <CardDescription>
                                    You are not currently part of any organization.
                                </CardDescription>
                            </CardHeader>
                        </Card>
                    )}
                </TabsContent>
            </Tabs>
        </div>
    )
}

