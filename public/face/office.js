/*
 * The punch screen. The MeraDhanda app opens it and calls start({ api, auth,
 * lang, staff }): with the shared office device's own key, where nobody signs
 * in, or (`staff`) for somebody allowed to mark others from their own phone.
 */
(() => {
  const $ = (id) => document.getElementById(id);
  const cam = $('cam'); const R = window.FaceReader;
  const T = {
    en: { punch: 'Punch', ready: 'Tap Punch and look at the camera', wait: 'Getting ready…', look: 'Look at the camera', closer: 'Come a little closer', one: 'One person at a time, please', again: 'tap Punch again', unknown: 'Face not recognised. Please tap again.', unsure: 'Not sure who this is. Please tap again.', nobody: 'No faces added yet. Please tell HR.', in: 'IN', out: 'OUT', already: 'Already punched', notMe: 'This is not me', undone: 'Removed. Please tap Punch again.', late: 'Too late to change it here. Please tell HR.', net: 'No answer from the internet. Please tap again.', camera: 'The camera is not working. Please allow it and open the app again.', files: 'Could not load. Check the internet; trying again…', blocked: 'This device is not approved for attendance. Please tell your admin.' },
    hi: { punch: 'पंच करें', ready: 'पंच दबाएं और कैमरे की ओर देखें', wait: 'तैयार हो रहा है…', look: 'कैमरे की ओर देखें', closer: 'थोड़ा पास आएं', one: 'एक समय में एक ही व्यक्ति', again: 'फिर पंच दबाएं', unknown: 'चेहरा पहचाना नहीं गया। फिर दबाएं।', unsure: 'पक्का नहीं कि कौन है। फिर दबाएं।', nobody: 'अभी कोई चेहरा नहीं जोड़ा गया। HR को बताएं।', in: 'IN', out: 'OUT', already: 'पहले ही पंच हो चुका', notMe: 'यह मैं नहीं हूं', undone: 'हटा दिया। फिर पंच दबाएं।', late: 'अब यहां नहीं बदल सकते। HR को बताएं।', net: 'इंटरनेट से जवाब नहीं आया। फिर दबाएं।', camera: 'कैमरा नहीं चल रहा। अनुमति देकर ऐप फिर खोलें।', files: 'लोड नहीं हुआ। इंटरनेट देखें; फिर कोशिश हो रही है…', blocked: 'यह डिवाइस हाजिरी के लिए मंजूर नहीं है। एडमिन को बताएं।' },
    hinglish: { punch: 'Punch', ready: 'Punch dabayein aur camera ki taraf dekhein', wait: 'Taiyaar ho raha hai…', look: 'Camera ki taraf dekhein', closer: 'Thoda paas aayein', one: 'Ek baar mein ek hi vyakti', again: 'phir Punch dabayein', unknown: 'Chehra pehchana nahi gaya. Phir dabayein.', unsure: 'Pakka nahi kaun hai. Phir dabayein.', nobody: 'Abhi koi chehra add nahi hua. HR ko batayein.', in: 'IN', out: 'OUT', already: 'Pehle hi punch ho chuka', notMe: 'Yeh main nahi hoon', undone: 'Hata diya. Phir Punch dabayein.', late: 'Ab yahan nahi badal sakte. HR ko batayein.', net: 'Internet se jawab nahi aaya. Phir dabayein.', camera: 'Camera nahi chal raha. Allow karke app phir kholein.', files: 'Load nahi hua. Internet dekhein; phir koshish ho rahi hai…', blocked: 'Yeh device attendance ke liye approved nahi hai. Admin ko batayein.' },
    gu: { punch: 'પંચ કરો', ready: 'પંચ દબાવો અને કેમેરા સામે જુઓ', wait: 'તૈયાર થઈ રહ્યું છે…', look: 'કેમેરા સામે જુઓ', closer: 'થોડા નજીક આવો', one: 'એક સમયે એક જ વ્યક્તિ', again: 'ફરી પંચ દબાવો', unknown: 'ચહેરો ઓળખાયો નહીં. ફરી દબાવો.', unsure: 'કોણ છે તે નક્કી નથી. ફરી દબાવો.', nobody: 'હજી કોઈ ચહેરો ઉમેરાયો નથી. HR ને કહો.', in: 'IN', out: 'OUT', already: 'પહેલેથી પંચ થયું છે', notMe: 'આ હું નથી', undone: 'દૂર કર્યું. ફરી પંચ દબાવો.', late: 'હવે અહીં બદલી શકાય નહીં. HR ને કહો.', net: 'ઇન્ટરનેટથી જવાબ ન આવ્યો. ફરી દબાવો.', camera: 'કેમેરો ચાલતો નથી. મંજૂરી આપીને એપ ફરી ખોલો.', files: 'લોડ થયું નથી. ઇન્ટરનેટ જુઓ; ફરી પ્રયાસ થાય છે…', blocked: 'આ ડિવાઇસ હાજરી માટે મંજૂર નથી. એડમિનને કહો.' },
    mr: { punch: 'पंच करा', ready: 'पंच दाबा आणि कॅमेऱ्याकडे पहा', wait: 'तयार होत आहे…', look: 'कॅमेऱ्याकडे पहा', closer: 'थोडे जवळ या', one: 'एका वेळी एकच व्यक्ती', again: 'पुन्हा पंच दाबा', unknown: 'चेहरा ओळखला नाही. पुन्हा दाबा.', unsure: 'कोण आहे ते नक्की नाही. पुन्हा दाबा.', nobody: 'अजून कोणताही चेहरा जोडलेला नाही. HR ला सांगा.', in: 'IN', out: 'OUT', already: 'आधीच पंच झाले आहे', notMe: 'हा मी नाही', undone: 'काढले. पुन्हा पंच दाबा.', late: 'आता इथे बदलता येणार नाही. HR ला सांगा.', net: 'इंटरनेटकडून उत्तर आले नाही. पुन्हा दाबा.', camera: 'कॅमेरा चालत नाही. परवानगी देऊन ॲप पुन्हा उघडा.', files: 'लोड झाले नाही. इंटरनेट तपासा; पुन्हा प्रयत्न होत आहे…', blocked: 'हे डिव्हाइस हजेरीसाठी मंजूर नाही. ॲडमिनला सांगा.' },
    mwr: { punch: 'पंच करो', ready: 'पंच दबाओ अर कैमरे कानी देखो', wait: 'त्यार हुय रह्यो है…', look: 'कैमरे कानी देखो', closer: 'थोड़ा नेड़ै आओ', one: 'एक बार में एक ही जणो', again: 'फेर पंच दबाओ', unknown: 'चेहरो कोनी पिछाण्यो। फेर दबाओ।', unsure: 'पक्को कोनी कुण है। फेर दबाओ।', nobody: 'अजे कोई चेहरो कोनी जोड़्यो। HR नै बताओ।', in: 'IN', out: 'OUT', already: 'पैला ही पंच हुयग्यो', notMe: 'ओ म्हैं कोनी', undone: 'हटा दियो। फेर पंच दबाओ।', late: 'अब अठै कोनी बदल सकै। HR नै बताओ।', net: 'इंटरनेट सूं जवाब कोनी आयो। फेर दबाओ।', camera: 'कैमरो कोनी चालै। इजाजत देयर ऐप फेर खोलो।', files: 'लोड कोनी हुयो। इंटरनेट देखो; फेर कोशिश हुय रही है…', blocked: 'ओ डिवाइस हाजरी सारू मंजूर कोनी। एडमिन नै बताओ।' },
  };
  // Where it differs for somebody holding the phone up to another person.
  const STAFF = {
    en: { ready: 'Point the camera at the person and tap Punch', look: 'Keep the face in view', closer: 'Go a little closer', notMe: 'Wrong person', self: 'That is you. Punch yourself in My Attendance.', noAccess: 'You do not have access to mark others’ attendance. Please ask your admin.' },
    hi: { ready: 'कैमरा व्यक्ति की ओर करें और पंच दबाएं', look: 'चेहरा कैमरे में रखें', closer: 'थोड़ा पास जाएं', notMe: 'गलत व्यक्ति', self: 'यह आप हैं। अपनी हाजिरी My Attendance में लगाएं।', noAccess: 'आपको दूसरों की हाजिरी लगाने का एक्सेस नहीं है। एडमिन से कहें।' },
    hinglish: { ready: 'Camera vyakti ki taraf karein aur Punch dabayein', look: 'Chehra camera mein rakhein', closer: 'Thoda paas jayein', notMe: 'Galat vyakti', self: 'Yeh aap hain. Apni attendance My Attendance mein lagayein.', noAccess: 'Aapko doosron ki attendance lagane ka access nahi hai. Admin se kahein.' },
    gu: { ready: 'કેમેરો વ્યક્તિ સામે રાખો અને પંચ દબાવો', look: 'ચહેરો કેમેરામાં રાખો', closer: 'થોડા નજીક જાઓ', notMe: 'ખોટી વ્યક્તિ', self: 'આ તમે છો. તમારી હાજરી My Attendance માં ભરો.', noAccess: 'તમને બીજાની હાજરી ભરવાનો એક્સેસ નથી. એડમિનને કહો.' },
    mr: { ready: 'कॅमेरा व्यक्तीकडे धरा आणि पंच दाबा', look: 'चेहरा कॅमेऱ्यात ठेवा', closer: 'थोडे जवळ जा', notMe: 'चुकीची व्यक्ती', self: 'हे तुम्ही आहात. स्वतःची हजेरी My Attendance मध्ये लावा.', noAccess: 'तुम्हाला इतरांची हजेरी लावण्याचा ॲक्सेस नाही. ॲडमिनला सांगा.' },
    mwr: { ready: 'कैमरो जणै कानी करो अर पंच दबाओ', look: 'चेहरो कैमरे में राखो', closer: 'थोड़ा नेड़ै जाओ', notMe: 'गलत जणो', self: 'ओ थे हो। आपरी हाजरी My Attendance में लगाओ।', noAccess: 'थानै दूजां री हाजरी लगावण रो एक्सेस कोनी। एडमिन नै कैवो।' },
  };
  let conf = null; let t = T.en; let busy = false; let blocked = false; let closing = null; let stopCam = null;
  const say = (text) => { $('say').textContent = text; };
  const tell = (type) => window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type }));

  async function ask(path, body) {
    const stop = new AbortController(); const timer = setTimeout(() => stop.abort(), 15000);
    try {
      const r = await fetch(`${conf.api}/office-device${path}`, { method: body ? 'POST' : 'GET', signal: stop.signal, headers: { 'Content-Type': 'application/json', Authorization: conf.auth }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const data = await r.json().catch(() => ({}));
      if (r.status === 401 || (conf.staff && r.status === 403)) { blocked = true; $('go').disabled = true; $('card').hidden = true; say(conf.staff ? t.noAccess : t.blocked); tell('blocked'); }
      return { ok: r.ok, status: r.status, data };
    } finally { clearTimeout(timer); }
  }

  function show(x) {
    $('card').className = x.again ? 'again' : ''; $('name').textContent = x.name;
    const time = new Date(x.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    $('did').textContent = `${x.again ? `${t.already} ` : '✓ '}${t[x.type]} · ${time}`;
    $('undo').hidden = !x.id; $('undo').textContent = t.notMe;
    $('undo').onclick = async () => {
      clearTimeout(closing); $('undo').disabled = true;
      try { const r = await ask(`/punch/${x.id}/undo`, {}); if (!blocked) say(r.ok ? t.undone : r.status === 409 ? t.late : t.net); } catch { say(t.net); }
      $('undo').disabled = false; $('card').hidden = true;
    };
    $('card').hidden = false; clearTimeout(closing);
    closing = setTimeout(() => { $('card').hidden = true; if (!blocked) say(t.ready); }, 6000);
  }

  // Tap, look, done. Keeps looking for 6 seconds; the server needs two looks in
  // a row to be the same person, so one blurred look cannot punch for another.
  async function punch() {
    if (busy || blocked) return;
    busy = true; $('go').disabled = true; $('card').hidden = true; clearTimeout(closing);
    let end = null; let looks = [];
    try {
      const began = Date.now();
      say(`${t.look}…`);
      do {
        const x = await R.look(cam);
        if (x.problem) { looks = []; end = `${t[x.problem]}, ${t.again}`; say(t[x.problem]); continue; }
        looks.push(x.face);
        if (looks.length < 2) continue;
        const r = await ask('/punch', { looks: looks.slice(-2), photo: R.snap(cam, 480) });
        if (blocked) return;
        if (!r.ok) { end = r.data.error || t.net; break; }
        if (r.data.ok) { end = t.ready; show(r.data); break; }
        end = t[r.data.why] || t.unknown; looks = [];
        if (r.data.why === 'nobody' || r.data.why === 'self') break;
        // A slow phone may need longer than that for the second look.
      } while (Date.now() - began < (looks.length ? 20000 : 6000));
      say(end || `${t.look}, ${t.again}`);
    } catch (e) { say(t.net); } finally { busy = false; $('go').disabled = blocked; }
  }
  $('go').onclick = punch;

  async function camera() {
    if (stopCam) stopCam();
    stopCam = await R.openCamera(cam, conf.staff ? 'environment' : 'user');
  }
  // Android takes the camera away while the app is behind another one.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !stopCam) return;
    if (!cam.srcObject.getVideoTracks().some((x) => x.readyState === 'live')) camera().catch(() => say(t.camera));
    else cam.play().catch(() => {});
    ask('/here').catch(() => {});
  });

  window.start = async (c) => {
    if (conf) return;
    conf = c; t = { ...(T[c.lang] || T.en), ...((c.staff && STAFF[c.lang]) || {}) }; if (c.staff) cam.style.transform = 'none'; $('go').textContent = t.punch; say(t.wait);
    ask('/here').catch(() => {});
    for (;;) {
      try { await R.load(); break; } catch (e) { say(t.files); await new Promise((r) => { setTimeout(r, 5000); }); }
    }
    try { await camera(); } catch (e) { say(t.camera); return; }
    await R.warm(cam);
    if (blocked) return;
    $('go').disabled = false; say(t.ready); tell('ready');
  };
  say(window.ReactNativeWebView ? '…' : 'Open this from the MeraDhanda app.');
  tell('open');
})();
