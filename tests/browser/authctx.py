import os
from pathlib import Path
from uuid import uuid4
from ats_fixture import sign_in, subscribe
from common import BASE

def fresh_context(browser, **kwargs):
    """Seed a fresh synthetic session for tests of the already-signed-in local workspace."""
    ctx = browser.new_context(**kwargs)
    db = Path(os.environ.get("LOCALAPPDATA") or Path.home(), "DataRoleDesk", "preview", "accounts.sqlite")
    if not db.is_file():
        raise RuntimeError("Start the local Feature 1 preview before running workspace browser tests.")
    account = "regression-" + uuid4().hex
    sign_in(ctx, BASE, db, account)
    if os.environ.get("OP_TEST_SESSION")=="pro" and BASE.startswith("http://127.0.0.1:") and BASE!="http://127.0.0.1:8766":
        subscribe(db, account)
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
