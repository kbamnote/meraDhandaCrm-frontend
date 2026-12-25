# Staff and subscription updates (requests 17–20)

## Staff categories and history

Open **HR → Staff → Staff Profiles**. Category cards separate Continue Working, Resigned and Terminated staff. Existing inactive accounts without a matching exit category appear under **Other inactive / Needs classification**; no reason is invented and no historical employee is discarded.

Open an employee → **Joining and exit → Edit**. Select the category/exit type, enter the explanation and, for resignation or termination, the last working day. Choose **Continue Working** with a reason to record rejoining. Category/exit changes append the previous and new values, date and reviewer to the profile's history. Editing a reason preserves the earlier reason in that history. Existing exit details remain available; they are not rewritten or given invented historical dates.

**Staff category and login access are separate.** This feature does not disable or reactivate a login. An administrator continues managing account access in **Staff Access & Setup**, and the profile explicitly shows whether login is enabled or disabled.

## Profile details and digital passport

- **Personal:** profile photograph, date of birth, marriage anniversary, contact and emergency details.
- **Family:** family group photograph and repeatable member records with name, relationship, birthday (including children), phone, occupation and member photograph.
- **Previous jobs:** company, designation, dates, reason for leaving and responsibilities.
- **Digital passport:** consolidated view and downloadable A4 PDF of personal, employment, family, previous jobs, current exit information and document names. Bank details and internal office notes are excluded from this export. Uploaded images are resized for the PDF; if a photo cannot be embedded, the PDF says so and the original remains viewable in the profile.

HR/admins with existing profile edit rights can update these records; employees can view their own profile/passport. Colleagues are denied access by the existing tenant-scoped profile API. New details remain in `employeeRecords`, outside the shared staff-name directory. Saves detect stale profile versions rather than silently overwriting a newer edit.

## Compact UI and subscription categories

Staff cards, profile forms, family/job sections and subscription summaries have smaller spacing and consistent bordered groups. Profile tabs scroll on narrow screens. Styling is scoped to these pages; this is not a redesign of every screen in the website.

Open **Subscriptions → Category boxes → Electricity Bill** to see that category's company/factory bills only. Custom categories also appear as boxes. **Add Subscription** inside a category preselects it. **All subscription records**, search, renewal/usage filters and Excel export remain available. This groups existing subscription records; it does not initiate payments or change accounting data.

## Checks and limits

Frontend tests cover category separation, profile editing, family/photo upload, children birthdays, career records, exit explanations, passport permissions/PDF and subscription category isolation. Backend tests use an in-memory database for tenant isolation, privacy, append-only exit history, rejoining and version conflicts. Existing payroll checks remain passing.

The production build and offline PDF rendering are checked. A saved browser permission blocks the local browser preview, so desktop/phone visual verification and actual Android/iPhone testing remain outstanding. No live employee or subscription records were changed by testing. Changes require frontend and backend deployment; no additional environment variables are required.
