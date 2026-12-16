"""Responsive chrome and automatically animated artwork on the actual tool routes."""
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

scenes = {
    "/ats-checker": "scanner", "/germany": "globe", "/jobs/prep": "voice",
    "/applications": "documents", "/enhance-cv": "ribbon",
    "/cover-letter": "ribbon", "/resume-builder": "ribbon",
}

def frame(scene, kind):
    if kind == "ribbon":
        return scene.locator("g").first.evaluate("g => getComputedStyle(g).transform")
    # Sample the displayed pixels without saving images or requesting user data.
    return scene.evaluate("""c => {
        const sample = document.createElement('canvas');
        sample.width=96;sample.height=64;
        sample.getContext('2d').drawImage(c,0,0,96,64);
        return sample.toDataURL();
    }""")

def check_moves(page, scene, kind, path):
    expect(scene).to_be_in_viewport()
    first=frame(scene,kind)
    for _ in range(5):
        page.wait_for_timeout(175)
        if frame(scene,kind)!=first:
            return
    raise AssertionError(f"{path} {kind} stayed still")

with worker() as (base,db), sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge")
    context=browser.new_context(viewport={"width":1366,"height":838},reduced_motion="no-preference")
    sign_in(context,base,db,"motion-tools")
    subscribe(db,"motion-tools")
    page=context.new_page()
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    for path,kind in scenes.items():
        page.set_viewport_size({"width":1366,"height":838})
        page.goto(base+path)
        if path=="/resume-builder":
            expect(page.locator("#guide-full")).to_be_visible()
        scene=page.locator(".editor-pane .op-ribbon:visible" if kind=="ribbon" else 'canvas[data-scene="'+kind+'"]')
        expect(scene).to_have_count(1)
        check_moves(page,scene,kind,path)
        for width in [1024,768,320,390]:
            page.set_viewport_size({"width":width,"height":844})
            page.wait_for_timeout(130)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),(path,width)
            assert scene.evaluate("el=>getComputedStyle(el).pointerEvents==='none'")
            if kind=="ribbon":
                expect(page.locator("#sheet .op-ribbon,#sheet canvas[data-scene]")).to_have_count(0)
                assert page.locator(".editor-pane").evaluate("el=>el.scrollWidth<=el.clientWidth+1"), (path,width)
            else:
                assert scene.evaluate("el=>el.width>0 && el.height>0")
        check_moves(page,scene,kind,path)
        page.emulate_media(media="print")
        expect(scene).to_be_hidden()
        page.emulate_media(media="screen")
        print("PASS",path,flush=True)
    public=browser.new_page(viewport={"width":390,"height":844},reduced_motion="reduce")
    public.on("pageerror",lambda e: errors.append(str(e)))
    public.goto(base+"/")
    for id in ["earth","voice","earth"]:
        canvas=public.locator("#"+id)
        canvas.scroll_into_view_if_needed()
        check_moves(public,canvas,id,"/")
    expect(public.locator("[data-pause],.reel-playback")).to_have_count(0)
    assert not errors,errors
    browser.close()
