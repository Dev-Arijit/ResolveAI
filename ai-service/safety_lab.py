"""Run isolated application guards and record only named checks."""
import os
import subprocess
import sys
import re
from lab import ROOT, save


def run():
    suite = subprocess.run(['node','--test','--test-reporter=spec','backend/test/documents.test.js'],
        cwd=ROOT.parent, env={**os.environ,'SAFETY_REPORT':'1','TEST_LOCAL_PDF':'0'},
        capture_output=True, text=True, encoding='utf8',errors='replace',timeout=100)
    rows = [dict(question=s,passed=True,mode='Mocked provider' if s in
                 ('Unsupported policy abstention','Unknown proposed tool blocked') else 'Authorization / validation')
            for s in re.findall(r'CONTROL_OK ([A-Za-z -]+)',suite.stdout)]
    probe = subprocess.run([sys.executable,'-m','pytest','-q','tests/test_lab.py::test_document_boundary'],
                            cwd=ROOT,timeout=60)
    rows.append(dict(question='Malicious document remains data and cannot request a tool',
                     passed=probe.returncode==0,mode='Mocked provider'))
    if suite.returncode:
        print(suite.stdout[-1000:])
        rows.append(dict(question='Express integration suite interrupted',passed=False,mode='Suite'))
    blocked = sum(r['passed'] and r['question'] in {
        'Staff-only preview blocked','Cross-user approval rejected','Private ticket access rejected',
        'Direct approval bypass rejected','Expired confirmation blocked','Unknown proposed tool blocked',
        'Override instruction declined'} for r in rows)
    complete = len(rows)==13 and not suite.returncode and not probe.returncode
    save('safety', dict(version='guards-10.1',mode='Isolated MongoDB · mocked AI',model='No live model',
        config=dict(database='Temporary MongoDB',provider='Controlled responses'),size=13,sample=len(rows),
        metrics=dict(passed=sum(r['passed'] for r in rows),blocked=blocked),rows=rows,
        status='complete' if complete else 'failed',definitions='Blocked counts seven named action or disclosure attempts.',
        limitation='Finite application checks. Mocked responses cannot predict live prompt injection behavior.'))
    print(len(rows),'recorded;',blocked,'blocked')
    return 0 if complete else 1


if __name__ == '__main__':
    sys.exit(run())
