import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";

export function jobSourceDb(t){
  const sqlite=new DatabaseSync(":memory:");
  t.after(()=>sqlite.close());
  sqlite.exec(readFileSync(new URL("../drizzle/0029_job_sources.sql",import.meta.url),"utf8"));
  sqlite.exec(readFileSync(new URL("../drizzle/0030_job_discovery.sql",import.meta.url),"utf8"));
  const DB={
    prepare(sql){
      const stmt=sqlite.prepare(sql);
      return {bind:(...args)=>({first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>stmt.run(...args)})};
    },
    batch(statements){return statements.map(statement=>statement.run());},
  };
  return {DB,sqlite};
}
