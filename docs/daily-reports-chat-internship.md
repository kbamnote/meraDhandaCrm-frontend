# Requests 21–24: daily reporting, chat, interns and assignment coverage

## 21. Daily staff report cards

Open **Daily Tasks → Daily report cards**, choose a date and employee (management can choose All staff). Each report starts with the daily task score and counts for workload, newly assigned tasks, completed, to-do, balance, incoming carry-forward, next-day carry-forward, unresolved tasks older than three days, blocked, in-progress, not-completed and cancelled work. Full task details follow the card.

Download **PDF** or genuine **Word (.docx)**, including the selected employee/date scope and detailed task rows. Each employee also has a PDF button. Word generation loads only when needed.

The daily task score is `completed / (assigned - cancelled) × 100`, rounded to one decimal. It is a task-completion indicator, separate from formal SOP/KPI appraisal. A day with 10 tasks, 3 completed and 7 to-do shows 30/100 and 7 remaining for carry-forward. Cancelled work is excluded from the score denominator. Incoming carry-forward counts work brought from earlier dates; next-day carry-forward is the remaining workload, not a claim that a future carry job has already run. Age greater than three means at least four calendar days since the original task date. Carry copies count once.

Past dates reconstruct status from available timestamped history, including later completions and reopenings. Old records with untracked later changes show unknown status and no invented score; historical comments/ratings are omitted when the necessary evidence is unavailable. Today shows current recorded progress, not a prediction of end-of-day results. These reports are read-only and do not mutate tasks or retroactively change formal KPI records.

Ordinary employees see their own cards, reporting heads can see their hierarchy team, and management uses the existing management-role access. Tenant boundaries and date validity are checked server-side.

## 22. Camera geotagging and chat-panel removal

Both full-page Chat and the floating Chat panel use the shared camera. **Geo-tagging / GPS** now has a prominent option, an explicit **Check GPS location** button and permission/error guidance. New camera photos can be stamped with coordinates, GPS accuracy, capture time and GPS-fix time. A fresh fix is requested for stamping. Older uploaded photos are not falsely stamped with today's location. If GPS is denied, geotag-enabled sending remains blocked until retried or explicitly disabled.

Use the floating panel's **X** to remove that panel. This keeps messages, conversations, group membership and unread data. The preference is per employee/browser. Clicking the top **Chat** shortcut restores the widget for other pages while opening full-page Chat. Move, minimize and fullscreen controls remain.

## 23. Intern section and employment journey

Open **HR → Staff → Interns**. Set a person's **Employment → Type of job = Intern**, then enter joining date, duration (1–36 months), optional explicit end date and supervisor under **Internship & journey**. Without an explicit end date, the period ends the day before the monthly anniversary; month-end anniversaries are clamped to the destination month's last day.

Interns appear in the Interns category rather than the regular staff categories, with joining date and duration. Their profile shows available task completion, recorded quality, attendance and daily-report evidence. Employee/profile read permissions still apply. Scores do not automatically decide conversion or certificate eligibility.

After the recorded internship ends, an owner/admin/superadmin can review certificate wording, enter management performance remarks and explicitly **Release certificate & performance report**. The released PDF contains an experience certificate plus a performance appendix. The release stores an immutable wording/performance snapshot, reference, date and approver. Duplicate release for the same period is prevented. Employees can download released certificates in their own profile.

An administrator can **Convert to regular staff** after the internship ends, with a date, employment type and required reason. The person moves into regular staff while internship dates, setup changes, certificates, performance snapshots and conversion history remain in their profile. Internship dates are frozen during conversion so later changes to regular employment do not erase the earlier period. This action does not automatically change salary, designation or access permissions. Generic profile edits cannot bypass the conversion workflow.

## 24. Green assignment indicators

In **Daily Tasks → Assign Tasks**, employee boxes turn green when new management-assigned tasks exist for the selected date. Team boxes turn green when all members have received such assignments; partial teams show `assigned/total`. Selecting a checkbox alone does not mean assigned. Carry-forward-only and self-added tasks do not mark the person as newly assigned. Indicators refresh after a successful assignment, reconnect and task-change notifications. Extra assignments remain allowed; existing duplicate-list checks still apply.

## Verification and remaining manual checks

Automated checks cover date reconstruction, deduplication, ageing, score math, report authorization, green coverage, GPS success/denial, chat close/restore, intern visibility, admin-only release/conversion, version checks, history retention, real PDF generation and DOCX packaging. Tests use synthetic records and an in-memory database; no live certificates or employee changes are issued by testing.

Actual Android/iPhone camera, location permission, GPS accuracy and device rendering still need manual verification. Local browser preview is blocked by a saved browser permission, so no live-browser visual sign-off is claimed. Both frontend and backend need deployment. The frontend now includes the `docx` package, installed from the project lockfile; no new environment variables are required.

Accounts, ledger, invoices, debit notes and payroll calculations are outside these changes.
