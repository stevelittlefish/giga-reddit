# TODO

High-level plan for Giga Reddit. Tick items off as they land. The features are
described in the [README](README.md), and the working rules are in
[AGENTS.md](AGENTS.md).

## Foundations

- [x] Skeleton extension: manifest, service worker, empty popup, icons. Loads unpacked in Brave and does nothing.
- [x] Test setup under `tests/` (see AGENTS.md for the command).
- [x] Shared "more replies" expander for hidden comments, used by page export and the media downloader.

## Page export

- [x] Capture the post and comments from the rendered page, including the extra metadata. Edited status and author flair are still missing (see open questions).
- [x] Markdown output.
- [x] JSON output.
- [x] Copy to clipboard and save as a file from the popup.
- [x] Right-click a comment to copy one reply chain: the post down to that comment, fetching ancestors that "Continue this thread" pages hide.
- [x] Export a subreddit's feed (every post loaded in the page) as Markdown or JSON from the same popup buttons, with estimated up and down votes worked out from the score and upvote ratio. Long feeds drop old faceplate-batch groups from the page as you scroll, so feed-watch.js keeps each post as it's removed. The popup asks for a number of posts and scrolls until it has them.
- [x] Show the reply chain in its own tab, loading hidden ancestors a batch at a time on request, instead of copying blind. Each fetched page turned out to add only about one ancestor, so a fixed limit cut deep chains short.

## Media downloader

- [x] Vendor Mediabunny.
- [x] Find media by scanning the page.
- [ ] Maybe: also watch the tab's network requests for media. Skipped for now, since scanning finds the videos without it. Add it only if the live tests show media being missed.
- [x] Merge Reddit video and audio into one MP4, falling back to separate files.
- [x] Popup button that downloads everything, through a download page that shows each item's progress.
- [ ] Maybe later: per-item downloads and a toolbar badge count. The master asked for one button that gets everything, so these wait until someone wants them.

## Account switcher

- [x] Save and restore each account's Reddit cookies, encrypted.
- [x] Switch accounts without logging out, re-saving the current account first.
- [x] Show the active account: toolbar badge, page marker and the "Posting as" label.

## Later

- [ ] Page export: include the post's own images and gallery links. A gallery post currently exports its text only (comment images already come through). Reuse the media downloader's gallery finding once it exists.
- [ ] Media: post video players carry a `packaged-media-json` attribute listing ready-made MP4s with audio included (`packaged-media.redd.it`). Comment players don't. It could be a backup if merging fails.

## Open questions

- [x] Confirm the reddit-video-grabber source is available on this machine. It is, at `~/scratch/reddit-video-grabber`.
- [x] Find a reliable way to read the logged-in username on current Reddit. `GET /user/me/` redirects to `/user/<name>/`, and the page has `rs-current-user` (with `id` and `display-name`) inside a `<template>`, so only the template's `.content` can see it.
- [ ] Big threads only show about 100 comments at first and load more as you scroll. Find out how, so export and the media downloader can get the rest.
- [ ] Find the markup for edited comments and comment author flair, so export can include them.
- [ ] Decide what to do about "More replies" links (Reddit's continue-thread links), which open a separate page instead of loading in place. Found so far (2026-10-15): a comment's own page sends that comment and all its ancestors inside `<template>` elements, with `parentid` and `parent-permalink` on each, and the reply chain copy uses this. On those pages `depth` counts from the page's focused comment, so it can be negative. The full export still stops at these links.
- [ ] Check whether Reddit refreshes session cookies after they've been saved.
- [ ] Big galleries: check that every slide is in the page before you click through. The carousel has `fetch-ahead-count="3"`, which hints that it might not be.
