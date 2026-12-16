import assert from 'node:assert/strict';
import test from 'node:test';
import User from '../api/src/models/User.js';
import { RoleApplication } from '../api/src/models/RoleApplication.js';
import { userService } from '../api/src/services/userService.js';
import { isVerifiedCampusAmbassador } from '../api/src/utils/ambassadorAuth.js';
import { authorize } from '../api/src/services/sessions.js';

test('Public registration rejects privileged roles and mass assignment before lookup', async () => {
  for (const fields of [{role:'admin'},{role:'ambassador'},{roles:['student','admin']},{role:'college'}])
    await assert.rejects(userService.createUser(fields),{statusCode:403});
});

test('One application per user and role regardless of decision', () => {
  assert.ok(RoleApplication.schema.indexes().some(([fields,opts]) =>
    fields.userId === 1 && fields.requestedRole === 1 && opts.unique && !opts.partialFilterExpression));
});

test('Community tags never grant portal privileges', () => {
  const student = {id:'student',role:'student',roleTag:'Ambassador',ambassadorStatus:'approved',
    accountType:'individual',roles:['student'],accountStatus:'active',emailVerified:true};
  assert.equal(isVerifiedCampusAmbassador(student),false);
  assert.throws(() => authorize(student,'ambassador'),{code:'INVALID_ACTIVE_ROLE'});
  assert.throws(() => authorize({...student,roleTag:'Admin'},'admin'),{code:'INVALID_ACTIVE_ROLE'});
});

test('User validation rejects missing Student, mixed Company roles and duplicate roles', async () => {
  for (const [accountType,roles] of [['company',['student']],['individual',['admin']],
    ['company',['company','admin']],['individual',['student','student']]]) {
    await assert.rejects(new User({name:'Test',email:'test@example.com',password:'hash',accountType,roles}).validate(),
      /Invalid account role combination/);
  }
});
