import time, itertools
_counter = itertools.count()
def fresh_context(browser, **kwargs):
    """A new browser context signed in as a brand-new local account."""
    ctx = browser.new_context(**kwargs)
    page = ctx.new_page()
    page.goto("http://127.0.0.1:8766/register")
    page.fill('input[name="display_name"]', "Regression")
    page.fill('input[name="email"]', f"regression-{int(time.time()*1000)}-{next(_counter)}@example.com")
    page.fill('input[name="password"]', "a-long-test-password-123")
    page.locator('form button[type="submit"], form input[type="submit"]').first.click()
    page.wait_for_load_state()
    page.close()
    return ctx
# Clears the browser cache and resets the account's synced resume and cover letter to blank documents.
RESET_JS = """async () => {
  localStorage.clear();
  const blankResume = {version:1, template:'centred', settings:{accent:'#1f5f5b', size:9.6, leading:1.3, paper:'a4', pages:2},
    personal:{name:'', headline:'', email:'', phone:'', location:'', links:''}, summary:'',
    sections:[{id:'r1', type:'experience', title:'Experience', visible:true, items:[]},
              {id:'r2', type:'education', title:'Education', visible:true, items:[]},
              {id:'r3', type:'skills', title:'Skills', visible:true, text:''}]};
  const blankCover = {version:1, template:'classic', settings:{accent:'#1f5f5b', size:11, leading:1.45, paper:'a4'},
    sender:{name:'', email:'', phone:'', location:''}, recipient:{name:'', company:'', address:''}, job:{role:''},
    date:'', subject:'', greeting:'Dear Hiring Manager,', paragraphs:['', '', ''], closing:'Kind regards,'};
  for (const [kind, documentBody] of [['resume', blankResume], ['cover', blankCover]]) {
    await fetch('/api/studio/' + kind, {method:'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify({document: documentBody})});
  }
}"""
