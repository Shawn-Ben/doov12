# Bukas

*Formerly Doo.* "Bukas" is Filipino for "tomorrow". Internal names (storage keys like `doo.tasks.v1`, the `users.doo.app` sign-in placeholder, the `doo-vN` cache) keep the old name on purpose so existing accounts and data keep working.

To-do list + calendar PWA. Plain HTML/CSS/JS (ES modules), no build step.

## Run locally
ES modules and the service worker need a server (not `file://`):

```
npx serve .        # or: python3 -m http.server
```

## Files
| File | Purpose |
|---|---|
| `index.html` | Markup, modals, icon sprite |
| `styles.css` | Layout + Default / Light / Dark theme tokens |
| `app.js` | UI logic: priorities, week/month/year filters, calendar, modals, pagination, swipe, task form and details |
| `plan.js` | Quick add, week time grid, drag to reschedule, compare calendars, export / backup |
| `people.js` | Activity feed, circles, block / report, invite link + QR, Set-task comments, study sessions |
| `quick.js` | Quick-add sentence parser ("math quiz fri 3pm") |
| `ics.js` | Calendar (.ics) builder, shared by the app and the feed |
| `finhome.js` | Finance's widgets, and the Free to spend and Coming up pages |
| `frhome.js` | The Friends page's widgets, and moving between them and the full pages |
| `tour.js` | First day: what you'll use Bukas for, and one thing to start with |
| `triphome.js` | A trip's widgets on the Plans page |
| `pays.js` | A savings goal's payment methods: GCash, bank or other, with a QR picture and a description |
| `dues.js` | Bill and savings goal rules shared by the Finance page and the morning summary |
| `remind.js` | When reminders, monthsaries and anniversaries happen, shared by the app and the server |
| `reminders.js` | Reminders window: your own notifications |
| `push.js` | Notifications: Web Push + reminders while the app is open |
| `api/` | Optional Vercel functions: push, reminders, password recovery, calendar feed, reading study loads |
| `auth.js` | Login / sign up with username + password (local accounts, or Firebase Auth) |
| `store.js` | Per-user data: localStorage, plus Firestore when configured |
| `social.js` | Friends: requests, sharing, filters, friends' tasks, Set tasks, nudges (Firebase only) |
| `sidebar.js` | Sidebar: search, progress, this week's stats, mini calendar, filters, upcoming, overdue, archive, focus timer, friends |
| `chime.js` | The focus timer's ringtone (made in code, no sound file) |
| `widgets.js` | Moving widgets around by holding and dragging (Love page) |
| `booth.js` | Photobooth of the month, Photobooth Wrapped and the theme picker |
| `letters.js` | Open-later letters on the Love page |
| `grades.js` | Calculate Grades in Portfolio: semesters, courses, parts and scores |
| `gradecalc.js` | The grade math and the PH and US tables |
| `settle.js` | The math for who owes whom on a trip |
| `boothlook.js` | The photobooth's themes: colors, fonts, painted backgrounds and the poster |
| `crop.js` | The crop, resize and rotate window for photos |
| `today.js` | Today page (home): its widgets, their sizes and settings, and the empty day |
| `studyload.js` | Study load window: a picture or typing, a check, then calendar and folders |
| `loads.js` | Cleans up what the picture reader sends back, shared by the app and the server |
| `update.js` | Refreshes the app by itself after a deploy, at a moment that interrupts nothing |
| `util.js` | Shared helpers: dates, repeats, done state, priority, avatars and status animations |
| `firebase-config.js` | Paste your Firebase config here |
| `sw.js` | Offline cache (bump `VERSION` on each deploy) |
| `splash/` | Opening animation (Bukas intro + looping sun loader), made with the Blender scripts in `design/` |
| `firestore.rules` | Per-user security rules |
| `vercel.json` | Headers for SW and manifest |

## Priority rules
**Auto** (default, "Priority: Auto" in the form):
- **High** (darkest blue): due in ≤ 1 day, or overdue
- **Incoming** (faint blue): due in 2–3 days
- **None** (light gray): due in more than 3 days, or no due date

**Manual:** pick High, Incoming or None in the form and it stays that way. For Incoming or None, tick
"Turn into High priority when 1 day is left" to have it switch to High automatically near the due date.

**Card colors:** an Event (Birthday = pink, Holiday = green) comes first, then Exam (red), then the priority colors above. Recolored cards show a small High/Incoming tag. Choosing Birthday sets Repeat to Yearly if it was Never. Calendar days with events get a pink/green dot.

Mobile calendar badges show counts per priority: red = High, dark blue = Incoming, grayish blue = None.
Past occurrences of repeating items count as None.

Undated items show in every Tasks view but never on the calendar. Repeating items (daily / weekly / monthly / yearly / every N days) appear on each occurrence.

## Getting around
- **Bottom bar:** Today, Calendar, Tasks, More and **+**. Every other page (Portfolio, Friends, Love, Finance, Plans, Theme Editor, Settings) is under **More**. Swap or reorder buttons in More → Customize.
- **+** (at the right end of the bar) opens a menu to add a task, a class or study load, an expense, a reminder, a trip, a photo (with a partner) or a folder. What fits the page you're on comes first, and the box on top takes a sentence like `math quiz fri 3pm`.
- **Today** is the first screen, made of widgets: up next, schedule, to do, done today, money due, coming up, plus a month, focus time, next trip, savings goals and a day counter to add. Each comes in four sizes: small (half across), wide (all the way across, one high), medium (half across, twice as tall) and large (all the way across, twice as tall); the Love, Finance and Plans pages use the same ones. Tap **Edit** (or hold a widget) to move, resize, remove or add them, and tap one while editing for its settings. Your arrangement syncs.
- **Finance** opens on widgets too: free to spend, add expense, coming up, recent spending, savings goals, where it went, limits and bills. Each opens its full page. **Free to spend** is this month's money in, minus what you spent, minus the bills (late ones too) and savings payments still due this month, in your budget's currency; tap it to see the math. Savings goals are called `funds` in the code and the database.
- **Plans** starts with every trip as a card: on now, coming up, then past. Tap one to open it on its widgets: next up, days, packing, countdown, costs, who's going and bookings. The box on top takes a plan like `lunch 12pm Good Taste`, with a day (`day 2`, `sat`) or a price (`₱350`) if you like. **Days** shows one day at a time as a list, or as a time grid to drag plans around. While a trip is running, its card shows what's next with a Maps button, and it opens on today. Widget arrangements are your own, even on a shared trip.
- **Payment methods** (on a savings goal's page): a GCash number, a bank account or another way to pay, each with an account name, a QR picture and a short description. Copy the number or open the QR code with a tap. Everyone in the goal sees them and adds their own; the Owner, Admins and Treasurer can change anyone's. Needs the newest `firestore.rules`.
- **Who owes whom** (a trip's Costs page): on a plan with a cost, pick who paid and who it's for. Costs then shows the fewest payments that settle the trip; **Mark paid** keeps a list of what was paid back. Nothing is sent: it only keeps count.
- **Calculate Grades** (top of Portfolio): your GWA per semester from final grades and units, in the PH system (1.00 highest, 5.00 lowest) or the US one (4.0 highest). Open a course to add quizzes, projects and exams and see your grade so far and what you need on the rest. The grade table can be changed to match your school. Only you can see it.
- **Friends** opens on widgets too: your friends, add a friend, your status, day counters, activity, birthdays and circles. Friend requests sit on top until you answer them. Each widget opens its full page; blocked people are at the bottom of **All friends**.
- **First day:** a new account is asked what it will use Bukas for (school, money, trips, friends, a partner). Those pages go on the bar and near the top of **More**, their widgets join Today, and the last card starts one of them. Saved as `prefs.use`; change it any time in Settings → **How to use Bukas**.
- **Search** covers pages, tasks, plans, finance, the Love page (places, movies, dates, links, notes, folders), Portfolio and friends.
- **Settings** (the gear, your photo → Settings, or More): account, notifications, look, pages and tools, data and help on one page with a search.

## Study load
Portfolio → **Upload study load** (or **+** → Class or study load). Take or pick a picture, crop out your name and student number, check the classes, then choose:
- **Add these classes to my calendar?** with the first and last day of classes. They stop showing after the last day.
- **Make a Portfolio folder for each course?** One folder per course, named after its title, with its code, units, professor and class times. Uploading again updates the courses you already have.

Everything can be typed in instead. Reading a picture needs sync and `GEMINI_API_KEY` (see Server), and is limited to 10 pictures a day per person. Bukas doesn't keep the picture. On Google's free tier, Google may use it to improve its products.

## Tasks
- **Add form:** name, date and time. Type, repeat, priority, folder, location, sharing, subtasks and notes are under **More options**. Without a type, Bukas picks one from the name.
- **Type of task** holds everything: the 8 types, Birthday, Holiday, your saved custom types and **Custom…** (name + color). Custom types are remembered per account; pick one and use **Remove from my types** to forget it.
- **Repeat:** Never, Daily, Weekly, Monthly, Yearly, **Custom days** (pick Sun–Sat) or Every N days, plus an optional **Stop task repeat at** date. A 3-day task = Daily + stop date.
- **Mark as done** (details card): done tasks disappear from the calendar, stay crossed out at the end of the Tasks list and don't count as items to do. Repeating tasks ask: *Just this day* or *This and future days*.
- **Can be marked as done** (checkbox in the add/edit form): switches off by itself for Birthday and Holiday, and you can turn it off for any other event. Those items show no Mark as done button, don't count in "To do", never show as overdue and are left out of today's progress and weekly stats. Reminders still fire if they have a time.
- **Archive:** done tasks move to the sidebar's Archive 7 days after you finish them (or tap **Archive** on a done task). Restore them from there.
- **Delete** sits next to it, with **Undo** in the toast for 6 seconds. Deleting a repeating task removes all its repeats.
- **Quick add** (top of Tasks, or press `q`): type a sentence like `math quiz fri 3pm`, `physics exam tomorrow 9am !high`, `gym every mon and wed 6pm` or `rent monthly`. Type words (quiz, exam, hw, project, study, birthday…) set the type; `!high` / `!incoming` / `!none` set priority. In Day view, undated items go on that day.
- **Subtasks** (checklist), **links** (one per line) and **attachments** (photos, PDFs, documents up to 650 KB each, 5 per task; needs Firebase) in the add/edit form. **Duration** (15 min – 4 h) sizes the block in the time grid.
- **Time grid:** in Day or Week, tap **Time grid** to see timed tasks by hour (`‹ ›` moves a day or a week). Untimed tasks sit in the All day row.
- **Drag to reschedule:** on the Calendar, press and hold a day (or drag with the mouse) and drop it on another day. One task moves straight away (with Undo); several ask which ones. Repeating tasks stay put.
- **Reminders** (Settings → Reminders, up to 30): your own notifications, like "Brush teeth" or "Update partner". Every hour (between two times), day, week (pick the days), month, or a custom gap (every N hours, days, weeks or months), at up to 6 times a day. Pause, edit or remove them any time. **Show on my calendar** puts one on the Calendar as a *Reminder*: it isn't a task, so there's nothing to mark as done and it doesn't count in "To do". They're skipped during Do not disturb / Sleeping.
- **Monthsaries and anniversaries:** notifications from the Love page's date and your Day counters. Anniversaries come 7 days before, the day before and on the day; monthsaries 3 days before and on the day (for a counter, when its monthsary pop-ups are on); memories the day before and on the day.
- **Export & backup** (Settings): download a `.ics` calendar file, subscribe from Google / Apple Calendar (needs the server), or download / restore a JSON backup (tasks, presets and settings, countdowns, your own folders, day counters and money log).
- Tasks section: **Day / Week / Month / Year** tabs (Day has `DATE < >`), and a sort toggle: **High → None** (descending) or **None → High** (ascending).
- **Share with friends** in the add/edit form turns a task into a Set task with any number of friends (up to 7).
- Calendar starts on **Sunday**; tap a day for details, then **+ Add task** or **Go to tasks**. The **Week / Month / Year** switch next to the year picker changes the view: Week lists each day's tasks by name, Year shows all 12 months with each day colored by its highest priority (tap a month name to open it).

## Sidebar (tap the Bukas logo)
Search, today's progress, **This week** (finished, on-time rate, busiest day, focus minutes, a bar per day), mini calendar (tap a day to open it), filters (type, priority, days, to do/done, mine/Set/friends'), upcoming deadlines, overdue (one-tap done), Archive, a focus timer and your friends (tap to show or hide their tasks). It starts with Search, Friends, Focus timer and Clock; add the rest with **Add sidebar tool**.

**Focus timer:** Focus 25 / Break 5 / Long 15, keeps running with a header chip. At 0:00 a soft ringtone plays for about 9 seconds; any tap stops it. Pick what you're focusing on and the minutes are added to that task ("Focused: 1h 20m") and to your weekly stats. While a focus runs your status shows 📚 Studying (if you had no other status) and goes back after. **Focus with friends** starts a shared session (25/50/90 min): invited friends get a pop-up (and a push), everyone sees the same countdown and who joined. The host can end it for everyone; others can leave.

## Friends (needs Firebase)
- Search a username → **Add friend**; they **Accept** or **Decline** under Requests (red badge on the Friends button).
- Each friend's ⚙ settings: **Relationship** (private to you), **Share tasks / Don't share** (your tasks → them, off by default), **Show tasks / Hide tasks** (their tasks → you, hidden by default), **Filter tasks** (which categories you share, and which of theirs you see), **Set task**.
- Friends' tasks appear read-only with their avatar and a dashed outline; open one and tap **Copy to my tasks** to get your own editable copy.
- **Set tasks** are shared by everyone in them: always visible to all and anyone in it can edit it. Each person checks it off **for themselves** ("Done: 2 of 3" with ticked avatars). Subtasks can be **claimed** by a member. Each Set task has **Comments**. Only the person who set it can **Delete for everyone**; others can **Leave**.
- **Circles:** saved groups of friends (Friends → Circles). Tap a circle in the share picker or the study-session picker to pick all of them.
- **Activity:** when friends who share with you finish something it shows under Activity, and you can react 🎉 🔥 👏 💪. It follows the same sharing and category filters as tasks.
- **Compare calendars:** in a friend's ⚙ settings. Days you're both free get a green outline (needs them to share with you).
- **Invite:** Friends → *Invite with a link or QR code* (or Settings). Opening the link (`/?add=username`) jumps to that person in Friends search.
- **Birthdays:** tap **+ Calendar** on a friend's birthday card to add it as a yearly Birthday task.
- **Safety:** in a friend's ⚙ settings, **Mute** their nudges, **Block** (unfriends them; they can't send requests) or **Report** (saved to the `reports` collection for you to review in the Firebase console). Blocked people are listed at the bottom of Friends → All friends.
- **Status** (dropdown in the profile menu or your card in Friends): Free (green ring), Busy (tired eyes), Away (zzz), Vacation (rolling wave), Studying (flipping book), Locked in (fire), Working out (barbell), In class (writing pencil), Gaming (wiggling controller), Listening to music (floating notes), Commuting (bus), Sick (bobbing 🤒), Do not disturb (red ring), Sleeping (moon + stars), or **Custom** (your own emoji + text). Animations are plain CSS, so they work in the installed PWA; they pause if the device has Reduce Motion on.
- **Bottom bar friends:** in a friend's ⚙ settings choose **Show in bar** (max 3). A 4th asks which one to replace. Tap a pinned photo to open that friend's settings. Pins sync across your devices.
- **Love page widgets:** everything on the page is a widget that opens its full list. Hold one (or tap Edit) to arrange: drag to move, − to remove, the corner for small, wide or large. Removing one keeps what's in it; **Add widget** brings it back. What's inside is shared; each partner arranges their own page.
- **Lovers counter** (Love page widget): one of your day counters with your partner, with its theme, photo and effects. It uses your "as lovers" counter if you have one; tap it to use another, customize it or make a new one (shared with your partner, starting on the day you got together). Each of you picks your own.
- **Love page → Photobooth of the month:** a velvet curtain with 12 photo strips per year. A month counts only once it has a photo. **Photobooth Wrapped** plays the year back like a story, on a velvet curtain with string lights, and ends on a story-size poster to save. **Theme** changes the look for both of you, with your own photo as an option.
- **Love page → Open-later letters:** write a letter and pick the day it opens. Your partner sees the envelope and its date right away, but the database refuses to show what's inside until that day starts (by the writer's clock). Until then you can change it; after that nobody can. Needs the newest `firestore.rules`.
- **Love page → To go!** Places you two want to go: the place, and optionally a type of date (Dinner, Beach… or your own), a planned date, a map or menu link and a note. Sort them into folders. (Folders work the same in every list on the Love page, and can hold more folders: open one and tap **New folder inside**, or move one with ✎.) **Add to Plans** puts a place in one of your trips or starts a new one; **We went!** moves it to Our dates.
- **Love page → Year Wrapped:** the places you two went to, as a numbered list per year, split by month. Switch between Year and Month and use the arrows to look back. Each entry has a place, a date and an optional note.
- **Day counters** (Friends → 💞 Day counters, or a friend's ⚙ settings → Day counters): count days as friends, days as lovers, or anything you name ("🌙 since we met"). You can have several per friend. Tap a card to **Customize**:
  - **Counting:** start date; style (years + days, days, years/months/days, weeks, or a live clock ticking every second); **monthsary** pop-ups; a **memories** timeline (first date, first trip…) celebrated every year on its date.
  - **Look:** themes (Rose, Sunset, Ocean, Forest, Night, Lavender), a background photo, and their photo or both of you.
  - **Effect** (24, CSS only, paused with Reduce Motion): floating hearts, falling petals, heartbeat glow, butterflies, love letters, rose bloom, cupid's arrows, kiss marks, sparkles, stars + shooting star, fireflies, aurora, fairy dust, glowing orbs, galaxy swirl, moon phases (today's real moon), confetti, balloons, bubbles, emoji rain (any emoji), snow, autumn leaves, rain, sun rays.
  - **Sharing:** Only me, or Share with them. Shared counters show in both people's Day counters and **either of you can edit them** (last change wins). Only the person who made it can delete it or stop sharing; the other can remove it from their counters. Blocking someone stops sharing.
  - Pop-ups (once that day, held during Do not disturb / Sleeping): 100, 200, 500 and every 1000 days, yearly anniversaries, monthsaries and memory anniversaries. Counters made before this update move over by themselves.
- **Birthdays:** set yours in Settings; friends see a countdown.
- **Nudges:** in a friend's ⚙ settings; they get a pop-up and can nudge back. While your status is **Do not disturb** or **Sleeping**, nudges and session invites wait until you change it.

## Accounts
- **Without Firebase:** accounts are stored on the device only (passwords hashed with PBKDF2). Each user sees only their own tasks. This keeps profiles apart on a shared device but isn't real security; use Firebase for that.
- **With Firebase:** real accounts that sync across devices. A username is stored as a placeholder email `<username>@users.doo.app`; users never see it.
- Usernames are 3–20 characters (letters, numbers, `_ . -`) and unique ignoring case: once `ShawnSabas` exists, `shawnsabas` can't be signed up, and either spelling logs in. Passwords need at least 6 characters.
- Profile menu (your avatar, top right): theme, photo (upload + crop, or a color), birthday, notifications, invite friends, export & backup, recovery code, change password (needs current password), change username, sign out.
- **Recovery code:** shown once after sign-up (and from Settings, which makes a new one). **Forgot password?** on the login screen takes your username + code and sets a new password. Codes are single-use and stored only as a salted hash. Device-only accounts recover on the device; Firebase accounts need the server (below).
- **Who sees what:** anyone with an account can look up your username, display name, photo and color. Birthday, status and class schedule are for friends only (`cards/{uid}`).
- **Signing out** stops notifications on that device and clears the account's data from it. If something hasn't synced yet, Bukas asks first.
- **Delete account** (Settings, needs your password and the server below): private data is deleted; trips, savings goals, bills, folders and Set tasks with other people in them go to another member.
- **Blocking** also undoes what you share: they leave your things, you leave theirs, and the Love page ends. In something a third person owns, both stay.
- Profile photos are stored as a small image in your profile (no Firebase Storage / paid plan needed).
- Tasks made before accounts existed go to the first account that signs in on that device.
- Turning Firebase on later: sign up once with the same username; each device's device-only tasks for that username move into the cloud account the first time it signs in there.
- Light or dark: the sun/moon in the top bar (computers) or at the top of the profile menu (phones). Kept per device; every color theme has both versions.

## Firebase
1. Create a project at console.firebase.google.com and add a **Web app**.
2. **Authentication → Sign-in method → Email/Password → Enable.**
3. **Firestore Database → Create database**, then paste `firestore.rules` into the Rules tab and publish. **Re-publish whenever `firestore.rules` changes** (it changed again in this update).
4. Copy the web config into `firebase-config.js`.

Tasks are stored at `users/{uid}/tasks/{id}`. Existing local tasks upload on first sign-in.

## Server (optional): push, reminders, password recovery, calendar feed
The site stays static; the functions in `api/` turn these on when their keys are set. Without them the app hides or explains the feature (reminders still pop up while Bukas is open).

1. **Service account:** Firebase console → Project settings → Service accounts → *Generate new private key*. In Vercel → Project → Settings → Environment Variables add `FIREBASE_SERVICE_ACCOUNT` = the whole JSON (or it base64-encoded). This enables password recovery, deleting accounts and the calendar feed.
2. **Push keys:** run `npx web-push generate-vapid-keys` and add `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (optional `VAPID_SUBJECT`, e.g. `mailto:you@example.com`).
3. **Reminders:** add `CRON_SECRET` (any long random string). `vercel.json` runs `/api/digest` daily at 23:00 UTC (7:00 in UTC+8) for the morning summary. For "due in 1 hour" reminders, have a free scheduler (e.g. cron-job.org) call `https://<your-domain>/api/cron?key=<CRON_SECRET>` every 10–15 minutes; it also sends people's own reminders, and the digest at 7:00 in each user's own time zone. Without this scheduler, reminders at a set time only show while Bukas is open (the Reminders window says which one applies).
4. **Study load pictures:** make a free key in Google AI Studio (aistudio.google.com → *Get API key*) and add it as `GEMINI_API_KEY`. Without it, study loads are typed in.
5. Redeploy. Each person turns on **Notifications** in Settings. On iPhone, Bukas must be added to the Home Screen first (iOS 16.4+).

Pushes are sent for nudges, friend requests and accepts, new Set tasks, comments, study sessions, due-soon tasks, your own reminders, monthsaries and anniversaries, and the morning digest (tasks, plus bills and savings payments due today or tomorrow and savings goal dates 7 days, 1 day and 0 days away; bills hidden from the calendar are left out). Nobody gets pushes while their status is Do not disturb or Sleeping.

## Deploy to Vercel
```
npm i -g vercel
vercel        # framework preset: Other, no build command, output dir: .
```
Or push to GitHub and import the repo in Vercel. Add your Vercel domain under Firebase **Authentication → Settings → Authorized domains**.

## Shortcuts
- `←` / `→`: change month (Calendar) or month/year (Tasks)
- `n`: add item · `q`: quick add · `f`: full screen (also in Settings; on iPhone, add Bukas to the Home Screen instead)
- Swipe left/right: change month; swipe on the Week panel: change page
- Click or right-click a calendar day: details
- Esc or click outside: close a modal
