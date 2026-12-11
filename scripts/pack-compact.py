"""Build and verify a smaller, offline AIX without changing release assets."""
import argparse
import array
import hashlib
import io
import json
import math
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile
import zlib

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = 'META-INF/aix/manifest.json'
MUSIC_KBPS = 22
TRACKS = ('menu', 'workshop', 'arcade', 'shuffle', 'rush', 'boss', 'challenge', 'result')
MUSIC = {f'assets/music/{track}.ogg' for track in TRACKS}
STARS = [f'assets/star-{n}.wav' for n in range(4)]
FANFARE = 'assets/music/clear.ogg'
AVATAR = 'assets/maya-monochrome.png'
CARDS = [f'assets/story/night-market-{n:02}.png' for n in range(1, 4)]
INTRO = [f'assets/intro/{n:02}.png' for n in range(1, 7)]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def card_pixels(ffmpeg, data):
    require(data[:8] == b'\x89PNG\r\n\x1a\n', 'Expected a PNG story card')
    size = struct.unpack('>II', data[16:24])
    pixels = subprocess.check_output(
        [ffmpeg, '-v', 'error', '-i', 'pipe:0', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'],
        input=data)
    require(len(pixels) == size[0]*size[1]*4, 'Unexpected card dimensions or animation')
    return size, pixels


def smallest_png(ffmpeg, w, h, fmt, pixels):
    # Smooth gradients and sparse ink compress differently. These are
    # reversible PNG scanline filters, never palette or quality settings.
    def encoded(pred):
        return subprocess.check_output(
            [ffmpeg, '-v', 'error', '-f', 'rawvideo', '-pix_fmt', fmt, '-s', f'{w}x{h}',
             '-i', 'pipe:0', '-c:v', 'png', '-pred', pred, '-compression_level', '9',
             '-f', 'image2pipe', 'pipe:1'], input=pixels)
    return min((repack_pixels(encoded(p)) for p in ('mixed', 'none', 'paeth', 'sub', 'up', 'avg')), key=len)


def png_chunks(data):
    offset = 8
    while offset < len(data):
        length = struct.unpack_from('>I', data, offset)[0] + 12
        require(offset + length <= len(data), 'Truncated PNG chunk')
        yield data[offset+4:offset+8], data[offset:offset+length]
        offset += length


def replace_idat(png, chunks, stream, limit):
    blocks = bytearray()
    for offset in range(0, len(stream), limit):
        payload = b'IDAT' + stream[offset:offset+limit]
        blocks += struct.pack('>I', len(payload)-4) + payload + struct.pack('>I', zlib.crc32(payload))
    out = bytearray(png[:8])
    for kind, raw in chunks:
        if kind == b'IDAT':
            out.extend(blocks)
            blocks.clear()
        else:
            out.extend(raw)
    return bytes(out)


def repack_pixels(png):
    # Called only on fresh single-frame FFmpeg output. Preserve scanline
    # filters, density and all other chunks. Keep the decoder's chunks small.
    chunks = list(png_chunks(png))
    parts = [raw[8:-4] for kind, raw in chunks if kind == b'IDAT']
    rows = zlib.decompress(b''.join(parts))
    limit = max(map(len, parts))
    best = png
    for window, memory, strategy in ((13, 9, zlib.Z_FILTERED),
                                     (15, 9, zlib.Z_FILTERED),
                                     (14, 8, zlib.Z_DEFAULT_STRATEGY)):
        codec = zlib.compressobj(9, zlib.DEFLATED, window, memory, strategy)
        stream = codec.compress(rows) + codec.flush()
        out = replace_idat(png, chunks, stream, limit)
        if len(out) < len(best):
            best = out
    return best


def tighten_png(ffmpeg, path, compress):
    """Keep the exact filtered rows, pixel format, density and decoder chunk bound."""
    png = path.read_bytes()
    if not png.startswith(b'\x89PNG\r\n\x1a\n'):
        return None
    chunks = list(png_chunks(png))
    kinds = [kind for kind, _ in chunks]
    parts = [raw[8:-4] for kind, raw in chunks if kind == b'IDAT']
    image = [b'IDAT'] * len(parts) + [b'IEND']
    if not parts or kinds not in ([b'IHDR'] + image, [b'IHDR', b'pHYs'] + image):
        return None
    for _, raw in chunks:
        require(raw[-4:] == struct.pack('>I', zlib.crc32(raw[4:-4])), f'Invalid PNG CRC in {path.name}')
    rows = zlib.decompress(b''.join(parts))
    stream = compress(rows)
    if len(stream) >= sum(map(len, parts)):
        return None
    require(zlib.decompress(stream) == rows, f'PNG scanlines changed in {path.name}')
    encoded = replace_idat(png, chunks, stream, max(map(len, parts)))
    require(card_pixels(ffmpeg, encoded) == card_pixels(ffmpeg, png), f'PNG pixels changed in {path.name}')
    path.write_bytes(encoded)
    return dict(originalBytes=len(png), compactBytes=len(encoded), sha256=digest(encoded))


def compact_avatar(ffmpeg, path):
    original = path.read_bytes()
    # Only transform plain 8-bit RGBA. Leave profiles, animation and any
    # unknown metadata alone. Retain the original pixel density verbatim.
    if original[24:26] != bytes((8, 6)):
        return None
    chunks = list(png_chunks(original))
    if any(kind not in (b'IHDR', b'pHYs', b'IDAT', b'IEND') for kind, _ in chunks):
        return None
    (w, h), pixels = card_pixels(ffmpeg, original)
    gray = pixels[::4]
    if gray != pixels[1::4] or gray != pixels[2::4]:
        return None
    # Interleave the original bytes directly. A colour-space conversion
    # via a video filter can round off even a perfectly neutral shade.
    pairs = bytearray(2*w*h)
    pairs[::2], pairs[1::2] = gray, pixels[3::4]
    png = smallest_png(ffmpeg, w, h, 'ya8', bytes(pairs))
    density = b''.join(raw for kind, raw in chunks if kind == b'pHYs')
    encoded = png[:8] + b''.join(raw + (density if kind == b'IHDR' else b'')
                                for kind, raw in png_chunks(png) if kind != b'pHYs')
    if len(encoded) >= len(original):
        return None
    require(card_pixels(ffmpeg, encoded) == ((w, h), pixels), 'Avatar RGBA changed')
    path.write_bytes(encoded)
    return dict(width=w, height=h, originalBytes=len(original), compactBytes=len(encoded),
                sha256=digest(encoded))


def compact_card(ffmpeg, path):
    # The three monochrome illustrations have tiny RGB differences. Keep
    # future coloured or transparent replacements intact, even for one pixel.
    original = path.read_bytes()
    (w, h), pixels = card_pixels(ffmpeg, original)
    gray = bytearray()
    error = 0
    for r, g, b, a in struct.iter_unpack('4B', pixels):
        y = (299*r + 587*g + 114*b + 500)//1000
        error = max(error, abs(r-y), abs(g-y), abs(b-y))
        if a != 255 or error > 3:
            return None
        gray.append(y)
    encoded = smallest_png(ffmpeg, w, h, 'gray', bytes(gray))
    if len(encoded) >= len(original):
        return None
    size, check = card_pixels(ffmpeg, encoded)
    require(size == (w, h) and all(check[i::4] == gray for i in range(3))
            and check[3::4] == b'\xff' * (w*h), f'Gray pixels changed in {path.name}')
    path.write_bytes(encoded)
    return dict(width=w, height=h, maxChannelDelta=error, originalBytes=len(original),
                compactBytes=len(encoded), sha256=digest(encoded))


def tighten_archive(raw, compress):
    """Recompress only plain, unsigned CLI ZIP32 output. Keep all headers
    verbatim except compressed lengths and the offsets they displace."""
    message = 'Unsupported AIX envelope. Build without --zopfli.'
    end = raw[-22:]
    require(len(end) == 22, message)
    magic, disk, first, count, total, size, start, comment = struct.unpack('<4s4H2IH', end)
    require(magic == b'PK\x05\x06' and not (disk or first or comment)
            and count == total < 65535 and start + size == len(raw) - 22, message)
    body, directory = bytearray(), bytearray()
    changed = offset = 0
    cursor = start
    with zipfile.ZipFile(io.BytesIO(raw)) as source:
        names = source.namelist()
        require(count and len(set(names)) == len(names) == count and names[0] == MANIFEST
                and not any(n.startswith('META-INF/') for n in names[1:]), message)
        manifest = json.loads(source.read(MANIFEST))
        require(set(manifest) == {'format', 'version', 'agent_id', 'engine', 'algorithm',
                                  'digest', 'key_id', 'package_id', 'entries'}
                and manifest['format'] == 'aix' and manifest['key_id'] == ''
                and manifest['algorithm'] == 'ed25519' and manifest['digest'] == 'sha256'
                and len(manifest['entries']) == count - 1
                and all(set(e) == {'path', 'size', 'sha256'} for e in manifest['entries'])
                and set(names[1:]) == {e['path'] for e in manifest['entries']}, message)
        for info in source.infolist():
            # No descriptors, ZIP64, padding, signatures, extra fields or
            # comments. Refuse unfamiliar layouts instead of stripping data.
            name = info.filename.encode('utf-8')
            local = bytearray(raw[offset:offset+30+len(name)])
            central = bytearray(raw[cursor:cursor+46+len(name)])
            require(info.header_offset == offset and info.flag_bits in (0, 0x800)
                    and info.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)
                    and local[:4] == b'PK\x03\x04' and central[:4] == b'PK\x01\x02'
                    and local[4:30] == central[6:32] and local[30:] == central[46:] == name
                    and struct.unpack_from('<HH', local, 26) == (len(name), 0)
                    and central[32:38] == bytes(6)
                    and struct.unpack_from('<I', central, 42)[0] == offset, message)
            offset += len(local)
            payload = raw[offset:offset+info.compress_size]
            offset += info.compress_size
            cursor += len(central)
            if info.compress_type == zipfile.ZIP_DEFLATED:
                # Zopfli emits a zlib stream. ZIP stores raw DEFLATE without
                # the two-byte wrapper and four-byte Adler checksum.
                original = source.read(info)
                candidate = compress(original)[2:-4]
                if len(candidate) < len(payload):
                    require(zlib.decompress(candidate, -15) == original, 'Invalid replacement stream')
                    payload = candidate
                    changed += 1
            struct.pack_into('<I', local, 18, len(payload))
            struct.pack_into('<I', central, 20, len(payload))
            struct.pack_into('<I', central, 42, len(body))
            body.extend(local)
            body.extend(payload)
            directory.extend(central)
        require(offset == start and cursor == start + size, message)
        result = bytes(body + directory) + end[:16] + struct.pack('<I', len(body)) + end[20:]
        with zipfile.ZipFile(io.BytesIO(result)) as check:
            require(check.namelist() == names, message)
            for name in names:
                require(check.read(name) == source.read(name), f'Content changed in {name}')
    return result, changed


def inspect_package(path, engine, identity):
    with zipfile.ZipFile(path) as archive:
        manifest = json.loads(archive.read(MANIFEST))
        require(manifest['engine'] == engine and manifest['agent_id'] == identity,
                'Package engine or local project identity changed')
        entries = {item['path']: item for item in manifest['entries']}
        names = archive.namelist()
        require(len(entries) == len(manifest['entries']) and len(names) == len(entries) + 1
                and set(names) == set(entries) | {MANIFEST}, 'Unexpected or duplicate package entries')
        require('pages/index/index.ink' in entries and 'pages/index/catalog.js' in entries,
                'Missing glasses entry point or campaign catalog')
        require(not any(name.startswith('preview/') for name in names),
                'Local browser preview must stay outside the glasses package')
        for name, entry in entries.items():
            require(not Path(name).is_absolute() and '..' not in Path(name).parts, 'Invalid entry path')
            data = archive.read(name)
            require(entry['size'] == len(data) and entry['sha256'] == digest(data),
                    f'Bad manifest entry {name}')
        music_bytes = sum(archive.getinfo(name).compress_size for name in MUSIC)
        return entries, music_bytes


def decode(ffmpeg, path):
    # Decode to float so overshoots are visible before a device clips to integer PCM.
    raw = subprocess.check_output([ffmpeg, '-v', 'error', '-nostdin', '-i', path,
                                   '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'])
    samples = array.array('f', raw)
    if sys.byteorder != 'little':
        samples.byteswap()
    return samples


def levels(ffmpeg, path):
    samples = decode(ffmpeg, path)
    peak = max(max(samples), -min(samples))
    rms = math.sqrt(sum(x * x for x in samples) / len(samples))
    return len(samples), 20 * math.log10(peak), 20 * math.log10(rms)


def check_fanfare(ffmpeg, master, encoded):
    # A whole-track average can hide a missing drum or a truncated tail.
    # Compare each 50 ms slice, including first differences (transients).
    a, b = decode(ffmpeg, master), decode(ffmpeg, encoded)
    require(len(a) == len(b) == 74400, 'Fanfare must last 1.55 seconds')
    peak = max(map(abs, b))
    require(0 < peak < 1, 'Clipped or empty fanfare')
    worst, delta = 1, 0
    for start in range(0, len(a), 2400):
        x, y = a[start:start+2400], b[start:start+2400]
        for transient in (False, True):
            if transient:
                x = [v-u for u, v in zip(x, x[1:])]
                y = [v-u for u, v in zip(y, y[1:])]
            xx, yy = sum(v*v for v in x), sum(v*v for v in y)
            if not (xx or yy):
                continue
            require(xx and yy, 'Missing fanfare sound or silence')
            corr = sum(u*v for u, v in zip(x, y)) / math.sqrt(xx*yy)
            drift = abs(10*math.log10(yy/xx))
            require(corr >= (.95 if transient else .99) and drift <= .5,
                    f'Fanfare differs from master at {start/48000:.2f}s')
            worst, delta = min(worst, corr), max(delta, drift)
    return dict(samples48k=len(b), peakDbFS=round(20*math.log10(peak), 3),
                minCorrelation=round(worst, 5), maxDeltaDb=round(delta, 3),
                sha256=digest(encoded.read_bytes()))


def encode(ffmpeg, source, target):
    master = source.with_suffix('.wav')
    frames, _, rms = levels(ffmpeg, source)
    require(frames == levels(ffmpeg, master)[0], f'{source.name} master duration changed')
    # Preserve the release mix headroom and allow extra margin for Opus overshoots.
    gain = -1 if source.stem == 'result' else 0
    for _ in range(6):
        subprocess.run([ffmpeg, '-v', 'error', '-nostdin', '-y', '-i', master,
                        '-af', f'volume={gain}dB', '-map_metadata', '-1', '-ac', '1', '-ar', '48000',
                        '-c:a', 'libopus', '-b:a', f'{MUSIC_KBPS}k', '-vbr', 'constrained', '-application', 'audio',
                        '-fflags', '+bitexact', '-flags:a', '+bitexact', target], check=True)
        count, peak, level = levels(ffmpeg, target)
        require(count == frames, f'{source.name} loop duration changed')
        if peak <= -0.05:
            require(abs(level - rms) <= 2, f'{source.name} RMS changed by over 2 dB')
            return dict(targetKbps=MUSIC_KBPS, samples48k=count, peakDbFS=round(peak, 3), rmsDeltaDb=round(level - rms, 3),
                        gainDb=gain, sha256=digest(target.read_bytes()))
        gain -= 0.5
    raise ValueError(f'Cannot avoid clipping {source.name}')


def pcm_bar(rate, pcm):
    # The four one-second bars use plain mono PCM. Keep the same simple
    # WAV layout for Sound, including the final bar's intentional rests.
    return struct.pack('<4sI4s4sIHHIIHH4sI', b'RIFF', 36+len(pcm), b'WAVE', b'fmt ',
                       16, 1, 1, rate, 2*rate, 2, 16, b'data', len(pcm)) + pcm


def compact_star(ffmpeg, path):
    original = path.read_bytes()
    pcm = original[44:]
    if len(pcm) != 44100 or original != pcm_bar(22050, pcm):
        return None

    def resample(data, source, target):
        return subprocess.check_output([
            ffmpeg, '-v', 'error', '-f', 's16le', '-ac', '1', '-ar', str(source), '-i', 'pipe:0',
            '-af', f'aresample={target}:filter_size=128:cutoff=0.97', '-f', 's16le', 'pipe:1'
        ], input=data)

    reduced = resample(pcm, 22050, 16000)
    encoded = pcm_bar(16000, reduced)
    if len(reduced) != 32000 or len(zlib.compress(encoded)) >= len(zlib.compress(original)):
        return None
    if any(abs(v) >= 32767 for v, in struct.iter_unpack('<h', reduced)):
        return None
    restored = resample(reduced, 16000, 22050)
    if len(restored) != len(pcm):
        return None
    # Compare aligned samples in each sixteenth separately. A loud bass
    # elsewhere in the bar must not hide a lost warning note or a delay.
    source = struct.unpack('<22050h', pcm)
    check = struct.unpack('<22050h', restored)
    worst = math.inf
    for beat in range(8):
        span = slice(round(beat*22050/8), round((beat+1)*22050/8))
        signal = sum(x*x for x in source[span])
        error = sum((x-y)**2 for x, y in zip(source[span], check[span]))
        if error:
            if not signal:
                return None
            worst = min(worst, 10*math.log10(signal/error))
    if worst < 70:
        return None
    path.write_bytes(encoded)
    return dict(sampleRate=16000, frames=16000, minBeatSnrDb=round(worst, 2) if math.isfinite(worst) else None,
                originalBytes=len(original), compactBytes=len(encoded), sha256=digest(encoded))


def build(args):
    if args.zopfli:
        try:
            from zopfli.zlib import compress
        except ImportError as exc:
            raise ValueError('Install the optional Python zopfli package or omit --zopfli') from exc
    output = args.output.resolve()
    require(output.suffix == '.aix' and ROOT not in output.parents,
            'Choose an .aix output outside the source tree')
    if args.keep_cli:
        backup = args.keep_cli.resolve()
        require(args.zopfli and backup != output and backup.suffix == '.aix'
                and ROOT not in backup.parents and backup.parent == output.parent,
                'Choose a different CLI .aix name in the output directory')
    identity_file = Path('.aix/agent-id')
    identity = (ROOT / identity_file).read_text().strip()
    app = json.loads((ROOT / 'app.json').read_text())
    engine = app['inkVersion']
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        work = Path(temp)
        stage = work / 'project'
        baseline, compact = work / 'baseline.aix', work / 'compact.aix'

        def pack(directory, path):
            subprocess.run([args.aix, 'pack', directory, '-o', path, '--engine', engine],
                           stdout=subprocess.DEVNULL, check=True)
            return inspect_package(path, engine, identity)

        original, old_music = pack(ROOT, baseline)
        # Let the official packer apply .aixignore. Copy only original sources it selected.
        for name in [*original, '.aixignore', identity_file]:
            if name == 'VERSION':
                continue
            destination = stage / name
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / name, destination)
        tracks = {name: encode(args.ffmpeg, ROOT / name, stage / name) for name in sorted(MUSIC)}
        require(FANFARE in original and 'assets/music/clear.wav' not in original,
                'Ship only the Opus fanfare and keep its master outside the AIX')
        fanfare = check_fanfare(args.ffmpeg, (ROOT / FANFARE).with_suffix('.wav'), stage / FANFARE)
        stars = {name: info for name in STARS if name in original
                 and (info := compact_star(args.ffmpeg, stage / name))}
        cards = {name: info for name in CARDS if name in original
                 and (info := compact_card(args.ffmpeg, stage / name))}
        avatar = compact_avatar(args.ffmpeg, stage / AVATAR) if AVATAR in original else None
        png_streams = {}
        if args.zopfli:
            # Keep the existing fallback for unrecognised card and avatar formats.
            converted = dict(cards)
            if avatar:
                converted[AVATAR] = avatar
            for name in [*INTRO, *converted]:
                if name in original and (info := tighten_png(args.ffmpeg, stage / name, compress)):
                    png_streams[name] = info
                    if name in converted:
                        converted[name].update(compactBytes=info['compactBytes'], sha256=info['sha256'])
        subprocess.run([args.aix, 'check', stage], check=True, stdout=sys.stderr)
        updated, new_music = pack(stage, compact)
        cli_bytes = compact.stat().st_size
        recompressed = 0
        if args.zopfli:
            data, recompressed = tighten_archive(compact.read_bytes(), compress)
            candidate = work / 'tight.aix'
            candidate.write_bytes(data)
            updated, new_music = inspect_package(candidate, engine, identity)
            for command in ('list', 'show'):
                subprocess.run([args.aix, command, candidate], check=True, stdout=subprocess.DEVNULL)
            compact = candidate
        require(original.keys() == updated.keys(), 'Package file list changed')
        changed = {**tracks, **stars, **cards, **png_streams}
        if avatar:
            changed[AVATAR] = avatar
        for name in original:
            if name in changed:
                require(updated[name]['sha256'] == changed[name]['sha256'], f'Unexpected asset {name}')
            elif name != 'VERSION':
                require(original[name]['sha256'] == updated[name]['sha256'], f'Unexpected change {name}')
        before, after = baseline.stat().st_size, compact.stat().st_size
        require(after < before, 'No size savings')
        report = dict(nativeVersion=app['nativeVersion'], originalBytes=before, compactBytes=after,
                      cliCompactBytes=cli_bytes, losslessSavedBytes=cli_bytes-after,
                      pngStreams=png_streams,
                      pngSavedBytes=sum(v['originalBytes']-v['compactBytes'] for v in png_streams.values()),
                      recompressedEntries=recompressed,
                      savedPercent=round(100 * (1 - after / before), 2), originalMusicBytes=old_music,
                      compactMusicBytes=new_music, unchangedFiles=len(original) - len(changed) - 1,
                      sha256=digest(compact.read_bytes()), tracks=tracks, fanfare=fanfare, stars=stars, cards=cards, avatar=avatar)
        if args.keep_cli:
            (work / 'compact.aix').replace(backup)
        compact.replace(output)
        return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('-o', '--output', required=True, type=Path, help='Output .aix outside the project')
    parser.add_argument('--aix', default=os.environ.get('AIX', 'aix'))
    parser.add_argument('--ffmpeg', default=os.environ.get('FFMPEG', 'ffmpeg'))
    parser.add_argument('--zopfli', action='store_true', help='Losslessly tighten PNG image data and unsigned CLI ZIP streams')
    parser.add_argument('--keep-cli', type=Path, help='Also retain the CLI compact package before outer ZIP compression')
    args = parser.parse_args()
    if args.keep_cli and not args.zopfli:
        parser.error('--keep-cli requires --zopfli')
    print(json.dumps(build(args), indent=2))
