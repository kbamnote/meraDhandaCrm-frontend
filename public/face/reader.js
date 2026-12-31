/*
 * Turns a face in front of the camera into numbers, in this browser. Used by
 * the office device's punch page and by "Add face" in the employee profile, so
 * a face is read the same way when it is saved and when it is matched.
 */
window.FaceReader = (() => {
  const BASE = '/face/v1/';
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  let loading = null;

  function load() {
    loading = loading || (async () => {
      if (!window.faceapi) {
        await new Promise((done, fail) => {
          const s = document.createElement('script');
          s.src = `${BASE}face-api.js`; s.onload = done;
          s.onerror = () => { s.remove(); fail(new Error('face files')); };
          document.head.append(s);
        });
      }
      const n = window.faceapi.nets;
      await Promise.all([n.ssdMobilenetv1, n.faceLandmark68Net, n.faceRecognitionNet].map((x) => x.loadFromUri(`${BASE}model`)));
    })().catch((e) => { loading = null; throw e; });
    return loading;
  }

  async function openCamera(video, facingMode = 'user') {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    video.srcObject = stream;
    await video.play();
    return () => stream.getTracks().forEach((t) => t.stop());
  }

  /** One look: the nearest face's numbers, or what is in the way of it. */
  async function look(video) {
    // Looks made back to back would never let the screen show its message.
    await new Promise((r) => { requestAnimationFrame(() => setTimeout(r)); });
    const { faceapi } = window;
    const all = await faceapi.detectAllFaces(video, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.6 })).withFaceLandmarks().withFaceDescriptors();
    const tall = (f) => f.detection.box.height / video.videoHeight;
    const near = all.filter((f) => tall(f) > 0.2).sort((a, b) => tall(b) - tall(a));
    if (!near.length) return { problem: all.length ? 'closer' : 'look' };
    if (near[1] && tall(near[1]) > tall(near[0]) * 0.6) return { problem: 'one' };
    return { face: [...near[0].descriptor].map((v) => +v.toFixed(5)) };
  }

  /** The first look is slow. Have it now, on nobody, not on the first person. */
  async function warm(video) {
    try {
      await look(video);
      const c = document.createElement('canvas'); c.width = 150; c.height = 150;
      c.getContext('2d').fillRect(0, 0, 150, 150);
      await window.faceapi.nets.faceLandmark68Net.detectLandmarks(c);
      await window.faceapi.nets.faceRecognitionNet.computeFaceDescriptor(c);
    } catch (e) { /* the real look says what is wrong */ }
  }

  const apart = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0));

  /** Five looks at the same person, or null when they could not be had. */
  async function collect(video, { say, going = () => true, ms = 40000 }) {
    const faces = []; const until = Date.now() + ms;
    while (faces.length < 5 && Date.now() < until && going()) {
      await wait(350);
      const x = await look(video);
      if (x.problem) { say(x.problem); await wait(400); continue; }
      if (faces.length && apart(faces[0], x.face) > 0.55) { say('changed'); await wait(800); continue; }
      faces.push(x.face); say('hold');
    }
    return faces.length === 5 ? faces : null;
  }

  function snap(video, size) {
    const s = Math.min(video.videoWidth, video.videoHeight); const c = document.createElement('canvas');
    c.width = size; c.height = size;
    c.getContext('2d').drawImage(video, (video.videoWidth - s) / 2, (video.videoHeight - s) / 2, s, s, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.75);
  }

  return { load, openCamera, warm, look, collect, snap };
})();
