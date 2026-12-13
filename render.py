"""Render a ParaReview ZIP locally with Windows SAPI. No keys or cloud calls."""
import argparse
from io import BytesIO
import json
import math
import os
from pathlib import Path
import re
import subprocess
import tempfile
import wave
import zipfile

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont
import win32com.client


def stamp(ms):
    return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'


def captions(text, font):
    lines = []
    line = ''
    for token in re.findall(r'[a-zA-Z0-9.,%/-]+|.', ' '.join(text.split())):
        if font.getlength(line + token) > 1720:
            if line.strip():
                lines.append(line.strip())
            line = ''
        for ch in token:
            if font.getlength(line + ch) > 1720:
                lines.append(line.strip())
                line = ''
            line += ch
    if line.strip():
        lines.append(line.strip())
    for i in range(0, len(lines), 2):
        yield '\n'.join(lines[i:i+2])


def speech(engine, text, path):
    stream = win32com.client.Dispatch('SAPI.SpFileStream')
    stream.Open(str(path), 3, False)
    try:
        engine.AudioOutputStream = stream
        engine.Speak(text.replace('\n', ' '), 16)  # SVSFIsNotXML
    finally:
        stream.Close()
    with wave.open(str(path)) as src:
        if src.getnchannels() != 1 or src.getsampwidth() != 2:
            raise ValueError('Choose a mono 16-bit SAPI voice.')
        return src.getframerate(), src.readframes(src.getnframes())


def render(bundle, target, voice_hint, rate):
    engine = win32com.client.Dispatch('SAPI.SpVoice')
    voices = list(engine.GetVoices())
    if not bundle:
        for v in voices:
            print(v.GetDescription())
        return
    paths = [target.with_suffix('.mp4'), target.with_suffix('.srt')]
    if any(x.exists() for x in paths):
        raise FileExistsError('Choose a different output name; existing video or subtitles found.')
    engine.Rate = rate
    font_path = Path(os.environ['WINDIR']) / 'Fonts' / 'msyh.ttc'
    if not font_path.exists():
        font_path = font_path.with_name('segoeui.ttf')
    font = ImageFont.truetype(str(font_path), 42)
    small = ImageFont.truetype(str(font_path), 31)
    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(bundle) as z:
        temp = Path(tmp)
        if z.getinfo('video.json').file_size > 5_000_000:
            raise ValueError('Manifest too large.')
        doc = json.loads(z.read('video.json').decode('utf-8'))
        if doc.get('schema') != 'parareview-video/1' or not 1 <= len(doc['items']) <= 150:
            raise ValueError('Invalid ParaReview video package.')
        items = doc['items']
        chapters = [';FFMETADATA1']
        concat = ['ffconcat version 1.0']
        subs = []
        now = 0
        with wave.open(str(temp/'track.wav'), 'wb') as track:
            for i, item in enumerate(items):
                print(f'{i+1} / {len(items)}', flush=True)
                text = item['summary']
                if not 0 < len(text.strip()) <= 5000:
                    raise ValueError('Invalid summary.')
                if voice_hint:
                    choice = next((v for v in voices if voice_hint.lower() in v.GetDescription().lower()), None)
                else:
                    language = '804' if re.search(r'[\u3400-\u9fff]', text) else '409'
                    choice = next((v for v in voices if language in v.GetAttribute('Language').split(';')), None)
                if not choice:
                    raise ValueError('No matching desktop voice. Run render.py without arguments and use --voice NAME.')
                engine.Voice = choice
                filename = f'{i}.png'
                if z.getinfo(filename).file_size > 24_000_000:
                    raise ValueError('Image too large.')
                img = Image.open(BytesIO(z.read(filename)), formats=['PNG'])
                if max(img.size) > 4096:
                    raise ValueError('Invalid slide size.')
                img = img.convert('RGB')
                img.thumbnail((1840, 756), Image.Resampling.LANCZOS)
                base = Image.new('RGB', (1920, 1080), 'white')
                base.paste(img, ((1920-img.width)//2, 96+(756-img.height)//2))
                draw = ImageDraw.Draw(base)
                draw.rectangle((0, 0, 1920, 84), fill='#142e3a')
                index, page = int(item['index']), int(item['page'])
                draw.text((44, 42), f'ParaReview    /    {index:02}    /    p. {page}', font=small, fill='white', anchor='lm')
                title = ' '.join(str(item['title']).split())[:100]
                while small.getlength(title) > 1270:
                    title = title[:-1]
                draw.text((1870, 42), title, font=small, fill='#c0eee8', anchor='rm')
                draw.rectangle((0, 875, 1920, 1080), fill='#e8f4f1')
                start = now
                for cap in captions(text, font):
                    hz, audio = speech(engine, cap, temp/'part.wav')
                    if not now:
                        track.setparams((1, 2, hz, 0, 'NONE', 'NONE'))
                    if track.getframerate() != hz:
                        raise ValueError('Choose one voice for the whole video with --voice.')
                    ms = 100 * math.ceil(10*(len(audio)/2/hz + 1.1))
                    track.writeframes((b'\0\0'*(hz//4)+audio).ljust(ms*hz//1000*2,b'\0'))
                    n = len(subs)
                    frame = base.copy()
                    pen = ImageDraw.Draw(frame)
                    pen.rectangle((0, 875, round(1920*(i+1)/len(items)), 881), fill='#007569')
                    pen.multiline_text((960, 978), cap, font=font, fill='#102c38', anchor='mm', align='center', spacing=12)
                    frame.save(temp/f'{n}.png')
                    concat.extend([f"file '{n}.png'", f'duration {ms/1000:.1f}'])
                    subs.append(f'{n+1}\n{stamp(now)} --> {stamp(now+ms)}\n{cap}\n')
                    now += ms
                chapters.extend(['[CHAPTER]', 'TIMEBASE=1/1000', f'START={start}', f'END={now}', f'title={index} - p. {page}'])
        concat.append(f"file '{len(subs)-1}.png'")
        (temp/'slides.txt').write_text('\n'.join(concat)+'\n',encoding='utf8')
        (temp/'meta.txt').write_text('\n'.join(chapters)+'\n',encoding='utf8')
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-v','error','-n','-f','concat','-safe','1',
            '-i','slides.txt','-i','track.wav','-f','ffmetadata','-i','meta.txt','-map','0:v','-map','1:a',
            '-map_chapters','2','-vf','fps=10,format=yuv420p','-t',str(now/1000),'-c:v','libx264',
            '-crf','16','-preset','veryfast','-tune','stillimage','-g','25','-c:a','aac','-ar','44100',
            '-movflags','+faststart',str(paths[0].resolve())],cwd=temp,check=True)
        paths[1].write_text('\n'.join(subs), encoding='utf-8-sig')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('zip', nargs='?', type=Path)
    parser.add_argument('--output',type=Path)
    parser.add_argument('--voice')
    parser.add_argument('--rate',type=int,choices=range(-5,6),default=0)
    args=parser.parse_args()
    render(args.zip,args.output or args.zip,args.voice,args.rate)
