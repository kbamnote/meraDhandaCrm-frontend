# Salary review and payslip workflow

Open **HR → Payroll** (`/hr-payroll`). These changes require both the frontend and backend release. No new environment variables or statutory rates are required.

1. Select the salary month in which the cycle **ends**. The default December cycle is 15 November–14 December.
2. Check **Payroll settings**: 26 calculation days, 10 hours per day by default. Late-minute salary deduction is available and OFF by default; enable it explicitly to apply it to future drafts. All 13 provisions start OFF. Enter company-approved values before enabling them. Percentages use monthly salary as their basis; fixed values are per cycle; overtime also supports an hourly amount. Eligibility, caps, statutory slabs and filings are not inferred from these values.
3. Verify staff salary, salary revision history, joining/exit dates, attendance, approved leave and advance records. Weekly offs and holidays follow the existing work calendar. A half-day counts as 0.5 unpaid day. Late minutes after the employee’s configured late threshold reduce salary only when the draft’s saved settings enable the deduction. Half-days are not additionally charged late minutes.
4. Click **Generate salary drafts**. Generation preserves existing employee/month records and does not recover any advance. Existing historical slips remain unchanged. Invalid inputs are shown against the affected employee instead of blocking everyone.
5. Open **View slip**. HR/payroll writers can **Edit salary** and must give a correction reason. Check extra paid days, overtime, incentives and other deductions manually; these are not assumed from an unverified extra punch. Amounts are recomputed from the inputs. A correction resets the record to Draft and keeps its previous inputs, net amount, reason and reviewer in history.
6. **Mark reviewed**. An owner, administrator or superadministrator can **Approve and lock salary** after the cycle has ended. A profile with an existing explicit `payroll.approve` capability is also accepted; ordinary HR access does not confer final approval. Payroll permissions do not bypass the lock through generic CRUD or the legacy correction endpoint.
7. After the actual external payment, select its date, mode and transaction reference, then **Record payment**. Non-cash payments require a reference. This records the payment; it does not initiate a bank transfer or create an accounting voucher. Planned advance recoveries are applied once at this step. Interrupted recovery remains visible and can be retried without repeating completed deductions.
8. **Release salary slip to employee**. Employees then open **My Salary → View / Download** to view, print or download the released payslip. New drafts, reviewed, approved and paid-but-unreleased records are hidden from employee self-service.

## Calculation example

With monthly salary ₹20,000, 26 calculation days and 10 daily hours, the unrounded daily/hourly/minute rates are used internally. Displayed rates are ₹769.23 / ₹76.92 / ₹1.28.

- One extra paid day and ₹500 incentive: gross ₹21,269.23.
- Two unpaid days: ₹1,538.46.
- Thirty late minutes: ₹0 by default, or ₹38.46 when the option is enabled.
- Advance recovery: ₹2,000.
- With late deduction OFF: total deductions ₹3,538.46; net payable **₹17,730.77**. With it ON: total deductions ₹3,576.92; net payable **₹17,692.31**.

Enabled earnings add to gross. Employee deductions reduce net. Employer provisions are reported separately and never deducted from employee net salary. Settings are snapshotted on each new draft; changing company settings does not reprice existing or historical records.

## Verification

- Frontend: `npx vitest run test/payrollWorkflow.test.jsx test/hrHalfDayAndSlip.test.jsx test/employeeProfile.test.jsx`, production build, scope and permission checks.
- Backend: `node --test scripts/payroll-workflow.test.js scripts/employeeProfile.test.js`. The workflow test uses an in-memory database and does not load `.env` or connect to MongoDB.
- The sample PDF is rendered with actual embedded fonts and visually checked as A4. No live salary records or payments are created by these checks.
- Project ESLint cannot run because this repository has no ESLint configuration. Existing build warnings and the existing ungated Items-route warning are outside this salary change.

Party ledger, invoices, debit notes and accounting calculations are outside this change.
