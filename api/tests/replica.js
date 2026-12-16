import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createServer } from 'node:net';
import mongoose from 'mongoose';
import { setTimeout as wait } from 'node:timers/promises';

export async function replica(t) {
  if (process.env.SMS_CI_REPLICA === '1') {
    await mongoose.connect('mongodb://127.0.0.1:27018/sms_test?directConnection=true&replicaSet=sms');
    t.after(() => mongoose.disconnect());
    return;
  }
  const dir = await mkdtemp(join(tmpdir(),'sms-test-'));
  const probe = createServer().listen(0,'127.0.0.1');
  await once(probe,'listening');
  const port = String(probe.address().port);
  probe.close();
  const host = '127.0.0.1:' + port;
  const proc = spawn('mongod',['--dbpath',dir,'--port',port,'--bind_ip','127.0.0.1','--replSet','sms'],
    { stdio:'ignore', windowsHide:true });
  await once(proc,'spawn');
  const exited = once(proc,'exit');
  t.after(async () => {
    await mongoose.disconnect();
    proc.kill();
    await exited;
    await rm(dir,{recursive:true,force:true,maxRetries:4});
  });
  const uri = 'mongodb://' + host + '/sms_test';
  const client = await mongoose.mongo.MongoClient.connect(uri + '?directConnection=true',{serverSelectionTimeoutMS:10000});
  try {
    await client.db('admin').command({replSetInitiate:{ _id:'sms',members:[{_id:0,host}] }});
    for (let i=0;i<80;i++) {
      if ((await client.db('admin').command({hello:1})).isWritablePrimary) break;
      await wait(100);
    }
  } finally { await client.close(); }
  await mongoose.connect(uri + '?replicaSet=sms',{ serverSelectionTimeoutMS:8000 });
}
