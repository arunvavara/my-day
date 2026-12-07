#!/usr/bin/env python3
"""Builds ready-to-use packages into dist/.

  python3 scripts/build.py

dist/MyDayWallpaper.zip   Lively / Ubuntu wallpaper (ticks only; Edit opens the app)
dist/MyDayApp.zip         Phone app files, for GitHub Pages (or any static host)
dist/Code.gs              Google Apps Script backend (copy of google/Code.gs)
"""
import os, shutil, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')
SKIP = {'config.js', '.DS_Store'}

def clean(p):
    if os.path.isdir(p): shutil.rmtree(p)

def zipdir(src, out, top=None):
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for base, _, files in os.walk(src):
            for f in files:
                if f in SKIP: continue
                full = os.path.join(base, f)
                rel = os.path.relpath(full, src)
                z.write(full, os.path.join(top, rel) if top else rel)

clean(DIST); os.makedirs(DIST)
stage = os.path.join(DIST, '_wall')
shutil.copytree(os.path.join(ROOT, 'wallpaper'), stage, ignore=shutil.ignore_patterns('config.js'))
shutil.copytree(os.path.join(ROOT, 'google'), os.path.join(stage, 'google'))
shutil.copy(os.path.join(ROOT, 'docs', 'SETUP.md'), os.path.join(stage, 'SETUP.md'))
zipdir(stage, os.path.join(DIST, 'MyDayWallpaper.zip'), 'MyDayWallpaper')
clean(stage)
zipdir(os.path.join(ROOT, 'app'), os.path.join(DIST, 'MyDayApp.zip'))
shutil.copy(os.path.join(ROOT, 'google', 'Code.gs'), os.path.join(DIST, 'Code.gs'))
print('Built:', ', '.join(sorted(os.listdir(DIST))))
