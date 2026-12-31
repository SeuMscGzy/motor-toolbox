#!/usr/bin/env python3
"""Check exact C/Python/browser CSV equality and print SHA-256 evidence.
Needs Python 3, Node.js and a C99 compiler (CC env var, defaults to cc or gcc).
Run inside the site examples directory, or download app.js and pass --browser app.js.
No network calls; compiled binary lives in a temporary directory.
"""
import argparse
import hashlib
import os
import re
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tempfile

NODE_HARNESS = r'''
const fs=require('fs'),vm=require('vm');
const app=process.argv[1],limit=process.argv[2];
const elements={limit:{value:String(Number(limit)*100),addEventListener(){},setAttribute(){}},maxvalue:{},'plot-content':{}};
let download, csv='';
const document={getElementById:id=>elements[id],querySelectorAll:()=>[],
 querySelector:s=>s==='[data-export-compare]'?{addEventListener:(event,fn)=>download=fn}:null,
 createElement:()=>({click(){},remove(){}}),body:{append(){}}};
const context={document,Blob:function(parts){csv=parts.join('');},URL:{createObjectURL:()=>'',revokeObjectURL(){}},setTimeout(){}};
vm.createContext(context);vm.runInContext(fs.readFileSync(app,'utf8'),context,{filename:app});
download();process.stdout.write(csv);
process.stderr.write(vm.runInContext("\"plain=\"+windowIAE(lastResults.plain).toFixed(12)+\", conditional=\"+windowIAE(lastResults.aw).toFixed(12)",context));
'''

def capture(command, with_stderr=False):
    result = subprocess.run(command, text=True, capture_output=True, check=True)
    stdout = result.stdout.replace('\r\n', '\n')
    return (stdout, result.stderr) if with_stderr else stdout

def main():
    here = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', type=Path, default=here.parent/'app.js')
    args = parser.parse_args()
    if not args.browser.is_file():
        parser.error('browser app.js missing; download it and pass --browser path/to/app.js')
    with tempfile.TemporaryDirectory(prefix='pi-showcase-') as tmp:
        binary = str(Path(tmp)/('pi_showcase.exe' if os.name=='nt' else 'pi_showcase'))
        fallback = 'cc' if shutil.which('cc') else 'gcc'
        capture(shlex.split(os.environ.get('CC',fallback))+['-std=c99','-O2','-Wall','-Wextra',str(here/'pi_showcase.c'),'-lm','-o',binary])
        print(capture([binary,'--selftest']).strip())
        print(capture([sys.executable,str(here/'pi_showcase.py'),'--selftest']).strip())
        for raw in range(45,91):
            limit=f'{raw/100:.2f}'
            c, c_metrics=capture([binary,limit], True)
            py, py_metrics=capture([sys.executable,str(here/'pi_showcase.py'),limit], True)
            browser, browser_metrics=capture(['node','-e',NODE_HARNESS,str(args.browser.resolve()),limit], True)
            numbers=lambda text: re.findall(r'(?:plain|conditional)=([0-9.]+)',text)
            assert numbers(c_metrics)==numbers(py_metrics)==numbers(browser_metrics), f'IAE mismatch: {limit}'
            if not (c==py==browser):
                raise AssertionError(f'CSV differs at limit {limit}; investigate numerical/platform changes')
            rows=c.strip().splitlines()
            assert len(rows)==502 and rows[1].startswith('0.00,0.96,0.00000000,0.00000000,')
            assert rows[201].startswith('4.00,0.32,')
            if raw in (45,65,85,90):
                print(f'PASS limit={limit}, 501 samples, C=Python=browser CSV SHA256 {hashlib.sha256(c.encode()).hexdigest()}')
        for invalid in ('nan','inf','0.44','0.91','bad'):
            assert subprocess.run([binary,invalid],capture_output=True).returncode!=0
        print('PASS all 46 slider settings: exact exported CSV bytes (LF-normalized).')
        print('Browser JavaScript executed in Node VM; not a visual/browser UI or hardware test.')

if __name__=='__main__':
    main()
