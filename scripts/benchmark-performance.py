"""Production browser benchmark; instrumented locally, no app changes or analytics.

Python Playwright follows webapp-testing. A Node companion reuses the repository's
actual Socket.IO protocol and compiled movement validation for 10 Hz silent bots.
Use --help. Runs one owned server/browser at a time, closes both in finally blocks.
"""
import argparse
import json
import math
import os
import queue
from pathlib import Path
import statistics
import subprocess
import threading
import time
import urllib.request

import psutil
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
FLAGS = getattr(subprocess, 'CREATE_NO_WINDOW', 0)

INSTRUMENT = """() => {
  window.__benchmark = {active: false, frames: [], longTasks: [], samples: [], last: 0};
  const b = window.__benchmark;
  new PerformanceObserver(list => { if(b.active) for(const e of list.getEntries())
    b.longTasks.push({start: e.startTime, duration: e.duration}); }).observe({type:'longtask', buffered:false});
  function frame(now) { if(b.active && b.last) b.frames.push(now-b.last); b.last=now; requestAnimationFrame(frame); }
  requestAnimationFrame(frame);
  setInterval(() => { if(!b.active) return; const c=document.querySelector('canvas'); if(!c)return;
    const r=c.getBoundingClientRect(); b.samples.push({time: performance.now(),
      drawCalls:Number(c.dataset.drawCalls),triangles:Number(c.dataset.triangles),
      appFrameMs:Number(c.dataset.frameMs),dpr:r.width?c.width/r.width:null,
      cameraMode:c.dataset.cameraMode,viewport:{scrollY:window.scrollY,width:innerWidth,height:innerHeight,
        canvas:{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}}}); },500);
}"""

READ_STATE = """() => {
 const c=document.querySelector('canvas'), p=document.querySelector('[data-self="true"]'),v=document.querySelector('video');
 const gl=c.getContext('webgl2')||c.getContext('webgl'), ext=gl.getExtension('WEBGL_debug_renderer_info');
 const quality=v?.getVideoPlaybackQuality(),r=c.getBoundingClientRect();
 return {url:location.href,canvas:{width:c.width,height:c.height,...c.dataset},
   viewport:{scrollY:window.scrollY,width:innerWidth,height:innerHeight,
     canvas:{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}},
   renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
   vendor:ext?gl.getParameter(ext.UNMASKED_VENDOR_WEBGL):gl.getParameter(gl.VENDOR),
   pose:p?{x:Number(p.dataset.x),y:Number(p.dataset.y),z:Number(p.dataset.z),seat:p.dataset.seatId}:null,
   participantLabels:document.querySelectorAll('[data-self]').length,
   video:v?{time:v.currentTime,paused:v.paused,readyState:v.readyState,error:v.error?.message,
    totalFrames:quality?.totalVideoFrames,droppedFrames:quality?.droppedVideoFrames}:null};
}"""

READ_VIEWPORT = """() => {
 const r=document.querySelector('canvas').getBoundingClientRect();
 return {scrollY:window.scrollY,width:innerWidth,height:innerHeight,
   canvas:{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
}"""

def require_visible_canvas(viewport):
    rect=viewport['canvas']
    if not (rect['width']>0 and rect['height']>0 and rect['left']>=-1 and rect['top']>=-1
        and rect['right']<=viewport['width']+1 and rect['bottom']<=viewport['height']+1):
        raise RuntimeError('Mobile benchmark canvas is clipped: '+json.dumps(viewport))

def align_mobile_canvas(page):
    previous=page.evaluate(READ_VIEWPORT)
    # Form focus and locator clicks may scroll the document. Keep the entire
    # canvas visible before timing and after every control click; never mutate game state.
    page.locator('canvas').evaluate("""canvas => window.scrollTo({left:0,
      top:Math.max(0,window.scrollY+canvas.getBoundingClientRect().top-24),behavior:'instant'})""")
    page.wait_for_function("""() => {const r=document.querySelector('canvas').getBoundingClientRect();
      return r.top>=-1 && r.left>=-1 && r.bottom<=innerHeight+1 && r.right<=innerWidth+1;}""",timeout=5000)
    current=page.evaluate(READ_VIEWPORT)
    require_visible_canvas(current)
    return {'previousViewport':previous,'viewport':current}

def touch_point(page,x,y):
    result=page.evaluate("""p => {const c=document.querySelector('canvas'),r=c.getBoundingClientRect();
      return {x:p.x,y:p.y,insideCanvas:p.x>=r.left&&p.x<r.right&&p.y>=r.top&&p.y<r.bottom,
        insideViewport:p.x>=0&&p.x<innerWidth&&p.y>=0&&p.y<innerHeight,
        hitCanvas:document.elementFromPoint(p.x,p.y)===c};}""",{'x':x,'y':y})
    if not all(result[key] for key in ['insideCanvas','insideViewport','hitCanvas']):
        raise RuntimeError('Camera touch would miss the visible canvas: '+json.dumps(result))
    return result

def quantile(values, fraction):
    items = sorted(values)
    return items[min(len(items)-1, math.ceil(fraction*len(items))-1)] if items else None

def cpu_times(process):
    try:
        t = process.cpu_times()
        return {'user': t.user, 'system': t.system, 'rss': process.memory_info().rss}
    except psutil.Error:
        return None

def metrics(cdp):
    return {row['name']: row['value'] for row in cdp.send('Performance.getMetrics')['metrics']}

def pause_until(page, started, offset):
    page.wait_for_timeout(max(0, offset-(time.monotonic()-started))*1000)

def scenario(page, cdp, mobile):
    # The same near-stand route: sit, stand, forward/back, then symmetric camera drags.
    # Inputs use browser events; no game state, world positions or app hooks are mutated.
    events = []
    start = time.monotonic()
    page.get_by_role('button', name='앉기', exact=True).click()
    if mobile:events.append({'at':time.monotonic()-start,'action':'align_after_sit',**align_mobile_canvas(page)})
    page.get_by_role('button', name='전광판 바라보기', exact=True).click()
    if mobile:events.append({'at':time.monotonic()-start,'action':'align_after_face_screen',**align_mobile_canvas(page)})
    events.append({'at': time.monotonic()-start, 'action':'sit'})
    pause_until(page,start,3)
    page.get_by_role('button', name='일어서기', exact=True).click()
    if mobile:events.append({'at':time.monotonic()-start,'action':'align_after_stand',**align_mobile_canvas(page)})
    page.wait_for_timeout(200)
    page.keyboard.down('KeyW'); page.wait_for_timeout(450); page.keyboard.up('KeyW')
    page.keyboard.down('KeyS'); page.wait_for_timeout(450); page.keyboard.up('KeyS')
    events.append({'at':time.monotonic()-start,'action':'walk_forward_back_450ms'})
    pause_until(page,start,6)
    if mobile:events.append({'at':time.monotonic()-start,'action':'align_before_camera',**align_mobile_canvas(page)})
    box=page.locator('canvas').bounding_box()
    x,y=box['x']+box['width']*.5,box['y']+box['height']*.35
    for dx in [70,-70,110,-110]:
        if mobile:
            viewport_before=page.evaluate(READ_VIEWPORT)
            require_visible_canvas(viewport_before)
            point_start=touch_point(page,x,y)
            point_end=touch_point(page,x+dx,y)
            cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':2}]})
            for step in range(1,7):
                cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x+dx*step/6,'y':y,'id':2}]})
                page.wait_for_timeout(35)
            cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
            viewport_after=page.evaluate(READ_VIEWPORT)
            require_visible_canvas(viewport_after)
            if abs(viewport_after['scrollY']-viewport_before['scrollY'])>1:
                raise RuntimeError('Camera touch scrolled the document instead of remaining on the canvas')
            events.append({'at':time.monotonic()-start,'action':'camera_touch','startPoint':point_start,
                'endPoint':point_end,'beforeViewport':viewport_before,'viewport':viewport_after})
        else:
            page.mouse.move(x,y); page.mouse.down()
            page.mouse.move(x+dx,y,steps=6); page.mouse.up()
        page.wait_for_timeout(400)
    events.append({'at':time.monotonic()-start,'action':'symmetric_camera_sweep'})
    pause_until(page,start,11)
    pause_until(page,start,15)
    return events

def benchmark(browser, args, server_process, stadium, device, count, profile=False):
    mobile=device=='mobile'
    context=browser.new_context(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 900},
        device_scale_factor=args.device_scale_factor,is_mobile=mobile,has_touch=mobile)
    page=context.new_page(); page.set_default_timeout(20000)
    page.add_init_script('('+INSTRUMENT+')()')
    errors=[]; console_errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:console_errors.append(m.text) if m.type=='error' else None)
    bot=None
    name=f'{stadium}-{device}-{count}' + ('-profile' if profile else '')
    try:
        page.goto(args.url); page.wait_for_load_state('networkidle')
        page.locator(f'input[name="stadium"][value="{stadium}"]').check()
        page.get_by_label('닉네임',exact=True).fill('성능관람팬')
        page.get_by_role('button',name='바로 관람',exact=True).click()
        page.locator('[data-self="true"]').wait_for(state='attached')
        page.wait_for_function("document.querySelector('canvas')?.dataset.cameraMode === 'follow'")
        page.wait_for_function("document.querySelector('video')?.readyState >= 2 && !document.querySelector('video').paused")
        room=page.url.split('room=')[1].split('&')[0]
        command=['node',str(ROOT/'scripts/benchmark-bots.mjs'),'--app-dir',str(args.app_dir),
          '--url',args.url,'--room',room,'--stadium',stadium,'--count',str(count-1)]
        bot=subprocess.Popen(command,cwd=ROOT,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,
          text=True,encoding='utf-8',creationflags=FLAGS)
        ready_lines=queue.Queue()
        threading.Thread(target=lambda:ready_lines.put(bot.stdout.readline()),daemon=True).start()
        ready=ready_lines.get(timeout=25)
        if not ready or not json.loads(ready).get('ready'): raise RuntimeError('Bots failed to start: '+ready)
        page.wait_for_function('(count)=>document.querySelectorAll("[data-self]").length===count',arg=count)
        setup_alignment=align_mobile_canvas(page) if mobile else None
        page.wait_for_timeout(5000)
        cdp=context.new_cdp_session(page); cdp.send('Performance.enable')
        before=page.evaluate(READ_STATE); before_metrics=metrics(cdp); before_cpu=cpu_times(server_process)
        if profile:
            cdp.send('Profiler.enable'); cdp.send('Profiler.setSamplingInterval',{'interval':1000}); cdp.send('Profiler.start')
        page.evaluate('() => { const b=window.__benchmark; b.frames=[];b.longTasks=[];b.samples=[];b.last=0;b.active=true; }')
        started=time.monotonic(); events=scenario(page,cdp,mobile); elapsed=time.monotonic()-started
        measured=page.evaluate('() => {window.__benchmark.active=false;return window.__benchmark;}')
        if profile:
            payload=cdp.send('Profiler.stop')['profile']; (args.output/(name+'.cpuprofile')).write_text(json.dumps(payload),encoding='utf-8')
        after_cpu=cpu_times(server_process); after_metrics=metrics(cdp); after=page.evaluate(READ_STATE)
        frames=measured['frames']; samples=measured['samples']; tasks=measured['longTasks']
        if mobile:
            for viewport in [before['viewport'],after['viewport'],*[s['viewport'] for s in samples]]:
                require_visible_canvas(viewport)
        result={'name':name,'stadium':stadium,'device':device,'mobileEmulation':mobile,'participants':count,
            'voiceEnabled':False,'profileOverhead':profile,'requestedDpr':args.device_scale_factor,
            'scenarioVersion':2 if mobile else 1,'setupAlignment':setup_alignment,
            'elapsedSeconds':elapsed,'before':before,'after':after,
            'frameMs':{'mean':statistics.mean(frames),'p50':quantile(frames,.50),'p95':quantile(frames,.95),
              'p99':quantile(frames,.99),'max':max(frames),'frames':len(frames),'fps':1000/statistics.mean(frames),
              'over33ms':sum(x>33.4 for x in frames),'over50ms':sum(x>50 for x in frames)},
            'longTasks':{'count':len(tasks),'totalMs':sum(t['duration'] for t in tasks),'entries':tasks},
            'render':{'samples':samples,'maxDrawCalls':max((s['drawCalls'] for s in samples),default=0),
              'maxTriangles':max((s['triangles'] for s in samples),default=0)},
            'browserTimingDelta':{key:after_metrics[key]-value for key,value in before_metrics.items()
              if key.endswith('Duration') or key.endswith('Count')},
            'serverCpu':{'before':before_cpu,'after':after_cpu},'errors':errors,'consoleErrors':console_errors,
            'actions':events,'rawFrameMs':frames}
        page.screenshot(path=str(args.output/(name+'.png')))
        bot.stdin.write('stop\n');bot.stdin.flush(); output,_=bot.communicate(timeout=10)
        if output.strip():result['bots']=json.loads(output.strip().splitlines()[-1])
        bot=None
        (args.output/(name+'.json')).write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
        print(json.dumps({'case':name,'frameMs':result['frameMs'],'longTasks':len(tasks),
          'drawCalls':result['render']['maxDrawCalls'],'renderer':before['renderer'],
          'videoAdvanced':after['video']['time']-before['video']['time'],'errors':errors},ensure_ascii=False),flush=True)
        return result
    except Exception:
        page.screenshot(path=str(args.output/(name+'-failed.png')))
        raise
    finally:
        if bot:
            try:bot.stdin.write('stop\n');bot.stdin.flush();bot.communicate(timeout=5)
            except Exception:bot.kill();bot.wait()
        context.close()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app-dir',type=Path,default=ROOT)
    parser.add_argument('--label',required=True)
    parser.add_argument('--port',type=int,default=4321)
    parser.add_argument('--stadiums',default='anfield,tottenham')
    parser.add_argument('--devices',default='pc,mobile')
    parser.add_argument('--counts',default='1,20')
    parser.add_argument('--device-scale-factor',type=float,default=1,
      help='Diagnostic only when different from 1; do not mix different DPRs in comparison tables.')
    parser.add_argument('--profile',action='store_true')
    args=parser.parse_args();args.app_dir=args.app_dir.resolve()
    args.output=ROOT/'.cache/performance'/args.label;args.output.mkdir(parents=True,exist_ok=True)
    args.url=f'http://127.0.0.1:{args.port}'
    env={**os.environ,'HOST':'127.0.0.1','PORT':str(args.port),'CLIENT_ORIGIN':''}
    log=(args.output/'server.log').open('w',encoding='utf-8')
    server=subprocess.Popen(['node','dist/server/src/start.js'],cwd=args.app_dir,env=env,stdout=log,stderr=log,creationflags=FLAGS)
    try:
        local_http=urllib.request.build_opener(urllib.request.ProxyHandler({}))
        for _ in range(100):
            if server.poll() is not None:raise RuntimeError('Benchmark server exited; check server.log')
            try:
                with local_http.open(args.url+'/health',timeout=1) as response:
                    if response.status==200:break
            except Exception as error:
                if _==0: print('Health wait:',repr(error),flush=True)
                time.sleep(.1)
        else:raise RuntimeError('Benchmark server did not become healthy')
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=CHROME,headless=True,args=['--enable-unsafe-swiftshader'])
            try:
                host={'chromeVersion':browser.version,'viewportDpr':args.device_scale_factor,'platform':os.name,
                  'processorCount':os.cpu_count(),'method':'production, headless, rAF intervals; viewport emulation is not real mobile hardware',
                  'warmupSeconds':5,'scenarioSeconds':15,'botMovementHz':10,'voiceEnabled':False}
                try:host['gpu']=browser.new_browser_cdp_session().send('SystemInfo.getInfo')['gpu']
                except Exception as e:host['gpuError']=str(e)
                (args.output/'environment.json').write_text(json.dumps(host,ensure_ascii=False,indent=2),encoding='utf-8')
                results=[]
                for stadium in args.stadiums.split(','):
                    for device in args.devices.split(','):
                        for count in map(int,args.counts.split(',')):
                            results.append(benchmark(browser,args,psutil.Process(server.pid),stadium,device,count))
                if args.profile:results.append(benchmark(browser,args,psutil.Process(server.pid),'anfield','pc',20,profile=True))
                (args.output/'summary.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
            finally:browser.close()
    finally:
        if server.poll() is None:server.terminate();server.wait(timeout=10)
        log.close()

if __name__=='__main__':main()
