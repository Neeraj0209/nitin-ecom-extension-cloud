# @nitin_ecom Extension (Cloudflare OTP Edition)

Combined **Meesho Supplier + Flipkart Seller** Chrome extension in **Dark Obsidian & Violet** theme, connected to the live Cloudflare OTP & License Panel:

- **Live Panel:** `https://nitin-ecom-otp-panel.adminnnn.workers.dev`
- **Windows 7 Chrome 109 compatible** (plus Windows 10, Windows 11, macOS)
- **Zero embedded secrets** — all OTP validation, one-time redemption, expiry, PC-binding, and remote blocking happen on Cloudflare Workers + D1

> This project is completely separate from the earlier offline extensions and `owner-otp-generator.html`.

---

## Customer Download & Install
1. Download **`nitin-ecom-extension-cloud.zip`** and extract it to a folder.
2. Open Chrome → `chrome://extensions`.
3. Enable **Developer mode** (top-right).
4. Click **Load unpacked** and select the extracted folder (the one containing `manifest.json`).
5. Click the `@nitin_ecom` icon (or open Meesho Supplier / Flipkart Seller).
6. Enter the **One-Time OTP** generated in your Cloudflare panel and click **Unlock This PC**.

## Admin Workflow
1. Open `https://nitin-ecom-otp-panel.adminnnn.workers.dev` and log in.
2. Click **Generate OTP** (choose Lifetime / 1d / 7d / 30d / 90d / 1y, and 8-char / 6-digit PIN / 12-char format).
3. Click **Copy WhatsApp Message** and send it to the customer.
4. From the panel you can **Block / Restore / Reset PC / View Activity Logs** anytime — blocked users are locked out automatically on the next verification check.

## Anti-Copy Protection
- Each OTP is **one-time use** and bound atomically to the activating PC's `deviceId` + hardware fingerprint (`hwHash`).
- Copying the folder to another PC or Chrome profile immediately shows **Activate Extension** and rejects the already-used OTP.
- Cloning the entire Chrome profile + folder to another PC fails the live hardware check and locks with **New PC Detected**.
- Includes a 48-hour offline grace window if a paying customer's internet temporarily drops.
