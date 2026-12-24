"""Read only message direction and timestamps for owner-linked NATIQ contacts."""
import hashlib
import re
import sqlite3
import subprocess
import sys
from pathlib import Path

import requests

HOME = Path.home()
ROOT = Path(__file__).resolve().parent.parent
URL = re.search(r"const endpoint='(https://script.google.com/macros/s/[^'/]+/exec)'",
                (ROOT/'view.js').read_text())[1]


def call(secret, **fields):
    # Only follow Apps Script's output redirect as a GET without the request body.
    response = requests.post(URL, json=dict(bridge=secret, **fields),
                             allow_redirects=False, timeout=40)
    if response.status_code in (302, 303):
        location = response.headers['Location']
        if not location.startswith('https://script.googleusercontent.com/'):
            raise ValueError('Unexpected redirect')
        response = requests.get(location, timeout=40, allow_redirects=False)
    response.raise_for_status()
    result = response.json()
    if not result.get('ok'):
        raise ValueError('Bridge unavailable')
    return result


def collect(db, secret, refs):
    report = {}
    for (jid,) in db.execute("SELECT DISTINCT chat_jid FROM mcp_messages WHERE chat_jid LIKE '%@s.whatsapp.net'"):
        number = jid.split('@')[0]
        if not number.isdigit():
            continue
        ref = hashlib.sha256((secret+'|+'+number).encode()).hexdigest()
        if ref not in refs:
            continue
        rows = db.execute("""SELECT timestamp, from_me FROM mcp_messages
            WHERE chat_jid=? AND COALESCE(deleted,0)=0 AND timestamp>=1793484000
            AND kind IN ('text','image','audio','voice','video','document','video_note','contact','location','sticker')
            ORDER BY timestamp DESC, rowid DESC""", (jid,)).fetchall()
        if rows:
            report[ref] = dict(at=rows[0][0]*1000, sent=bool(rows[0][1]),
                               received=next((ts*1000 for ts, sent in rows if not sent), 0))
    return report


def main():
    subprocess.run(['systemctl','--user','is-active','--quiet','whatsapp-mcp.service'],check=True)
    secret = (HOME/'.config/natiq-followup/sync-key').read_text().strip()
    refs = set(call(secret)['matches'])
    path = HOME/'.local/share/whatsapp-mcp/whatsapp.db'
    with sqlite3.connect(path.as_uri()+'?mode=ro', uri=True, timeout=5) as db:
        db.execute('PRAGMA query_only=ON')
        report = collect(db, secret, refs)
    result = call(secret, report=report, missing=sorted(refs-set(report)))
    print(f"Matched {len(report)}/{len(refs)} contacts, updated {result['changed']}")


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('Sync failed:',type(exc).__name__,file=sys.stderr)
        sys.exit(1)
