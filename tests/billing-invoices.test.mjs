import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createHash,createHmac} from "node:crypto";
import {readFileSync,readdirSync} from "node:fs";
import {checkout,offer,paidThrough,webhook} from "../prepaid.mjs";
import {archiveInvoices,queueInvoice} from "../billing-archive.mjs";

function database(t,directory){
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  const root=new URL("../"+directory+"/",import.meta.url);
  for(const name of readdirSync(root).filter(n=>n.endsWith(".sql")).sort())
    db.exec(readFileSync(new URL(name,root),"utf8"));
  return {prepare:sql=>({bind:(...args)=>{
    const statement=db.prepare(sql);
    const params=args.map(a=>a instanceof ArrayBuffer ? new Uint8Array(a) : a);
    return {first:()=>statement.get(...params),all:()=>({results:statement.all(...params)}),run:()=>statement.run(...params)};
  }}),batch:ops=>ops.map(op=>op.run())};
}

for(const early of [false,true])test("US sales tax survives receipt retry, invoice "+(early?"before":"after")+" Checkout, and refund",async t=>{
  const env={DB:database(t,"drizzle"),FINANCE_DB:database(t,"finance-migrations"),STRIPE_MODE:"live",
    STRIPE_LIVE_ORIGIN:"https://shop.example.invalid",STRIPE_SECRET_KEY:"rk_live_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",
    STRIPE_INVOICE_PDFS:"1",STRIPE_AUTOMATIC_TAX:"1",RESEND_API_KEY:"fixture"};
  const id="us_sale",buyer="buyer@example.invalid",stamp=Math.floor(Date.now()/1000);
  const session={id:"cs_us",url:"https://checkout.stripe.com/fixture",mode:"payment",client_reference_id:id,livemode:true,
    payment_status:"paid",payment_intent:"pi_us",currency:"usd",amount_subtotal:1999,amount_total:2164,
    total_details:{amount_tax:165},automatic_tax:{enabled:true,status:"complete"}};
  const invoice={metadata:{oneplatform_order_id:id},livemode:true,status:"paid",currency:"usd",amount_paid:2164,
    total_excluding_tax:1999,total:2164,total_taxes:[{amount:165}],id:"in_us",invoice_pdf:"https://pay.stripe.com/fixture",number:"US-1",created:stamp};
  const emit=(type,object)=>{
    const body=JSON.stringify({id:"evt_"+type,livemode:true,created:stamp,type,data:{object}});
    const signature=createHmac("sha256",env.STRIPE_WEBHOOK_SECRET).update(stamp+"."+body).digest("hex");
    return webhook(new Request(env.STRIPE_LIVE_ORIGIN+"/api/webhooks/stripe",{method:"POST",
      headers:{"stripe-signature":"t="+stamp+",v1="+signature},body}),env,false);
  };
  const pdf="%PDF-1.7 fixture",receipts=[];
  let downloads=0;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    if(String(url)==="https://api.stripe.com/v1/checkout/sessions"){
      const form=new URLSearchParams(options.body);
      assert.equal(form.get("line_items[0][price_data][tax_behavior]"),"exclusive");
      assert.equal(form.get("invoice_creation[enabled]"),"true");
      return Response.json(session);
    }
    if(String(url)==="https://api.stripe.com/v1/checkout/sessions/cs_us")return Response.json(session);
    if(String(url)===invoice.invoice_pdf){downloads++;return new Response(pdf);}
    if(String(url)==="https://api.resend.com/emails"){
      receipts.push({key:new Headers(options.headers).get("Idempotency-Key"),...JSON.parse(options.body)});
      return new Response(null,{status:receipts.length===1?503:200});
    }
    assert.fail("Unexpected HTTP request");
  });
  const access=()=>paidThrough(env,"account");
  await checkout(env,"account",offer("US",1),id,env.STRIPE_LIVE_ORIGIN,buyer);
  await assert.rejects(queueInvoice(env,{...invoice,total_excluding_tax:2000}),/verification/);
  if(early){
    assert.equal((await emit("invoice.paid",invoice)).status,200);
    await archiveInvoices(env,()=>assert.fail("Unexpected PDF error"));
    assert.equal(downloads,0);
  }
  assert.ok(!(await access()));
  assert.equal((await emit("checkout.session.completed",session)).status,503);
  assert.ok((await access())>Date.now());
  assert.equal((await emit("checkout.session.completed",session)).status,200);
  assert.equal((await emit("checkout.session.completed",session)).status,200);
  assert.equal(receipts.length,2);
  assert.deepEqual(receipts[0],receipts[1]);
  const receipt=receipts[1];
  assert.equal(receipt.key,"pro-confirmation-"+id);
  assert.equal(receipt.from,"One Platform <notifications@mail.oneplatformcareers.com>");
  assert.deepEqual(receipt.to,[buyer]);
  assert.ok(receipt.text.includes("Price $19.99 + sales tax $1.65 = total $21.64"));
  assert.ok(receipt.html.includes(env.STRIPE_LIVE_ORIGIN+"/plans?order="+id));
  assert.doesNotMatch(receipt.text,/withdraw within 14 days/i);
  const recipient=env.DB.prepare("SELECT email,state FROM payment_confirmations WHERE order_id=?").bind(id).first();
  assert.equal(recipient.state,"sent");
  assert.ok(!recipient.email);
  assert.equal((await emit("invoice.paid",invoice)).status,200);
  await archiveInvoices(env,()=>assert.fail("Unexpected PDF error"));
  const archived=env.FINANCE_DB.prepare("SELECT * FROM billing_evidence WHERE order_id=?").bind(id).first();
  assert.equal(archived.gross,2164);
  assert.equal(archived.tax,165);
  assert.equal(archived.invoice_sha256,createHash("sha256").update(pdf).digest("hex"));
  assert.equal((await emit("invoice.paid",invoice)).status,200);
  await archiveInvoices(env,()=>assert.fail("Unexpected PDF error"));
  assert.equal(downloads,1);
  await assert.rejects(queueInvoice(env,{...invoice,amount_paid:1999}),/verification/);
  await assert.rejects(queueInvoice(env,{...invoice,id:"in_other"}),/verification/);
  assert.equal(env.DB.prepare("SELECT invoice_url FROM prepaid_orders WHERE id=?").bind(id).first().invoice_url,invoice.invoice_pdf);
  assert.equal((await emit("charge.refunded",{id:"ch_us",payment_intent:"pi_us",amount:2164,amount_refunded:2164,refunded:true,currency:"usd"})).status,200);
  assert.ok(!(await access()));
});
