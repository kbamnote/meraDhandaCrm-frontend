# Unified daily task reporting

## Where to check

- **Daily Tasks**: daily workload summary and matching PDF above the task list; separate In Progress, Pending/Blocked and On Hold views.
- **Daily Tasks → Management dashboard → Daily**: the same summary and matching PDF. Daily employee/department exports use the same category values.
- **Daily Tasks → Daily staff report cards**: select employee and date; expand **Complete task details / history**, or download PDF/Word.
- **Personal dashboard**: selected task date, shared workload summary and PDF. This replaces the former all-time/legacy-status task counters.
- **Daily Tasks → Review possible duplicate tasks**: inspect suggested employee/title/original-date matches, choose the task to retain, verify the duplicate, enter a reason, and close or link/merge its history.
- **Update Progress**: choose **Pending / Blocked** or **On Hold**, then Client Dependency, Vendor Dependency, Internal Dependency, Management Approval or Other, plus the actual reason.
- **Bulk Assign → Responsibility type for each row**, or **Edit task → Responsibility type**: explicitly classify regular SOP/KRA/KPI duties separately from actionable tasks. Existing records are not guessed from their titles. Routine records remain accessible in their own section and are excluded from task workload totals; the daily SOP checklist remains separate.

## Counting contract

`GET /api/daily-tasks/report-cards?date=YYYY-MM-DD&assignedTo=USER&department=DEPT&projectId=PROJECT&brandId=BRAND`

Returns `schemaVersion: 2`, `generatedAt`, the applied filters and employee `cards`. Optional filters must be identical when comparing views. Each card exposes:

- `incomingCarry`: earlier-origin work in the selected day's workload.
- `newlyAssigned`: work originating on the selected task date; carry copies never become new assignments.
- `totalWorkload` / `assigned`.
- `completed`, `completedNew`, `completedCarry`.
- `todo`, `inProgress`, `pending`, `onHold`, `cancelled`.
- `closingBalance` / `balance`.
- Separately labelled legacy `notCompleted`, unknown historical status, and excluded routine responsibilities.

Reconciliation:

```
incomingCarry + newlyAssigned = totalWorkload
completed + cancelled + closingBalance = totalWorkload
completedNew + completedCarry = completed
```

Completion is reported as separate figures, never one overall rating: `newTaskCompletionPercentage` (new tasks completed / newly assigned), `backlogClearancePercentage` (carried tasks completed / opening carry), `overdueOpen`, `overdueCompleted`, and the dependency counts (`externallyDependent`, `internallyDependent`, `managementApproval`). A percentage is `null` (shown as N/A) when its denominator is zero or a task behind it has no recorded status for that date. The weekly, monthly and longer dashboard periods still show one combined Completion %.

Work passed on to a junior is returned in that person's own list with `passedToMe: true` and shown in its own section. It stays in the totals of whoever is answerable for it, so it is never counted twice. Calendar days after today count only tasks already dated for them.

The active Carry Forward tab shows unfinished carry work (`outstandingCarry`); the **Yesterday's Carry Forward** summary also includes that day's completed carry work. These are intentionally different labelled measures. Status tabs filter the same workload, rather than creating new task records.

The selected-date task list (`GET /api/daily-tasks?date=...`) returns its canonical `ledger`, actionable `tasks` and separate `routineTasks`. The daily management dashboard returns the same `ledger`; the calendar calculates its days using the same service. Period/monthly views have different date windows and should not be compared to a single day.

Task report totals are computed on the server. PDF and Word use that returned report object. Report timestamps identify the snapshot: a previously downloaded PDF cannot change after subsequent task edits. The report cards refresh on task-change/reconnect events.

## Identity, history and duplicates

New automatic/manual carry copies retain original task identity, assignment timestamp/by, original date/deadline and dependency type. Legacy carry sources are traced to their available root before copying. Reports distinguish original and revised deadlines, completion time, remarks, dependency category and the available timestamped history. Missing legacy evidence is shown as not recorded/unavailable rather than fabricated. Historical report rows are read-only in the task list.

Duplicate suggestions never close tasks automatically. Management verification and a reason are required. Duplicate resolution appends history and links the retained record to the closed record. Both records, remarks and prior history remain stored; linked history is included in the detailed report. Historical snapshots before a recorded duplicate resolution continue to show the pre-resolution records.

## Platform integration and verification

The available workspace contains the web frontend and backend. Desktop/mobile wrappers using this frontend receive these changes after deployment. Separate native clients must consume the version-2 daily ledger and support `on_hold` and `dependencyReason`; their source is not present in this workspace, and actual Android/iPhone verification is still required.

In-memory route tests compare report/list/dashboard/calendar totals under the same employee/department/date filters, and test permissions, historical reconstruction, reconciliation, carry identity, routine exclusion and verified duplicate handling. Frontend tests compare displayed and PDF category values and inspect the detailed fields. Sample PDFs are rendered for visual QA. No live employee/task data is changed by these tests.

Task-report PDFs load locally bundled Mukta only when needed. Source: `https://github.com/google/fonts/tree/main/ofl/mukta`; the SIL Open Font License is included in `public/fonts/task-reports/OFL.txt`. Latin text retains Roboto; accounting report layouts/default fonts are unchanged.

No accounting, ledger, payroll calculation or formal KPI formula has been changed.
