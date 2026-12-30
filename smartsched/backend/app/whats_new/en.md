# What's new

Shown to signed-in people as "What's new" (`GET /api/v1/org/changelog`). Newest first, one `## [version] YYYY-MM-DD`
heading per release. Each `###` heading names who the lines are for: Everyone, Teachers, Planning office,
Administrators; the last two are sent only to people with those permissions. Plain words, short lines, only what a
person can see or do. `tr.md` has the same releases and headings in Turkish; a test compares them.

## [0.8.0] 2026-12-30

### Everyone
- When a booking request is declined with another classroom suggested, one button asks for that classroom.
- Public holidays are marked in every timetable, and nothing can be booked on them.
- A button pressed twice counts once: one booking, one request.

### Teachers
- Classes that fall on a holiday leave My classes and your connected calendar.

### Planning office
- Upload the academic calendar and its holidays are offered one by one. Only those you accept are added.
- The day or hour of an exam can be changed only by an administrator, with a written reason. Another classroom needs neither.
- An imported exam timetable shows the classroom of each exam, and why an exam has none.

### Administrators
- Two departments that are the same can be merged. Courses, people and bookings move to the one you keep.
- Before a holiday is saved, you see the bookings and requests on those days.

## [0.7.0] 2026-12-30

### Everyone
- Quick reserve understands one line: type "tomorrow 10:00, 30 people" and the day, time and size are filled in.
- When every classroom is taken at a time, you can wait for it. You get a notice when one is free.
- The classrooms you usually book come first in the free list.
- Choose quiet hours, or one notification summary a day or a week. Urgent messages still come at once.
- Booking e-mails have a link that stops only that kind of e-mail.
- Links you make for your calendar can be named and removed one by one under Profile › Calendar.

### Teachers
- A lecture you give to several programmes together is one event in your calendar.

### Planning office
- The import shows each conflict and asks whether to keep your value or take the file's. The last import can be undone.
- A joint lecture moves in one go, and one undo brings it back.
- Undo in the Studio still works after you reload the page.
- A term report shows how many classroom hours were booked, used and left empty.

### Administrators
- New role: a department secretary sees and proposes only for the own departments.
- The month's AI spending is on the Operations page.

## [0.6.0] 2026-12-24

### Everyone
- A shorter menu, and five tabs at the bottom of the screen on phones.
- Your own preferences, such as language and appearance, are together under Preferences.
- A clearer design that is easier to read, in light and dark.

### Administrators
- Setup has one start page in six sections, with a search.

## [0.5.0] 2026-10-18

### Everyone
- The helper: ask where something is, find a free classroom, book, cancel or withdraw. It shows what it will do and waits for your button.
- Give the helper a file and it says what the file is and where it belongs.
- A welcome guide with a short tour and a getting started list. Open them again from Help.
- Safer sign-in: a second step, passkeys, and a list of the devices you are signed in on.
- Add bookings and classes to Google, Outlook or Apple Calendar, if your institution allows it.
- Choose where notices reach you: in SmartSched, by e-mail or on a channel you link.
- Your personal data, consents and requests are under Profile › Privacy.

### Teachers
- My classes shows your published classes and their classrooms, week by week.
- Send a wish for a classroom or time to the planning office from My requests.

### Planning office
- Requests are reviewed in one place, with the change each decision makes.
- Bookings that clash with a published timetable are listed with classrooms that fit.
- Assign invigilators to exams, and find a better exam day with the exam advisor.
- Compare two plans, and see how full the classrooms are.

### Administrators
- Connections to sign-in, e-mail, calendars and channels are set up step by step on one page.
- Booking rules can differ by role, and during exam weeks.
- Edit the texts of the welcome guide for your institution.

## [0.4.1] 2026-10-15

### Administrators
- Calendar sync stays off until an administrator switches it on. The name and date are kept as the approval.
- Messages to other systems are never sent to addresses inside the server's own network.

### Planning office
- The Excel export of chosen weeks has one sheet for each week.

## [0.4.0] 2026-10-08

### Everyone
- Book a classroom once, for several hours or every week. Change or cancel one date, the later dates or all of them.
- Classes of the published timetable and bookings no longer land in the same classroom.
- Get an e-mail about your bookings, and subscribe to them in your calendar.

### Planning office
- The Studio: choose classes, write rules, check them first, then make a plan and compare it.
- Upload the planning lists, the exam list and the weekly classroom tables.

### Administrators
- Roles with their own permissions and booking limits.
- Classroom groups, owners and features, and who may book which classroom.
- Holidays, class hours and term weeks.
