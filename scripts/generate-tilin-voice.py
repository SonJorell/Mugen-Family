"""Tilin's voice lines, made with Voicebox running locally and its cloned voice profile «TILIN».

The script reads src/config/voices/tilin.json (the same data the game uses),
asks Voicebox for a few takes of each line, transcribes them with Voicebox's Whisper and keeps the
take that sounds most like the text (the shorter one on a tie). Then it trims the silence at both
ends, normalises the peak to −1 dBFS and writes public/assets/characters/tilin/voice/<file>.wav.
No effects are applied: it is Tilin's own (cloned) voice.

  python scripts/generate-tilin-voice.py [takes] [file ...]     e.g.  python ... 3 light-1 super-1

Needs Voicebox open (API on 127.0.0.1:17493) with the «TILIN» profile.
"""
import array, difflib, io, json, os, re, sys, time, unicodedata, urllib.request, uuid, wave

API = 'http://127.0.0.1:17493'
ROOT = os.path.join(os.path.dirname(__file__), '..')
VOICE = os.path.join(ROOT, 'public', 'assets', 'characters', 'tilin', 'voice')
DATA = json.load(open(os.path.join(ROOT, 'src', 'config', 'voices', 'tilin.json'), encoding='utf-8'))


def req(method, path, body=None, headers=None):
    r = urllib.request.Request(API + path, data=body, method=method, headers=headers or {})
    with urllib.request.urlopen(r, timeout=600) as resp:
        raw = resp.read()
        return json.loads(raw) if resp.headers.get_content_type() == 'application/json' else raw


def jcall(method, path, obj=None):
    return req(method, path, json.dumps(obj).encode() if obj is not None else None, {'Content-Type': 'application/json'})


def transcribe(audio):
    b = uuid.uuid4().hex
    body = (f'--{b}\r\nContent-Disposition: form-data; name="language"\r\n\r\nes\r\n'
            f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="a.wav"\r\nContent-Type: audio/wav\r\n\r\n').encode() + audio + f'\r\n--{b}--\r\n'.encode()
    return req('POST', '/transcribe', body, {'Content-Type': f'multipart/form-data; boundary={b}'})['text']


def norm(s):
    s = unicodedata.normalize('NFD', s.lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z]', '', s)


def wait(gid):
    for _ in range(300):
        h = jcall('GET', f'/history/{gid}')
        if h['status'] == 'failed': return None
        if h['status'] == 'completed': return h
        time.sleep(1)


def finish(wav_bytes, path):
    """Trims silence at both ends, normalises the peak to −1 dBFS and adds 8 ms fades."""
    w = wave.open(io.BytesIO(wav_bytes)); sr = w.getframerate()
    a = array.array('h', w.readframes(w.getnframes()))
    if w.getnchannels() == 2: a = a[::2]
    peak = max(abs(x) for x in a) or 1; win = sr // 100
    env = [max(abs(x) for x in a[i:i + win]) for i in range(0, len(a), win)]
    loud = [i for i, e in enumerate(env) if e > peak * 0.04]
    b = a[max(0, (loud[0] - 4) * win):min(len(a), (loud[-1] + 8) * win)]
    gain, fade = 0.89 * 32767 / peak, int(sr * 0.008)
    out = array.array('h', [int(x * gain * min(1, i / fade, (len(b) - 1 - i) / fade)) for i, x in enumerate(b)])
    o = wave.open(path, 'wb'); o.setnchannels(1); o.setsampwidth(2); o.setframerate(sr); o.writeframes(out.tobytes()); o.close()
    return len(out) / sr


profile = next(p['id'] for p in jcall('GET', '/profiles') if p['name'].lower() == DATA['profile'].lower())
takes = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 3
wanted = [a for a in sys.argv[1:] if not a.isdigit()]
lines = [l for event in DATA['events'].values() for l in event if not wanted or l['file'] in wanted]
report = []
for line in lines:
    best = None
    for i in range(takes):
        g = jcall('POST', '/generate', {"profile_id": profile, "text": line['text'], "language": "es", "engine": "qwen"})
        h = wait(g['id'])
        if not h: continue
        audio = req('GET', f"/audio/{g['id']}")
        heard = transcribe(audio)
        score = difflib.SequenceMatcher(None, norm(heard), norm(line['text'])).ratio()
        print(f"  {line['file']} take {i} heard {heard!r} score {score:.2f} dur {h['duration']}", flush=True)
        if not best or round(score, 1) > round(best[0], 1) or (round(score, 1) == round(best[0], 1) and h['duration'] < best[2]):
            best = (score, audio, h['duration'], heard, g['id'])
        if score >= 0.95: break
    if not best:
        print(f"{line['file']}: no take", flush=True); continue
    seconds = finish(best[1], os.path.join(VOICE, f"{line['file']}.wav"))
    report.append({'file': line['file'], 'text': line['text'], 'heard': best[3], 'score': round(best[0], 2), 'seconds': round(seconds, 2), 'generation': best[4]})
    print(f"{line['file']}: {best[0]:.2f} heard {best[3]!r} {seconds:.2f}s", flush=True)

out = os.path.join(ROOT, 'art', 'tilin-voice', 'takes.json')
old = json.load(open(out, encoding='utf-8')) if os.path.exists(out) else []
merged = {r['file']: r for r in old}; merged.update({r['file']: r for r in report})
json.dump(sorted(merged.values(), key=lambda r: r['file']), open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
