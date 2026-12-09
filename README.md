<p align="center">
  <img src="docs/mascot.png" alt="The Giga Reddit mascot: an armoured robot Snoo in a red cape" width="360">
</p>

# Giga Reddit

A Chrome extension for Reddit that lets you switch between accounts easily, export threads as Markdown for pasting into LLM conversations, and download the images and videos from posts.

## Features

### Account switcher

Save several Reddit accounts and switch between them from the toolbar, without logging out or typing passwords. The toolbar icon and a coloured marker on the page show which account you're on, and a "Posting as" label appears next to comment and post boxes.

To add an account, click **Log in another**, log in, then click **Save account**. Don't use Reddit's own "Log Out": it ends the saved session, and you'll have to log in to that account again.

Saved logins never leave your browser. As with any site you stay logged into, someone using your browser could switch to them.

### Page export

Export a comment thread (the post and its comments) as Markdown to paste into an LLM chat, or as JSON. Copy it to the clipboard or save it as a file. It expands hidden replies first, up to a limit you can set, so very large threads may not be captured in full.

On a subreddit's own page (any sort, such as New or Top), the same buttons export the feed instead: every post shown since the page loaded, in feed order, with its title, author, time, score, upvote ratio, estimated up and down votes, comment count, flair, link and text. Set **Posts to export** (100 by default, up to 500) and Giga Reddit scrolls the page for you until it has that many, or until no more posts load. Keep the popup open while it scrolls. Reddit removes older posts from the page as you scroll further, so Giga Reddit keeps a copy of each one as it goes; reloading the page starts the collection again. The export starts from the first post the page showed, so if Reddit put you back partway down the feed, open the subreddit in a new tab to start from the newest. Reddit only shows the score and the upvote ratio, so the up and down counts are estimates, and they're left out when the numbers can't support one (a score of 0, or a ratio close to 50%).

To copy just one conversation, right-click a comment and choose **Open thread down to this comment**. A new tab shows the post and the line of replies leading to that comment, top first. Comments that Reddit hides behind "Continue this thread" pages are fetched a batch at a time: the first batch loads by itself, and if the chain still doesn't reach the post, click **Load more** to fetch the next batch. If loading stops, the tab says why. Each comment shows the number it has in the copied Markdown, such as [3], so you can find the comments an LLM refers to; loading earlier comments renumbers them. Click **Copy Markdown** to copy what's there; if the chain is incomplete, the copy says so.

### Media downloader

Download the images, GIFs and videos from a thread, including those in comments and every image in a gallery. Reddit videos are saved with their sound. Files go to `Downloads/reddit-media/`, in a folder for each thread. Media linked from other sites, such as Imgur or YouTube, isn't downloaded.

## Installing

Giga Reddit isn't on the Chrome Web Store. To install it from this repository:

1. Open `brave://extensions` (or `chrome://extensions` in Chrome).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this repository's folder.

There's no build step. The repository folder is the extension.

## Licence

See [LICENCE](LICENCE).

**El. Psy. Kongroo.**
