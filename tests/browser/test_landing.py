from common import BASE, OUT  # sets up the Playwright path first
from playwright.sync_api import expect, sync_playwright

from time import monotonic

# Use Playwright's evaluate directly. wait_for_function uses eval, blocked by the site's CSP.
def wait_until(page, expression, arg=None, timeout=5000):
    deadline = monotonic() + timeout / 1000
    while not page.evaluate(expression, arg):
        if monotonic() >= deadline:
            raise AssertionError(f"Timed out for {arg} on {expression[:100]}")
        page.wait_for_timeout(40)

fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    phone=b.new_page(viewport={"width": 390, "height": 844}, reduced_motion="no-preference")
    phone.goto(BASE + "/", wait_until="domcontentloaded")
    assert not phone.locator("html.entering, .loading-ui").count()
    expect(phone.locator("#landing-title")).to_be_in_viewport()
    phone.wait_for_selector(".reel-orbit",state="attached")
    x=phone.locator("a.reel").first.bounding_box()["x"]
    wait_until(phone, "x=>document.querySelector('a.reel').getBoundingClientRect().x>x+12",arg=x,timeout=5000)
    assert phone.locator(".wall video:playing").count()<=1
    phone.close()
    # Exercise an entire 20-design cycle, including all 4 recycled covers.
    # A slow request and a failed request must still show the correct card.
    mobile = b.new_page(viewport={"width":360,"height":780},has_touch=True)
    mobile.on("pageerror", lambda e: errors.append(str(e)))
    held=[]
    mobile.route("**/cv-assets/reel-1.jpg",lambda route: held.append(route))
    mobile.route("**/cv-assets/reel-4.jpg",lambda route: route.abort())
    mobile.goto(BASE + "/",wait_until="domcontentloaded")
    mobile.wait_for_selector(".reel-orbit",state="attached")
    # Freeze only the test clock while inspecting each slot at a known angle.
    mobile.evaluate("document.querySelector('.reel-orbit').getAnimations()[0].playbackRate = 0")
    mobile.wait_for_selector(".design-wave a",state="attached")
    assert held
    for i in range(21):
        mobile.evaluate("""i=>{
          const anim=document.querySelector('.reel-orbit').getAnimations()[0];
          anim.currentTime=i*anim.effect.getTiming().duration/16;
        }""", i)
        wait_until(mobile, """i=>{
          const card=document.querySelector('a.reel:not([tabindex="-1"])');
          if(!card||Number(card.dataset.index)!==i) return false;
          const img=card.querySelector('img'), fallback=card.querySelector('.print-backup');
          const bounds=card.getBoundingClientRect();
          return bounds.x<innerWidth/2 && bounds.right>innerWidth/2 &&
            getComputedStyle(card).visibility==='visible' && Number(getComputedStyle(card).opacity)>0 &&
            card.getAttribute('aria-label')===img.alt && img.alt.includes(fallback.querySelector('b').textContent) &&
            fallback.offsetHeight>0 && img.src.endsWith('/reel-'+i+'.jpg') &&
            ((i===1||i===4) ? !img.naturalWidth : (!img.hidden && img.complete && img.naturalWidth>0));
        }""",arg=i%20,timeout=5000)
        if i==1:
            for request in held:
                request.continue_()
            expect(mobile.locator('a.reel:not([tabindex="-1"]) img')).to_have_js_property('complete', True)
    assert mobile.locator(".wall video[src]").count()==0
    assert mobile.locator('.design-wave img[src$="reel-4.jpg"]').evaluate("e=>e.hidden && e.previousElementSibling.offsetHeight>0")
    # Confirm the delivered images also contain ink. A valid JPEG can be blank.
    assert mobile.evaluate("""()=>{
      const ctx = document.createElement('canvas').getContext('2d',{willReadFrequently:true});
      return [...document.querySelectorAll('.reel img')].every(img=>{
        if(img.hidden) return img.src.endsWith('/reel-4.jpg');
        ctx.drawImage(img,0,0,90,140);
        const rgb=ctx.getImageData(0,0,90,140).data;
        let ink=0;
        for(let i=0;i<rgb.length;i+=4) if(rgb[i]<225) ink++;
        return ink>100;
      });
    }""")
    mobile.close()
    print("PASS 20 rotating mobile covers including slow, failed and recycled images")

    page = b.new_page(viewport={"width": 1400, "height": 900})
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE + "/?intro=1"); page.wait_for_selector("#hero-sheet")
    page.wait_for_selector(".skip-intro")
    page.keyboard.press("Escape")
    page.wait_for_selector(".loading-ui", state="detached")
    page.goto(BASE + "/", wait_until="domcontentloaded")
    assert not page.locator("html.entering, .loading-ui").count()
    expect(page.locator("#landing-title")).to_be_visible()
    expect(page.locator(".hero-buttons a").first).to_be_in_viewport()
    page.wait_for_selector(".reel-orbit",state="attached")
    check("split hero and tool shortcuts",page.locator(".showcase .op-ribbon").count()==1 and page.locator(".quick-tools a").count()==4)
    check("template stage beside headline",page.locator(".wall").bounding_box()["x"] >= page.locator("#landing-title").bounding_box()["x"]+page.locator("#landing-title").bounding_box()["width"])
    check("one set of sixteen links", page.locator("a.reel[aria-label]").count() == 16)
    def check_covers():
        assert page.locator("a.reel img, .design-wave a img").evaluate_all("""images =>
            images.length > 16 && images.every(img => img.alt.includes('résumé template') &&
                img.alt === img.closest('a').getAttribute('aria-label'))""")
    check_covers()
    def first_x():
        return page.locator(".reel").first.bounding_box()["x"]
    initial_x=first_x()
    expect(page.locator('.reel-playback,[data-pause],button[aria-label^="Pause"],button[aria-label^="Play "]')).to_have_count(0)
    wait_until(page, "x=>document.querySelector('.reel').getBoundingClientRect().x>x+15",arg=initial_x,timeout=3000)
    page.locator(".wall").hover()
    initial_x=first_x()
    wait_until(page, "x=>document.querySelector('.reel').getBoundingClientRect().x>x+12",arg=initial_x,timeout=3000)
    expect(page.locator(".showcase .reel-controls,.showcase .use-reel")).to_have_count(0)
    assert "Folio" not in page.locator(".showcase").inner_text() and "Drag to explore" not in page.locator(".showcase").inner_text()
    page.screenshot(path=str(OUT/"landing-hero.png"))
    # A link with an href defaults to tabIndex=0, even before its first carousel turn.
    card=page.locator('a.reel:not([tabindex="-1"])')
    expect(card).to_have_count(1)
    assert card.evaluate("link=>link.tabIndex===0")
    card.focus()
    chosen=card.get_attribute("href")
    card.press("Enter")
    check_covers()
    expect(page.locator(".sample-dialog[open] img")).to_have_attribute("alt",card.locator("img").get_attribute("alt"))
    check("opens the selected design", page.locator(".sample-dialog[open] a").get_attribute("href") == chosen)
    page.keyboard.press("Escape")
    check("hero shows the exact title from the posting", page.locator("#hero-headline").inner_text() == "Senior Data Engineer (m/f/d)", page.locator("#hero-headline").inner_text())
    check("matched keywords highlighted", page.locator("#hero-bullets mark").count() >= 3)
    page.locator("#posting-editor summary").click()
    check("missing keywords listed in the posting editor", "kubernetes" in page.locator("#radar").inner_text().lower())
    page.locator("#posting-editor summary").click()
    first = page.locator("#hero-bullets li").first.inner_text()
    check("most relevant bullet first for data engineer", "Kafka" in first, first[:60])
    page.get_by_role("button", name="Original", exact=True).click()
    check("original sample restores source headline and ordering",
          page.locator("#hero-headline").inner_text() == "Data & Analytics Engineer"
          and "forecasting" in page.locator("#hero-bullets li").first.inner_text()
          and page.locator("#hero-sheet mark").count() == 0)
    page.get_by_role("button", name="Tailored", exact=True).click()
    check("tailored comparison restores matching evidence", "Kafka" in page.locator("#hero-bullets li").first.inner_text())
    page.locator("#toggle-bullets").click()
    check("expanded sample shows all six achievements", page.locator("#hero-bullets li:visible").count() == 6)
    page.locator("#toggle-bullets").click()
    check("collapsed sample keeps the two leading achievements", page.locator("#hero-bullets li:visible").count() == 2)
    page.locator("[data-job='1']").click(); page.wait_for_timeout(2600)
    check("switching job re-tailors headline", page.locator("#hero-headline").inner_text() == "Product Analyst – Growth", page.locator("#hero-headline").inner_text())
    check("bullets re-sorted for product analyst", "A/B testing" in page.locator("#hero-bullets li").first.inner_text())
    page.locator("[data-job='2']").click(); page.wait_for_timeout(2600)
    check("LinkedIn-style posting title found", page.locator("#hero-headline").inner_text() == "BI Developer", page.locator("#hero-headline").inner_text())
    page.locator("#posting-editor summary").click()
    page.locator("#demo-job").fill("Machine Learning Engineer\nWe need Python, pandas, machine learning and AWS experience.")
    page.wait_for_timeout(400)
    check("typing your own posting updates live", page.locator("#hero-headline").inner_text() == "Machine Learning Engineer" and "aws" in page.locator("#radar").inner_text().lower())
    check("a custom posting clears the sample role selection", page.locator("[data-job][aria-pressed='true']").count() == 0)
    page.locator("#demo-job").fill("")
    page.wait_for_timeout(200)
    check("empty posting clears the keyword count", page.locator("#match-count").inner_text() == "")
    score0 = int(page.locator("#lab-score").inner_text())
    for fix in ["title", "keywords", "numbers", "layout", "openers"]: page.locator(f"label.toggle:has([data-fix='{fix}'])").click()
    page.wait_for_timeout(900)
    score1 = int(page.locator("#lab-score").inner_text())
    check("ATS lab score rises with fixes", score1 > score0 and score1 >= 85, f"{score0} -> {score1}")
    check("target reached shown", page.locator("#lab-verdict").inner_text() == "Target reached")
    page.locator("#morph-range").fill("2"); page.locator("#morph-number").fill("55 managers")
    check("bullet morph uses the typed number", "55 managers" in page.locator("#morph-stage").inner_text())
    fill_of = lambda: float(page.locator("#fill-text").inner_text().split()[1])
    page.locator("#studio-size").fill("10.5"); page.locator("#studio-more").fill("2"); page.wait_for_timeout(200); small = fill_of()
    page.locator("#studio-size").fill("13"); page.locator("#studio-more").fill("6"); page.wait_for_timeout(200); big = fill_of()
    check("page fill rises with more content and larger type", big > small + 0.25, f"{small} -> {big}")
    over = page.evaluate("() => { const s = document.getElementById('studio-sheet'); s.insertAdjacentHTML('beforeend', '<p>x</p>'.repeat(60)); document.getElementById('studio-size').dispatchEvent(new Event('input')); return 0; }")
    page.locator("[data-layout='split']").click()
    check("layout switch applies", page.locator("#studio-sheet").get_attribute("data-layout") == "split")
    page.locator('.navbar .middle > a[href="#templates"]').click()
    expect(page.locator("#gallery-title")).to_be_in_viewport()
    page.wait_for_timeout(700)
    gallery=page.locator(".design-wave a").first
    initial_transform=gallery.evaluate("e=>e.style.transform")
    page.wait_for_timeout(400)
    assert gallery.evaluate("e=>e.style.transform")!=initial_transform
    page.screenshot(path=str(OUT/"landing-wave.png"))
    first=page.locator(".gallery-actions a").get_attribute("href")
    page.get_by_role("button",name="Next design").click()
    expect(page.locator(".gallery-actions a")).not_to_have_attribute("href",first)
    page.locator(".gallery-actions a").click()
    expect(page.locator(".sample-dialog[open] a")).to_have_attribute("href",page.locator(".gallery-actions a").get_attribute("href"))
    page.keyboard.press("Escape")
    check("register links keep the auth query", page.locator("a.cta").evaluate_all("""links=>links.filter(a=>new URL(a.href).pathname==='/register' && [location.origin,'https://app.oneplatformcareers.com'].includes(a.origin)).length""") >= 4)
    page.locator(".navbar summary").click()
    expect(page.locator(".tour-links a[href^='#']")).to_have_count(7)
    page.locator(".tour-links a[href='#search-demo']").click()
    expect(page.locator("#search-demo")).to_be_in_viewport()
    page.locator('[data-city="2"]').click()
    expect(page.locator("#city-name")).to_contain_text("Bengaluru")
    expect(page.locator("#job-name")).to_have_text("BI Developer")
    for scene in ["earth","voice"]:
        canvas = page.locator("#"+scene)
        canvas.scroll_into_view_if_needed()
        wait_until(page,"id=>document.getElementById(id).width>0",arg=scene)
        frame=canvas.evaluate("el=>el.toDataURL()")
        page.wait_for_timeout(450)
        assert frame!=canvas.evaluate("el=>el.toDataURL()"),scene
    page.locator('[data-length="short"]').click()
    expect(page.locator("#opening")).to_contain_text("I’d like to help")
    page.locator("#hint").click()
    expect(page.locator("#answer p")).to_have_count(4)
    page.locator("#another").click()
    expect(page.locator("#question")).to_contain_text("dashboard")
    expect(page.locator("#answer")).to_be_hidden()
    page.locator('[data-stage="2"]').click()
    expect(page.locator("#milestone")).to_contain_text("Interview scheduled")
    for width in [320,390,768,1024,1366]:
        page.set_viewport_size({"width":width,"height":850})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),width
    page.set_viewport_size({"width":1400,"height":900})
    print("PASS job matches, letter length, interview guide, application stages and responsive widths")
    check("no page errors", not errors, "; ".join(errors[:2]))
    page.screenshot(path=str(OUT / "landing_full.png"), full_page=True)
    m = b.new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce"); m.on("pageerror", lambda e: errors.append(str(e)))
    m.goto(BASE + "/"); m.wait_for_selector("#hero-sheet"); m.wait_for_timeout(500)
    check("template stage below phone headline",m.locator(".wall").bounding_box()["y"]>m.locator("#landing-title").bounding_box()["y"]+m.locator("#landing-title").bounding_box()["height"])
    check("reduced motion skips the loader", m.locator(".loading-ui,video:playing").count() == 0)
    # No key, mouse or touch input precedes this measurement.
    expect(m.locator('.reel-playback,[data-pause],button[aria-label^="Pause"],button[aria-label^="Play "]')).to_have_count(0)
    def mobile_x():
        return m.locator(".reel").first.bounding_box()["x"]
    x=mobile_x()
    wait_until(m, "x=>document.querySelector('.reel').getBoundingClientRect().x>x+16",arg=x,timeout=3000)
    expect(m.locator(".wall video[src],video:playing")).to_have_count(0)
    print("PASS automatic reduced-motion glide without playback controls")
    w = m.evaluate("() => { scrollTo(200, 0); const x = scrollX; scrollTo(0, 0); return x; }")
    check("no sideways scrolling on a phone", w == 0, "scrollX=" + str(w))
    m.screenshot(path=str(OUT / "landing_mobile.png"), full_page=True)
    m.locator(".navbar summary").click()
    m.locator('.navbar details a[href="#templates"]').click()
    expect(m.locator(".navbar details")).not_to_have_attribute("open","")
    expect(m.locator("#gallery-title")).to_be_in_viewport()
    expect(m.locator(".gallery-actions a")).to_be_visible()
    design=m.locator(".design-wave a").first
    x=design.bounding_box()["x"]
    wait_until(m, "x=>document.querySelector('.design-wave a').getBoundingClientRect().x<x-5",arg=x,timeout=3000)
    m.screenshot(path=str(OUT/"landing-wave-mobile.png"))
    m.locator(".gallery-actions a").click()
    expect(m.locator(".sample-dialog[open]")).to_be_visible()
    m.keyboard.press("Escape")
    b.close()
print("LANDING TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))

assert not fails,fails
