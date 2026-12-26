# Daily task and SOP routine corrections

## Daily Tasks

- Use **Minimise calendar / Show calendar** above the left calendar. Task filters remain available when minimised.
- **In Progress** now has a dedicated view. Successful status saves update the displayed task immediately and fetch the authoritative list afterwards.
- Unfinished prior-day tasks remain carry-forward work. A prior-day task completed on the selected business date also appears in Completed; it no longer vanishes merely because its original date is earlier. Duplicate carry copies remain excluded.
- Views overlap intentionally: All includes every visible task; Balance includes unfinished tasks, including pending and carried work.
- Deleting one or several tasks requires a nonblank reason (maximum 1,000 characters). Management can open **Deleted task history** for task, assignee, deleting user, date/time and reason. The most recent 200 records are shown. New deletions retain a separate snapshot; older hard deletions cannot be reconstructed, and may only exist in Audit Log.

## Daily SOP checklist

Available in Daily Tasks and Workspace SOP. This is separate from the formal KPI scorecard.

1. Owner/Admin/Superadmin/HR opens **Daily SOP checklist → Review and approve SOP routine drafts**.
2. Select the common or designation-specific draft, review its source file, edit routine points (one per line), then **Save draft** or **Approve checklist**.
3. Drafts contain 94 proposed points across the common SOP and 15 designation SOPs. Role points were extracted from the supplied English PDFs' daily opening/closing checklists and the Founder's daily review. Four common daily points were adapted from Common Employee SOP sections 15, 17, 20 and 29. These drafts are not automatically approved.
4. Employees receive the approved common checklist and their assigned designation checklist, following the existing SOP assignment rules. They can tick/untick only their own current business day's points.
5. Management selects a staff member and date in Daily Tasks to inspect recorded completion. Completed/total and percentage are self-reported routine completion, not independently verified compliance or automatic KPI marks.
6. Saved days retain the checklist wording and template version used. Later template edits do not rewrite existing daily records. Past dates without a saved checklist show **No checklist record was submitted**, rather than inventing compliance evidence. Future/past ticks and cross-user writes are blocked.

Templates and ticks are tenant-scoped, version checked, and audited. No accounting, salary, or formal KPI calculation was changed. No environment variables are needed. Approval and ticks are saved only when users perform them; this development did not change live employee data.

## Verification

In-memory backend tests cover completion visibility, deletion reasons/archives/access, routine approval, staff-only ticks, conflicting saves, tenant isolation and historical snapshots. Frontend tests cover calendar minimisation/restoration, status views, routine ticking/approval, read-only staff inspection and deletion evidence. Actual browser/device checks remain separate from automated tests.

## Completion/carry-forward follow-up

- Task lists resolve linked carry ancestors before splitting views, so an older recorded completion supersedes a stale pending copy. A later explicit reopening/status event still wins. No title-based or cross-employee matching is introduced.
- Completion cleanup no longer depends on an already-written carry-forward stamp and traverses the full descendant chain with cycle protection.
- Both automatic and manual carry-forward recheck inserted copies against ancestor state, closing copies created concurrently with a completion.
- The initiating screen immediately removes `alsoClosed` carry duplicates and applies the returned shared-status IDs, then refreshes from the server.
- Historical records are not bulk rewritten. Existing stale carry chains are resolved while reading the task list.
