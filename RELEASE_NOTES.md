# The current app, as a sample — December 25, 2026

The sample now matches the current version of the app.

- Today has four views: Today, Tomorrow, Week and Wrap up. Visits can be ticked and undone.
- A client page shows pets, visits, key, payments and a monthly statement in one place.
- A pasted reply fills in a booking request. Each day of a booking can have its own service and times.
- Invoices fill themselves in from a booking, and the app points out when that booking changes later.
- Finish booking puts the invoice, the key and a thank-you message together. Unfinished forms are kept as drafts until the sample restarts.
- New sample records, drawings and payment codes. The codes only say that they are samples.
- Fonts come with the app, and pop-ups sit in the middle of the screen on computers.
- The privacy check now also covers pictures and phone numbers.

---

# Accurate money and dates — December 24, 2026

- Prices keep their decimal point, and invoices, records and bookings show centavos when there are some.
- Booking details show the same total as the schedule.
- Saving an invoice again updates its record instead of adding a copy.
- A booking cannot end before it starts. Stays of up to 366 days keep every day.
- A sick pet's overdue vaccine is counted and shown.
- Client cards say Total Booked, because unpaid bookings are part of that amount.
- The logo is 8 KB instead of 900 KB, and report card choices are easier to tap.

---

# Public release — October 22, 2026

Fix invoice saving/reset, client/pet species consistency, booking visibility and controls. Default synthetic session resets all demo edits, avoids Firebase/push initialization, disables private imports and adds export/workflow regression coverage. Remove unused import tools, old screenshots and branding. Validation: 16 Node tests, 16 browser tests, lint, build and dependency audits passed.

## Deployment

Publication uses the existing GitHub-to-Vercel integration after merging the reviewed changes into the default branch. Verify the deployment for the merge commit and the actual public URLs; a passing build alone does not prove external service health. Production verification results are recorded separately in the workspace release report.
