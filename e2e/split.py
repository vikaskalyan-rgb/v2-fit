import asyncio, re
from playwright.async_api import async_playwright
URL='http://localhost:4173'
fails=[]
def check(n, ok, extra=''):
    print(('PASS ' if ok else 'FAIL ')+n, extra)
    if not ok: fails.append(n)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={'width':430,'height':932},is_mobile=True,has_touch=True,reduced_motion='reduce')
        pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(800)
        await pg.get_by_text('I understand').click(); await pg.wait_for_timeout(300)
        await pg.get_by_text('Start as Vikas').click(); await pg.get_by_text('Build my plan').click(); await pg.wait_for_timeout(700)
        await pg.get_by_role('button',name='Got it').click(); await pg.wait_for_timeout(600)
        await pg.screenshot(path='/home/claude/qa/90-today.png')
        await pg.get_by_role('button',name='Settings').click(); await pg.wait_for_timeout(500)
        check('split row present, hybrid default', await pg.get_by_text('Training split').count()==1)
        await pg.get_by_role('tab',name='Body-part').click(); await pg.wait_for_timeout(600)
        st=await pg.evaluate("()=>JSON.parse(localStorage.getItem('v2fit-store')).state.profiles.vikas.split")
        check('split stored', st=='bodypart', st)
        await pg.get_by_role('button',name='Back',exact=True).first.click(); await pg.wait_for_timeout(600)
        body=await pg.locator('body').inner_text()
        check('Today follows the body-part split (Sat = Biceps day after the Friday off-day flow)', 'Biceps day' in body, body[150:300].replace('\n',' | '))
        check('old Upper/Push titles gone', 'Upper A' not in body and 'Push' not in body)
        await pg.screenshot(path='/home/claude/qa/91-plan.png')
        check('no page errors', not errs, errs)
        await b.close()
    print('FAILS:',fails)
asyncio.run(main())
