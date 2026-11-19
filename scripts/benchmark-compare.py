"""Compare two local benchmark directories; --help documents positional paths."""
import argparse
import json
import math
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('before', type=Path)
parser.add_argument('after', type=Path)
parser.add_argument('--devices',choices=['all','pc','mobile'],default='all',
    help='Compare only one device group when combining legacy PC and aligned mobile runs.')
parser.add_argument('--allow-quality-change',action='store_true',
    help='Allow DPR changes, report them explicitly; all other validity checks remain enforced.')
args = parser.parse_args()
def load(directory):
    return {row['name']: row for row in json.loads((directory/'summary.json').read_text(encoding='utf-8'))
            if not row['profileOverhead'] and (args.devices=='all' or row['device']==args.devices)}
before, after = load(args.before), load(args.after)
if not before or not after:raise SystemExit('No matching measurements selected.')
if before.keys() != after.keys():
    raise SystemExit('Comparison requires matching unprofiled scenario names.')
comparison = []
for name, left in before.items():
    right = after[name]
    for side, result in [('before',left),('after',right)]:
        def invalid(message):
            raise SystemExit(f'Invalid {side} measurement for {name}: {message}')
        if result.get('profileOverhead') is not False or result.get('voiceEnabled') is not False:
            invalid('requires unprofiled measurements with voice disabled')
        if result.get('errors') or result.get('consoleErrors'):
            invalid('page or console errors were recorded')
        if result['mobileEmulation'] and result.get('scenarioVersion',1)<2:
            invalid('legacy mobile run has no controlled viewport alignment; rerun mobile or select --devices pc')
        for endpoint in ['before','after']:
            state=result[endpoint]
            if state['participantLabels'] != result['participants']:
                invalid('participant count does not match requested scenario')
            video=state.get('video')
            if not video or video.get('paused') is not False or video.get('error') or video.get('readyState',0)<2:
                invalid('video was not playing normally')
        if result['after']['video']['totalFrames'] <= result['before']['video']['totalFrames']:
            invalid('video frame count did not progress')
        dprs=[sample.get('dpr') for sample in result['render']['samples']]
        if not dprs or any(not isinstance(value,(int,float)) or not math.isfinite(value) for value in dprs):
            invalid('effective DPR samples are missing or invalid')
        if max(dprs)-min(dprs)>.01 and not args.allow_quality_change:
            invalid('effective DPR changed during measurement')
        if result['mobileEmulation']:
            def check_viewport(viewport):
                if not viewport or not viewport.get('canvas'):invalid('missing viewport alignment evidence')
                rect=viewport['canvas']
                if not (rect['width']>0 and rect['height']>0 and rect['left']>=-1 and rect['top']>=-1
                    and rect['right']<=viewport['width']+1 and rect['bottom']<=viewport['height']+1):
                    invalid('canvas was clipped outside the mobile viewport')
            check_viewport(result.get('setupAlignment',{}).get('viewport'))
            for viewport in [result['before'].get('viewport'),result['after'].get('viewport'),
                *[s.get('viewport') for s in result['render']['samples']]]:check_viewport(viewport)
            gestures=[e for e in result['actions'] if e['action']=='camera_touch']
            if len(gestures)!=4:invalid('expected four verified camera touch gestures')
            for event in result['actions']:
                if 'viewport' in event:check_viewport(event['viewport'])
            for event in gestures:
                check_viewport(event['beforeViewport'])
                for endpoint in ['startPoint','endPoint']:
                    if not all(event[endpoint].get(k) is True for k in ['insideCanvas','insideViewport','hitCanvas']):
                        invalid('camera touch did not start/end inside the visible canvas')
                if abs(event['viewport']['scrollY']-event['beforeViewport']['scrollY'])>1:
                    invalid('camera gesture scrolled the document')
    if left['before']['renderer'] != right['before']['renderer']:
        raise SystemExit('GPU renderer changed for '+name)
    for key in ['stadium','device','participants','mobileEmulation','voiceEnabled','profileOverhead']:
        if left[key] != right[key]:raise SystemExit(f'Scenario setting {key} changed for {name}')
    if left.get('scenarioVersion',1)!=right.get('scenarioVersion',1):
        raise SystemExit('Scenario version changed for '+name)
    if left['mobileEmulation']:
        for endpoint in ['before','after']:
            l,r=left[endpoint]['viewport'],right[endpoint]['viewport']
            if any(abs(l['canvas'][key]-r['canvas'][key])>2 for key in ['left','top','width','height']):
                raise SystemExit('Mobile canvas viewport geometry changed for '+name)
    before_dpr=sum(s['dpr'] for s in left['render']['samples'])/len(left['render']['samples'])
    after_dpr=sum(s['dpr'] for s in right['render']['samples'])/len(right['render']['samples'])
    if abs(before_dpr-after_dpr)>.01 and not args.allow_quality_change:
        raise SystemExit('Effective DPR changed between runs for '+name)
    quality = {}
    for side,result in [('before',left),('after',right)]:
        dprs=[s['dpr'] for s in result['render']['samples']]
        quality[side]={'minDpr':min(dprs),'maxDpr':max(dprs),'meanDpr':sum(dprs)/len(dprs)}
    quality['changed'] = abs(before_dpr-after_dpr)>.01 or any(
        quality[side]['maxDpr']-quality[side]['minDpr']>.01 for side in ['before','after'])
    row = {'name': name, 'quality':quality, 'errors': {'before':left['errors'], 'after':right['errors']}}
    for label, section, key in [('fps','frameMs','fps'), ('p95Ms','frameMs','p95'),
        ('p99Ms','frameMs','p99'), ('maxDrawCalls','render','maxDrawCalls'),
        ('scriptSeconds','browserTimingDelta','ScriptDuration'),
        ('taskSeconds','browserTimingDelta','TaskDuration')]:
        a,b = left[section][key],right[section][key]
        row[label]={'before':a,'after':b,'changePercent':(b/a-1)*100 if a else None}
    comparison.append(row)
output = args.after/('comparison.json' if args.devices=='all' else f'comparison-{args.devices}.json')
output.write_text(json.dumps(comparison,ensure_ascii=False,indent=2),encoding='utf-8')
print('scenario | fps before -> after | p95 ms before -> after | draw calls before -> after')
if any(row['quality']['changed'] for row in comparison):
    print('QUALITY CHANGED: frame-rate differences include adaptive rendering resolution. This is not an equal-quality speedup.')
for row in comparison:
    values = [f"{row[key]['before']:.2f} -> {row[key]['after']:.2f}" for key in ['fps','p95Ms','maxDrawCalls']]
    print(row['name']+' | '+' | '.join(values))
    if row['quality']['changed']:
        print('  DPR:',json.dumps(row['quality']))
