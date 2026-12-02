import asyncio
from playwright.async_api import async_playwright
URL='http://localhost:4173'; fails=[]
def check(n,ok,x=''):
    print(('PASS ' if ok else 'FAIL ')+n,x)
    if not ok: fails.append(n)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':430,'height':932},is_mobile=True,has_touch=True,reduced_motion='reduce')
        pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(800)
        await pg.get_by_text('I understand').click(); await pg.get_by_text('Start as Vikas').click(); await pg.get_by_text('Build my plan').click(); await pg.wait_for_timeout(700)
        await pg.get_by_role('button',name='Got it').click(); await pg.wait_for_timeout(600)
        today=await pg.locator('main, body').first.inner_text()
        await pg.get_by_role('button',name='Plan',exact=True).click(); await pg.wait_for_timeout(700)
        await pg.get_by_role('tab',name='Fri').click(); await pg.wait_for_timeout(400)
        check('Friday (the day off) shows as day off in Plan', 'Your weekly day off' in await pg.locator('body').inner_text())
        await pg.get_by_role('tab',name='Sat').click(); await pg.wait_for_timeout(400)
        t=await pg.locator('body').inner_text()
        check('Saturday carries the moved session, not Active', 'Lower B' in t or 'Arms' in t, t[200:330].replace('\n',' | '))
        check('no page errors', not errs, errs)
        await b.close()
    print('FAILS:',fails)
asyncio.run(main())
