'use strict';
const {DatabaseSync}=require('node:sqlite');
const {METRICS,rankLatest,relativeGrowth}=require('./heat');
const {remember,quoteSource}=require('./provenance');

function createLab(){
  const db=new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE raw_record(id INTEGER PRIMARY KEY,permission TEXT,license TEXT,payload TEXT);
    CREATE TABLE content(id TEXT PRIMARY KEY, title TEXT, description TEXT, external_work_id TEXT, source_record_id INTEGER);
    CREATE TABLE content_text_source(content_id TEXT,field TEXT,source_record_id INTEGER, PRIMARY KEY(content_id,field));
    CREATE TABLE content_metric_snapshot(id INTEGER PRIMARY KEY,platform_id TEXT,content_id TEXT,captured_at TEXT,
      views INTEGER, likes INTEGER, comments INTEGER, shares INTEGER, favorites INTEGER);
    CREATE INDEX by_content ON content_metric_snapshot(content_id,platform_id,captured_at DESC);
  `);
  function add(id,title,description){
    const raw=db.prepare("INSERT INTO raw_record(permission,license,payload) VALUES('fixture','demo',?)")
      .run(JSON.stringify({title,description})).lastInsertRowid;
    db.prepare('INSERT INTO content VALUES(?,?,?,?,?)').run(id,title,description,id,raw);
    remember(db,id);
  }
  function capture(id,day,views,likes=null){
    const time=new Date(Date.UTC(2025,0,day)).toISOString();
    db.prepare("INSERT INTO content_metric_snapshot(platform_id,content_id,captured_at,views,likes) VALUES('demo',?,?,?,?)")
      .run(id,time,views,likes);
  }
  function report(metric='views'){
    if(!METRICS.includes(metric))throw Error('unknown metric');
    return rankLatest(db,{platformId:'demo',metric}).map(row=>{
      const growth=relativeGrowth(db,row.content_id,metric);
      return {rank:row.rank,title:row.title,value:row.value,
        growth:growth.available?(growth.rate*100).toFixed(1)+'%':null,reason:growth.reason||''};
    });
  }
  function source(id,quote){
    if(typeof quote!=='string'||!quote.trim())throw Error('empty quote');
    const record=db.prepare('SELECT * FROM content WHERE id=?').get(id);
    if(!record)throw Error('unknown record');
    return quoteSource(db,record,quote);
  }
  return {db,add,capture,report,source,close:()=>db.close()};
}
function sample(){
  const lab=createLab();
  lab.add('plant','阳台花园','花盆底部加了一个接水盘。');
  lab.add('light','读书角','灯光从书桌左侧照入。');
  lab.add('sketch','街角速写','画面使用两种颜色。');
  lab.capture('plant',1,100,10);lab.capture('plant',3,160,18);
  lab.capture('light',1,0,0);lab.capture('light',3,220,12);
  lab.capture('sketch',3,90);
  return lab;
}
if(require.main===module){
  const lab=sample();
  try{
    console.log('虚构样本 · 最新快照与区间增幅');
    console.table(lab.report(process.argv[2]||'views'));
    console.log('“一个接水盘”可回溯到原始记录',lab.source('plant','一个接水盘'));
  }finally{lab.close()}
}
module.exports={createLab,sample};
