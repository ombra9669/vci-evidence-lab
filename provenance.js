'use strict';
// Field origins remain immutable raw records; unknown legacy origins fail closed.
function set(db,id,field,source) {
  db.prepare('INSERT INTO content_text_source(content_id,field,source_record_id) VALUES(?,?,?) ON CONFLICT(content_id,field) DO UPDATE SET source_record_id=excluded.source_record_id').run(id,field,source);
}
function raw(db,id) { const r=db.prepare('SELECT * FROM raw_record WHERE id=?').get(id); if(!r)return null; try{return {...r,text:JSON.parse(r.payload)};}catch{return null;} }
function remember(db,id) {
  const c=db.prepare('SELECT * FROM content WHERE id=?').get(id),r=raw(db,c.source_record_id);
  for(const field of ['title','description']) if(!db.prepare('SELECT 1 FROM content_text_source WHERE content_id=? AND field=?').get(id,field)) set(db,id,field,r && r.text[field]===c[field]?r.id:null);
}
function check(db,record) {
  const current=db.prepare('SELECT id,title,description,source_record_id FROM content WHERE id=?').get(record.id);
  if(!current || current.title!==record.title || current.description!==record.description || current.source_record_id!==record.source_record_id) throw Error('evidence content changed during analysis');
  remember(db,record.id);
  const latest=raw(db,current.source_record_id),sources=[];
  for(const field of ['title','description']) {
    if(!record[field])continue;
    const origin=db.prepare('SELECT source_record_id FROM content_text_source WHERE content_id=? AND field=?').get(record.id,field);
    const r=raw(db,origin?.source_record_id??null);
    if(!r || r.text[field]!==record[field])throw Error('evidence field origin unverified: '+field);
    if(!latest || !r.permission || r.permission!==latest.permission || r.license!==latest.license)throw Error('evidence authorization changed; reimport complete authorized text');
    sources.push({field,raw:r});
  }
  return sources;
}
function quoteSource(db,record,quote) {
  const sources=check(db,record);
  for(const {field,raw:r} of sources) if(record[field].includes(quote) && r.text[field].includes(quote))return r.id;
  if(sources.length===2 && sources[0].raw.id===sources[1].raw.id && (String(sources[0].raw.text.title||'')+'\n'+String(sources[0].raw.text.description||'')).includes(quote))return sources[0].raw.id;
  throw Error('evidence quote not contained in a verified raw source');
}
module.exports={set,remember,check,quoteSource};
