import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

test('staging preserves active snapshot; activation is guarded',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync('/tmp/vehicle-seed.sql','utf8'));
  const active=()=>db.prepare('SELECT snapshot_id FROM active_snapshot WHERE singleton=1').get().snapshot_id;
  const legacy=active();
  const manifest=JSON.parse(readFileSync('/tmp/official-manifest.json','utf8'));
  db.exec(readFileSync('/tmp/official-stage.sql','utf8'));
  assert.equal(active(),legacy);
  const activation=readFileSync('/tmp/official-activate.sql','utf8');
  // Simulate a missing staged record. The old snapshot remains active.
  const row=db.prepare('SELECT rowid,body FROM documents WHERE snapshot_id=? LIMIT 1').get(manifest.snapshot);
  db.prepare("UPDATE documents SET body='' WHERE rowid=?").run(row.rowid);
  db.exec(activation);
  assert.equal(active(),legacy);
  db.prepare('UPDATE documents SET body=? WHERE rowid=?').run(row.body,row.rowid);
  db.exec(activation);
  assert.equal(active(),manifest.snapshot);
  const count=db.prepare('SELECT COUNT(*) n FROM documents WHERE snapshot_id=?').get(active()).n;
  assert.equal(count,manifest.documents);
});
