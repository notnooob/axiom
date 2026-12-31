<!--
  The privacy notice. src/privacy.tsx draws it at /privacy, after the plain-language
  summary; edit this file, not the page, for anything the notice itself says.
  Keep it true: if a feature starts sending something somewhere, say so here.
-->

## Who this notice is for

Axiom is a free, open-source calculator that works the way a TI-Nspire does, in a web browser. It is published as free software under the GNU General Public License, version 3 or later. This notice explains what information Axiom handles, where that information is kept, and the only circumstances in which anything leaves your device. It covers the public copy at <https://useaxiom.app>, the installed app, documents opened with either, and the feedback board at <https://feedback.useaxiom.app>. Anyone may run their own copy of Axiom, since it is free software. The app behaves the same everywhere, so this notice still describes it, but whoever runs that copy is responsible for their own web host.

The Axiom project operates no service that stores your work. There is no account to create, no user database, and no server that receives your documents, entries, answers or chats. The people who maintain Axiom cannot see them. The one service the project does run is the feedback board, and it holds only what you choose to post there (see "The feedback board" under "When information leaves your device").

## What Axiom does not collect

- No names, email addresses, phone numbers, passwords or accounts.
- No analytics, telemetry, crash reports, or records of how the app is used.
- No advertising, trackers, pixels, social plug-ins or third-party scripts.
- No cookies. Axiom sets none and reads none. The feedback board sets none for visitors either; its only cookie is the maintainer's own sign-in.
- No device fingerprinting, location data or contact lists.
- No profiling, and no automated decisions about you.

## What is stored on your device

Everything Axiom saves stays on this device, in this browser (and in a backup folder, if you choose one):

- **Documents.** Files in My Documents are kept in the browser's IndexedDB store, including documents opened from a `.tns` file or from a connected handheld.
- **The Scratchpad and settings.** The unsaved document, preferences (theme, keypad layout, sounds, text size) and the open document are kept in the browser's local storage.
- **Chats and the assistant's settings.** If you install the Assistant, its conversations, its settings and the API key you enter are kept in this browser so you can return to them.
- **Add-ons.** Installed add-ons and whatever data each one keeps are stored in this browser. Each add-on's page in the store lists exactly what that is before you install it.
- **The offline copy.** A service worker keeps the app's files, and the files of the add-ons you installed, so Axiom starts without a network connection.

- **A backup folder, if you choose one.** In browsers that allow it, **Settings ▸ Backup** can keep a copy of My Documents and the Scratchpad in a folder on your computer. Axiom writes there only after you pick the folder and your browser gives permission, and it remembers which folder it was and which files it wrote. To tell its own files from others, it may read a file that has the name it wants to use. It never deletes a file that was already there, and copies stay after you delete a document or turn the backup off. If the folder is one that another program syncs (OneDrive, iCloud Drive, Google Drive), that program sends the copies to its own service, under its terms.

None of this is transmitted to the Axiom project or to anyone else, and it does not sync between devices. Unless you have a backup, in that folder or downloaded as a zip, it is gone if this browser's data is cleared or the device is lost.

## When information leaves your device

Only in the following cases, and only because you chose them.

### The AI assistant (optional, and off until you set it up)

The Assistant add-on is not installed by default. Once installed, it does nothing until you enter an API key for a provider you choose: Anthropic, OpenAI, Google, OpenRouter, or an OpenAI-compatible service of your own.

When you send a message, Axiom sends it **directly from your browser to that provider**, together with the context the assistant needs to help: a summary of the calculator's state (the document, its pages, their contents and settings), the results of the calculator steps it takes, any standing notes you have written about yourself, and, when it asks to look at the screen, a picture of it. The provider answers directly to your browser. Axiom has no server in the middle and keeps no copy of the exchange.

That provider is a separate organisation and handles the information under its own privacy policy and terms. Read them before you use the assistant, and do not send it anything you would not send that provider.

Your API key is kept in this browser's storage. Anyone who can use this browser profile can use it, so remove the key in the assistant's settings before handing the device on. Your provider may charge the key's owner for use.

### Add-ons you install

Add-ons are optional. Each one lists the permissions it asks for and, where it uses the network, the hosts it may contact, before you install it. Only the Assistant and Packs contact the network themselves; the others work on your device (Read Aloud's voices are your browser's, below). An add-on cannot read another add-on's data.

### Packs

Packs are scripts published in GitHub repositories by third parties. When you install or update one, Axiom downloads its files from GitHub (`raw.githubusercontent.com` and `api.github.com`), and GitHub sees the request as any web server would. Packs then run in a sandbox with no network access of their own, and reach the calculator only through the permissions their listing shows.

### What's new

**What's new** fetches the release notes from GitHub (`raw.githubusercontent.com`) so they are current without a new build. That happens when you open it, and when it opens by itself once after an update. The request carries nothing about you or your documents, and GitHub sees it as any web server would.

### Delivering the app

Axiom is a set of static files, served by a web host (Cloudflare for the public copy). As with any web server, that host receives the request itself: your IP address, the address of the page, your browser's user agent and the time. It uses these to deliver the files and protect the service, under its own privacy policy. Axiom has no application server or database, and none of this is linked to your documents, which never reach it.

### The feedback board

The feedback board at <https://feedback.useaxiom.app> is a separate website where anyone can report bugs, suggest features, ask questions, comment and vote. It is optional, and the calculator never sends anything to it. It is the one place where the Axiom project keeps information on a server, and only what you post there.

- **What you post is public.** Titles, descriptions, comments and attached files can be read by anyone. They are stored with Cloudflare (D1 and R2) on the project's account until they are deleted. Do not post personal information, or a document you would not publish.
- **No account, no name of yours.** The board asks for no name, email address or password. The first time you open it, your browser makes a random identifier and keeps it in this site's local storage. With each post, comment or vote, your browser sends that identifier. The board stores only a one-way hash of it, which ties your posts and votes together and picks the two-word name shown beside them, such as "Tidy Otter". Votes are shown only as a count, never as a list of who voted.
- **The check that you're a person.** Starting a new post loads Cloudflare Turnstile, a check that runs in the page for a moment and then disappears. To tell people from automated spam, it reads signals from your browser and how it behaves, and Cloudflare handles these under its own privacy policy. No cookie is set for it, and it is not loaded for reading, voting or commenting. The board receives only Turnstile's yes or no.
- **Your connection.** To stop floods of posts, the board counts each IP address's posts, comments, votes and sign-in attempts per minute, using Cloudflare's rate limiting. The board does not store IP addresses with anything you post. When Turnstile is checked, your IP address goes with the token to Cloudflare, so it can compare the two. Cloudflare, as its host, sees each request as described under "Delivering the app".
- **Editing and history.** You can edit your post's title, description and type until the maintainer closes it. Each change shows in the post's discussion with who made it and when. A changed title stays visible there, crossed out, as on GitHub; a changed description keeps no copy of the old text.
- **Removing a post.** The browser you posted from can delete your post, with **Delete post**, until the maintainer has put it on the roadmap or closed it. After that, or to have a comment or attachment removed, open an issue in the issue tracker (see [Contact](#contact)) with a link to it. The maintainer can delete anything on the board. Deleting a post deletes it for good, with its comments, votes, history and files. Clearing this site's data in your browser gives you a new identifier and a new name. Your earlier posts stay up, but they are no longer linked to you, so you can no longer edit or delete them.

### Reading text aloud

The Read Aloud add-on uses the voices your browser or operating system provides. Some browsers speak locally; others send the text to their own service to synthesise speech. Which happens is decided by your browser and its settings, not by Axiom.

### A connected calculator

**Handheld** in the header and the Handheld Extended add-on talk to a TI-Nspire over a USB cable using the browser's WebUSB support. Documents, screenshots and settings travel over that cable only; nothing about the connection is sent over a network.

## Share links

A share link carries a whole document inside the part of the address that follows `#`. Browsers never send that part to a server, so a link shares a document without uploading it anywhere. Anyone who receives the link can read the document, so treat it as you would the document itself. Sending a link through the share sheet, by email or as a QR code hands it to the app or person you choose, under their terms.

Lessons (`#L=`) and Teacher Kit quizzes (`#Q=`) travel the same way. A student's answer code from Teacher Kit holds the name the student typed and their answers. It goes only where the student pastes or sends it, and a teacher who collects codes keeps them in their own browser. Axiom never transmits either.

## Security

Axiom is served over HTTPS and keeps working with the network off. Documents are stored in your browser's storage, which Axiom does not encrypt beyond whatever protection your device and browser provide. Anyone who can use this browser profile, or read its files, can read them. Use your device's screen lock and disk encryption, and avoid saving sensitive work on a shared or public computer. As free software, Axiom comes with no warranty (GNU GPL v3, sections 15 to 17).

## Your choices and rights

Apart from what you post on the feedback board, the Axiom project holds no personal information about you, so there is nothing for it to disclose, correct, export or erase on request. Your information is on your device, where you can reach it at any time:

- **Read and export it.** Open your documents in My Documents, download them as files, or back everything up.
- **Delete it.** Delete documents and chats individually, uninstall an add-on and choose to delete its data, or use **Restore Factory Defaults** to remove documents, preferences and the Scratchpad at once. Clearing this site's data in your browser's settings removes everything, including the offline copy. Copies in a backup folder are ordinary files on your computer: delete them there.
- **Choose the assistant.** Install it or not, use your own key, and remove the key at any time.
- **Remove what you posted.** Ask in the issue tracker for a feedback board post, comment or attachment to be deleted, as described under "The feedback board".

Axiom does not sell personal information, does not share it for advertising, and does not use it to build a profile. If information has reached an AI provider through the assistant, that provider is responsible for it and handles requests about it; its privacy policy explains how. If you are in the European Economic Area, the United Kingdom or a region with similar laws, you may also complain to your local data protection authority about processing by that provider or by the host. The only processing by the Axiom project that such a complaint could concern is the feedback board.

## Children and classroom use

Axiom is made for students and asks nothing about them. There is no account, no age check and no personal information to provide. The Assistant is not installed by default and does nothing until a teacher, parent or student adds a key; leaving it off keeps all work on the device. Press-to-Test keeps a test's work in separate storage and can switch off add-ons for the length of the test. The feedback board asks for nothing about a student either, but what is posted there is public, so students should not include their name or school.

## Changes to this notice

This notice is updated when Axiom's behaviour changes, and a change takes effect when it is published. A change that affects what leaves your device is also described in **What's new**, and earlier versions of this notice are kept in the project's public history on GitHub.

Last changed: 27 December 2026.

## Contact

Questions, corrections or concerns about this notice can be raised in the project's public issue tracker at <https://github.com/notnooob/axiom/issues>. Please do not include personal information in a public issue.
