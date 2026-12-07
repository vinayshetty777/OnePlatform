"""Exercise portrait uploads with the built Worker's real editor headers and local preview assets."""
import io
import json
import re
import subprocess
from common import BASE, PROJECT
from PIL import Image
from playwright.sync_api import sync_playwright, expect

# Render the authenticated document routes with a disposable Pro account. No real account data is used.
documents = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", """
import worker from "./dist/server/index.js";
const env={LOCAL_CV_PREVIEW:true,DB:{prepare:q=>({bind:()=>({first:()=>q.includes("email_sessions")?
  {user_id:"portrait-fixture"}:{display_name:"Portrait Fixture",country:"india"}})})}};
const pages={};
for(const name of ["resume-builder","cover-letter"]){
 const r=await worker.fetch(new Request("http://127.0.0.1:8766/"+name,{headers:{cookie:"__Host-role-desk-session="+"f".repeat(64)}}),env);
 pages[name]={status:r.status,headers:Object.fromEntries(r.headers),body:await r.text()};
}
console.log(JSON.stringify(pages));
"""], cwd=PROJECT,encoding="utf-8"))
buf=io.BytesIO()
Image.new("RGB",(80,100),(150,32,214)).save(buf,"PNG")
upload={"name":"portrait.png","mimeType":"image/png","buffer":buf.getvalue()}

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge")
    page=browser.new_page()
    page.route("**/api/**", lambda r:r.fulfill(json={"storageKey":"portrait-fixture","projects":[],"plan":"pro"}))
    for name,file_id in [("resume-builder","portrait-file"),("cover-letter","letter-image")]:
        page.route(BASE+"/"+name,lambda r:r.fulfill(**documents[name]))
        page.goto(BASE+"/"+name)
        page.locator("#sheet .doc").wait_for()
        page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        page.get_by_label("Full name" if name=="resume-builder" else "Your name",exact=True).fill("Alex Example")
        page.locator("#style-picker").click()
        page.locator('#gallery button[value="studio"]').click()
        page.locator("#use-layout").click()
        page.locator("#"+file_id).set_input_files(upload)
        def decoded():
            page.wait_for_function("document.querySelector('#sheet img.resume-portrait')?.naturalWidth===144")
        decoded()
        page.reload()
        decoded()
        if name=="resume-builder":
            page.locator("#preview-pages").click()
            frame=page.frame_locator("#preview-frame")
            image=frame.locator(".pagedjs_page img.resume-portrait").first
            expect(image).to_be_visible(timeout=20000)
            assert image.evaluate("el=>el.complete && el.naturalWidth===144")
        else:
            pdf=page.pdf(print_background=True)
            assert re.search(rb"/Subtype /Image\s+/Width 144\s+/Height 144",pdf), "Missing uploaded image in PDF"
    browser.close()
print("Portrait upload, reload and print checks passed.")
