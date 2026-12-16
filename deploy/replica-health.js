const admin = db.getSiblingDB('admin');
if (process.env.MONGO_INITDB_ROOT_USERNAME) {
  admin.auth(process.env.MONGO_INITDB_ROOT_USERNAME, process.env.MONGO_INITDB_ROOT_PASSWORD);
}
const hello = admin.runCommand({hello:1});
if (hello.isreplicaset && !hello.setName) {
  const result = admin.runCommand({replSetInitiate:{ _id:'sms', members:[{_id:0,host:'mongodb:27017'}] }});
  if (!result.ok) print(result.errmsg);
}
quit(hello.setName === 'sms' && hello.isWritablePrimary ? 0 : 1);
