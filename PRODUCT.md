# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Students and workers, equally. Neither is the default: copy, examples and features must not read as student-only. They plan their days on their phones, keep up with school or work alongside their personal and love lives, and share plans with friends and partners.

## Product Purpose
Bukas ("tomorrow" in Filipino) is a to-do list and calendar app that gives one place to manage time across school, work and love life. Success means people see what's due, get it done, and stay in step with the people they plan with.

## Positioning
One time-management space that covers school, work and love life together, built around doing tasks with other people:
- with friends: shared and assigned tasks, nudges and study sessions;
- with a partner: the Love page, with dates, movies, a bucket list and a days-together counter.

It feels very personal (themes, animated backgrounds, custom cards and widgets) and stays simple: quick-add sentences, and it works offline.

## Operating Context
Mostly used on phones, installed as an app (PWA), with a desktop layout as well. The app's areas:
- tasks with priorities, and a calendar with week, month and year views;
- portfolio folders with types, class or work schedules, and sections;
- a friends page with counters and profile cards that show "now / next class";
- the Love page for couples;
- a sidebar with widgets the user picks, including a focus timer.

Accounts are either local or Firebase. Notifications come through Web Push.

## Capabilities and Constraints
- Plain HTML, CSS and JS as ES modules, with no build step. It's deployed on Vercel, with Firebase/Firestore behind it.
- The service worker serves a versioned cache, so offline use must keep working.
- Internal names (`doo.*` storage keys, `doo-vN` cache) stay as they are, for data compatibility.
- Never use browser alert, confirm or prompt dialogs. Use the in-app confirm card (`ask()` in util.js) or another modal.

## Brand Commitments
- The name Bukas, and the 2D opening splash: the app icon's check draws itself, B-u-k-a-s bounces in, and three dots tick while loading, in the picked theme's colors (`splash.js`, `#splash` in styles.css).
- Every existing color theme and style the user can pick from stays available.
- Filipino flavor in words and tone.
- Phone-first.

## Product Principles
- One place for all of life's time: school, work and love sit side by side, and none is an afterthought.
- Planning is social: friends and partners are part of how tasks get done.
- The user makes it theirs: personalization is a core feature, not decoration.
- Simple and fast first: quick to add, quick to read, works offline.
