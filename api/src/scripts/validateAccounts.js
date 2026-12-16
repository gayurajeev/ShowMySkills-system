import 'dotenv/config';
import mongoose from 'mongoose';
import { pathToFileURL } from 'node:url';

// Apply with an operations account after reviewing the dry run. Keep unmigrated
// College records untouched. Applying this validator never grants a role.
export const accountValidator = {
  $or: [
    { role:'college', accountType:{ $exists:false }, roles:{ $exists:false } },
    { $and: [
      { $jsonSchema:{
        bsonType:'object', required:['roles','accountType','role','email','authVersion','accountStatus'],
        properties:{
          roles:{ bsonType:'array',minItems:1,uniqueItems:true,items:{ enum:['student','company','ambassador','admin'] } },
          accountStatus:{ enum:['active','suspended','disabled'] },
          authVersion:{ bsonType:['int','long','double'],minimum:0 },
          email:{ bsonType:'string',pattern:'^[^A-Z\\s@]+@[^A-Z\\s@]+$' },
        },
      } },
      { $or:[
        { accountType:'company',role:'company',roles:['company'] },
        { accountType:'individual',role:'student',roles:{ $all:['student'],$nin:['company'] } },
      ] },
    ] },
  ],
};
export async function enforceAccounts(db) {
  const [info] = await db.listCollections({name:'users'}).toArray();
  if (!info) throw new Error('Users collection missing');
  if (info.options.validator && Object.keys(info.options.validator).length &&
      JSON.stringify(info.options.validator) !== JSON.stringify(accountValidator))
    throw new Error('A custom validator already exists. Merge and review it manually.');
  if (await db.collection('users').findOne({ $nor:[accountValidator] },{projection:{_id:1}}))
    throw new Error('Invalid records remain. Review migration findings.');
  await db.command({collMod:'users',validator:accountValidator,validationLevel:'strict',validationAction:'error'});
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv.includes('--apply')) throw new Error('Use --apply after migration verification');
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    await enforceAccounts(mongoose.connection.db);
  } finally { await mongoose.disconnect(); }
}
