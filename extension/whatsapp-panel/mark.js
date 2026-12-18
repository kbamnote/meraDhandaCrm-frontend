// Tells the CRM that WhatsApp may be framed on this machine.
//
// Without it the page cannot find out: a frame the browser refused is
// cross-origin like a real one, so the page has no way to see the blank box
// and would show an empty panel to everyone who has not installed this.
// Marked instead, the page embeds WhatsApp where it will work and falls back
// to its own window where it will not.
//
// Runs at document_start, so the mark is on the page before React reads it.
document.documentElement.setAttribute('data-whatsapp-embed', 'on');
