# App Flow: Live Bus Tracker

Nov 29, 2026 · @Ninad Pandith M N

This doc maps every screen and path for riders, drivers and admins in the MVP defined in Doc. Requirement IDs (R1–R13) refer to that PRD.

## App map

The product is three apps on one backend: riders need no login, drivers use an Android app, admins use a web panel.

![app map · 3 apps, 14 screens](images/app-flow-1.png)

app map · 3 apps, 14 screens

Highlighted screens are where each user spends most of their time: riders on the live map, drivers on Trip live, admins on the fleet dashboard.

## Rider flow

A first-time rider opens the link, picks a stop once, and from then on sees their ETA the moment the map loads.

![rider flow · open link to near-stop alert](images/app-flow-2.png)

rider flow · open link to near-stop alert

The saved stop lives in the phone's browser storage, so a returning rider skips the stop picker.

| Screen           | Shows                                                                                | Rider actions                                          | States and edge cases                                                                                                                                                                         | PRD        |
|------------------|--------------------------------------------------------------------------------------|--------------------------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|------------|
| Live map (home)  | Route lines, stops, bus markers with label and status badge; stop card at the bottom | Pan/zoom, tap a bus, tap a stop, tap "Change stop"     | **Loading:** skeleton map. **No buses live:** "No buses running right now" + next scheduled time if known. **Weak network:** "Reconnecting…" banner, last positions stay with their age shown | R1, R4, R6 |
| Pick my stop     | Search box + list of stops, sorted by distance if location allowed                   | Search, tap a stop to save it                          | **Location denied:** list sorted A–Z instead. **Stop on 2+ routes:** ETA card shows the next bus on each                                                                                      | R2         |
| Bus detail + ETA | Bus label, route, status, minutes to my stop, last update age                        | Tap bell to set alert, "Follow bus" to keep it centred | **Delayed** (no update 60 s): grey marker, ETA shown as "~". **Offline** (5 min): marker hidden, "Tracking lost". **Passed my stop:** shows next bus instead. **Off route:** ETA hidden       | R2, R4     |
| Alert settings   | Saved stop, alert lead time (3 / 5 / 10 min), on/off                                 | Toggle alert, change lead time                         | **Push denied:** explain how to enable in browser settings; ETA still works. **iPhone:** prompt to "Add to Home Screen" first (required for web push on iOS)                                  | R7         |

## Driver flow

The driver's job is one tap: after first-time login and permission setup, the app remembers everything and tracks in the background.

![driver flow · login to trip summary](images/app-flow-3.png)

driver flow · login to trip summary

While offline, points are queued on the phone and uploaded in order when the signal returns, so the trip history has no gaps.

| Screen             | Shows                                                                                                   | Driver actions                         | States and edge cases                                                                                                                                          | PRD    |
|--------------------|---------------------------------------------------------------------------------------------------------|----------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------|--------|
| Phone + PIN login  | Phone number field, 4-digit PIN                                                                         | Enter phone + PIN                      | **Wrong PIN:** error, 5 tries then 10 min lock. **Not registered:** "Ask your transport office to add you"                                                     | R3     |
| Permissions check  | Why location is needed; buttons to allow location "All the time" and to ignore battery optimisation     | Tap Allow; follow settings guide       | **Only "While using" granted:** warn that tracking stops when locked; offer PWA fallback (R9). **Battery saver on (Xiaomi, Oppo, Vivo):** brand-specific steps | R3, R9 |
| Choose bus + route | Last used bus and route preselected; big Start button                                                   | Change bus or route, tap Start         | **Bus already live with another driver:** block, show who; admin can force-end. **No route assigned:** pick from list                                          | R3     |
| Trip live          | Large "LIVE" status, route name, elapsed time, last sent time, GPS quality dot; persistent notification | Tap Stop (hold 2 s to avoid accidents) | **No signal:** "Saving offline" with queued count. **GPS weak:** amber dot. **App killed by OS:** notification restarts tracking; admin sees Delayed           | R3, R4 |
| Trip summary       | Duration, distance, stops passed, any tracking gaps                                                     | Done (back to Choose bus)              | **Auto-ended** after 20 min idle at last stop: show "Trip ended automatically"                                                                                 | R3     |

## Admin flow

An admin sets up the organisation once in about 30 minutes, then uses the fleet dashboard daily to spot buses that stop reporting.

![admin flow · one-time setup, then daily monitoring](images/app-flow-4.png)

admin flow · one-time setup, then daily monitoring

Setup order matters: routes need stops before buses can be assigned, and drivers need a bus before their first trip.

| Screen                | Shows                                                          | Admin actions                                                   | States and edge cases                                                                                                                                    | PRD    |
|-----------------------|----------------------------------------------------------------|-----------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------|--------|
| Admin login           | Email + password or magic link                                 | Sign in                                                         | **First admin:** creates the organisation. **Invited admin:** joins existing org                                                                         | R5     |
| Org settings + link   | Org name, type, timezone, rider link + QR code                 | Edit details, copy link, download QR poster                     | **Slug taken:** suggest alternatives                                                                                                                     | R5, R6 |
| Routes + stops editor | Map with route line and numbered stops; stop list in order     | Draw route by clicking the map, drop stop pins, drag to reorder | **Stop far from route (\> 100 m):** warning. **Route with \< 2 stops:** can't save. **Editing a route with a live trip:** changes apply to the next trip | R5     |
| Buses + drivers       | Two lists: buses (label, plate) and drivers (name, phone, PIN) | Add, edit, deactivate; reset driver PIN                         | **Duplicate phone:** blocked. **Deactivate bus mid-trip:** ends the trip first                                                                           | R5     |
| Live fleet dashboard  | Map + table of buses: status, driver, route, last update age   | Filter by status, open a bus, call driver, force-end trip       | **All offline outside service hours:** "No trips running". **Delayed \> 5 min:** row turns red                                                           | R4, R8 |

## System flows

Every GPS point takes the same path: driver app, ingest function, database, realtime push, rider map; nothing polls.

![system sequence · one GPS point, driver to rider](images/app-flow-5.png)

system sequence · one GPS point, driver to rider

The rider app computes the on-screen ETA itself from the route distances it loaded; the server computes ETA only to decide when to send alerts.

| Rule            | Trigger                             | What happens                                                                                   | PRD    |
|-----------------|-------------------------------------|------------------------------------------------------------------------------------------------|--------|
| Send cadence    | Trip live                           | Every 5 s while moving, every 30 s when speed \< 2 km/h                                        | R3     |
| Bad GPS filter  | Each point                          | Drop if accuracy \> 50 m or implied speed \> 120 km/h                                          | R1     |
| Bus status      | No new point                        | 60 s → Delayed; 5 min → Offline (hidden from riders)                                           | R4     |
| ETA             | Each new point on the rider's route | Remaining distance along route ÷ 2-min average speed (floor 20 km/h when nearly stopped)       | R2     |
| Off route       | \> 200 m from route for 2 min       | ETA hidden; admin sees "Off route"                                                             | R2, R8 |
| Near-stop alert | ETA ≤ rider's lead time             | One web push per rider per trip; never repeated                                                | R7     |
| Offline upload  | Signal returns                      | Queued points sent in one batch, in order; old points update history only, not the live marker | R3     |
| Auto-end trip   | 20 min stationary at last stop      | Trip closed, driver sees "Trip ended automatically"                                            | R3     |
| Data retention  | Daily job                           | Delete location rows older than 30 days                                                        | NFR    |
