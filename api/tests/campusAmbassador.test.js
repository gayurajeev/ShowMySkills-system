import mongoose from 'mongoose';
import { enforceAccounts } from '../src/scripts/validateAccounts.js';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { replica } from './replica.js';
import app from '../src/app.js';
import User, { validRoles } from '../src/models/User.js';
import { RoleApplication, Audit } from '../src/models/RoleApplication.js';
import { AdminApplication } from '../src/models/AdminApplication.js';
import { userService } from '../src/services/userService.js';
import { decide, changeAccount, eligible } from '../src/services/roleService.js';
import { emailService } from '../src/services/emailService.js';
import { resolveSession } from '../src/services/sessions.js';
import { migrateRoles } from '../src/scripts/migrateRoles.js';

const profile = { name:'Siddharth', headline:'Developer', location:'Kochi', profileIcon:'/profile.png',
  college:'College', course:'B.Tech', branch:'CS', graduationYear:2028, primarySkills:['JS'],resumeUrl:'/resume.pdf' };
const password = 'Local-test-password';
const reason = 'Represent my college community';
const confirm = { confirmed:true, reason };
const individual = { ...profile, accountType:'individual',roles:['student'],emailVerified:true, accountStatus:'active' };

test('Account invariants and eligibility', () => {
  for (const roles of [[],['student','student'],['admin'],['student','company'],['student','bad']])
    assert.equal(validRoles('individual',roles),false);
  assert.equal(validRoles('company',['company','admin']),false);
  for (const patch of [{emailVerified:false},{accountStatus:'disabled'},{college:''},{resumeUrl:''}])
    assert.throws(() => eligible({...individual,...patch}));
});

test('Role lifecycle over HTTP, transactional races, session invalidation and legacy migration',async t => {
  await replica(t);
  process.env.BREVO_API_KEY = 'test';
  let code;
  t.mock.method(emailService,'sendEmail',async () => ({success:true}));
  t.mock.method(emailService,'sendVerificationOtp',async (_,otp) => { code = otp; });
  t.mock.method(emailService,'sendEmailVerificationLink',async ({otp}) => { code = otp; });
  t.mock.method(emailService,'sendForgotPasswordLink',async ({otp}) => { code = otp; });
  const server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => server.close());
  async function request(path,session,body,expected=200,method=body ? 'POST':'GET') {
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path,{
      method, headers:{'Content-Type':'application/json', ...(session && {Authorization:'Bearer '+session.accessToken})},
      body:body && JSON.stringify(body),
    });
    const json = await res.json();
    assert.ok([expected].flat().includes(res.status),path+' '+res.status+' '+json.message);
    return json.data;
  }
  const hash = await bcrypt.hash(password,4);
  const admin = await User.create({...individual,email:'first@example.org',password:hash});
  const bootstrap = () => decide({action:'bootstrap',userId:admin.id,role:'admin'});
  await bootstrap();
  assert.equal(await bootstrap(),undefined);
  async function loginAdmin(email) {
    const first = await userService.authenticate(email,password,'admin');
    assert.ok(first.requiresTwoFactor && !first.accessToken);
    const factor = {challengeId:first.challengeId,code};
    const result = await userService.authenticate(email,password,'admin',factor);
    const repeat = await userService.authenticate(email,password,'admin');
    assert.ok(repeat.accessToken && !repeat.requiresTwoFactor);
    return result;
  }
  const first = await loginAdmin(admin.email);
  const email = 'siddharth@gmail.com';
  const fields = {name:profile.name,email,password};
  for (const role of ['admin','ambassador','college']) await request('auth/register',null,{...fields,role},403);
  await request('auth/register',null,{...fields,roles:['admin']},403);
  await request('auth/register',null,fields,201);
  await assert.rejects(userService.authenticate(email,password,'student'),{code:'EMAIL_NOT_VERIFIED'});
  const student = await request('auth/verify-email',null,{ email,otp:code });
  await request('auth/register',null,{ ...fields,role:'company' },201);
  assert.equal(await User.countDocuments({email}),1);
  assert.equal(jwt.decode(student.accessToken).email,undefined);
  await request('role-applications/admin',null,{reason},401);
  await request('role-applications/admin',student,{reason},403);
  await request('admin/users',student,null,403);
  await request('auth/switch-role',student,{role:'admin'},403);
  await request('auth/me',student,{...profile,resumeUrl:undefined},200,'PUT');
  await User.updateOne({_id:student.id},{resumeUrl:profile.resumeUrl});
  const submit = role => request('role-applications/'+role,student,{reason,status:'approved',userId:first.id},[200,409]);
  const duplicates = await Promise.all([submit('ambassador'),submit('ambassador')]);
  const application = duplicates.find(Boolean);
  assert.equal(duplicates.filter(Boolean).length,1);
  assert.equal(application.status,'pending');
  await assert.rejects(userService.authenticate(email,password,'ambassador'));
  const review = id => 'admin/role-applications/'+id;
  await request(review(application._id)+'/approve',first,confirm);
  const ambFirst = await userService.authenticate(email,password,'ambassador');
  assert.ok(ambFirst.requiresTwoFactor && !ambFirst.accessToken);
  const ambassador = await userService.authenticate(email,password,'ambassador',{challengeId:ambFirst.challengeId,code});
  assert.ok((await userService.authenticate(email,password,'ambassador')).accessToken);
  await request('admin/users',ambassador,null,403);
  const lp = await request('launchpad',ambassador,{position:'Intern',company:'Company',oneLiner:'Campus',
    applyUrl:'https://example.org'},201);
  await request('launchpad/'+lp._id,ambassador,{position:'Developer'},200,'PUT');
  await request('launchpad/'+lp._id,ambassador,null,200,'DELETE');
  const fresh = await userService.authenticate(email,password,'student');
  const switched = await request('auth/switch-role',fresh,{role:'ambassador'});
  assert.equal(switched.activeRole,'ambassador');
  await request('auth/me',fresh,null,401);
  await request('auth/me',switched);
  const pending = await submit('admin');
  await User.updateOne({_id:student.id},{college:''});
  await request(review(pending._id)+'/approve',first,confirm,403);
  await User.updateOne({_id:student.id},{college:profile.college});
  await request(review(pending._id)+'/approve',first,confirm);
  const second = await loginAdmin(email);
  assert.deepEqual(second.roles,['student','ambassador','admin']);
  assert.equal((await request('auth/me',student)).role,'student');
  await request('admin/users',second);
  await request('admin/audit-logs',second);
  const actor = await resolveSession(first.accessToken);
  const other = await resolveSession(second.accessToken);
  const rejected = await User.create({...individual,email:'rejected@example.org',password:hash});
  const rejection = await decide({actor:{id:rejected.id,role:'student'},role:'admin',action:'submit',reason});
  await decide({actor,applicationId:rejection.id,action:'reject',reason});
  await assert.rejects(decide({actor,applicationId:rejection.id,action:'approve'}));
  await assert.rejects(decide({actor,userId:rejected.id,action:'grant',role:'admin'}));
  await decide({actor,userId:rejected.id,action:'grant',role:'ambassador'});
  const stillStudent = await userService.authenticate(rejected.email,password,'student');
  await changeAccount(actor,rejected.id,'suspended',reason);
  await request('auth/me',stillStudent,null,401);
  await assert.rejects(userService.authenticate(rejected.email,password,'student'));
  await changeAccount(actor,rejected.id,'active',reason);
  await request('auth/me',stillStudent,null,401);
  const third = await User.create({...individual,email:'third@example.org',password:hash});
  const apply = role => decide({actor:{id:third.id,role:'student'},role,action:'submit',reason});
  const contested = await apply('ambassador');
  const race = await Promise.allSettled([actor,other].map((who,i) => decide({actor:who,applicationId:contested.id,
    action:i ? 'approve':'reject',reason})));
  assert.equal(race.filter(r => r.status==='fulfilled').length,1);
  await apply('admin');
  await decide({actor:other,userId:third.id,role:'admin',action:'grant'});
  await decide({actor:other,userId:third.id,role:'admin',action:'revoke',reason});
  await assert.rejects(apply('admin'));
  const regranted = await decide({actor,userId:third.id,role:'admin',action:'grant'});
  assert.equal(regranted.status,'approved');
  await decide({actor,userId:third.id,role:'admin',action:'revoke',reason});
  const refreshes = await Promise.allSettled([1,2].map(() => userService.refreshAccessToken(ambassador.refreshToken)));
  assert.equal(refreshes.filter(r => r.status==='fulfilled').length,1);
  const path = 'admin/users/'+student.id+'/roles/revoke';
  await request(path,first,{role:'admin',...confirm});
  await request('admin/users',second,null,401);
  await assert.rejects(userService.refreshAccessToken(second.refreshToken));
  await request('auth/me',student);
  await request('auth/me',ambassador);
  await assert.rejects(decide({actor:{id:student.id,role:'student'},role:'admin',action:'submit',reason}));
  await request(path,first,{role:'ambassador',...confirm});
  await request('auth/me',ambassador,null,401);
  await request('auth/me',student);
  for (const status of ['suspended','disabled','delete'])
    await assert.rejects(changeAccount(actor,admin.id,status,reason),{code:'LAST_ADMIN_REMOVAL_FORBIDDEN'});
  await assert.rejects(decide({actor,userId:admin.id,role:'admin',action:'revoke',reason}),{code:'LAST_ADMIN_REMOVAL_FORBIDDEN'});
  await assert.rejects(Audit.deleteMany({}));
  await userService.sendPasswordResetOtp(email);
  await userService.resetPassword(email,code,'NewPassword!');
  await request('auth/me',student,null,401);
  await assert.rejects(userService.resetPassword(email,code,password));
  t.mock.method(emailService,'sendAccountDeletionOtp',async ({otp}) => {code = otp;});
  await userService.requestAccountDeletionOtp(student.id);
  await userService.confirmAccountDeletion(student.id,code);
  assert.equal(await User.exists({_id:student.id}),null);
  assert.equal(await RoleApplication.countDocuments({userId:student.id}),2);
  const companyEmail = 'company@example.org';
  await userService.createUser({...fields,email:companyEmail,role:'company'});
  const company = await userService.verifyEmailOtp(companyEmail,code);
  await request('role-applications/admin',company,{reason},403);
  await assert.rejects(userService.authenticate(companyEmail,password,'student'));
  await assert.rejects(userService.createUser({...fields,email:companyEmail.toUpperCase()}));
  const old = await User.collection.insertMany(['student','admin','company','college'].map(role => ({
    ...profile, password:hash, email:role+'@legacy.org',role,emailVerified:true,
    ambassadorStatus:role === 'student' ? 'approved':'none',
  })));
  await AdminApplication.collection.insertOne({email:'student@legacy.org',status:'rejected',reviewNotes:reason});
  assert.equal((await migrateRoles()).candidates,3);
  assert.equal((await User.collection.findOne({_id:old.insertedIds[0]})).roles,undefined);
  const report = await migrateRoles(true);
  assert.deepEqual(report.conflicts,[]);
  assert.equal((await migrateRoles(true)).candidates,0);
  const legacy = await User.findById(old.insertedIds[0]);
  assert.deepEqual([...legacy.roles],['student','ambassador']);
  assert.equal(legacy.password,hash);
  assert.equal((await RoleApplication.findOne({userId:legacy.id,requestedRole:'admin'})).status,'rejected');
  await assert.rejects(decide({actor:{id:legacy.id,role:'student'},role:'admin',action:'submit',reason}));
  await enforceAccounts(mongoose.connection.db);
  await assert.rejects(User.collection.updateOne({_id:legacy._id},{$pull:{roles:'student'}}),{code:121});
  const last = await loginAdmin('admin@legacy.org');
  const rival = await resolveSession(last.accessToken);
  const removals = await Promise.allSettled([[actor,last.id],[rival,admin.id]].map(([who,userId]) =>
    decide({actor:who,userId,role:'admin',action:'revoke',reason})));
  assert.equal(removals.filter(r => r.status==='fulfilled').length,1);
  assert.equal(await User.countDocuments({roles:'admin'}),1);
});
