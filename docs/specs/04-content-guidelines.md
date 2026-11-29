# Content Guidelines: Live Bus Tracker

Nov 29, 2026 · @Ninad Pandith M N

Every word in the product should answer one question fast: where is my bus? This doc sets the voice, words and exact messages for the MVP in Doc, screen by screen as laid out in Doc.

## Voice and tone

The voice is a calm, helpful conductor: short, plain and honest about delays. It never sounds cheerful when the bus is late or technical when something breaks.

**Principles**

1.  **Lead with the answer.** "Bus 3 · 6 min" before anything else. The number is the message.

2.  **Short beats complete.** Most screens are read in 2 seconds, often while walking. Aim for 6 words or fewer per label, 15 or fewer per message.

3.  **Be honest about uncertainty.** If data is old, say so ("Last seen 2 min ago"). Never show a confident ETA we don't have.

4.  **Say what to do next.** Every error and empty state ends with an action or a reassurance.

5.  **Plain words for everyone.** Write for a first-year student reading in their second language, and a driver who may not read English well.

**Tone by audience**

| Audience | Situation        | Tone                                                             | Example                                                       |
|----------|------------------|------------------------------------------------------------------|---------------------------------------------------------------|
| Rider    | Normal use       | Brief, friendly                                                  | "Bus 3 is 6 min away"                                         |
| Rider    | Delay or no data | Calm, honest, no blame                                           | "Bus 3 hasn't updated for a minute. Showing last known spot." |
| Driver   | Any time         | Very short, instruction-first; icons + colour back up every word | "Tap START" / "LIVE"                                          |
| Driver   | Problem          | Reassuring, one action                                           | "No signal. Saving your route offline."                       |
| Admin    | Setup            | Clear, guiding                                                   | "Add at least 2 stops to save this route."                    |
| Admin    | Problem          | Direct, specific                                                 | "Bus 4 offline for 6 min · Driver: Ramesh · Call"             |

**Never:** exclamation marks in errors, jokes or emoji in status messages, blame ("You entered…"), or technical words ("GPS fix", "websocket", "null").

## Terminology

Use one word for each thing everywhere: in the UI, notifications, admin panel and support messages.

| Use                       | Not                          | Notes                                                      |
|---------------------------|------------------------------|------------------------------------------------------------|
| bus                       | shuttle, vehicle, cab, unit  | Even for vans; an org can rename it in settings later (P2) |
| stop                      | station, point, node         |                                                            |
| route                     | line, path, track            |                                                            |
| trip                      | journey, run, session        | One Start…Stop by a driver                                 |
| live                      | online, active, tracking     | Status when updates are fresh                              |
| delayed                   | lagging, stale               | No update for 60 s (PRD R4)                                |
| offline                   | lost, disconnected, dead     | No update for 5 min                                        |
| min away                  | ETA, arriving in             | "ETA" only in admin screens                                |
| arriving                  | 0 min, now                   | Under 1 min                                                |
| alert                     | notification, reminder, push | For the rider's "bus near my stop" message                 |
| driver, rider, admin      | user, passenger, operator    | Riders include staff and parents, not just students        |
| organisation (admin only) | tenant, account, client      | Riders never see this word; show the org's name instead    |
| sign in                   | log in, login                | "Sign out" to match                                        |

## Formatting

Times use the 12-hour clock in the organisation's timezone (IST for the pilot), and ETAs are always whole minutes rounded up, so a rider is never late because we rounded down.

| Item                        | Rule                                                                   | Right                | Wrong                    |
|-----------------------------|------------------------------------------------------------------------|----------------------|--------------------------|
| ETA                         | Whole minutes, rounded up; "min"                                       | 6 min                | 5.4 mins, 6 minutes away |
| ETA under 1 min             | Word, not number                                                       | Arriving             | 0 min                    |
| Uncertain ETA (bus delayed) | Prefix with ~                                                          | ~8 min               | 8 min                    |
| ETA over 60 min             | Clock time instead                                                     | at 4:45 pm           | 75 min                   |
| Clock time                  | 12-hour, lowercase am/pm, no leading zero                              | 8:05 am              | 08:05, 8:05 AM           |
| Time since update           | Seconds under 1 min, then minutes                                      | 20 s ago, 3 min ago  | 0:03:00                  |
| Distance                    | Metres under 1 km, then km with one decimal                            | 400 m, 1.2 km        | 0.4 km, 1200 m           |
| Bus name                    | Org's label as entered, max 12 characters                              | Bus 3, Girls Hostel  | BUS-0003                 |
| Route name                  | Short, destination-first, max 24 characters                            | Main Gate → Hostel   | Route ID 12              |
| Phone number                | Show last 4 digits only to admins in lists                             | •••••• 4821          | full number in tables    |
| Separator                   | Middle dot with spaces between facts                                   | Bus 3 · 6 min · Live | Bus 3 - 6 min - Live     |
| Capitalisation              | Sentence case everywhere; ALL CAPS only for driver START / STOP / LIVE | Pick my stop         | Pick My Stop             |

## Copy by screen

These are the default strings for every MVP screen in the App Flow doc; status, error and empty messages are in the next section.

**Rider**

| Screen         | Element                | Copy                                                              |
|----------------|------------------------|-------------------------------------------------------------------|
| Live map       | Page title             | {Org name} buses                                                  |
| Live map       | Stop card (stop saved) | Your stop: {Stop} · Bus 3 in 6 min                                |
| Live map       | Stop card (no stop)    | Pick your stop to see when the bus arrives · \[Pick stop\]        |
| Live map       | Change stop link       | Change stop                                                       |
| Pick my stop   | Title / search         | Pick your stop / Search stops                                     |
| Pick my stop   | Location prompt        | Use my location to show nearby stops                              |
| Pick my stop   | Saved toast            | Saved. We'll show this stop next time.                            |
| Bus detail     | Header                 | Bus 3 · {Route}                                                   |
| Bus detail     | ETA line               | 6 min to {Stop}                                                   |
| Bus detail     | Update line            | Updated 10 s ago                                                  |
| Bus detail     | Buttons                | Alert me / Follow bus                                             |
| Alert settings | Title / lead time      | Bus alert / Alert me when the bus is \[3 / 5 / 10\] min away      |
| Alert settings | Confirmation           | Alert on. We'll notify you when Bus 3 is 5 min from {Stop}.       |
| Alert settings | iPhone note            | On iPhone, add this page to your Home Screen first to get alerts. |
| Any            | Install prompt         | Add to Home Screen for one-tap access                             |

**Driver** (big type, one action per screen)

| Screen       | Element         | Copy                                                                                |
|--------------|-----------------|-------------------------------------------------------------------------------------|
| Login        | Fields / button | Phone number / 4-digit PIN / Sign in                                                |
| Permissions  | Title           | Allow location all the time                                                         |
| Permissions  | Body            | Riders see your bus only while your trip is on. We stop tracking when you tap STOP. |
| Permissions  | Battery step    | Turn off battery saver for this app, or tracking may stop. \[Show me how\]          |
| Choose bus   | Title / button  | Your bus and route / START TRIP                                                     |
| Trip live    | Status          | LIVE · {Route} · {elapsed}                                                          |
| Trip live    | Stop button     | Hold to STOP                                                                        |
| Trip summary | Title / body    | Trip done / {duration} · {distance} · {stops} stops                                 |

**Admin**

| Screen          | Element            | Copy                                                                      |
|-----------------|--------------------|---------------------------------------------------------------------------|
| Sign in         | Title              | Sign in to manage your buses                                              |
| Org settings    | Link label         | Rider link: share this in groups or print the QR code                     |
| Routes editor   | Empty              | No routes yet. Draw your first route on the map. \[New route\]            |
| Routes editor   | Hint while drawing | Click the map to draw the route. Then drop pins for stops.                |
| Buses + drivers | Add driver success | Driver added. Share their PIN with them in person.                        |
| Fleet dashboard | Summary line       | 5 live · 1 delayed · 2 offline                                            |
| Fleet dashboard | Force-end confirm  | End Bus 3's trip now? Riders will stop seeing it. \[End trip\] \[Cancel\] |

## Statuses, errors and empty states

Each message names what happened in plain words and gives one next step; the status thresholds come from PRD R4.

**Bus statuses (shown as a badge + colour; never colour alone)**

| Status    | When                          | Rider sees                                                | Admin sees                    |
|-----------|-------------------------------|-----------------------------------------------------------|-------------------------------|
| Live      | Update in last 60 s           | Live                                                      | Live · 10 s ago               |
| Delayed   | No update 60 s–5 min          | Last seen 2 min ago · ~8 min                              | Delayed · 2 min since update  |
| Offline   | No update 5 min+              | Hidden from map; stop card says "Tracking lost for Bus 3" | Offline · 6 min · Call driver |
| Off route | \> 200 m from route for 2 min | Bus 3 is off its usual route. ETA unavailable.            | Off route · since 4:12 pm     |
| Passed    | Bus beyond the rider's stop   | Bus 3 has passed your stop. Next: Bus 5 in 14 min         | —                             |

**Rider messages**

| Situation            | Message                                                                        |
|----------------------|--------------------------------------------------------------------------------|
| No buses running     | No buses are running right now. Check back closer to your usual time.          |
| No buses on my route | No bus on {Route} right now.                                                   |
| Weak or no internet  | Reconnecting… Showing last known positions.                                    |
| Wrong or old link    | We can't find this bus page. Ask your transport office for the latest link.    |
| Location denied      | Showing all stops A–Z. Allow location to see nearby stops first.               |
| Alerts blocked       | Alerts are blocked in your browser settings. You can still check the ETA here. |

**Driver messages**

| Situation                     | Message                                                                 |
|-------------------------------|-------------------------------------------------------------------------|
| Wrong PIN                     | Wrong PIN. {n} tries left.                                              |
| Locked out                    | Too many tries. Try again in 10 min or ask your transport office.       |
| Phone not registered          | This number isn't registered. Ask your transport office to add you.     |
| Location only while using app | Tracking will stop when the screen locks. Allow "All the time". \[Fix\] |
| No signal                     | No signal. Saving your route offline ({n} points).                      |
| Back online                   | Back online. Route uploaded.                                            |
| Weak GPS                      | Weak GPS. Keep the phone near the windscreen.                           |
| Bus already on a trip         | Bus 3 is already on a trip with {Driver}. Ask your admin to end it.     |
| Auto-ended                    | Trip ended automatically after 20 min at the last stop.                 |

**Admin messages**

| Situation             | Message                                                                          |
|-----------------------|----------------------------------------------------------------------------------|
| Route with \< 2 stops | Add at least 2 stops to save this route.                                         |
| Stop far from route   | This stop is {n} m from the route. Move it closer or redraw the route.           |
| Duplicate phone       | A driver with this phone number already exists.                                  |
| Link slug taken       | That link is taken. Try {suggestion}.                                            |
| Save failed           | Couldn't save. Check your connection and try again. Your changes are still here. |

## Notifications

A rider gets at most one arrival alert per trip (PRD R7), plus one delay notice if the bus stalls, so each must make sense on a lock screen without opening the app.

| Notification                          | Title                  | Body                                                   | Tap opens  |
|---------------------------------------|------------------------|--------------------------------------------------------|------------|
| Bus near stop                         | Bus 3 is 5 min away    | Heading to {Stop}. Leave now to catch it.              | Bus detail |
| Bus delayed after alert set           | Bus 3 is running late  | Last seen 3 min ago. We'll alert you when it moves.    | Bus detail |
| Driver tracking (persistent, Android) | LIVE: sharing location | {Route} · Tap to open. Tap STOP in the app to end.     | Trip live  |
| Driver offline queue                  | No signal              | Saving your route. It uploads when you're back online. | Trip live  |

**Rules**

- Title ≤ 30 characters, body ≤ 70, so nothing is cut off on small Android phones.

- Put the bus and the minutes in the title; the rider may read nothing else.

- No alerts between 10 pm and 6 am unless a trip is actually running.

- Never send marketing or "we miss you" messages through the alert channel.

## Languages and accessibility

The MVP ships in English with every string in one translation file, so Hindi and regional languages (PRD R13, P2) are a translation job, not a code change.

**Languages**

- Keep all strings in packages/shared/i18n/en.json; no text hard-coded in components.

- Use placeholders for names and numbers ({bus}, {min}), never build sentences by joining pieces, because word order changes between languages.

- First languages after English: Hindi, then the pilot college's state language. The driver app comes first, because drivers are the most likely to need it.

- Translations are checked by a native speaker who rides the bus, not only by machine translation.

- Allow 40% extra space in buttons and labels; Hindi and Tamil strings often run longer than English.

**Accessibility**

- Status is always text + icon + colour; never colour alone ("Live", "Delayed", "Offline" badges).

- Every bus marker has a screen reader label: "Bus 3, 6 minutes from your stop, live".

- Live ETA changes are announced politely (aria-live="polite"), at most once a minute, so screen readers aren't flooded.

- Rider text at least 16 px; driver app text at least 20 px and START / STOP buttons at least 64 px tall, for use at arm's length.

- Contrast at least 4.5:1 for text, checked in both light and dark mode.

- Never rely on the map alone: the stop card shows the ETA as text for riders who can't use the map.

**Before shipping any new string**

- [ ] Uses a word from the Terminology table

- [ ] Follows the Formatting rules

- [ ] Under 15 words (6 for labels)

- [ ] Says what to do next, if it's an error

- [ ] Added to en.json with a placeholder, not hard-coded
