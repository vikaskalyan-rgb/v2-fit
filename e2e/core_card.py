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
        await pg.get_by_text('EVERY DAY',exact=False).first.locator('xpath=ancestor::div[.//button][1]').get_by_role('button',name='Start').click(); await pg.wait_for_timeout(900)
        await pg.evaluate("()=>{}")
        st=await pg.evaluate("()=>JSON.parse(localStorage.getItem('v2fit-store')).state.active.vikas?.key")
        check('core session started', st=='core', st)
        await pg.reload(); await pg.wait_for_timeout(1500)
        body=await pg.locator('body').inner_text()
        check('no big "In progress" card for core', 'in progress' not in body.lower(), body[:200].replace('\n',' | '))
        check('main workout Start is disabled meanwhile', await pg.get_by_role('button',name='Start',exact=True).first.is_disabled())
        check('small core card shows Resume', await pg.get_by_role('button',name='Resume',exact=True).count()>=1)
        check('page errors', not errs, errs)
        await b.close()
    print('FAILS:',fails)
asyncio.run(main())
