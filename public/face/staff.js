/*
 * Marking staff without a phone: pick the name, take the photo. Opened in the
 * app by somebody with the "Mark others' attendance" access (office.js hands
 * over when it is started with `staff`). The server decides in or out, takes
 * the time from its own clock, and marks nothing without a photo.
 */
window.StaffPunch = (() => {
  const $ = (id) => document.getElementById(id);
  const T = {
    en: { wait: 'Getting ready…', search: 'Search by name', none: 'Nobody is on the list yet. Ask your admin to open Team Attendance on the website and press "Staff without a phone".', notFound: 'Nobody found', not: 'Not marked', in: 'IN', out: 'OUT', back: 'Back', take: 'Take photo', frame: 'Keep the person’s face in view', saving: 'Saving…', already: 'Already marked', wrong: 'Wrong person', undone: 'Removed.', late: 'Too late to change it here. Please tell HR.', ok: 'OK', net: 'No answer from the internet. Nothing may have been marked; check the list.', load: 'Could not load. Check the internet.', retry: 'Try again', camera: 'The camera is not working. Please allow it and open this again.', noAccess: 'You do not have access to mark others’ attendance. Please ask your admin.' },
    hi: { wait: 'तैयार हो रहा है…', search: 'नाम से खोजें', none: 'लिस्ट में अभी कोई नहीं है। एडमिन से कहें कि वेबसाइट पर टीम उपस्थिति खोलकर "बिना फोन वाला स्टाफ" दबाएं।', notFound: 'कोई नहीं मिला', not: 'हाजिरी नहीं लगी', in: 'IN', out: 'OUT', back: 'पीछे', take: 'फोटो लें', frame: 'व्यक्ति का चेहरा कैमरे में रखें', saving: 'सेव हो रहा है…', already: 'पहले ही लग चुकी', wrong: 'गलत व्यक्ति', undone: 'हटा दिया।', late: 'अब यहां नहीं बदल सकते। HR को बताएं।', ok: 'ठीक है', net: 'इंटरनेट से जवाब नहीं आया। शायद हाजिरी नहीं लगी; लिस्ट देखें।', load: 'लोड नहीं हुआ। इंटरनेट देखें।', retry: 'फिर कोशिश करें', camera: 'कैमरा नहीं चल रहा। अनुमति देकर फिर खोलें।', noAccess: 'आपको दूसरों की हाजिरी लगाने का एक्सेस नहीं है। एडमिन से कहें।' },
    hinglish: { wait: 'Taiyaar ho raha hai…', search: 'Naam se search karein', none: 'List mein abhi koi nahi hai. Admin se kahein ki website par Team Attendance kholkar "Bina phone wala staff" dabayein.', notFound: 'Koi nahi mila', not: 'Attendance nahi lagi', in: 'IN', out: 'OUT', back: 'Peeche', take: 'Photo lein', frame: 'Vyakti ka chehra camera mein rakhein', saving: 'Save ho raha hai…', already: 'Pehle hi lag chuki', wrong: 'Galat vyakti', undone: 'Hata diya.', late: 'Ab yahan nahi badal sakte. HR ko batayein.', ok: 'Theek hai', net: 'Internet se jawab nahi aaya. Shayad attendance nahi lagi; list dekhein.', load: 'Load nahi hua. Internet dekhein.', retry: 'Phir try karein', camera: 'Camera nahi chal raha. Allow karke phir kholein.', noAccess: 'Aapko doosron ki attendance lagane ka access nahi hai. Admin se kahein.' },
    gu: { wait: 'તૈયાર થઈ રહ્યું છે…', search: 'નામથી શોધો', none: 'લિસ્ટમાં હજી કોઈ નથી. એડમિનને કહો કે વેબસાઇટ પર ટીમ હાજરી ખોલીને "ફોન વગરનો સ્ટાફ" દબાવે.', notFound: 'કોઈ મળ્યું નહીં', not: 'હાજરી નથી ભરાઈ', in: 'IN', out: 'OUT', back: 'પાછળ', take: 'ફોટો લો', frame: 'વ્યક્તિનો ચહેરો કેમેરામાં રાખો', saving: 'સેવ થઈ રહ્યું છે…', already: 'પહેલેથી ભરાઈ છે', wrong: 'ખોટી વ્યક્તિ', undone: 'દૂર કર્યું.', late: 'હવે અહીં બદલી શકાય નહીં. HR ને કહો.', ok: 'બરાબર', net: 'ઇન્ટરનેટથી જવાબ ન આવ્યો. કદાચ હાજરી નથી ભરાઈ; લિસ્ટ જુઓ.', load: 'લોડ થયું નથી. ઇન્ટરનેટ જુઓ.', retry: 'ફરી પ્રયાસ કરો', camera: 'કેમેરો ચાલતો નથી. મંજૂરી આપીને ફરી ખોલો.', noAccess: 'તમને બીજાની હાજરી ભરવાનો એક્સેસ નથી. એડમિનને કહો.' },
    mr: { wait: 'तयार होत आहे…', search: 'नावाने शोधा', none: 'यादीत अजून कोणी नाही. ॲडमिनला सांगा की वेबसाइटवर टीम उपस्थिती उघडून "फोन नसलेला स्टाफ" दाबा.', notFound: 'कोणी सापडले नाही', not: 'हजेरी लागली नाही', in: 'IN', out: 'OUT', back: 'मागे', take: 'फोटो घ्या', frame: 'व्यक्तीचा चेहरा कॅमेऱ्यात ठेवा', saving: 'सेव्ह होत आहे…', already: 'आधीच लागली आहे', wrong: 'चुकीची व्यक्ती', undone: 'काढले.', late: 'आता इथे बदलता येणार नाही. HR ला सांगा.', ok: 'ठीक आहे', net: 'इंटरनेटकडून उत्तर आले नाही. कदाचित हजेरी लागली नाही; यादी पहा.', load: 'लोड झाले नाही. इंटरनेट तपासा.', retry: 'पुन्हा प्रयत्न करा', camera: 'कॅमेरा चालत नाही. परवानगी देऊन पुन्हा उघडा.', noAccess: 'तुम्हाला इतरांची हजेरी लावण्याचा ॲक्सेस नाही. ॲडमिनला सांगा.' },
    mwr: { wait: 'त्यार हुय रह्यो है…', search: 'नाम सूं खोजो', none: 'लिस्ट में अजे कोई कोनी। एडमिन नै कैवो कै वेबसाइट माथै टीम हाजरी खोलर "बिना फोन आळो स्टाफ" दबावै।', notFound: 'कोई कोनी मिल्यो', not: 'हाजरी कोनी लागी', in: 'IN', out: 'OUT', back: 'पाछो', take: 'फोटो लेवो', frame: 'जणै रो चेहरो कैमरे में राखो', saving: 'सेव हुय रह्यो है…', already: 'पैला ही लागगी', wrong: 'गलत जणो', undone: 'हटा दियो।', late: 'अब अठै कोनी बदल सकै। HR नै बताओ।', ok: 'ठीक है', net: 'इंटरनेट सूं जवाब कोनी आयो। स्यात हाजरी कोनी लागी; लिस्ट देखो।', load: 'लोड कोनी हुयो। इंटरनेट देखो।', retry: 'फेर कोशिश करो', camera: 'कैमरो कोनी चालै। इजाजत देयर फेर खोलो।', noAccess: 'थानै दूजां री हाजरी लगावण रो एक्सेस कोनी। एडमिन नै कैवो।' },
  };
  const R = window.FaceReader;
  let conf; let t = T.en; let people = []; let who = null; let busy = false; let stopCam = null; let closing = null;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const say = (text) => { $('say').textContent = text; $('say').hidden = !text; };
  const time = (at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const tell = (type) => window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type }));

  async function ask(path, body, ms = 20000) {
    const stop = new AbortController(); const timer = setTimeout(() => stop.abort(), ms);
    try {
      const r = await fetch(`${conf.api}/office-device${path}`, { method: body ? 'POST' : 'GET', signal: stop.signal, headers: { 'Content-Type': 'application/json', Authorization: conf.auth }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const data = await r.json().catch(() => null);
      if (r.status === 401 || r.status === 403) { who = null; closeCamera(); note(t.noAccess); tell('blocked'); return { blocked: true }; }
      return { ok: r.ok && data !== null, status: r.status, data: data || {} };
    } finally { clearTimeout(timer); }
  }

  // ── The names ─────────────────────────────────────────────────────────────
  function note(text, retry) {
    const box = el('div', 'note'); box.append(el('p', '', text));
    if (retry) { const b = el('button', 'plain', t.retry); b.type = 'button'; b.onclick = retry; box.append(b); }
    $('names').replaceChildren(box); $('find').hidden = true; $('list').hidden = false;
  }
  const small = (url) => url.replace('/image/upload/', '/image/upload/c_thumb,g_face,w_112,h_112/');
  function draw() {
    if (!people.length) { note(t.none); return; }
    $('find').hidden = people.length < 8;
    const want = $('find').value.trim().toLowerCase();
    const rows = people.filter((p) => p.name.toLowerCase().includes(want)).map((p) => {
      const row = el('button', 'person'); row.type = 'button'; row.onclick = () => pick(p);
      const face = el('span', 'face', p.name.trim().charAt(0).toUpperCase());
      if (p.photo) { const i = new Image(); i.alt = ''; i.onload = () => face.replaceChildren(i); i.src = small(p.photo); }
      const text = el('span', 'who'); text.append(el('b', '', p.name));
      text.append(el('span', p.in ? 'done' : '', p.in ? `${t.in} ${time(p.in)}${p.out ? ` · ${t.out} ${time(p.out)}` : ''}` : t.not));
      row.append(face, text); return row;
    });
    $('names').replaceChildren(...(rows.length ? rows : [el('p', 'note', t.notFound)]));
  }
  async function refresh() {
    try {
      const r = await ask('/people');
      if (r.blocked) return;
      if (!r.ok || !Array.isArray(r.data)) throw new Error('people');
      people = r.data; draw(); tell('ready');
    } catch (e) { note(t.load, () => { note(t.wait); refresh(); }); }
  }

  // ── The photo ─────────────────────────────────────────────────────────────
  function closeCamera() { if (stopCam) stopCam(); stopCam = null; $('cam').srcObject = null; }
  function toList() { who = null; clearTimeout(closing); $('card').hidden = true; closeCamera(); $('list').hidden = false; draw(); refresh(); }
  async function openCamera() {
    const mine = who; $('go').disabled = true; say(t.wait);
    try {
      const stop = await R.openCamera($('cam'), 'environment');
      if (who !== mine || !mine) { stop(); return; }
      if (stopCam) stopCam();
      stopCam = stop; $('go').disabled = false; say(t.frame);
    } catch (e) { if (who === mine) say(t.camera); }
  }
  function pick(p) {
    who = p; $('chosen').textContent = p.name; $('go').textContent = `${t.take} · ${p.in ? t.out : t.in}`;
    $('list').hidden = true; openCamera();
  }
  async function mark() {
    if (busy || !who || !stopCam) return;
    // The phone took the camera away: what shows is an old picture.
    if (!$('cam').srcObject.getVideoTracks().some((x) => x.readyState === 'live')) { openCamera(); return; }
    busy = true; $('go').disabled = true; $('back').disabled = true;
    try {
      const photo = R.snap($('cam'), 480); $('cam').pause(); say(t.saving);
      const r = await ask('/mark', { userId: who.id, photo }, 45000);
      if (r.blocked) return;
      if (r.ok) { show(r.data); return; }
      say(r.data.error || t.net);
    } catch (e) { say(t.net); } finally {
      busy = false; $('back').disabled = false; $('go').disabled = !stopCam;
      if (stopCam && $('card').hidden) $('cam').play().catch(() => {});
    }
  }
  function show(x) {
    closeCamera(); say('');
    $('card').className = x.again ? 'again' : ''; $('name').textContent = x.name;
    $('did').textContent = `${x.again ? `${t.already} ` : '✓ '}${t[x.type]} · ${time(x.at)}`;
    const undo = $('undo'); undo.hidden = !x.id; undo.disabled = false; undo.textContent = t.wrong;
    undo.onclick = async () => {
      clearTimeout(closing); undo.disabled = true; let text = t.net;
      try { const r = await ask(`/punch/${x.id}/undo`, {}); if (r.blocked) return; text = r.ok ? t.undone : r.status === 409 ? t.late : t.net; } catch (e) { /* said below */ }
      undo.hidden = true; $('did').textContent = text; $('card').className = 'again'; closing = setTimeout(toList, 2500);
    };
    $('ok').hidden = false; $('ok').textContent = t.ok; $('ok').onclick = toList;
    $('card').hidden = false; clearTimeout(closing); closing = setTimeout(toList, 6000);
  }

  function start(c) {
    conf = c; t = T[c.lang] || T.en;
    document.body.classList.add('staff');
    $('find').placeholder = t.search; $('find').setAttribute('aria-label', t.search); $('find').oninput = draw;
    $('back').textContent = `‹ ${t.back}`; $('back').onclick = () => { if (!busy) toList(); };
    $('go').onclick = mark; note(t.wait); refresh();
    // Android takes the camera away while the app is behind another one.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || busy || !$('card').hidden) return;
      if (who) openCamera(); else refresh();
    });
  }
  return { start };
})();
