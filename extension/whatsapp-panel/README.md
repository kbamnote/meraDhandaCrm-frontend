# MeraDhanda CRM — WhatsApp panel

Lets WhatsApp Web open **inside** the CRM, on the WhatsApp Web page.

## Why it is needed

WhatsApp Web sends this header on every response:

    X-Frame-Options: DENY

That forbids *every* website from showing WhatsApp in a frame. It is enforced
by the browser, so no change to the CRM — front end or server — can lift it.
Put in a frame without this extension, WhatsApp loads and stays blank white.

This extension removes that one header, and **only** for WhatsApp loaded from
`crm.meradhanda.in`. Opening WhatsApp normally is unaffected, and no other
site is touched.

It also marks the CRM page, so the CRM knows it may embed. On a computer
without the extension the page opens WhatsApp in its own window instead of
showing an empty panel.

## Install (per computer)

1. Open `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked**
4. Choose this folder (`extension/whatsapp-panel`)
5. Reload the CRM tab

WhatsApp Web in the sidebar now opens in the page. Sign in by scanning the QR
once on that computer.

To push it to every staff computer automatically instead, it can be packed and
deployed through Chrome policy with Google Workspace.

## What it can touch

- `web.whatsapp.com` — removes the framing headers, only when the frame was
  opened by `crm.meradhanda.in`
- `crm.meradhanda.in` — sets one attribute on the page so the CRM knows to embed

It reads no messages, stores nothing, and sends nothing anywhere.
