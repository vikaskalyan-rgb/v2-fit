import asyncio, json
from playwright.async_api import async_playwright
URL='http://localhost:4173'; fails=[]
def check(n,ok,x=''):
    print(('PASS ' if ok else 'FAIL ')+n,x)
    if not ok: fails.append(n)
CFG={'api':'http://coach.test','token':'t'*32,'deviceId':'d','householdId':'h','cursor':0,'label':'x'}
seen=[]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':430,'height':932},is_mobile=True,has_touch=True,reduced_motion='reduce')
        await ctx.add_init_script("localStorage.setItem('v2fit-sync', %s)" % json.dumps(json.dumps(CFG)))
        pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        async def handle(route):
            req=route.request
            if req.method=='OPTIONS': return await route.fulfill(status=204,headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'})
            h={'access-control-allow-origin':'*','content-type':'application/json'}
            if req.url.endswith('/api/coach'):
                body=json.loads(req.post_data); seen.append(body)
                n=len(seen)
                if n==1: return await route.fulfill(status=200,headers=h,body=json.dumps({'text':'Cardio at **30 min** is fine. Want it at 20?','proposals':[{'id':'t1','tool':'set_cardio_minutes','input':{'minutes':20}},{'id':'t2','tool':'swap_exercise','input':{'day':'mon','from':'ghost','to':'bike'}}]}))
                return await route.fulfill(status=503,headers=h,body=json.dumps({'error':'The coach is busy right now. Try again in a moment.'}))
            await route.fulfill(status=200,headers=h,body=json.dumps({'cursor':0,'more':False,'changes':[],'serverTime':0}))
        await pg.route('http://coach.test/**',handle)
        await pg.goto(URL); await pg.wait_for_timeout(800)
        await pg.get_by_text('I understand').click(); await pg.get_by_text('Start as Vikas').click(); await pg.get_by_text('Build my plan').click(); await pg.wait_for_timeout(700)
        await pg.get_by_role('button',name='Got it').click(); await pg.wait_for_timeout(600)
        nav=await pg.locator('nav[aria-label=Main]').inner_text()
        check('Diet tab gone, Coach tab there', 'Diet' not in nav and 'Coach' in nav, nav.replace('\n',' '))
        body=await pg.locator('body').inner_text()
        check('no meal/protein on Today', 'Next meal' not in body and 'Protein' not in body)
        check('floating coach button on Today', await pg.get_by_role('button',name='Ask your coach').count()==1)
        await pg.get_by_role('button',name='Ask your coach').click(); await pg.wait_for_timeout(500)
        check('sheet opens', await pg.get_by_role('dialog',name='AI coach').count()==1)
        await pg.get_by_role('button',name='Close coach').click(); await pg.wait_for_timeout(300)
        await pg.locator('nav[aria-label=Main]').get_by_role('button',name='Coach').click(); await pg.wait_for_timeout(600)
        check('FAB hidden on the Coach tab', await pg.get_by_role('button',name='Ask your coach').count()==0)
        await pg.get_by_role('button',name='Plan today’s session for me').click(); await pg.wait_for_timeout(1500)
        t=await pg.locator('body').inner_text()
        check('reply shown with bold', 'Cardio at 30 min is fine' in t)
        check('context + catalog sent', len(seen)==1 and 'TODAY' in seen[0]['context'] and 'PLAN' in seen[0]['context'] and ' = ' in seen[0]['catalog'], seen[0]['context'][:120].replace('\n',' | ') if seen else '')
        cards=pg.get_by_test_id('proposal')
        check('two proposal cards', await cards.count()==2)
        check('bad proposal says why', 'Can’t apply' in await cards.nth(1).inner_text())
        await cards.nth(0).get_by_test_id('apply').click(); await pg.wait_for_timeout(400)
        check('applied label', 'Applied' in await cards.nth(0).inner_text())
        v=await pg.evaluate("()=>JSON.parse(localStorage.getItem('v2fit-store')).state.profiles.vikas.cardioDaily")
        check('cardio target really changed to 20', v==20, v)
        await pg.get_by_test_id('coach-input').fill('thanks'); await pg.get_by_role('button',name='Send').click(); await pg.wait_for_timeout(1200)
        check('memory: history sent with 2nd question', len(seen)==2 and len(seen[1]['messages'])==3 and 'applied' in seen[1]['messages'][1]['content'], json.dumps(seen[1]['messages'])[:260] if len(seen)>1 else '')
        check('friendly error shown', 'busy right now' in await pg.locator('body').inner_text())
        await pg.reload(); await pg.wait_for_timeout(1200)
        await pg.locator('nav[aria-label=Main]').get_by_role('button',name='Coach').click(); await pg.wait_for_timeout(500)
        check('chat survives reload', 'Cardio at 30 min' in await pg.locator('body').inner_text())
        await pg.locator('nav[aria-label=Main]').get_by_role('button',name='Today').click(); await pg.wait_for_timeout(500)
        await pg.get_by_role('button',name='Start',exact=True).first.click(); await pg.wait_for_timeout(1000)
        check('coach button inside the workout screen', await pg.get_by_test_id('session-coach').count()==1)
        await pg.get_by_test_id('session-coach').click(); await pg.wait_for_timeout(500)
        check('coach opens over the workout', await pg.get_by_role('dialog',name='AI coach').count()==1)
        await pg.screenshot(path='/home/claude/qa/95-coach-session.png')
        check('no page errors', not errs, errs)
        await b.close()
    print('FAILS:',fails)
asyncio.run(main())
