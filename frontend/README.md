# SmartFormFlow — Frontend Application

**A modern, responsive, high-performance web interface for event registration and dynamic form management.**
Built with Next.js 14 (App Router) · TypeScript · Tailwind CSS · Radix / Shadcn UI · TanStack Query · Recharts.

---

## Table of Contents

- [Overview](#overview)
- [Technology Stack](#technology-stack)
- [Directory Structure](#directory-structure)
- [Page &amp; Route Map](#page--route-map)
- [Key Frontend Architecture Highlights](#key-frontend-architecture-highlights)
  - [1. Dynamic Public Form Renderer (`/form/[slug]`)](#1-dynamic-public-form-renderer-formslug)
  - [2. Dynamic Form Builder &amp; Event Creator (`/dashboard/create-event`)](#2-dynamic-form-builder--event-creator-dashboardcreate-event)
  - [3. Interactive Analytics &amp; Dashboard](#3-interactive-analytics--dashboard)
  - [4. Multi-Tenant Organization Switcher](#4-multi-tenant-organization-switcher)
- [State Management &amp; API Client](#state-management--api-client)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)

---

## Overview

The SmartFormFlow frontend provides two primary experiences:

1. **Public Registrant Experience:** A lightning-fast, mobile-optimized dynamic form renderer (`/form/[slug]`) supporting single-step and multi-step forms, real-time Zod validation, auto-saving drafts, file attachment uploads, and native Razorpay payment integration.
2. **Administrative Management Portal:** A comprehensive organization workspace (`/dashboard/*`) for building forms, managing events, viewing live conversion funnels, inspecting contact timelines, issuing QR-verified certificates, sending bulk WhatsApp/Email messages, and exporting CSV reports.

---

## Technology Stack

- **Framework:** [Next.js 14+](https://nextjs.org/) (App Router, Server & Client Components)
- **Language:** [TypeScript 5](https://www.typescriptlang.org/)
- **Styling:** [Tailwind CSS](https://tailwindcss.com/) with Vanilla CSS custom utilities
- **UI Component Library:** [Radix UI](https://www.radix-ui.com/) & [Shadcn UI](https://ui.shadcn.com/)
- **State Management & Data Fetching:** [TanStack Query v5](https://tanstack.com/query) (React Query)
- **HTTP Client:** [Axios](https://axios.com/) with request/response interceptors & token refresh logic
- **Form Handling & Validation:** React Hook Form & [Zod](https://zod.dev/)
- **Data Visualization:** [Recharts](https://recharts.org/) (for funnel conversion charts & daily analytics)
- **Icons:** [Lucide React](https://lucide.dev/)

---

## Directory Structure

```
frontend/
├── app/                                # Next.js App Router Pages
│   ├── (auth)/                         # Auth pages
│   │   ├── login/                      # User login page
│   │   ├── signup/                     # Registration & initial organization setup
│   │   ├── forgot-password/            # Password recovery request
│   │   └── reset-password/             # Password reset confirmation
│   ├── certificates/                   # Certificate pages
│   │   └── verify/                     # Public QR code certificate verification page
│   ├── dashboard/                      # Authenticated Admin Dashboard Workspace
│   │   ├── analytics/                  # Global organization analytics & funnel charts
│   │   ├── certificates/               # Certificate issuance log & bulk action tab
│   │   ├── contact/                    # Global contact directory & timeline inspect
│   │   │   └── [id]/                   # Contact detail, activity history, and tags
│   │   ├── create-event/               # Event creator & Drag-and-drop Form Builder
│   │   ├── event/                      # Event details
│   │   │   └── [id]/                   # Event management, submissions table, exports
│   │   │       ├── analytics/          # Event-specific analytics & dropoff breakdown
│   │   │       └── edit/               # Form & event editor
│   │   ├── events/                     # List of all organization events
│   │   ├── messages/                   # WhatsApp / Email dispatch logs & trigger
│   │   └── settings/                   # Organization settings & member management
│   ├── form/                           # Public Form Engine
│   │   └── [slug]/                     # Dynamic public form page (single/multi-step)
│   ├── invite/                         # Incognito invitation viewer & acceptance
│   │   └── [token]/                    # Invite acceptance page
│   ├── payment/                        # Payment pages
│   │   └── callback/                   # Razorpay payment callback handler
│   ├── globals.css                     # Global styles, Tailwind base, glassmorphism
│   └── layout.tsx                      # Root layout wrapper with theme & query providers
├── components/                         # Shared UI Components
│   ├── analytics/                      # Chart cards & metric widgets
│   ├── ui/                             # Primitive UI components (buttons, dialogs, inputs)
│   ├── auth-guard.tsx                  # Route guard checking authentication state
│   ├── role-guard.tsx                  # Route guard enforcing OrgRole (OWNER/ADMIN)
│   ├── event-bulk-message-button.tsx   # Bulk WhatsApp/Email messaging modal
│   ├── export-button.tsx               # Async CSV export trigger with polling indicator
│   ├── form-preview-modal.tsx          # Real-time form builder live preview modal
│   ├── global-issue-certificate-dialog.tsx # Certificate issue dialog
│   ├── org-switcher.tsx                # Organization dropdown & context selector
│   ├── public-file-upload-field.tsx    # Drag-and-drop file upload with progress
│   └── submission-table.tsx            # Data grid for submissions with search & filters
├── hooks/                              # Custom React Hooks
│   ├── use-auth.ts                     # Authentication & current user hook
│   └── use-toast.ts                    # Notification toast hook
├── lib/                                # Core Utilities & API Client
│   ├── api/                            # Modular API request services
│   │   ├── client.ts                   # Axios instance setup with Bearer & Org headers
│   │   ├── auth.ts                     # Auth API calls
│   │   ├── events.ts                   # Events API calls
│   │   ├── forms.ts                    # Forms API calls
│   │   ├── submissions.ts              # Submissions API calls
│   │   ├── payments.ts                 # Payments API calls
│   │   ├── certificates.ts             # Certificates API calls
│   │   ├── messages.ts                 # Messages API calls
│   │   └── analytics.ts                # Analytics API calls
│   └── utils.ts                        # Classname merging (cn) & formatting helpers
```

---

## Page & Route Map

| Path                               | Access Level  | Description                                            |
| :--------------------------------- | :------------ | :----------------------------------------------------- |
| `/`                              | Public        | Home landing page / redirect to dashboard or login     |
| `/login`                         | Public        | User authentication login page                         |
| `/signup`                        | Public        | Account registration & organization initialization     |
| `/forgot-password`               | Public        | Request password reset email                           |
| `/reset-password`                | Public        | Set new password via token                             |
| `/form/:slug`                    | Public        | Dynamic form renderer for attendees                    |
| `/certificates/verify`           | Public        | QR code verification target for certificates           |
| `/payment/callback`              | Public        | Payment success/failure return lander                  |
| `/invite/:token`                 | Public / Auth | Invite acceptance view for new org members             |
| `/dashboard`                     | Authenticated | Overview workspace with recent events & quick stats    |
| `/dashboard/events`              | Authenticated | Full list of organization events with filters          |
| `/dashboard/create-event`        | Authenticated | Event creator & dynamic form builder tool              |
| `/dashboard/event/:id`           | Authenticated | Event control center (submissions, exports, messaging) |
| `/dashboard/event/:id/edit`      | Authenticated | Form schema editor & event config builder              |
| `/dashboard/event/:id/analytics` | Authenticated | Event funnel conversion & field dropoff charts         |
| `/dashboard/analytics`           | Authenticated | Organization-wide aggregate performance metrics        |
| `/dashboard/contact`             | Authenticated | Directory of all contacts across organization events   |
| `/dashboard/contact/:id`         | Authenticated | Contact profile inspection, activity history & tags    |
| `/dashboard/messages`            | Authenticated | Message log history, dispatch status & manual retry    |
| `/dashboard/certificates`        | Authenticated | Certificate catalog, batch issuing, and status logs    |
| `/dashboard/settings`            | Authenticated | Team management, role assignment & invite links        |

---

## Key Frontend Architecture Highlights

### 1. Dynamic Public Form Renderer (`/form/[slug]`)

- **Single & Multi-step Execution:** Supports single-page forms or step-by-step wizard pagination with progress bars.
- **Dynamic Field Resolution:** Renders typed input controls (`TEXT`, `NUMBER`, `EMAIL`, `DATE`, `SELECT`, `RADIO`, `CHECKBOX`, `FILE`, `TEXTAREA`) based on JSON form configuration.
- **Visitor Funnel Hooks:** Automatically triggers `visit` and `start` session events to track visitor conversion.
- **Draft Auto-Saving:** Debounced partial submission background sync ensures users don't lose data if browser closes.
- **File Upload Integration:** Handles client-side file validation and uploads attachments via multipart `FileAsset` requests before final submission.
- **Razorpay Integration:** Automatically opens the embedded Razorpay checkout modal if the event requires payment.

### 2. Dynamic Form Builder & Event Creator (`/dashboard/create-event`)

- **Visual Drag & Drop Builder:** Add, reorder, edit, or delete form fields and multi-step sections.
- **Validation Rule Configurator:** Configure labels, placeholder texts, mandatory requirement toggles, and custom Zod validation patterns.
- **Live Preview Modal:** Test drive the exact form UI and step navigation without leaving the builder.
- **Payment & Certificate Toggles:** Enable Razorpay pricing configs and pick default certificate templates.

### 3. Interactive Analytics & Dashboard

- Uses **Recharts** to render conversion funnel visualization (Visits → Started → Submitted).
- Field dropoff bar charts help event managers identify complex or confusing form questions.

### 4. Multi-Tenant Organization Switcher

- Persistent active organization selector in the dashboard header (`OrgSwitcher`).
- Automatically attaches `x-organization-id` header to all outgoing API queries via `lib/api/client.ts`.

---

## State Management & API Client

- **Axios Interceptor (`lib/api/client.ts`):** Automatically injects JWT Bearer tokens from local storage and appends `x-organization-id` headers.
- **TanStack Query:** Manages server state caching, background revalidation, optimistic updates, and loading states.
- **Route Protection (`components/auth-guard.tsx` & `components/role-guard.tsx`):** Wraps admin pages to check token validity and user permissions (`OWNER`, `ADMIN`).

---

## Getting Started

### Prerequisites

- Node.js 20.x or higher
- npm or pnpm package manager

### Installation

```bash
# Navigate to frontend directory
cd frontend

# Install dependencies
npm install
```

### Running Locally

```bash
# Start Next.js development server
npm run dev
```

The application will be accessible at `http://localhost:3000`.

### Production Build

```bash
# Compile production bundle
npm run build

# Start production server
npm run start
```

---

## Environment Variables

Create a `.env.local` file in the `frontend` root:

```env
# Backend API Base URL
NEXT_PUBLIC_API_URL=http://localhost:5000/api

# Razorpay Key ID (Public key for checkout modal)
NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_...

# App Domain URL
NEXT_PUBLIC_APP_URL=http://localhost:3000
```
