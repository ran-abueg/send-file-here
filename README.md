# Send file here

A file drop for a printing shop with two deployment modes: the original local Wi-Fi receiver and an online browser-to-browser trial for Vercel.

**Neither mode needs customer accounts, cloud file storage, a database, or Supabase keys.** The local mode runs on your computer. The online trial can accept connections from mobile data or other Wi-Fi networks when a direct WebRTC connection is possible.

## Online Vercel trial

Vercel hosts static pages. PeerJS's free public signaling service introduces the customer and shop browsers; file bytes travel over a WebRTC data connection. No upload API, filesystem, or private keys run on Vercel.

1. Deploy this folder with the Vercel CLI (`vercel --prod`) or import its repository. `vercel.json` selects `npm run build:trial` and the `dist-trial` output folder.
2. Open `https://YOUR-DEPLOYMENT.vercel.app/shop` on the shop computer. Wait for **Ready to receive**.
3. Keep that receiver tab open. Scan its QR on a second device or copy the **full customer link**, including the part after `#`.
4. Send a sample file using the other device's mobile data. The receiving tab shows the job after every file arrives.
5. Download files before refreshing, navigating away, or closing the receiver. The trial inbox exists only in that tab's memory, with a 256 MB cap. It has no 24-hour persistence.

The shop browser stores a non-exportable receiver signing key in IndexedDB. The QR includes the public key and receiver ID; customers verify the intended receiver before sending any files. Refreshing preserves that browser's QR identity but clears received files. Clearing browser site data changes the identity and requires a new QR sign. Opening `/shop` on another browser creates a separate receiver, never access to an existing shop inbox. Keep only one tab open for a given receiver.

This is a **technical trial using sample files**, not a claim that Vercel Hobby permits commercial shop use. [Vercel Hobby is for personal/noncommercial use](https://vercel.com/legal/terms). No paid plan or paid relay is activated by this code. Before using it as the shop's live service, choose hosting terms suitable for that use.

**Network limitation:** this free trial includes STUN and free shared signaling, but no TURN relay. Some mobile carriers, VPNs, firewalls, and combinations of networks prevent direct connections. The page then reports a connection error and retains the selected files for retry. A retry cannot fix a network that requires a relay. PeerJS does not guarantee availability of its free shared service. [PeerJS connection FAQ](https://peerjs.com/client/faq), [free TURN discontinuation](https://github.com/orgs/peers/discussions/1172).

For this trial, the receipt means the complete files reached the receiving browser, not that they were saved to disk or printed. Retries are deduplicated while that receiver tab remains open; refreshing the receiver clears its receipt history too. Print settings and payment are still confirmed by staff.

The public sign uses the complete QR destination. Opening just the site's homepage does not identify a receiver. Customer browsers never obtain the receiver's private key. The app does not request camera or microphone permission.

```powershell
npm run dev:trial
npm run build:trial
npm run test:trial
```

Trial browser tests run a local PeerServer and separate browser contexts to verify real file transfers, receiver identity, download bytes, and reconnect behavior without relying on the public signaling service. Only test configuration uses local signaling. The production trial bundle uses the public service.

## Start the original local Wi-Fi receiver

Requires Node.js 22.12 or newer (Node 24 LTS recommended).

```powershell
npm ci
npm run build
npm start
```

1. Open **http://localhost:8787/shop** on the shop computer.
2. Choose the Wi-Fi or Ethernet address that belongs to your shop network in the QR panel. Do not choose a VPN or virtual adapter.
3. Connect a phone to that network and test the customer link shown below the QR code.
4. Use **Print QR sign** to print a counter sign with both the code and the typed address.
5. Keep the computer awake and the server running during shop hours. The dashboard can be closed; the Node server receives files independently.

Windows may ask whether to allow Node.js through the firewall. Allow access on the trusted **private shop network**. Guest Wi-Fi with device isolation may block the upload page; the router needs to permit access to this computer on TCP port 8787. Keep other computer services inaccessible to customers. Reserve the computer's LAN address in your router so the printed QR code does not change.

The app works without internet once installed, as long as the customer and computer can reach each other on the local network. All fonts, icons, and QR generation are local. If an upload loses its connection, the customer sees **“Couldn’t send your files. Check your connection and try again.”** Files remain selected for retry while the page stays open. If the page itself cannot load, the browser shows its own connection error.

## Viewing received files

In either shop inbox, click **View** beside a file. PDFs have previous/next page controls; Word `.docx`, JPG/JPEG, PNG, WebP and plain text files open in a preview window. HEIC/HEIF previews depend on browser support. Older `.doc` files, spreadsheets, presentations and other unsupported formats can still be downloaded and opened in a compatible application. Password-protected or damaged files show a download fallback.

Previews run on the shop device using locally hosted PDF.js and docx-preview libraries. Documents are not sent to an external viewing service. Word previews can differ from the original layout and fonts; download the original for final printing. Closing a preview releases its resources without deleting the received file. The online inbox still clears when the receiver tab refreshes or closes.

## Customize

Copy `.env.example` to `.env` and restart the server after changes:

```dotenv
SHOP_NAME="My printing shop"
WIFI_NAME="My shop Wi-Fi"
PORT=8787
RETENTION_HOURS=24
MAX_STORAGE_MB=1024
```

`DATA_DIR` can optionally point to another local folder. The default is `./data`, relative to the directory from which you start the app. Data, environment files, test artifacts, and uploads are excluded from Git.

## What is included

- Responsive customer page with multiple-file selection, drag and drop, removal, and size/type validation.
- Name, optional instructions, paper size, print color, and copy count. These are requests for staff to confirm, not automatic printing or pricing.
- Real upload progress, receipt confirmation, connection errors, and retry without duplicate submissions.
- Local-only staff inbox with automatic refresh, search, new/completed filters, individual downloads, and confirmed deletion.
- Network selection, locally generated QR codes, and an A4 printable sign.
- 10 files per submission, 25 MB per file, and 100 MB combined. Supported files: PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, JPG/JPEG, PNG, WEBP, HEIC/HEIF, TXT, ODT, ODS, ODP.

## File lifecycle and access

“No cloud storage” still requires a local copy to print. Received files and their instructions are kept in `data/jobs` for **24 hours** by default, including unprinted submissions. Cleanup runs every minute and at startup. Manually deleting a submission removes its files immediately. **Mark completed does not delete files.** Downloads saved elsewhere on the computer are separate copies and must be deleted separately.

Uploads stream to temporary local files and only appear in the inbox after the full request validates and its metadata is saved. Incomplete uploads are discarded on failure or startup. Retries use the same random submission ID and return the original receipt if the first attempt succeeded but its response was lost. A lost connection cannot show success until receipt is confirmed.

Customers can upload but cannot list or download submissions. Staff routes require both a loopback connection and a localhost/loopback host name. There is no login screen. Access to the shop computer is therefore the staff access boundary. Do not place this no-login version behind a reverse proxy, tunnel, or public port forward. It uses local HTTP; use it only on the intended trusted shop network. Internet access and HTTPS would require a different deployment.

The default inbox cap is 1 GB. The server conservatively reserves up to 250 MB per active multipart upload and permits at most four simultaneous uploads. The “clear some space” message may appear before the nominal cap is full. File-type checks are not a malware scanner; the app never automatically opens, runs, converts, or prints received files. Review files with your normal protected printing software.

## Development and checks

```powershell
npm run dev
npm run build
npm test
npm run test:e2e
```

`npm run dev` serves React with Vite middleware and the API through the same Node server at port 8787. Staff access rules remain enforced. Production uses the static build from `dist`.

Backend tests use Node's built-in runner and temporary folders under `.test-data`. Browser tests use Playwright with installed Microsoft Edge, a separate server on port 8788, and `.test-data/e2e`. They do not touch the shop inbox. To use another installed browser, change the Playwright `channel` in `playwright.config.ts`.

Tests cover byte-preserving uploads/downloads, stable retry receipts, persistence, validation, partial-file cleanup, access restrictions, expiry, the customer-to-staff flow, connection failure/retry, a mobile viewport, dialogs, and the QR sign. Physical phone scanning and router/firewall access still need a test on the actual shop network before customers use it.

## Stack

React + TypeScript + Vite, plain CSS, Express, Multer disk uploads, local JSON metadata, Phosphor icons, and `qrcode.react`. `package-lock.json` pins the installed dependency versions.
